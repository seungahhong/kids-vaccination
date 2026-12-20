import { act, fireEvent, screen, within } from "@testing-library/react-native";
import * as Print from "expo-print";
import { AccessibilityInfo, Platform } from "react-native";

import {
  ClearAllAction,
  ExportActions,
} from "@/components/questionnaire/QuestionnaireActions";
import { PRINT_INCOMPLETE_CODE } from "@/hooks/questionnaireExport";
import type { QuestionnaireExporter } from "@/hooks/questionnaireExport.types";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";

import {
  describeHost,
  fireLayout,
  renderWithProviders,
  sharedHostFocus,
} from "../../../../test-utils/render";

// 문진표 출력·보내기와 모두 지우기(2026-12-13). 어댑터는 테스트용 가짜를 넘겨 호출과 실패 표시를 본다
// (실제 네이티브 어댑터가 expo-print·expo-sharing을 부르는 것은 src/hooks/__test__/questionnaireExport.test.ts와 라우트 테스트가 본다).
// 모두 지우기의 포커스는 아이 삭제 확인과 같은 규칙이다(열면 확인 문구·웹은 확인 상자, 닫으면 버튼. 네이티브는 onLayout, 웹은 커밋 직후).

function fakeExporter(
  canShare: boolean,
  result: "ok" | "fail" = "ok"
): QuestionnaireExporter & {
  print: jest.Mock;
  share: jest.Mock;
} {
  const run = () =>
    result === "ok" ? Promise.resolve() : Promise.reject(new Error("실패"));
  return { canShare, print: jest.fn(run), share: jest.fn(run) };
}

