import rawCheckups from "@/data/checkups.json";
import rawData from "@/data/vaccinations.json";
import { isScheduleItemId } from "@/lib/completion";
import { compareDay, isIsoDate, isoDateToDate } from "@/lib/date";
import { LOCALES } from "@/lib/locale";
import type {
  IsoDate,
  ScheduleKind,
  Vaccination,
  VaccinationCategory,
  VaccinationData,
} from "@/types";

// 접종·검진 데이터 검증(설계서 §4.2). 개수(접종 14종 41회차, 검진 4종 20회차)는 데이터 사실이므로 테스트(AC-4.5)가 단언한다.
// 검진(2026-12-10)은 src/data/checkups.json에 따로 두고 같은 모양(Vaccination)으로 검증한 뒤 접종 뒤에 이어 붙인다.

export type DataValidation =
  | { readonly ok: true; readonly data: VaccinationData }
  | { readonly ok: false; readonly errors: readonly string[] };

const VACCINATION_TEXT_FIELDS = [
  "name",
  "description",
  "detailedDescription",
  "notes",
] as const;

/** 백신에만 있는 글(검진에는 질병·부작용이 없다). 검진에 있으면 검사만 한다 */
const VACCINE_ONLY_TEXT_FIELDS = ["disease", "sideEffects"] as const;

const SCHEDULE_KINDS: readonly ScheduleKind[] = [
  "vaccination",
  "checkup",
  "dental",
];

function isScheduleKind(value: unknown): value is ScheduleKind {
  return SCHEDULE_KINDS.some((kind) => kind === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

const VACCINATION_CATEGORIES: readonly VaccinationCategory[] = [
  "national",
  "optional",
];

function isVaccinationCategory(value: unknown): value is VaccinationCategory {
  return VACCINATION_CATEGORIES.some((category) => category === value);
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function validateLocalizedText(
  value: unknown,
  path: string,
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(`${path}: LocalizedText 객체여야 한다`);
    return;
  }
  for (const key of LOCALES) {
    if (!isNonEmptyString(value[key])) {
      errors.push(`${path}.${key}: 비어 있지 않은 문자열이어야 한다`);
    }
  }
}

function validateRecommendedAge(
  value: unknown,
  path: string,
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(`${path}: 객체여야 한다`);
    return;
  }
  const min = value.minMonths;
  const max = value.maxMonths;
  if (!isInteger(min) || min < 0) {
    errors.push(`${path}.minMonths: 0 이상 정수여야 한다`);
  }
  if (max !== undefined && !isInteger(max)) {
    errors.push(`${path}.maxMonths: 정수여야 한다`);
  }
  if (isInteger(min) && isInteger(max) && max < min) {
    errors.push(`${path}.maxMonths: minMonths 이상이어야 한다`);
  }
  validateLocalizedText(value.label, `${path}.label`, errors);
  if (value.period !== undefined) {
    validatePeriod(value.period, max, `${path}.period`, errors);
  }
}

/** 기간 계산 방식(AgePeriod). throughMaxMonth는 끝 월령(maxMonths)이 있어야 끝날을 셀 수 있다 */
function validatePeriod(
  value: unknown,
  maxMonths: unknown,
  path: string,
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(`${path}: 객체여야 한다`);
    return;
  }
  switch (value.type) {
    case "days": {
      const { minDays, maxDays } = value;
      if (
        !isInteger(minDays) ||
        !isInteger(maxDays) ||
        minDays < 0 ||
        maxDays < minDays
      ) {
        errors.push(`${path}: 0 ≤ minDays ≤ maxDays인 정수여야 한다`);
      }
      return;
    }
    case "throughMaxMonth":
      if (!isInteger(maxMonths)) {
        errors.push(`${path}: throughMaxMonth는 maxMonths가 있어야 한다`);
      }
      return;
    case "schoolYear":
      if (!isInteger(value.gradeIndex) || value.gradeIndex < 0) {
        errors.push(`${path}.gradeIndex: 0 이상 정수여야 한다`);
      }
      return;
    default:
      errors.push(
        `${path}.type: "days"·"throughMaxMonth"·"schoolYear" 중 하나여야 한다`
      );
  }
}

