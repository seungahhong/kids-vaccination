import type { Locator, Page } from "@playwright/test";

import {
  bgColor,
  collectErrors,
  expect,
  expectTabsInOrder,
  readChildren,
  type ScreenName,
  type SeedValues,
  TAB_NAMES_KO,
  tabOf,
  test,
} from "./fixtures";

// 접종·검진 탭 화면 E2E 판정 테스트: FR-03(AC-4.6, 5.4, 5.5), FR-04(AC-6.1, 6.2), FR-05(AC-7.1~7.4), FR-06(AC-8.1~8.3, 9.1~9.3),
// FR-07(AC-10.1), FR-09(AC-12.2), FR-12(AC-16.1), 영속화 공통(AC-18.5), FR-14 접종 완료 체크(AC-19.1~19.5·19.9·19.10),
// 접종·검진 탭 분리(AC-23.1~23.4·23.6, 2026-12-13).
// 제목은 AC ID로 시작한다(PRD §7.3 집계 규칙).
// 2026-12-13 사용자 결정으로 일정 화면이 하단 탭 둘로 나뉘었다(종류 필터는 없앴다): 접종 탭 /schedule(screen-schedule)은 접종 41회차,
// 검진 탭 /checkups(screen-checkups)는 검진 20회차(영유아 건강검진 8·구강검진 4·학생 건강검진 4·초등학생 구강검진 4)만 보인다.
// 기준일은 fixture가 고정한 2026-10-18 10:00 KST다. 화면 요소는 screenOf('schedule')·screenOf('checkups') 범위에서 찾는다(AD-08).
// 카드는 컨테이너 schedule-card-{id}(role 없음) 안의 토글 버튼 card-toggle(role=button, aria-expanded)과
// 펼쳤을 때만 있는 형제 영역 card-details로 판정한다(U-02, 설계서 §9.8 규약 7).

const BIRTHDATE_KEY = "vaccination-app-birthdate";
const LOCALE_KEY = "vaccination-app-locale";
const CARD_SELECTOR = '[data-testid^="schedule-card-"]';
const GROUP_HEADER_SELECTOR = '[data-testid^="group-header-"]';
const EMPTY_TEXT_KO = "생년월일을 먼저 입력해주세요";
const DISCLAIMER_KO =
  "이 정보는 참고용이며, 정확한 내용은 의료진과 상담하세요.";
const DISCLAIMER_JA =
  "この情報は参考用です。正確な内容は医療機関にご相談ください。";
// 2026-04-30 출생·접종 탭·필터 "전체"의 화면 순서(AC-6.1, U-13·U-15): 접종할 구역(출생 시 RSV 항체주사 ~ 만 12세 6개월 HPV 2차)
// 다음 지난 구역(출생 시~생후 4개월). 출생 시(group-header-0)는 두 구역에 나뉘어 두 번 나온다.
const GROUP_MONTHS = [
  0, 6, 7, 12, 15, 18, 24, 48, 72, 132, 144, 150, 0, 1, 2, 4,
] as const;
const GROUP_LABELS_KO = [
  "출생 시",
  "생후 6개월",
  "생후 7개월",
  "생후 12개월",
  "생후 15개월",
  "생후 18개월",
  "만 2세",
  "만 4세",
  "만 6세",
  "만 11세",
  "만 12세",
  "만 12세 6개월",
  "출생 시",
  "생후 1개월",
  "생후 2개월",
  "생후 4개월",
] as const;
const GROUP_LABELS_JA = [
  "出生時",
  "生後6ヶ月",
  "生後7ヶ月",
  "生後12ヶ月",
  "生後15ヶ月",
  "生後18ヶ月",
  "2歳",
  "4歳",
  "6歳",
  "11歳",
  "12歳",
  "12歳6ヶ月",
  "出生時",
  "生後1ヶ月",
  "生後2ヶ月",
  "生後4ヶ月",
] as const;
/** AC-6.1 그룹별 카드 수(접종할 구역 12개 + 지난 구역 4개) */
const GROUP_CARD_COUNTS = [
  1, 7, 1, 7, 2, 1, 1, 3, 1, 1, 2, 1, 2, 1, 5, 5,
] as const;
/** "전체"의 접종할 구역 그룹 수(AC-6.1 앞 12개) */
const UPCOMING_GROUP_COUNT = 12;
/** 접종할 구역의 마지막 그룹 헤더(만 12세 6개월, HPV 2차) */
const LAST_UPCOMING_HEADER = "group-header-150";
const PAST_SECTION_KO = "지난 일정";
const PAST_SECTION_JA = "過去の日程";
/** 접종 탭 카드 수(2026-04-30 출생, 기준일 2026-10-18): 전체 41 = 접종할 구역 28(곧 접종 8 + 예정 20) + 지난 13 */
const TOTAL_CARDS = 41;
const UPCOMING_CARDS = 28;
const PAST_CARDS = 13;
/** 검진 탭 카드 수(같은 아이): 전체 20 = 곧 검진 1(infant-checkup-2) + 예정 18 + 지난 1(infant-checkup-1) */
const CHECKUP_CARDS = 20;

type FilterKey = "all" | "upcoming" | "past";
type ScreenOf = (name: ScreenName) => Locator;

/** 저장값을 넣고(선택) 탭 경로로 진입해 그 화면 컨테이너를 돌려준다. 기본은 접종 탭(/schedule) */
async function openScreen(
  page: Page,
  screenOf: ScreenOf,
  name: "schedule" | "checkups",
  seed?: (values: SeedValues) => Promise<void>,
  values?: SeedValues
): Promise<Locator> {
  if (seed && values) await seed(values);
  await page.goto(`/${name}`);
  const screen = screenOf(name);
  await expect(screen).toBeVisible();
  return screen;
}

/** 저장값을 넣고(선택) 접종 탭(/schedule)으로 진입해 그 화면 컨테이너를 돌려준다 */
async function openSchedule(
  page: Page,
  screenOf: ScreenOf,
  seed?: (values: SeedValues) => Promise<void>,
  values?: SeedValues
): Promise<Locator> {
  return openScreen(page, screenOf, "schedule", seed, values);
}

/** 저장값을 넣고(선택) 검진 탭(/checkups)으로 진입해 그 화면 컨테이너를 돌려준다 */
async function openCheckups(
  page: Page,
  screenOf: ScreenOf,
  seed?: (values: SeedValues) => Promise<void>,
  values?: SeedValues
): Promise<Locator> {
  return openScreen(page, screenOf, "checkups", seed, values);
}

function cards(scope: Locator): Locator {
  return scope.locator(CARD_SELECTOR);
}

function card(scope: Locator, id: string): Locator {
  return scope.getByTestId(`schedule-card-${id}`);
}

function groupHeaders(scope: Locator): Locator {
  return scope.locator(GROUP_HEADER_SELECTOR);
}

/** "전체"에서 지난 구역 앞의 구역 제목 */
function pastSection(scope: Locator): Locator {
  return scope.getByTestId("schedule-past-section");
}

/** 텍스트가 정확히 label인 카드 내 배지 */
function badges(scope: Locator, label: string): Locator {
  return scope
    .getByTestId("status-badge")
    .filter({ hasText: new RegExp(`^${label}$`) });
}

/** 선택한 필터만 aria-selected="true"이고 나머지는 "false"다 */
async function expectSelectedFilter(
  scope: Locator,
  selected: FilterKey
): Promise<void> {
  for (const key of ["all", "upcoming", "past"] as const) {
    await expect(scope.getByTestId(`filter-${key}`)).toHaveAttribute(
      "aria-selected",
      key === selected ? "true" : "false"
    );
  }
}

