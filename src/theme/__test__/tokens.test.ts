import {
  contrastRatio,
  MIN_TEXT_CONTRAST,
  parseHexColor,
  relativeLuminance,
} from "@/theme/contrast";
import {
  CONTRAST_PAIRS,
  darkTokens,
  FONT_SIZE,
  lightTokens,
  MIN_TOUCH_TARGET,
  RADIUS,
  SPACING,
  THEME_TOKEN_KEYS,
  THEMES,
  type ThemeTokenKey,
} from "@/theme/tokens";

const HEX_COLOR = /^#[0-9a-f]{6}$/;

// G-6 (a) (NFR-05): CONTRAST_PAIRS 전 쌍이 두 테마 모두 ≥ 4.5:1. 컴포넌트는 여기 등록된 텍스트/배경 조합만 쓴다(설계서 §4.5).
describe("G-6 (a) CONTRAST_PAIRS 토큰 대비 ≥ 4.5:1 (두 테마)", () => {
  /** 설계서 §4.5가 대비를 실측한 텍스트/배경 쌍 */
  const REQUIRED_PAIRS: readonly (readonly [ThemeTokenKey, ThemeTokenKey])[] = [
    ["text", "background"],
    ["text", "surface"],
    ["text", "surfaceMuted"],
    ["textSecondary", "background"],
    ["textSecondary", "surface"],
    ["textPast", "surfaceMuted"],
    ["onPrimary", "primary"],
    ["onPrimarySoft", "primarySoft"],
    ["tabActive", "surface"],
    ["tabInactive", "surface"],
    ["chipText", "chipBackground"],
    ["badgeUpcomingText", "badgeUpcomingBackground"],
    ["badgeSoonText", "badgeSoonBackground"],
    ["badgePastText", "badgePastBackground"],
    ["danger", "background"],
    ["danger", "surface"],
    ["dangerText", "dangerSurface"],
    ["onDanger", "danger"],
  ];

  it("G-6 CONTRAST_PAIRS는 설계서 §4.5의 텍스트/배경 쌍을 모두 포함하고, 쌍마다 토큰 키 [fg, bg] 2개다", () => {
    for (const pair of REQUIRED_PAIRS) {
      expect(CONTRAST_PAIRS).toContainEqual(pair);
    }
    for (const pair of CONTRAST_PAIRS) {
      expect(pair).toHaveLength(2);
      expect(THEME_TOKEN_KEYS).toContain(pair[0]);
      expect(THEME_TOKEN_KEYS).toContain(pair[1]);
    }
  });

  it("G-6 textSecondary는 surfaceMuted 위에 쓰지 않는다(원본 stone-500 on stone-100 = 4.40 미달이라 등록하지 않은 조합. 옅은 카드 글자는 textPast)", () => {
    expect(CONTRAST_PAIRS).not.toContainEqual([
      "textSecondary",
      "surfaceMuted",
    ]);
  });

  it.each(["light", "dark"] as const)(
    "G-6 (a) %s 테마: CONTRAST_PAIRS 전 쌍의 대비가 4.5:1 이상이다",
    (scheme) => {
      const tokens = THEMES[scheme];
      expect(CONTRAST_PAIRS.length).toBeGreaterThanOrEqual(
        REQUIRED_PAIRS.length
      );
      const below = CONTRAST_PAIRS.map(([fg, bg]) => ({
        fg,
        bg,
        ratio: contrastRatio(tokens[fg], tokens[bg]),
      })).filter(({ ratio }) => ratio < MIN_TEXT_CONTRAST);
      expect(below).toEqual([]);
    }
  );
});

// G-6 (d)·§4.5 크기 상수: 상호작용 요소 최소 터치 영역(PRD §7.2 G-6 (d)의 44를 Android 권장 48로 올림, 2026-11-29), 간격·모서리·글자 크기 스케일
describe("G-6 (d) 크기 상수", () => {
  it("G-6 MIN_TOUCH_TARGET은 48이다(Android 48dp. iOS 44pt·G-6 (d) 44 이상)", () => {
    expect(MIN_TOUCH_TARGET).toBe(48);
  });

  it("G-5 SPACING·RADIUS·FONT_SIZE는 양의 정수이고 오름차순 스케일이다", () => {
    for (const scale of [SPACING, RADIUS, FONT_SIZE]) {
      const values: number[] = Object.values(scale);
      expect(values.length).toBeGreaterThan(0);
      for (const value of values) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThan(0);
      }
      expect([...values].sort((a, b) => a - b)).toEqual(values);
    }
  });
});

