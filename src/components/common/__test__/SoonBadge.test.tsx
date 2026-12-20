import { screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { Text } from "react-native";

import { SOON_BADGE_SIZE, SoonBadge } from "@/components/common/SoonBadge";
import { STORAGE_KEYS } from "@/lib/storage";
import {
  CONTRAST_PAIRS,
  darkTokens,
  FONT_SIZE,
  lightTokens,
  RADIUS,
} from "@/theme/tokens";

import {
  propsOf,
  renderWithProviders,
  seedStorage,
} from "../../../../test-utils/render";

// "곧 해야 할 일정" 숫자 배지 SoonBadge(FR-20 US-27, 2026-12-13 사용자 결정) 컴포넌트 테스트. 접종·검진 하단 탭 아이콘
// (tab-soon-badge-*)과 아이 칩(child-soon-badge)이 쓴다. 숫자는 보조 표시라 접근성 트리에서 숨기고, 건수는 탭·칩의 접근 이름이 알린다.
// 그래서 배지는 기본 질의(숨은 요소 제외)에 잡히지 않는다: 아래 질의는 includeHiddenElements로 찾는다.
// 탭·칩에 붙었을 때의 건수와 접근 이름은 app/(tabs)/__test__/tabs.test.tsx(AC-27.1 거울)·ChildSelector.test.tsx, 웹 aria-hidden과
// 렌더 대비는 e2e/soon-badge.spec.ts·a11y.spec.ts가 본다.

const HIDDEN = { includeHiddenElements: true } as const;

/** 배지 옆에 둔 표식. 하이드레이션(LoadingGate)이 끝나 배지가 그려질 차례가 됐는지 기다리는 데 쓴다 */
async function renderBadge(badge: ReactElement) {
  await renderWithProviders(
    <>
      {badge}
      <Text testID="after-badge">끝</Text>
    </>
  );
  await screen.findByTestId("after-badge");
}

describe("SoonBadge 건수 표시", () => {
  it.each([0, -1])(
    "count가 %d이면 아무것도 그리지 않는다(배지 호스트·글자 0개)",
    async (count) => {
      await renderBadge(<SoonBadge testID="badge" count={count} />);

      expect(screen.queryAllByTestId("badge", HIDDEN)).toHaveLength(0);
      expect(screen.queryAllByText(/\d/, HIDDEN)).toHaveLength(0);
    }
  );

  it.each([
    [1, "1"],
    [8, "8"],
    [12, "12"],
    [99, "99"],
  ])("count가 %d이면 숫자 '%s'를 그대로 보인다", async (count, text) => {
    await renderBadge(<SoonBadge testID="badge" count={count} />);

    expect(screen.getByTestId("badge", HIDDEN)).toHaveTextContent(text);
  });

  it.each([100, 101, 1000])(
    "count가 99를 넘으면(%d) '99+'로 줄여 보인다",
    async (count) => {
      await renderBadge(<SoonBadge testID="badge" count={count} />);

      expect(screen.getByTestId("badge", HIDDEN)).toHaveTextContent("99+");
    }
  );

  it("testID를 주지 않아도 숫자는 그려진다", async () => {
    await renderBadge(<SoonBadge count={3} />);

    expect(screen.getByText("3", HIDDEN)).toBeOnTheScreen();
  });
});

describe("SoonBadge 접근성 트리에서 숨김", () => {
  it("배지는 aria-hidden(웹)·accessibilityElementsHidden(iOS)·importantForAccessibility no-hide-descendants(Android)라 기본 질의(숨은 요소 제외)로는 배지도 숫자도 찾지 못한다", async () => {
    await renderBadge(<SoonBadge testID="badge" count={4} />);

    const badge = screen.getByTestId("badge", HIDDEN);
    expect(propsOf(badge)["aria-hidden"]).toBe(true);
    expect(propsOf(badge).accessibilityElementsHidden).toBe(true);
    expect(propsOf(badge).importantForAccessibility).toBe(
      "no-hide-descendants"
    );
    expect(badge).not.toBeVisible();
    expect(screen.queryByTestId("badge")).toBeNull();
    expect(screen.queryByText("4")).toBeNull();
    expect(screen.getByText("4", HIDDEN)).toBeOnTheScreen();
  });
});

// 색: strong = onPrimary on primary(탭 바 위·비선택 칩 위), soft = onPrimarySoft on primarySoft(선택된 칩의 primary 위).
// 둘 다 CONTRAST_PAIRS 등록 쌍이라 src/theme/__test__/tokens.test.ts가 두 테마의 대비 ≥ 4.5:1을 확인한다.
describe("SoonBadge 색(등록된 대비 쌍)과 크기", () => {
  /** CONTRAST_PAIRS에 [글자, 배경] 쌍이 등록돼 있는가 */
  function isRegisteredPair(fg: string, bg: string): boolean {
    return CONTRAST_PAIRS.some(
      ([pairFg, pairBg]) => pairFg === fg && pairBg === bg
    );
  }

  it("두 변형의 글자/배경 조합은 CONTRAST_PAIRS에 등록돼 있다", () => {
    expect(isRegisteredPair("onPrimary", "primary")).toBe(true);
    expect(isRegisteredPair("onPrimarySoft", "primarySoft")).toBe(true);
  });

  it.each([
    ["light", lightTokens],
    ["dark", darkTokens],
  ] as const)(
    "%s 테마에서 variant를 생략하면(strong) 배경 primary·글자 onPrimary다",
    async (scheme, tokens) => {
      await seedStorage({ [STORAGE_KEYS.theme]: scheme });
      await renderBadge(<SoonBadge testID="badge" count={2} />);

      expect(screen.getByTestId("badge", HIDDEN)).toHaveStyle({
        backgroundColor: tokens.primary,
      });
      expect(screen.getByText("2", HIDDEN)).toHaveStyle({
        color: tokens.onPrimary,
      });
    }
  );

  it.each([
    ["light", lightTokens],
    ["dark", darkTokens],
  ] as const)(
    "%s 테마에서 variant 'strong'은 배경 primary·글자 onPrimary, 'soft'는 배경 primarySoft·글자 onPrimarySoft다",
    async (scheme, tokens) => {
      await seedStorage({ [STORAGE_KEYS.theme]: scheme });
      await renderBadge(
        <>
          <SoonBadge testID="strong" count={5} variant="strong" />
          <SoonBadge testID="soft" count={6} variant="soft" />
        </>
      );

      expect(screen.getByTestId("strong", HIDDEN)).toHaveStyle({
        backgroundColor: tokens.primary,
      });
      expect(screen.getByText("5", HIDDEN)).toHaveStyle({
        color: tokens.onPrimary,
      });
      expect(screen.getByTestId("soft", HIDDEN)).toHaveStyle({
        backgroundColor: tokens.primarySoft,
      });
      expect(screen.getByText("6", HIDDEN)).toHaveStyle({
        color: tokens.onPrimarySoft,
      });
    }
  );

  it("배지는 지름 SOON_BADGE_SIZE(20)의 알약 모양이고(두 자리·'99+'는 옆으로 늘어난다) 글자는 캡션 크기(13pt, FONT_SIZE.xs)보다 작지 않다", async () => {
    await renderBadge(<SoonBadge testID="badge" count={100} />);

    expect(SOON_BADGE_SIZE).toBe(20);
    expect(screen.getByTestId("badge", HIDDEN)).toHaveStyle({
      minWidth: SOON_BADGE_SIZE,
      height: SOON_BADGE_SIZE,
      borderRadius: RADIUS.full,
    });
    expect(screen.getByText("99+", HIDDEN)).toHaveStyle({
      fontSize: FONT_SIZE.xs,
    });
  });
});
