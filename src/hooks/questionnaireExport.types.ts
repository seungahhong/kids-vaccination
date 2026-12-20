// 문진표 내보내기 어댑터의 공통 계약(2026-12-13 사용자 결정: 팩스 = PDF 공유 시트). 앱은 직접 팩스·네트워크 전송을 하지 않는다.
// - 네이티브(questionnaireExport.ts): expo-print로 시스템 인쇄 창을 열고, 기기에서 PDF를 만들어 expo-sharing 공유 시트(팩스 앱·이메일·
//   프린터 등)로 넘긴다.
// - 웹(questionnaireExport.web.ts): 숨긴 iframe에 문서를 넣고 브라우저 인쇄 창(PDF로 저장 포함)을 연다. 공유는 없다(canShare false).
// 두 구현이 이 타입을 따르므로 tsc가 웹 구현도 같은 계약으로 검사한다(reminderScheduler.types.ts와 같은 방식).
// 인쇄할 HTML은 src/lib/questionnaireDocument.ts가 만든다(바깥 리소스 없음).

export type QuestionnaireExportOptions = {
  /** 공유 창 제목(Android)·웹 인쇄 iframe의 접근 이름. 보통 문진표 제목이다 */
  readonly title: string;
};

export type QuestionnaireExporter = {
  /** PDF 공유 시트를 쓸 수 있는 플랫폼인지(웹 false) */
  readonly canShare: boolean;
  /** 시스템·브라우저 인쇄 창을 연다. 실패하면 reject한다(화면이 앱 안 글자로 알린다) */
  readonly print: (
    html: string,
    options: QuestionnaireExportOptions
  ) => Promise<void>;
  /** PDF를 만들어 공유 시트를 연다. 공유할 수 없거나 실패하면 reject한다 */
  readonly share: (
    html: string,
    options: QuestionnaireExportOptions
  ) => Promise<void>;
};
