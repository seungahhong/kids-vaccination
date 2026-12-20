import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, AppState, Linking, Platform } from "react-native";

import { STORAGE_KEYS, type StorageKey } from "@/lib/storage";
import { lightTokens, MIN_TOUCH_TARGET } from "@/theme/tokens";

import {
  deferStorage,
  describeHost,
  flushRouterMacrotask,
  getTabButton,
  getTabButtons,
  type HostElement,
  propsOf,
  renderApp,
  restoreDefaultImplementationAfterEach,
  seedStorage,
  sharedHostFocus,
  spyAppState,
  TAB_NAMES_KO,
} from "../../../test-utils/render";

// 접종·검진 일정 화면 수준(FR-03·04·05·07·09·12·14·18·20, 영속화 공통). TDD 판정: AC-5.6(앱 복귀 시 상태 재계산), AC-10.2(하이드레이션 게이트).
// 거울([unit], 공식 판정 미사용 — PRD §2.3.0): AC-4.6, 5.4, 5.5, 6.1, 6.2, 7.1~7.4, 10.1, 12.2, 16.1, 18.5, 19.x, 23.1·23.2·23.4·23.6, 27.2~27.4.
// 카드 내부(AC-8.x, 9.x) 거울은 src/components/schedule/__test__/ScheduleCard.test.tsx에 있다.
// renderApp은 실제 app/ 디렉터리를 renderRouter로 로드한다(루트 레이아웃·LoadingGate·탭 포함, 설계서 §9.5).
// 기본 주입 시각은 로컬 2026-10-18 15:00(FIXED_NOW)이다. jest iOS 프리셋에서 하단 탭의 host role은 button이라
// 접종·검진 화면의 role=tab은 상태 필터 3개뿐이다(웹은 하단 탭도 tab이므로 E2E는 이름·범위로 한정한다).
// 2026-12-13 사용자 결정(U-46)으로 접종과 검진은 하단 탭이 따로다: 접종 탭 /schedule(screen-schedule, 접종 41회차)과 검진 탭
// /checkups(screen-checkups, 영유아 건강검진 8·구강검진 4·학생 건강검진 4·초등학생 구강검진 4 = 20회차)가 같은 ScheduleView를 쓰고 종류 필터는 없다.
// 아이가 있으면 하단 탭 버튼과 아이 칩의 접근 이름 뒤에 곧 항목 건수가 붙는다("접종, 곧 8건"·"2026-04-30, 곧 8건", FR-20).
// 그래서 하단 탭은 getTabButton으로 찾고, 칩은 건수까지 넣은 이름으로 찾는다.
// 이 파일 앞부분은 접종 탭, 뒤의 "검진 탭" 묶음이 /checkups, 마지막 묶음이 아이 칩의 곧 항목 숫자 배지다.

const EMPTY_TEXT_KO = "생년월일을 먼저 입력해주세요";
const DISCLAIMER_KO =
  "이 정보는 참고용이며, 정확한 내용은 의료진과 상담하세요.";
// 접종 탭에서 2026-04-30 출생·필터 "전체"의 화면 순서(AC-6.1, U-13·U-15): 접종할 구역(출생 시 RSV 항체주사 ~ 만 12세 6개월
// HPV 2차) 다음 지난 구역(출생 시~생후 4개월). 출생 시(0) 그룹은 두 구역에 나뉘어 두 번 나온다. 검진 카드는 없다(검진 탭).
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
const PAST_SECTION_KO = "지난 일정";
/** 탭별 카드 수: 접종 14종 41회차, 검진 4종 20회차(영유아 건강검진 8·영유아 구강검진 4·학생 건강검진 4·초등학생 구강검진 4) */
const VACCINATION_CARDS = 41;
const CHECKUP_CARDS = 20;
/** 검진 일정 id(영유아 건강검진·영유아 구강검진·학생 건강검진·초등학생 구강검진). 접종 id와 겹치지 않는다 */
const CHECKUP_ID =
  /^(infant-checkup|infant-dental|school-checkup|elementary-dental)-\d$/;

type Scope = ReturnType<typeof within>;

// jest 프리셋의 AppState.addEventListener는 이미 jest.fn이라 spyAppState의 구현 설정이 restoreAllMocks로 되돌아가지 않는다(P4 메모).
// 기본 구현을 테스트마다 복원한다.
restoreDefaultImplementationAfterEach(jest.mocked(AppState.addEventListener));

/** 저장값을 시드하고 /schedule(접종 탭)을 열어 하이드레이션이 끝난 일정 화면 범위 질의를 돌려준다 */
async function openSchedule(
  values: Partial<Record<StorageKey, string>> = {}
): Promise<Scope> {
  await seedStorage(values);
  await renderApp({ initialUrl: "/schedule" });
  return within(await screen.findByTestId("screen-schedule"));
}

/** 저장값을 시드하고 /checkups(검진 탭)를 열어 하이드레이션이 끝난 검진 화면 범위 질의를 돌려준다 */
async function openCheckups(
  values: Partial<Record<StorageKey, string>> = {}
): Promise<Scope> {
  await seedStorage(values);
  await renderApp({ initialUrl: "/checkups" });
  return within(await screen.findByTestId("screen-checkups"));
}

/** 숨김 요소까지 포함해 testID가 pattern과 맞는 요소 수(E2E의 toHaveCount처럼 센다) */
function countByTestId(pattern: string | RegExp): number {
  return screen.queryAllByTestId(pattern, { includeHiddenElements: true })
    .length;
}

/** 카드 안의 testID 요소(배지·날짜 등) */
function inCard(schedule: Scope, id: string, testID: string) {
  return within(schedule.getByTestId(`schedule-card-${id}`)).getByTestId(
    testID
  );
}

/** 카드 내 배지(status-badge) 중 텍스트가 정확히 label인 개수 */
function countBadges(schedule: Scope, label: string): number {
  return schedule
    .queryAllByTestId("status-badge")
    .filter((badge) => within(badge).queryByText(label) !== null).length;
}

/** 선택한 필터 탭만 selected다(role tab = testID filter-*) */
function expectSelectedFilter(
  schedule: Scope,
  selected: "all" | "upcoming" | "past"
): void {
  const names = { all: "전체", upcoming: "예정", past: "지남" } as const;
  for (const key of ["all", "upcoming", "past"] as const) {
    const tab = schedule.getByRole("tab", { name: names[key] });
    expect(tab).toBe(schedule.getByTestId(`filter-${key}`));
    if (key === selected) {
      expect(tab).toBeSelected();
    } else {
      expect(tab).not.toBeSelected();
    }
  }
}

/** 트리(문서) 순서대로 그룹 헤더와 카드를 읽어 그룹 헤더 testID별 카드 id 목록으로 묶는다(AC-6.1 그룹별 카드 수) */
function groupLayout(schedule: Scope) {
  const groups: { header: string; cards: string[] }[] = [];
  for (const node of schedule.getAllByTestId(
    /^(group-header-|schedule-card-)/
  )) {
    const testID = String(node.props.testID);
    if (testID.startsWith("group-header-")) {
      groups.push({ header: testID, cards: [] });
      continue;
    }
    const current = groups[groups.length - 1];
    if (!current) throw new Error(`그룹 헤더 앞에 카드가 있다: ${testID}`);
    current.cards.push(testID.replace("schedule-card-", ""));
  }
  return groups;
}

// ---------------------------------------------------------------------------
// TDD 판정 AC
// ---------------------------------------------------------------------------

// FR-07 US-10. 루트 LoadingGate가 세 키 하이드레이션까지 Slot을 막으므로(P-07) 지연 중에는 일정 화면 자체가 없다.
describe("AC-10.2 하이드레이션 게이트와 빈 상태", () => {
  it("AC-10.2 (a) getItem이 지연 Promise인 동안 일정 화면을 렌더하면 '생년월일을 먼저 입력해주세요'가 렌더되지 않고, null로 resolve하면 빈 상태 텍스트가 렌더된다", async () => {
    const storage = deferStorage([STORAGE_KEYS.birthdate]);
    await renderApp({ initialUrl: "/schedule" });

    expect(
      screen.queryByText(EMPTY_TEXT_KO, { includeHiddenElements: true })
    ).toBeNull();
    expect(screen.getByTestId("loading-gate")).toBeOnTheScreen();

    await storage.resolve(STORAGE_KEYS.birthdate, null);

    expect(await screen.findByText(EMPTY_TEXT_KO)).toBeOnTheScreen();
    expect(screen.getByTestId("screen-schedule")).toBeOnTheScreen();
    expect(screen.queryByTestId("loading-gate")).toBeNull();
  });

  it("AC-10.2 (b) 별도 렌더에서 getItem을 '2024-01-31'로 resolve하면 빈 상태 텍스트 없이 카드 41개가 렌더된다", async () => {
    const storage = deferStorage([STORAGE_KEYS.birthdate]);
    await renderApp({ initialUrl: "/schedule" });

    expect(screen.getByTestId("loading-gate")).toBeOnTheScreen();
    expect(countByTestId(/^schedule-card-/)).toBe(0);

    await storage.resolve(STORAGE_KEYS.birthdate, "2024-01-31");

    expect(await screen.findAllByTestId(/^schedule-card-/)).toHaveLength(41);
    expect(
      screen.queryByText(EMPTY_TEXT_KO, { includeHiddenElements: true })
    ).toBeNull();
    expect(countByTestId("schedule-empty")).toBe(0);
  });
});

// FR-03 US-5. 일정 useMemo는 todayKey(toIsoDate(useToday()))에 의존하므로 앱 복귀 시 날짜가 바뀌면 상태를 다시 계산한다(설계서 §5.9).
describe("AC-5.6 앱 복귀 시 날짜가 바뀌면 상태 재계산", () => {
  it("AC-5.6 저장값 2026-09-18, 시계 2026-10-18 15:00에서 hepb-2(시작 2026-10-18) 배지가 '곧 접종'이고, (1) 같은 날 23:00에 background→active면 그대로, (2) 2026-10-19 09:00에 background→active면 '지남'으로 바뀐다", async () => {
    const appState = spyAppState();
    let clockNow = new Date(2026, 9, 18, 15, 0, 0);
    await seedStorage({ [STORAGE_KEYS.birthdate]: "2026-09-18" });
    await renderApp({ initialUrl: "/schedule", now: () => clockNow });
    await screen.findByTestId("schedule-card-hepb-2");
    const hepb2Badge = () =>
      within(screen.getByTestId("schedule-card-hepb-2")).getByTestId(
        "status-badge"
      );

    expect(hepb2Badge()).toHaveTextContent("곧 접종");
    expect(appState.addEventListener).toHaveBeenCalledWith(
      "change",
      expect.any(Function)
    );

    // (1) 같은 날 밤: 날짜가 그대로라 상태도 그대로다
    clockNow = new Date(2026, 9, 18, 23, 0, 0);
    await appState.emit("background");
    await appState.emit("active");
    expect(hepb2Badge()).toHaveTextContent("곧 접종");

    // (2) 다음 날 아침 복귀: 오늘이 2026-10-19가 되어 2026-10-18 시작 항목은 지남이다(앱 재시작 불필요)
    clockNow = new Date(2026, 9, 19, 9, 0, 0);
    await appState.emit("background");
    await appState.emit("active");
    expect(hepb2Badge()).toHaveTextContent("지남");
  });
});

// ---------------------------------------------------------------------------
// 거울 테스트(E2E AC의 회귀 확인용, 공식 판정 아님 — PRD §2.3.0)
// ---------------------------------------------------------------------------

// 말일 고정 월 덧셈(T6 결함 2)이 화면 날짜에 반영된다.
describe("AC-4.6 [unit] 말일 출생 일정 날짜", () => {
  it("AC-4.6 [unit] 생년월일 2024-01-31을 저장하고 접종 탭을 보면 hepb-2 날짜가 '2024년 2월 29일'(원본 결함이면 3월 2일), dtap-1이 '2024년 3월 31일'이고 카드가 41개다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2024-01-31",
    });

    expect(inCard(schedule, "hepb-2", "schedule-date")).toHaveTextContent(
      "2024년 2월 29일"
    );
    expect(inCard(schedule, "dtap-1", "schedule-date")).toHaveTextContent(
      "2024년 3월 31일"
    );
    expect(schedule.getAllByTestId(/^schedule-card-/)).toHaveLength(41);
  });
});

// 기준일 2026-10-18의 접종 탭 상태 집계는 lib AC-5.3과 같다(past 13 / soon 8 / upcoming 20). 검진 카드는 검진 탭에만 있다(2026-12-13).
describe("AC-5.4 [unit] 2026-04-30 출생 상태 배지", () => {
  it("AC-5.4 [unit] 생년월일 2026-04-30·필터 전체이면 접종 탭 카드 내 배지가 지남 13·곧 접종 8·예정 20이고 bcg-1은 지남, hepb-3은 곧 접종, hib-4는 예정이며 '곧 검진' 배지와 검진 카드는 없다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    expect(schedule.getAllByTestId("status-badge")).toHaveLength(41);
    expect(countBadges(schedule, "지남")).toBe(13);
    expect(countBadges(schedule, "곧 접종")).toBe(8);
    expect(countBadges(schedule, "예정")).toBe(20);
    expect(countBadges(schedule, "곧 검진")).toBe(0);
    expect(cardOrder(schedule).filter((id) => CHECKUP_ID.test(id))).toEqual([]);
    expect(inCard(schedule, "bcg-1", "status-badge")).toHaveTextContent("지남");
    expect(inCard(schedule, "hepb-3", "status-badge")).toHaveTextContent(
      "곧 접종"
    );
    expect(inCard(schedule, "hib-4", "status-badge")).toHaveTextContent("예정");
  });
});

