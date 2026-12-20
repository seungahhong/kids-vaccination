import { Circle, CircleDot } from "lucide-react-native";
import type { ReactElement } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  type TextInputProps,
  View,
} from "react-native";

import { withPressFeedback } from "@/components/common/pressFeedback";
import { AnswerTextInput } from "@/components/questionnaire/QuestionnaireInputs";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useRovingFocus } from "@/hooks/useRovingFocus";
import type { TranslationKey } from "@/i18n/types";
import { isoDateToDate } from "@/lib/date";
import { formatDisplayDate } from "@/lib/format";
import { respondentValue } from "@/lib/questionnaireAnswers";
import { FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from "@/theme/tokens";
import type {
  Child,
  ChildSex,
  EditableRespondentFieldKey,
  QuestionnaireEntry,
  RespondentField,
  RespondentFieldKey,
} from "@/types";

// 문진표 인적사항 칸(2026-12-13). 서식 머리의 칸을 서식 순서(respondentFields)대로 보여 준다. 칸 이름은 key로 번역한다
// (데이터의 label은 인쇄용 한국어 원문).
//   childName·childBirthdate: 아이 정보로 채운 읽기 전용 글자(questionnaire-field-{key})
//   residentNumber: 입력 칸 없이 안내 문장(questionnaire-resident-note). 앱은 주민등록번호를 받지도 저장하지도 않는다.
//     서식 원문 칸 이름이 "보호자 주민등록번호"(영유아 건강검진 1차)면 "보호자 주민등록번호"로 보여 아이 번호로 착각하지 않게 한다.
//     그 밖의 서식은 원문처럼 "주민등록번호"다(수검자 = 아이 칸 옆)
//   childSex: 남/여 radiogroup(questionnaire-sex-{male|female})
//   나머지: 입력 칸(questionnaire-field-{key}, 선택 입력). 보이는 라벨과 같은 접근 이름(WCAG 2.5.3)
// 색은 CONTRAST_PAIRS 등록 쌍: 라벨·값 text on surface, 안내 textSecondary on surface, 성별 보기 onPrimary/primary · chipText/chipBackground.

/** 칸 이름 번역 키 */
const FIELD_LABEL_KEYS = {
  childName: "questionnaire.fieldChildName",
  childBirthdate: "questionnaire.fieldChildBirthdate",
  childSex: "questionnaire.fieldChildSex",
  residentNumber: "questionnaire.fieldResidentNumber",
  guardianName: "questionnaire.fieldGuardianName",
  relationship: "questionnaire.fieldRelationship",
  guardianPhone: "questionnaire.fieldGuardianPhone",
  email: "questionnaire.fieldEmail",
  schoolName: "questionnaire.fieldSchoolName",
  gradeClassNumber: "questionnaire.fieldGradeClassNumber",
  respondentInfo: "questionnaire.fieldRespondentInfo",
} as const satisfies Readonly<Record<RespondentFieldKey, TranslationKey>>;

/** 칸 이름 번역 키. 주민등록번호는 서식 원문 칸 이름이 보호자의 것이라고 밝힐 때만 보호자 이름표를 쓴다 */
function fieldLabelKey(field: RespondentField): TranslationKey {
  if (field.key === "residentNumber" && field.label.includes("보호자")) {
    return "questionnaire.fieldGuardianResidentNumber";
  }
  return FIELD_LABEL_KEYS[field.key];
}

/** 입력 칸별 키보드 */
const KEYBOARD: Partial<
  Record<
    EditableRespondentFieldKey,
    Pick<TextInputProps, "keyboardType" | "inputMode" | "autoCapitalize">
  >
> = {
  guardianPhone: { keyboardType: "phone-pad", inputMode: "tel" },
  email: {
    keyboardType: "email-address",
    inputMode: "email",
    autoCapitalize: "none",
  },
};

const SEXES: readonly ChildSex[] = ["male", "female"];
const SEX_LABEL_KEYS = {
  male: "questionnaire.sexMale",
  female: "questionnaire.sexFemale",
} as const satisfies Readonly<Record<ChildSex, TranslationKey>>;

export type RespondentSectionProps = {
  readonly fields: readonly RespondentField[];
  readonly entry: QuestionnaireEntry | null;
  readonly child: Pick<Child, "name" | "birthdate">;
  readonly onChange: (key: EditableRespondentFieldKey, value: string) => void;
};

export function RespondentSection({
  fields,
  entry,
  child,
  onChange,
}: RespondentSectionProps): ReactElement {
  const { t, locale } = useI18n();
  const { tokens } = useTheme();

  return (
    <View
      testID="questionnaire-respondent"
      style={[
        styles.card,
        { backgroundColor: tokens.surface, borderColor: tokens.border },
      ]}
    >
      {fields.map((field) => {
        const { key } = field;
        const label = t(fieldLabelKey(field));
        switch (key) {
          case "childName":
          case "childBirthdate": {
            const value =
              key === "childBirthdate"
                ? formatDisplayDate(isoDateToDate(child.birthdate), locale)
                : (child.name ?? t("questionnaire.noChildName"));
            return (
              <View
                key={key}
                testID={`questionnaire-field-${key}`}
                style={styles.field}
              >
                <Text style={[styles.label, { color: tokens.text }]}>
                  {label}
                </Text>
                <Text style={[styles.value, { color: tokens.text }]}>
                  {value}
                </Text>
              </View>
            );
          }
          case "residentNumber":
            return (
              <View key={key} style={styles.field}>
                <Text style={[styles.label, { color: tokens.text }]}>
                  {label}
                </Text>
                <Text
                  testID="questionnaire-resident-note"
                  style={[styles.note, { color: tokens.textSecondary }]}
                >
                  {t("questionnaire.residentNumberNote")}
                </Text>
              </View>
            );
          case "childSex":
            return (
              <View key={key} style={styles.field}>
                <Text style={[styles.label, { color: tokens.text }]}>
                  {label}
                </Text>
                <SexSelector
                  label={label}
                  value={respondentValue(entry, "childSex")}
                  onChange={(next) => onChange("childSex", next)}
                />
              </View>
            );
          default:
            return (
              <View key={key} style={styles.field}>
                <Text style={[styles.label, { color: tokens.text }]}>
                  {label}
                </Text>
                <AnswerTextInput
                  testID={`questionnaire-field-${key}`}
                  aria-label={label}
                  value={respondentValue(entry, key)}
                  onChangeText={(text) => onChange(key, text)}
                  {...KEYBOARD[key]}
                />
              </View>
            );
        }
      })}
    </View>
  );
}

/** 아이 성별(남/여 radiogroup) */
function SexSelector({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (next: ChildSex) => void;
}): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const itemProps = useRovingFocus({
    values: SEXES,
    selected: SEXES.find((sex) => sex === value) ?? "male",
    onSelect: onChange,
  });

  return (
    <View role="radiogroup" aria-label={label} style={styles.sexes}>
      {SEXES.map((sex) => {
        const checked = sex === value;
        const color = checked ? tokens.onPrimary : tokens.chipText;
        const Icon = checked ? CircleDot : Circle;
        return (
          <Pressable
            key={sex}
            {...itemProps(sex)}
            testID={`questionnaire-sex-${sex}`}
            role="radio"
            aria-checked={checked}
            onPress={() => onChange(sex)}
            style={withPressFeedback([
              styles.sex,
              {
                backgroundColor: checked
                  ? tokens.primary
                  : tokens.chipBackground,
              },
            ])}
          >
            <Icon color={color} size={20} strokeWidth={2.5} />
            <Text style={[styles.sexLabel, { color }]}>
              {t(SEX_LABEL_KEYS[sex])}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.lg,
    padding: SPACING.lg,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
  },
  field: { gap: SPACING.xs },
  label: { fontSize: FONT_SIZE.sm, fontWeight: "700" },
  value: { fontSize: FONT_SIZE.md },
  note: { fontSize: FONT_SIZE.sm, lineHeight: 23 },
  sexes: { flexDirection: "row", gap: SPACING.sm },
  sex: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: SPACING.sm,
    borderRadius: RADIUS.full,
    paddingHorizontal: SPACING.md,
  },
  sexLabel: { fontSize: FONT_SIZE.md, fontWeight: "600" },
});
