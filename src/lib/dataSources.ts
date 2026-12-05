// 접종 데이터의 근거 출처(U-38). 일정 화면 제목 아래 안내 줄이 이 목록을 짧은 바깥 링크로 보여 준다.
// 주소는 기관 누리집 첫 화면이다: 지침 문서의 게시판 주소는 해마다 바뀌지만 첫 화면 주소는 바뀌지 않는다.
// kdca는 public/index.html JSON-LD의 isBasedOn.url과 같은 주소다(src/__test__/html-template.test.ts가 확인).
// 이름은 화면이 번역 키(common.sourceKdca·sourceKps)로 정하고, 지침 연도가 든 전체 문장은 common.dataSource(설정 화면 하단)에 있다.
// 링크는 기기의 브라우저를 여는 것이고 앱이 직접 보내는 네트워크 요청은 여전히 0건이다(FR-13).

export type DataSourceId = "kdca" | "kps";

export type DataSource = {
  readonly id: DataSourceId;
  readonly url: `https://${string}`;
};

/** 화면 순서: 질병관리청 예방접종도우미 → 대한소아청소년과학회 */
export const DATA_SOURCES: readonly DataSource[] = [
  { id: "kdca", url: "https://nip.kdca.go.kr" },
  { id: "kps", url: "https://www.pediatrics.or.kr" },
];