/** 대기 중인 Promise 콜백(then)을 act 안에서 비운다 */
async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("문진표 출력·보내기", () => {
  it("공유할 수 있는 플랫폼(네이티브)은 '인쇄'와 'PDF 공유 (팩스·이메일)' 버튼을 두고, 각각 만든 HTML과 제목으로 어댑터를 부른다", async () => {
    const exporter = fakeExporter(true);
    const buildDocument = jest.fn(() => "<html>문서</html>");
    await renderWithProviders(
      <ExportActions
        title="문진표 제목"
        buildDocument={buildDocument}
        exporter={exporter}
      />
    );

    const print = await screen.findByTestId("questionnaire-print");
    expect(print).toHaveAccessibleName("인쇄");
    expect(print).toHaveStyle({ minHeight: MIN_TOUCH_TARGET });
    expect(screen.getByTestId("questionnaire-share")).toHaveAccessibleName(
      "PDF 공유 (팩스·이메일)"
    );
    expect(
      screen.getByText(/PDF를 팩스 앱이나 이메일로 보낼 수 있어요/)
    ).toBeOnTheScreen();
    expect(buildDocument).not.toHaveBeenCalled();

    await fireEvent.press(print);
    await settle();
    expect(exporter.print).toHaveBeenCalledWith("<html>문서</html>", {
      title: "문진표 제목",
    });

    await fireEvent.press(screen.getByTestId("questionnaire-share"));
    await settle();
    expect(exporter.share).toHaveBeenCalledWith("<html>문서</html>", {
      title: "문진표 제목",
    });
    expect(screen.queryByTestId("questionnaire-export-error")).toBeNull();
  });

  it("공유할 수 없는 플랫폼(웹)은 '인쇄·PDF 저장' 버튼 하나만 둔다", async () => {
    await renderWithProviders(
      <ExportActions
        title="t"
        buildDocument={() => ""}
        exporter={fakeExporter(false)}
      />
    );

    expect(
      await screen.findByTestId("questionnaire-print")
    ).toHaveAccessibleName("인쇄·PDF 저장");
    expect(screen.queryByTestId("questionnaire-share")).toBeNull();
  });

  it("실패하면 앱 안 글자(role alert)로 알리고, 다시 누르면 지웠다가 결과에 따라 다시 보인다", async () => {
    const exporter = fakeExporter(true, "fail");
    await renderWithProviders(
      <ExportActions title="t" buildDocument={() => "x"} exporter={exporter} />
    );

    await fireEvent.press(await screen.findByTestId("questionnaire-share"));
    await settle();

    const error = screen.getByTestId("questionnaire-export-error");
    expect(error).toHaveTextContent(
      "출력하지 못했어요. 잠시 뒤 다시 해 주세요."
    );
    expect(error).toHaveProp("role", "alert");

    await fireEvent.press(screen.getByTestId("questionnaire-print"));
    await settle();
    expect(exporter.print).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("questionnaire-export-error")).toBeOnTheScreen();
  });

  it("기본(네이티브) 어댑터: iOS에서 인쇄 창을 그냥 닫으면(ERR_PRINT_INCOMPLETE) 오류 글자를 보이지 않는다", async () => {
    jest.mocked(Print).printAsync.mockRejectedValueOnce(
      Object.assign(new Error("Printing did not complete"), {
        code: PRINT_INCOMPLETE_CODE,
      })
    );
    await renderWithProviders(
      <ExportActions title="t" buildDocument={() => "x"} />
    );
    const print = await screen.findByTestId("questionnaire-print");

    await fireEvent.press(print);
    await settle();
    await settle();

    expect(jest.mocked(Print).printAsync).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("questionnaire-export-error")).toBeNull();
    expect(print).not.toBeDisabled();
  });

  it("진행 중에 다시 누르면 어댑터를 한 번 더 부르지 않는다", async () => {
    let finish: () => void = () => {};
    const exporter: QuestionnaireExporter & { print: jest.Mock } = {
      canShare: true,
      print: jest.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          })
      ),
      share: jest.fn(() => Promise.resolve()),
    };
    await renderWithProviders(
      <ExportActions title="t" buildDocument={() => "x"} exporter={exporter} />
    );
    const print = await screen.findByTestId("questionnaire-print");

    await fireEvent.press(print);
    expect(print).toBeDisabled();
    await fireEvent.press(print);
    await fireEvent.press(screen.getByTestId("questionnaire-share"));
    expect(exporter.print).toHaveBeenCalledTimes(1);
    expect(exporter.share).not.toHaveBeenCalled();

    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(print).toBeEnabled();
  });

  it("끝나기 전에 화면에서 사라져도(언마운트) 결과로 state를 바꾸지 않는다", async () => {
    let fail: () => void = () => {};
    const exporter: QuestionnaireExporter = {
      canShare: true,
      print: () =>
        new Promise<void>((_resolve, reject) => {
          fail = () => reject(new Error("x"));
        }),
      share: () => Promise.resolve(),
    };
    const view = await renderWithProviders(
      <ExportActions title="t" buildDocument={() => "x"} exporter={exporter} />
    );
    await fireEvent.press(await screen.findByTestId("questionnaire-print"));
    await view.unmount();

    await act(async () => {
      fail();
      await Promise.resolve();
    });
    expect(screen.queryByTestId("questionnaire-export-error")).toBeNull();
  });

  it("성공한 뒤 언마운트돼 있어도 문제없이 끝난다", async () => {
    let done: () => void = () => {};
    const exporter: QuestionnaireExporter = {
      canShare: true,
      print: () =>
        new Promise<void>((resolve) => {
          done = resolve;
        }),
      share: () => Promise.resolve(),
    };
    const view = await renderWithProviders(
      <ExportActions title="t" buildDocument={() => "x"} exporter={exporter} />
    );
    await fireEvent.press(await screen.findByTestId("questionnaire-print"));
    await view.unmount();

    await act(async () => {
      done();
      await Promise.resolve();
    });
    expect(screen.queryByTestId("questionnaire-print")).toBeNull();
  });
});

/** 프리셋 AccessibilityInfo 함수는 jest.fn이라 restoreAllMocks가 기록을 지우지 않으므로 테스트마다 비운다 */
function clearedSendEvent() {
  const sendEvent = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
  sendEvent.mockClear();
  return sendEvent;
}

