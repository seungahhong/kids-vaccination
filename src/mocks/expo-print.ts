// expo-print 수동 mock(U-09, jest.setup.ts가 연결). 네이티브 모듈 없이 문진표 인쇄·PDF 만들기를 검사한다.
// 기본: 인쇄 창은 바로 닫히고(성공), PDF는 고정 경로에 만들어진다. jest.setup.ts가 테스트마다 기본 구현을 복원한다.

export const MOCK_PDF_URI = "file:///mock/questionnaire.pdf";

export const printAsync = jest.fn((_options: { html?: string }) =>
  Promise.resolve()
);
export const printToFileAsync = jest.fn((_options: { html?: string }) =>
  Promise.resolve({ uri: MOCK_PDF_URI, numberOfPages: 1 })
);
