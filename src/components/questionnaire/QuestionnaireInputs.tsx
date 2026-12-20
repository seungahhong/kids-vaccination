import {
  Circle,
  CircleDot,
  type LucideIcon,
  Square,
  SquareCheck,
} from "lucide-react-native";
import { type ReactElement, useCallback } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";

import { withPressFeedback } from "@/components/common/pressFeedback";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useRovingFocus } from "@/hooks/useRovingFocus";
import { useToggleKeys } from "@/hooks/useToggleKeys";
import { isIsoDate } from "@/lib/date";
import {
  answerText,
  choiceDetail,
  gridCellKey,
  gridCellValue,
  gridChoiceOf,
  isChoiceSelected,
  MAX_ANSWER_LENGTH,
  selectChoice,
  selectGridChoice,
  setChoiceDetail,
  setGridCell,
  textAnswer,
  toggleChoice,
} from "@/lib/questionnaireAnswers";
import {
  FONT_SIZE,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
  type ThemeTokens,
} from "@/theme/tokens";
import type {
  LocalizedText,
  QuestionnaireAnswer,
  QuestionnaireInput,
} from "@/types";

// 문진표 문항 입력(2026-12-13). 서식의 입력 형식마다 하나씩이고, 값은 저장 형식의 답(QuestionnaireAnswer) 그대로 주고받는다.
// 답 만들기는 순수 함수(src/lib/questionnaireAnswers.ts)가 맡고, 저장은 화면이 QuestionnairesContext로 한다.
//   choice 하나 = role="radiogroup" + role="radio"(questionnaire-option-{번호}). 웹 키보드(Space·방향키·선택 항목만 Tab 정지)는 useRovingFocus
//   choice 여러 개 = role="group" + role="checkbox"(같은 testID). 웹 Space는 useToggleKeys(RNW가 checkbox의 Space를 처리하지 않음)
//   보기의 덧붙임 칸(detail)은 그 보기를 골랐을 때만 그룹 "아래"에 TextInput으로 둔다(questionnaire-option-detail-{번호}).
//     radiogroup 안에 radio가 아닌 요소를 두면 axe aria-required-children 위반이라 그룹 밖에 둔다.
//   text·number·date = TextInput(questionnaire-text-input). number는 숫자 키보드 + 단위, date는 YYYY-MM-DD 안내와 형식 경고
//     (questionnaire-date-invalid, 형식이 아니어도 적은 그대로 저장한다)
//   grid number = 칸마다 라벨 붙은 TextInput(questionnaire-grid-{행}-{열}, 이름 "번호. 문항 - 행 열"), grid choice = 행마다
//     radiogroup(questionnaire-grid-{행}-option-{열}, 그룹 이름 "번호. 문항 - 행")
// 접근 이름: 그룹·입력 칸은 "번호. 문항"(label)으로 시작한다(양식 칸 목록에서 건너다녀도 어느 문항인지 알게). 터치 영역은 48×48 이상(MIN_TOUCH_TARGET).
// 날짜 칸은 하이픈을 칠 수 있는 키보드를 쓴다: inputMode "numeric"은 iOS·모바일 Safari에서 숫자만 있는 키패드라 "-"를 칠 수 없다.
//   iOS는 numbers-and-punctuation, Android·웹은 숫자와 기호가 있는 기본 키보드(inputMode "text")다.
// 색은 CONTRAST_PAIRS 등록 쌍만 쓴다: 고른 보기 onPrimary on primary, 안 고른 보기 chipText on chipBackground,
// 입력 칸 text on surface(테두리 inputBorder), 라벨 text on surface, 안내 textSecondary on surface, 형식 경고 dangerText on dangerSurface.

type ChoiceInputSpec = Extract<QuestionnaireInput, { type: "choice" }>;
type GridInputSpec = Extract<QuestionnaireInput, { type: "grid" }>;
type NumberInputSpec = Extract<QuestionnaireInput, { type: "number" }>;

export type AnswerChange = (next: QuestionnaireAnswer | null) => void;

type InputProps<Spec> = {
  readonly input: Spec;
  /** 입력의 접근 이름("번호. 문항") */
  readonly label: string;
  readonly answer: QuestionnaireAnswer | undefined;
  readonly onChange: AnswerChange;
};

