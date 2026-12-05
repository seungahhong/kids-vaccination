import type { ComponentProps, ComponentType, ReactElement } from "react";
import { Pressable } from "react-native";

import type { ExternalLinkProps } from "./ExternalLink.types";

// 바깥 링크의 웹 구현(U-38): 진짜 <a href>로 렌더한다. 그래야 Enter·가운데 클릭·주소 복사 같은 브라우저 기본 동작과
// 보조기기의 링크 목록이 그대로 동작한다. 새 탭으로 열고(target="_blank") 연 쪽 창을 건드리지 못하게 rel을 붙인다.
// jest 대상이 아니며(설계서 §9.1) e2e/schedule.spec.ts가 검증한다.

/**
 * react-native-web의 Pressable(→ View)은 href가 있으면 <a>로 렌더하고 hrefAttrs를 target·rel 속성으로 넘기지만
 * RN 타입에는 둘 다 없다. 웹 파일에서만 props 타입을 넓힌다: 더 많은 props를 받는 타입으로의 대입이라 tsc가
 * 매개변수 호환성으로 검사한다(단언 없음, LanguagePressable.web.tsx와 같은 방식).
 */
const PressableAnchor: ComponentType<
  ComponentProps<typeof Pressable> & {
    readonly href?: string;
    readonly hrefAttrs?: {
      readonly target?: "_blank";
      readonly rel?: string;
    };
  }
> = Pressable;

/** 새 탭으로 href를 여는 링크(<a>) */
export function ExternalLink({
  testID,
  href,
  style,
  children,
}: ExternalLinkProps): ReactElement {
  return (
    <PressableAnchor
      testID={testID}
      role="link"
      href={href}
      hrefAttrs={{ target: "_blank", rel: "noopener noreferrer" }}
      style={style}
    >
      {children}
    </PressableAnchor>
  );
}