type GroupLayout = { label: string; cards: string[] }[];

/** DOM 순서대로 그룹 헤더와 카드를 읽어 그룹별 카드 id 목록으로 묶는다(AC-6.1 그룹별 카드 수) */
async function groupLayout(scope: Locator): Promise<GroupLayout> {
  const nodes = await scope
    .locator(`${GROUP_HEADER_SELECTOR}, ${CARD_SELECTOR}`)
    .evaluateAll((elements) =>
      [...elements]
        .sort((a, b) =>
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
            ? -1
            : 1
        )
        .map((element) => ({
          testId: element.getAttribute("data-testid") ?? "",
          text: (element.textContent ?? "").trim(),
        }))
    );
  const groups: GroupLayout = [];
  for (const node of nodes) {
    if (node.testId.startsWith("group-header-")) {
      groups.push({ label: node.text, cards: [] });
    } else {
      const current = groups[groups.length - 1];
      if (!current)
        throw new Error(`그룹 헤더 앞에 카드가 있다: ${node.testId}`);
      current.cards.push(node.testId.replace("schedule-card-", ""));
    }
  }
  return groups;
}

// ---------------------------------------------------------------------------
// FR-03 일정 계산 (US-4, US-5)
// ---------------------------------------------------------------------------

test("AC-4.6 생년월일 2024-01-31을 저장하고 접종 탭을 보면 hepb-2 날짜가 '2024년 2월 29일'(원본 결함이면 3월 2일), dtap-1이 '2024년 3월 31일'이고 카드가 접종 41개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2024-01-31",
  });

  await expect(
    card(schedule, "hepb-2").getByTestId("schedule-date")
  ).toHaveText("2024년 2월 29일");
  await expect(card(schedule, "hepb-2")).not.toContainText("2024년 3월 2일");
  await expect(
    card(schedule, "dtap-1").getByTestId("schedule-date")
  ).toHaveText("2024년 3월 31일");
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
});

test("AC-5.4 생년월일 2026-04-30·필터 전체이면 접종 탭 카드 내 배지가 지남 13·곧 접종 8·예정 20이고 bcg-1은 지남, hepb-3은 곧 접종, hib-4는 예정이며, 검진 탭은 지남 1·곧 검진 1(infant-checkup-2)·예정 18다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });

  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
  await expect(schedule.getByTestId("status-badge")).toHaveCount(TOTAL_CARDS);
  await expect(badges(schedule, "지남")).toHaveCount(PAST_CARDS);
  await expect(badges(schedule, "곧 접종")).toHaveCount(8);
  await expect(badges(schedule, "곧 검진")).toHaveCount(0);
  await expect(badges(schedule, "예정")).toHaveCount(20);
  await expect(card(schedule, "bcg-1").getByTestId("status-badge")).toHaveText(
    "지남"
  );
  await expect(card(schedule, "hepb-3").getByTestId("status-badge")).toHaveText(
    "곧 접종"
  );
  await expect(card(schedule, "hib-4").getByTestId("status-badge")).toHaveText(
    "예정"
  );

  await tabOf(page, "검진").click();
  const checkups = screenOf("checkups");
  await expect(checkups).toBeVisible();
  await expect(cards(checkups)).toHaveCount(CHECKUP_CARDS);
  await expect(checkups.getByTestId("status-badge")).toHaveCount(CHECKUP_CARDS);
  await expect(badges(checkups, "지남")).toHaveCount(1);
  await expect(badges(checkups, "곧 검진")).toHaveCount(1);
  await expect(badges(checkups, "곧 접종")).toHaveCount(0);
  await expect(badges(checkups, "예정")).toHaveCount(18);
  await expect(
    card(checkups, "infant-checkup-1").getByTestId("status-badge")
  ).toHaveText("지남");
  await expect(
    card(checkups, "infant-checkup-2").getByTestId("status-badge")
  ).toHaveText("곧 검진");
});

test("AC-5.5 오늘(2026-10-18) 출생이면 bcg-1·hepb-1 배지가 곧 접종, hepb-2는 '2026년 11월 18일'·예정이고 접종 탭 배지가 지남 0·곧 접종 3(bcg-1·hepb-1·nirsevimab-1)·예정 38, 검진 탭 배지가 지남 0·곧 검진 1(infant-checkup-1)·예정 19다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-10-18",
  });

  await expect(card(schedule, "bcg-1").getByTestId("status-badge")).toHaveText(
    "곧 접종"
  );
  await expect(card(schedule, "hepb-1").getByTestId("status-badge")).toHaveText(
    "곧 접종"
  );
  await expect(
    card(schedule, "hepb-2").getByTestId("schedule-date")
  ).toHaveText("2026년 11월 18일");
  await expect(card(schedule, "hepb-2").getByTestId("status-badge")).toHaveText(
    "예정"
  );
  await expect(schedule.getByTestId("status-badge")).toHaveCount(TOTAL_CARDS);
  await expect(badges(schedule, "지남")).toHaveCount(0);
  await expect(badges(schedule, "곧 접종")).toHaveCount(3);
  await expect(
    card(schedule, "nirsevimab-1").getByTestId("status-badge")
  ).toHaveText("곧 접종");
  await expect(badges(schedule, "예정")).toHaveCount(38);

  await tabOf(page, "검진").click();
  const checkups = screenOf("checkups");
  await expect(checkups).toBeVisible();
  await expect(checkups.getByTestId("status-badge")).toHaveCount(CHECKUP_CARDS);
  await expect(badges(checkups, "지남")).toHaveCount(0);
  await expect(badges(checkups, "곧 검진")).toHaveCount(1);
  await expect(
    card(checkups, "infant-checkup-1").getByTestId("status-badge")
  ).toHaveText("곧 검진");
  await expect(badges(checkups, "예정")).toHaveCount(19);
});

// ---------------------------------------------------------------------------
// FR-04 월령 그룹 (US-6)
// ---------------------------------------------------------------------------

