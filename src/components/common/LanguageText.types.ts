import type { ComponentProps } from "react";
import type { Text } from "react-native";

import type { Locale } from "@/types";

// 앱 언어와 다른 언어로 쓰인 글자의 공통 props(WCAG 3.1.2 부분 언어). 문진표 카드의 한국어 원문 줄(앱 언어가 ko가 아닐 때)이 쓴다.
// 네이티브(.tsx)와 웹(.web.tsx)이 같은 계약을 구현하므로 tsc가 두 파일을 같은 타입으로 검사한다(LanguagePressable.types.ts와 같은 방식).
// iOS는 accessibilityLanguage, 웹은 DOM lang 속성으로 알린다. Text 안에 넣은 Text(웹 <span>)로도 쓸 수 있다.
export type LanguageTextProps = ComponentProps<typeof Text> & {
  /** 글자의 언어 */
  readonly language: Locale;
};