// 오늘 시작은 지남이 아니라 곧 접종이고, 오늘+31일은 예정이다(lib AC-5.1).
describe("AC-5.5 [unit] 오늘 출생 상태 배지", () => {
  it("AC-5.5 [unit] 생년월일 2026-10-18(오늘)이면 bcg-1·hepb-1 배지가 곧 접종, hepb-2는 '2026년 11월 18일'·예정이고 배지가 지남 0·곧 접종 3(bcg-1·hepb-1·nirsevimab-1)·예정 38이다(검진 infant-checkup-1은 검진 탭)", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-10-18",
    });

    expect(inCard(schedule, "bcg-1", "status-badge")).toHaveTextContent(
      "곧 접종"
    );
    expect(inCard(schedule, "hepb-1", "status-badge")).toHaveTextContent(
      "곧 접종"
    );
    expect(inCard(schedule, "hepb-2", "schedule-date")).toHaveTextContent(
      "2026년 11월 18일"
    );
    expect(inCard(schedule, "hepb-2", "status-badge")).toHaveTextContent(
      "예정"
    );
    expect(schedule.getAllByTestId("status-badge")).toHaveLength(41);
    expect(countBadges(schedule, "지남")).toBe(0);
    expect(countBadges(schedule, "곧 접종")).toBe(3);
    expect(countBadges(schedule, "예정")).toBe(38);
  });
});

// 그룹 헤더는 role=heading이고 라벨은 formatMonthsLabel(lib AC-6.3)이다.
describe("AC-6.1 [unit] 월령 그룹 타임라인", () => {
  it("AC-6.1 [unit] 생년월일 2026-04-30·필터 전체이면 그룹 헤더가 접종할 출생 시 ~ 만 12세 6개월, 구역 제목 '지난 일정', 지난 출생 시 ~ 생후 4개월 순서로 16개, 그룹별 카드 수가 1·7·1·7·2·1·1·3·1·1·2·1·2·1·5·5이고 생후 2개월 그룹은 dtap-1·ipv-1·hib-1·pcv-1·rv-1이다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    const headers = schedule.getAllByTestId(/^group-header-/);
    expect(headers).toHaveLength(16);
    GROUP_LABELS_KO.forEach((label, index) => {
      expect(headers[index]).toHaveTextContent(label);
      // 출생 시는 두 구역에 한 번씩 있어 같은 이름의 heading이 둘이다
      expect(schedule.getAllByRole("heading", { name: label })).toContain(
        headers[index]
      );
    });
    const layout = groupLayout(schedule);
    expect(layout.map((group) => group.header)).toEqual(
      GROUP_MONTHS.map((months) => `group-header-${months}`)
    );
    expect(layout.map((group) => group.cards.length)).toEqual([
      1, 7, 1, 7, 2, 1, 1, 3, 1, 1, 2, 1, 2, 1, 5, 5,
    ]);
    expect(layout[0]?.cards).toEqual(["nirsevimab-1"]);
    expect(layout[14]?.cards).toEqual([
      "dtap-1",
      "ipv-1",
      "hib-1",
      "pcv-1",
      "rv-1",
    ]);
    // 구역 제목은 1개이고 트리 순서상 만 12세 6개월(150) 그룹 헤더 다음, 두 번째 출생 시(0) 그룹 헤더 앞이다
    const pastSection = schedule.getByTestId("schedule-past-section");
    expect(schedule.getByRole("heading", { name: PAST_SECTION_KO })).toBe(
      pastSection
    );
    const outline = schedule
      .getAllByTestId(/^(group-header-|schedule-past-section$)/)
      .map((node) => String(node.props.testID));
    expect(outline.slice(11, 14)).toEqual([
      "group-header-150",
      "schedule-past-section",
      "group-header-0",
    ]);
  });
});

// 라벨은 현재 로케일의 formatMonthsLabel이다.
describe("AC-6.2 [unit] 일본어 그룹 라벨", () => {
  it("AC-6.2 [unit] AC-6.1에 저장값 locale 'ja'를 더하면 그룹 헤더가 出生時 ~ 12歳6ヶ月, 出生時 ~ 生後4ヶ月 순서의 일본어 라벨이고 구역 제목은 過去の日程다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
      [STORAGE_KEYS.locale]: "ja",
    });

    const labels = [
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
    ];
    const headers = schedule.getAllByTestId(/^group-header-/);
    expect(headers).toHaveLength(16);
    labels.forEach((label, index) => {
      expect(headers[index]).toHaveTextContent(label);
    });
    expect(schedule.getByTestId("schedule-past-section")).toHaveTextContent(
      "過去の日程"
    );
  });
});

// 필터는 role=tablist 안의 role=tab + selected 상태다(설계서 §5.8).
describe("AC-7.1 [unit] 필터 초기 상태", () => {
  it("AC-7.1 [unit] 생년월일 2026-04-30으로 접종 탭에 처음 진입하면 필터가 전체·예정·지남 3개(role tab)이고 filter-all만 selected이며 카드는 41개다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    const tabs = schedule.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    ["전체", "예정", "지남"].forEach((name, index) => {
      expect(tabs[index]).toHaveAccessibleName(name);
    });
    expectSelectedFilter(schedule, "all");
    expect(schedule.getAllByTestId(/^schedule-card-/)).toHaveLength(41);
  });
});

// '예정' = soon + upcoming(lib AC-7.5).
describe("AC-7.2 [unit] 예정 필터", () => {
  it("AC-7.2 [unit] 접종 탭에서 '예정'을 누르면 filter-upcoming만 selected, 카드 28개(곧 접종 8 + 예정 20, 지남 0), 그룹 헤더 12개(첫 출생 시, 마지막 만 12세 6개월)이고 구역 제목 schedule-past-section은 0개다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    await fireEvent.press(schedule.getByRole("tab", { name: "예정" }));

    expectSelectedFilter(schedule, "upcoming");
    expect(schedule.getAllByTestId(/^schedule-card-/)).toHaveLength(28);
    expect(countBadges(schedule, "곧 접종")).toBe(8);
    expect(countBadges(schedule, "예정")).toBe(20);
    expect(countBadges(schedule, "지남")).toBe(0);
    const headers = schedule.getAllByTestId(/^group-header-/);
    expect(headers).toHaveLength(12);
    expect(headers[0]).toHaveTextContent("출생 시");
    expect(headers[headers.length - 1]).toHaveTextContent("만 12세 6개월");
    expect(countByTestId("schedule-past-section")).toBe(0);
  });
});

// '지남' = past만, '전체'로 돌아오면 41개다.
describe("AC-7.3 [unit] 지남 필터와 전체 복귀", () => {
  it("AC-7.3 [unit] 접종 탭에서 '지남'을 누르면 카드 13개 전부 배지가 지남이고 그룹 헤더는 출생 시·생후 1개월·생후 2개월·생후 4개월 4개이며 구역 제목은 0개이고, 이어서 '전체'를 누르면 카드 41개·filter-all selected로 돌아온다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));

    expectSelectedFilter(schedule, "past");
    expect(schedule.getAllByTestId(/^schedule-card-/)).toHaveLength(13);
    expect(schedule.getAllByTestId("status-badge")).toHaveLength(13);
    expect(countBadges(schedule, "지남")).toBe(13);
    const headers = schedule.getAllByTestId(/^group-header-/);
    expect(headers).toHaveLength(4);
    ["출생 시", "생후 1개월", "생후 2개월", "생후 4개월"].forEach(
      (label, index) => {
        expect(headers[index]).toHaveTextContent(label);
      }
    );
    expect(countByTestId("schedule-past-section")).toBe(0);

    await fireEvent.press(schedule.getByRole("tab", { name: "전체" }));

    expect(schedule.getAllByTestId(/^schedule-card-/)).toHaveLength(41);
    expectSelectedFilter(schedule, "all");
  });
});

// 0건 필터는 필터·면책 문구만 남고 빈 상태는 생년월일 없음 전용이다(설계서 §5.9).
describe("AC-7.4 [unit] 결과 0건 필터", () => {
  it("AC-7.4 [unit] 생년월일 2026-10-18에서 접종 탭의 '지남'을 누르면 카드·그룹 헤더 0개이고 필터 3개와 disclaimer는 그대로이며 schedule-empty는 0개다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-10-18",
    });
    expect(schedule.getAllByTestId(/^schedule-card-/)).toHaveLength(41);

    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));

    expectSelectedFilter(schedule, "past");
    expect(countByTestId(/^schedule-card-/)).toBe(0);
    expect(countByTestId(/^group-header-/)).toBe(0);
    expect(schedule.getAllByRole("tab")).toHaveLength(3);
    expect(schedule.getByTestId("disclaimer")).toHaveTextContent(DISCLAIMER_KO);
    expect(countByTestId("schedule-empty")).toBe(0);
    expect(
      screen.queryByText(EMPTY_TEXT_KO, { includeHiddenElements: true })
    ).toBeNull();
  });
});

// 빈 상태에서는 필터·면책 문구를 표시하지 않는다(P-12).
describe("AC-10.1 [unit] 생년월일 없음 → 빈 상태와 홈 이동", () => {
  it("AC-10.1 [unit] 저장값 없이 /schedule에 진입하면 schedule-empty 안에 안내 문구와 '홈으로 이동' 버튼이 있고 카드·필터·disclaimer는 0개이며, 버튼을 누르면 경로가 /다", async () => {
    await renderApp({ initialUrl: "/schedule" });
    const empty = await screen.findByTestId("schedule-empty");

    expect(within(empty).getByText(EMPTY_TEXT_KO)).toBeOnTheScreen();
    const goHome = within(empty).getByRole("button", { name: "홈으로 이동" });
    expect(goHome).toBe(within(empty).getByTestId("go-home"));
    expect(countByTestId(/^schedule-card-/)).toBe(0);
    expect(countByTestId(/^filter-/)).toBe(0);
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(countByTestId("disclaimer")).toBe(0);

    await fireEvent.press(goHome);

    expect(screen).toHavePathname("/");
    expect(await screen.findByTestId("screen-home")).toBeOnTheScreen();
  });
});

// 제목·필터·배지·날짜·면책 문구가 모두 저장 로케일(ja)을 따른다.
describe("AC-12.2 [unit] 일본어 접종 화면", () => {
  it("AC-12.2 [unit] 저장값 locale 'ja'·생년월일 2026-04-30이면 접종 탭 제목 予防接種日程, 필터 全て·予定·過去, hepb-3 배지 もうすぐ, bcg-1은 過去·2026年4月30日 ~ 2026年5月30日을 포함하고 disclaimer는 일본어다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
      [STORAGE_KEYS.locale]: "ja",
    });

    expect(
      schedule.getByRole("heading", { name: "予防接種日程" })
    ).toBeOnTheScreen();
    const tabs = schedule.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    ["全て", "予定", "過去"].forEach((name, index) => {
      expect(tabs[index]).toHaveAccessibleName(name);
    });
    expect(inCard(schedule, "hepb-3", "status-badge")).toHaveTextContent(
      "もうすぐ"
    );
    const bcg1 = within(schedule.getByTestId("schedule-card-bcg-1"));
    expect(bcg1.getByText("過去")).toBeOnTheScreen();
    expect(bcg1.getByTestId("schedule-date")).toHaveTextContent(
      "2026年4月30日 ~ 2026年5月30日"
    );
    expect(schedule.getByTestId("disclaimer")).toHaveTextContent(
      "この情報は参考用です。正確な内容は医療機関にご相談ください。"
    );
  });
});

// E2E의 boundingBox 비교 대신 트리(문서) 순서로 "목록 위"를 본다.
describe("AC-16.1 [unit] 일정 화면 면책 문구", () => {
  it("AC-16.1 [unit] 생년월일 2026-04-30이면 disclaimer가 1개(한국어 문구)이고 트리 순서상 화면 제목 바로 아래 안내 줄이라 아이 선택(schedule-child-selector)·필터 filter-all·첫 카드 schedule-card-nirsevimab-1보다 앞에 있으며(2026-12-05 사용자 결정), 그 사이에 종류 필터(schedule-kind-filter)는 없다(2026-12-13)", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    const disclaimers = schedule.getAllByTestId("disclaimer");
    expect(disclaimers).toHaveLength(1);
    expect(disclaimers[0]).toHaveTextContent(DISCLAIMER_KO);
    const order = schedule
      .getAllByTestId(
        /^(schedule-child-selector|disclaimer|filter-all|schedule-card-.+)$/
      )
      .map((node) => String(node.props.testID));
    expect(order).toHaveLength(44);
    expect(order.slice(0, 4)).toEqual([
      "disclaimer",
      "schedule-child-selector",
      "filter-all",
      "schedule-card-nirsevimab-1",
    ]);
    expect(countByTestId("schedule-kind-filter")).toBe(0);
  });
});