/** 앱 공통 입력 칸 모양(색·키보드 테마·최대 길이). 문진표 화면 안의 TextInput은 모두 이것을 쓴다 */
export function AnswerTextInput(props: TextInputProps): ReactElement {
  const { tokens, scheme } = useTheme();
  const { style, multiline, ...rest } = props;
  return (
    <TextInput
      maxLength={MAX_ANSWER_LENGTH}
      placeholderTextColor={tokens.textSecondary}
      // 앱 테마를 키보드에 직접 넘긴다(AddChildForm과 같은 규칙, U-24)
      keyboardAppearance={scheme}
      multiline={multiline}
      textAlignVertical={multiline === true ? "top" : "center"}
      {...rest}
      style={[
        styles.textInput,
        multiline === true ? styles.multiline : null,
        {
          color: tokens.text,
          backgroundColor: tokens.surface,
          borderColor: tokens.inputBorder,
        },
        style,
      ]}
    />
  );
}

/** 고른 보기·안 고른 보기 공통 모양(라디오·체크박스) */
function OptionBody({
  Icon,
  checked,
  children,
}: {
  readonly Icon: LucideIcon;
  readonly checked: boolean;
  readonly children: string;
}): ReactElement {
  const { tokens } = useTheme();
  const color = checked ? tokens.onPrimary : tokens.chipText;
  return (
    <>
      <Icon color={color} size={OPTION_ICON_SIZE} strokeWidth={2.5} />
      <Text
        lineBreakStrategyIOS="hangul-word"
        style={[styles.optionLabel, { color }]}
      >
        {children}
      </Text>
    </>
  );
}

function optionStyle(checked: boolean, tokens: ThemeTokens) {
  return withPressFeedback([
    styles.option,
    { backgroundColor: checked ? tokens.primary : tokens.chipBackground },
  ]);
}

/** 고른 보기의 덧붙임 칸(보기 이름 + 안내 라벨) */
function DetailInput({
  index,
  optionLabel,
  detail,
  value,
  onChangeText,
}: {
  readonly index: number;
  readonly optionLabel: string;
  readonly detail: LocalizedText;
  readonly value: string;
  readonly onChangeText: (text: string) => void;
}): ReactElement {
  const { lt } = useI18n();
  const { tokens } = useTheme();
  const detailLabel = lt(detail);
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: tokens.text }]}>
        {`${optionLabel}: ${detailLabel}`}
      </Text>
      <AnswerTextInput
        testID={`questionnaire-option-detail-${index}`}
        aria-label={`${optionLabel}: ${detailLabel}`}
        value={value}
        onChangeText={onChangeText}
      />
    </View>
  );
}

/** 고른 보기마다 덧붙임 칸(보기 순서) */
function ChoiceDetails({
  input,
  answer,
  onChange,
}: Omit<InputProps<ChoiceInputSpec>, "label">): ReactElement | null {
  const { lt } = useI18n();
  const fields = input.options.flatMap((option, index) =>
    option.detail !== undefined && isChoiceSelected(answer, index)
      ? [{ index, detail: option.detail, optionLabel: lt(option.label) }]
      : []
  );
  if (fields.length === 0) return null;
  return (
    <>
      {fields.map(({ index, detail, optionLabel }) => (
        <DetailInput
          key={index}
          index={index}
          optionLabel={optionLabel}
          detail={detail}
          value={choiceDetail(answer, index)}
          onChangeText={(text) =>
            onChange(setChoiceDetail(answer, index, text) ?? null)
          }
        />
      ))}
    </>
  );
}

/** 하나 고르기(radiogroup) */
function SingleChoice({
  input,
  label,
  answer,
  onChange,
}: InputProps<ChoiceInputSpec>): ReactElement {
  const { lt } = useI18n();
  const { tokens } = useTheme();
  const values = input.options.map((_, index) => String(index));
  const selected = answer !== undefined && "choice" in answer ? answer : null;
  const choose = (index: number) => onChange(selectChoice(answer, index));
  const itemProps = useRovingFocus({
    values,
    selected: selected === null ? "" : String(selected.choice),
    onSelect: (value) => choose(Number(value)),
  });

  return (
    <>
      <View
        testID="questionnaire-choice"
        role="radiogroup"
        aria-label={label}
        style={styles.options}
      >
        {input.options.map((option, index) => {
          const checked = isChoiceSelected(answer, index);
          return (
            <Pressable
              key={index}
              {...itemProps(String(index))}
              testID={`questionnaire-option-${index}`}
              role="radio"
              aria-checked={checked}
              onPress={() => choose(index)}
              style={optionStyle(checked, tokens)}
            >
              <OptionBody Icon={checked ? CircleDot : Circle} checked={checked}>
                {lt(option.label)}
              </OptionBody>
            </Pressable>
          );
        })}
      </View>
      <ChoiceDetails input={input} answer={answer} onChange={onChange} />
    </>
  );
}

