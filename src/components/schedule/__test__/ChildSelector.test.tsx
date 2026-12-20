import { fireEvent, screen, within } from "@testing-library/react-native";

import { ChildSelector } from "@/components/schedule/ChildSelector";
import { isChildId } from "@/lib/children";
import { toIsoDate } from "@/lib/date";
import { STORAGE_KEYS } from "@/lib/storage";
import { darkTokens, lightTokens } from "@/theme/tokens";
import type { Child, ChildId } from "@/types";

import {
  day,
  type HostElement,
  propsOf,
  renderWithProviders,
  seedStorage,
} from "../../../../test-utils/render";

// 접종·검진 화면의 아이 선택 ChildSelector(FR-16)에 붙는 "곧" 건수 배지(FR-20 US-27, 2026-12-13 사용자 결정) 컴포넌트 테스트.
// 그 탭의 "곧" 항목(완료 체크하지 않은 것)이 있는 아이의 칩에는 이름표 뒤에 숫자 배지 child-soon-badge가 있고 접근 이름이
// "{이름표}, 곧 {n}건"(common.soonCount)이다. 배지 숫자는 접근성 트리에서 숨긴다(SoonBadge). 0건이거나 soonCounts를 주지 않으면
// 배지도 aria-label도 없어 접근 이름은 보이는 이름표 그대로다.
// 건수 계산(soonCountsByChild)은 src/lib/__test__/checkups.test.ts(AC-27.5), 탭 화면에 붙은 실제 건수와 웹 판정은
// e2e/soon-badge.spec.ts(AC-27.2~27.4)가 본다. 여기서는 건수를 props로 직접 준다.

function childId(value: string): ChildId {
  if (!isChildId(value)) throw new Error(`아이 id 형식이 아니다: ${value}`);
  return value;
}

const C1 = childId("c1");
const C2 = childId("c2");
const C3 = childId("c3");

/** 철수(이름 있음) · 하늘(이름 있음) · 이름 없는 아이(이름표 = 생년월일) */
const CHILDREN: readonly Child[] = [
  {
    id: C1,
    name: "철수",
    birthdate: toIsoDate(day("2021-01-07")),
    completed: [],
  },
  {
    id: C2,
    name: "하늘",
    birthdate: toIsoDate(day("2025-12-01")),
    completed: [],
  },
  { id: C3, birthdate: toIsoDate(day("2026-04-30")), completed: [] },
];

const HIDDEN = { includeHiddenElements: true } as const;

type Options = {
  readonly selected?: ChildId;
  readonly soonCounts?: ReadonlyMap<ChildId, number>;
  readonly onSelect?: (id: ChildId) => void;
};

/** 아이 3명의 선택 줄을 렌더하고 칩(화면 순서)을 돌려준다 */
async function renderSelector({
  selected = C1,
  soonCounts,
  onSelect = () => {},
}: Options = {}) {
  await renderWithProviders(
    <ChildSelector
      items={CHILDREN}
      selected={selected}
      onSelect={onSelect}
      soonCounts={soonCounts}
    />
  );
  await screen.findByTestId("schedule-child-selector");
  return screen.getAllByTestId("child-option");
}

/** index번째 칩(없으면 테스트 실패) */
function chipAt(chips: readonly HostElement[], index: number): HostElement {
  const chip = chips[index];
  if (chip === undefined) throw new Error(`칩이 없다: ${index}`);
  return chip;
}

/**
 * 칩마다 [aria-label, 배지 글자(없으면 null)]. 컴포넌트가 준 aria-label은 RN이 네이티브 호스트의 accessibilityLabel로 넘긴다
 * (웹은 DOM aria-label 그대로). aria-label을 주지 않은 칩은 그 prop이 없고 접근 이름은 보이는 이름표 글자다
 */
function chipSummaries(chips: readonly HostElement[]) {
  return chips.map((chip) => {
    const badge = within(chip).queryByTestId("child-soon-badge", HIDDEN);
    const label = propsOf(chip).accessibilityLabel;
    return [
      typeof label === "string" ? label : null,
      badge === null
        ? null
        : String(propsOf(within(badge).getByText(/.+/, HIDDEN)).children),
    ];
  });
}

