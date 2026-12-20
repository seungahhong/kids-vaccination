// 도메인 타입(타입 전용, 설계서 §4.1). 원본 src/types/index.ts를 이식하고 AI 상담용 메시지 타입을 제거했다(FR-13).
// 원본 Theme은 ThemePreference로 개명했다.

export type Locale = "ko" | "en" | "ja" | "zh";

export type LocalizedText = {
  readonly ko: string;
  readonly en: string;
  readonly ja: string;
  readonly zh: string;
};

/**
 * 기간 계산 방식(2026-12-10 건강검진·구강검진 추가). 없으면 접종 규칙이다: 시작 = minMonths개월이 되는 날, 끝 = maxMonths개월이 되는 날.
 * - days: 생후 minDays일 ~ maxDays일(영유아 건강검진 1차 14~35일)
 * - throughMaxMonth: 시작 = minMonths개월이 되는 날, 끝 = maxMonths개월이 "끝나는 날" = (maxMonths + 1)개월이 되는 날의 전날
 *   (보건복지부 고시 「건강검진 실시기준」 별표 3 각주 1을 개월 차수에 적용한 해석)
 * - schoolYear: 학년 기준(학생 건강검진). 입학 학년도 + gradeIndex 학년도의 3월 1일 ~ 이듬해 2월 말일.
 *   입학 학년도는 만 6세가 된 해의 다음 해(초·중등교육법 제13조)라 출생 연도 + 7이다. 조기 입학·입학 유예는 반영하지 않는다
 */
export type AgePeriod =
  | {
      readonly type: "days";
      readonly minDays: number;
      readonly maxDays: number;
    }
  | { readonly type: "throughMaxMonth" }
  | { readonly type: "schoolYear"; readonly gradeIndex: number };

export type RecommendedAge = {
  /** 시작 월령. 일정 목록의 월령 그룹 기준이다(schoolYear는 실제 시작일로 다시 센다) */
  readonly minMonths: number;
  readonly maxMonths?: number;
  readonly label: LocalizedText;
  readonly period?: AgePeriod;
};

/** 일정 종류(2026-12-10): vaccination = 예방접종, checkup = 영유아·학생 건강검진, dental = 영유아 구강검진 */
export type ScheduleKind = "vaccination" | "checkup" | "dental";

/**
 * 일정 탭(2026-12-13 사용자 결정: 접종과 검진을 하단 탭으로 나눔). vaccination = 접종 탭(/schedule),
 * checkup = 검진 탭(/checkups, 건강검진과 구강검진을 함께 보인다)
 */
export type ScheduleTab = "vaccination" | "checkup";

/** national = 국가예방접종(필수·무료 지원), optional = 기타예방접종(선택·유료) */
export type VaccinationCategory = "national" | "optional";

export type VaccineDose = {
  readonly doseNumber: number;
  readonly recommendedAge: RecommendedAge;
  /** 이 회차만 분류가 다를 때(예: 수두 2차는 선택). 없으면 백신의 category */
  readonly category?: VaccinationCategory;
  /** 회차 이름("n차" 대신, 예: 학생 건강검진 "초등학교 1학년") */
  readonly title?: LocalizedText;
};

/**
 * 일정 하나(백신 또는 검진). 이름은 처음부터 백신용이었고, 2026-12-10에 같은 모양으로 검진(kind checkup·dental)도 담는다.
 * 검진에는 질병·부작용이 없어 disease·sideEffects를 두지 않는다(백신은 데이터 검증이 둘을 요구한다).
 */
export type Vaccination = {
  readonly id: string;
  /** 없으면 vaccination */
  readonly kind?: ScheduleKind;
  readonly name: LocalizedText;
  readonly disease?: LocalizedText;
  readonly category: VaccinationCategory;
  readonly doses: readonly VaccineDose[];
  readonly description: LocalizedText;
  readonly detailedDescription: LocalizedText;
  readonly sideEffects?: LocalizedText;
  readonly notes: LocalizedText;
};

export type VaccinationData = {
  /** 데이터를 출처(질병관리청 지침·학회 권고)와 마지막으로 대조한 날. 면책 문구 옆에 표시한다 */
  readonly updatedAt: IsoDate;
  readonly vaccinations: readonly Vaccination[];
};

declare const isoDateBrand: unique symbol;
/** 달력상 유효한 'YYYY-MM-DD'. parseIsoDate/isIsoDate/toIsoDate(src/lib/date.ts)로만 만든다 */
export type IsoDate = string & { readonly [isoDateBrand]: true };

