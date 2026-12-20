import { toIsoDate } from "@/lib/date";
import {
  answeredCount,
  EDITABLE_RESPONDENT_FIELD_KEYS,
  findQuestionnaire,
  findQuestionnaireItem,
  isAnswerFilled,
  isEditableRespondentFieldKey,
  isQuestionnaireId,
  isQuestionnaireItemId,
  loadQuestionnaires,
  QUESTIONNAIRES,
  questionnaireItems,
  questionnairesFor,
  totalCount,
  validateQuestionnaires,
} from "@/lib/questionnaires";
import { SCHEDULE_ENTRIES } from "@/lib/vaccinationData";
import type { QuestionnaireEntry } from "@/types";

import {
  FIXTURE_FORM,
  FIXTURE_FORM_SCHOOL,
  FIXTURE_FORMS,
} from "../../../test-utils/questionnaires";

// 문진표 데이터(2026-12-13): 구조 검증(fixture를 하나씩 망가뜨려 오류 문구 확인), 조회, 진행률, 실제 서식 15개의 데이터 사실.

type Json = Record<string, unknown>;

/** fixture 서식의 깊은 복사본(JSON). 테스트가 필드를 망가뜨린다 */
function fixture(): Json {
  return JSON.parse(JSON.stringify(FIXTURE_FORM)) as Json;
}

function at(value: unknown, ...path: (string | number)[]): Json {
  let current: unknown = value;
  for (const key of path) {
    current = (current as Record<string | number, unknown>)[key];
  }
  return current as Json;
}

function errorsOf(forms: unknown): readonly string[] {
  const result = validateQuestionnaires(forms, SCHEDULE_ENTRIES);
  return result.ok ? [] : result.errors;
}

/** 서식 하나를 고쳐 검증하고 오류 문구를 돌려준다 */
function errorsAfter(change: (form: Json) => void): string {
  const form = fixture();
  change(form);
  return errorsOf([form]).join("\n");
}

const DAY = toIsoDate(new Date(2026, 11, 13));

function entry(answers: QuestionnaireEntry["answers"]): QuestionnaireEntry {
  return { formVersion: 2, updatedAt: DAY, respondent: {}, answers };
}

