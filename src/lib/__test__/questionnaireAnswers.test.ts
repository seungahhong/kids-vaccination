import { isChildId } from "@/lib/children";
import { toIsoDate } from "@/lib/date";
import {
  answerText,
  choiceDetail,
  clearForm,
  decodeQuestionnaireAnswers,
  encodeQuestionnaireAnswers,
  fitAnswer,
  gridCellKey,
  gridCellValue,
  gridChoiceOf,
  isChoiceSelected,
  isEmptyQuestionnaireAnswers,
  MAX_ANSWER_LENGTH,
  NO_QUESTIONNAIRE_ANSWERS,
  normalizeAnswer,
  pruneQuestionnaireAnswers,
  removeChildrenAnswers,
  respondentValue,
  selectChoice,
  selectGridChoice,
  setAnswer,
  setChoiceDetail,
  setGridCell,
  setRespondentField,
  storedEntry,
  textAnswer,
  toggleChoice,
  usableEntry,
} from "@/lib/questionnaireAnswers";
import type {
  ChildId,
  QuestionnaireAnswersState,
  QuestionnaireEntry,
  QuestionnaireInput,
  RespondentValues,
} from "@/types";

import {
  FIXTURE_FORM,
  FIXTURE_FORM_SCHOOL,
  text,
} from "../../../test-utils/questionnaires";

// 문진표 답 순수 모듈(2026-12-13): 저장 형식 codec(손상 → null), 현재 서식과 대조(usableEntry), 답 만들기, 상태 바꾸기.

function childId(value: string): ChildId {
  if (!isChildId(value)) throw new Error(`아이 id 형식이 아니다: ${value}`);
  return value;
}

const C1 = childId("c1");
const C2 = childId("c2");
const DAY = toIsoDate(new Date(2026, 11, 13));
const NEXT_DAY = toIsoDate(new Date(2026, 11, 14));
const LONG = "가".repeat(MAX_ANSWER_LENGTH + 5);

const ENTRY: QuestionnaireEntry = {
  formVersion: 2,
  updatedAt: DAY,
  respondent: { guardianName: "홍길동", childSex: "female" },
  answers: {
    "s1-q1": { choice: 0, detail: "35주" },
    "s1-q2": { choices: [0, 2], details: { "2": "기타" } },
    "s2-q1": { text: "없음" },
    "s2-q4": { cells: { "0-0": "1", "0-1": "3" } },
    "s2-q5": { cells: { "0": "1" } },
  },
};

const STATE: QuestionnaireAnswersState = { c1: { "test-form": ENTRY } };

function encodeRaw(value: unknown): string {
  return JSON.stringify(value);
}

/** 저장 형식의 답 하나만 바꾼 원시 JSON */
function rawWithAnswer(answer: unknown): string {
  return encodeRaw({
    v: 1,
    children: {
      c1: { "test-form": { ...ENTRY, answers: { "s1-q1": answer } } },
    },
  });
}

