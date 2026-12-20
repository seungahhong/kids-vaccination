import { isChildId } from "@/lib/children";
import { isIsoDate } from "@/lib/date";
import {
  findQuestionnaireItem,
  isEditableRespondentFieldKey,
  isQuestionnaireId,
  isQuestionnaireItemId,
} from "@/lib/questionnaires";
import type {
  ChildId,
  ChildSex,
  EditableRespondentFieldKey,
  IsoDate,
  Questionnaire,
  QuestionnaireAnswer,
  QuestionnaireAnswersState,
  QuestionnaireEntry,
  QuestionnaireInput,
  RespondentValues,
} from "@/types";

// 문진표 답 순수 모듈(2026-12-13). React·RN을 import하지 않는다(ESLint 순수 레이어).
// 저장 형식: 키 하나(vaccination-app-questionnaires)에 버전이 붙은 JSON이다. 아이 목록(vaccination-app-children)과 키를 나눈 것은
// 문진표 값이 손상돼도 아이 목록이 사라지지 않게 하려는 것이다.
//   {"v":1,"children":{"c1":{"infant-checkup-3":{"formVersion":1,"updatedAt":"2026-12-13","respondent":{…},"answers":{…}}}}}
// - decodeQuestionnaireAnswers는 모든 필드를 구조로 검사하고(문자열 최대 MAX_ANSWER_LENGTH자, 보기 번호는 0 이상 정수, 키 형식),
//   하나라도 어긋나면 전체를 null로 읽는다(손상 → 없음, 덮어쓰지 않음: 아이 목록과 같은 규칙).
// - 현재 서식과의 대조(없는 문항, 범위 밖 보기·칸, formVersion 불일치)는 codec이 아니라 읽는 쪽(usableEntry)에서 그 답만 무시한다.
//   서식 데이터가 바뀌어도 다른 답이나 아이 목록이 사라지지 않게 하기 위해서다.
// - 주민등록번호(residentNumber)는 어떤 경로로도 저장하지 않는다: 인적사항 키는 입력 칸 어휘(EDITABLE_RESPONDENT_FIELD_KEYS)만
//   읽고 쓰고, 다른 키가 있으면 손상 값이다.
// - 답을 바꾸는 함수는 문자열을 MAX_ANSWER_LENGTH자로 자른다. 긴 값을 그대로 저장하면 다음 실행 때 전체가 손상 값으로 읽힌다.
//   글자 앞뒤 공백은 지우지 않는다(입력 중인 칸의 띄어쓰기가 사라지지 않게). 빈 문자열은 "답 없음"이다.

export const MAX_ANSWER_LENGTH = 200;
const STORAGE_VERSION = 1;
const INDEX_KEY = /^(0|[1-9][0-9]*)$/;
const CELL_KEY = /^(0|[1-9][0-9]*)(-(0|[1-9][0-9]*))?$/;
const CHILD_SEXES: readonly ChildSex[] = ["male", "female"];

export const NO_QUESTIONNAIRE_ANSWERS: QuestionnaireAnswersState = {};

type StringRecord = Readonly<Record<string, string>>;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isAnswerString(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_ANSWER_LENGTH;
}

function isChildSex(value: unknown): value is ChildSex {
  return CHILD_SEXES.some((sex) => sex === value);
}

function clamp(value: string): string {
  return value.slice(0, MAX_ANSWER_LENGTH);
}

function hasOnlyKeys(
  value: Readonly<Record<string, unknown>>,
  allowed: readonly string[]
): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

// ---------------------------------------------------------------------------
// 저장 형식(JSON)
// ---------------------------------------------------------------------------

export function encodeQuestionnaireAnswers(
  state: QuestionnaireAnswersState
): string {
  const children: Record<string, Record<string, QuestionnaireEntry>> = {};
  for (const [childId, forms] of Object.entries(state)) {
    const encodedForms: Record<string, QuestionnaireEntry> = {};
    for (const [formId, entry] of Object.entries(forms)) {
      encodedForms[formId] = {
        formVersion: entry.formVersion,
        updatedAt: entry.updatedAt,
        respondent: pickRespondent(entry.respondent),
        answers: entry.answers,
      };
    }
    children[childId] = encodedForms;
  }
  return JSON.stringify({ v: STORAGE_VERSION, children });
}

