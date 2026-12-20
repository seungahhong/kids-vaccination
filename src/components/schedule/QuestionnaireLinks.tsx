import { ClipboardList } from "lucide-react-native";
import type { ReactElement } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { withPressFeedback } from "@/components/common/pressFeedback";
import { useI18n } from "@/contexts/I18nContext";
import { useQuestionnaires } from "@/contexts/QuestionnairesContext";
import { useTheme } from "@/contexts/ThemeContext";
import { formatMessage } from "@/i18n/translate";
import {
  answeredCount,
  questionnairesFor,
  totalCount,
} from "@/lib/questionnaires";
import { FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from "@/theme/tokens";
import type { ChildId, ScheduleItem } from "@/types";

// 일정 카드 펼친 상세의 문진표 진입 버튼(2026-12-13). 그 일정 회차에 붙은 문진표마다 버튼 하나
// (questionnaire-open-{formId}: 문진표 제목 / "문진표 작성 · 12/39")다. 학생 건강검진 카드는 문진표 + 구강검진 문진표 두 개다.
// 접근 이름은 보이는 글자 그대로다(aria-label을 따로 달지 않는다, WCAG 2.5.3). 붙은 문진표가 없으면 아무것도 그리지 않는다.
// 색은 onPrimarySoft on primarySoft(CONTRAST_PAIRS 등록 쌍)다.

export type QuestionnaireLinksProps = {
  readonly item: ScheduleItem;
  readonly childId: ChildId;
  readonly onOpen: (formId: string) => void;
};

export function QuestionnaireLinks({
  item,
  childId,
  onOpen,
}: QuestionnaireLinksProps): ReactElement | null {
  const { t, lt } = useI18n();
  const { tokens } = useTheme();
  const { answersFor } = useQuestionnaires();
  const forms = questionnairesFor(item.vaccination.id, item.dose.doseNumber);
  if (forms.length === 0) return null;

  return (
    <View testID="card-questionnaires" style={styles.list}>
      {forms.map((form) => {
        const progress = formatMessage(t("questionnaire.cardProgress"), {
          answered: answeredCount(form, answersFor(childId, form.id)),
          total: totalCount(form),
        });
        return (
          <Pressable
            key={form.id}
            testID={`questionnaire-open-${form.id}`}
            role="button"
            onPress={() => onOpen(form.id)}
            style={withPressFeedback([
              styles.button,
              { backgroundColor: tokens.primarySoft },
            ])}
          >
            <ClipboardList color={tokens.onPrimarySoft} size={22} />
            <View style={styles.texts}>
              <Text
                lineBreakStrategyIOS="hangul-word"
                style={[styles.title, { color: tokens.onPrimarySoft }]}
              >
                {lt(form.title)}
              </Text>
              <Text style={[styles.action, { color: tokens.onPrimarySoft }]}>
                {`${t("questionnaire.open")} · ${progress}`}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: SPACING.sm },
  button: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  texts: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: FONT_SIZE.md, fontWeight: "700" },
  action: { fontSize: FONT_SIZE.sm },
});