// 손상된 생년월일은 birthdateCodec이 null로 읽어 "값 없음"과 같다(AC-18.4).
describe("AC-18.5 [unit] 손상된 생년월일 저장값", () => {
  it("AC-18.5 [unit] 저장값 생년월일 'abc'로 /schedule에 진입하면 '생년월일을 먼저 입력해주세요'가 보이고 카드는 0개이며, 홈 탭에서 existing-birthdate-shortcut은 0개다", async () => {
    const schedule = await openSchedule({ [STORAGE_KEYS.birthdate]: "abc" });

    expect(schedule.getByText(EMPTY_TEXT_KO)).toBeOnTheScreen();
    expect(countByTestId(/^schedule-card-/)).toBe(0);

    await fireEvent.press(screen.getByRole("button", { name: "홈" }));

    expect(screen).toHavePathname("/");
    const home = within(await screen.findByTestId("screen-home"));
    // 홈이 완전히 렌더된 뒤(제출 버튼 표시) 0개를 판정한다
    expect(home.getByTestId("birthdate-submit")).toBeOnTheScreen();
    expect(countByTestId("existing-birthdate-shortcut")).toBe(0);
  });
});

// G-6 (c)(PRD §7.2): 카드 토글은 카드 컴포넌트 거울(src/components/schedule/__test__/ScheduleCard.test.tsx)만 role + 이름으로 찾고 있었다.
// 화면 수준에서도 접근 이름(헤더 텍스트: 이름+회차, 배지, 날짜. 질병은 U-35에서 상세로 옮김)과 상태 열(expanded)로 조회한다(P12 보강).
describe("G-6 (c) 일정 카드 토글 role·접근 이름 조회", () => {
  it("G-6 (c) 생년월일 2026-04-30이면 schedule-card-bcg-1의 card-toggle을 getByRole('button', { name: 'BCG(피내용) 1차 지남 필수 2026년 4월 30일 ~ 2026년 5월 30일', expanded: false })로 찾고, 누르면 같은 이름의 expanded=true 버튼이 된다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    const card = within(schedule.getByTestId("schedule-card-bcg-1"));

    const toggle = card.getByRole("button", {
      name: "BCG(피내용) 1차 지남 필수 2026년 4월 30일 ~ 2026년 5월 30일",
      expanded: false,
    });
    expect(toggle).toBe(card.getByTestId("card-toggle"));

    await fireEvent.press(toggle);

    expect(
      card.getByRole("button", {
        name: "BCG(피내용) 1차 지남 필수 2026년 4월 30일 ~ 2026년 5월 30일",
        expanded: true,
      })
    ).toBe(card.getByTestId("card-toggle"));
  });
});

// ---------------------------------------------------------------------------
// 리뷰 라운드 1 회귀 테스트(그룹 B). 제목은 리뷰 ID(R1-xx)로 시작한다(AC 집계 ^AC-와 섞이지 않음).
// ---------------------------------------------------------------------------

/**
 * 접종(기본)·검진 화면 컨테이너 안에서 role prop이 role인 host 요소
 * (jest에서 tablist·tabpanel·radiogroup 컨테이너는 접근성 요소가 아니라 getByRole 대상이 아님)
 */
async function findScheduleContainerRoles(
  role: string,
  screenTestID: "screen-schedule" | "screen-checkups" = "screen-schedule"
) {
  const container = await screen.findByTestId(screenTestID);
  return container.queryAll((node) => node.props.role === role);
}

// R1-05: 필터 role="tab"마다 id(nativeID)와 aria-controls가 있고, 일정 목록은 role="tabpanel" + aria-labelledby(선택된 탭)다.
// 면책 문구는 필터와 무관하게 항상 보이므로 패널 밖에 둔다. 웹 DOM 속성은 e2e/review-r1-a11y.spec.ts가 본다.
describe("R1-05 필터 탭과 일정 목록 tabpanel 연결", () => {
  it("R1-05 생년월일 2026-04-30이면 필터 탭마다 nativeID와 aria-controls(목록 패널 nativeID)가 있고, 목록 패널은 role tabpanel·aria-labelledby가 선택된 탭이라 이름이 '전체'(카드 41개)이며, '지남'을 누르면 이름 '지남'·카드 13개가 되고 면책 문구는 패널 밖이다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    const panels = await findScheduleContainerRoles("tabpanel");
    expect(panels).toHaveLength(1);
    const panel = panels[0];
    if (panel === undefined) throw new Error("tabpanel이 없다");
    const panelId: unknown = panel.props.nativeID;
    expect(typeof panelId).toBe("string");

    const tabIds = schedule.getAllByRole("tab").map((tab) => {
      expect(tab).toHaveProp("aria-controls", panelId);
      const id: unknown = tab.props.nativeID;
      expect(typeof id).toBe("string");
      return id;
    });
    expect(new Set(tabIds).size).toBe(3);
    expect(panel).toHaveProp(
      "aria-labelledby",
      schedule.getByRole("tab", { name: "전체" }).props.nativeID
    );
    expect(panel).toHaveAccessibleName("전체");
    expect(within(panel).getAllByTestId(/^schedule-card-/)).toHaveLength(41);
    expect(within(panel).queryAllByTestId("disclaimer")).toHaveLength(0);

    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));

    expect(panel).toHaveProp(
      "aria-labelledby",
      schedule.getByRole("tab", { name: "지남" }).props.nativeID
    );
    expect(panel).toHaveAccessibleName("지남");
    expect(within(panel).getAllByTestId(/^schedule-card-/)).toHaveLength(13);
    expect(schedule.getByTestId("disclaimer")).toBeOnTheScreen();
  });
});

/** DateTimePicker onValueChange의 첫 인자(설계서 §9.3) */
const PICK_EVENT = { nativeEvent: { timestamp: 0, utcOffset: 0 } };

// U-33: 이름이 있는 아이가 선택되면 칩 줄 아래에 "생년월일: …" 줄(schedule-birthdate)을 둔다. 이름 없는 아이는 칩이 이미 생년월일이다.
// 칩 이름 뒤의 "곧 8건"은 그 아이의 곧 접종 건수다(FR-20, 2026-04-30생은 기준일 2026-10-18에 8건).
describe("U-33 일정 화면의 생년월일", () => {
  it("U-33 이름 있는 아이 '첫째'(2024-01-31)가 선택돼 있으면 아이 선택 아래 '생년월일: 2024-01-31'이 보이고, 이름 없는 아이(칩이 곧 생년월일)를 고르면 그 줄이 사라진다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.children]: JSON.stringify({
        v: 1,
        activeId: "c1",
        children: [
          { id: "c1", name: "첫째", birthdate: "2024-01-31", completed: [] },
          { id: "c2", birthdate: "2026-04-30", completed: [] },
        ],
      }),
    });

    expect(schedule.getByTestId("schedule-birthdate")).toHaveTextContent(
      "생년월일: 2024-01-31"
    );

    await fireEvent.press(
      schedule.getByRole("radio", { name: "2026-04-30, 곧 8건" })
    );

    expect(
      schedule.getByRole("radio", {
        name: "2026-04-30, 곧 8건",
        checked: true,
      })
    ).toBeOnTheScreen();
    expect(schedule.queryByTestId("schedule-birthdate")).toBeNull();
  });
});

// R1-06: 아이(생년월일)가 바뀌면 일정 화면의 필터·카드 펼침이 처음 상태로 돌아간다(원본은 진입마다 "전체").
// 탭 화면은 언마운트되지 않으므로 아이 id와 생년월일을 key로 본문을 다시 마운트한다. 헤더 메뉴의 날짜 입력은 iOS 피커 모달로 한다(AC-2.2와 같은 경로).
// 칩 이름의 건수(FR-20): 2026-10-18생(오늘 출생)은 곧 접종 3건(bcg-1·hepb-1·nirsevimab-1), 2024-01-31생 '첫째'는 2건(hepa-2·ijev-3)이다.
describe("R1-06 아이가 바뀌면 일정 필터·카드 펼침 초기화", () => {
  it("R1-06 생년월일 2026-04-30 일정에서 '지남'을 고르고 bcg-1을 펼친 뒤 헤더 '아이 추가'로 2026-10-18 아이를 더하면 그 아이가 선택되고 일정 필터는 '전체'·카드 41개이며 bcg-1은 접혀 있다(v1.7: 홈 대신 헤더에서 추가, U-30)", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));
    expectSelectedFilter(schedule, "past");
    expect(schedule.getAllByTestId(/^schedule-card-/)).toHaveLength(13);
    const bcg1 = within(schedule.getByTestId("schedule-card-bcg-1"));
    await fireEvent.press(bcg1.getByRole("button", { expanded: false }));
    expect(bcg1.getByTestId("card-details")).toBeOnTheScreen();

    await fireEvent.press(
      schedule.getByRole("button", { name: "아이 추가", expanded: false })
    );
    const panel = within(schedule.getByTestId("header-add-panel"));
    await fireEvent.press(
      panel.getByRole("button", { name: "생년월일, 생년월일 선택" })
    );
    const modal = within(screen.getByTestId("birthdate-picker-modal"));
    await fireEvent(
      modal.getByTestId("datetimepicker-mock"),
      "valueChange",
      PICK_EVENT,
      new Date(2026, 9, 18)
    );
    await fireEvent.press(modal.getByRole("button", { name: "확인" }));
    await fireEvent.press(panel.getByRole("button", { name: "일정 확인하기" }));

    expect(screen).toHavePathname("/schedule");
    const next = within(await screen.findByTestId("screen-schedule"));
    expect(next.queryByTestId("header-add-panel")).toBeNull();
    expect(
      next.getByRole("radio", { name: "2026-10-18, 곧 3건", checked: true })
    ).toBeOnTheScreen();
    expectSelectedFilter(next, "all");
    expect(next.getAllByTestId(/^schedule-card-/)).toHaveLength(41);
    expect(
      within(next.getByTestId("schedule-card-bcg-1")).getByRole("button", {
        expanded: false,
      })
    ).toBeOnTheScreen();
    expect(next.queryAllByTestId("card-details")).toHaveLength(0);
  });

  it("R1-06 아이 선택 칩으로 다른 아이를 고르면 그 아이의 일정(생년월일 2024-01-31 → bcg-1 지남·hpv-2 예정)과 완료 기록으로 바뀌고 필터는 '전체'로 돌아온다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.children]: JSON.stringify({
        v: 1,
        activeId: "c2",
        children: [
          {
            id: "c1",
            name: "첫째",
            birthdate: "2024-01-31",
            completed: ["hpv-2"],
          },
          { id: "c2", birthdate: "2026-04-30", completed: [] },
        ],
      }),
    });
    expect(
      schedule.getByRole("radio", {
        name: "2026-04-30, 곧 8건",
        checked: true,
      })
    ).toBeOnTheScreen();
    expect(schedule.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0
    );
    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));

    await fireEvent.press(
      schedule.getByRole("radio", { name: "첫째, 곧 2건" })
    );

    expect(
      schedule.getByRole("radio", { name: "첫째, 곧 2건", checked: true })
    ).toBeOnTheScreen();
    expectSelectedFilter(schedule, "all");
    expect(
      schedule
        .getAllByRole("checkbox", { checked: true })
        .map((node) => String(node.props.accessibilityLabel))
    ).toEqual(["HPV(사람유두종바이러스) 2차: 접종 완료"]);
    expect(await storedActiveId()).toBe("c1");
  });
});

// R1-07: 일정 화면에는 tablist가 둘(필터, 하단 탭 바)이라 필터 tablist에 접근 이름(schedule.filterLabel)을 붙여 구분한다.
// 하단 탭 바(app/(tabs)/_layout.tsx)의 이름은 이 그룹 범위 밖이다(보고서 권고).
describe("R1-07 필터 tablist 접근 이름", () => {
  it("R1-07 생년월일 2026-04-30이면 일정 화면의 필터 tablist가 1개이고 aria-label이 '일정 상태 필터'다", async () => {
    await openSchedule({ [STORAGE_KEYS.birthdate]: "2026-04-30" });

    const tablists = await findScheduleContainerRoles("tablist");
    expect(tablists).toHaveLength(1);
    expect(tablists[0]).toHaveProp("aria-label", "일정 상태 필터");
  });

  it("R1-07 저장값 locale 'en'이면 필터 tablist의 aria-label이 'Status filter'다", async () => {
    await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
      [STORAGE_KEYS.locale]: "en",
    });

    const tablists = await findScheduleContainerRoles("tablist");
    expect(tablists).toHaveLength(1);
    expect(tablists[0]).toHaveProp("aria-label", "Status filter");
  });
});