/** 입력 칸 어휘의 값만 남긴다(주민등록번호처럼 어휘 밖 키는 절대 쓰지 않는다) */
function pickRespondent(respondent: RespondentValues): RespondentValues {
  const picked: {
    -readonly [K in keyof RespondentValues]: RespondentValues[K];
  } = {};
  for (const [key, value] of Object.entries(respondent)) {
    if (!isEditableRespondentFieldKey(key) || typeof value !== "string") {
      continue;
    }
    if (key === "childSex") {
      if (isChildSex(value)) picked.childSex = value;
    } else {
      picked[key] = value;
    }
  }
  return picked;
}

function decodeStringRecord(
  value: unknown,
  keyPattern: RegExp
): StringRecord | null {
  if (!isRecord(value)) return null;
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (!keyPattern.test(key) || !isAnswerString(item)) return null;
    result[key] = item;
  }
  return result;
}

function decodeAnswer(value: unknown): QuestionnaireAnswer | null {
  if (!isRecord(value)) return null;
  if ("choice" in value) {
    if (!hasOnlyKeys(value, ["choice", "detail"])) return null;
    const { choice, detail } = value;
    if (!isIndex(choice)) return null;
    if (detail === undefined) return { choice };
    return isAnswerString(detail) ? { choice, detail } : null;
  }
  if ("choices" in value) {
    if (!hasOnlyKeys(value, ["choices", "details"])) return null;
    const { choices, details } = value;
    if (!Array.isArray(choices)) return null;
    const indexes: number[] = [];
    for (const index of choices) {
      if (!isIndex(index) || indexes.includes(index)) return null;
      indexes.push(index);
    }
    if (details === undefined) return { choices: indexes };
    const decoded = decodeStringRecord(details, INDEX_KEY);
    return decoded === null ? null : { choices: indexes, details: decoded };
  }
  if ("text" in value) {
    if (!hasOnlyKeys(value, ["text"])) return null;
    return isAnswerString(value.text) ? { text: value.text } : null;
  }
  if ("cells" in value) {
    if (!hasOnlyKeys(value, ["cells"])) return null;
    const cells = decodeStringRecord(value.cells, CELL_KEY);
    return cells === null ? null : { cells };
  }
  return null;
}

function decodeRespondent(value: unknown): RespondentValues | null {
  if (!isRecord(value)) return null;
  const result: {
    -readonly [K in keyof RespondentValues]: RespondentValues[K];
  } = {};
  for (const [key, item] of Object.entries(value)) {
    if (!isEditableRespondentFieldKey(key)) return null;
    if (key === "childSex") {
      if (!isChildSex(item)) return null;
      result.childSex = item;
    } else {
      if (!isAnswerString(item)) return null;
      result[key] = item;
    }
  }
  return result;
}

function decodeEntry(value: unknown): QuestionnaireEntry | null {
  if (!isRecord(value)) return null;
  const { formVersion, updatedAt, respondent, answers } = value;
  if (typeof formVersion !== "number" || !Number.isInteger(formVersion)) {
    return null;
  }
  if (formVersion < 1) return null;
  if (typeof updatedAt !== "string" || !isIsoDate(updatedAt)) return null;
  const decodedRespondent = decodeRespondent(respondent);
  if (decodedRespondent === null || !isRecord(answers)) return null;
  const decodedAnswers: Record<string, QuestionnaireAnswer> = {};
  for (const [itemId, answer] of Object.entries(answers)) {
    if (!isQuestionnaireItemId(itemId)) return null;
    const decoded = decodeAnswer(answer);
    if (decoded === null) return null;
    decodedAnswers[itemId] = decoded;
  }
  return {
    formVersion,
    updatedAt,
    respondent: decodedRespondent,
    answers: decodedAnswers,
  };
}

/** 저장 문자열 → 문진표 답. JSON이 아니거나 버전이 다르거나 필드 하나라도 형식이 어긋나면 null이다 */
export function decodeQuestionnaireAnswers(
  raw: string
): QuestionnaireAnswersState | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.v !== STORAGE_VERSION) return null;
  if (!isRecord(parsed.children)) return null;
  const state: Record<string, Record<string, QuestionnaireEntry>> = {};
  for (const [childId, forms] of Object.entries(parsed.children)) {
    if (!isChildId(childId) || !isRecord(forms)) return null;
    const decodedForms: Record<string, QuestionnaireEntry> = {};
    for (const [formId, entry] of Object.entries(forms)) {
      if (!isQuestionnaireId(formId)) return null;
      const decoded = decodeEntry(entry);
      if (decoded === null) return null;
      decodedForms[formId] = decoded;
    }
    state[childId] = decodedForms;
  }
  return state;
}