test("AC-6.1 생년월일 2026-04-30·필터 전체이면 접종 탭의 그룹 헤더가 접종할 출생 시~만 12세 6개월, 구역 제목 '지난 일정'(heading), 지난 출생 시~생후 4개월 순서로 16개, 그룹별 카드 수가 1·7·1·7·2·1·1·3·1·1·2·1·2·1·5·5이고 생후 6개월 그룹은 hepb-3·dtap-3·ipv-3·hib-3·pcv-3·rv-3·flu-1, 생후 2개월 그룹은 dtap-1·ipv-1·hib-1·pcv-1·rv-1, 지난 출생 시 그룹은 bcg-1·hepb-1이다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });

  await expect(groupHeaders(schedule)).toHaveCount(GROUP_LABELS_KO.length);
  await expect(groupHeaders(schedule)).toHaveText([...GROUP_LABELS_KO]);
  expect(
    await groupHeaders(schedule).evaluateAll((elements) =>
      elements.map((element) => element.getAttribute("data-testid"))
    )
  ).toEqual(GROUP_MONTHS.map((months) => `group-header-${months}`));
  const layout = await groupLayout(schedule);
  expect(layout.map((group) => group.label)).toEqual([...GROUP_LABELS_KO]);
  expect(layout.map((group) => group.cards.length)).toEqual([
    ...GROUP_CARD_COUNTS,
  ]);
  expect(layout[0]?.cards).toEqual(["nirsevimab-1"]);
  expect(layout[1]?.cards).toEqual([
    "hepb-3",
    "dtap-3",
    "ipv-3",
    "hib-3",
    "pcv-3",
    "rv-3",
    "flu-1",
  ]);
  expect(layout[12]?.cards).toEqual(["bcg-1", "hepb-1"]);
  expect(layout[14]?.cards).toEqual([
    "dtap-1",
    "ipv-1",
    "hib-1",
    "pcv-1",
    "rv-1",
  ]);
  // 구역 제목은 웹 <h2>이고 DOM 순서상 만 12세 6개월 그룹 헤더 뒤, 지난 구역의 출생 시 그룹 헤더(두 번째 group-header-0) 앞이다
  await expect(pastSection(schedule)).toHaveCount(1);
  await expect(
    schedule.getByRole("heading", { level: 2, name: PAST_SECTION_KO })
  ).toHaveAttribute("data-testid", "schedule-past-section");
  const between = await pastSection(schedule).evaluate(
    (section, [before, after]) =>
      before !== null &&
      after !== null &&
      (before.compareDocumentPosition(section) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
        0 &&
      (section.compareDocumentPosition(after) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
        0,
    [
      await schedule.getByTestId(LAST_UPCOMING_HEADER).elementHandle(),
      await schedule.getByTestId("group-header-0").last().elementHandle(),
    ] as const
  );
  expect(between).toBe(true);
});

test("AC-6.2 AC-6.1에 저장값 locale 'ja'를 더하면 그룹 헤더가 出生時~12歳6ヶ月, 出生時~生後4ヶ月 순서의 일본어 라벨 16개이고 구역 제목은 過去の日程다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
    [LOCALE_KEY]: "ja",
  });

  await expect(groupHeaders(schedule)).toHaveCount(GROUP_LABELS_JA.length);
  await expect(groupHeaders(schedule)).toHaveText([...GROUP_LABELS_JA]);
  await expect(pastSection(schedule)).toHaveText(PAST_SECTION_JA);
});

// ---------------------------------------------------------------------------
// FR-05 필터 (US-7)
// ---------------------------------------------------------------------------

test("AC-7.1 생년월일 2026-04-30으로 접종 탭에 처음 진입하면 필터가 전체·예정·지남 3개이고 filter-all만 aria-selected=true이며 카드는 41개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });

  await expect(schedule.getByRole("tablist")).toHaveCount(1);
  const filters = schedule.getByRole("tab");
  await expect(filters).toHaveCount(3);
  await expect(filters).toHaveText(["전체", "예정", "지남"]);
  await expectSelectedFilter(schedule, "all");
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
});

test("AC-7.2 접종 탭에서 '예정'을 누르면 filter-upcoming만 selected, 카드 28개(곧 접종 8 + 예정 20, 지남 0), 그룹 헤더 12개(출생 시 ~ 만 12세 6개월)이고 구역 제목은 0개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);

  await schedule.getByRole("tab", { name: "예정", exact: true }).click();

  await expectSelectedFilter(schedule, "upcoming");
  await expect(cards(schedule)).toHaveCount(UPCOMING_CARDS);
  await expect(badges(schedule, "곧 접종")).toHaveCount(8);
  await expect(badges(schedule, "예정")).toHaveCount(20);
  await expect(badges(schedule, "지남")).toHaveCount(0);
  await expect(groupHeaders(schedule)).toHaveCount(UPCOMING_GROUP_COUNT);
  await expect(groupHeaders(schedule).first()).toHaveText("출생 시");
  await expect(groupHeaders(schedule).last()).toHaveText("만 12세 6개월");
  await expect(pastSection(schedule)).toHaveCount(0);
});

test("AC-7.3 접종 탭에서 '지남'을 누르면 카드 13개 전부 지남이고 그룹 헤더는 출생 시·생후 1·2·4개월 4개이며 구역 제목은 0개이고, 이어서 '전체'를 누르면 카드 41개·filter-all selected로 돌아온다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);

  await schedule.getByRole("tab", { name: "지남", exact: true }).click();

  await expectSelectedFilter(schedule, "past");
  await expect(cards(schedule)).toHaveCount(PAST_CARDS);
  await expect(schedule.getByTestId("status-badge")).toHaveCount(PAST_CARDS);
  await expect(badges(schedule, "지남")).toHaveCount(PAST_CARDS);
  await expect(card(schedule, "bcg-1")).toHaveCount(1);
  await expect(groupHeaders(schedule)).toHaveText([
    "출생 시",
    "생후 1개월",
    "생후 2개월",
    "생후 4개월",
  ]);
  await expect(pastSection(schedule)).toHaveCount(0);

  await schedule.getByRole("tab", { name: "전체", exact: true }).click();

  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
  await expectSelectedFilter(schedule, "all");
});

test("AC-7.4 오늘 출생(2026-10-18)에서 접종 탭의 '지남'을 누르면 카드·그룹 헤더 0개이고 필터 3개와 disclaimer는 그대로이며 schedule-empty는 0개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-10-18",
  });
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);

  await schedule.getByRole("tab", { name: "지남", exact: true }).click();

  await expectSelectedFilter(schedule, "past");
  await expect(cards(schedule)).toHaveCount(0);
  await expect(groupHeaders(schedule)).toHaveCount(0);
  await expect(schedule.getByRole("tab")).toHaveCount(3);
  await expect(schedule.getByTestId("disclaimer")).toBeVisible();
  await expect(schedule.getByTestId("schedule-empty")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// FR-06 일정 카드 (US-8, US-9)
// ---------------------------------------------------------------------------

test("AC-8.1 생년월일 2026-04-30이면 bcg-1·hib-4·hepb-3 카드가 이름+회차·배지·날짜(범위) 텍스트를 포함하고, 접힌 bcg-1에 질병 '결핵'(card-disease)은 없다(U-35)", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });

  const bcg1 = card(schedule, "bcg-1");
  for (const text of [
    "BCG(피내용) 1차",
    "지남",
    "2026년 4월 30일 ~ 2026년 5월 30일",
  ]) {
    await expect(bcg1).toContainText(text);
  }
  await expect(bcg1).not.toContainText("결핵");
  await expect(bcg1.getByTestId("card-disease")).toHaveCount(0);
  const hib4 = card(schedule, "hib-4");
  for (const text of [
    "Hib(뇌수막염) 4차",
    "예정",
    "2027년 4월 30일 ~ 2027년 7월 30일",
  ]) {
    await expect(hib4).toContainText(text);
  }
  const hepb3 = card(schedule, "hepb-3");
  for (const text of ["B형간염 3차", "곧 접종", "2026년 10월 30일"]) {
    await expect(hepb3).toContainText(text);
  }
});

// U-35(2026-11-29): 상태는 카드마다 status-badge 하나가 색 + 아이콘 + 글자로 알린다. 색 점 status-dot은 없앴다.
test("AC-8.2 라이트 테마에서 status-badge 배경색이 hepb-3(곧 접종) rgb(255, 240, 217), hib-4(예정) rgb(226, 246, 238), bcg-1(지남) rgb(243, 235, 228)이고 배지마다 아이콘(svg)이 1개이며 status-dot은 0개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });

  const badge = (id: string) => card(schedule, id).getByTestId("status-badge");
  await expect(badge("hepb-3")).toHaveCount(1);
  await expect.poll(() => bgColor(badge("hepb-3"))).toBe("rgb(255, 240, 217)");
  await expect.poll(() => bgColor(badge("hib-4"))).toBe("rgb(226, 246, 238)");
  await expect.poll(() => bgColor(badge("bcg-1"))).toBe("rgb(243, 235, 228)");
  for (const [id, label] of [
    ["hepb-3", "곧 접종"],
    ["hib-4", "예정"],
    ["bcg-1", "지남"],
  ] as const) {
    await expect(badge(id)).toHaveText(label);
    await expect(badge(id).locator("svg")).toHaveCount(1);
  }
  await expect(schedule.getByTestId("status-dot")).toHaveCount(0);
});