/** 생년월일 허용 범위. 둘 다 로컬 자정 */
export type DateRange = { readonly min: Date; readonly max: Date };

export type ScheduleStatus = "past" | "soon" | "upcoming";
export type ScheduleFilter = "all" | "upcoming" | "past";

/** `${vaccination.id}-${doseNumber}` (예: "hepb-2") */
export type ScheduleItemId = `${string}-${number}`;

export type ScheduleItem = {
  readonly id: ScheduleItemId;
  readonly vaccination: Vaccination;
  readonly dose: VaccineDose;
  /** 로컬 자정 */
  readonly scheduledDate: Date;
  /** 로컬 자정 */
  readonly scheduledEndDate?: Date;
  readonly status: ScheduleStatus;
  /** 월령 그룹 기준. 보통 minMonths이고, 학년 기준 검진은 생년월일부터 실제 시작일까지 꽉 찬 개월 수다 */
  readonly ageMonths: number;
};

export type ScheduleGroup = {
  readonly minMonths: number;
  readonly items: readonly ScheduleItem[];
};

declare const childIdBrand: unique symbol;
/** 아이 id. isChildId·createChildId(src/lib/children.ts)로만 만든다(FR-16) */
export type ChildId = string & { readonly [childIdBrand]: true };

/** 저장된 아이 한 명(FR-16, U-26). 이름은 선택이고, 없으면 화면에 생년월일을 보인다 */
export type Child = {
  readonly id: ChildId;
  readonly name?: string;
  readonly birthdate: IsoDate;
  /** 접종 완료 체크한 일정 항목(FR-14). 아이마다 따로다 */
  readonly completed: readonly ScheduleItemId[];
};

/** 저장된 아이 목록과 지금 일정을 보여 주는 아이 */
export type ChildrenState = {
  readonly activeId: ChildId | null;
  readonly children: readonly Child[];
};

/**
 * 일정 목록 구역. upcoming = 접종할 항목(soon|upcoming, 완료 체크 전), completed = 완료 체크한 soon|upcoming 항목(U-19),
 * past = 지난 항목(완료 체크와 무관하게 제자리, U-20)
 */
export type ScheduleSectionKind = "upcoming" | "completed" | "past";

export type ScheduleSection = {
  readonly kind: ScheduleSectionKind;
  readonly groups: readonly ScheduleGroup[];
};

/** 사용자가 고른 테마. 라이트·다크 2개다(v1.5 U-24: "시스템"을 없애고 라이트로 합쳤다. OS 색 모드는 따르지 않는다) */
export type ThemePreference = "light" | "dark";
export type ColorScheme = "light" | "dark";

// ---------------------------------------------------------------------------
// 문진표(2026-12-13): 건강검진·구강검진 문진표 데이터(src/data/questionnaires/*.json)와 아이별 답
// ---------------------------------------------------------------------------

/** 서식을 누가 작성하는지. student = 학생 본인 작성 서식(중·고등학생용) */
export type QuestionnaireRespondent = "guardian" | "student";

/**
 * 서식 머리 인적사항 칸의 어휘. childName·childBirthdate는 앱이 아이 정보로 채우고(읽기 전용),
 * residentNumber는 앱에 입력받지도 저장하지도 않는다(출력한 종이에 직접 적는다). 나머지는 사용자가 입력한다(선택)
 */
export type RespondentFieldKey =
  | "childName"
  | "childBirthdate"
  | "childSex"
  | "residentNumber"
  | "guardianName"
  | "relationship"
  | "guardianPhone"
  | "email"
  | "schoolName"
  | "gradeClassNumber"
  | "respondentInfo";

/** 사용자가 입력해 저장하는 인적사항 칸(아이 정보로 채우는 칸과 주민등록번호를 뺀 것) */
export type EditableRespondentFieldKey = Exclude<
  RespondentFieldKey,
  "childName" | "childBirthdate" | "residentNumber"
>;

export type ChildSex = "male" | "female";

export type RespondentField = {
  readonly key: RespondentFieldKey;
  /** 서식의 한국어 원문(인쇄용). 화면 이름은 key로 번역한다 */
  readonly label: string;
};

export type QuestionnaireChoiceOption = {
  readonly label: LocalizedText;
  /** 이 보기를 고르면 나타나는 덧붙임 입력 칸의 안내(서식의 보기 안 빈칸) */
  readonly detail?: LocalizedText;
};