// ---------------------------------------------------------------------------
// 현재 서식과 대조
// ---------------------------------------------------------------------------

function filterIndexRecord(
  record: StringRecord | undefined,
  keep: (index: number) => boolean
): StringRecord | undefined {
  if (record === undefined) return undefined;
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    if (INDEX_KEY.test(key) && keep(Number(key))) result[key] = value;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** 칸 키 "행-열" 또는 "행"을 번호로 나눈다(키 형식은 CELL_KEY로 먼저 확인한다) */
function parseCellKey(key: string): {
  readonly row: number;
  readonly column: number | undefined;
} {
  const dash = key.indexOf("-");
  return dash < 0
    ? { row: Number(key), column: undefined }
    : { row: Number(key.slice(0, dash)), column: Number(key.slice(dash + 1)) };
}

/**
 * 답을 문항의 입력 형식에 맞춘다. 모양이 다르면 null, 범위 밖 보기·칸과 덧붙임 칸이 없는 보기의 값은 뺀다.
 * 남는 것이 없으면 null이다. 결과는 늘 저장 형식(decode)을 통과한다: 보기 번호는 0 이상 정수, 칸·덧붙임 키는 정규 형식이다
 * (형식 밖 값이 저장되면 다음 실행 때 전체가 손상 값으로 읽히기 때문이다)
 */
export function fitAnswer(
  input: QuestionnaireInput,
  answer: QuestionnaireAnswer
): QuestionnaireAnswer | null {
  switch (input.type) {
    case "choice": {
      const hasDetail = (index: number) =>
        input.options[index]?.detail !== undefined;
      if (!input.multiple) {
        if (
          !("choice" in answer) ||
          !isIndex(answer.choice) ||
          answer.choice >= input.options.length
        ) {
          return null;
        }
        return answer.detail !== undefined && hasDetail(answer.choice)
          ? { choice: answer.choice, detail: answer.detail }
          : { choice: answer.choice };
      }
      if (!("choices" in answer)) return null;
      const choices = answer.choices.filter(
        (index, position) =>
          isIndex(index) &&
          index < input.options.length &&
          answer.choices.indexOf(index) === position
      );
      if (choices.length === 0) return null;
      const details = filterIndexRecord(
        answer.details,
        (index) => choices.includes(index) && hasDetail(index)
      );
      return details === undefined ? { choices } : { choices, details };
    }
    case "text":
    case "number":
    case "date":
      return "text" in answer && answer.text !== "" ? answer : null;
    case "grid": {
      if (!("cells" in answer)) return null;
      const cells: Record<string, string> = {};
      for (const [key, value] of Object.entries(answer.cells)) {
        if (!CELL_KEY.test(key) || value === "") continue;
        const { row, column } = parseCellKey(key);
        if (row >= input.rows.length) continue;
        const fits =
          input.cell === "number"
            ? column !== undefined && column < input.columns.length
            : column === undefined &&
              INDEX_KEY.test(value) &&
              Number(value) < input.columns.length;
        if (fits) cells[key] = value;
      }
      return Object.keys(cells).length > 0 ? { cells } : null;
    }
  }
}

/**
 * 저장된 답 중 현재 서식에 맞는 것만 남긴다. 없거나 formVersion이 다르면 null(그 답은 버린다).
 * 서식에 없는 문항, 아이 정보로 채우는 문항, 서식에 없는 인적사항 칸의 값은 뺀다
 */
export function usableEntry(
  form: Questionnaire,
  entry: QuestionnaireEntry | null | undefined
): QuestionnaireEntry | null {
  if (entry === null || entry === undefined) return null;
  if (entry.formVersion !== form.version) return null;
  const respondent: {
    -readonly [K in keyof RespondentValues]: RespondentValues[K];
  } = {};
  for (const { key } of form.respondentFields) {
    if (!isEditableRespondentFieldKey(key)) continue;
    if (key === "childSex") {
      if (entry.respondent.childSex !== undefined) {
        respondent.childSex = entry.respondent.childSex;
      }
    } else {
      const value = entry.respondent[key];
      if (value !== undefined) respondent[key] = value;
    }
  }
  const answers: Record<string, QuestionnaireAnswer> = {};
  for (const section of form.sections) {
    for (const item of section.items) {
      const answer = entry.answers[item.id];
      if (answer === undefined || item.prefill !== undefined) continue;
      const fitted = fitAnswer(item.input, answer);
      if (fitted !== null) answers[item.id] = fitted;
    }
  }
  return {
    formVersion: entry.formVersion,
    updatedAt: entry.updatedAt,
    respondent,
    answers,
  };
}

/** 저장된 그대로의 답(대조 전). 화면은 usableEntry를 거친 값을 쓴다 */
export function storedEntry(
  state: QuestionnaireAnswersState,
  childId: ChildId,
  formId: string
): QuestionnaireEntry | null {
  return state[childId]?.[formId] ?? null;
}

// ---------------------------------------------------------------------------
// 답 만들기(화면 입력 → 답)
// ---------------------------------------------------------------------------

/** 하나 고르기: index를 고른다. 같은 보기를 다시 고르면 덧붙임 칸 값을 그대로 둔다 */
export function selectChoice(
  current: QuestionnaireAnswer | undefined,
  index: number
): QuestionnaireAnswer {
  if (
    current !== undefined &&
    "choice" in current &&
    current.choice === index
  ) {
    return current;
  }
  return { choice: index };
}

/** 여러 개 고르기: index를 넣거나 뺀다(뺄 때 그 보기의 덧붙임 칸 값도 뺀다). 모두 빠지면 null(답 없음) */
export function toggleChoice(
  current: QuestionnaireAnswer | undefined,
  index: number
): QuestionnaireAnswer | null {
  const choices =
    current !== undefined && "choices" in current ? current.choices : [];
  const details =
    current !== undefined && "choices" in current ? current.details : undefined;
  if (!choices.includes(index)) {
    const next = [...choices, index];
    return details === undefined
      ? { choices: next }
      : { choices: next, details };
  }
  const next = choices.filter((choice) => choice !== index);
  if (next.length === 0) return null;
  const nextDetails = filterIndexRecord(details, (key) => key !== index);
  return nextDetails === undefined
    ? { choices: next }
    : { choices: next, details: nextDetails };
}

/** 고른 보기의 덧붙임 칸 값을 바꾼다. 그 보기를 고르지 않았으면 그대로 돌려준다. 빈 문자열은 값을 지운다 */
export function setChoiceDetail(
  current: QuestionnaireAnswer | undefined,
  index: number,
  detail: string
): QuestionnaireAnswer | undefined {
  if (current === undefined) return current;
  const value = clamp(detail);
  if ("choice" in current) {
    if (current.choice !== index) return current;
    return value === "" ? { choice: index } : { choice: index, detail: value };
  }
  if (!("choices" in current) || !current.choices.includes(index)) {
    return current;
  }
  const details: Record<string, string> = { ...current.details };
  if (value === "") delete details[String(index)];
  else details[String(index)] = value;
  return Object.keys(details).length > 0
    ? { choices: current.choices, details }
    : { choices: current.choices };
}

/** 고른 보기의 덧붙임 칸 값 */
export function choiceDetail(
  current: QuestionnaireAnswer | undefined,
  index: number
): string {
  if (current === undefined) return "";
  if ("choice" in current) {
    return current.choice === index ? (current.detail ?? "") : "";
  }
  if ("choices" in current) return current.details?.[String(index)] ?? "";
  return "";
}

/** 보기가 골라졌는지 */
export function isChoiceSelected(
  current: QuestionnaireAnswer | undefined,
  index: number
): boolean {
  if (current === undefined) return false;
  if ("choice" in current) return current.choice === index;
  if ("choices" in current) return current.choices.includes(index);
  return false;
}

/** text·number·date 답. 빈 문자열이면 null(답 없음) */
export function textAnswer(text: string): QuestionnaireAnswer | null {
  const value = clamp(text);
  return value === "" ? null : { text: value };
}

export function answerText(current: QuestionnaireAnswer | undefined): string {
  return current !== undefined && "text" in current ? current.text : "";
}

/** 표 칸 키: number 표는 "행-열", choice 표는 "행" */
export function gridCellKey(row: number, column?: number): string {
  return column === undefined ? String(row) : `${row}-${column}`;
}

/** 표 칸 값을 바꾼다. 빈 문자열은 그 칸을 지우고, 모든 칸이 비면 null(답 없음) */
export function setGridCell(
  current: QuestionnaireAnswer | undefined,
  key: string,
  value: string
): QuestionnaireAnswer | null {
  const cells: Record<string, string> =
    current !== undefined && "cells" in current ? { ...current.cells } : {};
  const clamped = clamp(value);
  if (clamped === "") delete cells[key];
  else cells[key] = clamped;
  return Object.keys(cells).length > 0 ? { cells } : null;
}

/** choice 표에서 행 row의 열 column을 고른다 */
export function selectGridChoice(
  current: QuestionnaireAnswer | undefined,
  row: number,
  column: number
): QuestionnaireAnswer | null {
  return setGridCell(current, gridCellKey(row), String(column));
}

export function gridCellValue(
  current: QuestionnaireAnswer | undefined,
  key: string
): string {
  return current !== undefined && "cells" in current
    ? (current.cells[key] ?? "")
    : "";
}

/** choice 표에서 행 row에 고른 열 번호. 없으면 null */
export function gridChoiceOf(
  current: QuestionnaireAnswer | undefined,
  row: number
): number | null {
  const value = gridCellValue(current, gridCellKey(row));
  return INDEX_KEY.test(value) ? Number(value) : null;
}

/** 문자열 길이를 자르고 빈 값을 뺀다. 남는 것이 없으면 null(답 없음) */
export function normalizeAnswer(
  answer: QuestionnaireAnswer
): QuestionnaireAnswer | null {
  if ("choice" in answer) {
    const detail = answer.detail === undefined ? "" : clamp(answer.detail);
    return detail === ""
      ? { choice: answer.choice }
      : { choice: answer.choice, detail };
  }
  if ("choices" in answer) {
    if (answer.choices.length === 0) return null;
    const details = normalizeStringRecord(answer.details ?? {});
    return details === null
      ? { choices: answer.choices }
      : { choices: answer.choices, details };
  }
  if ("text" in answer) return textAnswer(answer.text);
  const cells = normalizeStringRecord(answer.cells);
  return cells === null ? null : { cells };
}

function normalizeStringRecord(record: StringRecord): StringRecord | null {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(record)) {
    const clamped = clamp(value);
    if (clamped !== "") result[key] = clamped;
  }
  return Object.keys(result).length > 0 ? result : null;
}