/** 여러 개 고르기의 체크박스 하나(웹 Space 처리 훅을 보기마다 쓰려고 컴포넌트로 나눈다) */
function ChoiceCheckbox({
  index,
  text,
  checked,
  onToggle,
}: {
  readonly index: number;
  readonly text: string;
  readonly checked: boolean;
  readonly onToggle: (index: number) => void;
}): ReactElement {
  const { tokens } = useTheme();
  const toggle = useCallback(() => onToggle(index), [onToggle, index]);
  const keys = useToggleKeys(toggle);
  return (
    <Pressable
      testID={`questionnaire-option-${index}`}
      role="checkbox"
      aria-checked={checked}
      onPress={toggle}
      {...keys}
      style={optionStyle(checked, tokens)}
    >
      <OptionBody Icon={checked ? SquareCheck : Square} checked={checked}>
        {text}
      </OptionBody>
    </Pressable>
  );
}

/** 여러 개 고르기(group + checkbox) */
function MultipleChoice({
  input,
  label,
  answer,
  onChange,
}: InputProps<ChoiceInputSpec>): ReactElement {
  const { lt } = useI18n();
  const toggle = useCallback(
    (index: number) => onChange(toggleChoice(answer, index)),
    [answer, onChange]
  );
  return (
    <>
      <View
        testID="questionnaire-choice"
        role="group"
        aria-label={label}
        style={styles.options}
      >
        {input.options.map((option, index) => (
          <ChoiceCheckbox
            key={index}
            index={index}
            text={lt(option.label)}
            checked={isChoiceSelected(answer, index)}
            onToggle={toggle}
          />
        ))}
      </View>
      <ChoiceDetails input={input} answer={answer} onChange={onChange} />
    </>
  );
}

export function ChoiceInput(props: InputProps<ChoiceInputSpec>): ReactElement {
  return props.input.multiple ? (
    <MultipleChoice {...props} />
  ) : (
    <SingleChoice {...props} />
  );
}

/** 글(한 줄·여러 줄) */
export function TextAnswer({
  multiline,
  label,
  answer,
  onChange,
}: Omit<InputProps<unknown>, "input"> & {
  readonly multiline: boolean;
}): ReactElement {
  return (
    <AnswerTextInput
      testID="questionnaire-text-input"
      aria-label={label}
      multiline={multiline}
      value={answerText(answer)}
      onChangeText={(text) => onChange(textAnswer(text))}
    />
  );
}

/** 숫자(문자열로 저장) + 단위 */
export function NumberAnswer({
  input,
  label,
  answer,
  onChange,
}: InputProps<NumberInputSpec>): ReactElement {
  const { lt } = useI18n();
  const { tokens } = useTheme();
  const unit = input.unit === undefined ? null : lt(input.unit);
  return (
    <View style={styles.inline}>
      <AnswerTextInput
        testID="questionnaire-text-input"
        aria-label={unit === null ? label : `${label} (${unit})`}
        keyboardType="decimal-pad"
        inputMode="decimal"
        value={answerText(answer)}
        onChangeText={(text) => onChange(textAnswer(text))}
        style={styles.numberInput}
      />
      {unit === null ? null : (
        <Text style={[styles.unit, { color: tokens.text }]}>{unit}</Text>
      )}
    </View>
  );
}

/** 날짜(YYYY-MM-DD 문자열). 형식이 아니면 안내하지만 적은 그대로 저장한다 */
export function DateAnswer({
  label,
  answer,
  onChange,
}: Omit<InputProps<unknown>, "input">): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const value = answerText(answer);
  const invalid = value !== "" && !isIsoDate(value);
  return (
    <View style={styles.field}>
      <AnswerTextInput
        testID="questionnaire-text-input"
        aria-label={`${label} (YYYY-MM-DD)`}
        placeholder="YYYY-MM-DD"
        {...dateKeyboard()}
        value={value}
        onChangeText={(text) => onChange(textAnswer(text))}
      />
      <Text style={[styles.hint, { color: tokens.textSecondary }]}>
        {t("questionnaire.dateHint")}
      </Text>
      {invalid ? (
        <Text
          testID="questionnaire-date-invalid"
          style={[
            styles.warning,
            {
              color: tokens.dangerText,
              backgroundColor: tokens.dangerSurface,
            },
          ]}
        >
          {t("questionnaire.dateInvalid")}
        </Text>
      ) : null}
    </View>
  );
}