test("AC-8.3 저장값 locale 'en'이면 카드가 영어 이름+회차(Dose n)·배지·날짜를 포함하고 bcg-1에 원본 표기 '1dose'는 없다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
    [LOCALE_KEY]: "en",
  });

  const bcg1 = card(schedule, "bcg-1");
  for (const text of [
    "BCG (Intradermal) Dose 1",
    "Past",
    "April 30, 2026 ~ May 30, 2026",
  ]) {
    await expect(bcg1).toContainText(text);
  }
  await expect(bcg1).not.toContainText("1dose");
  const hib4 = card(schedule, "hib-4");
  for (const text of [
    "Hib (Meningitis) Dose 4",
    "April 30, 2027 ~ July 30, 2027",
  ]) {
    await expect(hib4).toContainText(text);
  }
  const hepb3 = card(schedule, "hepb-3");
  for (const text of ["Hepatitis B Dose 3", "Coming Soon"]) {
    await expect(hepb3).toContainText(text);
  }
});

test("AC-9.1 bcg-1 카드의 토글 버튼(aria-expanded=false)을 누르면 aria-expanded=true가 되고 질병 '결핵'(card-disease, U-35)과 상세 정보·부작용·참고사항(heading 각 1개)과 본문이 토글 버튼 밖 card-details에 표시되며 'AI에게 더 물어보기'는 0개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  const bcg1 = card(schedule, "bcg-1");
  const toggle = bcg1.getByTestId("card-toggle");
  await expect(toggle).toHaveRole("button");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(bcg1.getByText("상세 정보")).toHaveCount(0);

  await toggle.click();

  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  for (const text of [
    "상세 정보",
    "결핵을 예방하는 백신으로, 출생 후 4주 이내에 접종합니다.",
    "부작용",
    "접종 부위 궤양, 림프절 비대 (드물게)",
    "참고사항",
    "국가 지원 백신은 피내용 BCG이며, 경피용 BCG는 국가 지원 대상이 아니라 비용을 본인이 부담합니다. 미숙아는 담당 의사와 상담 후 접종 시기를 결정합니다.",
  ]) {
    await expect(bcg1.getByText(text, { exact: true })).toBeVisible();
  }
  for (const name of ["상세 정보", "부작용", "참고사항"]) {
    await expect(bcg1.getByRole("heading", { name, exact: true })).toHaveCount(
      1
    );
  }
  await expect(bcg1.getByTestId("card-details")).toHaveCount(1);
  await expect(toggle.getByTestId("card-details")).toHaveCount(0);
  // U-35: 질병은 상세의 첫 줄이고 토글 버튼(접근 이름)에는 없다
  await expect(
    bcg1.getByTestId("card-details").getByTestId("card-disease")
  ).toHaveText("결핵");
  await expect(toggle).not.toContainText("결핵");
  await expect(page.getByText("AI에게 더 물어보기")).toHaveCount(0);
});

test("AC-9.2 펼친 bcg-1의 토글 버튼을 다시 누르면 aria-expanded=false이고 상세 정보 0개이며, bcg-1이 펼쳐진 동안에도 hepb-1 토글은 aria-expanded=false다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  const bcg1 = card(schedule, "bcg-1");
  const toggle = bcg1.getByTestId("card-toggle");
  const hepb1Toggle = card(schedule, "hepb-1").getByTestId("card-toggle");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(bcg1.getByText("상세 정보", { exact: true })).toBeVisible();
  await expect(hepb1Toggle).toHaveAttribute("aria-expanded", "false");

  await toggle.click();

  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(bcg1.getByText("상세 정보")).toHaveCount(0);
  await expect(bcg1.getByTestId("card-details")).toHaveCount(0);
  await expect(hepb1Toggle).toHaveAttribute("aria-expanded", "false");
});

test("AC-9.3 저장값 locale 'en'에서 bcg-1을 펼치면 영어 설명과 부작용이 표시된다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
    [LOCALE_KEY]: "en",
  });
  const bcg1 = card(schedule, "bcg-1");

  await bcg1.getByTestId("card-toggle").click();

  await expect(
    bcg1.getByText(
      "A vaccine to prevent tuberculosis, administered within 4 weeks of birth.",
      { exact: true }
    )
  ).toBeVisible();
  await expect(
    bcg1.getByText("Injection site ulcer, lymph node enlargement (rare)", {
      exact: true,
    })
  ).toBeVisible();
});

// ---------------------------------------------------------------------------
// FR-07 빈 상태 (US-10)
// ---------------------------------------------------------------------------

test("AC-10.1 저장값 없이 /schedule에 진입하면 schedule-empty 안에 안내 문구와 '홈으로 이동' 버튼이 있고 카드·필터·disclaimer는 0개이며, 버튼을 누르면 경로가 /다", async ({
  page,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf);

  const empty = schedule.getByTestId("schedule-empty");
  await expect(empty).toBeVisible();
  await expect(empty.getByText(EMPTY_TEXT_KO, { exact: true })).toBeVisible();
  const goHome = empty.getByTestId("go-home");
  await expect(goHome).toHaveRole("button");
  await expect(goHome).toHaveAccessibleName("홈으로 이동");
  await expect(cards(schedule)).toHaveCount(0);
  await expect(schedule.getByTestId(/^filter-/)).toHaveCount(0);
  await expect(schedule.getByRole("tab")).toHaveCount(0);
  await expect(schedule.getByTestId("disclaimer")).toHaveCount(0);

  await goHome.click();

  await expect(page).toHaveURL("/");
  await expect(screenOf("home")).toBeVisible();
});

// ---------------------------------------------------------------------------
// FR-09 언어 (US-12)
// ---------------------------------------------------------------------------

test("AC-12.2 저장값 locale 'ja'·생년월일 2026-04-30이면 접종 탭 제목 予防接種日程, 필터 全て·予定·過去, hepb-3 배지 もうすぐ, bcg-1은 過去·2026年4月30日 ~ 2026年5月30日을 포함하고 disclaimer는 일본어다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
    [LOCALE_KEY]: "ja",
  });

  await expect(schedule.getByRole("heading", { level: 1 })).toHaveText(
    "予防接種日程"
  );
  await expect(schedule.getByRole("tab")).toHaveText(["全て", "予定", "過去"]);
  await expect(card(schedule, "hepb-3").getByTestId("status-badge")).toHaveText(
    "もうすぐ"
  );
  await expect(card(schedule, "bcg-1")).toContainText("過去");
  await expect(card(schedule, "bcg-1")).toContainText(
    "2026年4月30日 ~ 2026年5月30日"
  );
  await expect(schedule.getByTestId("disclaimer")).toHaveText(DISCLAIMER_JA);
});

// U-15: 분류 배지(필수 = 국가예방접종, 선택 = 학회 권장 비지원 접종). 대비는 a11y.spec.ts의 렌더 대비 스캔이 본다.
test("U-15 생년월일 2026-04-30이면 접종 탭 카드마다 category-badge가 1개(41개, kind-badge는 0개)이고 '선택'은 var-2·nirsevimab-1 2개, '필수'는 39개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });

  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
  const categoryBadges = schedule.getByTestId("category-badge");
  await expect(categoryBadges).toHaveCount(TOTAL_CARDS);
  await expect(schedule.getByTestId("kind-badge")).toHaveCount(0);
  await expect(categoryBadges.filter({ hasText: /^선택$/ })).toHaveCount(2);
  await expect(categoryBadges.filter({ hasText: /^필수$/ })).toHaveCount(39);
  for (const id of ["var-2", "nirsevimab-1"]) {
    await expect(card(schedule, id).getByTestId("category-badge")).toHaveText(
      "선택"
    );
  }
  await expect(
    card(schedule, "var-1").getByTestId("category-badge")
  ).toHaveText("필수");
});

