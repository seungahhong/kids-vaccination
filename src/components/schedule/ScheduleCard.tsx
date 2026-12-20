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

import { withPressFeedback } from "@/components/common/pressFeedback";
import { QuestionnaireLinks } from "@/components/schedule/QuestionnaireLinks";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useToggleKeys } from "@/hooks/useToggleKeys";
import type { TranslationKey } from "@/i18n/types";
import { formatDateRangeParts, formatItemTitle } from "@/lib/format";
import { canToggleCompleted, kindOf } from "@/lib/schedule";
import {
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SOFT_SHADOW,
  SPACING,
  type ThemeTokenKey,
} from "@/theme/tokens";
import type {
  ChildId,
  ScheduleItem,
  ScheduleItemId,
  ScheduleKind,
  ScheduleStatus,
  VaccinationCategory,
} from "@/types";

// 일정 카드(FR-06, 설계서 §5.8·§10.10, 사용자 결정 U-02). 원본처럼 카드 헤더만 토글 버튼이고, 그 왼쪽에 완료 체크박스가 있다(FR-14):
//   컨테이너 View schedule-card-{vaccinationId}-{doseNumber}(role 없음)
//   ├─ 헤더 줄 View
//   │   ├─ (지난 카드에는 없음, U-34) Pressable complete-checkbox(role="checkbox", aria-checked, 이름 "{이름+회차}: 접종 완료") — 48×48 터치 영역
//   │   └─ Pressable card-toggle(role="button", aria-expanded): 이름+회차(+ 펼침 화살표) / status-badge(status-icon + 글자) · category-badge / schedule-date
//   └─ (펼쳤을 때만) 형제 View card-details: (이름과 다를 때) 질병 card-disease + 소제목 3개(role="heading", aria-level 3) + 본문
//       + (검진 회차에 문진표가 붙어 있고 화면이 questionnaire 연결을 주면) 문진표 진입 버튼 card-questionnaires(QuestionnaireLinks, 2026-12-13)
// 접힌 카드는 훑어보기용 3줄(이름 / 배지 / 날짜)이다(U-35, 2026-11-29 모바일 가독성 리서치 → 2026-12-05 모바일 검증 L-2에서 배지를 자기 줄로).
// - 상태는 카드마다 한 번만 보여 준다: 색 점(status-dot)을 없애고 status-badge가 색 + 아이콘 + 짧은 글자로 말한다
//   (색만으로 구분하지 않음, WCAG 1.4.1. 아이콘만 두지 않고 글자를 남김). 아이콘 색은 배지 글자색이라 대비 등록 쌍 그대로다.
// - 질병은 펼친 상세의 첫 줄로 옮겼다. 접종 이름과 글자가 같으면(B형간염 · 수두 등) 반복이라 두지 않는다.
// - 이름 18 · 날짜 16 · 배지 14pt다(2026-12-05 모바일 검증 T-2·T-5와 사용자 결정. 그 전 16 · 14 · 12, 처음엔 14 · 12 · 12).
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
// 제목은 formatItemTitle(item, locale)이다: 접종은 로케일별 회차 표기(U-07, AD-28), 검진은 차수 또는 학년.
// 색은 CONTRAST_PAIRS 등록 쌍만 쓴다: 지남 카드(surfaceMuted) 글자는 textPast, 그 밖의 카드(surface)는 text/textSecondary,
// 상세 소제목은 text(surface·surfaceMuted 둘 다 등록), 배지는 badge*Text on badge*Background.
// category-badge는 분류(필수 = 국가예방접종, 선택 = 기타예방접종, U-15)다. 회차 category가 있으면 그것이(수두 2차),
// 없으면 백신 category다. 상태·완료와 무관하게 지남 카드에서도 같은 색이다.
// 검진 카드(2026-12-10)는 category-badge 대신 종류 배지 kind-badge(건강검진·구강검진, badgeCheckup*)를 둔다.
// 검진에는 질병·부작용이 없어 상세는 "자세히"(설명 + 상세 설명)와 "참고"(검진 기간 규칙·근거)뿐이다.
// "곧 접종"·"접종 완료" 글자는 검진이면 "곧 검진"·"검진 완료"다(STATUS_LABEL_KEYS·MARK_COMPLETED_KEYS).
// 모양(2026-12-05 아기자기 UI): 모서리 lg(20) · 옅은 테두리 + 은은한 그림자(SOFT_SHADOW, 옅은 지난·완료 카드는 그림자 없이 가라앉힘) ·
// 둥근 체크박스(모서리 7). 줄 구성·크기·여백은 그대로다.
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
  /**
   * 문진표 진입(2026-12-13): 이 아이의 답 진행률을 보여 주고, 버튼을 누르면 onOpen(문진표 id)을 부른다.
   * 없으면 문진표 버튼을 그리지 않는다
   */
  readonly questionnaire?: {
    readonly childId: ChildId;
    readonly onOpen: (formId: string, item: ScheduleItem) => void;
  };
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