// ---------------------------------------------------------------------------
// 상태 바꾸기
// ---------------------------------------------------------------------------

function emptyEntry(form: Questionnaire, today: IsoDate): QuestionnaireEntry {
  return {
    formVersion: form.version,
    updatedAt: today,
    respondent: {},
    answers: {},
  };
}

function isEmptyEntry(entry: QuestionnaireEntry): boolean {
  return (
    Object.keys(entry.answers).length === 0 &&
    Object.keys(entry.respondent).length === 0
  );
}

/** 아이·서식 자리에 답을 넣는다. 빈 답이면 그 자리를 지우고, 아이에게 남은 답이 없으면 아이 자리도 지운다 */
function putEntry(
  state: QuestionnaireAnswersState,
  childId: ChildId,
  formId: string,
  entry: QuestionnaireEntry | null
): QuestionnaireAnswersState {
  const forms: Record<string, QuestionnaireEntry> = { ...state[childId] };
  if (entry === null || isEmptyEntry(entry)) delete forms[formId];
  else forms[formId] = entry;
  const next: Record<string, Readonly<Record<string, QuestionnaireEntry>>> = {
    ...state,
  };
  if (Object.keys(forms).length === 0) delete next[childId];
  else next[childId] = forms;
  return next;
}

/** 현재 서식에 맞춘 기존 답(없거나 버전이 다르면 빈 답) */
function baseEntry(
  state: QuestionnaireAnswersState,
  childId: ChildId,
  form: Questionnaire,
  today: IsoDate
): QuestionnaireEntry {
  return (
    usableEntry(form, storedEntry(state, childId, form.id)) ??
    emptyEntry(form, today)
  );
}

