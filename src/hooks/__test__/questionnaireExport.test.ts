import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import {
  A4_PAGE,
  isPrintCancelled,
  PDF_MIME_TYPE,
  PDF_UTI,
  PRINT_INCOMPLETE_CODE,
  questionnaireExporter,
} from "@/hooks/questionnaireExport";
import {
  PRINT_FRAME_TEST_ID,
  questionnaireExporter as webExporter,
} from "@/hooks/questionnaireExport.web";

import { deleteFile } from "../../mocks/expo-file-system";
import { MOCK_PDF_URI } from "../../mocks/expo-print";

// 문진표 내보내기 어댑터(2026-12-13 사용자 결정: 팩스 = PDF 공유 시트). 네이티브는 expo-print·expo-sharing 수동 mock(src/mocks/)으로,
// 웹 구현은 경로에 .web을 붙여 직접 불러 가짜 document로 검증한다(jest 환경에는 DOM이 없다, useDocumentLanguage.test.tsx와 같은 방식).
// 실제 인쇄 창·공유 시트는 기기에서, 웹 iframe srcdoc은 E2E(e2e/questionnaire.spec.ts)에서 본다.

const HTML = "<!DOCTYPE html><html><body>문진표</body></html>";
const OPTIONS = { title: "영유아건강검진 문진표" };
const printMock = jest.mocked(Print);
const sharingMock = jest.mocked(Sharing);

/** iOS expo-print가 인쇄 창을 닫았을 때 내는 오류(코드가 붙은 Error) */
function printIncomplete(): Error {
  return Object.assign(new Error("Printing did not complete"), {
    code: PRINT_INCOMPLETE_CODE,
  });
}

describe("questionnaireExporter(네이티브)", () => {
  it("공유를 쓸 수 있고, 인쇄는 A4로 시스템 인쇄 창을 연다", async () => {
    expect(questionnaireExporter.canShare).toBe(true);

    await questionnaireExporter.print(HTML, OPTIONS);

    expect(printMock.printAsync).toHaveBeenCalledWith({
      html: HTML,
      ...A4_PAGE,
    });
  });

  it("공유는 A4 PDF를 만들어 PDF 형식으로 공유 시트에 넘기고, 시트가 닫히면 만든 PDF 사본을 지운다", async () => {
    await questionnaireExporter.share(HTML, OPTIONS);

    expect(printMock.printToFileAsync).toHaveBeenCalledWith({
      html: HTML,
      ...A4_PAGE,
    });
    expect(sharingMock.shareAsync).toHaveBeenCalledWith(MOCK_PDF_URI, {
      mimeType: PDF_MIME_TYPE,
      UTI: PDF_UTI,
      dialogTitle: OPTIONS.title,
    });
    expect(deleteFile).toHaveBeenCalledWith(MOCK_PDF_URI);
  });

  it("공유 시트가 실패해도 만든 PDF 사본을 지우고 reject하며, 지우기 실패는 결과에 영향이 없다", async () => {
    sharingMock.shareAsync.mockRejectedValueOnce(new Error("share failed"));
    await expect(questionnaireExporter.share(HTML, OPTIONS)).rejects.toThrow(
      "share failed"
    );
    expect(deleteFile).toHaveBeenCalledWith(MOCK_PDF_URI);

    deleteFile.mockImplementationOnce(() => {
      throw new Error("no file");
    });
    await expect(
      questionnaireExporter.share(HTML, OPTIONS)
    ).resolves.toBeUndefined();
    expect(deleteFile).toHaveBeenCalledTimes(2);
  });

  it("공유 시트를 쓸 수 없는 기기면 PDF를 만들지 않고 reject한다", async () => {
    sharingMock.isAvailableAsync.mockResolvedValueOnce(false);

    await expect(questionnaireExporter.share(HTML, OPTIONS)).rejects.toThrow(
      "공유 시트"
    );
    expect(printMock.printToFileAsync).not.toHaveBeenCalled();
  });

  it("인쇄·공유 실패는 그대로 reject한다(화면이 앱 안 글자로 알린다)", async () => {
    printMock.printAsync.mockRejectedValueOnce(new Error("print failed"));
    await expect(questionnaireExporter.print(HTML, OPTIONS)).rejects.toThrow(
      "print failed"
    );
  });

  it("iOS에서 인쇄 창을 그냥 닫으면(ERR_PRINT_INCOMPLETE) 취소라 실패로 보지 않는다", async () => {
    printMock.printAsync.mockRejectedValueOnce(printIncomplete());
    await expect(
      questionnaireExporter.print(HTML, OPTIONS)
    ).resolves.toBeUndefined();

    expect(isPrintCancelled(printIncomplete())).toBe(true);
    expect(isPrintCancelled(new Error("Printing did not complete"))).toBe(
      false
    );
    expect(isPrintCancelled({ code: "ERR_OTHER" })).toBe(false);
    expect(isPrintCancelled(null)).toBe(false);
    expect(isPrintCancelled("ERR_PRINT_INCOMPLETE")).toBe(false);
  });
});