// R1-08: 생년월일이 없는 빈 상태에도 화면 제목(접종 탭 schedule.title, 검진 탭 schedule.checkupTitle)이 heading으로 있다
// (다른 화면과 같은 heading 탐색 규약). 필터·면책 문구를 표시하지 않는 P-12·AC-10.1은 그대로다.
describe("R1-08 일정 빈 상태의 화면 제목", () => {
  it("R1-08 저장값 없이 /schedule에 진입하면 schedule-empty와 함께 화면 제목 '접종 일정'이 aria-level 없는(웹 h1) heading 1개로 있고 필터·면책 문구는 0개다", async () => {
    await renderApp({ initialUrl: "/schedule" });
    const schedule = within(await screen.findByTestId("screen-schedule"));

    expect(schedule.getByTestId("schedule-empty")).toBeOnTheScreen();
    const headings = schedule.getAllByRole("heading");
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveAccessibleName("접종 일정");
    expect(headings[0]).not.toHaveProp("aria-level");
    expect(countByTestId(/^filter-/)).toBe(0);
    expect(countByTestId("disclaimer")).toBe(0);
  });

  it("R1-08 저장값 없이 /checkups에 진입하면 schedule-empty와 함께 화면 제목 '검진 일정'이 aria-level 없는(웹 h1) heading 1개로 있고 카드·필터·면책 문구는 0개이며, '홈으로 이동'을 누르면 경로가 /다", async () => {
    await renderApp({ initialUrl: "/checkups" });
    const checkups = within(await screen.findByTestId("screen-checkups"));

    const empty = within(checkups.getByTestId("schedule-empty"));
    expect(empty.getByText(EMPTY_TEXT_KO)).toBeOnTheScreen();
    const headings = checkups.getAllByRole("heading");
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveAccessibleName("검진 일정");
    expect(headings[0]).not.toHaveProp("aria-level");
    expect(countByTestId(/^schedule-card-/)).toBe(0);
    expect(countByTestId(/^filter-/)).toBe(0);
    expect(countByTestId("disclaimer")).toBe(0);

    await fireEvent.press(empty.getByRole("button", { name: "홈으로 이동" }));

    expect(screen).toHavePathname("/");
    expect(await screen.findByTestId("screen-home")).toBeOnTheScreen();
  });
});

// ---------------------------------------------------------------------------
// 리뷰 라운드 2 회귀 테스트. 제목은 리뷰 ID(R2-xx)로 시작한다(AC 집계 ^AC-와 섞이지 않음).
// ---------------------------------------------------------------------------

// R2-05: 결과 0건 필터(AC-7.4 상황)에서는 목록 패널(role tabpanel)이 비어 있어 Tab 정지점이 없다. WAI-ARIA APG 탭 패턴대로 그때만
// 패널에 tabIndex 0을 줘 선택 탭 다음 Tab이 패널(이름 = 선택 탭)에 멈추게 한다. 결과가 있으면 첫 정지점이 카드 토글이라
// 패널에 tabIndex를 주지 않는다(R1-04 E2E 계약). 웹 키보드 동작은 e2e/review-r2-a11y.spec.ts가 본다.
describe("R2-05 결과 0건 필터의 빈 tabpanel", () => {
  it("R2-05 생년월일 2026-10-18에서 '지남'(0건)을 고르면 목록 패널이 tabIndex 0이고, '전체'(41건)로 돌아오면 tabIndex가 없다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-10-18",
    });
    const panels = await findScheduleContainerRoles("tabpanel");
    expect(panels).toHaveLength(1);
    const panel = panels[0];
    if (panel === undefined) throw new Error("tabpanel이 없다");
    expect(panel.props.tabIndex).toBeUndefined();

    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));

    expect(countByTestId(/^schedule-card-/)).toBe(0);
    expect(panel).toHaveProp("tabIndex", 0);
    expect(panel).toHaveAccessibleName("지남");

    await fireEvent.press(schedule.getByRole("tab", { name: "전체" }));

    expect(schedule.getAllByTestId(/^schedule-card-/)).toHaveLength(41);
    expect(panel.props.tabIndex).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 리뷰 라운드 3 회귀 테스트. 제목은 리뷰 ID(R3-xx)로 시작한다(AC 집계 ^AC-와 섞이지 않음).
// ---------------------------------------------------------------------------

// R3-01(WCAG 2.4.7): R2-05로 Tab 정지점이 된 0건 패널은 높이가 0이라 포커스 표시가 보이지 않았다(웹 포커스 링이 그려질 상자가 없고,
// Android에서도 같은 0 높이 뷰가 포커스된다). 0건이면 패널이 최소 높이 MIN_TOUCH_TARGET의 상자를 갖는다. 결과가 있으면 카드가
// 높이를 정하므로 최소 높이를 두지 않는다. 실제 포커스 링(라이트·다크 스크린숏 비교)은 e2e/review-r3-a11y.spec.ts가 본다.
describe("R3-01 결과 0건 필터의 빈 tabpanel 포커스 표시", () => {
  it("R3-01 생년월일 2026-10-18에서 '지남'(0건)을 고르면 Tab 정지점인 목록 패널이 최소 높이 MIN_TOUCH_TARGET(48)의 상자이고, '전체'(41건)로 돌아오면 최소 높이를 두지 않는다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-10-18",
    });
    const panels = await findScheduleContainerRoles("tabpanel");
    expect(panels).toHaveLength(1);
    const panel = panels[0];
    if (panel === undefined) throw new Error("tabpanel이 없다");

    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));

    expect(countByTestId(/^schedule-card-/)).toBe(0);
    expect(panel).toHaveProp("tabIndex", 0);
    expect(panel).toHaveStyle({ minHeight: MIN_TOUCH_TARGET });

    await fireEvent.press(schedule.getByRole("tab", { name: "전체" }));

    expect(schedule.getAllByTestId(/^schedule-card-/)).toHaveLength(41);
    expect(panel).not.toHaveStyle({ minHeight: MIN_TOUCH_TARGET });
  });
});

// ---------------------------------------------------------------------------
// FR-14 접종 완료 체크(US-19, U-19~U-22). 공식 판정은 e2e/schedule.spec.ts(AC-19.1~19.5·19.9·19.10), 여기는 거울([unit])이다.
// 2026-04-30 출생·기준일 2026-10-18: hepb-3 = 생후 6개월 그룹 첫 카드(곧 접종), 그 다음 카드 dtap-3, bcg-1 = 지난 구역 첫 카드.
// 체크박스는 곧 접종·예정 카드 28장에만 있고 지난 카드 13장에는 없다(U-34).
// ---------------------------------------------------------------------------

const COMPLETED_SECTION_KO = "완료한 일정";
/** hepb-3 다음 카드 dtap-3의 체크박스 접근 이름(포커스 이동 대상, U-22) */
const DTAP3_CHECKBOX_KO = "DTaP(디프테리아/파상풍/백일해) 3차: 접종 완료";
/** "전체" 필터의 접종할 구역 그룹(AC-6.1 앞 12개) */
const UPCOMING_MONTHS = [0, 6, 7, 12, 15, 18, 24, 48, 72, 132, 144, 150];

/** 트리 순서의 구역 제목·그룹 헤더 testID(구역 제목은 이름 그대로, 그룹 헤더는 월령 숫자) */
function outlineOf(schedule: Scope): (string | number)[] {
  return schedule
    .getAllByTestId(/^(group-header-\d+|schedule-(completed|past)-section)$/)
    .map((node) => {
      const testID = String(node.props.testID);
      return testID.startsWith("group-header-")
        ? Number(testID.replace("group-header-", ""))
        : testID;
    });
}

/** 저장된 아이 목록 JSON에서 아이별 완료 기록(쓰기 큐가 끝난 뒤, FR-16: 완료 기록은 아이 안에 있다) */
async function storedCompleted(): Promise<unknown> {
  await flushRouterMacrotask();
  const raw = await AsyncStorage.getItem(STORAGE_KEYS.children);
  if (raw === null) return null;
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("children" in parsed)
  ) {
    return null;
  }
  const { children } = parsed;
  return Array.isArray(children)
    ? children.map((child: unknown) =>
        typeof child === "object" && child !== null && "completed" in child
          ? child.completed
          : null
      )
    : null;
}

/** 저장된 아이 목록 JSON의 activeId */
async function storedActiveId(): Promise<unknown> {
  await flushRouterMacrotask();
  const raw = await AsyncStorage.getItem(STORAGE_KEYS.children);
  const parsed: unknown = raw === null ? null : JSON.parse(raw);
  return typeof parsed === "object" && parsed !== null && "activeId" in parsed
    ? parsed.activeId
    : null;
}

/** 카드 id의 완료 체크박스 */
function checkboxOf(schedule: Scope, id: string) {
  return within(schedule.getByTestId(`schedule-card-${id}`)).getByTestId(
    "complete-checkbox"
  );
}

/** 트리 순서의 카드 id */
function cardOrder(schedule: Scope): string[] {
  return schedule
    .getAllByTestId(/^schedule-card-/)
    .map((node) => String(node.props.testID).replace("schedule-card-", ""));
}

/** 프리셋 AccessibilityInfo.sendAccessibilityEvent는 jest.fn이라 restoreAllMocks가 기록을 지우지 않으므로 비운다 */
function clearedSendEvent() {
  const sendEvent = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
  sendEvent.mockClear();
  return sendEvent;
}

/** 화면 낭독기 포커스 이동 기록을 [대상 요약, 이벤트 종류] 문자열로(호스트 객체를 직접 비교하지 않는다) */
function focusEvents(sendEvent: ReturnType<typeof clearedSendEvent>) {
  return sendEvent.mock.calls.map(([target, type]) => [
    describeHost(target),
    type,
  ]);
}

describe("AC-19.1 [unit] 완료 체크박스·저장", () => {
  it("AC-19.1 [unit] 생년월일 2026-04-30이면 체크박스가 곧 접종·예정 카드 28개에만 있고 모두 미체크이며(지난 카드 13개에는 없음, U-34), hepb-3을 누르면 체크되고 배지가 '완료'이며 그 아이의 완료 기록이 [hepb-3]이다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    const checkboxes = schedule.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(28);
    for (const checkbox of checkboxes) expect(checkbox).not.toBeChecked();
    expect(cardOrder(schedule)).toHaveLength(41);

    await fireEvent.press(checkboxOf(schedule, "hepb-3"));
    await flushRouterMacrotask();

    expect(
      schedule.getByRole("checkbox", { name: "B형간염 3차: 접종 완료" })
    ).toBeChecked();
    expect(
      within(schedule.getByTestId("schedule-card-hepb-3")).getByTestId(
        "status-badge"
      )
    ).toHaveTextContent("완료");
    expect(schedule.getAllByRole("checkbox", { checked: true })).toHaveLength(
      1
    );
    expect(await storedCompleted()).toEqual([["hepb-3"]]);
  });

  it("AC-19.1 [unit] 저장값 '2026-04-30|hepb-3'으로 다시 열면 hepb-3만 체크된 채로 완료 구역에 있다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
      [STORAGE_KEYS.completed]: "2026-04-30|hepb-3",
    });

    expect(
      schedule
        .getAllByRole("checkbox", { checked: true })
        .map((node) => String(node.props.accessibilityLabel))
    ).toEqual(["B형간염 3차: 접종 완료"]);
    expect(outlineOf(schedule)).toContain("schedule-completed-section");
  });
});

describe("AC-19.2 [unit] '전체'에서 완료 항목은 지난 일정 위", () => {
  it("AC-19.2 [unit] '전체'에서 hepb-3을 체크하면 접종할 구역(생후 6개월 6장) → 구역 제목 '완료한 일정' → 생후 6개월 [hepb-3] → '지난 일정' → 지난 구역 순이고 카드는 41개 그대로다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    await fireEvent.press(checkboxOf(schedule, "hepb-3"));

    expect(outlineOf(schedule)).toEqual([
      ...UPCOMING_MONTHS,
      "schedule-completed-section",
      6,
      "schedule-past-section",
      0,
      1,
      2,
      4,
    ]);
    const layout = groupLayout(schedule);
    expect(layout[1]?.cards).toEqual([
      "dtap-3",
      "ipv-3",
      "hib-3",
      "pcv-3",
      "rv-3",
      "flu-1",
    ]);
    expect(layout[12]).toEqual({
      header: "group-header-6",
      cards: ["hepb-3"],
    });
    expect(schedule.getByRole("heading", { name: COMPLETED_SECTION_KO })).toBe(
      schedule.getByTestId("schedule-completed-section")
    );
    expect(cardOrder(schedule)).toHaveLength(41);
  });
});

describe("AC-19.3 [unit] '예정'에서 완료 항목은 맨 아래", () => {
  it("AC-19.3 [unit] '예정'에서 hepb-3을 체크하면 마지막 카드가 hepb-3이고 그 앞에 구역 제목 '완료한 일정'이 있으며, 카드 28개·지난 구역 제목 0개다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    await fireEvent.press(schedule.getByRole("tab", { name: "예정" }));

    await fireEvent.press(checkboxOf(schedule, "hepb-3"));

    const order = cardOrder(schedule);
    expect(order).toHaveLength(28);
    expect(order[order.length - 1]).toBe("hepb-3");
    expect(outlineOf(schedule).slice(-3)).toEqual([
      150,
      "schedule-completed-section",
      6,
    ]);
    expect(countByTestId("schedule-past-section")).toBe(0);
  });
});

