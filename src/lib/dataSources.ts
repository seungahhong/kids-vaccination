// 일정 데이터의 근거 출처(U-38). 일정 화면 제목 아래 안내 줄과 설정 화면 하단이 이 목록을 짧은 바깥 링크로 보여 준다.
// 주소는 기관 누리집 첫 화면이다: 지침 문서의 게시판 주소는 해마다 바뀌지만 첫 화면 주소는 바뀌지 않는다.
// 학교보건법만 예외로 국가법령정보센터의 법령 고정 주소(/법령/{법령 이름})다. 이 주소는 개정되어도 늘 현행 법령을 연다.
// kdca는 public/index.html JSON-LD의 isBasedOn.url과 같은 주소다(src/__test__/html-template.test.ts가 확인).
// 이름은 화면이 번역 키(common.sourceKdca 등)로 정하고, 지침 연도가 든 전체 문장은 common.dataSource(설정 화면 하단)에 있다.
// 링크는 기기의 브라우저를 여는 것이고 앱이 직접 보내는 네트워크 요청은 여전히 0건이다(FR-13).

export type DataSourceId = "kdca" | "kps" | "mohw" | "schoolLaw";

/** 출처가 뒷받침하는 일정 종류. 화면은 같은 종류의 링크를 한 묶음으로 두어 묶음 단위로 줄을 바꾼다 */
export type DataSourceKind = "vaccination" | "checkup";

export type DataSource = {
  readonly id: DataSourceId;
  readonly kind: DataSourceKind;
  readonly url: `https://${string}`;
};

/**
 * 화면 순서: 접종(질병관리청 예방접종도우미 → 대한소아청소년과학회) → 검진(보건복지부 → 학교보건법).
 * 영유아 건강검진·구강검진은 보건복지부 고시 「건강검진 실시기준」, 학생 건강검진은 학교보건법 제7조가 근거다(2026-12-10).
 */
export const DATA_SOURCES: readonly DataSource[] = [
  { id: "kdca", kind: "vaccination", url: "https://nip.kdca.go.kr" },
  { id: "kps", kind: "vaccination", url: "https://www.pediatrics.or.kr" },
  { id: "mohw", kind: "checkup", url: "https://www.mohw.go.kr" },
  {
    id: "schoolLaw",
    kind: "checkup",
    // https://www.law.go.kr/법령/학교보건법 (Linking.openURL이 그대로 열 수 있게 경로를 인코딩해 둔다)
    url: "https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%ED%95%99%EA%B5%90%EB%B3%B4%EA%B1%B4%EB%B2%95",
  },
];