// G-6 (a) (NFR-05) 대비 계산기: WCAG 2.x 상대 휘도·대비 공식. 설계서 §4.5의 실측값으로 계산기 자체를 교차 검증한다.
describe("G-6 (a) WCAG 대비 계산(src/theme/contrast.ts)", () => {
  it("G-6 parseHexColor는 #rrggbb(대소문자 무관)를 0~255 RGB로 푼다", () => {
    expect(parseHexColor("#fafaf9")).toEqual({ r: 250, g: 250, b: 249 });
    expect(parseHexColor("#1C1917")).toEqual({ r: 28, g: 25, b: 23 });
    expect(parseHexColor("#000000")).toEqual({ r: 0, g: 0, b: 0 });
  });

  it.each(["fafaf9", "#fff", "#gggggg", "", "#fafaf9ff", " #fafaf9"])(
    "G-6 parseHexColor(%j)는 #rrggbb가 아니므로 throw한다",
    (value) => {
      expect(() => parseHexColor(value)).toThrow(/#rrggbb/);
    }
  );

  it("G-6 relativeLuminance: #ffffff → 1, #000000 → 0, #808080 ≈ 0.2159", () => {
    expect(relativeLuminance("#ffffff")).toBeCloseTo(1, 6);
    expect(relativeLuminance("#000000")).toBeCloseTo(0, 6);
    expect(relativeLuminance("#808080")).toBeCloseTo(0.2159, 4);
  });

  it("G-6 contrastRatio: 흰/검 21:1, 같은 색 1:1, 인자 순서에 무관하다", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 6);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 6);
    expect(contrastRatio("#0f766e", "#0f766e")).toBeCloseTo(1, 6);
    expect(contrastRatio("#78716c", "#fafaf9")).toBeCloseTo(
      contrastRatio("#fafaf9", "#78716c"),
      10
    );
  });

  it("G-6 contrastRatio는 설계서 §4.5 실측값과 일치한다(소수 둘째 자리, 옛 stone·teal 값으로 계산기만 교차 검증)", () => {
    // light: text/background, textSecondary/background, onPrimary/primary, badgeSoon, danger/background
    expect(contrastRatio("#1c1917", "#fafaf9")).toBeCloseTo(16.74, 2);
    expect(contrastRatio("#78716c", "#fafaf9")).toBeCloseTo(4.59, 2);
    expect(contrastRatio("#ffffff", "#0f766e")).toBeCloseTo(5.47, 2);
    expect(contrastRatio("#c2410c", "#fff7ed")).toBeCloseTo(4.88, 2);
    expect(contrastRatio("#dc2626", "#fafaf9")).toBeCloseTo(4.62, 2);
    // dark: tabInactive/surface, danger/surface
    expect(contrastRatio("#a8a29e", "#292524")).toBeCloseTo(6.01, 2);
    expect(contrastRatio("#f87171", "#292524")).toBeCloseTo(5.48, 2);
  });

  it("G-6 MIN_TEXT_CONTRAST는 WCAG AA 본문 기준 4.5다", () => {
    expect(MIN_TEXT_CONTRAST).toBe(4.5);
  });
});

