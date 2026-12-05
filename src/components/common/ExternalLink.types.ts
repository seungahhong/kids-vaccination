import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";

// 바깥 누리집으로 가는 링크의 공통 props(U-38). 네이티브(.tsx)와 웹(.web.tsx)이 같은 계약을 구현하므로 tsc가 두 파일을
// 같은 타입으로 검사한다(LanguagePressable.types.ts와 같은 방식, 설계서 §7.1).
// 링크는 기기의 브라우저(웹은 새 탭)를 연다. 앱이 직접 보내는 네트워크 요청은 없다(FR-13).
export type ExternalLinkProps = {
  readonly testID: string;
  /** 열 주소. https만 받는다 */
  readonly href: `https://${string}`;
  /** 터치 영역(레이아웃). 색은 children의 Text가 정한다 */
  readonly style?: StyleProp<ViewStyle>;
  /** 링크 글자(Text). 접근 이름이 된다 */
  readonly children: ReactNode;
};
