import {
  Calendar,
  Check,
  ChevronDown,
  Clock,
  History,
  type LucideIcon,
} from "lucide-react-native";
import { type ReactElement, useCallback, useState } from "react";
import {
  type HostInstance,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useToggleKeys } from "@/hooks/useToggleKeys";
import type { TranslationKey } from "@/i18n/types";
import { formatDateRange, formatDoseLabel } from "@/lib/format";
import { canToggleCompleted } from "@/lib/schedule";
import {
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
  type ThemeTokenKey,
} from "@/theme/tokens";
import type {
  ScheduleItem,
  ScheduleItemId,
  ScheduleStatus,
  Vaccination,
  VaccinationCategory,
} from "@/types";

// 일정 카드(FR-06, 설계서 §5.8·§10.10, 사용자 결정 U-02). 원본처럼 카드 헤더만 토글 버튼이고, 그 왼쪽에 완료 체크박스가 있다(FR-14):
//   컨테이너 View schedule-card-{vaccinationId}-{doseNumber}(role 없음)
//   ├─ 헤더 줄 View
//   │   ├─ (지난 카드에는 없음, U-34) Pressable complete-checkbox(role="checkbox", aria-checked, 이름 "{이름+회차}: 접종 완료") — 48×48 터치 영역
//   │   └─ Pressable card-toggle(role="button", aria-expanded): 이름+회차 · status-badge(status-icon + 글자) · category-badge · schedule-date
//   └─ (펼쳤을 때만) 형제 View card-details: (이름과 다를 때) 질병 card-disease + 소제목 3개(role="heading", aria-level 3) + 본문
// 접힌 카드는 훑어보기용 2줄(이름·배지 / 날짜)이다(U-35, 2026-11-29 모바일 가독성 리서치). 그 전에는 상태 점 · 질병 줄까지 3줄이었다.
// - 상태는 카드마다 한 번만 보여 준다: 색 점(status-dot)을 없애고 status-badge가 색 + 아이콘 + 짧은 글자로 말한다
//   (색만으로 구분하지 않음, WCAG 1.4.1. 아이콘만 두지 않고 글자를 남김). 아이콘 색은 배지 글자색이라 대비 등록 쌍 그대로다.
// - 질병은 펼친 상세의 첫 줄로 옮겼다. 접종 이름과 글자가 같으면(B형간염 · 수두 등) 반복이라 두지 않는다.
// - 이름 16 · 날짜 14 · 배지 12pt다(그 전 14 · 12 · 12). 12pt는 배지 같은 캡션에만 쓴다.
// - 한글 문장은 iOS에서 글자 단위가 아니라 어절 단위로 줄을 바꾼다(lineBreakStrategyIOS "hangul-word". Android·웹은 이 prop을 무시).
// 체크박스는 토글 버튼 안에 넣지 않는다(버튼 안의 상호작용 요소는 접근성 트리에서 이름·동작이 겹친다). 그래서 토글의 접근 이름은
// 여전히 헤더 텍스트뿐이고, 상세는 제목 단위로 탐색된다. AI 버튼은 없다(FR-13). 펼침 state는 카드별로 독립이다.
// 완료 체크(U-19~U-22): completed면 status-badge가 "완료"(badgeCompleted*, 체크 아이콘)로 바뀌고 카드는 지난 카드처럼
// 옅은 배경(surfaceMuted + textPast)이 된다. 구역 이동(완료 구역·지난 구역)은 화면이 정하고, 카드는 표시와 알림만 한다.
// 지난 카드(U-34)에는 체크박스를 두지 않는다(canToggleCompleted). 지나기 전에 체크해 둔 카드는 지난 뒤에도 completed라
// "지남" 대신 "완료" 배지를 보여 주고, 체크박스가 없으니 헤더 토글이 카드 왼쪽 여백(lg)부터 시작한다.
// 체크를 누르면 onToggleCompleted(id)를 부른다. 웹 Space는 useToggleKeys가, Enter·탭·화면 낭독기 두 번 탭은 onPress가 받는다.
// 화면은 registerCheckbox로 체크박스 호스트를 모아 토글 뒤 포커스를 옮기고(U-22), 네이티브에서 새로 마운트된 체크박스는
// onCheckboxLayout(네이티브 뷰 배치 뒤, V-01) 시점에 옮긴다.
// 제목은 로케일별 회차 표기 formatDoseLabel(lt(name), doseNumber, locale)이다(U-07, AD-28).
// 색은 CONTRAST_PAIRS 등록 쌍만 쓴다: 지남 카드(surfaceMuted) 글자는 textPast, 그 밖의 카드(surface)는 text/textSecondary,
// 상세 소제목은 text(surface·surfaceMuted 둘 다 등록), 배지는 badge*Text on badge*Background.
// category-badge는 분류(필수 = 국가예방접종, 선택 = 기타예방접종, U-15)다. 회차 category가 있으면 그것이(수두 2차),
// 없으면 백신 category다. 상태·완료와 무관하게 지남 카드에서도 같은 색이다.
// 체크박스 색: 체크 전 테두리는 textSecondary다(체크 전 카드는 항상 surface다 — 옅은 카드는 체크박스가 없는 지난 카드이거나
// 채워진 완료 카드다). 체크 후 채움은 checkboxChecked, 체크 표시는 onCheckboxChecked(CONTRAST_PAIRS 등록 쌍)다.
export type ScheduleCardProps = {
  readonly item: ScheduleItem;
  /** 선택된 아이가 이 항목을 완료 체크했는가. 지난 카드도 기록이 있으면 true다("완료" 배지, U-34) */
  readonly completed: boolean;
  /** 완료 체크박스를 눌렀을 때(체크·해제 모두). 지난 카드는 체크박스가 없어 부르지 않는다(U-34) */
  readonly onToggleCompleted: (id: ScheduleItemId) => void;
  /** 체크박스 호스트를 등록(마운트)·해제(null)한다. 토글 뒤 포커스 이동 대상으로 쓴다(U-22) */
  readonly registerCheckbox?: (
    id: ScheduleItemId,
    node: HostInstance | null
  ) => void;
  /** 체크박스의 네이티브 배치가 끝났을 때(onLayout, V-01) */
  readonly onCheckboxLayout?: (id: ScheduleItemId) => void;
};

