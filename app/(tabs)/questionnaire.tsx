import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { type ReactElement, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Disclaimer } from "@/components/common/Disclaimer";
import { withPressFeedback } from "@/components/common/pressFeedback";
import { Screen } from "@/components/common/Screen";
import {
  ClearAllAction,
  ExportActions,
} from "@/components/questionnaire/QuestionnaireActions";
import { QuestionnaireItemCard } from "@/components/questionnaire/QuestionnaireItemCard";
import { RespondentSection } from "@/components/questionnaire/RespondentSection";
import { useChildren } from "@/contexts/ChildrenContext";
import { useI18n } from "@/contexts/I18nContext";
import { useQuestionnaires } from "@/contexts/QuestionnairesContext";
import { useTheme } from "@/contexts/ThemeContext";
import { requestTitleFocus } from "@/hooks/useScreenDocument";
import { useToday } from "@/hooks/useToday";
import { formatMessage } from "@/i18n/translate";
import { childLabel } from "@/lib/children";
import { isoDateToDate, toIsoDate } from "@/lib/date";
import { formatItemTitle } from "@/lib/format";
import { buildQuestionnaireDocument } from "@/lib/questionnaireDocument";
import {
  answeredCount,
  findQuestionnaire,
  totalCount,
} from "@/lib/questionnaires";
import { generateSchedule } from "@/lib/schedule";
import { SCHEDULE_ENTRIES } from "@/lib/vaccinationData";
import { FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from "@/theme/tokens";
import type {
  Child,
  IsoDate,
  Questionnaire,
  QuestionnaireItem,
  ScheduleItem,
} from "@/types";

// 문진표 화면(2026-12-13 사용자 요청: 건강검진·구강검진 문진표를 보여 주고 쉽게 설명하며, 앱에서 작성해 PDF로 출력·팩스로 보낸다).
// 탭 그룹 안의 숨은 화면이다(app/(tabs)/_layout.tsx의 tabBarButton null — 탭 바에 버튼이 없다). 검진 탭 카드 상세의 문진표 버튼이
// /questionnaire?form=<formId>&child=<childId>&dose=<회차>로 연다(dose는 부제의 일정 이름·회차용, 없거나 틀리면 그 서식이 붙는 첫 회차).
// 위에서 아래로: questionnaire-back("← 검진") → h1 문진표 제목(앱 언어) + 부제(아이 이름표 · 일정 이름+회차) → 소개 questionnaire-intro
// → (K-DST 차수) questionnaire-kdst → (학생 본인 작성 서식) questionnaire-student-note → 진행 questionnaire-progress("12 / 39 작성")
// → h2 "작성자 정보"(RespondentSection) → 구역마다 h2(제목 없는 구역은 "기본 문항", 이어진 제목 없는 구역은 한 제목 아래) + 문항 카드
// → h2 "출력·보내기"(ExportActions) → "모두 지우기"(ClearAllAction) → 면책 문구.
// 잘못된 form·child(지운 아이, 없는 서식)면 안내 questionnaire-not-found만 보인다(돌아가기 버튼은 그대로 위에 있다).
// 탭 화면은 언마운트되지 않으므로 다른 아이·서식으로 다시 열면 Screen contentKey로 스크롤 영역째 다시 마운트해 펼침·확인 state와
// 스크롤 위치를 처음(맨 위)으로 돌린다. 네이티브는 제목 포커스가 스크롤을 옮기지 않아, 그대로 두면 이전 서식의 스크롤 위치에서 열렸다.
// 돌아가기는 늘 검진 탭(/checkups)으로 간다: 탭 이동의 뒤로 가기(backBehavior firstRoute)는 홈으로 가서, 진입한 곳(검진)으로 돌아가려면 직접 간다.
// 답은 QuestionnairesContext 함수로만 바꾼다(저장소를 직접 만지지 않음). 주민등록번호는 받는 칸이 없다. 인쇄 문서는 항상 한국어 원문이다
// (buildQuestionnaireDocument). 웹 문서 제목은 Screen이 "문진표 · 앱 이름"으로 둔다.
export default function QuestionnaireScreen(): ReactElement {
  const params = useLocalSearchParams<{
    form?: string | string[];
    child?: string | string[];
    dose?: string | string[];
  }>();
  const formId = firstParam(params.form);
  const childId = firstParam(params.child);
  const dose = Number(firstParam(params.dose));
  const { children } = useChildren();
  const form = findQuestionnaire(formId);
  const child = children.find((candidate) => candidate.id === childId) ?? null;

  return (
    <Screen
      testID="screen-questionnaire"
      scroll
      contentKey={
        form === null || child === null ? "" : `${child.id}:${form.id}`
      }
    >
      <BackButton />
      {form === null || child === null ? (
        <NotFound />
      ) : (
        <QuestionnaireBody form={form} child={child} dose={dose} />
      )}
    </Screen>
  );
}

/** 쿼리 값 하나(배열이면 첫 값, 없으면 "") */
function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

/**
 * "← 검진": 검진 탭으로 돌아간다. 이 버튼이 있는 화면이 가려지므로 검진 화면 제목으로 포커스를 요청한다(웹).
 * "돌아가기"는 화살표의 대체 텍스트(role="img")로 둔다. 버튼에 aria-label("검진으로 돌아가기")을 달면 보이는 글자 "검진"이 이름의
 * 낱말로 들어 있지 않아 axe label-content-name-mismatch(WCAG 2.5.3)다. 그래서 접근 이름은 "돌아가기 검진"이다(SavedChildren과 같은 방식).
 */
function BackButton(): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const router = useRouter();

  return (
    <Pressable
      testID="questionnaire-back"
      role="button"
      onPress={() => {
        requestTitleFocus("screen-checkups");
        router.navigate("/checkups");
      }}
      style={withPressFeedback(styles.back)}
    >
      <View role="img" aria-label={t("questionnaire.backLabel")}>
        <ArrowLeft color={tokens.link} size={20} />
      </View>
      <Text style={[styles.backLabel, { color: tokens.link }]}>
        {t("questionnaire.back")}
      </Text>
    </Pressable>
  );
}

