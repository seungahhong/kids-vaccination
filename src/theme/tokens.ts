import type { ColorScheme } from "@/types";

// 테마 토큰(설계서 §4.5, PRD §3.4). 하드코딩 색 hex는 이 파일에만 둔다(§7.3).
// 텍스트/배경 쌍은 CONTRAST_PAIRS에 등록된 조합만 컴포넌트에서 쓰고, 대비는 src/theme/__test__/tokens.test.ts가 두 테마에서 ≥ 4.5:1로 강제한다(G-6 (a)).

export const THEME_TOKEN_KEYS = [
  "background",
  "surface",
  "surfaceMuted",
  "border",
  "text",
  "textSecondary",
  "textPast",
  "primary",
  "onPrimary",
  "primarySoft",
  "onPrimarySoft",
  "link",
  "tabActive",
  "tabInactive",
  "chipBackground",
  "chipText",
  "badgeUpcomingBackground",
  "badgeUpcomingText",
  "badgeSoonBackground",
  "badgeSoonText",
  "badgePastBackground",
  "badgePastText",
  "badgeNationalBackground",
  "badgeNationalText",
  "badgeOptionalBackground",
  "badgeOptionalText",
  "badgeCheckupBackground",
  "badgeCheckupText",
  "badgeCompletedBackground",
  "badgeCompletedText",
  "checkboxChecked",
  "onCheckboxChecked",
  "shadow",
  "danger",
  "onDanger",
  "dangerSurface",
  "dangerText",
  // 입력 칸·선택 상자의 테두리(비텍스트 UI 경계 ≥ 3:1, WCAG 1.4.11. 2026-12-05 모바일 검증 B-4)
  "inputBorder",
  // 장식 그림(아기 마스코트·반짝이, 2026-12-05 아기자기 UI). 글자가 아니라 대비 쌍에 등록하지 않는다
  "mascotSkin",
  "mascotCheek",
  "mascotHair",
  "mascotFeature",
  "sparkle",
  "sparkleAlt",
] as const;

export type ThemeTokenKey = (typeof THEME_TOKEN_KEYS)[number];
export type ThemeTokens = Readonly<Record<ThemeTokenKey, string>>;

/**
 * 키 누락·초과 모두 컴파일 오류(satisfies). 처음 값은 설계서 §4.5 표(stone·teal)였고, 2026-12-05 아기자기 UI 개편에서
 * 따뜻한 파스텔로 바꿨다: 크림 배경 · 코코아 글자 · 로즈 주색 · 민트 완료/체크 · 파스텔 배지. 다크는 코코아 바탕에 파스텔 핑크 주색이다
 * (주색 버튼 글자가 어두운 색 onPrimary). 레이아웃·대비 쌍은 그대로이고 두 테마 모두 등록 쌍 ≥ 4.5:1이다
 */
export const lightTokens = {
  background: "#fff8f1",
  surface: "#ffffff",
  surfaceMuted: "#fbf1e7",
  border: "#f2e2d2",
  text: "#3a2a26",
  textSecondary: "#7a645b",
  textPast: "#6a564e",
  primary: "#c63d57",
  onPrimary: "#ffffff",
  primarySoft: "#ffeef0",
  onPrimarySoft: "#b0344c",
  link: "#b0344c",
  tabActive: "#c63d57",
  tabInactive: "#85695f",
  chipBackground: "#f5e4d3",
  chipText: "#5e463b",
  badgeUpcomingBackground: "#e2f6ee",
  badgeUpcomingText: "#17694c",
  badgeSoonBackground: "#fff0d9",
  badgeSoonText: "#9c4a00",
  badgePastBackground: "#f3ebe4",
  badgePastText: "#62514a",
  badgeNationalBackground: "#e5f1ff",
  badgeNationalText: "#24539c",
  badgeOptionalBackground: "#f1eaff",
  badgeOptionalText: "#6639b8",
  // 건강검진·구강검진 종류 배지(2026-12-10). 상태 배지(예정 = 민트)·필수·선택 배지와 겹치지 않는 자주색이고 글자로도 종류를 알린다.
  // 처음 고른 청록은 바로 옆 "예정" 배지와 거의 같은 색이라 브라우저 확인에서 바꿨다
  badgeCheckupBackground: "#fbe7f3",
  badgeCheckupText: "#8e2766",
  badgeCompletedBackground: "#e6f6e3",
  badgeCompletedText: "#2c6625",
  checkboxChecked: "#1a7d59",
  onCheckboxChecked: "#ffffff",
  shadow: "#8a5a48",
  danger: "#d0342c",
  onDanger: "#ffffff",
  dangerSurface: "#fff0ee",
  dangerText: "#b1251f",
  inputBorder: "#a08877",
  mascotSkin: "#ffe1cc",
  mascotCheek: "#ffa9b6",
  mascotHair: "#8b5a44",
  mascotFeature: "#3a2a26",
  sparkle: "#ffc94d",
  sparkleAlt: "#8ee0c0",
} satisfies ThemeTokens;

