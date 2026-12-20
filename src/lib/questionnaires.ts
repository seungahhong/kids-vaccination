import { QUESTIONNAIRE_FORMS } from "@/data/questionnaires";
import { LOCALES } from "@/lib/locale";
import { CHECKUPS } from "@/lib/vaccinationData";
import type {
  EditableRespondentFieldKey,
  Questionnaire,
  QuestionnaireAnswer,
  QuestionnaireEntry,
  QuestionnaireItem,
  QuestionnairePrefill,
  RespondentFieldKey,
  Vaccination,
} from "@/types";

// 문진표 데이터(2026-12-13 사용자 요청: 건강검진·구강검진 문진표 작성·출력). React·RN을 import하지 않는다(ESLint 순수 레이어).
// 서식 15개(src/data/questionnaires/*.json, 묶음은 index.ts)를 모듈 로드 때 한 번 검증하고, 어긋나면 throw한다(vaccinationData.ts와
// 같은 방식: 개발 중 바로 드러난다). 검증·조회·진행률 함수는 서식 목록을 인자로 받아 테스트가 작은 fixture 서식으로 쓸 수 있다.
// 문항 원문은 .claude/reports/research/questionnaires/의 조사 결과가 기준이고, 여기서는 구조만 본다(원문을 지어내지 않는다).

export type QuestionnaireValidation =
  | { readonly ok: true; readonly forms: readonly Questionnaire[] }
  | { readonly ok: false; readonly errors: readonly string[] };

const QUESTIONNAIRE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SECTION_ID = /^s[0-9]+$/;
const ITEM_ID = /^s[0-9]+-q[0-9a-z]+(-[0-9a-z]+)*$/;

/** 인적사항 칸 어휘(서식에 나오는 칸만 쓴다) */
export const RESPONDENT_FIELD_KEYS: readonly RespondentFieldKey[] = [
  "childName",
  "childBirthdate",
  "childSex",
  "residentNumber",
  "guardianName",
  "relationship",
  "guardianPhone",
  "email",
  "schoolName",
  "gradeClassNumber",
  "respondentInfo",
];

/**
 * 사용자가 입력해 저장하는 칸. childName·childBirthdate는 아이 정보로 채우고,
 * residentNumber(주민등록번호)는 개인정보 보호를 위해 앱에 입력받지도 저장하지도 않는다(출력한 종이에 직접 적는다)
 */
export const EDITABLE_RESPONDENT_FIELD_KEYS: readonly EditableRespondentFieldKey[] =
  [
    "childSex",
    "guardianName",
    "relationship",
    "guardianPhone",
    "email",
    "schoolName",
    "gradeClassNumber",
    "respondentInfo",
  ];

const PREFILLS: readonly QuestionnairePrefill[] = [
  "childName",
  "childBirthdate",
];

export function isQuestionnaireId(value: string): boolean {
  return QUESTIONNAIRE_ID.test(value);
}

export function isQuestionnaireItemId(value: string): boolean {
  return ITEM_ID.test(value);
}

export function isEditableRespondentFieldKey(
  value: string
): value is EditableRespondentFieldKey {
  return EDITABLE_RESPONDENT_FIELD_KEYS.some((key) => key === value);
}

function isRespondentFieldKey(value: unknown): value is RespondentFieldKey {
  return RESPONDENT_FIELD_KEYS.some((key) => key === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

// ---------------------------------------------------------------------------
// 검증
// ---------------------------------------------------------------------------

function validateLocalizedText(
  value: unknown,
  path: string,
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(`${path}: LocalizedText 객체여야 한다`);
    return;
  }
  for (const locale of LOCALES) {
    if (!isNonEmptyString(value[locale])) {
      errors.push(`${path}.${locale}: 비어 있지 않은 문자열이어야 한다`);
    }
  }
}

function validateLocalizedList(
  value: unknown,
  path: string,
  errors: string[]
): void {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`${path}: 1개 이상의 배열이어야 한다`);
    return;
  }
  value.forEach((text: unknown, index) =>
    validateLocalizedText(text, `${path}[${index}]`, errors)
  );
}