describe("AC-19.4 [unit] 체크 해제", () => {
  it("AC-19.4 [unit] 완료한 hepb-3을 다시 누르면 생후 6개월 그룹 첫 자리로 돌아오고 '완료한 일정' 구역 제목은 0개이며 저장값은 '2026-04-30|'이다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
      [STORAGE_KEYS.completed]: "2026-04-30|hepb-3",
    });

    await fireEvent.press(checkboxOf(schedule, "hepb-3"));
    await flushRouterMacrotask();

    expect(groupLayout(schedule)[1]?.cards[0]).toBe("hepb-3");
    expect(countByTestId("schedule-completed-section")).toBe(0);
    expect(checkboxOf(schedule, "hepb-3")).not.toBeChecked();
    expect(await storedCompleted()).toEqual([[]]);
  });
});

// U-34: 지난 카드에는 체크박스가 없다. 지나기 전에 체크해 둔 기록이 있으면 "완료", 없으면 "지남" 배지다.
describe("AC-19.5 [unit] 지난 카드는 체크박스 없이 배지만", () => {
  /** 지난 구역 카드 id(전체 필터의 29번째부터 13장) */
  function pastCards(schedule: Scope): string[] {
    return cardOrder(schedule).slice(28);
  }

  function hasCheckbox(schedule: Scope, id: string): boolean {
    return (
      within(schedule.getByTestId(`schedule-card-${id}`)).queryByTestId(
        "complete-checkbox"
      ) !== null
    );
  }

  it("AC-19.5 [unit] 완료 기록이 없으면 지난 카드 13개는 모두 체크박스가 없고 배지가 '지남'이며, '지남' 필터에서도 체크박스는 0개다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    const past = pastCards(schedule);

    expect(past).toHaveLength(13);
    expect(past[0]).toBe("bcg-1");
    expect(past.filter((id) => hasCheckbox(schedule, id))).toEqual([]);
    for (const id of past) {
      expect(inCard(schedule, id, "status-badge")).toHaveTextContent("지남");
    }
    expect(countBadges(schedule, "완료")).toBe(0);

    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));

    expect(cardOrder(schedule)).toHaveLength(13);
    expect(schedule.queryAllByRole("checkbox")).toHaveLength(0);
  });

  it("AC-19.5 [unit] 저장된 완료 기록이 [bcg-1]이면 bcg-1은 지난 구역 첫 카드 자리에서 체크박스 없이 배지 '완료'이고, 나머지 지난 카드 12개는 '지남', '완료한 일정' 구역 제목은 0개다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
      [STORAGE_KEYS.completed]: "2026-04-30|bcg-1",
    });
    const past = pastCards(schedule);

    expect(past[0]).toBe("bcg-1");
    expect(hasCheckbox(schedule, "bcg-1")).toBe(false);
    expect(inCard(schedule, "bcg-1", "status-badge")).toHaveTextContent("완료");
    for (const id of past.slice(1)) {
      expect(inCard(schedule, id, "status-badge")).toHaveTextContent("지남");
    }
    expect(schedule.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0
    );
    expect(schedule.getAllByRole("checkbox")).toHaveLength(28);
    expect(countByTestId("schedule-completed-section")).toBe(0);
    expect(await storedCompleted()).toEqual([["bcg-1"]]);
  });
});

describe("AC-19.6 [unit] 다른 생년월일의 예전 완료 기록", () => {
  it("AC-19.6 [unit] 예전 저장값 완료 '2024-01-31|hepb-3'·생년월일 2026-04-30이면 아이 1명으로 옮길 때 그 기록을 버려 체크된 카드가 0개이고, 예전 완료 키는 지워진다(v1.7 AC-21.7)", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
      [STORAGE_KEYS.completed]: "2024-01-31|hepb-3",
    });

    expect(schedule.queryAllByRole("checkbox", { checked: true })).toHaveLength(
      0
    );
    expect(countByTestId("schedule-completed-section")).toBe(0);
    expect(await storedCompleted()).toEqual([[]]);
    expect(await AsyncStorage.getItem(STORAGE_KEYS.completed)).toBeNull();
  });
});

// U-22: 체크로 카드가 구역을 옮기면(새로 마운트) 토글 전 목록의 바로 다음 카드 체크박스로 포커스를 옮긴다.
// 다음 카드는 다시 마운트되지 않으므로 커밋 직후(effect)에 옮긴다. 웹은 DOM focus(), 네이티브는 화면 낭독기 포커스 이벤트다.
// Platform.OS는 화면을 열기 전에 바꾼다: 하단 탭 레이아웃이 곧 항목 수(useSoonCounts, FR-20)를 읽어서 완료 체크 때마다 탭 내비게이터가
// 다시 렌더되는데, react-native-screens의 화면 컨테이너는 렌더할 때 Platform.OS로 호스트 종류를 고른다(iOS RNSScreenNavigationContainer,
// 그 밖 RNSScreenContainer). 화면을 연 뒤에 OS를 바꾸면 체크 순간 컨테이너 종류가 달라져 탭 화면 전체가 다시 마운트되고 포커스 요청이
// 사라진다(실측). 실제 기기에서는 OS가 바뀌지 않으므로 테스트도 처음부터 그 OS로 렌더한다.
describe("AC-19.9 [unit] 체크 뒤 포커스", () => {
  it.each(["ios", "android"] as const)(
    "AC-19.9 [unit] %s에서 hepb-3을 체크하면 화면 낭독기 포커스가 다음 카드 dtap-3의 체크박스로 1번 옮겨 간다",
    async (os) => {
      const replaced = jest.replaceProperty(Platform, "OS", os);
      const schedule = await openSchedule({
        [STORAGE_KEYS.birthdate]: "2026-04-30",
      });
      const sendEvent = clearedSendEvent();

      await fireEvent.press(checkboxOf(schedule, "hepb-3"));

      expect(focusEvents(sendEvent)).toEqual([
        [`complete-checkbox(${DTAP3_CHECKBOX_KO})`, "focus"],
      ]);
      replaced.restore();
    }
  );

  it("AC-19.9 [unit] 접종할 구역 마지막 카드 hpv-2를 체크하면 화면 낭독기 포커스가 뒤따르는 지난 카드(체크박스 없음, U-34)가 아니라 바로 앞 카드 hpv-1의 체크박스로 간다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    const sendEvent = clearedSendEvent();

    await fireEvent.press(checkboxOf(schedule, "hpv-2"));

    expect(focusEvents(sendEvent)).toEqual([
      ["complete-checkbox(HPV(사람유두종바이러스) 1차: 접종 완료)", "focus"],
    ]);
  });

  it("AC-19.9 [unit] 웹에서 hepb-3을 체크하면 다음 카드 dtap-3의 체크박스에 focus()를 1번 준다", async () => {
    const focus = await sharedHostFocus();
    const replaced = jest.replaceProperty(Platform, "OS", "web");
    const schedule = await openSchedule({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    focus.mockClear();

    await fireEvent.press(checkboxOf(schedule, "hepb-3"));

    expect(focus.mock.contexts.map(describeHost)).toEqual([
      `complete-checkbox(${DTAP3_CHECKBOX_KO})`,
    ]);
    replaced.restore();
  });
});

// ---------------------------------------------------------------------------
// 검진 탭(/checkups, FR-18 US-23, U-41·U-46). 공식 판정은 e2e/schedule.spec.ts(AC-23.1·23.2·23.4·23.6), 여기는 거울([unit])이다.
// 2026-04-30 출생·기준일 2026-10-18의 검진 20회차(영유아 건강검진 8·영유아 구강검진 4·학생 건강검진 4·초등학생 구강검진 4):
// infant-checkup-1(생후 14~35일 = 2026-05-14 ~ 06-04)만 지남, infant-checkup-2(생후 4~6개월 = 2026-08-30 ~ 11-29, 기간 중)가 곧 검진,
// 나머지 18장은 예정이다. 체크박스는 곧 검진·예정 카드 19장에만 있다(U-34).
// 학생 건강검진·초등학생 구강검진은 2033년 3월 입학을 가정한 학년도라 월령 그룹이 실제 시작일 기준이다
// (초1 = 2033-03-01, 만 6세 10개월. 구강검진 초2·3·5·6 = 만 7·8·10·11세 10개월).
// ---------------------------------------------------------------------------

/** 검진 탭에서 2026-04-30 출생·필터 "전체"의 화면 순서: 검진할 구역(생후 4개월 ~ 만 15세 10개월) 다음 지난 구역(출생 시) */
const CHECKUP_GROUP_MONTHS = [
  4, 9, 18, 30, 42, 54, 66, 82, 94, 106, 118, 130, 142, 154, 190, 0,
] as const;
const CHECKUP_GROUP_LABELS_KO = [
  "생후 4개월",
  "생후 9개월",
  "생후 18개월",
  "만 2세 6개월",
  "만 3세 6개월",
  "만 4세 6개월",
  "만 5세 6개월",
  "만 6세 10개월",
  "만 7세 10개월",
  "만 8세 10개월",
  "만 9세 10개월",
  "만 10세 10개월",
  "만 11세 10개월",
  "만 12세 10개월",
  "만 15세 10개월",
  "출생 시",
] as const;
/** infant-checkup-2 다음 카드 infant-checkup-3의 체크박스 접근 이름(포커스 이동 대상, U-22) */
const CHECKUP3_CHECKBOX_KO = "영유아 건강검진 3차: 검진 완료";

/** 카드 내 종류 배지(kind-badge) 중 텍스트가 정확히 label인 개수 */
function countKindBadges(scope: Scope, label: string): number {
  return scope
    .queryAllByTestId("kind-badge")
    .filter((badge) => within(badge).queryByText(label) !== null).length;
}

/**
 * 화면에 상태 필터(전체·예정·지남, "전체" 선택) tablist 하나만 있고 v1.9의 종류 필터(schedule-kind-filter radiogroup의
 * kind-all·kind-vaccination·kind-checkup)는 없다. radiogroup은 아이 선택 하나뿐이다
 */
async function expectStatusFilterOnly(
  scope: Scope,
  screenTestID: "screen-schedule" | "screen-checkups"
): Promise<void> {
  const tabs = scope.getAllByRole("tab");
  expect(tabs).toHaveLength(3);
  ["전체", "예정", "지남"].forEach((name, index) => {
    expect(tabs[index]).toHaveAccessibleName(name);
  });
  expectSelectedFilter(scope, "all");
  expect(
    await findScheduleContainerRoles("tablist", screenTestID)
  ).toHaveLength(1);
  const radiogroups = await findScheduleContainerRoles(
    "radiogroup",
    screenTestID
  );
  expect(radiogroups.map((node) => propsOf(node).testID)).toEqual([
    "schedule-child-selector",
  ]);
  expect(
    scope.queryAllByTestId(
      /^(schedule-kind-filter|kind-(all|vaccination|checkup))$/,
      { includeHiddenElements: true }
    )
  ).toHaveLength(0);
}

/** 안내 줄(disclaimer-sources)의 출처 링크(role link) 호스트. 트리 순서 */
function sourceLinks(scope: Scope) {
  return within(scope.getByTestId("disclaimer-sources")).getAllByRole("link");
}

describe("AC-23.1 [unit] 접종 탭과 검진 탭의 카드", () => {
  it("AC-23.1 [unit] 생년월일 2026-04-30으로 /checkups에 진입하면 하단 탭이 홈·접종·검진·설정 4개이고 제목 '검진 일정'·카드 20장(모두 kind-badge: 건강검진 12·구강검진 8, category-badge 0)이며, 접종 탭을 누르면 /schedule의 제목 '접종 일정'·카드 41장(모두 category-badge, kind-badge 0)이다. 두 화면 모두 종류 필터가 없고 상태 필터 전체·예정·지남만 있다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    // 탭 이름 뒤의 건수는 곧 접종 8건·곧 검진 1건(FR-20)
    const tabs = getTabButtons(TAB_NAMES_KO);
    expect(tabs).toHaveLength(4);
    ["홈", "접종, 곧 8건", "검진, 곧 1건", "설정"].forEach((name, index) => {
      expect(tabs[index]).toHaveAccessibleName(name);
    });
    expect(checkups.getByRole("heading", { name: "검진 일정" })).not.toHaveProp(
      "aria-level"
    );
    const checkupIds = cardOrder(checkups);
    expect(checkupIds).toHaveLength(CHECKUP_CARDS);
    expect(checkupIds.filter((id) => !CHECKUP_ID.test(id))).toEqual([]);
    expect(checkups.getAllByTestId("kind-badge")).toHaveLength(CHECKUP_CARDS);
    expect(countKindBadges(checkups, "건강검진")).toBe(12);
    expect(countKindBadges(checkups, "구강검진")).toBe(8);
    for (const id of checkupIds) {
      expect(
        within(checkups.getByTestId(`schedule-card-${id}`)).getAllByTestId(
          "kind-badge"
        )
      ).toHaveLength(1);
    }
    expect(checkups.queryAllByTestId("category-badge")).toHaveLength(0);
    await expectStatusFilterOnly(checkups, "screen-checkups");

    await fireEvent.press(getTabButton("접종"));

    expect(screen).toHavePathname("/schedule");
    const schedule = within(await screen.findByTestId("screen-schedule"));
    expect(schedule.getByRole("heading", { name: "접종 일정" })).not.toHaveProp(
      "aria-level"
    );
    const vaccinationIds = cardOrder(schedule);
    expect(vaccinationIds).toHaveLength(VACCINATION_CARDS);
    expect(vaccinationIds.filter((id) => CHECKUP_ID.test(id))).toEqual([]);
    expect(schedule.getAllByTestId("category-badge")).toHaveLength(
      VACCINATION_CARDS
    );
    expect(schedule.queryAllByTestId("kind-badge")).toHaveLength(0);
    await expectStatusFilterOnly(schedule, "screen-schedule");
  });

  it("AC-23.1 [unit] 생년월일 2026-04-30이면 검진 탭 배지가 지남 1(infant-checkup-1)·곧 검진 1(infant-checkup-2)·예정 18이고, 그룹 헤더가 검진할 생후 4개월 ~ 만 15세 10개월, 구역 제목 '지난 일정', 지난 출생 시 순서로 16개, 그룹별 카드 수가 1·1·2·2·2·2·1·1·1·1·1·1·1·1·1·1이다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    expect(checkups.getAllByTestId("status-badge")).toHaveLength(CHECKUP_CARDS);
    expect(countBadges(checkups, "지남")).toBe(1);
    expect(countBadges(checkups, "곧 검진")).toBe(1);
    expect(countBadges(checkups, "예정")).toBe(18);
    expect(countBadges(checkups, "곧 접종")).toBe(0);
    expect(
      inCard(checkups, "infant-checkup-1", "status-badge")
    ).toHaveTextContent("지남");
    expect(
      inCard(checkups, "infant-checkup-2", "status-badge")
    ).toHaveTextContent("곧 검진");

    const headers = checkups.getAllByTestId(/^group-header-/);
    expect(headers).toHaveLength(16);
    CHECKUP_GROUP_LABELS_KO.forEach((label, index) => {
      expect(headers[index]).toHaveTextContent(label);
    });
    const layout = groupLayout(checkups);
    expect(layout.map((group) => group.header)).toEqual(
      CHECKUP_GROUP_MONTHS.map((months) => `group-header-${months}`)
    );
    expect(layout.map((group) => group.cards.length)).toEqual([
      1, 1, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    ]);
    expect(layout[0]?.cards).toEqual(["infant-checkup-2"]);
    expect(layout[2]?.cards).toEqual(["infant-checkup-4", "infant-dental-1"]);
    expect(layout[8]?.cards).toEqual(["elementary-dental-1"]);
    expect(layout[15]?.cards).toEqual(["infant-checkup-1"]);
    // 구역 제목은 1개이고 마지막 검진할 그룹(만 15세 10개월) 다음, 지난 출생 시 그룹 앞이다
    expect(outlineOf(checkups).slice(-3)).toEqual([
      190,
      "schedule-past-section",
      0,
    ]);
    expect(checkups.getByRole("heading", { name: PAST_SECTION_KO })).toBe(
      checkups.getByTestId("schedule-past-section")
    );
  });

  // 학년 기준 검진은 아이마다 시작 나이가 달라 월령 그룹을 실제 시작일까지 꽉 찬 개월 수로 정한다(ScheduleItem.ageMonths)
  it("AC-23.1 [unit] 생년월일 2026-04-30이면 school-checkup-1은 '학생 건강검진 (초등학교 1학년)'·예정·건강검진·'2033년 3월 1일 ~ 2034년 2월 28일'이고 만 6세 10개월 그룹에 혼자 있으며, infant-dental-1은 '영유아 구강검진 1차'·구강검진이다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });

    const school = within(
      checkups.getByTestId("schedule-card-school-checkup-1")
    );
    expect(
      school.getByRole("button", {
        name: "학생 건강검진 (초등학교 1학년) 예정 건강검진 2033년 3월 1일 ~ 2034년 2월 28일",
        expanded: false,
      })
    ).toBe(school.getByTestId("card-toggle"));
    expect(school.getByTestId("schedule-date")).toHaveTextContent(
      "2033년 3월 1일 ~ 2034년 2월 28일"
    );
    expect(school.getByTestId("kind-badge")).toHaveTextContent("건강검진");
    expect(
      school.getByRole("checkbox", {
        name: "학생 건강검진 (초등학교 1학년): 검진 완료",
      })
    ).not.toBeChecked();
    const layout = groupLayout(checkups);
    expect(layout[7]).toEqual({
      header: "group-header-82",
      cards: ["school-checkup-1"],
    });
    expect(checkups.getByTestId("group-header-82")).toHaveTextContent(
      "만 6세 10개월"
    );

    const dental = within(
      checkups.getByTestId("schedule-card-infant-dental-1")
    );
    expect(
      dental.getByRole("button", {
        name: "영유아 구강검진 1차 예정 구강검진 2027년 10월 30일 ~ 2028년 10월 29일",
        expanded: false,
      })
    ).toBe(dental.getByTestId("card-toggle"));
    expect(dental.getByTestId("kind-badge")).toHaveTextContent("구강검진");
  });
});