export type QuestionnaireInput =
  | {
      readonly type: "choice";
      /** true면 여러 개를 고른다(체크박스), false면 하나(라디오) */
      readonly multiple: boolean;
      readonly options: readonly QuestionnaireChoiceOption[];
    }
  | { readonly type: "text"; readonly multiline: boolean }
  | { readonly type: "number"; readonly unit?: LocalizedText }
  | { readonly type: "date" }
  | {
      readonly type: "grid";
      readonly rows: readonly LocalizedText[];
      readonly columns: readonly LocalizedText[];
      /** number = 칸마다 값, choice = 행마다 열 하나를 고른다 */
      readonly cell: "number" | "choice";
    };

/** 아이 정보로 미리 채우는 문항(읽기 전용, 저장하지 않음) */
export type QuestionnairePrefill = "childName" | "childBirthdate";

export type QuestionnaireItem = {
  /** 서식 안에서 유일. ^s[0-9]+-q[0-9a-z]+(-[0-9a-z]+)*$ */
  readonly id: string;
  /** 서식의 번호 그대로(끝 점 없음). 번호가 없으면 "" */
  readonly number: string;
  readonly text: LocalizedText;
  /** 쉬운 설명 */
  readonly help: LocalizedText;
  /** 서식의 조건·각주 */
  readonly note?: LocalizedText;
  readonly prefill?: QuestionnairePrefill;
  readonly input: QuestionnaireInput;
};

export type QuestionnaireSection = {
  /** 서식 안에서 유일. ^s[0-9]+$ */
  readonly id: string;
  /** 서식에 제목이 없으면 null */
  readonly title: LocalizedText | null;
  readonly items: readonly QuestionnaireItem[];
};

/** 문진표가 붙는 일정 회차(SCHEDULE_ENTRIES의 id와 doseNumber) */
export type QuestionnaireTarget = {
  readonly entryId: string;
  readonly doseNumbers: readonly number[];
};

export type Questionnaire = {
  /** ^[a-z0-9]+(-[a-z0-9]+)*$ */
  readonly id: string;
  /** 문항 구조를 바꾸면 올린다. 저장된 답의 formVersion이 다르면 그 답은 버린다 */
  readonly version: number;
  readonly title: LocalizedText;
  /** 서식 번호 원문(인쇄용, 한국어) */
  readonly formNumber: string;
  /** 근거 법령(인쇄용, 한국어) */
  readonly legalBasis: string;
  /** 서식 PDF 주소(기록용. 앱은 열지 않고 인쇄 문서에도 넣지 않는다) */
  readonly sourceUrl: string;
  readonly respondent: QuestionnaireRespondent;
  /** 발달선별검사(K-DST)가 함께 있는 차수(영유아 건강검진 3~8차). 문항은 넣지 않고 안내만 한다 */
  readonly includesKdst: boolean;
  readonly appliesTo: readonly QuestionnaireTarget[];
  readonly intro: LocalizedText;
  readonly respondentFields: readonly RespondentField[];
  readonly sections: readonly QuestionnaireSection[];
};

/**
 * 문항 하나의 답(저장 형식 그대로). 어느 모양인지는 키로 구분한다.
 * - { choice, detail? }: 하나 고르기(보기 번호 0부터). detail은 그 보기의 덧붙임 칸 값
 * - { choices, details? }: 여러 개 고르기. details는 보기 번호(문자열) → 덧붙임 칸 값
 * - { text }: text·number·date(YYYY-MM-DD 문자열, 형식이 아니어도 저장)
 * - { cells }: grid. number = "행-열" → 값, choice = "행" → 고른 열 번호(문자열)
 */
export type QuestionnaireAnswer =
  | { readonly choice: number; readonly detail?: string }
  | {
      readonly choices: readonly number[];
      readonly details?: Readonly<Record<string, string>>;
    }
  | { readonly text: string }
  | { readonly cells: Readonly<Record<string, string>> };

/** 사용자가 입력한 인적사항. childSex만 값이 정해져 있다 */
export type RespondentValues = {
  readonly [K in EditableRespondentFieldKey]?: K extends "childSex"
    ? ChildSex
    : string;
};

/** 아이 한 명의 문진표 하나에 대한 답 */
export type QuestionnaireEntry = {
  readonly formVersion: number;
  /** 마지막으로 고친 날 */
  readonly updatedAt: IsoDate;
  readonly respondent: RespondentValues;
  /** 문항 id → 답 */
  readonly answers: Readonly<Record<string, QuestionnaireAnswer>>;
};

/** 저장된 문진표 답 전체: 아이 id → 문진표 id → 답 */
export type QuestionnaireAnswersState = Readonly<
  Record<string, Readonly<Record<string, QuestionnaireEntry>>>
>;
