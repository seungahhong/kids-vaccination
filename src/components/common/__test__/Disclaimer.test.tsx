import { fireEvent, screen, within } from "@testing-library/react-native";
import { Linking } from "react-native";

import { Disclaimer } from "@/components/common/Disclaimer";
import { STORAGE_KEYS } from "@/lib/storage";
import { FONT_SIZE, lightTokens, MIN_TOUCH_TARGET } from "@/theme/tokens";

import {
  renderWithProviders,
  seedStorage,
} from "../../../../test-utils/render";

// 의료 면책 문구 Disclaimer(FR-12, 설계서 §5.8) 컴포넌트 테스트. 라우터 없이 renderWithProviders로 렌더한다.
// 리뷰 R3-02(U-08): app/(tabs)/__test__/tabs.test.tsx의 G-5 지원 테스트를 대상 옆으로 옮겼다. describe·it 제목은 그대로라 fullName이 같다.
// 한국어 문구는 Screen.test.tsx(G-5 Screen 셸 + Disclaimer), 화면별 표시는 라우트 테스트(AC-16.x 거울)가 본다.

describe("G-5 공통 컴포넌트와 renderWithProviders", () => {
  it("G-5 Disclaimer: 저장 로케일 en이면 영어 면책 문구다(t('common.disclaimer'))", async () => {
    await seedStorage({ [STORAGE_KEYS.locale]: "en" });
    await renderWithProviders(<Disclaimer />);

    expect(await screen.findByTestId("disclaimer")).toHaveTextContent(
      "This information is for reference only. Please consult a healthcare provider for accurate medical advice."
    );
  });
});

// 접종·검진 화면 제목 아래 안내 줄(2026-12-05 사용자 결정, 그 전에는 목록 위 상자 U-14). 상자 없이 화면 배경 위라 글자는 textSecondary on background(CONTRAST_PAIRS 등록 쌍)다.
// U-36: 안내 줄은 정보 아이콘 + 면책 문구 한 문장(캡션 13pt, FONT_SIZE.xs)을 담는다. 출처 문장(disclaimer-source)은 설정 화면 하단에만 있다.
// U-38: 그 아래 줄에 출처를 짧은 바깥 링크로 둔다(아래 "U-38 출처 링크").
describe("U-14 Disclaimer placement", () => {
  it("U-14 placement 'caption'이면 문구가 가운데 정렬이 아니고(캡션 xs, textSecondary) 아이콘과 나란한 줄에 배경·테두리 상자가 없으며, 출처 줄 disclaimer-source는 없다(U-36, 라이트 테마)", async () => {
    await renderWithProviders(<Disclaimer placement="caption" />);

    const text = await screen.findByTestId("disclaimer");
    expect(text).toHaveTextContent(
      "이 정보는 참고용이며, 정확한 내용은 의료진과 상담하세요."
    );
    expect(text).toHaveStyle({
      fontSize: FONT_SIZE.xs,
      color: lightTokens.textSecondary,
    });
    expect(text).not.toHaveStyle({ textAlign: "center" });
    // 문구는 본문 열(topBody) 안에 있고, 그 부모가 아이콘과 나란한 줄이다. 상자(배경·테두리)는 없다(부제처럼 보이게)
    const row = text.parent?.parent;
    expect(row).toHaveStyle({ flexDirection: "row" });
    expect(row).not.toHaveStyle({ backgroundColor: lightTokens.surface });
    expect(row).not.toHaveStyle({ borderWidth: 1 });
    expect(screen.queryByTestId("disclaimer-source")).toBeNull();
  });

  it("U-14 placement를 생략하면(설정 화면 하단) 문구가 가운데 정렬(14pt)이고 상자 배경이 없다", async () => {
    await renderWithProviders(<Disclaimer />);

    const text = await screen.findByTestId("disclaimer");
    expect(text).toHaveStyle({ textAlign: "center", fontSize: FONT_SIZE.sm });
    expect(text.parent).not.toHaveStyle({
      backgroundColor: lightTokens.surface,
    });
  });
});

