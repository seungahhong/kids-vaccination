import { DATA_SOURCES } from "@/lib/dataSources";

// U-38: 일정 화면 제목 아래 안내 줄의 출처 링크 목록. 주소는 기관 누리집 첫 화면(https)이고 화면 순서는 질병관리청 → 대한소아청소년과학회다.
describe("U-38 DATA_SOURCES", () => {
  it("U-38 출처는 kdca(질병관리청 예방접종도우미) → kps(대한소아청소년과학회) 순서의 2개이고 id가 겹치지 않는다", () => {
    expect(DATA_SOURCES.map(({ id }) => id)).toEqual(["kdca", "kps"]);
    expect(DATA_SOURCES.map(({ url }) => url)).toEqual([
      "https://nip.kdca.go.kr",
      "https://www.pediatrics.or.kr",
    ]);
  });

  it("U-38 주소는 모두 https이고 경로·질의·공백 없이 호스트만 있다(해마다 바뀌는 게시판 주소를 쓰지 않는다)", () => {
    for (const { url } of DATA_SOURCES) {
      expect(url).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/);
    }
  });
});
