import type { Locator, Page } from "@playwright/test";

import {
  CHILDREN_KEY,
  collectErrors,
  expect,
  expectOnlyLocalRequests,
  expectTabsInOrder,
  fillBirthdate,
  QUESTIONNAIRES_KEY,
  readChildren,
  readStorage,
  recordRequests,
  TAB_NAMES_KO,
  tabOf,
  test,
} from "./fixtures";

// 문진표 E2E 보조 테스트(2026-12-13 사용자 요청: 건강검진·구강검진 문진표를 쉬운 설명과 함께 앱에서 작성하고 PDF로 출력·팩스로 보낸다).
// 인수조건은 PRD v1.9의 US-24(문진표 열기·이해) · US-25(답 작성·저장) · US-26(출력·보내기)이고, 판정 테스트 제목은 AC ID로 시작한다.
// QN-n은 PRD에 AC를 두기 전(2026-12-13)의 이름이라 찾기 쉽게 제목에 남긴다.
// - 진입: 검진 탭(/checkups, 2026-12-13 탭 분리) → 검진 카드 펼침(card-details) → questionnaire-open-{formId}
//   → 숨은 탭 화면 /questionnaire?form=&child=&dose=. 하단 탭은 4개(홈·접종·검진·설정) 그대로다.
// - 돌아가기(questionnaire-back)는 '검진'이 보이고 접근 이름은 '돌아가기 검진'이며, 검진 탭 제목(h1)으로 포커스를 보낸다.
// - 답은 기기(localStorage vaccination-app-questionnaires, 버전이 붙은 JSON)에만 저장되고 새로고침 뒤에도 남는다.
//   주민등록번호는 어떤 경로로도 저장하지 않는다. 아이를 지우면 그 아이의 답도 지운다.
// - 웹 "인쇄·PDF 저장"은 숨긴 iframe(questionnaire-print-frame)의 srcdoc에 한국어 원문 문서를 넣고 그 창의 print()를 부른다.
//   인쇄 대화상자가 테스트를 막지 않게 stubIframePrint가 iframe 창의 print를 호출 횟수 기록으로 바꾼다.
// 기준일은 fixture가 고정한 2026-10-18 10:00 KST다. 2025-12-01생은 생후 10개월이라 영유아 건강검진 3차(9~12개월용 문진표)가 붙는다.

const FORM_ID = "infant-checkup-3";
const FORM_TITLE_KO = "영유아건강검진 문진표 (9~12개월용)";
const FORM_NUMBER_KO = "건강검진 실시기준 [별지 제4호의3 서식]";
/** infant-checkup-3의 답할 수 있는 문항 수(아이 정보로 채우는 생년월일 문항 제외) */
const TOTAL_ITEMS = 38;
const PRINT_CALLS_ATTR = "data-e2e-print-calls";
/** infant-checkup-3 제목의 번역(src/data/questionnaires/infant-checkup-3.json) */
const TRANSLATED_TITLES = {
  en: "Infant and Child Health Checkup Questionnaire (for 9–12 months)",
  ja: "乳幼児健康診査 問診票（生後9～12か月用）",
  zh: "婴幼儿健康检查问诊表（9~12个月用）",
} as const;

/** 아이 1명: 2025-12-01생 '하늘'(id c1) */
const ONE_CHILD = JSON.stringify({
  v: 1,
  activeId: "c1",
  children: [
    { id: "c1", name: "하늘", birthdate: "2025-12-01", completed: [] },
  ],
});

/**
 * iframe 창의 print()를 대화상자 대신 호출 횟수 기록(최상위 문서 <html>의 data 속성)으로 바꾼다.
 * 어댑터는 iframe load 뒤 frame.contentWindow.print()를 부르므로 contentWindow getter에서 그 창의 print를 바꿔 끼운다.
 * init script는 iframe 안에서도 돌지만, 그 안의 prototype을 바꾸는 것뿐이라 영향이 없다. 기록은 바꿔 끼운 쪽(최상위) 문서에 남는다.
 */
async function stubIframePrint(page: Page): Promise<void> {
  await page.addInitScript((attr) => {
    const original = Object.getOwnPropertyDescriptor(
      HTMLIFrameElement.prototype,
      "contentWindow"
    );
    const getOriginal = original?.get;
    if (getOriginal === undefined) return;
    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
      configurable: true,
      get(this: HTMLIFrameElement) {
        const view = getOriginal.call(this) as Window | null;
        if (view !== null) {
          view.print = () => {
            // init script 시점에는 documentElement가 아직 없으므로 부를 때 찾는다
            const root = document.documentElement;
            root.setAttribute(
              attr,
              String(Number(root.getAttribute(attr)) + 1)
            );
          };
        }
        return view;
      },
    });
  }, PRINT_CALLS_ATTR);
}