// ---------------------------------------------------------------------------
// FR-12 면책 문구 (US-16)
// ---------------------------------------------------------------------------

// U-38(2026-11-30): 일정 화면 제목 아래 안내 줄(2026-12-05 전에는 면책 상자)에 출처를 짧은 바깥 링크로 둔다. 웹은 진짜 <a>(새 탭)이고 앱이 직접 보내는 요청은 없다
// (AC-17.2가 요청 0건을 본다). 여기서는 링크를 누르지 않는다 — 누르면 테스트가 바깥 누리집에 접속한다.
// 2026-12-13 탭 분리부터 안내 줄의 출처는 그 탭의 것만이다: 접종 탭은 질병관리청·대한소아청소년과학회, 검진 탭은 보건복지부·학교보건법.

/** 출처 링크 하나가 새 탭 <a>(target=_blank, rel noopener)이고 이름·주소가 맞으며 글자에 밑줄이 있다 */
async function expectSourceLink(
  link: Locator,
  name: string,
  href: string
): Promise<void> {
  await expect(link).toHaveAccessibleName(name);
  await expect(link).toHaveAttribute("href", href);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
  await expect(link).toHaveAttribute("rel", /noreferrer/);
  expect(await link.evaluate((node) => node.tagName)).toBe("A");
  // 색만으로 구분하지 않는다(WCAG 1.4.1): 링크 글자에 밑줄이 있다
  expect(
    await link
      .getByText(name, { exact: true })
      .evaluate((node) => getComputedStyle(node).textDecorationLine)
  ).toBe("underline");
}

test("AC-23.6 U-38 생년월일 2026-04-30이면 접종 탭 제목 아래 안내 줄의 disclaimer-sources에 '출처:'와 링크 2개(질병관리청 → https://nip.kdca.go.kr, 대한소아청소년과학회 → https://www.pediatrics.or.kr)가 새 탭 링크(a, target=_blank, rel noopener noreferrer)로 있고, 안내 줄은 제목 아래·아이 칩 위이며 Tab 순서는 헤더 언어 버튼 → 링크 2개 → 아이 칩이다. 검진 탭 안내 줄은 링크 2개(보건복지부 → https://www.mohw.go.kr, 학교보건법 → 국가법령정보센터 법령 고정 주소)다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });

  const sources = schedule.getByTestId("disclaimer-sources");
  await expect(sources).toHaveText("출처:질병관리청대한소아청소년과학회");
  const links = sources.getByRole("link");
  await expect(links).toHaveCount(2);
  await expectSourceLink(links.nth(0), "질병관리청", "https://nip.kdca.go.kr");
  await expectSourceLink(
    links.nth(1),
    "대한소아청소년과학회",
    "https://www.pediatrics.or.kr"
  );
  // 출처 줄은 면책 문구 아래, 아이 칩 위에 있다(제목 아래 안내 줄)
  const [titleBox, disclaimerBox, sourcesBox, chipsBox] = await Promise.all([
    schedule.getByRole("heading", { level: 1 }).boundingBox(),
    schedule.getByTestId("disclaimer").boundingBox(),
    sources.boundingBox(),
    schedule.getByTestId("schedule-child-selector").boundingBox(),
  ]);
  if (
    titleBox === null ||
    disclaimerBox === null ||
    sourcesBox === null ||
    chipsBox === null
  ) {
    throw new Error("제목·면책 문구·출처 줄·아이 칩의 boundingBox가 없다");
  }
  expect(disclaimerBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
  expect(sourcesBox.y + sourcesBox.height).toBeGreaterThan(
    disclaimerBox.y + disclaimerBox.height
  );
  expect(sourcesBox.y + sourcesBox.height).toBeLessThanOrEqual(chipsBox.y);

  // Tab 순서: 헤더 언어 버튼 → 출처 링크 2개 → 선택된 아이 칩
  await schedule.getByTestId("header-language-button").focus();
  for (let index = 0; index < 2; index += 1) {
    await page.keyboard.press("Tab");
    await expect(links.nth(index)).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(
    schedule.getByRole("radio", { name: "2026-04-30" })
  ).toBeFocused();

  // 검진 탭의 안내 줄은 검진 출처 2개만이다
  await tabOf(page, "검진").click();
  const checkups = screenOf("checkups");
  await expect(checkups).toBeVisible();
  const checkupSources = checkups.getByTestId("disclaimer-sources");
  await expect(checkupSources).toHaveText("출처:보건복지부학교보건법");
  const checkupLinks = checkupSources.getByRole("link");
  await expect(checkupLinks).toHaveCount(2);
  await expectSourceLink(
    checkupLinks.nth(0),
    "보건복지부",
    "https://www.mohw.go.kr"
  );
  await expectSourceLink(
    checkupLinks.nth(1),
    "학교보건법",
    "https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%ED%95%99%EA%B5%90%EB%B3%B4%EA%B1%B4%EB%B2%95"
  );
});

test("AC-16.1 생년월일 2026-04-30이면 disclaimer가 1개(한국어 문구)이고 DOM 순서상 화면 제목(h1) 뒤, 아이 선택(schedule-child-selector)·필터 filter-all·첫 카드 nirsevimab-1 앞(boundingBox y가 더 작음)에 있다(제목 아래 안내 줄, 2026-12-05)", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });

  const disclaimer = schedule.getByTestId("disclaimer");
  await expect(disclaimer).toHaveCount(1);
  await expect(disclaimer).toHaveText(DISCLAIMER_KO);
  await expect(cards(schedule).first()).toHaveAttribute(
    "data-testid",
    "schedule-card-nirsevimab-1"
  );
  const title = schedule.getByRole("heading", { level: 1 });
  const childSelector = schedule.getByTestId("schedule-child-selector");
  const filterAll = schedule.getByTestId("filter-all");
  const firstCard = card(schedule, "nirsevimab-1");
  const between = await disclaimer.evaluate(
    (element, [before, ...after]) =>
      before !== null &&
      (before.compareDocumentPosition(element) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
        0 &&
      after.every(
        (next) =>
          next !== null &&
          (element.compareDocumentPosition(next) &
            Node.DOCUMENT_POSITION_FOLLOWING) !==
            0
      ),
    [
      await title.elementHandle(),
      await childSelector.elementHandle(),
      await filterAll.elementHandle(),
      await firstCard.elementHandle(),
    ] as const
  );
  expect(between).toBe(true);
  const [disclaimerBox, chipsBox, filterBox, cardBox] = await Promise.all([
    disclaimer.boundingBox(),
    childSelector.boundingBox(),
    filterAll.boundingBox(),
    firstCard.boundingBox(),
  ]);
  if (
    disclaimerBox === null ||
    chipsBox === null ||
    filterBox === null ||
    cardBox === null
  ) {
    throw new Error("boundingBox를 읽지 못했다");
  }
  expect(disclaimerBox.y).toBeLessThan(chipsBox.y);
  expect(disclaimerBox.y).toBeLessThan(filterBox.y);
  expect(disclaimerBox.y).toBeLessThan(cardBox.y);
});

// ---------------------------------------------------------------------------
// 영속화 공통 (US-18)
// ---------------------------------------------------------------------------

