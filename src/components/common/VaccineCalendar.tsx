import type { ReactElement } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";

import { useTheme } from "@/contexts/ThemeContext";

// 홈 제목 위 장식 그림: 달력 + 주사기(2026-12-05 아기자기 UI). 예전 홈의 주사기 아이콘과 일정 화면의 달력 아이콘을 한 장으로 합쳐
// 앱이 무엇을 하는지(접종 날짜 관리) 보여 주고, 색은 현재 테마 토큰(로즈 주색 · 민트 · 노랑 반짝이)을 따른다.
// - 코드(react-native-svg)로 그려 라이트·다크를 따라가고 외부 파일이 없다.
// - 순수 장식이라 aria-hidden이다. 글자가 아니므로 CONTRAST_PAIRS에 등록하지 않는다.

export type VaccineCalendarProps = {
  /** 한 변 크기(pt). 100×100 viewBox를 이 크기로 늘린다 */
  readonly size: number;
  readonly testID?: string;
  readonly style?: StyleProp<ViewStyle>;
};

/** 달력의 날짜 점 위치(3열 × 2줄). 가운데 아래 칸은 접종일(민트 원 + 체크)이라 비운다 */
const DAY_DOTS = [
  [30, 52],
  [44, 52],
  [58, 52],
  [30, 66],
] as const;

export function VaccineCalendar({
  size,
  testID,
  style,
}: VaccineCalendarProps): ReactElement {
  const { tokens } = useTheme();

  return (
    <View testID={testID} aria-hidden style={style}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        {/* 달력 몸통과 윗단(주색 띠) */}
        <Rect
          x={14}
          y={20}
          width={60}
          height={60}
          rx={12}
          fill={tokens.surface}
          stroke={tokens.primary}
          strokeWidth={3}
        />
        <Path
          d="M14 32 a12 12 0 0 1 12 -12 h36 a12 12 0 0 1 12 12 v6 h-60 z"
          fill={tokens.primary}
        />
        {/* 고리 두 개 */}
        <Rect
          x={27}
          y={13}
          width={7}
          height={14}
          rx={3.5}
          fill={tokens.onPrimarySoft}
        />
        <Rect
          x={54}
          y={13}
          width={7}
          height={14}
          rx={3.5}
          fill={tokens.onPrimarySoft}
        />
        {DAY_DOTS.map(([cx, cy]) => (
          <Circle
            key={`${cx}-${cy}`}
            cx={cx}
            cy={cy}
            r={4}
            fill={tokens.mascotCheek}
          />
        ))}
        {/* 접종일: 민트 원 + 체크 */}
        <Circle cx={44} cy={66} r={7} fill={tokens.sparkleAlt} />
        <Path
          d="M40.5 66 l2.5 2.5 l4.5 -5"
          stroke={tokens.surface}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        {/* 주사기: 달력 오른쪽 아래에 비스듬히 걸친다 */}
        <G transform="translate(64 80) rotate(-45)">
          <Line
            x1={-16}
            y1={0}
            x2={-4}
            y2={0}
            stroke={tokens.onPrimarySoft}
            strokeWidth={3}
            strokeLinecap="round"
          />
          <Rect
            x={-19}
            y={-6}
            width={4}
            height={12}
            rx={2}
            fill={tokens.onPrimarySoft}
          />
          <Rect
            x={-4}
            y={-7}
            width={30}
            height={14}
            rx={4}
            fill={tokens.surface}
            stroke={tokens.onPrimarySoft}
            strokeWidth={3}
          />
          <Rect
            x={8}
            y={-3}
            width={15}
            height={6}
            rx={2}
            fill={tokens.sparkleAlt}
          />
          <Line
            x1={26}
            y1={0}
            x2={38}
            y2={0}
            stroke={tokens.onPrimarySoft}
            strokeWidth={2.5}
            strokeLinecap="round"
          />
        </G>
      </Svg>
    </View>
  );
}
