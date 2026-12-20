import { fireEvent, screen } from "@testing-library/react-native";
import { type ReactElement, useEffect, useState } from "react";
import { Platform, Pressable, Text } from "react-native";

import { Disclaimer } from "@/components/common/Disclaimer";
import { Screen } from "@/components/common/Screen";
import { lightTokens } from "@/theme/tokens";

import {
  closestScrollView,
  fireLayout,
  hideKeyboard,
  renderWithProviders,
  showKeyboard,
} from "../../../../test-utils/render";

// 화면 셸 Screen(설계서 §5.8) 컴포넌트 테스트. 라우터 없이 renderWithProviders(루트 레이아웃과 같은 Provider 트리 + LoadingGate)로 렌더한다.
// 리뷰 R3-02(U-08): 라우트 화면 테스트 파일에 있던 지원 테스트를 대상 옆으로 옮겼다. describe·it 제목은 그대로라 fullName이 같다.
// - G-5: app/(tabs)/__test__/tabs.test.tsx(P7 당시 유일한 jest 파일)에서 옮김. 같은 describe의 Disclaimer 테스트는 Disclaimer.test.tsx,
//   renderWithProviders now 주입 테스트는 test-utils/__test__/render.test.tsx에 있다.
// - R1-02 [지원]: app/(tabs)/__test__/home.test.tsx에서 옮김. 홈 화면 자체의 스크롤 구조(R1-02)는 그 파일에 남아 있다.
// - 화면 키보드: 앱(Android 에뮬레이터)에서 재현한 결함의 회귀 테스트. 홈 아이 추가 폼의 이름 입력 칸이 키보드에 가렸다.
//   실제 키보드·스크롤은 jest에 없으므로 스크롤 영역에 준 props·높이만 본다(계산은 src/hooks/__test__/useKeyboardOverlap.test.tsx).

describe("G-5 공통 컴포넌트와 renderWithProviders", () => {
  it("G-5 renderWithProviders: Screen 셸과 Disclaimer를 Provider 트리(LoadingGate 포함) 안에서 렌더한다 — screen-* 배경은 background 토큰, disclaimer 텍스트는 common.disclaimer(ko)", async () => {
    await renderWithProviders(
      <Screen testID="screen-settings" scroll>
        <Disclaimer />
      </Screen>
    );

    expect(await screen.findByTestId("disclaimer")).toHaveTextContent(
      "이 정보는 참고용이며, 정확한 내용은 의료진과 상담하세요."
    );
    expect(screen.getByTestId("screen-settings")).toHaveStyle({
      backgroundColor: lightTokens.background,
    });
    expect(screen.queryByTestId("loading-gate")).toBeNull();
  });
});

describe("R1-02 홈 본문 스크롤", () => {
  it("R1-02 [지원] Screen은 scroll을 주지 않으면(기본값 false) 본문을 ScrollView에 담지 않는다(설계서 §5.8 scroll?: boolean)", async () => {
    await renderWithProviders(
      <Screen testID="screen-home">
        <Text testID="screen-body">본문</Text>
      </Screen>
    );

    expect(closestScrollView(await screen.findByTestId("screen-body"))).toBe(
      null
    );
    expect(screen.getByTestId("screen-home")).toBeOnTheScreen();
  });
});

describe("본문 내용이 바뀌면 스크롤 위치를 처음으로", () => {
  function Mounted({ onMount }: { readonly onMount: () => void }) {
    useEffect(onMount, [onMount]);
    return <Text testID="screen-body">본문</Text>;
  }

  function Harness({
    onMount,
  }: {
    readonly onMount: () => void;
  }): ReactElement {
    const [content, setContent] = useState("a");
    const [other, setOther] = useState(0);
    return (
      <Screen testID="screen-questionnaire" scroll contentKey={content}>
        <Mounted onMount={onMount} />
        <Pressable testID="same-content" onPress={() => setOther((n) => n + 1)}>
          <Text>{String(other)}</Text>
        </Pressable>
        <Pressable testID="other-content" onPress={() => setContent("b")}>
          <Text>다른 내용</Text>
        </Pressable>
      </Screen>
    );
  }

  it("contentKey가 바뀌면 스크롤 영역을 다시 마운트하고(맨 위에서 시작), 같으면 그대로 둔다", async () => {
    const onMount = jest.fn();
    await renderWithProviders(<Harness onMount={onMount} />);
    const before = closestScrollView(await screen.findByTestId("screen-body"));
    expect(onMount).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId("same-content"));
    expect(
      closestScrollView(screen.getByTestId("screen-body")) === before
    ).toBe(true);
    expect(onMount).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId("other-content"));
    const after = closestScrollView(screen.getByTestId("screen-body"));
    expect(after === null || after === before).toBe(false);
    expect(onMount).toHaveBeenCalledTimes(2);
  });
});

describe("화면 키보드에 가리는 본문 입력 칸", () => {
  async function renderScrollBody() {
    await renderWithProviders(
      <Screen testID="screen-home" scroll>
        <Text testID="screen-body">본문</Text>
      </Screen>
    );
    const scroll = closestScrollView(await screen.findByTestId("screen-body"));
    if (scroll === null) throw new Error("본문이 ScrollView 안에 없다");
    return scroll;
  }

  it("본문 ScrollView는 iOS에서 키보드 inset과 포커스된 입력 칸으로의 스크롤을 스스로 맞추고(automaticallyAdjustKeyboardInsets), 키보드가 뜬 채로 누른 버튼이 한 번에 눌린다(keyboardShouldPersistTaps handled)", async () => {
    const scroll = await renderScrollBody();

    expect(scroll).toHaveProp("automaticallyAdjustKeyboardInsets", true);
    expect(scroll).toHaveProp("keyboardShouldPersistTaps", "handled");
  });

  it("android: 키보드가 화면 아래쪽을 가리면 그 높이만큼 본문 스크롤 영역을 줄이고(창이 줄지 않는 edge-to-edge), 닫히면 되돌린다", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const scroll = await renderScrollBody();
    await fireLayout(screen.getByTestId("screen-home"), 840);
    expect(scroll).toHaveStyle({ flex: 1, marginBottom: 0 });

    await showKeyboard(580);
    expect(scroll).toHaveStyle({ flex: 1, marginBottom: 260 });

    await hideKeyboard();
    expect(scroll).toHaveStyle({ flex: 1, marginBottom: 0 });
  });

  it("ios: 키보드가 떠도 스크롤 영역 높이는 그대로다(네이티브 inset과 겹쳐 두 번 줄지 않게)", async () => {
    jest.replaceProperty(Platform, "OS", "ios");
    const scroll = await renderScrollBody();
    await fireLayout(screen.getByTestId("screen-home"), 840);

    await showKeyboard(580);

    expect(scroll).toHaveStyle({ flex: 1, marginBottom: 0 });
  });
});