function validateInput(value: unknown, path: string, errors: string[]): void {
  if (!isRecord(value)) {
    errors.push(`${path}: 객체여야 한다`);
    return;
  }
  switch (value.type) {
    case "choice": {
      if (typeof value.multiple !== "boolean") {
        errors.push(`${path}.multiple: boolean이어야 한다`);
      }
      const options = value.options;
      if (!Array.isArray(options) || options.length < 2) {
        errors.push(`${path}.options: 보기가 2개 이상이어야 한다`);
        return;
      }
      options.forEach((option: unknown, index) => {
        const optionPath = `${path}.options[${index}]`;
        if (!isRecord(option)) {
          errors.push(`${optionPath}: 객체여야 한다`);
          return;
        }
        validateLocalizedText(option.label, `${optionPath}.label`, errors);
        if (option.detail !== undefined) {
          validateLocalizedText(option.detail, `${optionPath}.detail`, errors);
        }
      });
      return;
    }
    case "text":
      if (typeof value.multiline !== "boolean") {
        errors.push(`${path}.multiline: boolean이어야 한다`);
      }
      return;
    case "number":
      if (value.unit !== undefined) {
        validateLocalizedText(value.unit, `${path}.unit`, errors);
      }
      return;
    case "date":
      return;
    case "grid":
      validateLocalizedList(value.rows, `${path}.rows`, errors);
      validateLocalizedList(value.columns, `${path}.columns`, errors);
      if (value.cell !== "number" && value.cell !== "choice") {
        errors.push(`${path}.cell: "number" 또는 "choice"여야 한다`);
      }
      return;
    default:
      errors.push(
        `${path}.type: "choice"·"text"·"number"·"date"·"grid" 중 하나여야 한다`
      );
  }
}

function validateItem(
  value: unknown,
  path: string,
  seenIds: Set<string>,
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(`${path}: 객체여야 한다`);
    return;
  }
  const { id } = value;
  if (typeof id !== "string" || !ITEM_ID.test(id)) {
    errors.push(`${path}.id: s<번호>-q<번호> 형식이어야 한다`);
  } else if (seenIds.has(id)) {
    errors.push(`${path}.id: 중복 문항 id '${id}'`);
  } else {
    seenIds.add(id);
  }
  if (typeof value.number !== "string") {
    errors.push(`${path}.number: 문자열이어야 한다(번호가 없으면 "")`);
  }
  validateLocalizedText(value.text, `${path}.text`, errors);
  validateLocalizedText(value.help, `${path}.help`, errors);
  if (value.note !== undefined) {
    validateLocalizedText(value.note, `${path}.note`, errors);
  }
  if (
    value.prefill !== undefined &&
    !PREFILLS.some((prefill) => prefill === value.prefill)
  ) {
    errors.push(`${path}.prefill: "childName" 또는 "childBirthdate"여야 한다`);
  }
  validateInput(value.input, `${path}.input`, errors);
}

function validateSection(
  value: unknown,
  path: string,
  seenSectionIds: Set<string>,
  seenItemIds: Set<string>,
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(`${path}: 객체여야 한다`);
    return;
  }
  const { id } = value;
  if (typeof id !== "string" || !SECTION_ID.test(id)) {
    errors.push(`${path}.id: s<번호> 형식이어야 한다`);
  } else if (seenSectionIds.has(id)) {
    errors.push(`${path}.id: 중복 구역 id '${id}'`);
  } else {
    seenSectionIds.add(id);
  }
  if (value.title !== null) {
    validateLocalizedText(value.title, `${path}.title`, errors);
  }
  const items = value.items;
  if (!Array.isArray(items) || items.length === 0) {
    errors.push(`${path}.items: 1개 이상의 배열이어야 한다`);
    return;
  }
  items.forEach((item: unknown, index) =>
    validateItem(item, `${path}.items[${index}]`, seenItemIds, errors)
  );
}

function validateRespondentFields(
  value: unknown,
  path: string,
  errors: string[]
): void {
  if (!Array.isArray(value)) {
    errors.push(`${path}: 배열이어야 한다`);
    return;
  }
  const seen = new Set<string>();
  value.forEach((field: unknown, index) => {
    const fieldPath = `${path}[${index}]`;
    if (!isRecord(field)) {
      errors.push(`${fieldPath}: 객체여야 한다`);
      return;
    }
    if (!isRespondentFieldKey(field.key)) {
      errors.push(`${fieldPath}.key: 인적사항 칸 어휘가 아니다`);
    } else if (seen.has(field.key)) {
      errors.push(`${fieldPath}.key: 중복 칸 '${field.key}'`);
    } else {
      seen.add(field.key);
    }
    if (!isNonEmptyString(field.label)) {
      errors.push(`${fieldPath}.label: 비어 있지 않은 문자열이어야 한다`);
    }
  });
}