function sentTo(sendEvent: jest.Mock): string[] {
  return sendEvent.mock.calls.map(
    ([node, type]) => `${describeHost(node)}:${String(type)}`
  );
}

describe("문진표 모두 지우기", () => {
  it("누르면 같은 자리에 확인 상자(확인 문구로 이름 붙은 group)가 나오고, 확인하면 onConfirm을 1번 부르고 버튼으로 돌아간다", async () => {
    const onConfirm = jest.fn();
    await renderWithProviders(<ClearAllAction onConfirm={onConfirm} />);

    await fireEvent.press(await screen.findByTestId("questionnaire-clear-all"));
    const group = screen.getByTestId("questionnaire-clear-group");
    const question = within(group).getByTestId("questionnaire-clear-question");
    expect(group).toHaveProp("role", "group");
    expect(group.props["aria-labelledby"]).toBe(question.props.nativeID);
    expect(question).toHaveTextContent("이 문진표의 답을 모두 지울까요?");
    expect(screen.queryByTestId("questionnaire-clear-all")).toBeNull();

    await fireEvent.press(screen.getByTestId("questionnaire-clear-confirm"));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("questionnaire-clear-all")).toBeOnTheScreen();
    expect(screen.queryByTestId("questionnaire-clear-group")).toBeNull();
  });

  it("취소하면 아무것도 지우지 않고 버튼으로 돌아간다", async () => {
    const onConfirm = jest.fn();
    await renderWithProviders(<ClearAllAction onConfirm={onConfirm} />);

    await fireEvent.press(await screen.findByTestId("questionnaire-clear-all"));
    await fireEvent.press(screen.getByTestId("questionnaire-clear-cancel"));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByTestId("questionnaire-clear-all")).toBeOnTheScreen();
  });

  it.each(["ios", "android"] as const)(
    "V-01 %s: 열면 확인 문구가, 닫으면 버튼이 배치된 뒤 그리로 화면 낭독기 포커스를 1번씩 옮긴다(첫 렌더에서는 옮기지 않음)",
    async (os) => {
      await renderWithProviders(<ClearAllAction onConfirm={() => {}} />);
      const button = await screen.findByTestId("questionnaire-clear-all");
      const sendEvent = clearedSendEvent();
      const replaced = jest.replaceProperty(Platform, "OS", os);
      await fireLayout(button);
      expect(sendEvent).not.toHaveBeenCalled();

      await fireEvent.press(button);
      const question = screen.getByTestId("questionnaire-clear-question");
      await fireLayout(question);
      await fireLayout(question);
      expect(sentTo(sendEvent)).toEqual(["questionnaire-clear-question:focus"]);

      await fireEvent.press(screen.getByTestId("questionnaire-clear-cancel"));
      await fireLayout(screen.getByTestId("questionnaire-clear-all"));
      expect(sentTo(sendEvent)).toEqual([
        "questionnaire-clear-question:focus",
        "questionnaire-clear-all:focus",
      ]);
      replaced.restore();
    }
  );

  it("웹: 열면 확인 상자에, 확인하면 버튼에 커밋 직후 focus()를 1번 준다", async () => {
    const focus = await sharedHostFocus();
    await renderWithProviders(<ClearAllAction onConfirm={() => {}} />);
    const button = await screen.findByTestId("questionnaire-clear-all");
    const replaced = jest.replaceProperty(Platform, "OS", "web");
    focus.mockClear();

    await fireEvent.press(button);
    expect(focus.mock.contexts.map(describeHost)).toEqual([
      "questionnaire-clear-group",
    ]);

    await fireEvent.press(screen.getByTestId("questionnaire-clear-confirm"));
    await fireLayout(screen.getByTestId("questionnaire-clear-all"));
    expect(focus.mock.contexts.map(describeHost)).toEqual([
      "questionnaire-clear-group",
      "questionnaire-clear-all",
    ]);
    replaced.restore();
  });
});