describe("문진표 답 저장 형식", () => {
  it("encode → decode가 같은 값을 돌려준다", () => {
    const raw = encodeQuestionnaireAnswers(STATE);
    expect(JSON.parse(raw)).toEqual({ v: 1, children: STATE });
    expect(decodeQuestionnaireAnswers(raw)).toEqual(STATE);
    expect(decodeQuestionnaireAnswers('{"v":1,"children":{}}')).toEqual({});
  });

  it("encode는 입력 칸 어휘 밖의 인적사항(주민등록번호 등)과 잘못된 성별을 쓰지 않는다", () => {
    const respondent: Record<string, unknown> = {
      guardianName: "홍길동",
      residentNumber: "000000-0000000",
      childSex: "other",
      email: 3,
    };
    const raw = encodeQuestionnaireAnswers({
      c1: {
        "test-form": {
          ...ENTRY,
          respondent: respondent as RespondentValues,
        },
      },
    });
    expect(raw).not.toContain("residentNumber");
    expect(raw).not.toContain("000000");
    expect(
      decodeQuestionnaireAnswers(raw)?.c1?.["test-form"]?.respondent
    ).toEqual({ guardianName: "홍길동" });
  });

  it.each([
    ["JSON이 아님", "{"],
    ["버전 다름", encodeRaw({ v: 2, children: {} })],
    ["children 없음", encodeRaw({ v: 1 })],
    ["아이 id 형식", encodeRaw({ v: 1, children: { kid: {} } })],
    ["서식 자리가 객체가 아님", encodeRaw({ v: 1, children: { c1: [] } })],
    ["서식 id 형식", encodeRaw({ v: 1, children: { c1: { Form: ENTRY } } })],
    ["답이 객체가 아님", encodeRaw({ v: 1, children: { c1: { f: null } } })],
    [
      "formVersion 정수 아님",
      encodeRaw({
        v: 1,
        children: { c1: { f: { ...ENTRY, formVersion: 1.5 } } },
      }),
    ],
    [
      "formVersion 0",
      encodeRaw({
        v: 1,
        children: { c1: { f: { ...ENTRY, formVersion: 0 } } },
      }),
    ],
    [
      "updatedAt 형식",
      encodeRaw({
        v: 1,
        children: { c1: { f: { ...ENTRY, updatedAt: "2026-13-01" } } },
      }),
    ],
    [
      "respondent가 객체가 아님",
      encodeRaw({
        v: 1,
        children: { c1: { f: { ...ENTRY, respondent: [] } } },
      }),
    ],
    [
      "respondent에 주민등록번호",
      encodeRaw({
        v: 1,
        children: {
          c1: { f: { ...ENTRY, respondent: { residentNumber: "1" } } },
        },
      }),
    ],
    [
      "respondent 성별 값",
      encodeRaw({
        v: 1,
        children: { c1: { f: { ...ENTRY, respondent: { childSex: "x" } } } },
      }),
    ],
    [
      "respondent 글자 길이",
      encodeRaw({
        v: 1,
        children: { c1: { f: { ...ENTRY, respondent: { email: LONG } } } },
      }),
    ],
    [
      "answers가 객체가 아님",
      encodeRaw({ v: 1, children: { c1: { f: { ...ENTRY, answers: "x" } } } }),
    ],
    [
      "문항 id 형식",
      encodeRaw({
        v: 1,
        children: { c1: { f: { ...ENTRY, answers: { q1: { text: "a" } } } } },
      }),
    ],
    ["답이 객체가 아님", rawWithAnswer(1)],
    ["알 수 없는 답 모양", rawWithAnswer({ value: 1 })],
    ["choice에 다른 키", rawWithAnswer({ choice: 0, text: "a" })],
    ["choice 음수", rawWithAnswer({ choice: -1 })],
    ["choice detail 길이", rawWithAnswer({ choice: 0, detail: LONG })],
    ["choices에 다른 키", rawWithAnswer({ choices: [0], detail: "a" })],
    ["choices 배열 아님", rawWithAnswer({ choices: 0 })],
    ["choices 중복", rawWithAnswer({ choices: [1, 1] })],
    ["choices 정수 아님", rawWithAnswer({ choices: [0.5] })],
    ["details 객체 아님", rawWithAnswer({ choices: [0], details: [] })],
    [
      "details 키 형식",
      rawWithAnswer({ choices: [0], details: { "01": "a" } }),
    ],
    ["details 값", rawWithAnswer({ choices: [0], details: { "0": 1 } })],
    ["text에 다른 키", rawWithAnswer({ text: "a", extra: 0 })],
    ["text 문자열 아님", rawWithAnswer({ text: 3 })],
    ["text 길이", rawWithAnswer({ text: LONG })],
    ["cells에 다른 키", rawWithAnswer({ cells: {}, extra: "a" })],
    ["cells 키 형식", rawWithAnswer({ cells: { "a-b": "1" } })],
  ])("손상 값(%s)은 전체를 null로 읽는다", (_name, raw) => {
    expect(decodeQuestionnaireAnswers(raw)).toBeNull();
  });

  it("길이 경계: 정확히 MAX_ANSWER_LENGTH자는 읽는다", () => {
    const raw = rawWithAnswer({
      choice: 0,
      detail: "a".repeat(MAX_ANSWER_LENGTH),
    });
    expect(decodeQuestionnaireAnswers(raw)).not.toBeNull();
    expect(
      decodeQuestionnaireAnswers(rawWithAnswer({ choices: [1] }))
    ).not.toBeNull();
  });
});

