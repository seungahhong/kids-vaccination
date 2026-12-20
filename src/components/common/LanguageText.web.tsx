import type { ComponentProps, ComponentType, ReactElement } from "react";
import { Text } from "react-native";

import { toLanguageTag } from "@/lib/locale";

import type { LanguageTextProps } from "./LanguageText.types";

// 다른 언어 글자의 웹 구현(WCAG 3.1.2): 요소에 lang 속성을 달아 화면 낭독기가 그 언어의 음성으로 읽게 한다.
// jest 대상이 아니며(설계서 §9.1) e2e/questionnaire.spec.ts가 검증한다.

/**
 * react-native-web의 Text는 lang을 DOM 속성으로 넘기지만 RN 타입에는 lang이 없다. 웹 파일에서만 props 타입을 넓힌다
 * (더 많은 props를 받는 타입으로의 대입이라 tsc가 매개변수 호환성으로 검사한다, 단언 없음. LanguagePressable.web.tsx와 같은 방식).
 */
const TextWithLang: ComponentType<
  ComponentProps<typeof Text> & { readonly lang?: string }
> = Text;

/** 글자의 언어를 DOM lang 속성으로 알리는 Text */
export function LanguageText({
  language,
  ...props
}: LanguageTextProps): ReactElement {
  return <TextWithLang {...props} lang={toLanguageTag(language)} />;
}
