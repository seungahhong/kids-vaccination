import { fireEvent, screen, within } from "@testing-library/react-native";
import { type ReactElement, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

import { QuestionnaireItemCard } from "@/components/questionnaire/QuestionnaireItemCard";
import { MAX_ANSWER_LENGTH } from "@/lib/questionnaireAnswers";
import { findQuestionnaireItem } from "@/lib/questionnaires";
import { STORAGE_KEYS } from "@/lib/storage";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";
import type { IsoDate, QuestionnaireAnswer } from "@/types";

import { FIXTURE_FORM } from "../../../../test-utils/questionnaires";
import {
  describeHost,
  propsOf,
  renderWithProviders,
  seedStorage,
  sharedHostFocus,
} from "../../../../test-utils/render";

// 문진표 문항 카드(2026-12-13): 쉬운 설명 토글, 앱 언어가 ko가 아닐 때의 한국어 원문 줄, 입력 형식별 답 만들기, 답 지우기, 아이 정보로 채우는 문항.
// 카드는 답을 들고 있지 않으므로 테스트 안의 Harness가 state로 들고 onChange 결과를 다시 넘긴다(화면에서는 QuestionnairesContext).

const CHILD = { name: "첫째", birthdate: "2026-04-30" as IsoDate };

/** fixture 문항의 접근 이름("번호. 문항", ko) */
function questionLabelOf(id: string): string {
  const found = item(id);
  return found.number === ""
    ? found.text.ko
    : `${found.number}. ${found.text.ko}`;
}

function item(id: string) {
  const found = findQuestionnaireItem(FIXTURE_FORM, id);
  if (found === null) throw new Error(`fixture에 없는 문항: ${id}`);
  return found;
}

/** 답을 state로 들고 마지막 답을 바깥에 알리는 카드 */
function Harness({
  id,
  initial,
  onAnswer,
  child = CHILD,
}: {
  readonly id: string;
  readonly initial?: QuestionnaireAnswer;
  readonly onAnswer?: (answer: QuestionnaireAnswer | null) => void;
  readonly child?: { name?: string; birthdate: IsoDate };
}): ReactElement {
  const [answer, setAnswer] = useState<QuestionnaireAnswer | undefined>(
    initial
  );
  return (
    <QuestionnaireItemCard
      item={item(id)}
      answer={answer}
      child={child}
      onChange={(next) => {
        onAnswer?.(next);
        setAnswer(next ?? undefined);
      }}
    />
  );
}

async function renderCard(
  props: Parameters<typeof Harness>[0],
  locale?: string
) {
  if (locale !== undefined)
    await seedStorage({ [STORAGE_KEYS.locale]: locale });
  const onAnswer = jest.fn();
  await renderWithProviders(<Harness onAnswer={onAnswer} {...props} />);
  const card = within(
    await screen.findByTestId(`questionnaire-item-${props.id}`)
  );
  return { card, onAnswer };
}

describe("문진표 문항 카드 — 문항 글자", () => {
  it("번호 + 문항(앱 언어)과 각주를 보이고, ko에서는 한국어 원문 줄이 없다", async () => {
    const { card } = await renderCard({ id: "s1-q1" });

    expect(card.getByText("1. 미숙아로 태어났습니까?")).toBeOnTheScreen();
    expect(card.getByTestId("questionnaire-item-note")).toHaveTextContent(
      "※ 조건 각주"
    );
    expect(card.queryByTestId("questionnaire-item-original")).toBeNull();
  });

  it("앱 언어가 en이면 문항은 영어이고 그 아래 한국어 원문 줄이 있다", async () => {
    const { card } = await renderCard({ id: "s1-q1" }, "en");

    expect(card.getByText("1. 미숙아로 태어났습니까? (en)")).toBeOnTheScreen();
    const original = card.getByTestId("questionnaire-item-original");
    expect(original).toHaveTextContent(
      "Korean original: 1. 미숙아로 태어났습니까?"
    );
    // 한국어 부분만 한국어로 읽게 언어를 붙인다(WCAG 3.1.2, iOS accessibilityLanguage · 웹 lang은 E2E)
    expect(within(original).getByText("1. 미숙아로 태어났습니까?")).toHaveProp(
      "accessibilityLanguage",
      "ko-KR"
    );
    // 버튼 이름은 앱 언어의 보이는 글자 + 문항
    expect(card.getByTestId("questionnaire-help-toggle")).toHaveAccessibleName(
      "Plain explanation: 1. 미숙아로 태어났습니까? (en)"
    );
  });

  it("번호가 없는 문항은 번호 없이 문항만 보인다", async () => {
    const { card } = await renderCard({ id: "s2-q6" });

    expect(card.getByText("키")).toBeOnTheScreen();
  });
});

describe("문진표 문항 카드 — 쉬운 설명", () => {
  it("토글은 접혀 있고(aria-expanded false), 누르면 설명이 보이고 다시 누르면 접힌다", async () => {
    const { card } = await renderCard({ id: "s1-q1" });
    const toggle = card.getByTestId("questionnaire-help-toggle");

    // 카드마다 같은 글자라 이름에 문항을 붙인다(보이는 글자가 앞, WCAG 2.4.6·2.5.3)
    expect(toggle).toHaveAccessibleName("쉬운 설명: 1. 미숙아로 태어났습니까?");
    expect(toggle).not.toBeExpanded();
    expect(card.queryByTestId("questionnaire-help")).toBeNull();

    await fireEvent.press(toggle);
    expect(toggle).toBeExpanded();
    expect(card.getByTestId("questionnaire-help")).toHaveTextContent(
      "쉬운 설명 1"
    );

    await fireEvent.press(toggle);
    expect(toggle).not.toBeExpanded();
    expect(card.queryByTestId("questionnaire-help")).toBeNull();
  });
});

describe("문진표 문항 카드 — 하나 고르기", () => {
  it("radiogroup 이름은 '번호. 문항'이고, 보기를 고르면 그 보기만 checked, 덧붙임 칸이 나타나 값이 답에 들어간다", async () => {
    const { card, onAnswer } = await renderCard({ id: "s1-q1" });
    const group = card.getByTestId("questionnaire-choice");

    expect(propsOf(group).role).toBe("radiogroup");
    expect(propsOf(group)["aria-label"]).toBe("1. 미숙아로 태어났습니까?");
    expect(card.getAllByRole("radio")).toHaveLength(2);
    expect(card.queryByTestId("questionnaire-option-detail-0")).toBeNull();
    expect(card.queryByTestId("questionnaire-item-clear")).toBeNull();

    await fireEvent.press(card.getByTestId("questionnaire-option-0"));
    expect(onAnswer).toHaveBeenLastCalledWith({ choice: 0 });
    expect(card.getByRole("radio", { name: "① 예" })).toBeChecked();
    expect(card.getByRole("radio", { name: "② 아니오" })).not.toBeChecked();

    const detail = card.getByTestId("questionnaire-option-detail-0");
    expect(detail).toHaveAccessibleName("① 예: 재태연령");
    expect(propsOf(detail).maxLength).toBe(MAX_ANSWER_LENGTH);
    await fireEvent.changeText(detail, "35주");
    expect(onAnswer).toHaveBeenLastCalledWith({ choice: 0, detail: "35주" });

    await fireEvent.press(card.getByTestId("questionnaire-option-1"));
    expect(onAnswer).toHaveBeenLastCalledWith({ choice: 1 });
    expect(card.queryByTestId("questionnaire-option-detail-0")).toBeNull();
  });

  it("보기는 터치 영역 48 이상이다", async () => {
    const { card } = await renderCard({ id: "s1-q1" });

    expect(card.getByTestId("questionnaire-option-0")).toHaveStyle({
      minHeight: MIN_TOUCH_TARGET,
      minWidth: MIN_TOUCH_TARGET,
    });
  });

  it("답 지우기를 누르면 답이 없어지고(null) 버튼도 사라진다", async () => {
    const { card, onAnswer } = await renderCard({
      id: "s1-q1",
      initial: { choice: 1 },
    });
    const clear = card.getByTestId("questionnaire-item-clear");
    expect(clear).toHaveAccessibleName("답 지우기: 1. 미숙아로 태어났습니까?");

    await fireEvent.press(clear);

    expect(onAnswer).toHaveBeenLastCalledWith(null);
    expect(card.getByRole("radio", { name: "② 아니오" })).not.toBeChecked();
    expect(card.queryByTestId("questionnaire-item-clear")).toBeNull();
  });

  it.each(["ios", "android"] as const)(
    "%s: 답 지우기는 사라지기 전에 같은 카드의 쉬운 설명 토글로 화면 낭독기 포커스를 옮긴다(WCAG 2.4.3)",
    async (os) => {
      const { card } = await renderCard({
        id: "s1-q1",
        initial: { choice: 1 },
      });
      const sendEvent = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
      sendEvent.mockClear();
      const replaced = jest.replaceProperty(Platform, "OS", os);

      await fireEvent.press(card.getByTestId("questionnaire-item-clear"));

      expect(
        sendEvent.mock.calls.map(
          ([node, type]) => `${describeHost(node)}:${String(type)}`
        )
      ).toEqual([
        "questionnaire-help-toggle(쉬운 설명: 1. 미숙아로 태어났습니까?):focus",
      ]);
      replaced.restore();
    }
  );

  it("웹: 답 지우기는 사라지기 전에 쉬운 설명 토글에 focus()를 준다", async () => {
    const focus = await sharedHostFocus();
    const { card } = await renderCard({ id: "s1-q1", initial: { choice: 1 } });
    const replaced = jest.replaceProperty(Platform, "OS", "web");
    focus.mockClear();

    await fireEvent.press(card.getByTestId("questionnaire-item-clear"));

    expect(focus).toHaveBeenCalledTimes(1);
    replaced.restore();
  });
});

describe("문진표 문항 카드 — 여러 개 고르기", () => {
  it("group + checkbox이고, 고를 때마다 넣고 빼며, 덧붙임 칸 값은 그 보기 번호에 들어간다", async () => {
    const { card, onAnswer } = await renderCard({ id: "s1-q2" });
    const group = card.getByTestId("questionnaire-choice");

    expect(propsOf(group).role).toBe("group");
    expect(card.getAllByRole("checkbox")).toHaveLength(3);

    await fireEvent.press(card.getByTestId("questionnaire-option-0"));
    await fireEvent.press(card.getByTestId("questionnaire-option-2"));
    expect(onAnswer).toHaveBeenLastCalledWith({ choices: [0, 2] });
    expect(card.getByRole("checkbox", { name: "① 가" })).toBeChecked();
    expect(card.getByRole("checkbox", { name: "② 나" })).not.toBeChecked();

    await fireEvent.changeText(
      card.getByTestId("questionnaire-option-detail-2"),
      "알레르기"
    );
    expect(onAnswer).toHaveBeenLastCalledWith({
      choices: [0, 2],
      details: { "2": "알레르기" },
    });

    await fireEvent.press(card.getByTestId("questionnaire-option-2"));
    expect(onAnswer).toHaveBeenLastCalledWith({ choices: [0] });
    expect(card.queryByTestId("questionnaire-option-detail-2")).toBeNull();

    await fireEvent.press(card.getByTestId("questionnaire-option-0"));
    expect(onAnswer).toHaveBeenLastCalledWith(null);
  });
});

describe("문진표 문항 카드 — 글·숫자·날짜", () => {
  it("여러 줄 글 칸은 multiline이고 적은 글이 { text }, 지우면 null이다", async () => {
    const { card, onAnswer } = await renderCard({ id: "s2-q1" });
    const input = card.getByTestId("questionnaire-text-input");

    expect(input).toHaveAccessibleName("1-1. 걱정되는 점을 적어 주세요");
    expect(propsOf(input).multiline).toBe(true);

    await fireEvent.changeText(input, "잘 안 자요 ");
    expect(onAnswer).toHaveBeenLastCalledWith({ text: "잘 안 자요 " });
    await fireEvent.changeText(input, "");
    expect(onAnswer).toHaveBeenLastCalledWith(null);
  });

  it("숫자 칸은 숫자 키보드와 단위를 보이고 값은 문자열로 저장한다", async () => {
    const { card, onAnswer } = await renderCard({ id: "s2-q2" });
    const input = card.getByTestId("questionnaire-text-input");

    expect(input).toHaveAccessibleName("2. 모유를 몇 개월 먹였습니까? (개월)");
    expect(propsOf(input).keyboardType).toBe("decimal-pad");
    expect(card.getByText("개월")).toBeOnTheScreen();

    await fireEvent.changeText(input, "6");
    expect(onAnswer).toHaveBeenLastCalledWith({ text: "6" });
  });

  it("단위가 없는 숫자 칸은 문항만 이름으로 쓴다", async () => {
    const { card } = await renderCard({ id: "s2-q6" });

    expect(card.getByTestId("questionnaire-text-input")).toHaveAccessibleName(
      "키"
    );
  });

  it("날짜 칸은 YYYY-MM-DD 안내를 보이고, 형식이 아니면 경고하지만 적은 그대로 저장한다", async () => {
    const { card, onAnswer } = await renderCard({ id: "s2-q3" });
    const input = card.getByTestId("questionnaire-text-input");

    expect(card.getByText(/YYYY-MM-DD 형식으로 적어 주세요/)).toBeOnTheScreen();
    // 숫자 전용 키패드에는 하이픈이 없다: iOS는 숫자 + 기호 키패드
    expect(propsOf(input).keyboardType).toBe("numbers-and-punctuation");
    expect(propsOf(input).inputMode).toBeUndefined();
    expect(card.queryByTestId("questionnaire-date-invalid")).toBeNull();

    await fireEvent.changeText(input, "2026-13-40");
    expect(onAnswer).toHaveBeenLastCalledWith({ text: "2026-13-40" });
    expect(card.getByTestId("questionnaire-date-invalid")).toBeOnTheScreen();

    await fireEvent.changeText(input, "2026-12-31");
    expect(card.queryByTestId("questionnaire-date-invalid")).toBeNull();
  });
});

it("Android·웹의 날짜 칸은 하이픈이 있는 기본 키보드(inputMode text)다", async () => {
  const replaced = jest.replaceProperty(Platform, "OS", "android");
  const { card } = await renderCard({ id: "s2-q3" });
  const input = card.getByTestId("questionnaire-text-input");

  expect(propsOf(input).inputMode).toBe("text");
  expect(propsOf(input).keyboardType).toBeUndefined();
  replaced.restore();
});

describe("문진표 문항 카드 — 표", () => {
  it("number 표는 칸마다 '문항 - 행 열' 이름의 입력 칸이고 값은 '행-열' 키에 들어간다", async () => {
    const { card, onAnswer } = await renderCard({ id: "s2-q4" });
    const bcg = card.getByTestId("questionnaire-grid-0-0");

    expect(bcg).toHaveAccessibleName(
      `${questionLabelOf("s2-q4")} - 예방 접종 시행 횟수 BCG`
    );
    await fireEvent.changeText(bcg, "1");
    await fireEvent.changeText(card.getByTestId("questionnaire-grid-0-1"), "3");
    expect(onAnswer).toHaveBeenLastCalledWith({
      cells: { "0-0": "1", "0-1": "3" },
    });

    await fireEvent.changeText(bcg, "");
    expect(onAnswer).toHaveBeenLastCalledWith({ cells: { "0-1": "3" } });
  });

  it("choice 표는 행마다 radiogroup이고 고른 열 번호가 행 키에 들어간다", async () => {
    const { card, onAnswer } = await renderCard({ id: "s2-q5" });

    await fireEvent.press(card.getByTestId("questionnaire-grid-0-option-1"));
    await fireEvent.press(card.getByTestId("questionnaire-grid-1-option-0"));

    expect(onAnswer).toHaveBeenLastCalledWith({
      cells: { "0": "1", "1": "0" },
    });
    expect(card.getByTestId("questionnaire-grid-0-option-1")).toBeChecked();
    expect(card.getByTestId("questionnaire-grid-0-option-0")).not.toBeChecked();
  });
});

describe("문진표 문항 카드 — 아이 정보로 채우는 문항", () => {
  it("생년월일 문항은 입력 칸 없이 아이 생년월일을 보이고 답 지우기가 없다", async () => {
    const { card } = await renderCard({ id: "s1-q3" });

    expect(card.getByTestId("questionnaire-item-prefilled")).toHaveTextContent(
      /2026년 4월 30일.*아이 정보에서 가져와요/
    );
    expect(card.queryByTestId("questionnaire-text-input")).toBeNull();
    expect(card.queryByTestId("questionnaire-item-clear")).toBeNull();
  });

  it("이름 문항은 아이 이름을, 이름이 없으면 직접 적으라는 안내를 보인다", async () => {
    const { card } = await renderCard({ id: "s2-q7" });
    expect(card.getByTestId("questionnaire-item-prefilled")).toHaveTextContent(
      /첫째/
    );
  });

  it("이름이 없는 아이면 직접 적으라는 안내다", async () => {
    const { card } = await renderCard({
      id: "s2-q7",
      child: { birthdate: "2026-04-30" as IsoDate },
    });
    expect(card.getByTestId("questionnaire-item-prefilled")).toHaveTextContent(
      /저장된 이름이 없어요/
    );
  });
});
