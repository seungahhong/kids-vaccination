import type { ReactElement } from "react";
import { Text } from "react-native";

import { toLanguageTag } from "@/lib/locale";

import type { LanguageTextProps } from "./LanguageText.types";

// 다른 언어 글자의 네이티브 구현(WCAG 3.1.2): iOS VoiceOver는 accessibilityLanguage(BCP 47)의 발음 규칙으로 읽는다(Android는 무시).
// Text 안에 넣은 Text는 네이티브에서 바깥 Text 하나로 합쳐 읽히므로, 섞인 줄에서는 바깥 줄의 언어를 따른다.
// 웹 번들은 Metro가 같은 이름의 LanguageText.web.tsx를 고른다.

/** 글자의 언어를 화면 낭독기에 알리는 Text */
export function LanguageText({
  language,
  ...props
}: LanguageTextProps): ReactElement {
  return <Text {...props} accessibilityLanguage={toLanguageTag(language)} />;
}
