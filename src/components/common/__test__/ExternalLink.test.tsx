import { fireEvent, screen } from "@testing-library/react-native";
import { Linking, Text } from "react-native";

import { ExternalLink } from "@/components/common/ExternalLink";

import { renderWithProviders } from "../../../../test-utils/render";

// 바깥 링크(U-38)의 네이티브 구현 테스트. 웹 구현(ExternalLink.web.tsx, <a target="_blank">)은 e2e/schedule.spec.ts가 본다.
// 링크는 기기의 브라우저를 여는 것이고 앱이 직접 보내는 요청은 없다(FR-13).
const HREF = "https://nip.kdca.go.kr";

// RN jest 프리셋의 Linking.openURL은 이미 jest.fn이다. spyOn은 같은 mock을 돌려주고 restoreAllMocks는 호출 기록을 지우지 않으므로
// (Jest 30) 파일 안에서 기록·구현이 다음 테스트로 이어진다. 그래서 테스트마다 직접 비운다.
const openURL = jest.mocked(Linking.openURL);

beforeEach(() => {
  openURL.mockReset();
});

async function renderLink(): Promise<void> {
  await renderWithProviders(
    <ExternalLink testID="link" href={HREF}>
      <Text>질병관리청</Text>
    </ExternalLink>
  );
  await screen.findByTestId("link");
}

describe("U-38 ExternalLink(네이티브)", () => {
  it("U-38 role link이고 접근 이름이 글자('질병관리청')이며, 누르면 Linking.openURL(href)을 1번 부른다", async () => {
    openURL.mockResolvedValue(undefined);
    await renderLink();

    const link = screen.getByRole("link", { name: "질병관리청" });
    expect(link).toBe(screen.getByTestId("link"));
    expect(openURL).not.toHaveBeenCalled();

    await fireEvent.press(link);

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(HREF);
  });

  it("U-38 열 브라우저가 없어 openURL이 reject해도 처리되지 않은 거부 없이 화면이 그대로다", async () => {
    openURL.mockRejectedValue(new Error("브라우저 없음"));
    await renderLink();

    await fireEvent.press(screen.getByTestId("link"));
    // reject가 catch로 넘어갈 때까지 마이크로태스크를 비운다
    await Promise.resolve();

    expect(openURL).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "질병관리청" })).toBeOnTheScreen();
  });
});