async function printCalls(page: Page): Promise<number> {
  return Number(
    await page.evaluate(
      (attr) => document.documentElement.getAttribute(attr),
      PRINT_CALLS_ATTR
    )
  );
}

async function readQuestionnaires(page: Page): Promise<unknown> {
  const raw = await readStorage(page, QUESTIONNAIRES_KEY);
  return raw === null ? null : JSON.parse(raw);
}

function item(screen: Locator, itemId: string): Locator {
  return screen.getByTestId(`questionnaire-item-${itemId}`);
}

/** 검진 화면(/checkups)에서 검진 카드를 펼쳐 상세(문진표 진입 버튼이 있는 곳)를 돌려준다 */
async function openCardDetails(
  schedule: Locator,
  cardId: string
): Promise<Locator> {
  const card = schedule.getByTestId(`schedule-card-${cardId}`);
  await card.getByTestId("card-toggle").click();
  const details = card.getByTestId("card-details");
  await expect(details).toBeVisible();
  return details;
}

test("AC-25.1 QN-1 홈에서 아이 '하늘'(2025-12-01)을 추가하고 검진 탭의 영유아 건강검진 3차 카드를 펼쳐 문진표를 열면, 하나 고르기·덧붙임 칸·숫자·표·작성자 칸에 적은 답이 기기에 저장되어 새로고침 뒤에도 남고, '인쇄·PDF 저장'은 답이 체크된 한국어 원문 문서를 iframe srcdoc에 넣어 print()를 부르며, 아이를 지우면 답도 지워진다", async ({
  page,
  screenOf,
}) => {
  const errors = collectErrors(page);
  const requests = recordRequests(page);
  await stubIframePrint(page);
  await page.goto("/");
  const form = screenOf("home").getByTestId("home-add-child");
  await fillBirthdate(form, "2025-12-01");
  await form.getByLabel("이름 (선택)").fill("하늘");
  await form.getByTestId("birthdate-submit").click();
  await expect(page).toHaveURL("/schedule");
  // 아이 추가는 접종 탭으로 가므로 검진 탭으로 옮겨 간다
  await tabOf(page, "검진").click();
  await expect(page).toHaveURL("/checkups");

  const details = await openCardDetails(
    screenOf("checkups"),
    "infant-checkup-3"
  );
  const open = details.getByTestId(`questionnaire-open-${FORM_ID}`);
  await expect(open).toHaveAccessibleName(
    `${FORM_TITLE_KO} 문진표 작성 · 0/${TOTAL_ITEMS}`
  );
  await open.click();

  await expect(page).toHaveURL(
    new RegExp(`/questionnaire\\?form=${FORM_ID}&child=[^&]+&dose=3$`)
  );
  const screen = screenOf("questionnaire");
  const title = screen.getByRole("heading", { level: 1 });
  await expect(title).toHaveText(FORM_TITLE_KO);
  await expect(title).toBeFocused();
  await expect(screen.getByTestId("questionnaire-subtitle")).toHaveText(
    "하늘 · 영유아 건강검진 3차"
  );
  await expect(screen.getByTestId("questionnaire-kdst")).toBeVisible();
  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    `0 / ${TOTAL_ITEMS} 작성`
  );
  // 숨은 탭 화면이라 하단 탭은 4개 그대로다
  await expectTabsInOrder(page, TAB_NAMES_KO);

  // 쉬운 설명 토글
  const consent = item(screen, "s1-q1");
  const helpToggle = consent.getByTestId("questionnaire-help-toggle");
  await expect(helpToggle).toHaveAttribute("aria-expanded", "false");
  await expect(consent.getByTestId("questionnaire-help")).toHaveCount(0);
  await helpToggle.click();
  await expect(helpToggle).toHaveAttribute("aria-expanded", "true");
  await expect(consent.getByTestId("questionnaire-help")).toBeVisible();

  // 하나 고르기(radio)
  await consent.getByTestId("questionnaire-option-0").click();
  await expect(consent.getByTestId("questionnaire-option-0")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  // 덧붙임 칸이 있는 보기: 고른 뒤에만 칸이 나타난다
  const premature = item(screen, "s2-q3");
  await expect(
    premature.getByTestId("questionnaire-option-detail-0")
  ).toHaveCount(0);
  await premature.getByTestId("questionnaire-option-0").click();
  await premature.getByTestId("questionnaire-option-detail-0").fill("36주");
  // 숫자(TextInput)
  await item(screen, "s2-q2")
    .getByTestId("questionnaire-text-input")
    .fill("3.2");
  // 표(예방접종 횟수, 칸마다 숫자)
  const grid = item(screen, "s2-q4");
  await grid.getByTestId("questionnaire-grid-0-0").fill("1");
  await grid.getByTestId("questionnaire-grid-0-1").fill("3");
  // 작성자 정보(글자). 주민등록번호는 입력 칸 없이 안내만 있다
  await screen.getByTestId("questionnaire-field-guardianName").fill("홍길동");
  await expect(screen.getByTestId("questionnaire-resident-note")).toBeVisible();
  await expect(
    screen.getByTestId("questionnaire-field-residentNumber")
  ).toHaveCount(0);

  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    `4 / ${TOTAL_ITEMS} 작성`
  );
  const children = await readChildren(page);
  const childId = (children as { children: { id: string }[] }).children[0]?.id;
  expect(childId).toBeTruthy();
  await expect
    .poll(() => readQuestionnaires(page))
    .toEqual({
      v: 1,
      children: {
        [childId ?? ""]: {
          [FORM_ID]: {
            formVersion: 1,
            updatedAt: "2026-10-18",
            respondent: { guardianName: "홍길동" },
            answers: {
              "s1-q1": { choice: 0 },
              "s2-q3": { choice: 0, detail: "36주" },
              "s2-q2": { text: "3.2" },
              "s2-q4": { cells: { "0-0": "1", "0-1": "3" } },
            },
          },
        },
      },
    });
  expect(await readStorage(page, QUESTIONNAIRES_KEY)).not.toContain(
    "residentNumber"
  );

  // 새로고침 뒤에도 답이 남는다
  await page.reload();
  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    `4 / ${TOTAL_ITEMS} 작성`
  );
  await expect(
    item(screen, "s1-q1").getByTestId("questionnaire-option-0")
  ).toHaveAttribute("aria-checked", "true");
  await expect(
    item(screen, "s2-q3").getByTestId("questionnaire-option-detail-0")
  ).toHaveValue("36주");
  await expect(
    item(screen, "s2-q2").getByTestId("questionnaire-text-input")
  ).toHaveValue("3.2");
  await expect(
    item(screen, "s2-q4").getByTestId("questionnaire-grid-0-1")
  ).toHaveValue("3");
  await expect(
    screen.getByTestId("questionnaire-field-guardianName")
  ).toHaveValue("홍길동");

  // 인쇄·PDF 저장: 숨긴 iframe srcdoc에 한국어 원문 문서, 그 창의 print() 호출
  const print = screen.getByTestId("questionnaire-print");
  await expect(print).toHaveAccessibleName("인쇄·PDF 저장");
  await expect(screen.getByTestId("questionnaire-share")).toHaveCount(0);
  // 키보드로 누른다: 인쇄 창이 닫힌 뒤 포커스는 숨긴 iframe이 아니라 이 버튼으로 돌아온다(WCAG 2.4.3)
  await print.focus();
  await page.keyboard.press("Enter");
  const frame = page.locator('iframe[data-testid="questionnaire-print-frame"]');
  await expect(frame).toHaveCount(1);
  await expect.poll(() => printCalls(page)).toBe(1);
  await expect(print).toBeFocused();
  const html = (await frame.getAttribute("srcdoc")) ?? "";
  for (const fragment of [
    FORM_NUMBER_KO,
    FORM_TITLE_KO,
    "하늘",
    "홍길동",
    "☑ 예",
    "☐ 아니요",
    "☑ ① 예",
    "36주",
    "3.2",
    "<td>1</td><td>3</td>",
    "작성일 2026-10-18",
  ]) {
    expect(html, `인쇄 문서에 "${fragment}"가 없다`).toContain(fragment);
  }
  expect(html).not.toContain("http");
  await expect(screen.getByTestId("questionnaire-export-error")).toHaveCount(0);

  // 돌아가기: 검진 화면 제목으로 포커스
  await screen.getByTestId("questionnaire-back").click();
  await expect(page).toHaveURL("/checkups");
  await expect(
    screenOf("checkups").getByRole("heading", { level: 1 })
  ).toBeFocused();

  // 아이를 지우면 그 아이의 문진표 답도 지워진다(답이 하나도 남지 않으면 키 자체가 없어진다)
  await page.getByRole("tab", { name: "설정", exact: true }).click();
  const settings = screenOf("settings");
  await settings.getByTestId("child-delete").click();
  await settings.getByTestId("child-delete-confirm").click();
  await expect.poll(() => readStorage(page, CHILDREN_KEY)).toBeNull();
  await expect.poll(() => readQuestionnaires(page)).toBeNull();

  expectOnlyLocalRequests(requests);
  expect(errors).toEqual([]);
});