/** 상태 배지 글자. 검진은 "곧 접종"·"접종 완료" 대신 검진 문구다 */
const STATUS_LABEL_KEYS = {
  vaccine: {
    past: "schedule.past",
    soon: "schedule.soon",
    upcoming: "schedule.upcoming",
    completed: "schedule.completed",
  },
  checkup: {
    past: "schedule.past",
    soon: "schedule.soonCheckup",
    upcoming: "schedule.upcoming",
    completed: "schedule.completedCheckup",
  },
} as const satisfies Readonly<
  Record<string, Readonly<Record<CardStatus, TranslationKey>>>
>;

/** 체크박스 접근 이름 뒤쪽("{제목}: 접종 완료") */
const MARK_COMPLETED_KEYS = {
  vaccine: "schedule.markCompleted",
  checkup: "schedule.markCheckupCompleted",
} as const satisfies Readonly<Record<string, TranslationKey>>;

/** 검진 종류 배지 글자 */
const KIND_BADGE_KEYS = {
  checkup: "schedule.checkup",
  dental: "schedule.dental",
} as const satisfies Readonly<
  Record<Exclude<ScheduleKind, "vaccination">, TranslationKey>
>;

export function ScheduleCard({
  item,
  completed,
  onToggleCompleted,
  registerCheckbox,
  onCheckboxLayout,
  questionnaire,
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
  const kind = kindOf(item);
  const textKind = kind === "vaccination" ? "vaccine" : "checkup";
  const category = dose.category ?? vaccination.category;
  const categoryBadge = CATEGORY_BADGE_TOKENS[category];
  const name = lt(vaccination.name);
  const title = formatItemTitle(item, locale);
  // 접종 이름과 같은 질병 이름은 반복이라 상세에 두지 않는다(U-35). 검진에는 질병이 없다
  const disease =
    vaccination.disease === undefined ? undefined : lt(vaccination.disease);
  const showDisease = disease !== undefined && disease !== name;
  // 펼침 상세(화면 순서). 검진은 부작용 대신 상세 설명을 "자세히"에 이어 붙인다
  const details: readonly { titleKey: TranslationKey; body: string }[] = [
    {
      titleKey: "schedule.detail",
      body:
        kind === "vaccination"
          ? lt(vaccination.description)
          : `${lt(vaccination.description)} ${lt(vaccination.detailedDescription)}`,
    },
    ...(vaccination.sideEffects === undefined
      ? []
      : [
          {
            titleKey: "schedule.sideEffects" as const,
            body: lt(vaccination.sideEffects),
          },
        ]),
    { titleKey: "schedule.notes", body: lt(vaccination.notes) },
  ];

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
          shadowColor: tokens.shadow,
        },
        muted ? null : SOFT_SHADOW,
      ]}
    >
      <View style={styles.headerRow}>
        {hasCheckbox ? (
          <Pressable
            ref={checkboxRef}
            testID="complete-checkbox"
            role="checkbox"
            aria-checked={completed}
            aria-label={`${title}: ${t(MARK_COMPLETED_KEYS[textKind])}`}
            onPress={toggleCompleted}
            onLayout={() => onCheckboxLayout?.(id)}
            {...checkboxKeys}
            style={withPressFeedback(styles.checkbox)}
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
                  size={18}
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
          style={withPressFeedback([
            styles.header,
            hasCheckbox ? null : styles.headerAlone,
          ])}
        >
          <View style={styles.titleLine}>
            <Text
              lineBreakStrategyIOS="hangul-word"
              style={[styles.title, { color: primaryText }]}
            >
              {title}
            </Text>
            <View style={[styles.chevron, expanded && styles.chevronOpen]}>
              <ChevronDown color={secondaryText} size={22} />
            </View>
          </View>
          <View style={styles.badgeRow}>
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
                {t(STATUS_LABEL_KEYS[textKind][cardStatus])}
              </Text>
            </View>
            {kind === "vaccination" ? (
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
            ) : (
              <View
                testID="kind-badge"
                style={[
                  styles.badge,
                  { backgroundColor: tokens.badgeCheckupBackground },
                ]}
              >
                <Text
                  style={[styles.badgeText, { color: tokens.badgeCheckupText }]}
                >
                  {t(KIND_BADGE_KEYS[kind])}
                </Text>
              </View>
            )}
          </View>
          <View testID="schedule-date" style={styles.dateRow}>
            {formatDateRangeParts(
              item.scheduledDate,
              item.scheduledEndDate,
              locale
            ).map((part) => (
              <Text key={part} style={[styles.date, { color: primaryText }]}>
                {part}
              </Text>
            ))}
          </View>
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
          {details.map(({ titleKey, body }) => (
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
                {body}
              </Text>
            </View>
          ))}
          {questionnaire === undefined ? null : (
            <QuestionnaireLinks
              item={item}
              childId={questionnaire.childId}
              onOpen={(formId) => questionnaire.onOpen(formId, item)}
            />
          )}
        </View>
      )}
    </View>
  );
}

