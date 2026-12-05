import type { ReactElement } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import Svg, { Circle, Ellipse, Path } from "react-native-svg";

import { useTheme } from "@/contexts/ThemeContext";

// 장식 그림(2026-12-05 아기자기 UI 개편). 앱의 차가운 주사기 아이콘 대신 웃는 아기 얼굴(마스코트)과 반짝이를 그린다.
// - 그림은 코드(react-native-svg)로 그린다. 색은 테마 토큰(mascot*·sparkle*)이라 라이트·다크를 따라가고, 크레딧·외부 파일이 없다.
// - 순수 장식이라 aria-hidden이다: 화면 낭독기는 읽지 않고(웹 aria-hidden, 네이티브 하위 요소 숨김), 이름·뜻은 곁의 글자가 맡는다.
// - 글자가 아니므로 CONTRAST_PAIRS에 등록하지 않는다. 뜻을 전하는 요소(배지·버튼)에는 쓰지 않는다.

export type BabyMascotProps = {
  /** 한 변 크기(pt). 그림은 정사각형 100×100 viewBox를 이 크기로 늘린다 */
  readonly size: number;
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
};

/** 웃는 아기 얼굴: 동그란 얼굴 · 귀 · 머리 한 가닥 · 감은 눈(^ ^) · 볼 터치 · 입 */
export function BabyMascot({
  size,
  testID,
  style,
}: BabyMascotProps): ReactElement {
  const { tokens } = useTheme();
  const feature = {
    stroke: tokens.mascotFeature,
    strokeWidth: 4,
    strokeLinecap: "round",
    fill: "none",
  } as const;

  return (
    <View testID={testID} aria-hidden style={style}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Circle cx={15} cy={56} r={9} fill={tokens.mascotSkin} />
        <Circle cx={85} cy={56} r={9} fill={tokens.mascotSkin} />
        <Circle cx={50} cy={55} r={37} fill={tokens.mascotSkin} />
        <Path
          d="M50 20 C 44 10, 58 5, 61 13 C 63 19, 55 22, 53 17"
          stroke={tokens.mascotHair}
          strokeWidth={4.5}
          strokeLinecap="round"
          fill="none"
        />
        <Path d="M33 54 Q 38 48 43 54" {...feature} />
        <Path d="M57 54 Q 62 48 67 54" {...feature} />
        <Ellipse cx={29} cy={65} rx={7.5} ry={5} fill={tokens.mascotCheek} />
        <Ellipse cx={71} cy={65} rx={7.5} ry={5} fill={tokens.mascotCheek} />
        <Path d="M44 66 Q 50 73 56 66" {...feature} strokeWidth={3.5} />
      </Svg>
    </View>
  );
}

export type SparkleProps = {
  readonly size: number;
  /** "main" = 노랑 별, "alt" = 민트 별 */
  readonly tone?: "main" | "alt";
  readonly style?: StyleProp<ViewStyle>;
};

/** 네 갈래 반짝이 별(장식). 마스코트 둘레에 절대 위치로 띄워 레이아웃에 영향을 주지 않는다 */
export function Sparkle({
  size,
  tone = "main",
  style,
}: SparkleProps): ReactElement {
  const { tokens } = useTheme();

  return (
    <View aria-hidden style={style}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path
          d="M12 1 C 13 8 16 11 23 12 C 16 13 13 16 12 23 C 11 16 8 13 1 12 C 8 11 11 8 12 1 Z"
          fill={tone === "main" ? tokens.sparkle : tokens.sparkleAlt}
        />
      </Svg>
    </View>
  );
}