// U-38: 안내 줄의 출처 링크 줄. "출처:" + 기관 이름 링크(접종: 질병관리청 예방접종도우미·대한소아청소년과학회,
// 검진: 보건복지부·학교보건법, 2026-12-11). 2026-12-13에 접종·검진 탭을 나누면서 화면은 sources로 그 탭의 출처만 둔다
// (접종 탭 "vaccination" 2개, 검진 탭 "checkup" 2개. 아래 "U-38 탭별 출처 링크"). sources를 생략하면 4개 모두다.
// 설정 화면 하단에는 라벨 없이 늘 4개 링크 줄이 있다(2026-12-11 사용자 결정).
// 누르면 기기 브라우저로 연다(Linking.openURL). 링크 글자는 link on background + 밑줄, 터치 영역은 MIN_TOUCH_TARGET 이상이다.
describe("U-38 출처 링크", () => {
  it("U-38 placement 'caption'에 sources를 생략하면 disclaimer-sources에 '출처:'와 링크 4개(role link, '질병관리청'·'대한소아청소년과학회'·'보건복지부'·'학교보건법')가 순서대로 있고, 글자는 link 색 + 밑줄, 터치 영역은 48×48 이상이다", async () => {
    await renderWithProviders(<Disclaimer placement="caption" />);
    const sources = within(await screen.findByTestId("disclaimer-sources"));

    expect(sources.getByText("출처:")).toHaveStyle({
      color: lightTokens.textSecondary,
    });
    const links = sources.getAllByRole("link");
    expect(links.map((link) => String(link.props.testID))).toEqual([
      "disclaimer-source-link-kdca",
      "disclaimer-source-link-kps",
      "disclaimer-source-link-mohw",
      "disclaimer-source-link-schoolLaw",
    ]);
    expect(sources.getByRole("link", { name: "질병관리청" })).toBe(links[0]);
    expect(sources.getByRole("link", { name: "대한소아청소년과학회" })).toBe(
      links[1]
    );
    expect(sources.getByRole("link", { name: "보건복지부" })).toBe(links[2]);
    expect(sources.getByRole("link", { name: "학교보건법" })).toBe(links[3]);
    for (const link of links) {
      expect(link).toHaveStyle({
        minWidth: MIN_TOUCH_TARGET,
        minHeight: MIN_TOUCH_TARGET,
      });
    }
    expect(sources.getByText("질병관리청")).toHaveStyle({
      color: lightTokens.link,
      textDecorationLine: "underline",
    });
  });

  it("U-38 링크를 누르면 Linking.openURL을 예방접종도우미(https://nip.kdca.go.kr)·대한소아청소년과학회(https://www.pediatrics.or.kr)·보건복지부(https://www.mohw.go.kr)·국가법령정보센터 학교보건법 주소로 부른다", async () => {
    // RN jest 프리셋의 Linking.openURL은 이미 jest.fn이다(ExternalLink.test.tsx와 같은 이유로 직접 비운다)
    const openURL = jest.mocked(Linking.openURL);
    openURL.mockReset();
    openURL.mockResolvedValue(undefined);
    await renderWithProviders(<Disclaimer placement="caption" />);
    await screen.findByTestId("disclaimer-sources");

    await fireEvent.press(screen.getByTestId("disclaimer-source-link-kdca"));
    await fireEvent.press(screen.getByTestId("disclaimer-source-link-kps"));
    await fireEvent.press(screen.getByTestId("disclaimer-source-link-mohw"));
    await fireEvent.press(
      screen.getByTestId("disclaimer-source-link-schoolLaw")
    );

    expect(openURL.mock.calls).toEqual([
      ["https://nip.kdca.go.kr"],
      ["https://www.pediatrics.or.kr"],
      ["https://www.mohw.go.kr"],
      [
        "https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%ED%95%99%EA%B5%90%EB%B3%B4%EA%B1%B4%EB%B2%95",
      ],
    ]);
  });

  it("U-38 저장 로케일 en이면 'Sources:'와 링크 'KDCA'·'Korean Pediatric Society'·'MOHW'·'School Health Act'다", async () => {
    await seedStorage({ [STORAGE_KEYS.locale]: "en" });
    await renderWithProviders(<Disclaimer placement="caption" />);
    const sources = within(await screen.findByTestId("disclaimer-sources"));

    expect(sources.getByText("Sources:")).toBeOnTheScreen();
    expect(sources.getAllByRole("link")).toHaveLength(4);
    expect(sources.getByRole("link", { name: "KDCA" })).toBeOnTheScreen();
    expect(
      sources.getByRole("link", { name: "Korean Pediatric Society" })
    ).toBeOnTheScreen();
    expect(sources.getByRole("link", { name: "MOHW" })).toBeOnTheScreen();
    expect(
      sources.getByRole("link", { name: "School Health Act" })
    ).toBeOnTheScreen();
  });

  it("U-38 placement를 생략하면(설정 화면 하단) 출처 문장(disclaimer-source) 아래에 '출처:' 라벨 없이 같은 링크 4개가 있고, 글자는 문장과 같은 크기(sm)의 link 색 + 밑줄, 터치 영역은 48×48 이상이다(2026-12-11 사용자 결정)", async () => {
    await renderWithProviders(<Disclaimer />);

    expect(await screen.findByTestId("disclaimer-source")).toBeOnTheScreen();
    const sources = within(screen.getByTestId("disclaimer-sources"));
    expect(sources.queryByText("출처:")).toBeNull();
    const links = sources.getAllByRole("link");
    expect(links.map((link) => String(link.props.testID))).toEqual([
      "disclaimer-source-link-kdca",
      "disclaimer-source-link-kps",
      "disclaimer-source-link-mohw",
      "disclaimer-source-link-schoolLaw",
    ]);
    for (const link of links) {
      expect(link).toHaveStyle({
        minWidth: MIN_TOUCH_TARGET,
        minHeight: MIN_TOUCH_TARGET,
      });
    }
    expect(sources.getByText("보건복지부")).toHaveStyle({
      fontSize: FONT_SIZE.sm,
      color: lightTokens.link,
      textDecorationLine: "underline",
    });
  });
});

