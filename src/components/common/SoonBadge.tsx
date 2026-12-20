import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/contexts/ThemeContext";
import { FONT_SIZE, RADIUS } from "@/theme/tokens";

// "곧 해야 할 일정" 숫자 배지(2026-12-13 사용자 결정: 접종·검진 하단 탭과 아이 칩에 곧 접종·곧 검진 건수를 숫자로 보인다).
// 숫자는 보조 표시라 접근성 트리에서 숨긴다(웹 aria-hidden, iOS accessibilityElementsHidden, Android no-hide-descendants).
// 건수는 탭·칩의 접근 이름("접종, 곧 2건")이 대신 알린다. 숨기지 않으면 낭독기가 "2 접종"처럼 숫자만 앞에 붙여 읽는다.
// 색: strong = onPrimary on primary(탭 바 surface 위·비선택 칩 위), soft = onPrimarySoft on primarySoft(선택된 칩의 primary 위).
// 둘 다 CONTRAST_PAIRS 등록 쌍이다.

export type SoonBadgeProps = {
  readonly count: number;
  readonly variant?: "strong" | "soft";
  readonly testID?: string;
};

/** 배지에 쓰는 가장 큰 수. 넘으면 "99+" */
const MAX_COUNT = 99;

export function SoonBadge({
  count,
  variant = "strong",
  testID,
}: SoonBadgeProps): ReactElement | null {
  const { tokens } = useTheme();
  if (count <= 0) return null;
  const strong = variant === "strong";

  return (
    <View
      testID={testID}
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.badge,
        { backgroundColor: strong ? tokens.primary : tokens.primarySoft },
      ]}
    >
      <Text
        style={[
          styles.text,
          { color: strong ? tokens.onPrimary : tokens.onPrimarySoft },
        ]}
      >
        {count > MAX_COUNT ? `${MAX_COUNT}+` : String(count)}
      </Text>
    </View>
  );
}

/** 배지 지름(pt). 글자 13pt 한 줄이 들어가는 크기 */
export const SOON_BADGE_SIZE = 20;

const styles = StyleSheet.create({
  badge: {
    minWidth: SOON_BADGE_SIZE,
    height: SOON_BADGE_SIZE,
    paddingHorizontal: 5,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { fontSize: FONT_SIZE.xs, lineHeight: 16, fontWeight: "700" },
});