/**
 * 회차 번호는 백신 안에서 유일해야 한다. 일정 항목 id·React key·testID가 `${백신 id}-${doseNumber}`라
 * 번호가 겹치면 카드 두 장이 같은 id를 갖는다(R1-17). seenDoseNumbers는 백신마다 새로 만든다.
 */
function validateDose(
  value: unknown,
  path: string,
  seenDoseNumbers: Set<number>,
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(`${path}: 객체여야 한다`);
    return;
  }
  const doseNumber = value.doseNumber;
  if (!isInteger(doseNumber) || doseNumber < 1) {
    errors.push(`${path}.doseNumber: 양의 정수여야 한다`);
  } else if (seenDoseNumbers.has(doseNumber)) {
    errors.push(`${path}.doseNumber: 중복 회차 번호 ${doseNumber}`);
  } else {
    seenDoseNumbers.add(doseNumber);
  }
  validateRecommendedAge(
    value.recommendedAge,
    `${path}.recommendedAge`,
    errors
  );
  if (value.category !== undefined && !isVaccinationCategory(value.category)) {
    errors.push(
      `${path}.category: 있으면 "national" 또는 "optional"이어야 한다`
    );
  }
  if (value.title !== undefined) {
    validateLocalizedText(value.title, `${path}.title`, errors);
  }
}

function validateVaccination(
  value: unknown,
  path: string,
  seenIds: Set<string>,
  errors: string[]
): void {
  if (!isRecord(value)) {
    errors.push(`${path}: 객체여야 한다`);
    return;
  }
  if (!isNonEmptyString(value.id)) {
    errors.push(`${path}.id: 비어 있지 않은 문자열이어야 한다`);
  } else if (seenIds.has(value.id)) {
    errors.push(`${path}.id: 중복 id '${value.id}'`);
  } else {
    seenIds.add(value.id);
  }
  if (value.kind !== undefined && !isScheduleKind(value.kind)) {
    errors.push(
      `${path}.kind: 있으면 "vaccination"·"checkup"·"dental" 중 하나여야 한다`
    );
  }
  const isVaccine = value.kind === undefined || value.kind === "vaccination";
  for (const field of VACCINATION_TEXT_FIELDS) {
    validateLocalizedText(value[field], `${path}.${field}`, errors);
  }
  for (const field of VACCINE_ONLY_TEXT_FIELDS) {
    if (isVaccine || value[field] !== undefined) {
      validateLocalizedText(value[field], `${path}.${field}`, errors);
    }
  }
  if (!isVaccinationCategory(value.category)) {
    errors.push(`${path}.category: "national" 또는 "optional"이어야 한다`);
  }
  const doses = value.doses;
  if (!Array.isArray(doses) || doses.length === 0) {
    errors.push(`${path}.doses: 1개 이상의 배열이어야 한다`);
    return;
  }
  const seenDoseNumbers = new Set<number>();
  doses.forEach((dose: unknown, index) =>
    validateDose(dose, `${path}.doses[${index}]`, seenDoseNumbers, errors)
  );
  // 완료 기록 저장 형식(isScheduleItemId)과 맞아야 한다. 어긋나면 그 항목을 체크한 아이 목록이 다음 실행 때 손상 값으로 읽힌다
  if (isNonEmptyString(value.id) && !isScheduleItemId(`${value.id}-1`)) {
    errors.push(
      `${path}.id: 소문자로 시작하는 영숫자를 하이픈으로 이은 형식이어야 한다(완료 기록 형식)`
    );
  }
}

