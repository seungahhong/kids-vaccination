import { screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { Text } from "react-native";

import { SoonSummary } from "@/components/schedule/SoonSummary";
import { STORAGE_KEYS } from "@/lib/storage";
import { CONTRAST_PAIRS, darkTokens, lightTokens } from "@/theme/tokens";

import {
  propsOf,
  renderWithProviders,
  seedStorage,
} from "../../../../test-utils/render";

// 곧 할 일 요약 줄 SoonSummary(2026-12-19 사용자 결정: 하단 탭 숫자 배지는 그대로 두고 화면 안에서 그 숫자가 "곧 접종"이라는 것을 잇는다).
// 화면에서의 위치·건수·필터별 표시는 app/(tabs)/__test__/schedule.test.tsx(AC-27.6 거울)와 e2e/soon-badge.spec.ts(AC-27.6)가 본다.

const HIDDEN = { includeHiddenElements: true } as const;

async function renderSummary(ui: ReactElement) {
  await renderWithProviders(
    <>
      {ui}
      <Text testID="after-summary">끝</Text>
    </>
  );
  await screen.findByTestId("after-summary");
}

describe("SoonSummary", () => {
  it.each([0, -2])("count가 %d이면 아무것도 그리지 않는다", async (count) => {
    await renderSummary(<SoonSummary count={count} tab="vaccination" />);

    expect(screen.queryByTestId("schedule-soon-summary", HIDDEN)).toBeNull();
  });

  it("접종 탭 count 3이면 빨간 숫자 '3'(접근성 트리에서 숨김) · 주황 배지 '곧 접종 3건' · '맨 위 카드부터 확인하세요' 순이고 누르는 요소가 없다", async () => {
    await renderSummary(<SoonSummary count={3} tab="vaccination" />);

    const summary = screen.getByTestId("schedule-soon-summary");
    const badge = screen.getByTestId("schedule-soon-summary-badge", HIDDEN);
    expect(badge).toHaveTextContent("3");
    expect(propsOf(badge)["aria-hidden"]).toBe(true);
    expect(screen.getByTestId("schedule-soon-summary-label")).toHaveTextContent(
      "곧 접종 3건"
    );
    expect(screen.getByTestId("schedule-soon-summary-hint")).toHaveTextContent(
      "맨 위 카드부터 확인하세요"
    );
    expect(summary).toHaveTextContent(
      /곧 접종 3건\s*맨 위 카드부터 확인하세요$/
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("검진 탭이면 '곧 검진 n건'이다", async () => {
    await renderSummary(<SoonSummary count={1} tab="checkup" />);
    expect(screen.getByTestId("schedule-soon-summary-label")).toHaveTextContent(
      "곧 검진 1건"
    );
  });

  it("영어면 'Coming Soon: 2'·'Start with the cards at the top'이다", async () => {
    await seedStorage({ [STORAGE_KEYS.locale]: "en" });
    await renderSummary(<SoonSummary count={2} tab="vaccination" />);

    expect(screen.getByTestId("schedule-soon-summary-label")).toHaveTextContent(
      "Coming Soon: 2"
    );
    expect(screen.getByTestId("schedule-soon-summary-hint")).toHaveTextContent(
      "Start with the cards at the top"
    );
  });

  it("주황 배지는 카드 상태 배지와 같은 등록 쌍(badgeSoonText on badgeSoonBackground), 안내는 textSecondary on background다", () => {
    const registered = (fg: string, bg: string) =>
      CONTRAST_PAIRS.some(([f, b]) => f === fg && b === bg);
    expect(registered("badgeSoonText", "badgeSoonBackground")).toBe(true);
    expect(registered("textSecondary", "background")).toBe(true);
    expect(registered("onPrimary", "primary")).toBe(true);
  });

  it.each([
    ["light", lightTokens],
    ["dark", darkTokens],
  ] as const)("%s 테마의 색", async (scheme, tokens) => {
    await seedStorage({ [STORAGE_KEYS.theme]: scheme });
    await renderSummary(<SoonSummary count={4} tab="vaccination" />);

    expect(screen.getByTestId("schedule-soon-summary-label")).toHaveStyle({
      backgroundColor: tokens.badgeSoonBackground,
    });
    expect(screen.getByText("곧 접종 4건")).toHaveStyle({
      color: tokens.badgeSoonText,
    });
    expect(screen.getByTestId("schedule-soon-summary-hint")).toHaveStyle({
      color: tokens.textSecondary,
    });
    expect(
      screen.getByTestId("schedule-soon-summary-badge", HIDDEN)
    ).toHaveStyle({ backgroundColor: tokens.primary });
  });
});
