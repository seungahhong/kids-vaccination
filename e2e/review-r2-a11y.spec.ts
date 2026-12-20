import type { Page } from "@playwright/test";

import {
  CHILDREN_KEY,
  collectErrors,
  expect,
  fillBirthdate,
  readStorage,
  tabOf,
  test,
} from "./fixtures";

// 리뷰 라운드 2 회귀 테스트: R2-01 떠난 탭 화면의 키보드 포커스, R2-05 0건 필터의 빈 tabpanel, R2-06 삭제 결과 고지.
// AC 판정 테스트가 아니므로 제목은 리뷰 ID(R2-xx)로 시작해 PRD §7.3 AC 집계(^AC-n.m)에 들어가지 않는다.
// 기준 환경은 fixtures(ENV-E2E, 시계 2026-10-18 10:00 KST)와 같고, 화면 요소는 screenOf(...) 범위에서 찾는다(AD-08).
// 웹에서 떠난 탭 화면은 언마운트되지 않고 활성 화면 뒤에 겹쳐 남는다(조상 aria-hidden="true"만 붙음, 리뷰 R2-01 원인 사슬).
// "떠난 화면 안"은 그 라이브러리 표시(aria-hidden 조상)로 판정한다. 그래서 수정 방식과 무관하게 같은 기준으로 RED·GREEN을 본다.
// 2026-12-13: 하단 탭은 홈·접종(/schedule)·검진(/checkups)·설정 4개다(일정 탭 분리, 종류 필터 삭제). 접종·검진 탭 이름에는 "곧" 건수가
// 붙을 수 있어("접종, 곧 8건") 하단 탭은 tabOf로 찾는다. 두 화면은 같은 ScheduleView라 Tab 순서 계약(R2-01·R2-05)을 두 화면에서 본다.

const BIRTHDATE_KEY = "vaccination-app-birthdate";
const CARD_SELECTOR = '[data-testid^="schedule-card-"]';

/**
 * 접종·검진 탭 화면(고정 시각 2026-10-18). cards·otherCards는 생년월일 2026-04-30의 이 탭·다른 탭 카드 수이고,
 * newbornCards·newbornFirstCard는 오늘 태어난 아이(2026-10-18, 지난 카드 0장)의 카드 수와 '전체'의 첫 카드다.
 * screenStops는 생년월일 2026-04-30일 때 화면 안의 Tab 정지점 수다:
 *   헤더 3(아이 추가·테마·언어, FR-15·16) + 출처 링크 2(U-38, 탭별 2개) + 아이 칩 1 + 상태 필터 1
 *   + 완료 체크박스(지난 카드에는 없다, U-34) + 카드 토글. 접종 3+2+1+1+28+41 = 76, 검진 3+2+1+1+19+20 = 46
 * 한 바퀴는 여기에 하단 탭 4와 body 1을 더한 것이고(접종 81, 검진 51), presses는 R2-01이 누르는 Tab 횟수다(두 바퀴보다 넉넉하게)
 */
const SCHEDULE_TABS = [
  {
    label: "접종",
    other: "검진",
    path: "/schedule",
    screen: "schedule",
    otherScreen: "checkups",
    cards: 41,
    otherCards: 20,
    screenStops: 76,
    presses: 200,
    newbornCards: 41,
    newbornFirstCard: "bcg-1",
  },
  {
    label: "검진",
    other: "접종",
    path: "/checkups",
    screen: "checkups",
    otherScreen: "schedule",
    cards: 20,
    otherCards: 41,
    screenStops: 46,
    presses: 110,
    newbornCards: 20,
    newbornFirstCard: "infant-checkup-1",
  },
] as const;