test("AC-25.3 QN-2 저장된 답이 있는 문진표에서 '답 지우기'는 그 문항만, '모두 지우기' → 확인은 이 문진표의 답을 모두 지우고(취소하면 그대로) 포커스는 '모두 지우기'로 돌아온다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({
    [CHILDREN_KEY]: ONE_CHILD,
    [QUESTIONNAIRES_KEY]: JSON.stringify({
      v: 1,
      children: {
        c1: {
          [FORM_ID]: {
            formVersion: 1,
            updatedAt: "2026-10-17",
            respondent: { guardianName: "홍길동" },
            answers: {
              "s1-q1": { choice: 1 },
              "s4-q4": { text: "6" },
            },
          },
        },
      },
    }),
  });
  await page.goto(`/questionnaire?form=${FORM_ID}&child=c1&dose=3`);
  const screen = screenOf("questionnaire");
  const progress = screen.getByTestId("questionnaire-progress");
  await expect(progress).toHaveText(`2 / ${TOTAL_ITEMS} 작성`);
  await expect(
    item(screen, "s1-q1").getByTestId("questionnaire-option-1")
  ).toHaveAttribute("aria-checked", "true");

  // 답 지우기: 그 문항만. 키보드로 누르면 사라지는 버튼 대신 같은 카드의 쉬운 설명 토글로 포커스가 간다(WCAG 2.4.3)
  const clearItem = item(screen, "s1-q1").getByTestId(
    "questionnaire-item-clear"
  );
  await expect(clearItem).toHaveAccessibleName(/^답 지우기: 영유아건강검진은 /);
  await clearItem.focus();
  await page.keyboard.press("Enter");
  await expect(progress).toHaveText(`1 / ${TOTAL_ITEMS} 작성`);
  await expect(
    item(screen, "s1-q1").getByTestId("questionnaire-help-toggle")
  ).toBeFocused();
  await expect(
    item(screen, "s1-q1").getByTestId("questionnaire-item-clear")
  ).toHaveCount(0);

  // 모두 지우기 → 취소: 그대로
  const clearAll = screen.getByTestId("questionnaire-clear-all");
  await clearAll.click();
  await expect(screen.getByTestId("questionnaire-clear-group")).toBeVisible();
  await screen.getByTestId("questionnaire-clear-cancel").click();
  await expect(screen.getByTestId("questionnaire-clear-group")).toHaveCount(0);
  await expect(clearAll).toBeFocused();
  await expect(progress).toHaveText(`1 / ${TOTAL_ITEMS} 작성`);

  // 모두 지우기 → 확인: 답과 작성자 정보가 모두 지워지고 키도 없어진다
  await clearAll.click();
  await screen.getByTestId("questionnaire-clear-confirm").click();
  await expect(clearAll).toBeFocused();
  await expect(progress).toHaveText(`0 / ${TOTAL_ITEMS} 작성`);
  await expect(
    screen.getByTestId("questionnaire-field-guardianName")
  ).toHaveValue("");
  await expect.poll(() => readQuestionnaires(page)).toBeNull();
});

