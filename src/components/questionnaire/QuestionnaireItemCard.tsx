import { ChevronDown, Eraser, Lightbulb } from "lucide-react-native";
import { type ReactElement, useRef, useState } from "react";
import {
  type HostInstance,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { LanguageText } from "@/components/common/LanguageText";
import { moveFocus } from "@/components/common/moveFocus";
import { withPressFeedback } from "@/components/common/pressFeedback";
import {
  type AnswerChange,
  ChoiceInput,
  DateAnswer,
  GridAnswer,
  NumberAnswer,
  TextAnswer,
} from "@/components/questionnaire/QuestionnaireInputs";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { isoDateToDate } from "@/lib/date";
import { formatDisplayDate } from "@/lib/format";
import { FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from "@/theme/tokens";
import type {
  Child,
  Locale,
  QuestionnaireAnswer,
  QuestionnaireItem,
} from "@/types";

// 문진표 문항 카드(2026-12-13). 위에서 아래로:
//   questionnaire-item-{문항 id}(surface 카드)
//   ├─ 번호 + 문항(앱 언어)
//   ├─ (앱 언어가 ko가 아니면) questionnaire-item-original: "한국어 원문: …" — 병원에 내는 종이 서식과 맞춰 보게 한다
//   ├─ (note가 있으면) 서식의 조건·각주
//   ├─ questionnaire-help-toggle(role="button", aria-expanded) "쉬운 설명" → 펼치면 questionnaire-help
//   ├─ 입력(QuestionnaireInputs). 아이 정보로 채우는 문항(prefill)은 입력 대신 읽기 전용 값(questionnaire-item-prefilled)
//   └─ (답이 있으면) questionnaire-item-clear "답 지우기"
// 쉬운 설명은 훑어보는 화면에 글자를 더하지 않는 규칙(U-35~U-37)대로 펼침 뒤에 둔다. 펼침 state는 카드마다 독립이다.
// 접근성:
// - 한국어 원문은 LanguageText(웹 lang="ko-KR", iOS accessibilityLanguage)로 감싸 화면 낭독기가 한국어 음성으로 읽는다(WCAG 3.1.2).
// - 쉬운 설명·답 지우기 버튼은 카드마다 같은 글자라, 접근 이름을 "보이는 글자: 번호. 문항"으로 둔다. 버튼 목록에서도 어느 문항의
//   버튼인지 알 수 있고(WCAG 2.4.6), 보이는 글자가 이름 앞에 있어 label-content-name-mismatch(WCAG 2.5.3)에 걸리지 않는다.
// - 답 지우기는 누르면 사라지는 버튼이라, 지우기 전에 같은 카드의 쉬운 설명 토글로 포커스를 옮긴다(WCAG 2.4.3). 토글은 이미 있는
//   요소라 네이티브도 onLayout을 기다리지 않고 바로 옮긴다(V-01은 새로 마운트되는 대상의 규칙).
// 색은 CONTRAST_PAIRS 등록 쌍만 쓴다: 문항 text on surface, 원문·각주·답 지우기 textSecondary on surface,
// 쉬운 설명 토글 chipText on chipBackground, 펼친 설명 onPrimarySoft on primarySoft.

export type QuestionnaireItemCardProps = {
  readonly item: QuestionnaireItem;
  readonly answer: QuestionnaireAnswer | undefined;
  /** 아이 정보로 채우는 문항(prefill)에 쓴다 */
  readonly child: Pick<Child, "name" | "birthdate">;
  readonly onChange: AnswerChange;
};

/** 문항의 접근 이름: 번호가 있으면 "번호. 문항" */
export function questionnaireItemLabel(
  item: Pick<QuestionnaireItem, "number">,
  text: string
): string {
  return item.number === "" ? text : `${item.number}. ${text}`;
}

/** 아이 정보로 채우는 문항의 표시 값. 이름이 없으면 null */
function prefilledValue(
  item: QuestionnaireItem,
  child: Pick<Child, "name" | "birthdate">,
  locale: Locale
): string | null {
  if (item.prefill === "childBirthdate") {
    return formatDisplayDate(isoDateToDate(child.birthdate), locale);
  }
  return child.name ?? null;
}

export function QuestionnaireItemCard({
  item,
  answer,
  child,
  onChange,
}: QuestionnaireItemCardProps): ReactElement {
  const { t, lt, locale } = useI18n();
  const { tokens } = useTheme();
  const [helpOpen, setHelpOpen] = useState(false);
  const helpToggleRef = useRef<HostInstance>(null);
  const text = lt(item.text);
  const label = questionnaireItemLabel(item, text);

  return (
    <View
      testID={`questionnaire-item-${item.id}`}
      style={[
        styles.card,
        { backgroundColor: tokens.surface, borderColor: tokens.border },
      ]}
    >
      <Text
        lineBreakStrategyIOS="hangul-word"
        style={[styles.question, { color: tokens.text }]}
      >
        {label}
      </Text>
      {locale === "ko" ? null : (
        <Text
          testID="questionnaire-item-original"
          style={[styles.secondary, { color: tokens.textSecondary }]}
        >
          {`${t("questionnaire.original")}: `}
          <LanguageText language="ko">
            {questionnaireItemLabel(item, item.text.ko)}
          </LanguageText>
        </Text>
      )}
      {item.note === undefined ? null : (
        <Text
          testID="questionnaire-item-note"
          lineBreakStrategyIOS="hangul-word"
          style={[styles.secondary, { color: tokens.textSecondary }]}
        >
          {lt(item.note)}
        </Text>
      )}
      <Pressable
        ref={helpToggleRef}
        testID="questionnaire-help-toggle"
        role="button"
        aria-label={`${t("questionnaire.helpToggle")}: ${label}`}
        aria-expanded={helpOpen}
        onPress={() => setHelpOpen((open) => !open)}
        style={withPressFeedback([
          styles.helpToggle,
          { backgroundColor: tokens.chipBackground },
        ])}
      >
        <Lightbulb color={tokens.chipText} size={18} />
        <Text style={[styles.helpToggleLabel, { color: tokens.chipText }]}>
          {t("questionnaire.helpToggle")}
        </Text>
        <View style={helpOpen ? styles.chevronOpen : null}>
          <ChevronDown color={tokens.chipText} size={18} />
        </View>
      </Pressable>
      {helpOpen ? (
        <Text
          testID="questionnaire-help"
          lineBreakStrategyIOS="hangul-word"
          style={[
            styles.help,
            {
              color: tokens.onPrimarySoft,
              backgroundColor: tokens.primarySoft,
            },
          ]}
        >
          {lt(item.help)}
        </Text>
      ) : null}
      {item.prefill === undefined ? (
        <ItemInput
          item={item}
          label={label}
          answer={answer}
          onChange={onChange}
        />
      ) : (
        <View testID="questionnaire-item-prefilled" style={styles.prefilled}>
          <Text style={[styles.prefilledValue, { color: tokens.text }]}>
            {prefilledValue(item, child, locale) ??
              t("questionnaire.noChildName")}
          </Text>
          <Text style={[styles.caption, { color: tokens.textSecondary }]}>
            {t("questionnaire.prefilled")}
          </Text>
        </View>
      )}
      {answer === undefined || item.prefill !== undefined ? null : (
        <Pressable
          testID="questionnaire-item-clear"
          role="button"
          aria-label={`${t("questionnaire.clearItem")}: ${label}`}
          onPress={() => {
            moveFocus(helpToggleRef.current);
            onChange(null);
          }}
          style={withPressFeedback([
            styles.clear,
            { borderColor: tokens.inputBorder },
          ])}
        >
          <Eraser color={tokens.textSecondary} size={16} />
          <Text style={[styles.clearLabel, { color: tokens.textSecondary }]}>
            {t("questionnaire.clearItem")}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

/** 입력 형식별 입력 */
function ItemInput({
  item,
  label,
  answer,
  onChange,
}: {
  readonly item: QuestionnaireItem;
  readonly label: string;
  readonly answer: QuestionnaireAnswer | undefined;
  readonly onChange: AnswerChange;
}): ReactElement {
  const { input } = item;
  const common = { label, answer, onChange };
  switch (input.type) {
    case "choice":
      return <ChoiceInput input={input} {...common} />;
    case "text":
      return <TextAnswer multiline={input.multiline} {...common} />;
    case "number":
      return <NumberAnswer input={input} {...common} />;
    case "date":
      return <DateAnswer {...common} />;
    case "grid":
      return <GridAnswer input={input} {...common} />;
  }
}

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
    padding: SPACING.lg,
    borderWidth: 1,
    borderRadius: RADIUS.lg,
    marginBottom: SPACING.md,
  },
  question: { fontSize: FONT_SIZE.md, lineHeight: 26, fontWeight: "700" },
  secondary: { fontSize: FONT_SIZE.sm, lineHeight: 23 },
  helpToggle: {
    alignSelf: "flex-start",
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.full,
  },
  helpToggleLabel: { fontSize: FONT_SIZE.sm, fontWeight: "700" },
  chevronOpen: { transform: [{ rotate: "180deg" }] },
  help: {
    fontSize: FONT_SIZE.md,
    lineHeight: 26,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
  },
  prefilled: { gap: SPACING.xs },
  prefilledValue: { fontSize: FONT_SIZE.md, fontWeight: "600" },
  caption: { fontSize: FONT_SIZE.xs },
  clear: {
    alignSelf: "flex-start",
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderRadius: RADIUS.full,
  },
  clearLabel: { fontSize: FONT_SIZE.sm, fontWeight: "600" },
});