describe("현재 서식과 대조", () => {
  const choiceSingle: QuestionnaireInput = {
    type: "choice",
    multiple: false,
    options: [
      { label: text("예"), detail: text("칸") },
      { label: text("아니오") },
    ],
  };
  const choiceMulti: QuestionnaireInput = { ...choiceSingle, multiple: true };
  const gridNumber: QuestionnaireInput = {
    type: "grid",
    rows: [text("행")],
    columns: [text("가"), text("나")],
    cell: "number",
  };
  const gridChoice: QuestionnaireInput = { ...gridNumber, cell: "choice" };

  it("단일 선택: 범위 밖·모양 다름은 null, 덧붙임 칸이 없는 보기의 detail은 뺀다", () => {
    expect(fitAnswer(choiceSingle, { choice: 0, detail: "a" })).toEqual({
      choice: 0,
      detail: "a",
    });
    expect(fitAnswer(choiceSingle, { choice: 1, detail: "a" })).toEqual({
      choice: 1,
    });
    expect(fitAnswer(choiceSingle, { choice: 0 })).toEqual({ choice: 0 });
    expect(fitAnswer(choiceSingle, { choice: 2 })).toBeNull();
    expect(fitAnswer(choiceSingle, { choice: -1 })).toBeNull();
    expect(fitAnswer(choiceSingle, { choice: 0.5 })).toBeNull();
    expect(fitAnswer(choiceSingle, { choices: [0] })).toBeNull();
  });

  it("다중 선택: 범위 밖 보기와 고르지 않은·칸 없는 보기의 detail을 빼고, 남는 게 없으면 null", () => {
    expect(
      fitAnswer(choiceMulti, {
        choices: [0, 1, 5],
        details: { "0": "a", "1": "b", "3": "c" },
      })
    ).toEqual({ choices: [0, 1], details: { "0": "a" } });
    expect(
      fitAnswer(choiceMulti, { choices: [1], details: { "1": "b" } })
    ).toEqual({ choices: [1] });
    expect(fitAnswer(choiceMulti, { choices: [1] })).toEqual({ choices: [1] });
    expect(fitAnswer(choiceMulti, { choices: [7] })).toBeNull();
    // 저장 형식 밖 값(음수·소수·중복 번호, 정규 형식이 아닌 키)은 빼서 저장해도 손상 값이 되지 않게 한다
    expect(
      fitAnswer(choiceMulti, {
        choices: [-1, 0.5, 0, 0],
        details: { "00": "a", "0": "b" },
      })
    ).toEqual({ choices: [0], details: { "0": "b" } });
    expect(fitAnswer(choiceMulti, { choice: 0 })).toBeNull();
  });

  it("text·number·date: 글 답만, 빈 글은 null", () => {
    for (const input of [
      { type: "text", multiline: false },
      { type: "number" },
      { type: "date" },
    ] as const) {
      expect(fitAnswer(input, { text: "a" })).toEqual({ text: "a" });
      expect(fitAnswer(input, { text: "" })).toBeNull();
      expect(fitAnswer(input, { choice: 0 })).toBeNull();
    }
  });

  it("표: number는 '행-열' 범위 안 칸만, choice는 '행' → 범위 안 열 번호만", () => {
    expect(
      fitAnswer(gridNumber, {
        cells: { "0-0": "1", "0-2": "x", "1-0": "x", "0": "1", "0-1": "" },
      })
    ).toEqual({ cells: { "0-0": "1" } });
    expect(fitAnswer(gridNumber, { cells: { "5-5": "1" } })).toBeNull();
    expect(
      fitAnswer(gridNumber, { cells: { a: "1", "0-x": "1", "01-0": "1" } })
    ).toBeNull();
    expect(fitAnswer(gridNumber, { text: "a" })).toBeNull();
    expect(
      fitAnswer(gridChoice, { cells: { "0": "1", "0-1": "1", "1": "0" } })
    ).toEqual({ cells: { "0": "1" } });
    expect(fitAnswer(gridChoice, { cells: { "0": "2" } })).toBeNull();
    expect(fitAnswer(gridChoice, { cells: { "0": "예" } })).toBeNull();
  });

  it("usableEntry: 없거나 formVersion이 다르면 null, 서식 밖 문항·채우는 문항·서식 밖 인적사항은 뺀다", () => {
    expect(usableEntry(FIXTURE_FORM, null)).toBeNull();
    expect(usableEntry(FIXTURE_FORM, undefined)).toBeNull();
    expect(usableEntry(FIXTURE_FORM, { ...ENTRY, formVersion: 1 })).toBeNull();

    const usable = usableEntry(FIXTURE_FORM, {
      ...ENTRY,
      respondent: { ...ENTRY.respondent, email: "a@b.c" },
      answers: {
        ...ENTRY.answers,
        "s1-q3": { text: "2020-01-01" },
        "s9-q1": { text: "서식 밖" },
        "s2-q2": { choice: 0 },
      },
    });
    expect(usable).toEqual(ENTRY);
    expect(
      usableEntry(FIXTURE_FORM, { ...ENTRY, respondent: {} })?.respondent
    ).toEqual({});
  });

  it("storedEntry는 대조 전 값을 그대로, 없으면 null", () => {
    expect(storedEntry(STATE, C1, "test-form")).toBe(ENTRY);
    expect(storedEntry(STATE, C1, "nope")).toBeNull();
    expect(storedEntry(STATE, C2, "test-form")).toBeNull();
  });
});