/** Tab 한 번 뒤의 포커스 위치 */
type FocusStop = {
  /** 포커스가 있는 화면(screen-*)의 testID. 화면 밖이면 하단 탭 "tab-bar", 아무것도 없으면 "body", 그 밖은 "other" */
  readonly where: string;
  /** 자신이나 조상에 aria-hidden="true"가 있다(떠난 탭 화면 안이다) */
  readonly hidden: boolean;
  /** 요소 요약: data-testid, 없으면 "role:텍스트" */
  readonly element: string;
};

/** document.activeElement의 위치를 요약한다 */
async function focusStop(page: Page): Promise<FocusStop> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (element === null || element === document.body) {
      return { where: "body", hidden: false, element: "body" };
    }
    const screen = element.closest('[data-testid^="screen-"]');
    const role = element.getAttribute("role");
    const outside = role === "tab" ? "tab-bar" : "other";
    return {
      where: screen?.getAttribute("data-testid") ?? outside,
      hidden: element.closest('[aria-hidden="true"]') !== null,
      element:
        element.getAttribute("data-testid") ??
        `${role ?? element.tagName.toLowerCase()}:${(element.textContent ?? "").trim()}`,
    };
  });
}

/** keys를 차례로 누르고 매번 포커스 위치를 기록한다 */
async function pressAndTrack(
  page: Page,
  keys: readonly string[]
): Promise<FocusStop[]> {
  const stops: FocusStop[] = [];
  for (const key of keys) {
    await page.keyboard.press(key);
    stops.push(await focusStop(page));
  }
  return stops;
}

/** 위치별 정지 횟수(판정 근거로 annotation에 남긴다) */
function countByWhere(stops: readonly FocusStop[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { where } of stops) counts[where] = (counts[where] ?? 0) + 1;
  return counts;
}

/** 온전한 한 바퀴(body 다음 정지점부터 다음 body 직전까지)마다의 위치별 정지 횟수 */
function lapsBetweenBody(
  stops: readonly FocusStop[]
): Record<string, number>[] {
  const laps: Record<string, number>[] = [];
  let current: FocusStop[] | null = null;
  for (const stop of stops) {
    if (stop.where !== "body") {
      current?.push(stop);
      continue;
    }
    if (current !== null) laps.push(countByWhere(current));
    current = [];
  }
  return laps;
}

// ---------------------------------------------------------------------------
// R2-01 떠난 탭 화면은 Tab 순서·보조기기에서 빠진다(웹)
// ---------------------------------------------------------------------------