export const darkTokens = {
  background: "#211a1a",
  surface: "#2f2525",
  surfaceMuted: "#291f1f",
  border: "#4b3c3a",
  text: "#fdf3ec",
  textSecondary: "#cdb8ae",
  textPast: "#c2ada3",
  primary: "#f497a6",
  onPrimary: "#2b1216",
  primarySoft: "#4d2630",
  onPrimarySoft: "#ffc9d2",
  link: "#ff9fb0",
  tabActive: "#ff9fb0",
  tabInactive: "#bfa99f",
  chipBackground: "#463836",
  chipText: "#ead9cf",
  badgeUpcomingBackground: "#1d4a3b",
  badgeUpcomingText: "#b4f0d8",
  badgeSoonBackground: "#5c3410",
  badgeSoonText: "#ffd9a8",
  badgePastBackground: "#463936",
  badgePastText: "#ecdcd4",
  badgeNationalBackground: "#1f3a66",
  badgeNationalText: "#c4dcff",
  badgeOptionalBackground: "#3f2a6b",
  badgeOptionalText: "#ddd0ff",
  badgeCheckupBackground: "#4f1d3c",
  badgeCheckupText: "#ffd3ec",
  badgeCompletedBackground: "#24482a",
  badgeCompletedText: "#c4efc0",
  checkboxChecked: "#7fdcb5",
  onCheckboxChecked: "#1d2a24",
  shadow: "#000000",
  danger: "#ff8a80",
  onDanger: "#2b1216",
  dangerSurface: "#4a1a17",
  dangerText: "#ffb4ab",
  inputBorder: "#8f7a72",
  mascotSkin: "#f6d2b8",
  mascotCheek: "#f28c9e",
  mascotHair: "#a8735a",
  mascotFeature: "#3a2a26",
  sparkle: "#ffd36b",
  sparkleAlt: "#7fdcb5",
} satisfies ThemeTokens;

export const THEMES: Readonly<Record<ColorScheme, ThemeTokens>> = {
  light: lightTokens,
  dark: darkTokens,
};

/**
 * 컴포넌트가 써도 되는 텍스트/배경 조합(설계서 §4.5 실측 쌍). 두 테마 모두 ≥ 4.5:1을 테스트가 강제한다(G-6 (a)).
 * textSecondary/surfaceMuted(원본 stone-500 on stone-100 = 4.40)처럼 미달인 조합은 등록하지 않고 쓰지도 않는다.
 */