describe("답 만들기", () => {
  it("selectChoice: 같은 보기를 다시 고르면 덧붙임 값을 그대로 둔다", () => {
    const current = { choice: 0, detail: "a" };
    expect(selectChoice(current, 0)).toBe(current);
    expect(selectChoice(current, 1)).toEqual({ choice: 1 });
    expect(selectChoice(undefined, 1)).toEqual({ choice: 1 });
    expect(selectChoice({ text: "a" }, 0)).toEqual({ choice: 0 });
  });

  it("toggleChoice: 넣고 빼며 뺀 보기의 덧붙임 값도 빼고, 모두 빠지면 null", () => {
    expect(toggleChoice(undefined, 1)).toEqual({ choices: [1] });
    expect(toggleChoice({ text: "a" }, 1)).toEqual({ choices: [1] });
    expect(toggleChoice({ choices: [1] }, 2)).toEqual({ choices: [1, 2] });
    expect(toggleChoice({ choices: [2], details: { "2": "x" } }, 0)).toEqual({
      choices: [2, 0],
      details: { "2": "x" },
    });
    expect(toggleChoice({ choices: [0, 2], details: { "2": "x" } }, 2)).toEqual(
      { choices: [0] }
    );
    expect(
      toggleChoice({ choices: [0, 2], details: { "0": "y", "2": "x" } }, 2)
    ).toEqual({ choices: [0], details: { "0": "y" } });
    expect(toggleChoice({ choices: [0] }, 0)).toBeNull();
  });

  it("setChoiceDetail·choiceDetail·isChoiceSelected", () => {
    expect(setChoiceDetail(undefined, 0, "a")).toBeUndefined();
    expect(setChoiceDetail({ choice: 0 }, 0, "a")).toEqual({
      choice: 0,
      detail: "a",
    });
    expect(setChoiceDetail({ choice: 0, detail: "a" }, 0, "")).toEqual({
      choice: 0,
    });
    const single = { choice: 1 };
    expect(setChoiceDetail(single, 0, "a")).toBe(single);
    const textual = { text: "a" };
    expect(setChoiceDetail(textual, 0, "a")).toBe(textual);
    const multi = { choices: [0] };
    expect(setChoiceDetail(multi, 2, "a")).toBe(multi);
    expect(setChoiceDetail(multi, 0, LONG)).toEqual({
      choices: [0],
      details: { "0": LONG.slice(0, MAX_ANSWER_LENGTH) },
    });
    expect(
      setChoiceDetail({ choices: [0], details: { "0": "a" } }, 0, "")
    ).toEqual({ choices: [0] });

    expect(choiceDetail(undefined, 0)).toBe("");
    expect(choiceDetail({ choice: 0, detail: "a" }, 0)).toBe("a");
    expect(choiceDetail({ choice: 0 }, 0)).toBe("");
    expect(choiceDetail({ choice: 0, detail: "a" }, 1)).toBe("");
    expect(choiceDetail({ choices: [0], details: { "0": "b" } }, 0)).toBe("b");
    expect(choiceDetail({ choices: [0] }, 0)).toBe("");
    expect(choiceDetail({ text: "a" }, 0)).toBe("");

    expect(isChoiceSelected(undefined, 0)).toBe(false);
    expect(isChoiceSelected({ choice: 0 }, 0)).toBe(true);
    expect(isChoiceSelected({ choices: [1] }, 1)).toBe(true);
    expect(isChoiceSelected({ choices: [1] }, 0)).toBe(false);
    expect(isChoiceSelected({ text: "a" }, 0)).toBe(false);
  });

  it("textAnswer·answerText: 빈 글은 null, 길면 자르고, 앞뒤 공백은 그대로", () => {
    expect(textAnswer("")).toBeNull();
    expect(textAnswer(" 홍 ")).toEqual({ text: " 홍 " });
    expect(textAnswer(LONG)).toEqual({
      text: LONG.slice(0, MAX_ANSWER_LENGTH),
    });
    expect(answerText({ text: "a" })).toBe("a");
    expect(answerText({ choice: 0 })).toBe("");
    expect(answerText(undefined)).toBe("");
  });

  it("표 칸: gridCellKey·setGridCell·selectGridChoice·gridCellValue·gridChoiceOf", () => {
    expect(gridCellKey(1, 2)).toBe("1-2");
    expect(gridCellKey(1)).toBe("1");
    expect(setGridCell(undefined, "0-0", "3")).toEqual({
      cells: { "0-0": "3" },
    });
    expect(setGridCell({ text: "a" }, "0-0", "3")).toEqual({
      cells: { "0-0": "3" },
    });
    expect(
      setGridCell({ cells: { "0-0": "3", "0-1": "1" } }, "0-0", "")
    ).toEqual({ cells: { "0-1": "1" } });
    expect(setGridCell({ cells: { "0-0": "3" } }, "0-0", "")).toBeNull();
    expect(selectGridChoice({ cells: { "0": "0" } }, 1, 1)).toEqual({
      cells: { "0": "0", "1": "1" },
    });
    expect(gridCellValue({ cells: { "0-1": "2" } }, "0-1")).toBe("2");
    expect(gridCellValue({ cells: {} }, "0-1")).toBe("");
    expect(gridCellValue({ text: "a" }, "0-1")).toBe("");
    expect(gridCellValue(undefined, "0-1")).toBe("");
    expect(gridChoiceOf({ cells: { "1": "1" } }, 1)).toBe(1);
    expect(gridChoiceOf({ cells: { "1": "예" } }, 1)).toBeNull();
    expect(gridChoiceOf(undefined, 0)).toBeNull();
  });

  it("normalizeAnswer: 문자열을 자르고 빈 값을 빼며 남는 것이 없으면 null", () => {
    expect(normalizeAnswer({ choice: 1 })).toEqual({ choice: 1 });
    expect(normalizeAnswer({ choice: 1, detail: "" })).toEqual({ choice: 1 });
    expect(normalizeAnswer({ choice: 1, detail: LONG })).toEqual({
      choice: 1,
      detail: LONG.slice(0, MAX_ANSWER_LENGTH),
    });
    expect(normalizeAnswer({ choices: [] })).toBeNull();
    expect(normalizeAnswer({ choices: [1] })).toEqual({ choices: [1] });
    expect(normalizeAnswer({ choices: [1], details: { "1": "" } })).toEqual({
      choices: [1],
    });
    expect(normalizeAnswer({ choices: [1], details: { "1": "a" } })).toEqual({
      choices: [1],
      details: { "1": "a" },
    });
    expect(normalizeAnswer({ text: "" })).toBeNull();
    expect(normalizeAnswer({ cells: { "0-0": "" } })).toBeNull();
    expect(normalizeAnswer({ cells: { "0-0": LONG } })).toEqual({
      cells: { "0-0": LONG.slice(0, MAX_ANSWER_LENGTH) },
    });
  });
});