/**
 * 문항 하나의 답을 바꾼다(null이면 지운다). 없는 문항·아이 정보로 채우는 문항이면 그대로 돌려준다.
 * 저장된 답은 현재 서식에 맞춘 뒤 고치므로 버전이 다른 옛 답·서식에 없는 문항의 답은 이때 함께 정리된다
 */
export function setAnswer(
  state: QuestionnaireAnswersState,
  childId: ChildId,
  form: Questionnaire,
  itemId: string,
  answer: QuestionnaireAnswer | null,
  today: IsoDate
): QuestionnaireAnswersState {
  const item = findQuestionnaireItem(form, itemId);
  if (item === null || item.prefill !== undefined) return state;
  const normalized = answer === null ? null : normalizeAnswer(answer);
  const fitted = normalized === null ? null : fitAnswer(item.input, normalized);
  const base = baseEntry(state, childId, form, today);
  if (fitted === null && base.answers[itemId] === undefined) return state;
  const answers: Record<string, QuestionnaireAnswer> = { ...base.answers };
  if (fitted === null) delete answers[itemId];
  else answers[itemId] = fitted;
  return putEntry(state, childId, form.id, {
    ...base,
    updatedAt: today,
    answers,
  });
}

/**
 * 인적사항 칸 하나를 바꾼다(빈 문자열이면 지운다). 입력 칸 어휘가 아니거나(아이 이름·생년월일·주민등록번호) 서식에 없는 칸이면
 * 그대로 돌려준다. childSex는 "male"·"female"만 받는다
 */
