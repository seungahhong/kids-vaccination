import type { QuestionnaireExporter } from "@/hooks/questionnaireExport.types";

// 웹: 숨긴 iframe의 srcdoc에 인쇄 문서를 넣고, 불러온 뒤 그 창의 print()로 브라우저 인쇄 창(PDF로 저장 포함)을 연다(계약은
// questionnaireExport.types.ts). iframe(data-testid PRINT_FRAME_TEST_ID)은 다음 인쇄 전까지 남겨 E2E가 srcdoc을 검사할 수 있다.
// 다음 인쇄 때 이전 iframe을 지우고 새로 만든다. 공유 시트는 없다(canShare false, share는 reject).
// 포커스: 인쇄하려면 iframe 창에 포커스를 줘야 하는 브라우저가 있어 view.focus()를 부르지만, 인쇄 창이 닫히면(print()가 돌아오면)
// 누르기 전에 포커스가 있던 요소("인쇄·PDF 저장" 버튼)로 되돌린다. 그대로 두면 포커스가 aria-hidden인 0×0 iframe에 남아
// 다음 Tab이 페이지 맨 위로 튄다(WCAG 2.4.3).

export const PRINT_FRAME_TEST_ID = "questionnaire-print-frame";

let currentFrame: HTMLIFrameElement | null = null;

export const questionnaireExporter: QuestionnaireExporter = {
  canShare: false,
  print: (html, { title }) =>
    new Promise<void>((resolve, reject) => {
      currentFrame?.remove();
      const frame = document.createElement("iframe");
      frame.setAttribute("data-testid", PRINT_FRAME_TEST_ID);
      frame.setAttribute("title", title);
      frame.setAttribute("aria-hidden", "true");
      frame.setAttribute("tabindex", "-1");
      frame.style.position = "fixed";
      frame.style.right = "0";
      frame.style.bottom = "0";
      frame.style.width = "0";
      frame.style.height = "0";
      frame.style.border = "0";
      frame.addEventListener(
        "load",
        () => {
          const view = frame.contentWindow;
          if (view === null) {
            reject(new Error("인쇄용 창을 열지 못했다"));
            return;
          }
          const previous = document.activeElement;
          try {
            view.focus();
            view.print();
            resolve();
          } catch (error) {
            reject(error);
          } finally {
            if (previous instanceof HTMLElement) previous.focus();
          }
        },
        { once: true }
      );
      frame.srcdoc = html;
      document.body.appendChild(frame);
      currentFrame = frame;
    }),
  share: () => Promise.reject(new Error("웹은 PDF 공유를 지원하지 않는다")),
};
