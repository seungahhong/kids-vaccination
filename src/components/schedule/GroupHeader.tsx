import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { formatMonthsLabel } from "@/lib/schedule";
import { FONT_SIZE, SPACING } from "@/theme/tokens";

// 월령 구분선(FR-04, 설계서 §5.8): 가운데 라벨(formatMonthsLabel, 로케일별) 양옆에 border 색 선을 둔다(원본 구분선 승계).
// 라벨은 role="heading" + aria-level={2}다. RNW가 <h2>로 렌더해 화면 제목(<h1>)과 구분된다
// (aria-level은 RN 타입에 없지만 하이픈 JSX 속성이라 타입 검사를 통과하고, 네이티브에서는 무시된다).
// 라벨은 화면 배경 위의 굵은 글자(textSecondary on background, CONTRAST_PAIRS 등록 쌍)다. 알약 모양은 필터 버튼과 닮아 눌러지는 것처럼
// 보여서 쓰지 않는다(2026-12-05 모바일 검증 B-8).
// 라벨은 14pt다(그 전 12pt). 목록을 훑을 때 "지금 몇 개월 구간인지"를 알려 주는 기준점이라 캡션보다 크게 둔다(2026-11-29 리서치).
export type GroupHeaderProps = {
  readonly minMonths: number;
};

export function GroupHeader({ minMonths }: GroupHeaderProps): ReactElement {
  const { locale } = useI18n();
  const { tokens } = useTheme();
  const line = [styles.line, { backgroundColor: tokens.border }];

  return (
    <View style={styles.row}>
      <View style={line} />
      <Text
        testID={`group-header-${minMonths}`}
        role="heading"
        aria-level={2}
        style={[styles.label, { color: tokens.textSecondary }]}
      >
        {formatMonthsLabel(minMonths, locale)}
      </Text>
      <View style={line} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  line: { flex: 1, height: 1 },
  label: { fontSize: FONT_SIZE.sm, fontWeight: "800" },
});
