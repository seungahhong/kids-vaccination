import type { ReactElement } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { withPressFeedback } from "@/components/common/pressFeedback";
import { SoonBadge } from "@/components/common/SoonBadge";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useRovingFocus } from "@/hooks/useRovingFocus";
import { formatMessage } from "@/i18n/translate";
import { childBirthdateNote, childLabel } from "@/lib/children";
import { FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from "@/theme/tokens";
import type { Child, ChildId } from "@/types";

// 일정 화면의 아이 선택(FR-16, U-26·U-27). 화면 제목 아래, v1.6까지 "생년월일: …" 줄이 있던 자리다.
//   가로 ScrollView(아이가 많으면 가로로 스크롤, 최대 10명)
//   └─ schedule-child-selector: role="radiogroup"(이름 "아이 선택") 안에 아이마다 role="radio" 칩(child-option, aria-checked)
// 칩 글자는 아이 이름표(이름이 있으면 이름, 없으면 생년월일)다. 선택된 아이에게 이름이 있으면 칩 줄 아래에
// "생년월일: YYYY-MM-DD"(schedule-birthdate, textSecondary on background)를 보여 준다(이름 없는 아이는 칩이 이미 생년월일).
// 웹 키보드(Space 선택·방향키 이동·선택 칩만 Tab 정지)는 useRovingFocus가 맡는다(리뷰 R1-04와 같은 방식, 네이티브는 no-op).
// 색: 선택 onPrimary on primary, 비선택 chipText on chipBackground(CONTRAST_PAIRS 등록 쌍, 필터 탭과 같다).
// 곧 해야 할 일정(2026-12-13 사용자 결정): 그 탭(접종·검진)의 "곧" 항목이 있는 아이의 칩에는 이름 뒤에 숫자 배지(child-soon-badge)를 두고,
// 접근 이름을 "{이름표}, 곧 {n}건"으로 둔다(배지 숫자는 접근성 트리에서 숨김). 탭 배지는 모든 아이의 합이라 어느 아이인지 칩이 알린다.

export type ChildSelectorProps = {
  readonly items: readonly Child[];
  readonly selected: ChildId;
  readonly onSelect: (id: ChildId) => void;
  /** 아이별 그 탭의 "곧" 항목 수. 0이거나 없으면 배지를 두지 않는다 */
  readonly soonCounts?: ReadonlyMap<ChildId, number>;
};

export function ChildSelector({
  items,
  selected,
  onSelect,
  soonCounts,
}: ChildSelectorProps): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const itemProps = useRovingFocus({
    values: items.map((child) => child.id),
    selected,
    onSelect,
  });

  const selectedChild = items.find((child) => child.id === selected);
  const birthdate =
    selectedChild === undefined ? null : childBirthdateNote(selectedChild);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        <View
          testID="schedule-child-selector"
          role="radiogroup"
          aria-label={t("schedule.childSelector")}
          style={styles.row}
        >
          {items.map((child) => {
            const checked = child.id === selected;
            const label = childLabel(child);
            const soon = soonCounts?.get(child.id) ?? 0;
            return (
              <Pressable
                key={child.id}
                {...itemProps(child.id)}
                testID="child-option"
                role="radio"
                aria-checked={checked}
                aria-label={
                  soon > 0
                    ? formatMessage(t("common.soonCount"), {
                        name: label,
                        count: soon,
                      })
                    : undefined
                }
                onPress={() => onSelect(child.id)}
                style={withPressFeedback([
                  styles.chip,
                  {
                    backgroundColor: checked
                      ? tokens.primary
                      : tokens.chipBackground,
                  },
                ])}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.label,
                    { color: checked ? tokens.onPrimary : tokens.chipText },
                  ]}
                >
                  {label}
                </Text>
                <SoonBadge
                  testID="child-soon-badge"
                  count={soon}
                  variant={checked ? "soft" : "strong"}
                />
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      {birthdate === null ? null : (
        <Text
          testID="schedule-birthdate"
          style={[styles.birthdate, { color: tokens.textSecondary }]}
        >
          {`${t("schedule.birthdate")}: ${birthdate}`}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.sm,
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  // 가로 스크롤 줄은 화면 끝까지 닿게 본문 여백(lg)만큼 밖으로 넓히고 안쪽 여백으로 첫 칩 위치를 맞춘다.
  // 본문 여백에서 칩이 잘려 다음 칩이 있다는 단서가 없었다(2026-12-05 모바일 검증 L-10)
  scroll: { flexGrow: 0, marginHorizontal: -SPACING.lg },
  scrollContent: { paddingHorizontal: SPACING.lg },
  row: { flexDirection: "row", gap: SPACING.sm },
  chip: {
    minHeight: MIN_TOUCH_TARGET,
    maxWidth: 200,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    justifyContent: "center",
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.full,
  },
  label: { flexShrink: 1, fontSize: FONT_SIZE.sm, fontWeight: "600" },
  birthdate: { fontSize: FONT_SIZE.sm },
});
