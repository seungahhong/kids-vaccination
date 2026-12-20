import type { LocalizedText, Questionnaire } from "@/types";

// 문진표 테스트 fixture(2026-12-13). 실제 서식 15개(src/data/questionnaires)와 따로, 입력 형식을 모두 한 번씩 담은 작은 서식이다.
// src/lib의 검증·답·인쇄 문서 테스트와 Context 테스트가 함께 쓴다. 문구는 실제 서식 원문이 아니다(테스트용).

/** 4개 언어 글자. 한국어 외에는 언어 표시를 붙인다 */
export function text(ko: string): LocalizedText {
  return { ko, en: `${ko} (en)`, ja: `${ko} (ja)`, zh: `${ko} (zh)` };
}

export const FIXTURE_FORM: Questionnaire = {
  id: "test-form",
  version: 2,
  title: text("시험 문진표"),
  formNumber: "시험 규칙 [별지 제1호 서식]",
  legalBasis: "시험 고시 제1호",
  sourceUrl: "https://example.org/form.pdf",
  respondent: "guardian",
  includesKdst: true,
  appliesTo: [{ entryId: "infant-checkup", doseNumbers: [1, 2] }],
  intro: text("시험 소개"),
  respondentFields: [
    { key: "childName", label: "수검자 성명" },
    { key: "childBirthdate", label: "생년월일" },
    { key: "childSex", label: "성별" },
    { key: "residentNumber", label: "주민등록번호" },
    { key: "guardianName", label: "보호자 성명" },
    { key: "relationship", label: "관계" },
  ],
  sections: [
    {
      id: "s1",
      title: null,
      items: [
        {
          id: "s1-q1",
          number: "1",
          text: text("미숙아로 태어났습니까?"),
          help: text("쉬운 설명 1"),
          note: text("※ 조건 각주"),
          input: {
            type: "choice",
            multiple: false,
            options: [
              { label: text("① 예"), detail: text("재태연령") },
              { label: text("② 아니오") },
            ],
          },
        },
        {
          id: "s1-q2",
          number: "2",
          text: text("해당하는 것을 모두 고르세요"),
          help: text("쉬운 설명 2"),
          input: {
            type: "choice",
            multiple: true,
            options: [
              { label: text("① 가") },
              { label: text("② 나") },
              { label: text("③ 기타"), detail: text("기타 내용") },
            ],
          },
        },
        {
          id: "s1-q3",
          number: "3",
          text: text("아이의 생년월일"),
          help: text("쉬운 설명 3"),
          prefill: "childBirthdate",
          input: { type: "date" },
        },
      ],
    },
    {
      id: "s2",
      title: text("둘째 구역"),
      items: [
        {
          id: "s2-q1",
          number: "1-1",
          text: text("걱정되는 점을 적어 주세요"),
          help: text("쉬운 설명 4"),
          input: { type: "text", multiline: true },
        },
        {
          id: "s2-q2",
          number: "2",
          text: text("모유를 몇 개월 먹였습니까?"),
          help: text("쉬운 설명 5"),
          input: { type: "number", unit: text("개월") },
        },
        {
          id: "s2-q3",
          number: "3",
          text: text("분만 예정일"),
          help: text("쉬운 설명 6"),
          input: { type: "date" },
        },
        {
          id: "s2-q4",
          number: "4",
          text: text("예방접종 횟수"),
          help: text("쉬운 설명 7"),
          input: {
            type: "grid",
            rows: [text("예방 접종 시행 횟수")],
            columns: [text("BCG"), text("B형간염")],
            cell: "number",
          },
        },
        {
          id: "s2-q5",
          number: "5",
          text: text("다음 증상이 있습니까?"),
          help: text("쉬운 설명 8"),
          input: {
            type: "grid",
            rows: [text("기침"), text("두통")],
            columns: [text("예"), text("아니오")],
            cell: "choice",
          },
        },
        {
          id: "s2-q6",
          number: "",
          text: text("키"),
          help: text("쉬운 설명 9"),
          input: { type: "number" },
        },
        {
          id: "s2-q7",
          number: "7",
          text: text("아이 이름"),
          help: text("쉬운 설명 10"),
          prefill: "childName",
          input: { type: "text", multiline: false },
        },
      ],
    },
  ],
};

/** 인적사항 칸이 없고 K-DST가 없는 두 번째 fixture(학생 회차) */
export const FIXTURE_FORM_SCHOOL: Questionnaire = {
  ...FIXTURE_FORM,
  id: "test-school",
  version: 1,
  respondent: "student",
  includesKdst: false,
  appliesTo: [{ entryId: "school-checkup", doseNumbers: [3, 4] }],
  respondentFields: [],
  sections: [
    {
      id: "s1",
      title: null,
      items: [
        {
          id: "s1-q1",
          number: "1",
          text: text("학교 문항"),
          help: text("쉬운 설명"),
          input: { type: "text", multiline: false },
        },
      ],
    },
  ],
};

export const FIXTURE_FORMS: readonly Questionnaire[] = [
  FIXTURE_FORM,
  FIXTURE_FORM_SCHOOL,
];