for (const tab of SCHEDULE_TABS) {
  test(`R2-01 홈 → 설정 → ${tab.other} → ${tab.label} 순으로 네 탭을 모두 연 뒤 ${tab.label} 화면에서 Tab을 ${tab.presses}번(두 바퀴 이상) 눌러도 포커스는 보이는 ${tab.label} 화면·하단 탭과 한 바퀴 끝의 body에만 가고, 떠난 홈·설정·${tab.other} 화면(aria-hidden) 안의 컨트롤에는 한 번도 가지 않는다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    await seed({ [BIRTHDATE_KEY]: "2026-04-30" });
    const errors = collectErrors(page);
    await page.goto("/");
    // v1.7(FR-16): 아이가 있으면 홈은 저장된 아이 목록(child-shortcut), 설정은 아이별 삭제 버튼(child-delete)이다
    await expect(screenOf("home").getByTestId("child-shortcut")).toBeVisible();
    await tabOf(page, "설정").click();
    await expect(
      screenOf("settings").getByTestId("child-delete")
    ).toBeVisible();
    await tabOf(page, tab.other).click();
    await expect(screenOf(tab.otherScreen).locator(CARD_SELECTOR)).toHaveCount(
      tab.otherCards
    );
    await tabOf(page, tab.label).click();
    await expect(page).toHaveURL(tab.path);
    const schedule = screenOf(tab.screen);
    await expect(schedule.locator(CARD_SELECTOR)).toHaveCount(tab.cards);
    // 전제(리뷰 실측 1): 떠난 세 화면은 포커스 가능한 컨트롤과 함께 DOM에 남아 있다
    await expect(screenOf("home").getByTestId("child-shortcut")).toHaveCount(1);
    await expect(screenOf("settings").getByTestId("child-delete")).toHaveCount(
      1
    );
    await expect(
      screenOf(tab.otherScreen).getByTestId("card-toggle")
    ).toHaveCount(tab.otherCards);

    // 한 바퀴의 Tab 정지점 수는 SCHEDULE_TABS 주석에 있다(접종 81, 검진 51). 종류 필터가 없어지고 출처 링크가 탭별 2개가 되어
    // 한 화면 57장이던 때(260번)보다 줄었다
    const stops = await pressAndTrack(
      page,
      Array<string>(tab.presses).fill("Tab")
    );

    const counts = countByWhere(stops);
    test.info().annotations.push({
      type: "tab-stops",
      description: JSON.stringify(counts),
    });
    expect(stops.filter((stop) => stop.hidden)).toEqual([]);
    expect(Object.keys(counts).sort()).toEqual(
      ["body", `screen-${tab.screen}`, "tab-bar"].sort()
    );
    // 한 바퀴의 끝(body)을 세 번 지나 온전한 바퀴가 두 번이고, 바퀴마다 화면 안 정지점 수와 하단 탭 4개가 같다
    // (종류 필터 정지점이 없고 출처 링크가 2개라는 것까지 이 수로 고정된다. Tab 순서를 바꾸면 screenStops를 함께 고친다)
    expect(counts.body).toBe(3);
    const lap = { [`screen-${tab.screen}`]: tab.screenStops, "tab-bar": 4 };
    expect(lapsBetweenBody(stops)).toEqual([lap, lap]);
    expect(errors).toEqual([]);
  });
}

test("R2-01 접종 화면 마지막 카드에서 리뷰가 실측한 키 순서(Tab×3 → Enter → Tab → Enter)를 눌러도 떠난 설정 화면의 삭제 버튼·확인 상자·확인에 닿지 않아 아이가 삭제되지 않는다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [BIRTHDATE_KEY]: "2026-04-30" });
  await page.goto("/settings");
  const settings = screenOf("settings");
  await expect(settings.getByTestId("child-delete")).toBeVisible();
  await tabOf(page, "접종").click();
  await expect(page).toHaveURL("/schedule");
  const schedule = screenOf("schedule");
  const toggles = schedule.getByTestId("card-toggle");
  await expect(toggles).toHaveCount(41);
  await toggles.last().focus();
  await expect(toggles.last()).toBeFocused();

  // 예전에는 Tab 세 번이 떠난 설정 화면의 삭제 버튼에 닿았다. 지금은 하단 탭(홈 → 접종 → 검진)으로 가서 Enter가 탭을 바꿀 뿐이다
  const keys = ["Tab", "Tab", "Tab", "Enter", "Tab", "Enter"] as const;
  const stops = await pressAndTrack(page, keys);

  test.info().annotations.push({
    type: "key-path",
    description: stops
      .map((stop, index) => `${keys[index]} → ${stop.where}/${stop.element}`)
      .join(" | "),
  });
  expect(stops.filter((stop) => stop.hidden)).toEqual([]);
  // 확인 단계가 열리지 않았고 아이·저장값이 그대로다(예전에는 접종 화면이 갑자기 빈 상태가 됐다)
  await expect(settings.getByTestId("child-row")).toHaveCount(1);
  await expect(settings.getByTestId("child-delete-confirm")).toHaveCount(0);
  await expect(schedule.getByTestId("schedule-empty")).toHaveCount(0);
  expect(await readStorage(page, CHILDREN_KEY)).not.toBeNull();
});

test("R2-01 탭을 오가도 화면 상태(필터 '지남'·bcg-1 펼침)는 그대로이고, 다시 연 화면의 컨트롤은 Tab으로 차례로 포커스되며 떠난 화면의 컨트롤은 focus()로도 포커스되지 않는다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [BIRTHDATE_KEY]: "2026-04-30" });
  await page.goto("/schedule");
  const schedule = screenOf("schedule");
  const settings = screenOf("settings");
  const cards = schedule.locator(CARD_SELECTOR);
  const pastFilter = schedule.getByTestId("filter-past");
  const bcg1Toggle = schedule
    .getByTestId("schedule-card-bcg-1")
    .getByTestId("card-toggle");
  await expect(cards).toHaveCount(41);
  await schedule.getByRole("tab", { name: "지남", exact: true }).click();
  await expect(cards).toHaveCount(13);
  await bcg1Toggle.click();
  await expect(bcg1Toggle).toHaveAttribute("aria-expanded", "true");

  await tabOf(page, "설정").click();
  await expect(page).toHaveURL("/settings");
  await settings.getByTestId("theme-option-light").focus();
  await expect(settings.getByTestId("theme-option-light")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(settings.getByTestId("locale-option-ko")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(settings.getByTestId("child-delete")).toBeFocused();
  // 떠난 접종 화면의 컨트롤은 스크립트 focus()로도 포커스되지 않는다
  await pastFilter.focus();
  await expect(pastFilter).not.toBeFocused();
  await expect(settings.getByTestId("child-delete")).toBeFocused();

  await tabOf(page, "접종").click();
  await expect(page).toHaveURL("/schedule");
  // 화면을 언마운트하지 않으므로 필터·펼침 상태가 그대로다
  await expect(pastFilter).toHaveAttribute("aria-selected", "true");
  await expect(cards).toHaveCount(13);
  await expect(bcg1Toggle).toHaveAttribute("aria-expanded", "true");
  // 다시 연 접종 화면의 컨트롤은 다시 포커스되고 Tab 순서도 돌아온다(지난 카드는 완료 체크박스가 없어 바로 토글이다, U-34)
  await pastFilter.focus();
  await expect(pastFilter).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(bcg1Toggle).toBeFocused();
  // 이번에는 떠난 설정 화면의 컨트롤이 포커스되지 않는다
  await settings.getByTestId("child-delete").focus();
  await expect(settings.getByTestId("child-delete")).not.toBeFocused();
  await expect(bcg1Toggle).toBeFocused();
});

test("R2-01 홈 추가 폼에 2024-01-31을 넣고 제출 버튼에 Enter를 눌러 접종 화면으로 가면 포커스가 떠난 홈 화면(aria-hidden)의 제출 버튼에 남지 않고 접종 화면 제목(h1)으로 옮겨 가며(R4-03), 다음 Tab은 제목 다음의 첫 컨트롤(제목 아래 안내 줄의 첫 출처 링크 질병관리청, 2026-12-05)로 간다", async ({
  page,
  screenOf,
}) => {
  await page.goto("/");
  await fillBirthdate(screenOf("home"), "2024-01-31");
  const submit = screenOf("home").getByTestId("birthdate-submit");
  await expect(submit).not.toHaveAttribute("aria-disabled");
  await submit.focus();
  await expect(submit).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(page).toHaveURL("/schedule");
  await expect(screenOf("schedule").locator(CARD_SELECTOR)).toHaveCount(41);
  // 리뷰 실측 3: 예전에는 activeElement가 떠난 홈 화면의 birthdate-submit에 남았다
  await expect.poll(async () => (await focusStop(page)).hidden).toBe(false);
  // R4-03: 사라진 제출 버튼 대신 접종 화면 제목에 포커스가 있다(예전에는 body라 다음 Tab이 헤더의 첫 버튼이었다)
  await expect(
    screenOf("schedule").getByRole("heading", { level: 1 })
  ).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await focusStop(page)).toEqual({
    where: "screen-schedule",
    hidden: false,
    element: "disclaimer-source-link-kdca",
  });
});

// ---------------------------------------------------------------------------
// R2-05 결과 0건 필터의 빈 tabpanel(WAI-ARIA APG 탭 패턴)
// ---------------------------------------------------------------------------

for (const tab of SCHEDULE_TABS) {
  test(`R2-05 ${tab.label} 탭의 결과 0건 필터(생년월일 2026-10-18 + '지남')에서는 빈 목록 패널(role tabpanel, 이름 '지남')이 tabindex 0이라 선택 탭에서 Tab을 누르면 패널에 포커스가 가고, 결과가 있는 필터에서는 패널이 Tab 정지점이 아니라 첫 카드 ${tab.newbornFirstCard}의 완료 체크박스로 간다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    await seed({ [BIRTHDATE_KEY]: "2026-10-18" });
    const errors = collectErrors(page);
    await page.goto(tab.path);
    const schedule = screenOf(tab.screen);
    const panel = schedule.getByRole("tabpanel");
    const cards = schedule.locator(CARD_SELECTOR);
    const filter = (key: string) => schedule.getByTestId(`filter-${key}`);
    await expect(cards).toHaveCount(tab.newbornCards);

    await filter("all").focus();
    await page.keyboard.press("End");
    await expect(filter("past")).toBeFocused();
    await expect(filter("past")).toHaveAttribute("aria-selected", "true");
    await expect(cards).toHaveCount(0);

    await page.keyboard.press("Tab");
    await expect(panel).toBeFocused();
    await expect(panel).toHaveAccessibleName("지남");
    await expect(panel).toHaveAttribute("tabindex", "0");
    await page.keyboard.press("Shift+Tab");
    await expect(filter("past")).toBeFocused();

    // 결과가 있는 필터에서는 패널이 Tab 정지점이 아니다(첫 정지점은 첫 카드의 완료 체크박스, R1-04 계약·FR-14)
    await page.keyboard.press("Home");
    await expect(filter("all")).toHaveAttribute("aria-selected", "true");
    await expect(cards).toHaveCount(tab.newbornCards);
    await expect(panel).not.toHaveAttribute("tabindex");
    await page.keyboard.press("Tab");
    await expect(
      schedule
        .getByTestId(`schedule-card-${tab.newbornFirstCard}`)
        .getByTestId("complete-checkbox")
    ).toBeFocused();
    expect(errors).toEqual([]);
  });
}

