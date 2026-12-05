import type { ReactElement } from "react";
import { Linking, Pressable } from "react-native";

import type { ExternalLinkProps } from "./ExternalLink.types";
import { withPressFeedback } from "./pressFeedback";

// 바깥 링크의 네이티브 구현(U-38): role="link" Pressable을 누르면 Linking.openURL로 기기의 기본 브라우저를 연다.
// 웹 번들은 Metro가 같은 이름의 ExternalLink.web.tsx(<a target="_blank">)를 고른다.
// 열 브라우저가 없으면 openURL이 reject한다. 알릴 길(Alert)은 쓰지 않으므로 조용히 넘긴다 —
// 출처 이름은 화면에 글자로 남아 있어 링크가 열리지 않아도 정보는 잃지 않는다.

/** 누르면 기기 브라우저로 href를 여는 링크 */
export function ExternalLink({
  testID,
  href,
  style,
  children,
}: ExternalLinkProps): ReactElement {
  return (
    <Pressable
      testID={testID}
      role="link"
      onPress={() => {
        Linking.openURL(href).catch(() => {});
      }}
      style={withPressFeedback(style)}
    >
      {children}
    </Pressable>
  );
}