export const CONTRAST_PAIRS: readonly (readonly [
  fg: ThemeTokenKey,
  bg: ThemeTokenKey,
])[] = [
  ["text", "background"],
  ["text", "surface"],
  ["text", "surfaceMuted"],
  ["textSecondary", "background"],
  ["textSecondary", "surface"],
  ["textPast", "surfaceMuted"],
  ["onPrimary", "primary"],
  ["onPrimarySoft", "primarySoft"],
  // 바깥 링크 글자(일정 화면 제목 아래 안내 줄의 출처 링크, U-38). 색만으로 구분하지 않게 밑줄도 긋는다.
  // 안내 줄은 2026-12-05부터 상자 없이 화면 배경 위에 있다(background). surface 쌍은 다른 곳에서 링크를 쓸 때를 위해 남긴다
  ["link", "surface"],
  ["link", "background"],
  ["tabActive", "surface"],
  ["tabInactive", "surface"],
  ["chipText", "chipBackground"],
  ["badgeUpcomingText", "badgeUpcomingBackground"],
  ["badgeSoonText", "badgeSoonBackground"],
  ["badgePastText", "badgePastBackground"],
  ["badgeNationalText", "badgeNationalBackground"],
  ["badgeOptionalText", "badgeOptionalBackground"],
  ["badgeCheckupText", "badgeCheckupBackground"],
  ["badgeCompletedText", "badgeCompletedBackground"],
  // 완료 체크박스의 체크 표시(비텍스트지만 텍스트와 같은 4.5:1로 묶어 둔다, U-22)
  ["onCheckboxChecked", "checkboxChecked"],
  ["danger", "background"],
  ["danger", "surface"],
  ["dangerText", "dangerSurface"],
  ["onDanger", "danger"],
];

/**
 * 상호작용 요소 최소 터치 영역(pt·dp). Android(Material)의 48dp에 맞춘다. iOS(HIG) 44pt와 PRD §7.2 G-6 (d)의 44도 함께 충족한다
 * (2026-11-29 모바일 가독성 리서치, 그 전에는 44). 붙어 있는 터치 영역 사이는 SPACING.sm(8) 이상 띄운다
 */
export const MIN_TOUCH_TARGET = 48;

/**
 * 앱 칼럼 최대 너비(pt·CSS px). iPad 기본 해상도(768×1024)의 세로 너비를 "모바일 최대 너비"로 본다(v1.8 U-31).
 * 데스크톱 웹·큰 iPad 가로 화면에서는 헤더·본문·하단 탭 바가 이 너비의 가운데 칼럼에 머물고 더 늘어나지 않는다
 */
export const MAX_CONTENT_WIDTH = 768;

/** 생년월일 피커·테마/언어 옵션의 최소 높이(pt), 설계서 §5.8 */
export const MIN_CONTROL_HEIGHT = 48;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** 모서리. 2026-12-05 아기자기 UI 개편에서 한 단계씩 둥글게 했다(그 전 8 · 12 · 16) */
export const RADIUS = {
  sm: 10,
  md: 14,
  lg: 20,
  full: 999,
} as const;

/**
 * 카드·설정 섹션의 은은한 그림자(색은 tokens.shadow). 테두리를 옅게 하고 그림자로 떠 있는 느낌을 준다.
 * 다크 테마는 그림자가 거의 보이지 않으므로 테두리가 경계를 맡는다
 */
export const SOFT_SHADOW = {
  shadowOffset: { width: 0, height: 3 },
  shadowOpacity: 0.08,
  shadowRadius: 10,
  elevation: 2,
} as const;

/**
 * 글자 크기(pt). 2026-12-05 모바일 검증에서 두 번 올렸다(처음 12 · 14 · 16 · 18 · 22 · 28 → sm 15 → 사용자 결정으로 전체 한 단계).
 * 한글은 같은 크기의 라틴 글자보다 작게 읽히고, 부모가 폰으로 훑어보는 앱이라 iOS 기본 본문(17)에 맞췄다:
 * md 17 = 본문·상세, sm 16 = 날짜·칩·보조 줄, xs 13 = 면책·입력 표시·탭 라벨 같은 캡션(그보다 작게 쓰지 않는다)
 */
export const FONT_SIZE = {
  xs: 13,
  sm: 16,
  md: 17,
  lg: 20,
  xl: 24,
  xxl: 30,
} as const;
