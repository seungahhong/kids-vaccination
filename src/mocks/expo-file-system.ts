// expo-file-system 수동 mock(U-09, jest.setup.ts가 연결). 네이티브 모듈 없이 문진표 PDF 사본 지우기를 검사한다.
// 기본: 지우기는 성공한다. 테스트는 deleteFile(지운 파일 uri로 불림)로 호출을 확인하고, 실패는 mockImplementationOnce로 흉내 낸다.
// jest.setup.ts가 테스트마다 기본 구현을 복원한다.

export const deleteFile = jest.fn((_uri: string): void => undefined);

export class File {
  readonly uri: string;

  constructor(uri: string) {
    this.uri = uri;
  }

  delete(): void {
    deleteFile(this.uri);
  }
}