test("AC-25.2 (a) QN-3 학생 건강검진 초1(2019-05-01생) 카드를 펼쳐 문진표(초등학생용)를 열면, 표(증상 × 예/아니오)는 행마다 하나만 고르고 바꾼 답이 저장된다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({
    [CHILDREN_KEY]: JSON.stringify({
      v: 1,
      activeId: "c9",
      children: [{ id: "c9", birthdate: "2019-05-01", completed: [] }],
    }),
  });
  await page.goto("/checkups");
  const details = await openCardDetails(
    screenOf("checkups"),
    "school-checkup-1"
  );
  await expect(details.getByTestId(/^questionnaire-open-/)).toHaveCount(2);
  await expect(
    details.getByTestId("questionnaire-open-school-elementary")
  ).toBeVisible();
  await expect(
    details.getByTestId("questionnaire-open-school-dental")
  ).toBeVisible();

  await details.getByTestId("questionnaire-open-school-elementary").click();
  const screen = screenOf("questionnaire");
  await expect(screen.getByRole("heading", { level: 1 })).toHaveText(
    "문진표(초등학생용)"
  );
  await expect(screen.getByTestId("questionnaire-kdst")).toHaveCount(0);
  const symptoms = item(screen, "s1-q6");
  const yes = symptoms.getByTestId("questionnaire-grid-0-option-0");
  const no = symptoms.getByTestId("questionnaire-grid-0-option-1");
  await yes.click();
  await expect(yes).toHaveAttribute("aria-checked", "true");
  await no.click();
  await expect(no).toHaveAttribute("aria-checked", "true");
  await expect(yes).toHaveAttribute("aria-checked", "false");
  await expect
    .poll(() => readQuestionnaires(page))
    .toMatchObject({
      children: {
        c9: {
          "school-elementary": {
            answers: { "s1-q6": { cells: { "0": "1" } } },
          },
        },
      },
    });
});

test("AC-24.5 QN-4 없는 문진표나 없는 아이로 연 /questionnaire는 '문진표를 찾을 수 없어요' 안내와 돌아가기 버튼만 보이고, 돌아가기는 검진 탭으로 간다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: ONE_CHILD });
  for (const query of [
    "form=no-such-form&child=c1",
    `form=${FORM_ID}&child=nobody`,
  ]) {
    await page.goto(`/questionnaire?${query}`);
    const screen = screenOf("questionnaire");
    await expect(screen.getByTestId("questionnaire-not-found")).toHaveText(
      "문진표를 찾을 수 없어요. 아이 정보나 일정이 바뀌었을 수 있어요."
    );
    await expect(screen.getByTestId("questionnaire-progress")).toHaveCount(0);
    await expectTabsInOrder(page, TAB_NAMES_KO);
  }
  await screenOf("questionnaire").getByTestId("questionnaire-back").click();
  await expect(page).toHaveURL("/checkups");
});