// G-7 (NFR-06): light/dark 토큰 키 집합이 같다. 값은 2026-12-05 아기자기 UI 개편의 따뜻한 파스텔 팔레트다(그 전 설계서 §4.5의 stone·teal).
// E2E의 rgb 기대값(AC-11.x 배경, AC-15.2 탭 라벨, AC-8.2 배지, SEO theme-color)이 이 값에서 나온다.
// U-35(2026-11-29)에서 상태 점을 없애며 그 색 토큰 4개(statusUpcoming·statusSoon·statusPast·statusCompleted)를 지웠다.
describe("G-7 테마 토큰 키 동일성", () => {
  it("G-7 THEME_TOKEN_KEYS는 설계서 §4.5의 28개 키 + 분류 배지 4개(U-15) + 완료 표시 4개(U-22: 배지 2·체크박스 2) + 헤더 메뉴 그림자 1개(U-25) − 상태 점 3개(U-35) + 링크 1개(U-38) + 입력 테두리 1개(B-4) + 장식 그림 6개(마스코트 4·반짝이 2) + 검진 종류 배지 2개(2026-12-10) = 44개이고 중복이 없다", () => {
    expect(THEME_TOKEN_KEYS).toHaveLength(44);
    expect(new Set(THEME_TOKEN_KEYS).size).toBe(44);
  });

  it("U-38 link는 surface 위 등록 쌍이고 두 테마에서 주색(로즈) 계열이다", () => {
    expect(CONTRAST_PAIRS).toContainEqual(["link", "surface"]);
    expect([lightTokens.link, darkTokens.link]).toEqual(["#b0344c", "#ff9fb0"]);
  });

  it("검진 종류 배지(badgeCheckupText on badgeCheckupBackground)는 등록 쌍이다(2026-12-10)", () => {
    expect(CONTRAST_PAIRS).toContainEqual([
      "badgeCheckupText",
      "badgeCheckupBackground",
    ]);
  });

  it.each(["light", "dark"] as const)(
    "B-4 %s 테마: 입력 칸 테두리(inputBorder)는 배경·surface와 3:1 이상이다(WCAG 1.4.11 비텍스트 대비)",
    (scheme) => {
      const tokens = THEMES[scheme];
      expect(
        contrastRatio(tokens.inputBorder, tokens.background)
      ).toBeGreaterThanOrEqual(3);
      expect(
        contrastRatio(tokens.inputBorder, tokens.surface)
      ).toBeGreaterThanOrEqual(3);
    }
  );

  it("U-35 상태 점 색 토큰(status*)은 없다", () => {
    expect(THEME_TOKEN_KEYS.filter((key) => key.startsWith("status"))).toEqual(
      []
    );
  });

  it("장식 그림 토큰(mascot*·sparkle*)은 글자가 아니라 CONTRAST_PAIRS에 없다", () => {
    const decorative = THEME_TOKEN_KEYS.filter(
      (key) => key.startsWith("mascot") || key.startsWith("sparkle")
    );
    expect(decorative).toHaveLength(6);
    for (const [fg, bg] of CONTRAST_PAIRS) {
      expect(decorative).not.toContain(fg);
      expect(decorative).not.toContain(bg);
    }
  });

  it("G-7 lightTokens와 darkTokens의 키 집합은 THEME_TOKEN_KEYS와 같다", () => {
    const expected = [...THEME_TOKEN_KEYS].sort();
    expect(Object.keys(lightTokens).sort()).toEqual(expected);
    expect(Object.keys(darkTokens).sort()).toEqual(expected);
  });

  it("G-7 모든 토큰 값은 소문자 #rrggbb 형식이다", () => {
    for (const key of THEME_TOKEN_KEYS) {
      expect(lightTokens[key]).toMatch(HEX_COLOR);
      expect(darkTokens[key]).toMatch(HEX_COLOR);
    }
  });

  it("G-7 예정 배지는 민트, 곧 접종 배지는 살구 계열이다(두 테마, AC-8.2 rgb 기대값)", () => {
    expect([
      lightTokens.badgeUpcomingText,
      lightTokens.badgeUpcomingBackground,
    ]).toEqual(["#17694c", "#e2f6ee"]);
    expect([
      darkTokens.badgeUpcomingText,
      darkTokens.badgeUpcomingBackground,
    ]).toEqual(["#b4f0d8", "#1d4a3b"]);
    expect([
      lightTokens.badgeSoonText,
      lightTokens.badgeSoonBackground,
    ]).toEqual(["#9c4a00", "#fff0d9"]);
    expect([darkTokens.badgeSoonText, darkTokens.badgeSoonBackground]).toEqual([
      "#ffd9a8",
      "#5c3410",
    ]);
    expect([
      lightTokens.badgePastBackground,
      darkTokens.badgePastBackground,
    ]).toEqual(["#f3ebe4", "#463936"]);
  });

  it("G-7 배경은 light 크림 #fff8f1 / dark 코코아 #211a1a이고 THEMES가 scheme별 토큰 객체를 가리킨다(AC-11.1·11.2 rgb 기대값)", () => {
    expect(lightTokens.background).toBe("#fff8f1");
    expect(darkTokens.background).toBe("#211a1a");
    expect(THEMES.light).toBe(lightTokens);
    expect(THEMES.dark).toBe(darkTokens);
  });

  it("G-7 카드·지남 카드·본문·보조·지남 텍스트·CTA·탭·위험 값", () => {
    expect([lightTokens.surface, darkTokens.surface]).toEqual([
      "#ffffff",
      "#2f2525",
    ]);
    expect([lightTokens.surfaceMuted, darkTokens.surfaceMuted]).toEqual([
      "#fbf1e7",
      "#291f1f",
    ]);
    expect([lightTokens.text, darkTokens.text]).toEqual(["#3a2a26", "#fdf3ec"]);
    expect([lightTokens.textSecondary, darkTokens.textSecondary]).toEqual([
      "#7a645b",
      "#cdb8ae",
    ]);
    expect([lightTokens.textPast, darkTokens.textPast]).toEqual([
      "#6a564e",
      "#c2ada3",
    ]);
    expect([lightTokens.primary, darkTokens.primary]).toEqual([
      "#c63d57",
      "#f497a6",
    ]);
    // 다크의 주색은 밝은 파스텔 핑크라 그 위 글자는 어두운 색이다
    expect([lightTokens.onPrimary, darkTokens.onPrimary]).toEqual([
      "#ffffff",
      "#2b1216",
    ]);
    // AC-15.2: 활성 탭 rgb(198, 61, 87), 비활성 탭 rgb(133, 105, 95)
    expect([lightTokens.tabActive, darkTokens.tabActive]).toEqual([
      "#c63d57",
      "#ff9fb0",
    ]);
    expect([lightTokens.tabInactive, darkTokens.tabInactive]).toEqual([
      "#85695f",
      "#bfa99f",
    ]);
    expect([lightTokens.danger, darkTokens.danger]).toEqual([
      "#d0342c",
      "#ff8a80",
    ]);
  });
});