test("AC-18.5 저장값 생년월일 'abc'(손상)로 /schedule에 진입하면 안내 문구가 보이고 카드는 0개이며, 홈에서 existing-birthdate-shortcut은 0개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "abc",
  });

  await expect(
    schedule.getByText(EMPTY_TEXT_KO, { exact: true })
  ).toBeVisible();
  await expect(cards(schedule)).toHaveCount(0);

  await page.getByRole("tab", { name: "홈", exact: true }).click();
  await expect(page).toHaveURL("/");
  const home = screenOf("home");
  await expect(home).toBeVisible();
  // 홈이 완전히 렌더된 뒤(입력 표시) 0개를 판정한다
  await expect(home.getByTestId("birthdate-input")).toBeVisible();
  await expect(home.getByTestId("existing-birthdate-shortcut")).toHaveCount(0);
});

// ---------------------------------------------------------------------------
// FR-14 접종 완료 체크 (US-19, U-19~U-22)
// 2026-04-30 출생·접종 탭: hepb-3 = 생후 6개월 그룹(두 번째 그룹) 첫 카드(곧 접종), 그 다음 dtap-3·ipv-3, bcg-1 = 지난 구역 첫 카드.
// 체크박스는 곧 접종·예정 카드 28개에만 있다. 지난 카드 13개는 체크박스 없이 배지만 보인다(U-34). 검진 카드의 체크는 AC-23.4가 본다.
// ---------------------------------------------------------------------------

// 예전(v1.6까지) 완료 기록 키. 시드하면 생년월일과 함께 아이 1명으로 옮겨진다(U-29). 이후 완료 기록은 아이 목록 JSON 안에 있다
const COMPLETED_KEY = "vaccination-app-completed";

/** 저장된 아이 목록에서 첫 아이의 완료 기록(FR-16) */
async function completedOf(page: Page): Promise<unknown> {
  const stored = await readChildren(page);
  if (typeof stored !== "object" || stored === null) return null;
  if (!("children" in stored) || !Array.isArray(stored.children)) return null;
  const [first]: unknown[] = stored.children;
  return typeof first === "object" && first !== null && "completed" in first
    ? first.completed
    : null;
}
const COMPLETED_SECTION_KO = "완료한 일정";
const OUTLINE_SELECTOR = `${GROUP_HEADER_SELECTOR}, [data-testid="schedule-completed-section"], [data-testid="schedule-past-section"]`;
/** "전체"의 접종할 구역 그룹 헤더(AC-6.1 앞 12개) */
const UPCOMING_HEADERS = GROUP_MONTHS.slice(0, UPCOMING_GROUP_COUNT).map(
  (months) => `group-header-${months}`
);

/** 완료 구역 제목 */
function completedSection(scope: Locator): Locator {
  return scope.getByTestId("schedule-completed-section");
}

/** 카드 id의 완료 체크박스 */
function checkboxOf(scope: Locator, id: string): Locator {
  return card(scope, id).getByTestId("complete-checkbox");
}

/** DOM 순서의 그룹 헤더·구역 제목 testID */
async function outline(scope: Locator): Promise<string[]> {
  return scope
    .locator(OUTLINE_SELECTOR)
    .evaluateAll((elements) =>
      [...elements]
        .sort((a, b) =>
          a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
            ? -1
            : 1
        )
        .map((element) => element.getAttribute("data-testid") ?? "")
    );
}

/** DOM 순서의 카드 id */
async function cardOrder(scope: Locator): Promise<string[]> {
  return (await groupLayout(scope)).flatMap((group) => group.cards);
}

test("AC-19.1 생년월일 2026-04-30이면 접종 탭의 곧 접종·예정 카드마다 완료 체크박스(role checkbox, aria-checked=false)가 있어 28개이고(카드는 41개, 지난 카드 13개에는 없음), hepb-3 체크박스('B형간염 3차: 접종 완료')를 누르면 aria-checked=true·배지 '완료'·저장된 그 아이의 완료 기록이 [hepb-3]이며 새로고침 뒤에도 체크가 유지된다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
  await expect(schedule.getByRole("checkbox")).toHaveCount(UPCOMING_CARDS);
  await expect(schedule.getByTestId("complete-checkbox")).toHaveCount(
    UPCOMING_CARDS
  );
  await expect(
    schedule.locator('[role="checkbox"][aria-checked="true"]')
  ).toHaveCount(0);
  const hepb3 = schedule.getByRole("checkbox", {
    name: "B형간염 3차: 접종 완료",
    exact: true,
  });
  await expect(hepb3).toHaveAttribute("aria-checked", "false");
  await expect(hepb3).toHaveAttribute("data-testid", "complete-checkbox");

  await hepb3.click();

  await expect(hepb3).toHaveAttribute("aria-checked", "true");
  await expect(card(schedule, "hepb-3").getByTestId("status-badge")).toHaveText(
    "완료"
  );
  await expect(
    schedule.locator('[role="checkbox"][aria-checked="true"]')
  ).toHaveCount(1);
  await expect.poll(() => completedOf(page)).toEqual(["hepb-3"]);

  await page.reload();
  await expect(schedule).toBeVisible();
  await expect(hepb3).toHaveAttribute("aria-checked", "true");
  await expect(completedSection(schedule)).toHaveCount(1);
});

test("AC-19.2 '전체'에서 hepb-3을 체크하면 hepb-3이 접종할 구역에서 빠져 '지난 일정' 바로 위의 '완료한 일정' 구역(heading level 2, 생후 6개월 그룹)으로 가고, 그룹별 카드 수가 1·6·1·7·2·1·1·3·1·1·2·1·1·2·1·5·5(카드 41개 그대로)다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);

  await checkboxOf(schedule, "hepb-3").click();

  await expect(completedSection(schedule)).toHaveCount(1);
  await expect(
    schedule.getByRole("heading", { level: 2, name: COMPLETED_SECTION_KO })
  ).toHaveAttribute("data-testid", "schedule-completed-section");
  expect(await outline(schedule)).toEqual([
    ...UPCOMING_HEADERS,
    "schedule-completed-section",
    "group-header-6",
    "schedule-past-section",
    "group-header-0",
    "group-header-1",
    "group-header-2",
    "group-header-4",
  ]);
  const layout = await groupLayout(schedule);
  expect(layout.map((group) => group.cards.length)).toEqual([
    1, 6, 1, 7, 2, 1, 1, 3, 1, 1, 2, 1, 1, 2, 1, 5, 5,
  ]);
  expect(layout[1]?.cards[0]).toBe("dtap-3");
  expect(layout[UPCOMING_GROUP_COUNT]).toEqual({
    label: "생후 6개월",
    cards: ["hepb-3"],
  });
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
});

test("AC-19.3 '예정'에서 hepb-3을 체크하면 hepb-3이 맨 아래 '완료한 일정' 구역의 마지막 카드가 되고 카드는 28개 그대로이며 '지난 일정' 구역 제목은 0개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  await schedule.getByRole("tab", { name: "예정", exact: true }).click();
  await expect(cards(schedule)).toHaveCount(UPCOMING_CARDS);

  await checkboxOf(schedule, "hepb-3").click();

  await expect(completedSection(schedule)).toHaveCount(1);
  await expect(cards(schedule)).toHaveCount(UPCOMING_CARDS);
  const order = await cardOrder(schedule);
  expect(order[order.length - 1]).toBe("hepb-3");
  expect((await outline(schedule)).slice(-3)).toEqual([
    LAST_UPCOMING_HEADER,
    "schedule-completed-section",
    "group-header-6",
  ]);
  await expect(pastSection(schedule)).toHaveCount(0);
  await expect(cards(schedule).last()).toHaveAttribute(
    "data-testid",
    "schedule-card-hepb-3"
  );
});