test("AC-24.6 QN-5 Tab 순서: 검진 탭에서 펼친 검진 카드의 토글 다음 정지점이 문진표 버튼이고, 문진표 화면은 헤더(아이 추가·테마·언어) → 돌아가기 → 제목 다음 작성자 입력 칸 → 문항마다 쉬운 설명 → 보기(하나 고르기는 한 정지점) 순이다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: ONE_CHILD });
  await page.goto("/checkups");
  const card = screenOf("checkups").getByTestId(
    "schedule-card-infant-checkup-3"
  );
  const toggle = card.getByTestId("card-toggle");
  await toggle.click();
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Tab");
  const open = card.getByTestId(`questionnaire-open-${FORM_ID}`);
  await expect(open).toBeFocused();
  await page.keyboard.press("Enter");

  const screen = screenOf("questionnaire");
  await expect(screen.getByRole("heading", { level: 1 })).toBeFocused();
  const afterTitle = [
    screen.getByTestId("questionnaire-field-guardianPhone"),
    screen.getByTestId("questionnaire-field-guardianName"),
    screen.getByTestId("questionnaire-field-relationship"),
    screen.getByTestId("questionnaire-field-email"),
    item(screen, "s1-q1").getByTestId("questionnaire-help-toggle"),
    item(screen, "s1-q1").getByTestId("questionnaire-option-0"),
    item(screen, "s1-q2").getByTestId("questionnaire-help-toggle"),
  ];
  for (const target of afterTitle) {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
  }

  // 처음부터: 헤더 → 돌아가기
  await page.reload();
  await expect(screen.getByRole("heading", { level: 1 })).toBeVisible();
  const fromTop = [
    screen.getByTestId("header-add-child-button"),
    screen.getByTestId("header-theme-toggle"),
    screen.getByTestId("header-language-button"),
    screen.getByTestId("questionnaire-back"),
    screen.getByTestId("questionnaire-field-guardianPhone"),
  ];
  for (const target of fromTop) {
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
  }
});

for (const locale of ["en", "ja", "zh"] as const) {
  test(`AC-24.3 QN-6 ${locale}: 제목은 그 언어로 번역되어 있고, 문항 카드의 한국어 원문 줄은 한국어 부분에 lang="ko-KR"이 붙어 화면 낭독기가 한국어로 읽고(WCAG 3.1.2), 쉬운 설명 버튼 이름에는 문항이 붙는다(WCAG 2.4.6)`, async ({
    page,
    seed,
    screenOf,
  }) => {
    await seed({
      [CHILDREN_KEY]: ONE_CHILD,
      "vaccination-app-locale": locale,
    });
    await page.goto(`/questionnaire?form=${FORM_ID}&child=c1&dose=3`);
    await expect(
      screenOf("questionnaire").getByRole("heading", { level: 1 })
    ).toHaveText(TRANSLATED_TITLES[locale]);
    const card = item(screenOf("questionnaire"), "s1-q1");
    const original = card.getByTestId("questionnaire-item-original");
    await expect(original).toBeVisible();

    const langs = await original.evaluate((element) => {
      const korean = element.querySelector("[lang]");
      return {
        line: element.closest("[lang]")?.getAttribute("lang") ?? null,
        korean: korean?.getAttribute("lang") ?? null,
        koreanText: korean?.textContent ?? "",
      };
    });
    expect(langs.korean).toBe("ko-KR");
    expect(langs.koreanText).toMatch(/^영유아건강검진은 /);
    expect(langs.line).not.toMatch(/^ko/);

    const toggle = card.getByTestId("questionnaire-help-toggle");
    const visible = (await toggle.innerText()).trim();
    await expect(toggle).toHaveAccessibleName(
      new RegExp(`^${visible}: [^:]{8,}`)
    );
  });
}

// ---- PRD v1.9 US-24~US-26 동선 테스트(2026-12-13) ----

/** 아이 2명: 2025-12-01생 '하늘'(c1, 선택됨) · 2023-06-01생 '바다'(c2, 생후 40개월 = 영유아 구강검진 2차 30~41개월) */
const TWO_CHILDREN = JSON.stringify({
  v: 1,
  activeId: "c1",
  children: [
    { id: "c1", name: "하늘", birthdate: "2025-12-01", completed: [] },
    { id: "c2", name: "바다", birthdate: "2023-06-01", completed: [] },
  ],
});