export function validateVaccinationData(value: unknown): DataValidation {
  if (!isRecord(value)) {
    return { ok: false, errors: ["최상위 값은 객체여야 한다"] };
  }
  const list = value.vaccinations;
  if (!Array.isArray(list)) {
    return { ok: false, errors: ["vaccinations는 배열이어야 한다"] };
  }
  const errors: string[] = [];
  const updatedAt = value.updatedAt;
  if (typeof updatedAt !== "string" || !isIsoDate(updatedAt)) {
    errors.push("updatedAt: 'YYYY-MM-DD' 날짜여야 한다");
  }
  const seenIds = new Set<string>();
  list.forEach((item: unknown, index) =>
    validateVaccination(item, `vaccinations[${index}]`, seenIds, errors)
  );
  if (errors.length > 0) return { ok: false, errors };
  // 위 구조 검사가 VaccinationData의 모든 필드(타입·비어 있지 않음·범위)를 확인했으므로 좁힌다
  return { ok: true, data: value as VaccinationData };
}

export function isVaccinationData(value: unknown): value is VaccinationData {
  return validateVaccinationData(value).ok;
}

/** 검증을 통과한 접종 데이터. 실패하면 throw(개발 중 즉시 발견, 설계서 §6.1) */
export function loadVaccinationData(value: unknown): VaccinationData {
  const result = validateVaccinationData(value);
  if (!result.ok) {
    throw new Error(`vaccinations.json 검증 실패: ${result.errors.join("; ")}`);
  }
  return result.data;
}

/** 검증을 통과한 백신 목록. 실패하면 throw */
export function loadVaccinations(value: unknown): readonly Vaccination[] {
  return loadVaccinationData(value).vaccinations;
}

/** 검진 데이터(checkups.json, 목록 키 checkups). 접종과 같은 모양이라 같은 검증을 거친다. 실패하면 throw */
export function loadCheckupData(value: unknown): VaccinationData {
  const list = isRecord(value) ? value.checkups : undefined;
  const result = validateVaccinationData(
    isRecord(value) ? { updatedAt: value.updatedAt, vaccinations: list } : value
  );
  if (!result.ok) {
    throw new Error(`checkups.json 검증 실패: ${result.errors.join("; ")}`);
  }
  return result.data;
}

/**
 * 접종 뒤에 검진을 이어 붙인 일정 목록. id가 겹치면 완료 기록·testID가 섞이므로 throw한다.
 * 시작일이 같은 항목은 이 순서(접종 먼저)대로 놓인다(generateSchedule의 2단 키)
 */
export function mergeScheduleEntries(
  vaccinations: readonly Vaccination[],
  checkups: readonly Vaccination[]
): readonly Vaccination[] {
  const ids = new Set(vaccinations.map(({ id }) => id));
  for (const { id } of checkups) {
    if (ids.has(id)) throw new Error(`접종·검진 id 중복: '${id}'`);
  }
  return [...vaccinations, ...checkups];
}

/** 둘 중 늦은 날 */
export function laterIsoDate(a: IsoDate, b: IsoDate): IsoDate {
  return compareDay(isoDateToDate(a), isoDateToDate(b)) >= 0 ? a : b;
}

const DATA = loadVaccinationData(rawData);
const CHECKUP_DATA = loadCheckupData(rawCheckups);

/** 모듈 로드 시 1회 검증한 접종 데이터(14종 41회차) */
export const VACCINATIONS: readonly Vaccination[] = DATA.vaccinations;

/** 모듈 로드 시 1회 검증한 검진 데이터(영유아 건강검진 8회·영유아 구강검진 4회·학생 건강검진 4회) */
export const CHECKUPS: readonly Vaccination[] = CHECKUP_DATA.vaccinations;

/** 일정 화면과 알림이 쓰는 전체 목록(접종 → 검진) */
export const SCHEDULE_ENTRIES: readonly Vaccination[] = mergeScheduleEntries(
  VACCINATIONS,
  CHECKUPS
);

/** 접종 데이터를 출처와 마지막으로 대조한 날(vaccinations.json의 updatedAt) */
export const VACCINATIONS_UPDATED_AT: IsoDate = DATA.updatedAt;

/** 접종·검진 데이터 중 출처와 마지막으로 대조한 날(설정 화면 "최종 업데이트") */
export const SCHEDULE_DATA_UPDATED_AT: IsoDate = laterIsoDate(
  DATA.updatedAt,
  CHECKUP_DATA.updatedAt
);
