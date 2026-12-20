import type { ReactElement } from "react";
import type { ColorValue } from "react-native";

// "곧" 건수가 있는 하단 탭의 이름을 정하는 옵션(2026-12-13 탭 배지). 네이티브(.ts)와 웹(.web.tsx)이 같은 계약을 구현하므로
// tsc가 두 파일을 같은 타입으로 검사한다. 두 플랫폼 모두 접근 이름은 "접종, 곧 2건"이고 만드는 방법만 다르다.
export type SoonTabLabelInput = {
  /** 보이는 탭 라벨("접종") */
  readonly label: string;
  /** 건수까지 읽는 이름("접종, 곧 2건") */
  readonly spokenName: string;
};

/** Tabs.Screen options에 펼쳐 넣는 조각 */
export type SoonTabLabelOptions = {
  readonly tabBarAccessibilityLabel?: string;
  readonly tabBarLabel?: (props: {
    readonly color: ColorValue;
  }) => ReactElement;
};

export type SoonTabLabel = (input: SoonTabLabelInput) => SoonTabLabelOptions;
