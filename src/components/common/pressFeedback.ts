import type {
  PressableStateCallbackType,
  StyleProp,
  ViewStyle,
} from "react-native";

// 눌림 피드백(2026-12-05 모바일 검증 B-1). 폰에서 누른 버튼이 아무 반응이 없으면 "안 눌린" 것처럼 느껴진다
// (Material 3 pressed state, Apple HIG "controls respond visibly"). 모든 앱 Pressable의 style을 이 함수로 감싸
// 누르는 동안만 살짝 투명해지게 한다. 색을 바꾸지 않으므로 대비 쌍(CONTRAST_PAIRS)과 무관하고 플랫폼 공통이다.

/** 누르는 동안의 불투명도 */
export const PRESSED_OPACITY = 0.7;

const PRESSED: ViewStyle = { opacity: PRESSED_OPACITY };

/** Pressable style에 눌림 피드백을 더한다: style={withPressFeedback([styles.x, …])} */
export function withPressFeedback(
  style: StyleProp<ViewStyle>
): (state: PressableStateCallbackType) => StyleProp<ViewStyle> {
  return ({ pressed }) => (pressed ? [style, PRESSED] : style);
}