test("AC-19.4 저장값 완료 '2026-04-30|hepb-3'에서 hepb-3 체크를 해제하면 생후 6개월 그룹 첫 자리로 돌아오고 배지가 '곧 접종', '완료한 일정' 구역 제목 0개, 그 아이의 완료 기록이 []이다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
    [COMPLETED_KEY]: "2026-04-30|hepb-3",
  });
  await expect(completedSection(schedule)).toHaveCount(1);
  await expect(checkboxOf(schedule, "hepb-3")).toHaveAttribute(
    "aria-checked",
    "true"
  );

  await checkboxOf(schedule, "hepb-3").click();

  await expect(completedSection(schedule)).toHaveCount(0);
  await expect(checkboxOf(schedule, "hepb-3")).toHaveAttribute(
    "aria-checked",
    "false"
  );
  await expect(card(schedule, "hepb-3").getByTestId("status-badge")).toHaveText(
    "곧 접종"
  );
  expect((await groupLayout(schedule))[1]?.cards[0]).toBe("hepb-3");
  await expect.poll(() => completedOf(page)).toEqual([]);
});

test("AC-19.5 접종 탭의 지난 카드 13개에는 완료 체크박스가 없다(U-34). 저장값 완료 '2026-04-30|bcg-1'이면 bcg-1은 지난 구역 첫 카드 자리에서 배지 '완료', 기록이 없는 나머지 지난 카드 12개는 배지 '지남'이고 '완료한 일정' 구역 제목은 0개이며, '지남' 필터에서는 체크박스가 0개다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
    [COMPLETED_KEY]: "2026-04-30|bcg-1",
  });
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
  const past = (await cardOrder(schedule)).slice(UPCOMING_CARDS);
  expect(past).toHaveLength(PAST_CARDS);
  expect(past[0]).toBe("bcg-1");

  for (const id of past) {
    await expect(checkboxOf(schedule, id)).toHaveCount(0);
    await expect(card(schedule, id).getByRole("checkbox")).toHaveCount(0);
    await expect(card(schedule, id).getByTestId("status-badge")).toHaveText(
      id === "bcg-1" ? "완료" : "지남"
    );
  }
  await expect(schedule.getByRole("checkbox")).toHaveCount(UPCOMING_CARDS);
  await expect(
    schedule.locator('[role="checkbox"][aria-checked="true"]')
  ).toHaveCount(0);
  await expect(completedSection(schedule)).toHaveCount(0);
  await expect.poll(() => completedOf(page)).toEqual(["bcg-1"]);

  await schedule.getByRole("tab", { name: "지남", exact: true }).click();

  await expect(cards(schedule)).toHaveCount(PAST_CARDS);
  await expect(schedule.getByRole("checkbox")).toHaveCount(0);
  await expect(card(schedule, "bcg-1").getByTestId("status-badge")).toHaveText(
    "완료"
  );
  await expect(card(schedule, "hepb-1").getByTestId("status-badge")).toHaveText(
    "지남"
  );
});

test("AC-19.9 키보드: hepb-3 체크박스에서 Space를 누르면 체크되고 포커스가 다음 카드 dtap-3의 체크박스로 가며, 이어서 Enter를 누르면 dtap-3이 체크되고 포커스가 ipv-3의 체크박스로 간다(포커스가 body로 떨어지지 않음)", async ({
  page,
  seed,
  screenOf,
}) => {
  const errors = collectErrors(page);
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
  await checkboxOf(schedule, "hepb-3").focus();
  await expect(checkboxOf(schedule, "hepb-3")).toBeFocused();

  await page.keyboard.press("Space");

  await expect(checkboxOf(schedule, "hepb-3")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  await expect(checkboxOf(schedule, "dtap-3")).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(checkboxOf(schedule, "dtap-3")).toHaveAttribute(
    "aria-checked",
    "true"
  );
  await expect(checkboxOf(schedule, "ipv-3")).toBeFocused();
  await expect(completedSection(schedule)).toHaveCount(1);
  expect((await groupLayout(schedule))[UPCOMING_GROUP_COUNT]?.cards).toEqual([
    "hepb-3",
    "dtap-3",
  ]);
  await expect.poll(() => completedOf(page)).toEqual(["hepb-3", "dtap-3"]);
  expect(errors).toEqual([]);
});

test("AC-19.10 저장값 locale 'en'이면 hepb-3 체크박스 이름이 'Hepatitis B Dose 3: Vaccinated'이고, 누르면 배지 'Done'과 구역 제목 'Completed'(heading level 2)가 'Past schedule' 위에 나온다", async ({
  page,
  seed,
  screenOf,
}) => {
  const schedule = await openSchedule(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
    [LOCALE_KEY]: "en",
  });
  const hepb3 = schedule.getByRole("checkbox", {
    name: "Hepatitis B Dose 3: Vaccinated",
    exact: true,
  });
  await expect(hepb3).toHaveAttribute("aria-checked", "false");

  await hepb3.click();

  await expect(hepb3).toHaveAttribute("aria-checked", "true");
  await expect(card(schedule, "hepb-3").getByTestId("status-badge")).toHaveText(
    "Done"
  );
  await expect(
    schedule.getByRole("heading", {
      level: 2,
      name: "Completed",
      exact: true,
    })
  ).toHaveAttribute("data-testid", "schedule-completed-section");
  await expect(pastSection(schedule)).toHaveText("Past schedule");
  const sections = (await outline(schedule)).filter(
    (testId) => !testId.startsWith("group-header-")
  );
  expect(sections).toEqual([
    "schedule-completed-section",
    "schedule-past-section",
  ]);
});

// ---------------------------------------------------------------------------
// 접종·검진 탭 분리(2026-12-13 사용자 결정). 하단 탭이 홈·접종·검진·설정 4개이고, 접종 탭(/schedule)은 접종만,
// 검진 탭(/checkups)은 영유아 건강검진·구강검진·학생 건강검진만 보인다. 2026-12-10의 종류 필터(모두·접종·검진)는 없앴다.
// 두 화면은 따로라 상태 필터(전체·예정·지남)도 화면마다 따로다.
// ---------------------------------------------------------------------------

const CHECKUP_ID_PATTERN =
  /^(infant-checkup|infant-dental|school-checkup|elementary-dental)-\d$/;

/** 종류 필터(2026-12-10~12-13)의 testID가 페이지 어디에도 없다 */
async function expectNoKindFilter(page: Page): Promise<void> {
  for (const testId of [
    "schedule-kind-filter",
    "kind-all",
    "kind-vaccination",
    "kind-checkup",
  ]) {
    await expect(page.getByTestId(testId)).toHaveCount(0);
  }
}

/** 화면의 상태 필터가 전체·예정·지남 탭 3개뿐이다(종류 radio 없음) */
async function expectStatusFiltersOnly(scope: Locator): Promise<void> {
  await expect(scope.getByRole("tablist")).toHaveCount(1);
  await expect(scope.getByRole("tab")).toHaveText(["전체", "예정", "지남"]);
  await expect(
    scope.getByRole("radiogroup", { name: "일정 종류" })
  ).toHaveCount(0);
}