/** appliesTo의 일정 id·회차가 실제 일정 목록에 있어야 한다(없으면 그 문진표를 열 카드가 없다) */
function validateAppliesTo(
  value: unknown,
  path: string,
  entries: readonly Vaccination[],
  errors: string[]
): void {
  if (!Array.isArray(value) || value.length === 0) {
    errors.push(`${path}: 1개 이상의 배열이어야 한다`);
    return;
  }
  value.forEach((target: unknown, index) => {
    const targetPath = `${path}[${index}]`;
    if (!isRecord(target)) {
      errors.push(`${targetPath}: 객체여야 한다`);
      return;
    }
    const entry = entries.find(({ id }) => id === target.entryId);
    if (entry === undefined) {
      errors.push(`${targetPath}.entryId: 일정 목록에 없는 id`);
      return;
    }
    const doseNumbers = target.doseNumbers;
    if (!Array.isArray(doseNumbers) || doseNumbers.length === 0) {
      errors.push(`${targetPath}.doseNumbers: 1개 이상의 배열이어야 한다`);
      return;
    }
    for (const doseNumber of doseNumbers) {
      if (
        !isPositiveInteger(doseNumber) ||
        !entry.doses.some((dose) => dose.doseNumber === doseNumber)
      ) {
        errors.push(
          `${targetPath}.doseNumbers: '${entry.id}'에 없는 회차 ${String(doseNumber)}`
        );
      }
    }
  });
}

function validateQuestionnaire(
  value: unknown,
  path: string,
  seenIds: Set<string>,
  entries: readonly Vaccination[],
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(`${path}: 객체여야 한다`);
    return;
  }
  const { id } = value;
  if (typeof id !== "string" || !QUESTIONNAIRE_ID.test(id)) {
    errors.push(`${path}.id: 소문자 영숫자를 하이픈으로 이은 형식이어야 한다`);
  } else if (seenIds.has(id)) {
    errors.push(`${path}.id: 중복 문진표 id '${id}'`);
  } else {
    seenIds.add(id);
  }
  if (!isPositiveInteger(value.version)) {
    errors.push(`${path}.version: 양의 정수여야 한다`);
  }
  validateLocalizedText(value.title, `${path}.title`, errors);
  validateLocalizedText(value.intro, `${path}.intro`, errors);
  for (const field of ["formNumber", "legalBasis"] as const) {
    if (!isNonEmptyString(value[field])) {
      errors.push(`${path}.${field}: 비어 있지 않은 문자열이어야 한다`);
    }
  }
  if (
    typeof value.sourceUrl !== "string" ||
    !value.sourceUrl.startsWith("https://")
  ) {
    errors.push(`${path}.sourceUrl: https:// 주소여야 한다`);
  }
  if (value.respondent !== "guardian" && value.respondent !== "student") {
    errors.push(`${path}.respondent: "guardian" 또는 "student"여야 한다`);
  }
  if (typeof value.includesKdst !== "boolean") {
    errors.push(`${path}.includesKdst: boolean이어야 한다`);
  }
  validateAppliesTo(value.appliesTo, `${path}.appliesTo`, entries, errors);
  validateRespondentFields(
    value.respondentFields,
    `${path}.respondentFields`,
    errors
  );
  const sections = value.sections;
  if (!Array.isArray(sections) || sections.length === 0) {
    errors.push(`${path}.sections: 1개 이상의 배열이어야 한다`);
    return;
  }
  const seenSectionIds = new Set<string>();
  const seenItemIds = new Set<string>();
  sections.forEach((section: unknown, index) =>
    validateSection(
      section,
      `${path}.sections[${index}]`,
      seenSectionIds,
      seenItemIds,
      errors
    )
  );
}

/** 서식 목록 검증. entries는 appliesTo를 대조할 일정 목록이다 */
export function validateQuestionnaires(
  value: unknown,
  entries: readonly Vaccination[]
): QuestionnaireValidation {
  if (!Array.isArray(value)) {
    return { ok: false, errors: ["문진표 목록은 배열이어야 한다"] };
  }
  const errors: string[] = [];
  const seenIds = new Set<string>();
  value.forEach((form: unknown, index) => {
    const path = isRecord(form) && typeof form.id === "string" ? form.id : "";
    validateQuestionnaire(
      form,
      `questionnaires[${index}]${path === "" ? "" : `(${path})`}`,
      seenIds,
      entries,
      errors
    );
  });
  if (errors.length > 0) return { ok: false, errors };
  // 위 구조 검사가 Questionnaire의 모든 필드(타입·형식·비어 있지 않음·일정 대조)를 확인했으므로 좁힌다
  return { ok: true, forms: value as readonly Questionnaire[] };
}