describe("문진표 구조 검증", () => {
  it("fixture 서식 2개는 통과하고 그대로 돌려준다", () => {
    const result = validateQuestionnaires(FIXTURE_FORMS, SCHEDULE_ENTRIES);
    expect(result).toEqual({ ok: true, forms: FIXTURE_FORMS });
    expect(loadQuestionnaires(FIXTURE_FORMS, SCHEDULE_ENTRIES)).toBe(
      FIXTURE_FORMS
    );
  });

  it("목록이 배열이 아니면 실패하고 loadQuestionnaires는 throw한다", () => {
    expect(errorsOf({})).toEqual(["문진표 목록은 배열이어야 한다"]);
    expect(() => loadQuestionnaires(null, SCHEDULE_ENTRIES)).toThrow(
      "문진표 데이터 검증 실패"
    );
  });

  it("서식이 객체가 아니면 위치만 알린다", () => {
    expect(errorsOf([null])).toEqual(["questionnaires[0]: 객체여야 한다"]);
  });

  it("서식 id 형식·중복", () => {
    expect(errorsAfter((form) => (form.id = "Bad_Id"))).toContain(
      ".id: 소문자 영숫자를 하이픈으로 이은 형식이어야 한다"
    );
    expect(errorsOf([fixture(), fixture()]).join("\n")).toContain(
      "중복 문진표 id 'test-form'"
    );
  });

  it("머리 필드: version·title·intro·formNumber·legalBasis·sourceUrl·respondent·includesKdst", () => {
    const errors = errorsAfter((form) => {
      form.version = 0;
      form.title = "제목";
      at(form, "intro").en = " ";
      form.formNumber = "";
      delete form.legalBasis;
      form.sourceUrl = "http://example.org";
      form.respondent = "parent";
      form.includesKdst = "yes";
    });
    expect(errors).toContain(".version: 양의 정수여야 한다");
    expect(errors).toContain(".title: LocalizedText 객체여야 한다");
    expect(errors).toContain(".intro.en: 비어 있지 않은 문자열이어야 한다");
    expect(errors).toContain(".formNumber: 비어 있지 않은 문자열이어야 한다");
    expect(errors).toContain(".legalBasis: 비어 있지 않은 문자열이어야 한다");
    expect(errors).toContain(".sourceUrl: https:// 주소여야 한다");
    expect(errors).toContain('.respondent: "guardian" 또는 "student"여야 한다');
    expect(errors).toContain(".includesKdst: boolean이어야 한다");
  });

  it("appliesTo는 실제 일정 id·회차여야 한다", () => {
    expect(errorsAfter((form) => (form.appliesTo = []))).toContain(
      ".appliesTo: 1개 이상의 배열이어야 한다"
    );
    const errors = errorsAfter((form) => {
      form.appliesTo = [
        null,
        { entryId: "nope", doseNumbers: [1] },
        { entryId: "infant-checkup", doseNumbers: [] },
        { entryId: "infant-checkup", doseNumbers: [9, 1.5] },
        { entryId: "infant-checkup" },
      ];
    });
    expect(errors).toContain(".appliesTo[0]: 객체여야 한다");
    expect(errors).toContain(".appliesTo[1].entryId: 일정 목록에 없는 id");
    expect(errors).toContain(
      ".appliesTo[2].doseNumbers: 1개 이상의 배열이어야 한다"
    );
    expect(errors).toContain("'infant-checkup'에 없는 회차 9");
    expect(errors).toContain("'infant-checkup'에 없는 회차 1.5");
    expect(errors).toContain(
      ".appliesTo[4].doseNumbers: 1개 이상의 배열이어야 한다"
    );
  });

  it("respondentFields: 배열·객체·어휘·중복·label", () => {
    expect(errorsAfter((form) => (form.respondentFields = {}))).toContain(
      ".respondentFields: 배열이어야 한다"
    );
    const errors = errorsAfter((form) => {
      form.respondentFields = [
        "childName",
        { key: "address", label: "주소" },
        { key: "email", label: "이메일" },
        { key: "email", label: "" },
      ];
    });
    expect(errors).toContain(".respondentFields[0]: 객체여야 한다");
    expect(errors).toContain(
      ".respondentFields[1].key: 인적사항 칸 어휘가 아니다"
    );
    expect(errors).toContain(".respondentFields[3].key: 중복 칸 'email'");
    expect(errors).toContain(
      ".respondentFields[3].label: 비어 있지 않은 문자열이어야 한다"
    );
  });

  it("sections: 비어 있음·객체·id 형식·중복·제목·문항 없음", () => {
    expect(errorsAfter((form) => (form.sections = []))).toContain(
      ".sections: 1개 이상의 배열이어야 한다"
    );
    const errors = errorsAfter((form) => {
      const sections = form.sections as unknown[];
      sections.push(null);
      at(form, "sections", 1).id = "s1";
      at(form, "sections", 1).title = "제목";
      sections.push({ id: "section3", title: null, items: [] });
    });
    expect(errors).toContain(".sections[2]: 객체여야 한다");
    expect(errors).toContain(".sections[1].id: 중복 구역 id 's1'");
    expect(errors).toContain(".sections[1].title: LocalizedText 객체여야 한다");
    expect(errors).toContain(".sections[3].id: s<번호> 형식이어야 한다");
    expect(errors).toContain(".sections[3].items: 1개 이상의 배열이어야 한다");
  });

  it("문항: 객체·id 형식·중복(구역을 넘어서도)·번호·글·각주·prefill", () => {
    const errors = errorsAfter((form) => {
      const items: unknown = at(form, "sections", 0, "items");
      (items as unknown[]).push(null);
      at(form, "sections", 0, "items", 0).id = "q1";
      at(form, "sections", 0, "items", 1).number = 2;
      at(form, "sections", 0, "items", 1).help = undefined;
      at(form, "sections", 0, "items", 1).note = { ko: "각주" };
      at(form, "sections", 0, "items", 2).prefill = "guardianName";
      at(form, "sections", 1, "items", 0).id = "s1-q2";
    });
    expect(errors).toContain(".items[3]: 객체여야 한다");
    expect(errors).toContain(".items[0].id: s<번호>-q<번호> 형식이어야 한다");
    expect(errors).toContain(
      '.items[1].number: 문자열이어야 한다(번호가 없으면 "")'
    );
    expect(errors).toContain(".items[1].help: LocalizedText 객체여야 한다");
    expect(errors).toContain(
      ".items[1].note.en: 비어 있지 않은 문자열이어야 한다"
    );
    expect(errors).toContain(
      '.items[2].prefill: "childName" 또는 "childBirthdate"여야 한다'
    );
    expect(errors).toContain("중복 문항 id 's1-q2'");
  });

  it("입력 형식: choice·text·number·grid·알 수 없는 type", () => {
    const errors = errorsAfter((form) => {
      const s1 = (i: number) => at(form, "sections", 0, "items", i);
      const s2 = (i: number) => at(form, "sections", 1, "items", i);
      at(s1(0), "input").multiple = "no";
      at(s1(0), "input").options = [{ label: { ko: "예" } }];
      at(s1(1), "input").options = [
        null,
        { label: FIXTURE_FORM.title, detail: "칸" },
      ];
      s1(2).input = null;
      at(s2(0), "input").multiline = undefined;
      at(s2(1), "input").unit = { ko: "개월" };
      at(s2(3), "input").rows = [];
      at(s2(4), "input").columns = [FIXTURE_FORM.title, "아니오"];
      at(s2(4), "input").cell = "text";
      at(s2(5), "input").type = "range";
    });
    expect(errors).toContain(".input.multiple: boolean이어야 한다");
    expect(errors).toContain(".input.options: 보기가 2개 이상이어야 한다");
    expect(errors).toContain(".input.options[0]: 객체여야 한다");
    expect(errors).toContain(
      ".input.options[1].detail: LocalizedText 객체여야 한다"
    );
    expect(errors).toContain(".items[2].input: 객체여야 한다");
    expect(errors).toContain(".input.multiline: boolean이어야 한다");
    expect(errors).toContain(
      ".input.unit.en: 비어 있지 않은 문자열이어야 한다"
    );
    expect(errors).toContain(".input.rows: 1개 이상의 배열이어야 한다");
    expect(errors).toContain(".input.columns[1]: LocalizedText 객체여야 한다");
    expect(errors).toContain('.input.cell: "number" 또는 "choice"여야 한다');
    expect(errors).toContain(
      '.input.type: "choice"·"text"·"number"·"date"·"grid" 중 하나여야 한다'
    );
  });

  it("id 형식 가드와 입력 칸 어휘(주민등록번호·아이 이름·생년월일은 입력 칸이 아니다)", () => {
    expect(isQuestionnaireId("infant-checkup-3")).toBe(true);
    expect(isQuestionnaireId("Infant")).toBe(false);
    expect(isQuestionnaireItemId("s3-q1-1")).toBe(true);
    expect(isQuestionnaireItemId("s3-1")).toBe(false);
    expect(isEditableRespondentFieldKey("guardianPhone")).toBe(true);
    for (const key of ["residentNumber", "childName", "childBirthdate"]) {
      expect(isEditableRespondentFieldKey(key)).toBe(false);
    }
    expect(EDITABLE_RESPONDENT_FIELD_KEYS).not.toContain("residentNumber");
  });
});