export function setRespondentField(
  state: QuestionnaireAnswersState,
  childId: ChildId,
  form: Questionnaire,
  key: string,
  value: string,
  today: IsoDate
): QuestionnaireAnswersState {
  if (!isEditableRespondentFieldKey(key)) return state;
  if (!form.respondentFields.some((field) => field.key === key)) return state;
  const clamped = clamp(value);
  if (key === "childSex" && clamped !== "" && !isChildSex(clamped)) {
    return state;
  }
  const base = baseEntry(state, childId, form, today);
  if (clamped === "" && base.respondent[key] === undefined) return state;
  const respondent: Record<string, string> = { ...base.respondent };
  if (clamped === "") delete respondent[key];
  else respondent[key] = clamped;
  return putEntry(state, childId, form.id, {
    ...base,
    updatedAt: today,
    respondent: pickRespondent(respondent),
  });
}

/** 아이 한 명의 문진표 하나의 답을 모두 지운다 */
export function clearForm(
  state: QuestionnaireAnswersState,
  childId: ChildId,
  formId: string
): QuestionnaireAnswersState {
  if (storedEntry(state, childId, formId) === null) return state;
  return putEntry(state, childId, formId, null);
}

/** 목록에 없는 아이(지운 아이)의 답을 지운다. 지울 것이 없으면 같은 객체를 돌려준다(저장을 건너뛸 수 있게) */
export function pruneQuestionnaireAnswers(
  state: QuestionnaireAnswersState,
  childIds: readonly ChildId[]
): QuestionnaireAnswersState {
  return removeChildrenAnswers(
    state,
    Object.keys(state).filter(
      (childId) => !childIds.some((id) => id === childId)
    )
  );
}

/** 주어진 아이들의 답을 지운다. 지울 것이 없으면 같은 객체를 돌려준다(저장을 건너뛸 수 있게) */
export function removeChildrenAnswers(
  state: QuestionnaireAnswersState,
  childIds: readonly string[]
): QuestionnaireAnswersState {
  const stale = childIds.filter((childId) => Object.hasOwn(state, childId));
  if (stale.length === 0) return state;
  const next: Record<string, Readonly<Record<string, QuestionnaireEntry>>> = {
    ...state,
  };
  for (const childId of stale) delete next[childId];
  return next;
}

export function isEmptyQuestionnaireAnswers(
  state: QuestionnaireAnswersState
): boolean {
  return Object.keys(state).length === 0;
}

/** 인적사항 입력 칸 값(없으면 "") */
export function respondentValue(
  entry: QuestionnaireEntry | null,
  key: EditableRespondentFieldKey
): string {
  return entry?.respondent[key] ?? "";
}
