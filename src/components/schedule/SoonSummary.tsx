import { Clock } from "lucide-react-native";
import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import { SoonBadge } from "@/components/common/SoonBadge";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { formatMessage } from "@/i18n/translate";
import { FONT_SIZE, RADIUS, SPACING } from "@/theme/tokens";
import type { ScheduleTab } from "@/types";

// 곧 할 일 요약 줄(2026-12-19 사용자 결정: 하단 탭의 빨간 숫자 배지는 그대로 두고, 화면 안에서 그 숫자가 "곧 접종"이라는 것을 잇는다).
// 부모는 탭의 숫자를 보고 들어와 목록 바로 위에서 같은 빨간 숫자(SoonBadge) → 카드와 같은 주황 시계 배지("곧 접종 1건") →
// "맨 위 카드부터 확인하세요"를 차례로 읽는다. "전체"·"예정"의 목록은 곧 접종(검진) 카드가 맨 위라(sectionSchedule) 바로 아래 카드가
// 그 숫자의 카드다. 건수는 선택된 아이의 그 탭 "곧" 항목 중 완료 체크하지 않은 것(isSoonPending, 아이 칩 배지와 같은 수)이다.
// 누르는 요소가 아니어서 Tab 정지점이 늘지 않는다. 빨간 숫자는 탭 배지처럼 접근성 트리에서 숨기고, 건수는 주황 배지 글자가 알린다.
// 색: 숫자 onPrimary on primary, 주황 배지 badgeSoonText on badgeSoonBackground(카드 상태 배지와 같은 쌍), 안내 textSecondary on background.

export type SoonSummaryProps = {
  /** 선택된 아이의 이 탭 곧 할 일 건수. 0이면 그리지 않는다 */
  readonly count: number;
  readonly tab: ScheduleTab;
};

/** 탭별 "곧" 글자 키(카드 상태 배지와 같은 글자) */
const SOON_LABEL_KEYS = {
  vaccination: "schedule.soon",
  checkup: "schedule.soonCheckup",
} as const;

/** 시계 아이콘 크기(pt). 카드 상태 배지와 같다 */
const ICON_SIZE = 15;

export function SoonSummary({
  count,
  tab,
}: SoonSummaryProps): ReactElement | null {
  const { t } = useI18n();
  const { tokens } = useTheme();
  if (count <= 0) return null;

  return (
    <View testID="schedule-soon-summary" style={styles.row}>
      <SoonBadge testID="schedule-soon-summary-badge" count={count} />
      <View
        testID="schedule-soon-summary-label"
        style={[styles.pill, { backgroundColor: tokens.badgeSoonBackground }]}
      >
        <Clock
          color={tokens.badgeSoonText}
          size={ICON_SIZE}
          strokeWidth={2.5}
        />
        <Text style={[styles.pillText, { color: tokens.badgeSoonText }]}>
          {formatMessage(t("schedule.soonSummary"), {
            label: t(SOON_LABEL_KEYS[tab]),
            count,
          })}
        </Text>
      </View>
      <Text
        testID="schedule-soon-summary-hint"
        style={[styles.hint, { color: tokens.textSecondary }]}
      >
        {t("schedule.soonHint")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  pillText: { fontSize: 14, lineHeight: 20, fontWeight: "700" },
  hint: { fontSize: FONT_SIZE.xs, lineHeight: 18 },
});
