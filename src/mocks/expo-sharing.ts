// expo-sharing 수동 mock(U-09, jest.setup.ts가 연결). 네이티브 공유 시트 없이 문진표 PDF 공유를 검사한다.
// 기본: 공유를 쓸 수 있고, 공유 시트는 바로 닫힌다(성공). jest.setup.ts가 테스트마다 기본 구현을 복원한다.

export const isAvailableAsync = jest.fn(() => Promise.resolve(true));
export const shareAsync = jest.fn(
  (_url: string, _options?: Record<string, unknown>) => Promise.resolve()
);
