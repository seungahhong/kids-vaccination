import { useCallback, useEffect, useState } from "react";
import {
  Keyboard,
  type KeyboardEvent,
  type LayoutChangeEvent,
  Platform,
} from "react-native";

// Android 화면 키보드가 뷰의 아래쪽을 얼마나 가리는지 알려 준다. Android는 edge-to-edge가 기본이라(SDK 58, Android 16부터 강제)
// 키보드가 떠도 창 크기가 줄지 않고 키보드가 화면 위에 덮인다(windowSoftInputMode adjustResize가 동작하지 않음). 그래서 아래쪽에 있는
// 입력 칸(아이 이름)이 키보드에 가렸다. 이 높이만큼 스크롤 영역을 줄이면 Android ScrollView가 포커스된 입력 칸을 보이는 곳으로 옮긴다.
// 계산은 RN KeyboardAvoidingView와 같다: 뷰의 아래 끝(onLayout의 y + height) − 키보드 위 끝(endCoordinates.screenY).
// onLayout의 y는 부모 기준이므로 부모가 화면 맨 위에서 시작하는 뷰(화면 셸 Screen, 그 안의 헤더 메뉴 층)에만 쓴다.
// iOS는 ScrollView의 automaticallyAdjustKeyboardInsets가 inset과 스크롤을 네이티브에서 맞추므로 여기서는 항상 0이다(둘 다 쓰면 두 번
// 줄어든다). 웹은 브라우저가 처리한다. Platform.OS는 렌더 시점에 읽는다(jest.replaceProperty로 분기를 검증, BirthdatePicker와 같은 방식).

export type KeyboardOverlap = {
  /** 키보드가 뷰의 아래쪽을 가린 높이(dp). 키보드가 없거나 뷰에 닿지 않거나 Android가 아니면 0 */
  readonly overlap: number;
  /** 가려지는 높이를 잴 뷰의 onLayout에 준다 */
  readonly onLayout: (event: LayoutChangeEvent) => void;
};

export function useKeyboardOverlap(): KeyboardOverlap {
  const android = Platform.OS === "android";
  const [bottom, setBottom] = useState(0);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);

  useEffect(() => {
    if (!android) return;
    const shown = Keyboard.addListener(
      "keyboardDidShow",
      (event: KeyboardEvent) => setKeyboardTop(event.endCoordinates.screenY)
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardTop(null)
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [android]);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setBottom(y + height);
  }, []);

  return {
    overlap: keyboardTop === null ? 0 : Math.max(0, bottom - keyboardTop),
    onLayout,
  };
}