describe("문진표 조회", () => {
  it("questionnairesFor는 그 일정 회차에 붙은 서식을 데이터 순서로 돌려준다", () => {
    expect(
      questionnairesFor("infant-checkup", 2, FIXTURE_FORMS).map(({ id }) => id)
    ).toEqual(["test-form"]);
    expect(
      questionnairesFor("school-checkup", 4, FIXTURE_FORMS).map(({ id }) => id)
    ).toEqual(["test-school"]);
    expect(questionnairesFor("infant-checkup", 3, FIXTURE_FORMS)).toEqual([]);
    expect(questionnairesFor("hepb", 1, FIXTURE_FORMS)).toEqual([]);
  });

  it("findQuestionnaire·questionnaireItems·findQuestionnaireItem", () => {
    expect(findQuestionnaire("test-school", FIXTURE_FORMS)).toBe(
      FIXTURE_FORM_SCHOOL
    );
    expect(findQuestionnaire("nope", FIXTURE_FORMS)).toBeNull();
    expect(questionnaireItems(FIXTURE_FORM).map(({ id }) => id)).toEqual([
      "s1-q1",
      "s1-q2",
      "s1-q3",
      "s2-q1",
      "s2-q2",
      "s2-q3",
      "s2-q4",
      "s2-q5",
      "s2-q6",
      "s2-q7",
    ]);
    expect(findQuestionnaireItem(FIXTURE_FORM, "s2-q4")?.number).toBe("4");
    expect(findQuestionnaireItem(FIXTURE_FORM, "s9-q1")).toBeNull();
  });

  it("기본 목록은 검증된 실제 서식이다", () => {
    expect(findQuestionnaire("school-dental")?.id).toBe("school-dental");
    expect(questionnairesFor("infant-dental", 1).map(({ id }) => id)).toEqual([
      "infant-dental-1",
    ]);
  });
});

describe("문진표 진행률", () => {
  it("isAnswerFilled: 단일은 늘, 다중은 하나 이상, 글은 공백이 아닌 글자, 표는 칸 하나라도", () => {
    expect(isAnswerFilled({ choice: 0 })).toBe(true);
    expect(isAnswerFilled({ choices: [] })).toBe(false);
    expect(isAnswerFilled({ choices: [1] })).toBe(true);
    expect(isAnswerFilled({ text: "  " })).toBe(false);
    expect(isAnswerFilled({ text: "3" })).toBe(true);
    expect(isAnswerFilled({ cells: { "0-0": " " } })).toBe(false);
    expect(isAnswerFilled({ cells: { "0-0": " ", "0-1": "2" } })).toBe(true);
  });

  it("totalCount는 아이 정보로 채우는 문항을 빼고, answeredCount는 채운 답만 센다(덧붙임 칸·서식 밖 문항은 세지 않음)", () => {
    expect(totalCount(FIXTURE_FORM)).toBe(8);
    expect(answeredCount(FIXTURE_FORM, null)).toBe(0);
    expect(
      answeredCount(
        FIXTURE_FORM,
        entry({
          "s1-q1": { choice: 0, detail: "35주" },
          "s1-q2": { choices: [] },
          "s1-q3": { text: "2026-01-01" },
          "s2-q1": { text: "없음" },
          "s2-q4": { cells: { "0-1": "2" } },
          "s9-q9": { text: "서식 밖" },
        })
      )
    ).toBe(3);
  });
});