// 제목·필터·배지가 저장 로케일(ja)을 따른다. 접종 탭의 같은 거울은 위 AC-12.2다.
describe("AC-12.2 [unit] 일본어 검진 화면", () => {
  it("AC-12.2 [unit] 저장값 locale 'ja'·생년월일 2026-04-30이면 검진 탭 제목 健診日程, 필터 全て·予定·過去, infant-checkup-2 배지 もうすぐ·종류 배지 健診, infant-dental-1 종류 배지 歯科健診, 구역 제목 過去の日程다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
      [STORAGE_KEYS.locale]: "ja",
    });

    expect(
      checkups.getByRole("heading", { name: "健診日程" })
    ).toBeOnTheScreen();
    const tabs = checkups.getAllByRole("tab");
    expect(tabs).toHaveLength(3);
    ["全て", "予定", "過去"].forEach((name, index) => {
      expect(tabs[index]).toHaveAccessibleName(name);
    });
    expect(
      inCard(checkups, "infant-checkup-2", "status-badge")
    ).toHaveTextContent("もうすぐ");
    expect(
      inCard(checkups, "infant-checkup-2", "kind-badge")
    ).toHaveTextContent("健診");
    expect(inCard(checkups, "infant-dental-1", "kind-badge")).toHaveTextContent(
      "歯科健診"
    );
    expect(checkups.getByTestId("schedule-past-section")).toHaveTextContent(
      "過去の日程"
    );
  });
});

describe("AC-23.2 [unit] 검진 탭 상태 필터", () => {
  it("AC-23.2 [unit] 생년월일 2026-04-30·검진 탭에서 '예정'을 누르면 카드 19장(곧 검진 1 + 예정 18, infant-checkup-1 없음)·그룹 헤더 15개·구역 제목 0개이고, '지남'을 누르면 체크박스 없는 infant-checkup-1 1장(출생 시 그룹)이며, '전체'를 누르면 20장으로 돌아온다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    expect(cardOrder(checkups)).toHaveLength(CHECKUP_CARDS);

    await fireEvent.press(checkups.getByRole("tab", { name: "예정" }));

    expectSelectedFilter(checkups, "upcoming");
    const upcoming = cardOrder(checkups);
    expect(upcoming).toHaveLength(CHECKUP_CARDS - 1);
    expect(upcoming).not.toContain("infant-checkup-1");
    expect(upcoming[0]).toBe("infant-checkup-2");
    expect(countBadges(checkups, "곧 검진")).toBe(1);
    expect(countBadges(checkups, "예정")).toBe(18);
    expect(countBadges(checkups, "지남")).toBe(0);
    expect(outlineOf(checkups)).toEqual(CHECKUP_GROUP_MONTHS.slice(0, 15));

    await fireEvent.press(checkups.getByRole("tab", { name: "지남" }));

    expectSelectedFilter(checkups, "past");
    expect(groupLayout(checkups)).toEqual([
      { header: "group-header-0", cards: ["infant-checkup-1"] },
    ]);
    expect(
      inCard(checkups, "infant-checkup-1", "status-badge")
    ).toHaveTextContent("지남");
    expect(checkups.queryAllByRole("checkbox")).toHaveLength(0);
    expect(outlineOf(checkups)).toEqual([0]);

    await fireEvent.press(checkups.getByRole("tab", { name: "전체" }));

    expectSelectedFilter(checkups, "all");
    expect(cardOrder(checkups)).toHaveLength(CHECKUP_CARDS);
  });

  // 두 탭은 서로 다른 화면 인스턴스라 필터 state도 따로다(탭 화면은 언마운트되지 않아 떠났다 와도 남는다)
  it("AC-23.2 [unit] 접종 탭의 필터를 '지남'(13장)으로 바꿔도 검진 탭의 필터는 '전체'(20장) 그대로이고, 검진 탭을 '예정'(19장)으로 바꿔도 접종 탭은 '지남' 그대로다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    expectSelectedFilter(checkups, "all");

    await fireEvent.press(getTabButton("접종"));
    const schedule = within(await screen.findByTestId("screen-schedule"));
    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));
    expectSelectedFilter(schedule, "past");
    expect(cardOrder(schedule)).toHaveLength(13);

    await fireEvent.press(getTabButton("검진"));
    expect(screen).toHavePathname("/checkups");
    const back = within(await screen.findByTestId("screen-checkups"));
    expectSelectedFilter(back, "all");
    expect(cardOrder(back)).toHaveLength(CHECKUP_CARDS);
    await fireEvent.press(back.getByRole("tab", { name: "예정" }));
    expectSelectedFilter(back, "upcoming");
    expect(cardOrder(back)).toHaveLength(CHECKUP_CARDS - 1);

    await fireEvent.press(getTabButton("접종"));
    expect(screen).toHavePathname("/schedule");
    const again = within(await screen.findByTestId("screen-schedule"));
    expectSelectedFilter(again, "past");
    expect(cardOrder(again)).toHaveLength(13);
  });
});

// 완료 체크·구역·포커스 규칙은 접종과 같고 글자만 "곧 검진"·"검진 완료"다(FR-18). 목록·포커스 대상은 그 탭의 항목만 본다:
// 접종까지 섞인 목록이라면 생후 4개월 그룹 다음 카드는 생후 6개월의 hepb-3이지만, 검진 탭에서는 생후 9개월의 infant-checkup-3이다.
describe("AC-23.4 [unit] 검진 완료 체크", () => {
  it("AC-23.4 [unit] 검진 탭의 infant-checkup-2는 배지 '곧 검진'·kind-badge '건강검진'이고 체크박스는 곧 검진·예정 카드 19개에만 있으며, '영유아 건강검진 2차: 검진 완료'를 누르면 체크되고 배지 '완료'·라이브 영역 '영유아 건강검진 2차: 완료로 표시했어요'·저장된 완료 기록 [infant-checkup-2]이다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    const card = within(checkups.getByTestId("schedule-card-infant-checkup-2"));
    expect(card.getByTestId("status-badge")).toHaveTextContent("곧 검진");
    expect(card.getByTestId("kind-badge")).toHaveTextContent("건강검진");
    expect(card.queryByTestId("category-badge")).toBeNull();
    expect(card.getByText("영유아 건강검진 2차")).toBeOnTheScreen();
    const checkboxes = checkups.getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(CHECKUP_CARDS - 1);
    for (const checkbox of checkboxes) expect(checkbox).not.toBeChecked();
    expect(
      within(
        checkups.getByTestId("schedule-card-infant-checkup-1")
      ).queryByTestId("complete-checkbox")
    ).toBeNull();
    const checkbox = checkups.getByRole("checkbox", {
      name: "영유아 건강검진 2차: 검진 완료",
    });
    expect(checkbox).toBe(checkboxOf(checkups, "infant-checkup-2"));

    await fireEvent.press(checkbox);
    await flushRouterMacrotask();

    expect(
      checkups.getByRole("checkbox", { name: "영유아 건강검진 2차: 검진 완료" })
    ).toBeChecked();
    expect(checkups.getAllByRole("checkbox", { checked: true })).toHaveLength(
      1
    );
    expect(
      inCard(checkups, "infant-checkup-2", "status-badge")
    ).toHaveTextContent("완료");
    expect(checkups.getByTestId("schedule-announcement")).toHaveTextContent(
      "영유아 건강검진 2차: 완료로 표시했어요"
    );
    expect(await storedCompleted()).toEqual([["infant-checkup-2"]]);
  });

  it("AC-23.4 [unit] '전체'에서 infant-checkup-2를 체크하면 '지난 일정' 위 '완료한 일정' 구역(생후 4개월 그룹)으로 가고 카드는 20장 그대로이며, 화면 낭독기 포커스는 검진 탭의 다음 카드 infant-checkup-3의 체크박스로 1번 간다. 다시 누르면 첫 그룹으로 돌아오고 완료 기록이 빈다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    const sendEvent = clearedSendEvent();

    await fireEvent.press(checkboxOf(checkups, "infant-checkup-2"));

    expect(focusEvents(sendEvent)).toEqual([
      [`complete-checkbox(${CHECKUP3_CHECKBOX_KO})`, "focus"],
    ]);
    expect(outlineOf(checkups)).toEqual([
      ...CHECKUP_GROUP_MONTHS.slice(1, 15),
      "schedule-completed-section",
      4,
      "schedule-past-section",
      0,
    ]);
    expect(checkups.getByRole("heading", { name: COMPLETED_SECTION_KO })).toBe(
      checkups.getByTestId("schedule-completed-section")
    );
    const layout = groupLayout(checkups);
    expect(layout[0]?.cards).toEqual(["infant-checkup-3"]);
    expect(layout[14]).toEqual({
      header: "group-header-4",
      cards: ["infant-checkup-2"],
    });
    expect(cardOrder(checkups)).toHaveLength(CHECKUP_CARDS);

    await fireEvent.press(checkboxOf(checkups, "infant-checkup-2"));
    await flushRouterMacrotask();

    expect(groupLayout(checkups)[0]).toEqual({
      header: "group-header-4",
      cards: ["infant-checkup-2"],
    });
    expect(countByTestId("schedule-completed-section")).toBe(0);
    expect(
      inCard(checkups, "infant-checkup-2", "status-badge")
    ).toHaveTextContent("곧 검진");
    expect(checkups.getByTestId("schedule-announcement")).toHaveTextContent(
      "영유아 건강검진 2차: 완료 표시를 해제했어요"
    );
    expect(await storedCompleted()).toEqual([[]]);
  });
});