function NotFound(): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  return (
    <>
      <Text role="heading" style={[styles.title, { color: tokens.text }]}>
        {t("questionnaire.screenName")}
      </Text>
      <Text
        testID="questionnaire-not-found"
        style={[styles.body, { color: tokens.text }]}
      >
        {t("questionnaire.notFound")}
      </Text>
    </>
  );
}

/** 부제의 일정 회차: dose가 이 서식이 붙는 회차면 그것, 아니면 붙는 첫 회차(일정 순서) */
function scheduleItemFor(
  form: Questionnaire,
  birthdate: IsoDate,
  dose: number,
  todayKey: IsoDate
): ScheduleItem | null {
  const entryIds = new Set(form.appliesTo.map((target) => target.entryId));
  const items = generateSchedule(
    isoDateToDate(birthdate),
    SCHEDULE_ENTRIES.filter((entry) => entryIds.has(entry.id)),
    isoDateToDate(todayKey)
  ).filter((item) =>
    form.appliesTo.some(
      (target) =>
        target.entryId === item.vaccination.id &&
        target.doseNumbers.includes(item.dose.doseNumber)
    )
  );
  return (
    items.find((item) => item.dose.doseNumber === dose) ?? items[0] ?? null
  );
}

/** 화면에 보일 구역 묶음: 제목 없는 구역이 이어지면 "기본 문항" 한 제목 아래로 모은다 */
type SectionGroup = {
  readonly key: string;
  /** null = 제목 없는 구역("기본 문항") */
  readonly title: Questionnaire["sections"][number]["title"];
  readonly items: readonly QuestionnaireItem[];
};

function groupSections(form: Questionnaire): readonly SectionGroup[] {
  const groups: SectionGroup[] = [];
  for (const section of form.sections) {
    const previous = groups.at(-1);
    if (section.title === null && previous?.title === null) {
      groups[groups.length - 1] = {
        ...previous,
        items: [...previous.items, ...section.items],
      };
    } else {
      groups.push({
        key: section.id,
        title: section.title,
        items: section.items,
      });
    }
  }
  return groups;
}