test("AC-23.1 생년월일 2026-04-30이면 하단 탭이 홈·접종·검진·설정 4개 순서이고, 접종 탭은 /schedule의 제목 '접종 일정'·카드 41장(모두 category-badge, kind-badge 0)이며, 검진 탭은 /checkups의 제목 '검진 일정'·카드 20장(kind-badge 건강검진 12·구강검진 8, category-badge 0)이다. 두 화면 모두 종류 필터(schedule-kind-filter)가 없고 상태 필터 전체·예정·지남만 있다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [BIRTHDATE_KEY]: "2026-04-30" });
  await page.goto("/");
  await expect(screenOf("home")).toBeVisible();
  await expectTabsInOrder(page, TAB_NAMES_KO);

  await tabOf(page, "접종").click();
  await expect(page).toHaveURL("/schedule");
  const schedule = screenOf("schedule");
  await expect(schedule).toBeVisible();
  await expect(schedule.getByRole("heading", { level: 1 })).toHaveText(
    "접종 일정"
  );
  await expect(page).toHaveTitle("접종 · 아이수첩");
  await expect(cards(schedule)).toHaveCount(TOTAL_CARDS);
  await expect(schedule.getByTestId("category-badge")).toHaveCount(TOTAL_CARDS);
  await expect(schedule.getByTestId("kind-badge")).toHaveCount(0);
  for (const id of await cardOrder(schedule)) {
    expect(id).not.toMatch(CHECKUP_ID_PATTERN);
  }
  await expectStatusFiltersOnly(schedule);
  await expectSelectedFilter(schedule, "all");
  await expectNoKindFilter(page);

  await tabOf(page, "검진").click();
  await expect(page).toHaveURL("/checkups");
  const checkups = screenOf("checkups");
  await expect(checkups).toBeVisible();
  await expect(checkups.getByRole("heading", { level: 1 })).toHaveText(
    "검진 일정"
  );
  await expect(page).toHaveTitle("검진 · 아이수첩");
  await expect(cards(checkups)).toHaveCount(CHECKUP_CARDS);
  const kindBadges = checkups.getByTestId("kind-badge");
  await expect(kindBadges).toHaveCount(CHECKUP_CARDS);
  await expect(kindBadges.filter({ hasText: /^건강검진$/ })).toHaveCount(12);
  await expect(kindBadges.filter({ hasText: /^구강검진$/ })).toHaveCount(8);
  await expect(checkups.getByTestId("category-badge")).toHaveCount(0);
  const ids = await cardOrder(checkups);
  expect(ids).toHaveLength(CHECKUP_CARDS);
  for (const id of ids) {
    expect(id).toMatch(CHECKUP_ID_PATTERN);
    await expect(card(checkups, id).getByTestId("kind-badge")).toHaveCount(1);
  }
  await expectStatusFiltersOnly(checkups);
  await expectSelectedFilter(checkups, "all");
  await expectNoKindFilter(page);
});

test("AC-23.2 생년월일 2026-04-30·검진 탭에서 '예정'을 누르면 카드 19장(infant-checkup-1 없음), '지남'을 누르면 infant-checkup-1 1장이다. 접종 탭의 필터를 '지남'으로 바꿔도 검진 탭의 필터는 '전체' 그대로다(화면마다 따로)", async ({
  page,
  seed,
  screenOf,
}) => {
  const checkups = await openCheckups(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  await expect(cards(checkups)).toHaveCount(CHECKUP_CARDS);
  await expectSelectedFilter(checkups, "all");

  // 접종 탭의 필터를 '지남'으로 바꾼다
  await tabOf(page, "접종").click();
  const schedule = screenOf("schedule");
  await expect(schedule).toBeVisible();
  await schedule.getByRole("tab", { name: "지남", exact: true }).click();
  await expectSelectedFilter(schedule, "past");
  await expect(cards(schedule)).toHaveCount(PAST_CARDS);

  // 검진 탭은 '전체' 그대로다
  await tabOf(page, "검진").click();
  await expect(checkups).toBeVisible();
  await expectSelectedFilter(checkups, "all");
  await expect(cards(checkups)).toHaveCount(CHECKUP_CARDS);

  await checkups.getByRole("tab", { name: "예정", exact: true }).click();

  await expectSelectedFilter(checkups, "upcoming");
  await expect(cards(checkups)).toHaveCount(CHECKUP_CARDS - 1);
  await expect(card(checkups, "infant-checkup-1")).toHaveCount(0);
  await expect(card(checkups, "infant-checkup-2")).toHaveCount(1);
  await expect(badges(checkups, "지남")).toHaveCount(0);

  await checkups.getByRole("tab", { name: "지남", exact: true }).click();

  await expectSelectedFilter(checkups, "past");
  await expect(cards(checkups)).toHaveCount(1);
  expect(await cardOrder(checkups)).toEqual(["infant-checkup-1"]);
  await expect(
    card(checkups, "infant-checkup-1").getByTestId("status-badge")
  ).toHaveText("지남");

  // 검진 탭의 필터를 바꿔도 접종 탭은 '지남' 그대로다
  await tabOf(page, "접종").click();
  await expect(schedule).toBeVisible();
  await expectSelectedFilter(schedule, "past");
});

test("AC-23.3 키보드: 생년월일 2026-04-30·검진 탭에서 Tab 순서가 헤더 언어 버튼 → 안내 줄의 출처 링크 보건복지부 → 학교보건법 → 선택된 아이 칩 → 상태 필터의 선택 탭(filter-all) → 첫 카드 infant-checkup-2의 완료 체크박스다", async ({
  page,
  seed,
  screenOf,
}) => {
  const errors = collectErrors(page);
  const checkups = await openCheckups(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  await expect(cards(checkups)).toHaveCount(CHECKUP_CARDS);
  const links = checkups.getByTestId("disclaimer-sources").getByRole("link");

  await checkups.getByTestId("header-language-button").focus();
  await expect(checkups.getByTestId("header-language-button")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(links.nth(0)).toBeFocused();
  await expect(links.nth(0)).toHaveAccessibleName("보건복지부");
  await page.keyboard.press("Tab");
  await expect(links.nth(1)).toBeFocused();
  await expect(links.nth(1)).toHaveAccessibleName("학교보건법");
  await page.keyboard.press("Tab");
  await expect(
    checkups.getByRole("radio", { name: "2026-04-30" })
  ).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(checkups.getByTestId("filter-all")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(checkboxOf(checkups, "infant-checkup-2")).toBeFocused();
  expect(errors).toEqual([]);
});

test("AC-23.4 검진 탭의 카드 infant-checkup-2는 배지 '곧 검진'·kind-badge '건강검진'이고 체크박스 이름이 '영유아 건강검진 2차: 검진 완료'이며, 누르면 aria-checked=true·배지 '완료'·라이브 영역 고지 '영유아 건강검진 2차: 완료로 표시했어요'·저장된 완료 기록 [infant-checkup-2]이다", async ({
  page,
  seed,
  screenOf,
}) => {
  const checkups = await openCheckups(page, screenOf, seed, {
    [BIRTHDATE_KEY]: "2026-04-30",
  });
  const checkup = card(checkups, "infant-checkup-2");
  await expect(checkup.getByTestId("status-badge")).toHaveText("곧 검진");
  await expect(checkup.getByTestId("kind-badge")).toHaveText("건강검진");
  await expect(checkup.getByTestId("category-badge")).toHaveCount(0);
  await expect(checkup).toContainText("영유아 건강검진 2차");
  const checkbox = checkups.getByRole("checkbox", {
    name: "영유아 건강검진 2차: 검진 완료",
    exact: true,
  });
  await expect(checkbox).toHaveAttribute("aria-checked", "false");

  await checkbox.click();

  await expect(checkbox).toHaveAttribute("aria-checked", "true");
  await expect(checkup.getByTestId("status-badge")).toHaveText("완료");
  await expect(checkups.getByTestId("schedule-announcement")).toHaveText(
    "영유아 건강검진 2차: 완료로 표시했어요"
  );
  await expect.poll(() => completedOf(page)).toEqual(["infant-checkup-2"]);
});