test("AC-24.1 아이 '하늘'(2025-12-01)의 검진 탭에서 영유아 건강검진 3차 카드를 펼치면 문진표 버튼(이름 '{제목} 문진표 작성 · 0/38')이 있고, 누르면 /questionnaire?form=infant-checkup-3&child=c1&dose=3에서 제목(h1)에 포커스가 가며 부제·쉬운 소개·기기 저장 안내·K-DST 안내·진행 '0 / 38 작성'이 보이고 하단 탭은 4개(홈·접종·검진·설정) 그대로다. 돌아가기('검진'이 보이고 이름은 '돌아가기 검진')는 검진 탭 제목으로 포커스를 보낸다", async ({
  page,
  seed,
  screenOf,
}) => {
  const errors = collectErrors(page);
  await seed({ [CHILDREN_KEY]: ONE_CHILD });
  await page.goto("/checkups");
  const details = await openCardDetails(
    screenOf("checkups"),
    "infant-checkup-3"
  );
  const open = details.getByTestId(`questionnaire-open-${FORM_ID}`);
  await expect(open).toHaveAccessibleName(
    `${FORM_TITLE_KO} 문진표 작성 · 0/${TOTAL_ITEMS}`
  );
  await open.click();
  await expect(page).toHaveURL(
    `/questionnaire?form=${FORM_ID}&child=c1&dose=3`
  );
  const screen = screenOf("questionnaire");
  const title = screen.getByRole("heading", { level: 1 });
  await expect(title).toHaveText(FORM_TITLE_KO);
  await expect(title).toBeFocused();
  await expect(screen.getByTestId("questionnaire-subtitle")).toHaveText(
    "하늘 · 영유아 건강검진 3차"
  );
  const intro = screen.getByTestId("questionnaire-intro");
  await expect(intro).toContainText(
    "생후 9~12개월에 받는 영유아 건강검진 3차 때 내는 문진표예요."
  );
  await expect(intro).toContainText("답은 이 기기에만 저장돼요.");
  await expect(screen.getByTestId("questionnaire-kdst")).toHaveText(
    "발달선별검사(K-DST) 문항은 검진기관에서 따로 작성해요."
  );
  await expect(screen.getByTestId("questionnaire-student-note")).toHaveCount(0);
  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    `0 / ${TOTAL_ITEMS} 작성`
  );
  await expectTabsInOrder(page, TAB_NAMES_KO);
  const back = screen.getByTestId("questionnaire-back");
  await expect(back).toHaveText(/검진/);
  await expect(back).toHaveAccessibleName("돌아가기 검진");
  await back.click();
  await expect(page).toHaveURL("/checkups");
  await expect(
    screenOf("checkups").getByRole("heading", { level: 1 })
  ).toBeFocused();
  expect(errors).toEqual([]);
});

test("AC-24.2 문항 카드의 '쉬운 설명'(이름 '쉬운 설명: 3. 아이가 미숙아로 태어났습니까?')은 처음에 접혀 있고(aria-expanded=false), 누르면 쉬운 말 설명(미숙아 = 임신 37주 전)이 펼쳐지며 다시 누르면 접힌다. 설명을 펼쳐도 답은 저장되지 않는다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: ONE_CHILD });
  await page.goto(`/questionnaire?form=${FORM_ID}&child=c1&dose=3`);
  const premature = item(screenOf("questionnaire"), "s2-q3");
  const toggle = premature.getByTestId("questionnaire-help-toggle");
  await expect(toggle).toHaveAccessibleName(
    "쉬운 설명: 3. 아이가 미숙아로 태어났습니까?"
  );
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(premature.getByTestId("questionnaire-help")).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(premature.getByTestId("questionnaire-help")).toHaveText(
    /^미숙아는 임신 37주가 되기 전에 태어난 아기예요\./
  );
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(premature.getByTestId("questionnaire-help")).toHaveCount(0);
  expect(await readStorage(page, QUESTIONNAIRES_KEY)).toBeNull();
});