/** choice 표의 한 행(radiogroup). 행마다 roving 훅을 쓰려고 컴포넌트로 나눈다 */
function GridChoiceRow({
  row,
  rowLabel,
  columns,
  label,
  answer,
  onChange,
}: {
  readonly row: number;
  readonly rowLabel: string;
  readonly columns: readonly string[];
  readonly label: string;
  readonly answer: QuestionnaireAnswer | undefined;
  readonly onChange: AnswerChange;
}): ReactElement {
  const { tokens } = useTheme();
  const chosen = gridChoiceOf(answer, row);
  const choose = (column: number) =>
    onChange(selectGridChoice(answer, row, column));
  const itemProps = useRovingFocus({
    values: columns.map((_, index) => String(index)),
    selected: chosen === null ? "" : String(chosen),
    onSelect: (value) => choose(Number(value)),
  });
  return (
    <View style={styles.gridRow}>
      <Text style={[styles.fieldLabel, { color: tokens.text }]}>
        {rowLabel}
      </Text>
      <View
        role="radiogroup"
        aria-label={`${label} - ${rowLabel}`}
        style={styles.gridChoices}
      >
        {columns.map((column, index) => {
          const checked = chosen === index;
          return (
            <Pressable
              key={index}
              {...itemProps(String(index))}
              testID={`questionnaire-grid-${row}-option-${index}`}
              role="radio"
              aria-checked={checked}
              onPress={() => choose(index)}
              style={optionStyle(checked, tokens)}
            >
              <OptionBody Icon={checked ? CircleDot : Circle} checked={checked}>
                {column}
              </OptionBody>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** 표: number = 칸마다 입력 칸, choice = 행마다 열 하나 고르기 */
export function GridAnswer({
  input,
  label,
  answer,
  onChange,
}: InputProps<GridInputSpec>): ReactElement {
  const { lt } = useI18n();
  const { tokens } = useTheme();
  const rows = input.rows.map((row) => lt(row));
  const columns = input.columns.map((column) => lt(column));

  if (input.cell === "choice") {
    return (
      <View testID="questionnaire-grid" style={styles.grid}>
        {rows.map((rowLabel, row) => (
          <GridChoiceRow
            key={row}
            row={row}
            rowLabel={rowLabel}
            columns={columns}
            label={label}
            answer={answer}
            onChange={onChange}
          />
        ))}
      </View>
    );
  }

  return (
    <View testID="questionnaire-grid" style={styles.grid}>
      {rows.map((rowLabel, row) => (
        <View key={row} style={styles.gridRow}>
          <Text style={[styles.fieldLabel, { color: tokens.text }]}>
            {rowLabel}
          </Text>
          <View style={styles.gridCells}>
            {columns.map((columnLabel, column) => {
              const key = gridCellKey(row, column);
              return (
                <View key={column} style={styles.gridCell}>
                  <Text
                    style={[styles.cellLabel, { color: tokens.textSecondary }]}
                  >
                    {columnLabel}
                  </Text>
                  <AnswerTextInput
                    testID={`questionnaire-grid-${row}-${column}`}
                    aria-label={`${label} - ${rowLabel} ${columnLabel}`}
                    keyboardType="decimal-pad"
                    inputMode="decimal"
                    value={gridCellValue(answer, key)}
                    onChangeText={(text) =>
                      onChange(setGridCell(answer, key, text))
                    }
                  />
                </View>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * 날짜 칸 키보드: iOS는 숫자 + 기호 키패드, 그 밖은 기본 키보드(숫자 전용 키패드에는 하이픈이 없다).
 * Platform.OS는 렌더 때 읽는다(jest replaceProperty로 분기를 검증, moveFocus와 같은 규칙)
 */
function dateKeyboard(): Pick<TextInputProps, "keyboardType" | "inputMode"> {
  return Platform.OS === "ios"
    ? { keyboardType: "numbers-and-punctuation" }
    : { inputMode: "text" };
}

/** 보기 아이콘 크기(pt) */
const OPTION_ICON_SIZE = 20;

const styles = StyleSheet.create({
  options: { gap: SPACING.sm },
  option: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  // 웹 flex 항목은 최소 폭이 가장 긴 단어라 minWidth 0이 있어야 줄 안에서 끊긴다(ScheduleCard 제목과 같은 이유)
  optionLabel: { flex: 1, minWidth: 0, fontSize: FONT_SIZE.md },
  field: { gap: SPACING.xs },
  fieldLabel: { fontSize: FONT_SIZE.sm, fontWeight: "600" },
  textInput: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: FONT_SIZE.md,
  },
  multiline: { minHeight: MIN_TOUCH_TARGET * 2 },
  inline: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
  numberInput: { flex: 1, maxWidth: 160 },
  unit: { fontSize: FONT_SIZE.md },
  hint: { fontSize: FONT_SIZE.xs },
  warning: {
    fontSize: FONT_SIZE.sm,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
  },
  grid: { gap: SPACING.md },
  gridRow: { gap: SPACING.xs },
  gridChoices: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  gridCells: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  gridCell: { width: 112, gap: SPACING.xs },
  cellLabel: { fontSize: FONT_SIZE.sm },
});