/** 카드 표시 상태: 일정 상태에 완료 체크를 덮어쓴 값(U-19·U-20) */
type CardStatus = ScheduleStatus | "completed";

/** 상태 배지의 아이콘(U-35). 색·글자와 함께 상태를 알린다: 지남 = 되감는 시계, 곧 접종 = 시계, 예정 = 달력, 완료 = 체크 */
const STATUS_ICONS = {
  past: History,
  soon: Clock,
  upcoming: Calendar,
  completed: Check,
} as const satisfies Readonly<Record<CardStatus, LucideIcon>>;

const BADGE_TOKENS = {
  past: { background: "badgePastBackground", text: "badgePastText" },
  soon: { background: "badgeSoonBackground", text: "badgeSoonText" },
  upcoming: {
    background: "badgeUpcomingBackground",
    text: "badgeUpcomingText",
  },
  completed: {
    background: "badgeCompletedBackground",
    text: "badgeCompletedText",
  },
} as const satisfies Readonly<
  Record<
    CardStatus,
    { readonly background: ThemeTokenKey; readonly text: ThemeTokenKey }
  >
>;

const CATEGORY_BADGE_TOKENS = {
  national: {
    background: "badgeNationalBackground",
    text: "badgeNationalText",
  },
  optional: {
    background: "badgeOptionalBackground",
    text: "badgeOptionalText",
  },
} as const satisfies Readonly<
  Record<
    VaccinationCategory,
    { readonly background: ThemeTokenKey; readonly text: ThemeTokenKey }
  >
>;

/** 펼침 상세의 소제목 키와 본문 필드(화면 순서) */
const DETAIL_SECTIONS = [
  { titleKey: "schedule.detail", field: "description" },
  { titleKey: "schedule.sideEffects", field: "sideEffects" },
  { titleKey: "schedule.notes", field: "notes" },
] as const satisfies readonly {
  titleKey: TranslationKey;
  field: keyof Vaccination;
}[];