test("AC-24.4 학생 건강검진: 초1(2019-05-01생) 카드는 날짜가 학년도(2026년 3월 1일 ~ 2027년 2월 28일)이고 펼치면 문진표(초등학생용)·구강검진 문진표 버튼 2개가 있으며, 초등학생용은 K-DST·본인 작성 안내가 없다. 중1(2013-05-01생)의 중·고등학생용 문진표는 '학생 본인이 작성하는 문진표예요' 안내와 학교 이름·학년·반·번호·성별 칸이 있다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({
    [CHILDREN_KEY]: JSON.stringify({
      v: 1,
      activeId: "c9",
      children: [
        { id: "c9", birthdate: "2019-05-01", completed: [] },
        { id: "c8", name: "중학생", birthdate: "2013-05-01", completed: [] },
      ],
    }),
  });
  await page.goto("/checkups");
  const checkups = screenOf("checkups");
  await expect(
    checkups
      .getByTestId("schedule-card-school-checkup-1")
      .getByTestId("schedule-date")
  ).toHaveText("2026년 3월 1일 ~ 2027년 2월 28일");
  const details = await openCardDetails(checkups, "school-checkup-1");
  await expect(details.getByTestId(/^questionnaire-open-/)).toHaveCount(2);
  await expect(
    details.getByTestId("questionnaire-open-school-elementary")
  ).toHaveAccessibleName("문진표(초등학생용) 문진표 작성 · 0/11");
  await expect(
    details.getByTestId("questionnaire-open-school-dental")
  ).toHaveAccessibleName(/^구강검진 문진표 문진표 작성 · 0\/\d+$/);
  await details.getByTestId("questionnaire-open-school-elementary").click();
  const screen = screenOf("questionnaire");
  await expect(screen.getByRole("heading", { level: 1 })).toHaveText(
    "문진표(초등학생용)"
  );
  await expect(screen.getByTestId("questionnaire-kdst")).toHaveCount(0);
  await expect(screen.getByTestId("questionnaire-student-note")).toHaveCount(0);
  await page.goto("/questionnaire?form=school-secondary&child=c8&dose=3");
  await expect(screen.getByRole("heading", { level: 1 })).toHaveText(
    "문진표(중학생ㆍ고등학생용)"
  );
  await expect(screen.getByTestId("questionnaire-subtitle")).toHaveText(
    "중학생 · 학생 건강검진 (중학교 1학년)"
  );
  await expect(screen.getByTestId("questionnaire-student-note")).toHaveText(
    "학생 본인이 작성하는 문진표예요. 아이와 함께 작성하세요."
  );
  for (const key of ["schoolName", "gradeClassNumber"]) {
    await expect(
      screen.getByTestId(`questionnaire-field-${key}`)
    ).toBeVisible();
  }
  await expect(screen.getByTestId("questionnaire-sex-male")).toBeVisible();
  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    "0 / 11 작성"
  );
});

test("AC-25.2 (b) 영유아 구강검진 2차(바다, 2023-06-01생) 문진표의 '여러 개 고르기' 문항(10. 어제 이를 닦은 때)은 checkbox 5개이고 둘을 고르면 둘 다 checked·진행 1, 하나를 다시 누르면 빠지며, 저장값은 고른 보기 번호 목록이다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: TWO_CHILDREN });
  await page.goto("/questionnaire?form=infant-dental-2&child=c2&dose=2");
  const screen = screenOf("questionnaire");
  await expect(screen.getByRole("heading", { level: 1 })).toHaveText(
    "영유아 구강검진 문진표 (30-41개월)"
  );
  const brushing = item(screen, "s3-q10");
  const boxes = brushing.getByRole("checkbox");
  await expect(boxes).toHaveCount(5);
  await brushing.getByTestId("questionnaire-option-0").click();
  await brushing.getByTestId("questionnaire-option-4").click();
  await expect(brushing.getByTestId("questionnaire-option-0")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  await expect(brushing.getByTestId("questionnaire-option-4")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    "1 / 15 작성"
  );
  await expect
    .poll(() => readQuestionnaires(page))
    .toMatchObject({
      children: {
        c2: {
          "infant-dental-2": { answers: { "s3-q10": { choices: [0, 4] } } },
        },
      },
    });
  await brushing.getByTestId("questionnaire-option-0").click();
  await expect(brushing.getByTestId("questionnaire-option-0")).toHaveAttribute(
    "aria-checked",
    "false"
  );
  await expect
    .poll(() => readQuestionnaires(page))
    .toMatchObject({
      children: {
        c2: { "infant-dental-2": { answers: { "s3-q10": { choices: [4] } } } },
      },
    });
});