/** 배지 글자·상태 아이콘 크기(pt). 카드의 유일한 상태 신호라 캡션(13)보다 한 단계 크게 둔다(2026-12-05 모바일 검증 T-5) */
const BADGE_TEXT_SIZE = 14;
const STATUS_ICON_SIZE = 15;

/** 접종 이름 글자 크기와 줄 높이(pt). 체크박스 상자를 이 줄 가운데에 맞춘다 */
const TITLE_SIZE = 18;
const TITLE_LINE_HEIGHT = 26;

/** 헤더 토글 위아래 여백(pt) */
const HEADER_PADDING = SPACING.lg;

/** 체크박스 상자 한 변(pt). 22 → 26(2026-12-05 모바일 검증 B-3: 화면의 주 동작인데 작아 보였다) */
const CHECKBOX_BOX_SIZE = 26;

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    marginBottom: SPACING.md,
  },
  headerRow: { flexDirection: "row", alignItems: "stretch" },
  // 체크박스 터치 영역: 폭 48, 높이는 헤더 전체(alignSelf stretch, 최소 48). 카드 왼쪽 띠 어디를 눌러도 체크되고 죽은 영역이 없다.
  // 상자는 이름 줄 가운데에 오도록 위 여백을 준다(헤더 위 여백 + 줄 높이/2 − 상자/2)
  checkbox: {
    width: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    paddingTop: HEADER_PADDING + (TITLE_LINE_HEIGHT - CHECKBOX_BOX_SIZE) / 2,
    marginLeft: SPACING.xs,
  },
  checkboxBox: {
    width: CHECKBOX_BOX_SIZE,
    height: CHECKBOX_BOX_SIZE,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderRadius: 8,
  },
  // 헤더 토글: 이름 줄(이름 + 펼침 화살표) → 배지 줄 → 날짜 줄(2026-12-05 모바일 검증 L-2). 배지를 이름 옆에 두면 좁은 폭에서
  // 배지 하나만 다음 줄로 떨어져 카드 높이가 들쭉날쭉했다. 날짜는 두 날짜 사이("~" 뒤)에서만 줄을 바꾼다(formatDateRangeParts, L-3)
  header: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    gap: SPACING.sm,
    paddingVertical: HEADER_PADDING,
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
  // 줄보다 긴 이름(영어 "(Diphtheria/Tetanus/Pertussis)")도 화살표 쪽으로 넘치지 않고 줄 안에서 끊긴다.
  // 웹 flex 항목은 기본 최소 폭이 가장 긴 단어라 minWidth 0이 있어야 줄어들어 끊긴다(2026-12-10 브라우저 확인: 320px 영어에서
  // DTaP 제목이 카드 밖으로 넘치고 펼침 화살표가 화면 밖으로 밀렸다)
  title: {
    flex: 1,
    minWidth: 0,
    fontSize: TITLE_SIZE,
    lineHeight: TITLE_LINE_HEIGHT,
    fontWeight: "700",
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: SPACING.sm,
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  badgeText: { fontSize: BADGE_TEXT_SIZE, lineHeight: 20, fontWeight: "700" },
  // 기간은 조각(시작일 " ~ " / 끝날)마다 Text 하나다. 줄이 모자라면 끝날 조각이 통째로 다음 줄로 간다(L-3)
  dateRow: { flexDirection: "row", flexWrap: "wrap" },
  date: { flexShrink: 1, fontSize: FONT_SIZE.sm, lineHeight: 23 },
  // 높이를 고정하지 않는다(minHeight): OS 큰 글자에서 이름 줄이 커져도 화살표 칸이 따라간다(T-9)
  chevron: { minHeight: TITLE_LINE_HEIGHT, justifyContent: "center" },
  chevronOpen: { transform: [{ rotate: "180deg" }] },
  details: {
    gap: SPACING.md,
    borderTopWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
  },
  // 펼친 상세는 앱의 유일한 문단 글이라 본문 크기(17/26)로 읽힌다(T-3). 소제목은 같은 크기의 굵은 글자(text)다
  disease: { fontSize: FONT_SIZE.md, lineHeight: 26, fontWeight: "600" },
  section: { gap: SPACING.xs },
  sectionTitle: { fontSize: FONT_SIZE.md, lineHeight: 24, fontWeight: "700" },
  sectionBody: { fontSize: FONT_SIZE.md, lineHeight: 26 },
});