export function ScheduleCard({
  item,
  completed,
  onToggleCompleted,
  registerCheckbox,
  onCheckboxLayout,
}: ScheduleCardProps): ReactElement {
  const { t, lt, locale } = useI18n();
  const { tokens } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const { id, vaccination, dose, status } = item;
  const cardStatus: CardStatus = completed ? "completed" : status;
  const hasCheckbox = canToggleCompleted(item);
  // 지난 카드와 완료 카드는 옅은 배경(surfaceMuted) + textPast다(textPast on surfaceMuted 등록 쌍)
  const muted = status === "past" || completed;
  const primaryText = muted ? tokens.textPast : tokens.text;
  const secondaryText = muted ? tokens.textPast : tokens.textSecondary;
  const badge = BADGE_TOKENS[cardStatus];
  const StatusIcon = STATUS_ICONS[cardStatus];
  const category = dose.category ?? vaccination.category;
  const categoryBadge = CATEGORY_BADGE_TOKENS[category];
  const name = lt(vaccination.name);
  const title = formatDoseLabel(name, dose.doseNumber, locale);
  // 접종 이름과 같은 질병 이름은 반복이라 상세에 두지 않는다(U-35)
  const disease = lt(vaccination.disease);
  const showDisease = disease !== name;

  const toggleCompleted = useCallback(
    () => onToggleCompleted(id),
    [onToggleCompleted, id]
  );
  const checkboxKeys = useToggleKeys(toggleCompleted);
  const checkboxRef = useCallback(
    (node: HostInstance | null) => registerCheckbox?.(id, node),
    [registerCheckbox, id]
  );

  return (
    <View
      testID={`schedule-card-${id}`}
      style={[
        styles.card,
        {
          backgroundColor: muted ? tokens.surfaceMuted : tokens.surface,
          borderColor: tokens.border,
        },
      ]}
    >
      <View style={styles.headerRow}>
        {hasCheckbox ? (
          <Pressable
            ref={checkboxRef}
            testID="complete-checkbox"
            role="checkbox"
            aria-checked={completed}
            aria-label={`${title}: ${t("schedule.markCompleted")}`}
            onPress={toggleCompleted}
            onLayout={() => onCheckboxLayout?.(id)}
            {...checkboxKeys}
            style={styles.checkbox}
          >
            <View
              testID="complete-checkbox-box"
              style={[
                styles.checkboxBox,
                completed
                  ? {
                      backgroundColor: tokens.checkboxChecked,
                      borderColor: tokens.checkboxChecked,
                    }
                  : { borderColor: tokens.textSecondary },
              ]}
            >
              {completed ? (
                <Check
                  color={tokens.onCheckboxChecked}
                  size={16}
                  strokeWidth={3}
                />
              ) : null}
            </View>
          </Pressable>
        ) : null}
        <Pressable
          testID="card-toggle"
          role="button"
          aria-expanded={expanded}
          onPress={() => setExpanded((previous) => !previous)}
          style={[styles.header, hasCheckbox ? null : styles.headerAlone]}
        >
          <View style={styles.titleLine}>
            <View style={styles.titleRow}>
              <Text
                lineBreakStrategyIOS="hangul-word"
                style={[styles.title, { color: primaryText }]}
              >
                {title}
              </Text>
              <View
                testID="status-badge"
                style={[
                  styles.badge,
                  { backgroundColor: tokens[badge.background] },
                ]}
              >
                <StatusIcon
                  testID="status-icon"
                  color={tokens[badge.text]}
                  size={STATUS_ICON_SIZE}
                  strokeWidth={2.5}
                />
                <Text style={[styles.badgeText, { color: tokens[badge.text] }]}>
                  {t(`schedule.${cardStatus}`)}
                </Text>
              </View>
              <View
                testID="category-badge"
                style={[
                  styles.badge,
                  { backgroundColor: tokens[categoryBadge.background] },
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    { color: tokens[categoryBadge.text] },
                  ]}
                >
                  {t(`schedule.${category}`)}
                </Text>
              </View>
            </View>
            <View style={[styles.chevron, expanded && styles.chevronOpen]}>
              <ChevronDown color={secondaryText} size={20} />
            </View>
          </View>
          <Text
            testID="schedule-date"
            lineBreakStrategyIOS="hangul-word"
            style={[styles.date, { color: primaryText }]}
          >
            {formatDateRange(item.scheduledDate, item.scheduledEndDate, locale)}
          </Text>
        </Pressable>
      </View>
      {expanded && (
        <View
          testID="card-details"
          style={[styles.details, { borderTopColor: tokens.border }]}
        >
          {showDisease ? (
            <Text
              testID="card-disease"
              lineBreakStrategyIOS="hangul-word"
              style={[styles.disease, { color: primaryText }]}
            >
              {disease}
            </Text>
          ) : null}
          {DETAIL_SECTIONS.map(({ titleKey, field }) => (
            <View key={titleKey} style={styles.section}>
              <Text
                role="heading"
                aria-level={3}
                style={[styles.sectionTitle, { color: tokens.text }]}
              >
                {t(titleKey)}
              </Text>
              <Text
                lineBreakStrategyIOS="hangul-word"
                style={[styles.sectionBody, { color: secondaryText }]}
              >
                {lt(vaccination[field])}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/** 상태 배지 아이콘 크기(pt). 배지 글자(12pt)와 같은 높이다 */
const STATUS_ICON_SIZE = 12;

/** 이름 줄 높이(pt). 체크박스 상자와 펼침 화살표를 이 줄 가운데에 맞춘다 */
const TITLE_LINE_HEIGHT = 22;

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.md,
  },
  headerRow: { flexDirection: "row", alignItems: "flex-start" },
  // 48×48 터치 영역. 안의 22pt 상자가 이름 줄(헤더 padding lg + 줄 높이 22) 가운데에 오도록 위 여백을 xs만 둔다
  checkbox: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
    marginTop: SPACING.xs,
    marginLeft: SPACING.xs,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderRadius: RADIUS.sm / 2,
  },
  // 헤더 토글: 이름 줄(이름·배지 + 펼침 화살표) 아래에 날짜 줄. 날짜 줄은 화살표 아래까지 폭을 다 쓴다 —
  // 360dp 폭에서도 "2026년 10월 30일 ~ 2027년 10월 30일"(14pt)이 한 줄에 들어간다
  header: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    gap: SPACING.sm,
    paddingVertical: SPACING.lg,
    paddingRight: SPACING.lg,
    paddingLeft: SPACING.xs,
  },
  // 체크박스가 없는 지난 카드(U-34): 헤더가 카드 왼쪽 끝에서 시작하므로 다른 변과 같은 여백을 둔다
  headerAlone: { paddingLeft: SPACING.lg },
  titleLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.md,
  },
  titleRow: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: SPACING.sm,
    rowGap: SPACING.xs,
  },
  // maxWidth: 줄보다 긴 이름(영어 "(Diphtheria/Tetanus/Pertussis)")이 화살표 쪽으로 넘치지 않고 줄 안에서 끊긴다
  title: {
    fontSize: FONT_SIZE.md,
    lineHeight: TITLE_LINE_HEIGHT,
    fontWeight: "600",
    flexShrink: 1,
    maxWidth: "100%",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
  },
  badgeText: { fontSize: FONT_SIZE.xs, fontWeight: "600" },
  date: { fontSize: FONT_SIZE.sm, lineHeight: 20 },
  chevron: { height: TITLE_LINE_HEIGHT, justifyContent: "center" },
  chevronOpen: { transform: [{ rotate: "180deg" }] },
  details: {
    gap: SPACING.md,
    borderTopWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
  },
  disease: { fontSize: FONT_SIZE.sm, lineHeight: 20, fontWeight: "600" },
  section: { gap: SPACING.xs },
  sectionTitle: { fontSize: FONT_SIZE.sm, fontWeight: "600" },
  sectionBody: { fontSize: FONT_SIZE.sm, lineHeight: 22 },
});