function QuestionnaireBody({
  form,
  child,
  dose,
}: {
  readonly form: Questionnaire;
  readonly child: Child;
  readonly dose: number;
}): ReactElement {
  const { t, lt, locale } = useI18n();
  const { tokens } = useTheme();
  const { answersFor, setAnswer, setRespondentField, clearForm } =
    useQuestionnaires();
  const todayKey = toIsoDate(useToday());
  const entry = answersFor(child.id, form.id);
  const scheduleItem = useMemo(
    () => scheduleItemFor(form, child.birthdate, dose, todayKey),
    [form, child.birthdate, dose, todayKey]
  );
  const groups = useMemo(() => groupSections(form), [form]);
  const title = lt(form.title);
  const subtitle =
    scheduleItem === null
      ? childLabel(child)
      : `${childLabel(child)} · ${formatItemTitle(scheduleItem, locale)}`;
  const progress = formatMessage(t("questionnaire.progress"), {
    answered: answeredCount(form, entry),
    total: totalCount(form),
  });

  return (
    <>
      <Text role="heading" style={[styles.title, { color: tokens.text }]}>
        {title}
      </Text>
      <Text
        testID="questionnaire-subtitle"
        style={[styles.subtitle, { color: tokens.textSecondary }]}
      >
        {subtitle}
      </Text>
      <View testID="questionnaire-intro" style={styles.intro}>
        <Text
          lineBreakStrategyIOS="hangul-word"
          style={[styles.body, { color: tokens.text }]}
        >
          {lt(form.intro)}
        </Text>
        <Text style={[styles.body, { color: tokens.textSecondary }]}>
          {t("questionnaire.storedOnDevice")}
        </Text>
      </View>
      {form.includesKdst ? (
        <Notice testID="questionnaire-kdst">{t("questionnaire.kdst")}</Notice>
      ) : null}
      {form.respondent === "student" ? (
        <Notice testID="questionnaire-student-note">
          {t("questionnaire.studentNote")}
        </Notice>
      ) : null}
      <Text
        testID="questionnaire-progress"
        style={[styles.progress, { color: tokens.text }]}
      >
        {progress}
      </Text>
      <SectionTitle>{t("questionnaire.respondentTitle")}</SectionTitle>
      <RespondentSection
        fields={form.respondentFields}
        entry={entry}
        child={child}
        onChange={(key, value) =>
          setRespondentField(child.id, form.id, key, value)
        }
      />
      {groups.map((group) => (
        <View key={group.key} testID={`questionnaire-section-${group.key}`}>
          <SectionTitle>
            {group.title === null
              ? t("questionnaire.generalSection")
              : lt(group.title)}
          </SectionTitle>
          {group.items.map((item) => (
            <QuestionnaireItemCard
              key={item.id}
              item={item}
              answer={entry?.answers[item.id]}
              child={child}
              onChange={(answer) =>
                setAnswer(child.id, form.id, item.id, answer)
              }
            />
          ))}
        </View>
      ))}
      <SectionTitle>{t("questionnaire.exportTitle")}</SectionTitle>
      <ExportActions
        title={title}
        buildDocument={() =>
          buildQuestionnaireDocument({ form, entry, child, today: todayKey })
        }
      />
      <View style={styles.clearAll}>
        <ClearAllAction onConfirm={() => clearForm(child.id, form.id)} />
      </View>
      <Disclaimer />
    </>
  );
}

/** 구역 제목(role=heading + aria-level 2 → 웹 <h2>) */
function SectionTitle({ children }: { readonly children: string }) {
  const { tokens } = useTheme();
  return (
    <Text
      role="heading"
      aria-level={2}
      style={[styles.sectionTitle, { color: tokens.text }]}
    >
      {children}
    </Text>
  );
}

/** 안내 상자(K-DST·학생 본인 작성): onPrimarySoft on primarySoft(CONTRAST_PAIRS 등록 쌍) */
function Notice({
  testID,
  children,
}: {
  readonly testID: string;
  readonly children: string;
}): ReactElement {
  const { tokens } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.notice, { backgroundColor: tokens.primarySoft }]}
    >
      <Text
        lineBreakStrategyIOS="hangul-word"
        style={[styles.body, { color: tokens.onPrimarySoft }]}
      >
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  back: {
    alignSelf: "flex-start",
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    paddingRight: SPACING.md,
    marginBottom: SPACING.sm,
  },
  backLabel: { fontSize: FONT_SIZE.md, fontWeight: "700" },
  title: { fontSize: FONT_SIZE.xl, fontWeight: "800" },
  subtitle: { fontSize: FONT_SIZE.sm, marginTop: SPACING.xs },
  intro: { gap: SPACING.xs, marginTop: SPACING.lg },
  body: { fontSize: FONT_SIZE.md, lineHeight: 26 },
  notice: {
    marginTop: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
  },
  progress: {
    marginTop: SPACING.lg,
    fontSize: FONT_SIZE.md,
    fontWeight: "700",
  },
  sectionTitle: {
    fontSize: FONT_SIZE.lg,
    fontWeight: "800",
    marginTop: SPACING.xl,
    marginBottom: SPACING.md,
  },
  clearAll: { marginTop: SPACING.xl },
});