/** 검증을 통과한 서식 목록. 실패하면 throw */
export function loadQuestionnaires(
  value: unknown,
  entries: readonly Vaccination[]
): readonly Questionnaire[] {
  const result = validateQuestionnaires(value, entries);
  if (!result.ok) {
    throw new Error(`문진표 데이터 검증 실패: ${result.errors.join("; ")}`);
  }
  return result.forms;
}

/**
 * 모듈 로드 시 1회 검증한 문진표 15개(영유아 건강검진 8·영유아 구강검진 4·학생 3).
 * appliesTo는 검진 일정(CHECKUPS, SCHEDULE_ENTRIES의 검진 부분)과 대조한다: 문진표는 검진 카드에만 붙는다.
 * SCHEDULE_ENTRIES를 일부만 남기는 화면 테스트(schedule-focus)도 이 검증을 깨지 않는다
 */
export const QUESTIONNAIRES: readonly Questionnaire[] = loadQuestionnaires(
  QUESTIONNAIRE_FORMS,
  CHECKUPS
);

// ---------------------------------------------------------------------------
// 조회
// ---------------------------------------------------------------------------

/** 일정 회차(entryId·doseNumber)에 붙는 문진표들(데이터 순서). 학생 건강검진은 문진표 + 구강검진 문진표 2개다 */
export function questionnairesFor(
  entryId: string,
  doseNumber: number,
  forms: readonly Questionnaire[] = QUESTIONNAIRES
): readonly Questionnaire[] {
  return forms.filter((form) =>
    form.appliesTo.some(
      (target) =>
        target.entryId === entryId && target.doseNumbers.includes(doseNumber)
    )
  );
}

export function findQuestionnaire(
  id: string,
  forms: readonly Questionnaire[] = QUESTIONNAIRES
): Questionnaire | null {
  return forms.find((form) => form.id === id) ?? null;
}

/** 서식의 모든 문항(구역 순서대로 펼침) */
export function questionnaireItems(
  form: Questionnaire
): readonly QuestionnaireItem[] {
  return form.sections.flatMap((section) => section.items);
}

export function findQuestionnaireItem(
  form: Questionnaire,
  itemId: string
): QuestionnaireItem | null {
  return questionnaireItems(form).find((item) => item.id === itemId) ?? null;
}

// ---------------------------------------------------------------------------
// 진행률
// ---------------------------------------------------------------------------

/** 답이 채워졌는지. 다중 선택은 하나 이상, 글은 공백이 아닌 글자, 표는 칸 하나라도 채우면 답한 것이다(덧붙임 칸은 세지 않는다) */
export function isAnswerFilled(answer: QuestionnaireAnswer): boolean {
  if ("choice" in answer) return true;
  if ("choices" in answer) return answer.choices.length > 0;
  if ("text" in answer) return answer.text.trim() !== "";
  return Object.values(answer.cells).some((value) => value.trim() !== "");
}

/** 사용자가 답하는 문항(아이 정보로 미리 채우는 문항은 앱이 채우므로 뺀다) */
function answerableItems(form: Questionnaire): readonly QuestionnaireItem[] {
  return questionnaireItems(form).filter((item) => item.prefill === undefined);
}

/** 진행 표시의 분모: 사용자가 답하는 문항 수 */
export function totalCount(form: Questionnaire): number {
  return answerableItems(form).length;
}

/**
 * 진행 표시의 분자: 답이 채워진 문항 수. entry는 현재 서식과 대조해 거른 답(questionnaireAnswers.ts의 usableEntry)을 넘긴다.
 * 서식에 없는 문항의 답은 세지 않는다
 */
export function answeredCount(
  form: Questionnaire,
  entry: QuestionnaireEntry | null
): number {
  if (entry === null) return 0;
  return answerableItems(form).filter((item) => {
    const answer = entry.answers[item.id];
    return answer !== undefined && isAnswerFilled(answer);
  }).length;
}