describe("AC-27.2 [unit] 아이 칩의 곧 항목 숫자 배지", () => {
  it("AC-27.2 [unit] 건수가 있는 아이의 칩은 aria-label이 '{이름표}, 곧 n건'이고 child-soon-badge에 그 숫자가 있다(철수 3 · 하늘 1 · 이름 없는 아이 '2026-04-30' 8)", async () => {
    const chips = await renderSelector({
      soonCounts: new Map([
        [C1, 3],
        [C2, 1],
        [C3, 8],
      ]),
    });

    expect(chipSummaries(chips)).toEqual([
      ["철수, 곧 3건", "3"],
      ["하늘, 곧 1건", "1"],
      ["2026-04-30, 곧 8건", "8"],
    ]);
    // 접근 이름(role radio)이 건수까지 알리고, 선택 상태는 그대로다(철수만 선택)
    expect(chipAt(chips, 0)).toHaveAccessibleName("철수, 곧 3건");
    expect(chipAt(chips, 1)).toHaveAccessibleName("하늘, 곧 1건");
    expect(chipAt(chips, 2)).toHaveAccessibleName("2026-04-30, 곧 8건");
    expect(
      screen.getByRole("radio", { name: "철수, 곧 3건", checked: true })
    ).toBeOnTheScreen();
    expect(screen.getAllByRole("radio", { checked: false })).toHaveLength(2);
    // 보이는 이름표 글자는 건수가 붙어도 그대로다
    expect(within(chipAt(chips, 0)).getByText("철수")).toBeOnTheScreen();
    expect(within(chipAt(chips, 2)).getByText("2026-04-30")).toBeOnTheScreen();
  });

  it("AC-27.2 [unit] 배지 숫자는 접근성 트리에서 숨겨져(aria-hidden) 기본 질의로는 찾지 못하고, 건수는 칩의 접근 이름만 알린다", async () => {
    const chips = await renderSelector({ soonCounts: new Map([[C1, 3]]) });

    const badge = within(chipAt(chips, 0)).getByTestId(
      "child-soon-badge",
      HIDDEN
    );
    expect(propsOf(badge)["aria-hidden"]).toBe(true);
    expect(badge).not.toBeVisible();
    expect(screen.queryByTestId("child-soon-badge")).toBeNull();
    expect(screen.queryByText("3")).toBeNull();
  });

  it("AC-27.2 [unit] 건수가 99를 넘으면 배지는 '99+'이지만 접근 이름은 정확한 건수('철수, 곧 120건')다", async () => {
    const chips = await renderSelector({ soonCounts: new Map([[C1, 120]]) });

    expect(chipSummaries(chips)[0]).toEqual(["철수, 곧 120건", "99+"]);
  });

  it.each([
    ["en", "철수, 3 due soon"],
    ["ja", "철수、まもなく3件"],
    ["zh", "철수，即将3项"],
  ] as const)(
    "AC-27.2 [unit] 저장 로케일 %s이면 건수가 있는 칩의 aria-label이 '%s'다(common.soonCount)",
    async (locale, name) => {
      await seedStorage({ [STORAGE_KEYS.locale]: locale });
      const chips = await renderSelector({ soonCounts: new Map([[C1, 3]]) });

      expect(chipSummaries(chips)[0]).toEqual([name, "3"]);
      expect(screen.getByRole("radio", { name })).toBeOnTheScreen();
    }
  );

  it("AC-27.2 [unit] 배지가 있는 칩을 눌러도 onSelect가 그 아이 id로 1번 불린다", async () => {
    const onSelect = jest.fn<void, [ChildId]>();
    const chips = await renderSelector({
      onSelect,
      soonCounts: new Map([
        [C1, 3],
        [C2, 1],
      ]),
    });

    await fireEvent.press(chipAt(chips, 1));

    expect(onSelect.mock.calls).toEqual([["c2"]]);
  });
});