// ---------------------------------------------------------------------------
// R2-06 생년월일 삭제 결과 고지(WCAG 4.1.3 상태 메시지)
// ---------------------------------------------------------------------------

test("R2-06 설정의 아이 수 문구(settings-children-count)는 aria-live='polite' 영역이라 아이 삭제 → '확인'으로 지우면 같은 요소의 내용이 '저장된 아이 0명 (최대 10명)'으로 바뀌어 결과가 화면 낭독기에 알려진다(v1.7 FR-16)", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [BIRTHDATE_KEY]: "2024-01-31" });
  const errors = collectErrors(page);
  await page.goto("/settings");
  const settings = screenOf("settings");
  const value = settings
    .getByTestId("settings-children-count")
    .locator('[aria-live="polite"]');
  await expect(value).toHaveText("저장된 아이 1명 (최대 10명)");
  const before = await value.elementHandle();

  await settings.getByTestId("child-delete").click();
  await settings.getByTestId("child-delete-confirm").click();

  await expect(value).toHaveText("저장된 아이 0명 (최대 10명)");
  // 삭제 전부터 있던 바로 그 요소의 내용이 바뀌었다(영역을 새로 만들면 변경이 알려지지 않을 수 있다)
  expect(
    await before.evaluate((element) => [
      element.isConnected,
      element.textContent,
    ])
  ).toEqual([true, "저장된 아이 0명 (최대 10명)"]);
  await expect.poll(() => readStorage(page, CHILDREN_KEY)).toBeNull();
  expect(errors).toEqual([]);
});