// 2026-12-13 사용자 결정(접종·검진 탭 분리): 안내 줄은 그 탭 일정의 출처만 링크로 둔다. 접종 탭(/schedule)은 sources "vaccination",
// 검진 탭(/checkups)은 sources "checkup"이다(ScheduleView). 설정 화면 하단("bottom")은 sources와 관계없이 늘 4개다.
describe("U-38 탭별 출처 링크(sources)", () => {
  it("U-38 placement 'caption'·sources 'vaccination'(접종 탭)이면 '출처:'와 링크 2개 '질병관리청'·'대한소아청소년과학회'만 있고 검진 출처 링크(mohw·schoolLaw)는 없으며, 글자는 link 색 + 밑줄, 터치 영역은 48×48 이상이다", async () => {
    await renderWithProviders(
      <Disclaimer placement="caption" sources="vaccination" />
    );
    const sources = within(await screen.findByTestId("disclaimer-sources"));

    expect(sources.getByText("출처:")).toHaveStyle({
      color: lightTokens.textSecondary,
    });
    const links = sources.getAllByRole("link");
    expect(links.map((link) => String(link.props.testID))).toEqual([
      "disclaimer-source-link-kdca",
      "disclaimer-source-link-kps",
    ]);
    expect(links[0]).toHaveAccessibleName("질병관리청");
    expect(links[1]).toHaveAccessibleName("대한소아청소년과학회");
    expect(screen.queryByTestId("disclaimer-source-link-mohw")).toBeNull();
    expect(screen.queryByTestId("disclaimer-source-link-schoolLaw")).toBeNull();
    for (const link of links) {
      expect(link).toHaveStyle({
        minWidth: MIN_TOUCH_TARGET,
        minHeight: MIN_TOUCH_TARGET,
      });
    }
    expect(sources.getByText("대한소아청소년과학회")).toHaveStyle({
      fontSize: FONT_SIZE.xs,
      color: lightTokens.link,
      textDecorationLine: "underline",
    });
    // 면책 문구 한 문장은 그대로이고 출처 문장(설정 화면 하단 전용)은 없다
    expect(screen.getByTestId("disclaimer")).toHaveTextContent(
      "이 정보는 참고용이며, 정확한 내용은 의료진과 상담하세요."
    );
    expect(screen.queryByTestId("disclaimer-source")).toBeNull();
  });

  it("U-38 placement 'caption'·sources 'checkup'(검진 탭)이면 '출처:'와 링크 2개 '보건복지부'·'학교보건법'만 있고 접종 출처 링크(kdca·kps)는 없으며, 글자는 link 색 + 밑줄, 터치 영역은 48×48 이상이다", async () => {
    await renderWithProviders(
      <Disclaimer placement="caption" sources="checkup" />
    );
    const sources = within(await screen.findByTestId("disclaimer-sources"));

    expect(sources.getByText("출처:")).toBeOnTheScreen();
    const links = sources.getAllByRole("link");
    expect(links.map((link) => String(link.props.testID))).toEqual([
      "disclaimer-source-link-mohw",
      "disclaimer-source-link-schoolLaw",
    ]);
    expect(links[0]).toHaveAccessibleName("보건복지부");
    expect(links[1]).toHaveAccessibleName("학교보건법");
    expect(screen.queryByTestId("disclaimer-source-link-kdca")).toBeNull();
    expect(screen.queryByTestId("disclaimer-source-link-kps")).toBeNull();
    for (const link of links) {
      expect(link).toHaveStyle({
        minWidth: MIN_TOUCH_TARGET,
        minHeight: MIN_TOUCH_TARGET,
      });
    }
    expect(sources.getByText("학교보건법")).toHaveStyle({
      fontSize: FONT_SIZE.xs,
      color: lightTokens.link,
      textDecorationLine: "underline",
    });
  });

  it.each([
    [
      "vaccination",
      [["https://nip.kdca.go.kr"], ["https://www.pediatrics.or.kr"]],
    ],
    [
      "checkup",
      [
        ["https://www.mohw.go.kr"],
        [
          "https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%ED%95%99%EA%B5%90%EB%B3%B4%EA%B1%B4%EB%B2%95",
        ],
      ],
    ],
  ] as const)(
    "U-38 sources '%s'의 링크를 차례로 누르면 Linking.openURL을 그 탭 출처 주소 2개로만 부른다",
    async (kind, urls) => {
      // RN jest 프리셋의 Linking.openURL은 이미 jest.fn이다(ExternalLink.test.tsx와 같은 이유로 직접 비운다)
      const openURL = jest.mocked(Linking.openURL);
      openURL.mockReset();
      openURL.mockResolvedValue(undefined);
      await renderWithProviders(
        <Disclaimer placement="caption" sources={kind} />
      );
      const sources = within(await screen.findByTestId("disclaimer-sources"));

      for (const link of sources.getAllByRole("link")) {
        await fireEvent.press(link);
      }

      expect(openURL.mock.calls).toEqual(urls);
    }
  );

  it.each([
    ["en", "vaccination", "Sources:", ["KDCA", "Korean Pediatric Society"]],
    ["en", "checkup", "Sources:", ["MOHW", "School Health Act"]],
    ["ja", "vaccination", "出典：", ["韓国疾病管理庁", "大韓小児青少年科学会"]],
    ["ja", "checkup", "出典：", ["韓国保健福祉部", "学校保健法"]],
    ["zh", "vaccination", "来源：", ["韩国疾病管理厅", "大韩小儿青少年科学会"]],
    ["zh", "checkup", "来源：", ["韩国保健福祉部", "《学校保健法》"]],
  ] as const)(
    "U-38 저장 로케일 %s·sources '%s'이면 라벨 '%s'와 링크 이름 %j뿐이다",
    async (locale, kind, label, names) => {
      await seedStorage({ [STORAGE_KEYS.locale]: locale });
      await renderWithProviders(
        <Disclaimer placement="caption" sources={kind} />
      );
      const sources = within(await screen.findByTestId("disclaimer-sources"));

      expect(sources.getByText(label)).toBeOnTheScreen();
      const links = sources.getAllByRole("link");
      expect(links).toHaveLength(names.length);
      names.forEach((name, index) => {
        expect(links[index]).toHaveAccessibleName(name);
      });
    }
  );

  it.each(["vaccination", "checkup"] as const)(
    "U-38 placement를 생략하면(설정 화면 하단) sources '%s'를 줘도 출처 문장 아래 링크는 늘 4개다",
    async (kind) => {
      await renderWithProviders(<Disclaimer sources={kind} />);

      expect(await screen.findByTestId("disclaimer-source")).toBeOnTheScreen();
      expect(
        within(screen.getByTestId("disclaimer-sources"))
          .getAllByRole("link")
          .map((link) => String(link.props.testID))
      ).toEqual([
        "disclaimer-source-link-kdca",
        "disclaimer-source-link-kps",
        "disclaimer-source-link-mohw",
        "disclaimer-source-link-schoolLaw",
      ]);
    }
  );
});

