import { DATA_SOURCES } from "@/lib/dataSources";

// U-38: 일정 화면 제목 아래 안내 줄·설정 화면 하단의 출처 링크 목록. 주소는 기관 누리집 첫 화면(https)이고
// 화면 순서는 접종(질병관리청 → 대한소아청소년과학회) → 검진(보건복지부 → 학교보건법, 2026-12-10)이다.
describe("U-38 DATA_SOURCES", () => {
  it("U-38 출처는 kdca(질병관리청 예방접종도우미) → kps(대한소아청소년과학회) → mohw(보건복지부) → schoolLaw(학교보건법) 순서의 4개이고(접종 2·검진 2) id가 겹치지 않는다", () => {
    expect(DATA_SOURCES.map(({ id }) => id)).toEqual([
      "kdca",
      "kps",
      "mohw",
      "schoolLaw",
    ]);
    expect(DATA_SOURCES.map(({ kind }) => kind)).toEqual([
      "vaccination",
      "vaccination",
      "checkup",
      "checkup",
    ]);
    expect(DATA_SOURCES.map(({ url }) => url)).toEqual([
      "https://nip.kdca.go.kr",
      "https://www.pediatrics.or.kr",
      "https://www.mohw.go.kr",
      "https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%ED%95%99%EA%B5%90%EB%B3%B4%EA%B1%B4%EB%B2%95",
    ]);
  });

  it("U-38 주소는 모두 https이고 질의·공백이 없다. 기관 누리집은 경로 없이 호스트만 있다(해마다 바뀌는 게시판 주소를 쓰지 않는다)", () => {
    for (const { id, url } of DATA_SOURCES) {
      expect(url).toMatch(
        /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[A-Za-z0-9%]+)*$/
      );
      if (id !== "schoolLaw") {
        expect(url).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/);
      }
    }
  });

  it("U-38 학교보건법은 국가법령정보센터의 법령 고정 주소(/법령/학교보건법)라 개정되어도 현행 법령을 연다", () => {
    const schoolLaw = DATA_SOURCES.find(({ id }) => id === "schoolLaw");
    expect(schoolLaw && decodeURI(schoolLaw.url)).toBe(
      "https://www.law.go.kr/법령/학교보건법"
    );
  });
});