type Listener = () => void;

/** 웹 구현이 쓰는 만큼만 흉내 낸 iframe */
class FakeFrame {
  readonly attributes = new Map<string, string>();
  readonly style: Record<string, string> = {};
  srcdoc = "";
  removed = false;
  contentWindow: { focus: jest.Mock; print: jest.Mock } | null = {
    focus: jest.fn(),
    print: jest.fn(),
  };
  private listener: Listener | null = null;

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  addEventListener(type: string, listener: Listener): void {
    if (type === "load") this.listener = listener;
  }

  remove(): void {
    this.removed = true;
  }

  load(): void {
    this.listener?.();
  }
}

/** 누르기 전에 포커스가 있던 요소(인쇄 버튼) */
class FakeHTMLElement {
  readonly focus = jest.fn();
}

describe("questionnaireExporter(웹)", () => {
  let frames: FakeFrame[];
  let appended: FakeFrame[];
  let button: FakeHTMLElement;

  beforeEach(() => {
    frames = [];
    appended = [];
    button = new FakeHTMLElement();
    Object.defineProperty(globalThis, "HTMLElement", {
      configurable: true,
      writable: true,
      value: FakeHTMLElement,
    });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      writable: true,
      value: {
        activeElement: button,
        createElement: (tag: string) => {
          if (tag !== "iframe") throw new Error(`예상 밖 요소 ${tag}`);
          const frame = new FakeFrame();
          frames.push(frame);
          return frame;
        },
        body: { appendChild: (frame: FakeFrame) => appended.push(frame) },
      },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, "document");
    Reflect.deleteProperty(globalThis, "HTMLElement");
  });

  it("공유는 없다(canShare false, share는 reject)", async () => {
    expect(webExporter.canShare).toBe(false);
    await expect(webExporter.share(HTML, OPTIONS)).rejects.toThrow("PDF 공유");
  });

  it("숨긴 iframe의 srcdoc에 문서를 넣고, 불러온 뒤 그 창의 print()를 부른다", async () => {
    const printing = webExporter.print(HTML, OPTIONS);
    const frame = frames[0];
    if (frame === undefined) throw new Error("iframe이 없다");

    expect(appended).toEqual([frame]);
    expect(frame.srcdoc).toBe(HTML);
    expect(frame.attributes.get("data-testid")).toBe(PRINT_FRAME_TEST_ID);
    expect(frame.attributes.get("title")).toBe(OPTIONS.title);
    expect(frame.attributes.get("aria-hidden")).toBe("true");
    expect(frame.attributes.get("tabindex")).toBe("-1");
    expect(frame.style).toMatchObject({ width: "0", height: "0", border: "0" });
    expect(frame.contentWindow?.print).not.toHaveBeenCalled();

    frame.load();
    await printing;

    expect(frame.contentWindow?.focus).toHaveBeenCalled();
    expect(frame.contentWindow?.print).toHaveBeenCalledTimes(1);
    expect(frame.removed).toBe(false);
    // 인쇄 창이 닫히면 포커스를 누르기 전 요소(인쇄 버튼)로 되돌린다
    expect(button.focus).toHaveBeenCalledTimes(1);
  });

  it("누르기 전 포커스가 HTML 요소가 아니면(없음) 되돌리지 않는다", async () => {
    Object.assign(globalThis.document, { activeElement: null });
    const printing = webExporter.print(HTML, OPTIONS);
    frames[0]?.load();
    await printing;

    expect(button.focus).not.toHaveBeenCalled();
  });

  it("다음 인쇄 때 이전 iframe을 지우고 새로 만든다", async () => {
    const first = webExporter.print(HTML, OPTIONS);
    frames[0]?.load();
    await first;
    const second = webExporter.print("<p>두 번째</p>", OPTIONS);
    frames[1]?.load();
    await second;

    expect(frames[0]?.removed).toBe(true);
    expect(frames[1]?.removed).toBe(false);
    expect(frames[1]?.srcdoc).toBe("<p>두 번째</p>");
  });

  it("창을 얻지 못하거나 print()가 throw하면 reject한다", async () => {
    const noWindow = webExporter.print(HTML, OPTIONS);
    const frame = frames[0];
    if (frame === undefined) throw new Error("iframe이 없다");
    frame.contentWindow = null;
    frame.load();
    await expect(noWindow).rejects.toThrow("인쇄용 창");

    const failing = webExporter.print(HTML, OPTIONS);
    const next = frames[1];
    if (next?.contentWindow == null) throw new Error("iframe이 없다");
    next.contentWindow.print.mockImplementation(() => {
      throw new Error("blocked");
    });
    next.load();
    await expect(failing).rejects.toThrow("blocked");
    // 실패해도 포커스는 되돌린다
    expect(button.focus).toHaveBeenCalledTimes(1);
  });
});