// U-38·U-43·U-46: 안내 줄의 출처 링크는 그 탭 일정의 근거만 둔다(설정 화면 하단은 4개 모두, settings.test.tsx).
// 네이티브 링크는 Linking.openURL로 기기 브라우저를 연다(웹 <a target="_blank">는 E2E가 본다).
describe("AC-23.6 [unit] 탭별 안내 줄 출처 링크", () => {
  it("AC-23.6 [unit] 생년월일 2026-04-30이면 검진 탭 안내 줄 disclaimer-sources에 '출처:'와 링크 2개(보건복지부·학교보건법)만, 접종 탭에는 링크 2개(질병관리청·대한소아청소년과학회)만 있고, 안내 줄은 트리 순서상 면책 문구 다음·아이 선택 앞이며 링크를 누르면 그 기관 주소를 기기 브라우저로 연다", async () => {
    // RN jest 프리셋의 Linking.openURL은 이미 jest.fn이라 restoreAllMocks가 기록을 지우지 않는다. 직접 비운다
    const openURL = jest.mocked(Linking.openURL);
    openURL.mockReset();
    openURL.mockResolvedValue(undefined);
    const checkups = await openCheckups({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
    });
    const order = (scope: Scope) =>
      scope
        .getAllByTestId(
          /^(disclaimer|disclaimer-sources|schedule-child-selector|filter-all)$/
        )
        .map((node) => String(node.props.testID));

    const checkupLinks = sourceLinks(checkups);
    expect(checkupLinks.map((link) => propsOf(link).testID)).toEqual([
      "disclaimer-source-link-mohw",
      "disclaimer-source-link-schoolLaw",
    ]);
    ["보건복지부", "학교보건법"].forEach((name, index) => {
      expect(checkupLinks[index]).toHaveAccessibleName(name);
    });
    expect(
      within(checkups.getByTestId("disclaimer-sources")).getByText("출처:")
    ).toBeOnTheScreen();
    expect(checkups.queryByTestId("disclaimer-source")).toBeNull();
    expect(order(checkups)).toEqual([
      "disclaimer",
      "disclaimer-sources",
      "schedule-child-selector",
      "filter-all",
    ]);
    for (const link of checkupLinks) await fireEvent.press(link);
    expect(openURL.mock.calls).toEqual([
      ["https://www.mohw.go.kr"],
      [encodeURI("https://www.law.go.kr/법령/학교보건법")],
    ]);

    openURL.mockClear();
    await fireEvent.press(getTabButton("접종"));
    const schedule = within(await screen.findByTestId("screen-schedule"));

    const vaccinationLinks = sourceLinks(schedule);
    expect(vaccinationLinks.map((link) => propsOf(link).testID)).toEqual([
      "disclaimer-source-link-kdca",
      "disclaimer-source-link-kps",
    ]);
    ["질병관리청", "대한소아청소년과학회"].forEach((name, index) => {
      expect(vaccinationLinks[index]).toHaveAccessibleName(name);
    });
    expect(
      within(schedule.getByTestId("disclaimer-sources")).getByText("출처:")
    ).toBeOnTheScreen();
    expect(order(schedule)).toEqual([
      "disclaimer",
      "disclaimer-sources",
      "schedule-child-selector",
      "filter-all",
    ]);
    for (const link of vaccinationLinks) await fireEvent.press(link);
    expect(openURL.mock.calls).toEqual([
      ["https://nip.kdca.go.kr"],
      ["https://www.pediatrics.or.kr"],
    ]);
  });
});

// R1-06의 검진 탭 판: 필터 state는 아이마다 새로 시작한다(ScheduleBody의 key). 칩 이름의 건수는 그 아이의 곧 검진 수다
// (2026-04-30생 1건 infant-checkup-2, 2024-01-31생 '첫째' 2건 infant-checkup-5·infant-dental-2).
describe("R1-06 검진 탭에서도 아이가 바뀌면 필터 초기화", () => {
  it("R1-06 검진 탭에서 2026-04-30 아이의 필터를 '지남'(1장)으로 두고 아이 선택 칩 '첫째'(2024-01-31, 저장된 완료 기록 [infant-checkup-5])를 고르면 필터가 '전체'로 돌아오고 첫째의 검진 20장(지남 5·곧 검진 1·완료 1·예정 13)이 보이며 선택된 아이가 저장된다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.children]: JSON.stringify({
        v: 1,
        activeId: "c2",
        children: [
          {
            id: "c1",
            name: "첫째",
            birthdate: "2024-01-31",
            completed: ["infant-checkup-5"],
          },
          { id: "c2", birthdate: "2026-04-30", completed: [] },
        ],
      }),
    });
    expect(
      checkups.getByRole("radio", { name: "2026-04-30, 곧 1건", checked: true })
    ).toBeOnTheScreen();
    await fireEvent.press(checkups.getByRole("tab", { name: "지남" }));
    expectSelectedFilter(checkups, "past");
    expect(cardOrder(checkups)).toEqual(["infant-checkup-1"]);

    // 첫째의 곧 검진 2건 중 infant-checkup-5는 완료 체크돼 있어 칩에는 1건만 남는다
    await fireEvent.press(
      checkups.getByRole("radio", { name: "첫째, 곧 1건" })
    );

    expect(
      checkups.getByRole("radio", { name: "첫째, 곧 1건", checked: true })
    ).toBeOnTheScreen();
    expect(checkups.getByTestId("schedule-birthdate")).toHaveTextContent(
      "생년월일: 2024-01-31"
    );
    expectSelectedFilter(checkups, "all");
    expect(cardOrder(checkups)).toHaveLength(CHECKUP_CARDS);
    expect(countBadges(checkups, "지남")).toBe(5);
    expect(countBadges(checkups, "곧 검진")).toBe(1);
    expect(countBadges(checkups, "완료")).toBe(1);
    expect(countBadges(checkups, "예정")).toBe(13);
    expect(
      checkups
        .getAllByRole("checkbox", { checked: true })
        .map((node) => String(node.props.accessibilityLabel))
    ).toEqual(["영유아 건강검진 5차: 검진 완료"]);
    expect(await storedActiveId()).toBe("c1");
  });
});

// ---------------------------------------------------------------------------
// FR-20 곧 할 일 숫자 배지(US-27, U-46) 중 아이 칩. 공식 판정은 e2e/soon-badge.spec.ts(AC-27.2~27.4), 여기는 거울([unit])이다.
// 하단 탭 배지의 거울(AC-27.1 [unit])은 tabs.test.tsx, 세는 규칙(AC-27.5)은 src/lib/__test__/checkups.test.ts에 있다.
// 칩(child-option, role radio)에는 그 아이의 그 탭 "곧" 항목(시작일이 30일 안이거나 기간 중, 완료 체크 안 함) 수 배지 child-soon-badge가 있고
// 접근 이름이 "{이름표}, 곧 n건"이다. 숫자 배지는 접근성 트리에서 숨긴다. 0건이면 배지도 접근 이름 덧붙임도 없다.
// 기준일 2026-10-18의 실제 데이터로 센 수:
//   철수(2021-01-07) 접종 3(dtap-5·ipv-4·mmr-2)·검진 1(infant-checkup-8), 하늘(2025-12-01) 접종 1(ipv-3)·검진 1(infant-checkup-3),
//   바다(2025-06-01) 접종 5(ipv-3·hepa-1·ijev-1·ijev-2·dtap-4)·검진 0, 단비(2026-04-30) 접종 8·검진 1(infant-checkup-2)
// ---------------------------------------------------------------------------

type SeedChild = {
  readonly id: string;
  readonly name: string;
  readonly birthdate: string;
  readonly completed?: readonly string[];
};

/** 아이 목록 저장값(vaccination-app-children). 첫 아이가 선택된 아이다 */
function childrenValue(children: readonly SeedChild[]): string {
  return JSON.stringify({
    v: 1,
    activeId: children[0]?.id ?? null,
    children: children.map((child) => ({ completed: [], ...child })),
  });
}

const CHEOLSU = { id: "c1", name: "철수", birthdate: "2021-01-07" } as const;
const HANEUL = { id: "c2", name: "하늘", birthdate: "2025-12-01" } as const;
const BADA = { id: "c2", name: "바다", birthdate: "2025-06-01" } as const;
const DANBI = { id: "c1", name: "단비", birthdate: "2026-04-30" } as const;

/** 칩 안의 숫자 배지. 접근성 트리에서 숨겨져 있어 숨김 요소까지 찾는다. 없으면 null */
function soonBadgeOf(chip: HostElement): HostElement | null {
  return within(chip).queryByTestId("child-soon-badge", {
    includeHiddenElements: true,
  });
}

/** 하단 탭 아이콘의 숫자 배지(탭 바가 활성·비활성 아이콘을 겹쳐 그려 탭마다 2벌이다, tabs.test.tsx AC-27.1) */
function tabBadges(tab: "schedule" | "checkups"): HostElement[] {
  return screen.queryAllByTestId(`tab-soon-badge-${tab}`, {
    includeHiddenElements: true,
  });
}

/** 그 탭의 숫자 배지가 있고 모두 count다 */
function expectTabBadges(tab: "schedule" | "checkups", count: number): void {
  const badges = tabBadges(tab);
  expect(badges).not.toHaveLength(0);
  for (const badge of badges) expect(badge).toHaveTextContent(String(count));
}

/**
 * 화면의 칩이 expected 순서대로 "{이름}, 곧 n건"·배지 n이고(배지는 접근성 트리에서 숨김), 그 칩을 고르면 그 아이의 카드 중
 * 상태 배지가 soonLabel인 것이 n장이다(배지 숫자와 카드가 어긋나지 않는다)
 */
async function expectChipSoonCounts(
  scope: Scope,
  soonLabel: "곧 접종" | "곧 검진",
  expected: readonly (readonly [name: string, count: number])[]
): Promise<void> {
  const chips = scope.getAllByTestId("child-option");
  expect(chips).toHaveLength(expected.length);
  for (const [index, [name, count]] of expected.entries()) {
    const chip = chips[index];
    if (chip === undefined) throw new Error(`칩이 없다: ${name}`);
    expect(chip).toHaveAccessibleName(`${name}, 곧 ${count}건`);
    expect(scope.getByRole("radio", { name: `${name}, 곧 ${count}건` })).toBe(
      chip
    );
    expect(within(chip).getByText(name)).toBeOnTheScreen();
    const badge = soonBadgeOf(chip);
    expect(badge).toHaveTextContent(String(count));
    // 숫자는 보조 표시라 숨긴다: 웹 aria-hidden, iOS accessibilityElementsHidden, Android no-hide-descendants
    expect(badge).toHaveProp("aria-hidden", true);
    expect(badge).toHaveProp("accessibilityElementsHidden", true);
    expect(badge).toHaveProp(
      "importantForAccessibility",
      "no-hide-descendants"
    );
    // 그래서 기본 질의(접근성 트리)에서는 배지가 보이지 않는다
    expect(within(chip).queryByTestId("child-soon-badge")).toBeNull();

    await fireEvent.press(chip);

    expect(chip).toBeChecked();
    expect(countBadges(scope, soonLabel)).toBe(count);
  }
}