describe("상태 바꾸기", () => {
  it("setAnswer: 새 아이·서식 자리를 만들고 updatedAt을 오늘로 둔다", () => {
    const next = setAnswer(
      NO_QUESTIONNAIRE_ANSWERS,
      C2,
      FIXTURE_FORM,
      "s2-q1",
      { text: "걱정 없음" },
      NEXT_DAY
    );
    expect(next).toEqual({
      c2: {
        "test-form": {
          formVersion: 2,
          updatedAt: NEXT_DAY,
          respondent: {},
          answers: { "s2-q1": { text: "걱정 없음" } },
        },
      },
    });
  });

  it("setAnswer: 기존 답 위에 고치고, null이면 지우며, 다 지우면 서식·아이 자리도 지운다", () => {
    const changed = setAnswer(
      STATE,
      C1,
      FIXTURE_FORM,
      "s2-q1",
      { text: "있음" },
      NEXT_DAY
    );
    expect(changed.c1?.["test-form"]?.answers["s2-q1"]).toEqual({
      text: "있음",
    });
    expect(changed.c1?.["test-form"]?.updatedAt).toBe(NEXT_DAY);
    expect(STATE.c1?.["test-form"]?.answers["s2-q1"]).toEqual({ text: "없음" });

    const removed = setAnswer(STATE, C1, FIXTURE_FORM, "s2-q1", null, NEXT_DAY);
    expect(removed.c1?.["test-form"]?.answers["s2-q1"]).toBeUndefined();

    let only = setAnswer({}, C1, FIXTURE_FORM, "s2-q1", { text: "a" }, DAY);
    only = setAnswer(only, C1, FIXTURE_FORM, "s2-q1", { text: "" }, DAY);
    expect(only).toEqual({});
  });

  it("setAnswer: 다른 서식이 남아 있으면 아이 자리는 남긴다", () => {
    const two = setAnswer(
      STATE,
      C1,
      FIXTURE_FORM_SCHOOL,
      "s1-q1",
      { text: "a" },
      DAY
    );
    const cleared = setAnswer(two, C1, FIXTURE_FORM_SCHOOL, "s1-q1", null, DAY);
    expect(cleared).toEqual(STATE);
  });

  it("setAnswer: 없는 문항·채우는 문항·이미 없는 답을 지우기는 같은 상태를 돌려준다. 모양이 안 맞는 답은 지우기로 본다", () => {
    expect(
      setAnswer(STATE, C1, FIXTURE_FORM, "s9-q1", { text: "a" }, DAY)
    ).toBe(STATE);
    expect(
      setAnswer(STATE, C1, FIXTURE_FORM, "s1-q3", { text: "a" }, DAY)
    ).toBe(STATE);
    expect(setAnswer(STATE, C1, FIXTURE_FORM, "s2-q2", null, DAY)).toBe(STATE);
    expect(
      setAnswer(STATE, C1, FIXTURE_FORM, "s2-q2", { choice: 0 }, DAY)
    ).toBe(STATE);
    const wrong = setAnswer(
      STATE,
      C1,
      FIXTURE_FORM,
      "s2-q1",
      { choice: 0 },
      DAY
    );
    expect(wrong.c1?.["test-form"]?.answers["s2-q1"]).toBeUndefined();
  });

  it("setAnswer: 버전이 다른 옛 답은 버리고 새로 시작한다", () => {
    const old: QuestionnaireAnswersState = {
      c1: { "test-form": { ...ENTRY, formVersion: 1 } },
    };
    const next = setAnswer(
      old,
      C1,
      FIXTURE_FORM,
      "s2-q1",
      { text: "새 답" },
      DAY
    );
    expect(next.c1?.["test-form"]).toEqual({
      formVersion: 2,
      updatedAt: DAY,
      respondent: {},
      answers: { "s2-q1": { text: "새 답" } },
    });
  });

  it("setRespondentField: 입력 칸만 받고(주민등록번호·아이 이름·서식 밖 칸 거절), 성별은 male·female만, 빈 값은 지운다", () => {
    const named = setRespondentField(
      STATE,
      C1,
      FIXTURE_FORM,
      "relationship",
      "모",
      NEXT_DAY
    );
    expect(named.c1?.["test-form"]?.respondent).toEqual({
      guardianName: "홍길동",
      childSex: "female",
      relationship: "모",
    });
    expect(named.c1?.["test-form"]?.updatedAt).toBe(NEXT_DAY);

    for (const key of [
      "residentNumber",
      "childName",
      "childBirthdate",
      "email",
    ]) {
      expect(setRespondentField(STATE, C1, FIXTURE_FORM, key, "x", DAY)).toBe(
        STATE
      );
    }
    expect(
      setRespondentField(STATE, C1, FIXTURE_FORM, "childSex", "x", DAY)
    ).toBe(STATE);
    expect(
      setRespondentField(STATE, C1, FIXTURE_FORM, "childSex", "male", DAY).c1?.[
        "test-form"
      ]?.respondent.childSex
    ).toBe("male");
    expect(
      setRespondentField(STATE, C1, FIXTURE_FORM, "childSex", "", DAY).c1?.[
        "test-form"
      ]?.respondent.childSex
    ).toBeUndefined();
    expect(
      setRespondentField(STATE, C1, FIXTURE_FORM, "relationship", "", DAY)
    ).toBe(STATE);
    expect(
      setRespondentField({}, C1, FIXTURE_FORM, "guardianName", LONG, DAY).c1?.[
        "test-form"
      ]?.respondent.guardianName
    ).toHaveLength(MAX_ANSWER_LENGTH);
  });

  it("clearForm: 그 서식의 답을 모두 지우고, 없으면 같은 상태", () => {
    expect(clearForm(STATE, C1, "test-form")).toEqual({});
    expect(clearForm(STATE, C1, "nope")).toBe(STATE);
    expect(clearForm(STATE, C2, "test-form")).toBe(STATE);
  });

  it("pruneQuestionnaireAnswers: 목록에 없는 아이의 답을 지우고, 지울 것이 없으면 같은 객체", () => {
    const two: QuestionnaireAnswersState = {
      ...STATE,
      c2: { "test-form": ENTRY },
    };
    expect(pruneQuestionnaireAnswers(two, [C1, C2])).toBe(two);
    expect(pruneQuestionnaireAnswers(two, [C2])).toEqual({
      c2: { "test-form": ENTRY },
    });
    expect(pruneQuestionnaireAnswers(two, [])).toEqual({});
  });

  it("removeChildrenAnswers: 주어진 아이의 답만 지우고, 답이 없는 아이뿐이면 같은 객체", () => {
    const two: QuestionnaireAnswersState = {
      ...STATE,
      c2: { "test-form": ENTRY },
    };
    expect(removeChildrenAnswers(two, [])).toBe(two);
    expect(removeChildrenAnswers(two, ["c9", "toString"])).toBe(two);
    expect(removeChildrenAnswers(two, [C1, "c9"])).toEqual({
      c2: { "test-form": ENTRY },
    });
    expect(removeChildrenAnswers(two, [C1, C2])).toEqual({});
  });

  it("isEmptyQuestionnaireAnswers·respondentValue", () => {
    expect(isEmptyQuestionnaireAnswers({})).toBe(true);
    expect(isEmptyQuestionnaireAnswers(STATE)).toBe(false);
    expect(respondentValue(ENTRY, "guardianName")).toBe("홍길동");
    expect(respondentValue(ENTRY, "email")).toBe("");
    expect(respondentValue(null, "email")).toBe("");
  });
});