test("AC-25.4 답은 아이별로 따로 저장된다: 하늘·바다가 각자 답한 뒤 칩을 바꿔 열어도 서로의 답이 보이지 않고, 설정에서 바다를 지우면 바다의 답만 지워지며 하늘의 답은 남는다. 하늘까지 지우면 문진표 키가 없어진다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: TWO_CHILDREN });
  await page.goto(`/questionnaire?form=${FORM_ID}&child=c1&dose=3`);
  const screen = screenOf("questionnaire");
  await item(screen, "s1-q1").getByTestId("questionnaire-option-0").click();
  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    `1 / ${TOTAL_ITEMS} 작성`
  );
  await page.goto("/questionnaire?form=infant-dental-2&child=c2&dose=2");
  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    "0 / 15 작성"
  );
  await item(screen, "s3-q10").getByTestId("questionnaire-option-1").click();
  await expect
    .poll(() => readQuestionnaires(page))
    .toEqual({
      v: 1,
      children: {
        c1: {
          [FORM_ID]: {
            formVersion: 1,
            updatedAt: "2026-10-18",
            respondent: {},
            answers: { "s1-q1": { choice: 0 } },
          },
        },
        c2: {
          "infant-dental-2": {
            formVersion: 1,
            updatedAt: "2026-10-18",
            respondent: {},
            answers: { "s3-q10": { choices: [1] } },
          },
        },
      },
    });
  // 설정에서 바다 삭제 → 바다의 답만 지워진다
  await page.getByRole("tab", { name: "설정", exact: true }).click();
  const settings = screenOf("settings");
  await settings.getByRole("button", { name: "바다 삭제" }).click();
  await settings.getByTestId("child-delete-confirm").click();
  await expect
    .poll(() => readQuestionnaires(page))
    .toEqual({
      v: 1,
      children: {
        c1: {
          [FORM_ID]: {
            formVersion: 1,
            updatedAt: "2026-10-18",
            respondent: {},
            answers: { "s1-q1": { choice: 0 } },
          },
        },
      },
    });
  // 남은 하늘의 문진표는 답 그대로
  await page.goto(`/questionnaire?form=${FORM_ID}&child=c1&dose=3`);
  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    `1 / ${TOTAL_ITEMS} 작성`
  );
  await page.getByRole("tab", { name: "설정", exact: true }).click();
  await settings.getByRole("button", { name: "하늘 삭제" }).click();
  await settings.getByTestId("child-delete-confirm").click();
  await expect.poll(() => readStorage(page, CHILDREN_KEY)).toBeNull();
  await expect.poll(() => readQuestionnaires(page)).toBeNull();
});

test("AC-26.1 웹 '인쇄·PDF 저장'(공유 버튼 없음)을 누르면 숨긴 iframe(questionnaire-print-frame)의 srcdoc에 저장된 답이 ☑로 체크된 한국어 원문 문서(서식 번호·제목·아이 이름·작성자·덧붙임 값·표·작성일, 주민등록번호 빈칸)를 넣고 그 창의 print()를 한 번 부르며, 포커스는 버튼으로 돌아오고 바깥 주소(http)·바깥 요청·오류가 없다", async ({
  page,
  seed,
  screenOf,
}) => {
  const errors = collectErrors(page);
  const requests = recordRequests(page);
  await stubIframePrint(page);
  await seed({
    [CHILDREN_KEY]: ONE_CHILD,
    [QUESTIONNAIRES_KEY]: JSON.stringify({
      v: 1,
      children: {
        c1: {
          [FORM_ID]: {
            formVersion: 1,
            updatedAt: "2026-10-17",
            respondent: { guardianName: "홍길동", relationship: "모" },
            answers: {
              "s1-q1": { choice: 0 },
              "s2-q3": { choice: 0, detail: "재태연령 35주 2일" },
              "s2-q4": { cells: { "0-0": "1", "0-1": "3" } },
            },
          },
        },
      },
    }),
  });
  await page.goto(`/questionnaire?form=${FORM_ID}&child=c1&dose=3`);
  const screen = screenOf("questionnaire");
  await expect(screen.getByTestId("questionnaire-progress")).toHaveText(
    `3 / ${TOTAL_ITEMS} 작성`
  );
  await expect(screen.getByTestId("questionnaire-share")).toHaveCount(0);
  const print = screen.getByTestId("questionnaire-print");
  await expect(print).toHaveAccessibleName("인쇄·PDF 저장");
  await print.click();
  const frame = page.locator('iframe[data-testid="questionnaire-print-frame"]');
  await expect(frame).toHaveCount(1);
  await expect.poll(() => printCalls(page)).toBe(1);
  await expect(print).toBeFocused();
  const html = (await frame.getAttribute("srcdoc")) ?? "";
  for (const fragment of [
    '<html lang="ko">',
    FORM_NUMBER_KO,
    FORM_TITLE_KO,
    "하늘",
    // 아이 정보로 채우는 생년월일 문항(한국어 날짜 표기)
    "2025년 12월 1일",
    "홍길동",
    "☑ 예",
    '<li class="with-detail">☑ ① 예 (',
    "재태연령 35주 2일",
    "<td>1</td><td>3</td>",
    "작성일 2026-10-18",
    // 주민등록번호는 앱에 없으므로 빈칸이다(손으로 적는다)
    '<th scope="row">주민등록번호</th><td></td>',
    '<th scope="row">수검자와의 관계</th><td>모</td>',
  ]) {
    expect(html, `인쇄 문서에 "${fragment}"가 없다`).toContain(fragment);
  }
  expect(html).not.toContain("http");
  await expect(screen.getByTestId("questionnaire-export-error")).toHaveCount(0);
  // 다시 누르면 이전 iframe을 지우고 새로 만든다(인쇄 창이 하나)
  await print.click();
  await expect.poll(() => printCalls(page)).toBe(2);
  await expect(frame).toHaveCount(1);
  expectOnlyLocalRequests(requests);
  expect(errors).toEqual([]);
});