describe("AC-27.4 [unit] 곧 항목이 없는 아이의 칩", () => {
  it("AC-27.4 [unit] 건수가 0이거나 soonCounts에 없는 아이의 칩에는 배지도 aria-label도 없어 접근 이름이 이름표 그대로다(철수만 2건)", async () => {
    const chips = await renderSelector({
      soonCounts: new Map([
        [C1, 2],
        [C2, 0],
      ]),
    });

    expect(chipSummaries(chips)).toEqual([
      ["철수, 곧 2건", "2"],
      [null, null],
      [null, null],
    ]);
    expect(chipAt(chips, 0)).toHaveAccessibleName("철수, 곧 2건");
    expect(chipAt(chips, 1)).toHaveAccessibleName("하늘");
    expect(chipAt(chips, 2)).toHaveAccessibleName("2026-04-30");
    expect(screen.getAllByTestId("child-soon-badge", HIDDEN)).toHaveLength(1);
  });

  it("AC-27.4 [unit] soonCounts를 주지 않으면 어느 칩에도 배지·aria-label이 없고 접근 이름은 철수·하늘·2026-04-30이다", async () => {
    const chips = await renderSelector();

    expect(chipSummaries(chips)).toEqual([
      [null, null],
      [null, null],
      [null, null],
    ]);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    ["철수", "하늘", "2026-04-30"].forEach((name, index) => {
      expect(chipAt(chips, index)).toHaveAccessibleName(name);
    });
    expect(screen.queryAllByTestId("child-soon-badge", HIDDEN)).toHaveLength(0);
  });

  it("AC-27.4 [unit] 빈 Map을 줘도 배지·aria-label이 없다", async () => {
    const chips = await renderSelector({ soonCounts: new Map() });

    expect(chipSummaries(chips)).toEqual([
      [null, null],
      [null, null],
      [null, null],
    ]);
  });
});

// 색: 비선택 칩(chipBackground) 위 배지는 strong(onPrimary on primary), 선택된 칩(primary) 위 배지는 soft(onPrimarySoft on primarySoft)다.
// 선택된 칩 배경이 primary라 strong 배지를 그대로 두면 배지 배경이 칩에 묻힌다. 둘 다 CONTRAST_PAIRS 등록 쌍이다.
describe("아이 칩 배지 색(선택 soft · 비선택 strong)", () => {
  /** 칩 안 배지 호스트(배경색)와 그 숫자 Text(글자색) */
  function badgeColors(chip: HostElement) {
    const badge = within(chip).getByTestId("child-soon-badge", HIDDEN);
    return {
      badge,
      text: within(badge).getByText(/.+/, HIDDEN),
    };
  }

  it.each([
    ["light", lightTokens],
    ["dark", darkTokens],
  ] as const)(
    "%s 테마에서 선택된 칩(배경 primary)의 배지는 primarySoft 배경·onPrimarySoft 글자, 비선택 칩(배경 chipBackground)의 배지는 primary 배경·onPrimary 글자다",
    async (scheme, tokens) => {
      await seedStorage({ [STORAGE_KEYS.theme]: scheme });
      const chips = await renderSelector({
        selected: C2,
        soonCounts: new Map([
          [C1, 3],
          [C2, 1],
        ]),
      });

      const unselected = badgeColors(chipAt(chips, 0));
      expect(chipAt(chips, 0)).toHaveStyle({
        backgroundColor: tokens.chipBackground,
      });
      expect(unselected.badge).toHaveStyle({ backgroundColor: tokens.primary });
      expect(unselected.text).toHaveStyle({ color: tokens.onPrimary });

      const selected = badgeColors(chipAt(chips, 1));
      expect(chipAt(chips, 1)).toHaveStyle({ backgroundColor: tokens.primary });
      expect(selected.badge).toHaveStyle({
        backgroundColor: tokens.primarySoft,
      });
      expect(selected.text).toHaveStyle({ color: tokens.onPrimarySoft });
    }
  );
});