/** 칩에 배지가 없고 접근 이름이 이름표 그대로다(aria-label을 달지 않는다) */
function expectChipWithoutBadge(scope: Scope, name: string): void {
  const chip = scope.getByRole("radio", { name });
  expect(chip).toHaveAccessibleName(name);
  expect(propsOf(chip).accessibilityLabel).toBeUndefined();
  expect(soonBadgeOf(chip)).toBeNull();
}

describe("AC-27.2 [unit] 아이 칩의 곧 항목 숫자 배지", () => {
  it("AC-27.2 [unit] 아이 철수(2021-01-07)·하늘(2025-12-01)이 저장돼 있으면 접종 탭의 칩이 '철수, 곧 3건'·배지 3, '하늘, 곧 1건'·배지 1이고 검진 탭의 칩은 '철수, 곧 1건'·'하늘, 곧 1건'·배지 1·1이다. 배지는 접근성 트리에서 숨겨지고 각 수는 그 아이 카드의 '곧 접종'·'곧 검진' 배지 수와 같다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.children]: childrenValue([CHEOLSU, HANEUL]),
    });

    await expectChipSoonCounts(schedule, "곧 접종", [
      ["철수", 3],
      ["하늘", 1],
    ]);

    await fireEvent.press(getTabButton("검진"));
    const checkups = within(await screen.findByTestId("screen-checkups"));

    await expectChipSoonCounts(checkups, "곧 검진", [
      ["철수", 1],
      ["하늘", 1],
    ]);
  });

  // 색은 CONTRAST_PAIRS 등록 쌍이다: 선택된 칩(primary 배경) 위에서는 soft, 그 밖의 칩(chipBackground) 위에서는 strong
  it("AC-27.2 [unit] 선택된 칩의 배지는 soft(onPrimarySoft on primarySoft), 선택되지 않은 칩의 배지는 strong(onPrimary on primary)이고, 다른 칩을 고르면 서로 바뀐다(라이트 테마)", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.children]: childrenValue([CHEOLSU, HANEUL]),
    });
    const cheolsu = schedule.getByRole("radio", { name: "철수, 곧 3건" });
    const haneul = schedule.getByRole("radio", { name: "하늘, 곧 1건" });
    const expectVariant = (chip: HostElement, variant: "soft" | "strong") => {
      const badge = soonBadgeOf(chip);
      if (badge === null) throw new Error("칩에 배지가 없다");
      const soft = variant === "soft";
      expect(badge).toHaveStyle({
        backgroundColor: soft ? lightTokens.primarySoft : lightTokens.primary,
      });
      expect(
        within(badge).getByText(/^\d+$/, { includeHiddenElements: true })
      ).toHaveStyle({
        color: soft ? lightTokens.onPrimarySoft : lightTokens.onPrimary,
      });
    };

    expect(cheolsu).toBeChecked();
    expectVariant(cheolsu, "soft");
    expectVariant(haneul, "strong");

    await fireEvent.press(haneul);

    expect(haneul).toBeChecked();
    expectVariant(haneul, "soft");
    expectVariant(cheolsu, "strong");
  });

  it("AC-27.2 [unit] 저장값 locale 'en'이면 접종 탭의 칩 이름이 '철수, 3 due soon'·'하늘, 1 due soon'이고 하단 탭 이름은 'Vaccines, 4 due soon'·'Checkups, 2 due soon'이다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.children]: childrenValue([CHEOLSU, HANEUL]),
      [STORAGE_KEYS.locale]: "en",
    });

    const chips = schedule.getAllByTestId("child-option");
    expect(chips).toHaveLength(2);
    ["철수, 3 due soon", "하늘, 1 due soon"].forEach((name, index) => {
      expect(chips[index]).toHaveAccessibleName(name);
    });
    expect(
      screen.getByRole("button", { name: "Vaccines, 4 due soon" })
    ).toBeSelected();
    expect(
      screen.getByRole("button", { name: "Checkups, 2 due soon" })
    ).not.toBeSelected();
  });
});

describe("AC-27.3 [unit] 완료 체크와 숫자 배지", () => {
  it("AC-27.3 [unit] 접종 탭에서 철수의 곧 접종 dtap-5를 완료 체크하면 철수 칩이 '철수, 곧 3건' → '철수, 곧 2건'·배지 2, 접종 탭이 '접종, 곧 4건' → '접종, 곧 3건'·배지 3으로 줄고 하늘 칩('하늘, 곧 1건')·검진 탭('검진, 곧 2건')은 그대로이며, 체크를 풀면 3건·4건으로 돌아온다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.children]: childrenValue([CHEOLSU, HANEUL]),
    });
    const [cheolsu, haneul] = schedule.getAllByTestId("child-option");
    if (cheolsu === undefined || haneul === undefined) {
      throw new Error("칩이 2개가 아니다");
    }
    expect(cheolsu).toHaveAccessibleName("철수, 곧 3건");
    expect(getTabButton("접종")).toHaveAccessibleName("접종, 곧 4건");
    expectTabBadges("schedule", 4);
    expect(inCard(schedule, "dtap-5", "status-badge")).toHaveTextContent(
      "곧 접종"
    );

    await fireEvent.press(checkboxOf(schedule, "dtap-5"));

    expect(checkboxOf(schedule, "dtap-5")).toBeChecked();
    expect(cheolsu).toHaveAccessibleName("철수, 곧 2건");
    expect(soonBadgeOf(cheolsu)).toHaveTextContent("2");
    expect(getTabButton("접종")).toHaveAccessibleName("접종, 곧 3건");
    expectTabBadges("schedule", 3);
    // 다른 아이·다른 탭의 수는 그대로다
    expect(haneul).toHaveAccessibleName("하늘, 곧 1건");
    expect(soonBadgeOf(haneul)).toHaveTextContent("1");
    expect(getTabButton("검진")).toHaveAccessibleName("검진, 곧 2건");
    expectTabBadges("checkups", 2);

    await fireEvent.press(checkboxOf(schedule, "dtap-5"));

    expect(checkboxOf(schedule, "dtap-5")).not.toBeChecked();
    expect(cheolsu).toHaveAccessibleName("철수, 곧 3건");
    expect(soonBadgeOf(cheolsu)).toHaveTextContent("3");
    expect(getTabButton("접종")).toHaveAccessibleName("접종, 곧 4건");
    expectTabBadges("schedule", 4);
  });

  it("AC-27.3 [unit] 아이가 단비(2026-04-30) 1명일 때 검진 탭에서 하나뿐인 곧 검진 infant-checkup-2를 체크하면 칩 배지가 사라지고 칩 이름은 '단비', 검진 탭 이름은 정확히 '검진'(탭 배지 0개)이 되며 접종 탭은 '접종, 곧 8건' 그대로다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.children]: childrenValue([DANBI]),
    });
    const chip = checkups.getByRole("radio", { name: "단비, 곧 1건" });
    expect(soonBadgeOf(chip)).toHaveTextContent("1");
    expect(getTabButton("검진")).toHaveAccessibleName("검진, 곧 1건");
    expectTabBadges("checkups", 1);
    expect(getTabButton("접종")).toHaveAccessibleName("접종, 곧 8건");
    expectTabBadges("schedule", 8);

    await fireEvent.press(checkboxOf(checkups, "infant-checkup-2"));
    await flushRouterMacrotask();

    expect(checkboxOf(checkups, "infant-checkup-2")).toBeChecked();
    expectChipWithoutBadge(checkups, "단비");
    expect(checkups.getByRole("radio", { name: "단비" })).toBe(chip);
    expect(checkups.queryByRole("radio", { name: /곧/ })).toBeNull();
    expect(getTabButton("검진")).toHaveAccessibleName("검진");
    expect(tabBadges("checkups")).toHaveLength(0);
    expect(getTabButton("접종")).toHaveAccessibleName("접종, 곧 8건");
    expectTabBadges("schedule", 8);
    expect(await storedCompleted()).toEqual([["infant-checkup-2"]]);
  });
});

describe("AC-27.4 [unit] 곧 항목이 없는 아이의 칩", () => {
  it("AC-27.4 [unit] 곧 검진이 없는 바다(2025-06-01)는 검진 탭 칩에 배지가 없고 이름이 '바다' 그대로이며 철수 칩은 '철수, 곧 1건'이다. 접종 탭에서는 '바다, 곧 5건'·배지 5다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.children]: childrenValue([CHEOLSU, BADA]),
    });

    expect(checkups.getAllByTestId("child-option")).toHaveLength(2);
    expectChipWithoutBadge(checkups, "바다");
    expect(
      soonBadgeOf(checkups.getByRole("radio", { name: "철수, 곧 1건" }))
    ).toHaveTextContent("1");
    // 바다를 골라도 곧 검진 카드는 없다
    await fireEvent.press(checkups.getByRole("radio", { name: "바다" }));
    expect(
      checkups.getByRole("radio", { name: "바다", checked: true })
    ).toBeOnTheScreen();
    expect(cardOrder(checkups)).toHaveLength(CHECKUP_CARDS);
    expect(countBadges(checkups, "곧 검진")).toBe(0);
    expect(getTabButton("검진")).toHaveAccessibleName("검진, 곧 1건");

    await fireEvent.press(getTabButton("접종"));
    const schedule = within(await screen.findByTestId("screen-schedule"));

    const bada = schedule.getByRole("radio", { name: "바다, 곧 5건" });
    expect(bada).toBeChecked();
    expect(soonBadgeOf(bada)).toHaveTextContent("5");
    expect(countBadges(schedule, "곧 접종")).toBe(5);
    expect(getTabButton("접종")).toHaveAccessibleName("접종, 곧 8건");
  });

  // 세는 것은 완료 체크하지 않은 곧 항목뿐이다(isSoonPending). 저장된 완료 기록도 같은 규칙이다
  it("AC-27.4 [unit] 저장된 완료 기록이 철수 [dtap-5], 하늘 [ipv-3]이면 접종 탭에서 철수 칩은 '철수, 곧 2건'·배지 2이고, 곧 접종을 모두 마친 하늘 칩은 배지 없이 '하늘'이며 접종 탭 이름은 '접종, 곧 2건'이다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.children]: childrenValue([
        { ...CHEOLSU, completed: ["dtap-5"] },
        { ...HANEUL, completed: ["ipv-3"] },
      ]),
    });

    expect(
      soonBadgeOf(schedule.getByRole("radio", { name: "철수, 곧 2건" }))
    ).toHaveTextContent("2");
    expectChipWithoutBadge(schedule, "하늘");
    expect(getTabButton("접종")).toHaveAccessibleName("접종, 곧 2건");
    expectTabBadges("schedule", 2);
    expect(getTabButton("검진")).toHaveAccessibleName("검진, 곧 2건");
  });
});

// 곧 할 일 요약 줄(2026-12-19 사용자 결정, e2e/soon-badge.spec.ts AC-27.6의 거울): 상태 필터 아래·목록 위에 선택된 아이의 그 탭 곧 건수를
// 빨간 숫자 + "곧 접종 n건" + "맨 위 카드부터 확인하세요"로 보이고, 그 아래 맨 위 카드 n장이 곧 카드다. "지남"에는 없다.
describe("AC-27.6 [unit] 곧 할 일 요약 줄", () => {
  it("AC-27.6 [unit] 철수·하늘이면 접종 탭 요약이 '곧 접종 3건'이고 맨 위 카드 3장이 곧 접종이며, '지남'에서는 없고 하늘을 고르면 '곧 접종 1건'이다", async () => {
    const schedule = await openSchedule({
      [STORAGE_KEYS.children]: childrenValue([CHEOLSU, HANEUL]),
    });

    expect(
      schedule.getByTestId("schedule-soon-summary-label")
    ).toHaveTextContent("곧 접종 3건");
    expect(
      schedule.getByTestId("schedule-soon-summary-badge", {
        includeHiddenElements: true,
      })
    ).toHaveTextContent("3");
    const top = cardOrder(schedule).slice(0, 4);
    for (const id of top.slice(0, 3)) {
      expect(inCard(schedule, id, "status-badge")).toHaveTextContent("곧 접종");
    }
    expect(
      inCard(schedule, top[3] ?? "", "status-badge")
    ).not.toHaveTextContent("곧 접종");

    await fireEvent.press(schedule.getByRole("tab", { name: "지남" }));
    expect(schedule.queryByTestId("schedule-soon-summary")).toBeNull();

    await fireEvent.press(
      schedule.getByRole("radio", { name: "하늘, 곧 1건" })
    );
    expect(
      schedule.getByTestId("schedule-soon-summary-label")
    ).toHaveTextContent("곧 접종 1건");
  });

  it("AC-27.6 [unit] 단비 1명이면 검진 탭 요약이 '곧 검진 1건'이고 infant-checkup-2를 완료 체크하면 요약 줄이 사라진다", async () => {
    const checkups = await openCheckups({
      [STORAGE_KEYS.children]: childrenValue([DANBI]),
    });
    expect(
      checkups.getByTestId("schedule-soon-summary-label")
    ).toHaveTextContent("곧 검진 1건");

    await fireEvent.press(checkboxOf(checkups, "infant-checkup-2"));
    await flushRouterMacrotask();

    expect(checkups.queryByTestId("schedule-soon-summary")).toBeNull();
  });
});
