import { File } from "expo-file-system";
import { printAsync, printToFileAsync } from "expo-print";
import { isAvailableAsync, shareAsync } from "expo-sharing";

import type { QuestionnaireExporter } from "@/hooks/questionnaireExport.types";

// 네이티브: expo-print + expo-sharing(계약은 questionnaireExport.types.ts). PDF는 기기 안에서 만들고, 어디로 보낼지는 사용자가
// 공유 시트에서 고른다(팩스 앱·이메일·프린터 등). 앱이 직접 보내는 네트워크 요청은 없다.
// - 인쇄 취소: iOS expo-print는 사용자가 인쇄 창을 그냥 닫아도 ERR_PRINT_INCOMPLETE("Printing did not complete")로 reject한다.
//   취소는 실패가 아니므로 그 경우만 정상 종료로 본다(화면이 오류 글자를 보이지 않게). 다른 오류는 그대로 reject한다.
// - 공유한 PDF 사본: printToFileAsync가 앱 캐시에 만든 파일에는 아이 이름·생년월일·보호자 연락처·건강 답이 들어 있다. 공유 시트가
//   닫히면(성공·실패 모두) 바로 지워 기기에 사본이 쌓이지 않게 한다("모두 지우기"·아이 삭제 뒤에도 남지 않게). 지우기 실패는 무시한다.

/** A4(포인트, 1pt = 1/72인치). 기본값은 US Letter라 국내 서식 크기로 맞춘다 */
export const A4_PAGE = { width: 595, height: 842 } as const;
export const PDF_MIME_TYPE = "application/pdf";
export const PDF_UTI = "com.adobe.pdf";
/** iOS expo-print가 인쇄 창을 닫았을 때(취소) 내는 오류 코드 */
export const PRINT_INCOMPLETE_CODE = "ERR_PRINT_INCOMPLETE";

/** 사용자가 인쇄 창을 닫은 경우(취소)인지 */
export function isPrintCancelled(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === PRINT_INCOMPLETE_CODE
  );
}

/** 만든 PDF 사본을 지운다. 이미 없거나 지우지 못해도 공유 결과에는 영향이 없다 */
function deleteQuietly(uri: string): void {
  try {
    new File(uri).delete();
  } catch {
    // 캐시 파일이라 OS가 나중에 정리할 수 있다
  }
}

export const questionnaireExporter: QuestionnaireExporter = {
  canShare: true,
  print: async (html) => {
    try {
      await printAsync({ html, ...A4_PAGE });
    } catch (error) {
      if (!isPrintCancelled(error)) throw error;
    }
  },
  share: async (html, { title }) => {
    if (!(await isAvailableAsync())) {
      throw new Error("이 기기에서는 공유 시트를 쓸 수 없다");
    }
    const { uri } = await printToFileAsync({ html, ...A4_PAGE });
    try {
      await shareAsync(uri, {
        mimeType: PDF_MIME_TYPE,
        UTI: PDF_UTI,
        dialogTitle: title,
      });
    } finally {
      deleteQuietly(uri);
    }
  },
};