// 면책 문구 아래 줄: 데이터 출처와 마지막 업데이트 날짜(SCHEDULE_DATA_UPDATED_AT: vaccinations.json·checkups.json의 updatedAt 중 늦은 날)를 앱 언어로 보여 준다.
// 설정 화면 하단(placement 기본값)에만 있다(U-36).
describe("Disclaimer 출처·업데이트 날짜", () => {
  it("한국어면 disclaimer-source가 질병관리청·대한소아청소년과학회·보건복지부 건강검진 실시기준·학교보건법 출처와 '최종 업데이트: 2026년 12월 19일'(검진 데이터 날짜)을 보여 주고 면책 문구는 그대로다", async () => {
    await renderWithProviders(<Disclaimer />);

    expect(await screen.findByTestId("disclaimer-source")).toHaveTextContent(
      "출처: 질병관리청 「2026년 국가예방접종 지침」, 대한소아청소년과학회 권장 일정, 보건복지부 「건강검진 실시기준」, 학교보건법 · 최종 업데이트: 2026년 12월 19일"
    );
    expect(screen.getByTestId("disclaimer")).toHaveTextContent(
      "이 정보는 참고용이며, 정확한 내용은 의료진과 상담하세요."
    );
  });

  it("저장 로케일 en이면 날짜가 영어 표기(December 19, 2026)이고 글자색은 textSecondary다", async () => {
    await seedStorage({ [STORAGE_KEYS.locale]: "en" });
    await renderWithProviders(<Disclaimer />);

    const source = await screen.findByTestId("disclaimer-source");
    expect(source).toHaveTextContent(/Last updated: December 19, 2026$/);
    expect(source).toHaveStyle({
      textAlign: "center",
      color: lightTokens.textSecondary,
    });
  });
});