describe("실제 문진표 15개 데이터 사실", () => {
  const ids = QUESTIONNAIRES.map(({ id }) => id);

  it("서식 15개: 영유아 건강검진 1~8차, 영유아 구강검진 1~4차, 학생 3개", () => {
    expect(ids).toEqual([
      "infant-checkup-1",
      "infant-checkup-2",
      "infant-checkup-3",
      "infant-checkup-4",
      "infant-checkup-5",
      "infant-checkup-6",
      "infant-checkup-7",
      "infant-checkup-8",
      "infant-dental-1",
      "infant-dental-2",
      "infant-dental-3",
      "infant-dental-4",
      "school-elementary",
      "school-secondary",
      "school-dental",
    ]);
  });

  it("서식별 문항 수", () => {
    expect(
      Object.fromEntries(
        QUESTIONNAIRES.map((form) => [form.id, questionnaireItems(form).length])
      )
    ).toEqual({
      "infant-checkup-1": 43,
      "infant-checkup-2": 39,
      "infant-checkup-3": 39,
      "infant-checkup-4": 48,
      "infant-checkup-5": 39,
      "infant-checkup-6": 36,
      "infant-checkup-7": 31,
      "infant-checkup-8": 39,
      "infant-dental-1": 15,
      "infant-dental-2": 15,
      "infant-dental-3": 15,
      "infant-dental-4": 14,
      "school-elementary": 11,
      "school-secondary": 11,
      "school-dental": 11,
    });
  });

  it("appliesTo: 영유아 차수마다 같은 번호의 서식 하나, 학생 회차마다 학생 문진표 + 구강검진 문진표", () => {
    const formsFor = (entryId: string, dose: number) =>
      questionnairesFor(entryId, dose).map(({ id }) => id);
    for (let dose = 1; dose <= 8; dose += 1) {
      expect(formsFor("infant-checkup", dose)).toEqual([
        `infant-checkup-${dose}`,
      ]);
    }
    for (let dose = 1; dose <= 4; dose += 1) {
      expect(formsFor("infant-dental", dose)).toEqual([
        `infant-dental-${dose}`,
      ]);
    }
    expect(formsFor("school-checkup", 1)).toEqual([
      "school-elementary",
      "school-dental",
    ]);
    expect(formsFor("school-checkup", 2)).toEqual([
      "school-elementary",
      "school-dental",
    ]);
    expect(formsFor("school-checkup", 3)).toEqual([
      "school-secondary",
      "school-dental",
    ]);
    expect(formsFor("school-checkup", 4)).toEqual([
      "school-secondary",
      "school-dental",
    ]);
    // 접종 카드에는 문진표가 없다
    expect(formsFor("hepb", 1)).toEqual([]);
  });

  it("K-DST 안내는 영유아 건강검진 3~8차에만 있다", () => {
    expect(
      QUESTIONNAIRES.filter((form) => form.includesKdst).map(({ id }) => id)
    ).toEqual([
      "infant-checkup-3",
      "infant-checkup-4",
      "infant-checkup-5",
      "infant-checkup-6",
      "infant-checkup-7",
      "infant-checkup-8",
    ]);
  });

  it("학생 본인 작성 서식은 중·고등학생용뿐이다", () => {
    expect(
      QUESTIONNAIRES.filter((form) => form.respondent === "student").map(
        ({ id }) => id
      )
    ).toEqual(["school-secondary"]);
  });

  it("주민등록번호 칸은 입력 대상이 아니고(앱에 저장하지 않음), 문항에도 주민등록번호를 아이 정보로 채우는 것이 없다", () => {
    const keys = QUESTIONNAIRES.flatMap((form) =>
      form.respondentFields.map(({ key }) => key)
    );
    expect(keys).toContain("residentNumber");
    expect(keys.filter(isEditableRespondentFieldKey)).not.toContain(
      "residentNumber"
    );
    for (const form of QUESTIONNAIRES) {
      for (const item of questionnaireItems(form)) {
        expect(["childName", "childBirthdate", undefined]).toContain(
          item.prefill
        );
        // 주민등록번호를 묻는 문항(입력 칸)이 없다
        expect(item.text.ko).not.toContain("주민등록번호");
      }
    }
  });
});
