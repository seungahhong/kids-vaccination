import { render, screen } from "@testing-library/react-native";
import {
  DeviceEventEmitter,
  Keyboard,
  Platform,
  StyleSheet,
  View,
} from "react-native";

import { useKeyboardOverlap } from "@/hooks/useKeyboardOverlap";

import {
  fireLayout,
  hideKeyboard,
  showKeyboard,
} from "../../../test-utils/render";

// 화면 키보드가 뷰의 아래쪽을 가린 높이를 주는 훅(useKeyboardOverlap). Android 에뮬레이터에서 재현한 결함의 회귀 테스트다:
// edge-to-edge라 키보드가 떠도 창이 줄지 않아 홈 아이 추가 폼의 이름 입력 칸이 키보드에 가렸다.
// 실제 키보드·스크롤은 jest에 없으므로 여기서는 계산만 본다(뷰의 아래 끝 − 키보드 위 끝). 화면에 붙인 결과는
// Screen.test.tsx·AppHeader.test.tsx가 본다. 키보드 이벤트는 test-utils의 showKeyboard·hideKeyboard로 보낸다.

/** 훅을 단 뷰. 가린 높이는 marginBottom으로 드러낸다 */
function Probe() {
  const { overlap, onLayout } = useKeyboardOverlap();
  return (
    <View
      testID="probe"
      onLayout={onLayout}
      style={StyleSheet.compose(styles.fill, { marginBottom: overlap })}
    />
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

async function renderProbe(os: typeof Platform.OS) {
  jest.replaceProperty(Platform, "OS", os);
  await render(<Probe />);
  return screen.getByTestId("probe");
}

/** 뷰가 부모 안에서 y ~ y + height에 배치됐다 */
const layout = (y: number, height: number) =>
  fireLayout(screen.getByTestId("probe"), height, y);

describe("화면 키보드가 가린 높이(useKeyboardOverlap)", () => {
  it("android: 키보드가 뜨면 뷰의 아래 끝 − 키보드 위 끝을 주고, 키보드가 닫히면 0으로 돌아간다", async () => {
    const probe = await renderProbe("android");
    await layout(0, 840);
    expect(probe).toHaveStyle({ marginBottom: 0 });

    await showKeyboard(580);
    expect(probe).toHaveStyle({ marginBottom: 260 });

    await hideKeyboard();
    expect(probe).toHaveStyle({ marginBottom: 0 });
  });

  it("android: 뷰가 부모 맨 위에서 시작하지 않으면(헤더 아래의 메뉴 층) y까지 더해 아래 끝을 구한다", async () => {
    const probe = await renderProbe("android");
    await layout(100, 740);

    await showKeyboard(580);

    expect(probe).toHaveStyle({ marginBottom: 260 });
  });

  it("android: 키보드 높이가 바뀌면(이모지 패널 등 keyboardDidShow 재발생) 새 높이를 따른다", async () => {
    const probe = await renderProbe("android");
    await layout(0, 840);
    await showKeyboard(580);

    await showKeyboard(500);

    expect(probe).toHaveStyle({ marginBottom: 340 });
  });

  it("android: 키보드가 뜬 뒤에 뷰가 배치돼도 그 배치로 다시 계산한다", async () => {
    const probe = await renderProbe("android");
    await showKeyboard(580);
    expect(probe).toHaveStyle({ marginBottom: 0 });

    await layout(0, 840);

    expect(probe).toHaveStyle({ marginBottom: 260 });
  });

  it("android: 키보드가 뷰 아래 끝에 닿지 않으면(창이 스스로 줄어든 기기) 0이다", async () => {
    const probe = await renderProbe("android");
    await layout(0, 540);

    await showKeyboard(580);

    expect(probe).toHaveStyle({ marginBottom: 0 });
  });

  it("android: 언마운트하면 키보드 구독을 푼다", async () => {
    const before = DeviceEventEmitter.listenerCount("keyboardDidShow");
    await renderProbe("android");
    expect(DeviceEventEmitter.listenerCount("keyboardDidShow")).toBe(
      before + 1
    );

    await screen.unmount();

    expect(DeviceEventEmitter.listenerCount("keyboardDidShow")).toBe(before);
    expect(DeviceEventEmitter.listenerCount("keyboardDidHide")).toBe(
      DeviceEventEmitter.listenerCount("keyboardDidShow")
    );
  });

  it.each(["ios", "web"] as const)(
    "%s: 키보드를 구독하지 않고 항상 0이다(iOS는 ScrollView의 automaticallyAdjustKeyboardInsets, 웹은 브라우저가 맡는다)",
    async (os) => {
      const addListener = jest.spyOn(Keyboard, "addListener");
      const probe = await renderProbe(os);
      await layout(0, 840);

      await showKeyboard(580);

      expect(addListener).not.toHaveBeenCalled();
      expect(probe).toHaveStyle({ marginBottom: 0 });
    }
  );
});
