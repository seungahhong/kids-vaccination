import type { Locator } from "@playwright/test";

import { expect, tabOf, test } from "./fixtures";

// v1.8 U-31 보조 테스트: 데스크톱처럼 창이 넓어도 앱은 iPad 세로 너비(768px, MAX_CONTENT_WIDTH) 이하의 가운데 열로 보이고 더 늘어나지
// 않는다. 루트 레이아웃(app/_layout.tsx)이 창 전체 app-backdrop 안에 app-frame(maxWidth 768, 가운데)을 두고, 창이 더 넓을 때만 열
// 양옆에 경계선을 그린다. 헤더·본문·하단 탭 바가 모두 이 열 안에 있다. AC 판정이 아니므로 제목은 U-31로 시작한다.

const MAX_CONTENT_WIDTH = 768;

/** 요소의 boundingBox(없으면 실패) */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("boundingBox 없음");
  return box;
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
]) {
  test(`U-31 ${viewport.width}×${viewport.height} 창에서 앱 열(app-frame)은 너비 768로 가운데에 있고, 헤더·홈 본문·하단 탭 바가 그 열 안에 있으며 열 양옆에 경계선이 있다`, async ({
    page,
    screenOf,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const home = screenOf("home");
    await expect(home).toBeVisible();

    const frame = await boxOf(page.getByTestId("app-frame"));
    expect(frame.width).toBe(MAX_CONTENT_WIDTH);
    expect(frame.x).toBeCloseTo((viewport.width - MAX_CONTENT_WIDTH) / 2, 0);
    for (const [name, locator] of [
      ["app-header", home.getByTestId("app-header")],
      ["screen-home", home],
      ["tablist", page.getByRole("tablist")],
    ] as const) {
      const box = await boxOf(locator);
      expect(box.x, name).toBeGreaterThanOrEqual(frame.x);
      expect(box.x + box.width, name).toBeLessThanOrEqual(
        frame.x + frame.width + 0.5
      );
    }
    const borders = await page.getByTestId("app-frame").evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.borderLeftWidth, style.borderRightWidth];
    });
    expect(borders).toEqual(["1px", "1px"]);
  });
}

test("U-31 390×844(휴대폰)과 768×1024(iPad 세로) 창에서는 앱 열이 창 너비를 꽉 채우고 양옆 경계선이 없다", async ({
  page,
  screenOf,
}) => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(screenOf("home")).toBeVisible();

    const frame = await boxOf(page.getByTestId("app-frame"));
    expect(frame.x).toBe(0);
    expect(frame.width).toBe(viewport.width);
    const borders = await page
      .getByTestId("app-frame")
      .evaluate((element) => getComputedStyle(element).borderLeftWidth);
    expect(borders).toBe("0px");
  }
});

// 2026-12-13 탭 분리(U-46) 보조 테스트: 하단 탭이 4개(홈·접종·검진·설정)가 되어 탭 하나의 폭이 줄었다(390px 창에서 약 98px, 320px 창에서 80px).
// 언어마다 라벨이 말줄임 없이 한 줄에 들어가는지 본다(가장 긴 라벨은 en "Checkups"). 320px는 WCAG 1.4.10 리플로 기준 폭이다.
// 생년월일을 시드해 접종·검진 탭에 곧 할 일정 건수 배지가 있는 상태로 잰다(배지는 아이콘에 걸쳐 그려져 라벨 폭을 줄이지 않는다).
const TAB_LABELS = [
  ["ko", ["홈", "접종", "검진", "설정"]],
  ["en", ["Home", "Vaccines", "Checkups", "Settings"]],
  ["ja", ["ホーム", "接種", "健診", "設定"]],
  ["zh", ["首页", "接种", "检查", "设置"]],
] as const;

for (const [locale, labels] of TAB_LABELS) {
  test(`U-46 저장값 locale '${locale}'·생년월일 2026-04-30이면 390px·320px 폭에서 하단 탭 4개가 같은 폭으로 창을 나눠 쓰고 라벨 ${labels.join("·")}이 잘리지 않는다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    await seed({
      "vaccination-app-locale": locale,
      "vaccination-app-birthdate": "2026-04-30",
    });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await expect(screenOf("home")).toBeVisible();
      await expect(page.getByTestId("tab-soon-badge-schedule")).not.toHaveCount(
        0
      );

      let right = 0;
      for (const label of labels) {
        const tab = tabOf(page, label);
        const box = await boxOf(tab);
        // 탭 4개가 왼쪽부터 빈틈·겹침 없이 창 너비를 4등분한다
        expect(box.x, `${width}px ${label}`).toBeCloseTo(right, 0);
        expect(box.width, `${width}px ${label}`).toBeCloseTo(width / 4, 0);
        right = box.x + box.width;
        const clipped = await tab
          .getByText(label, { exact: true })
          .evaluate((element) => element.scrollWidth > element.clientWidth);
        expect(clipped, `${width}px ${label} 라벨 잘림`).toBe(false);
      }
      expect(right).toBeCloseTo(width, 0);
    }
  });
}

// 2026-12-20 앱 이름을 접종·검진을 아우르는 "수첩" 이름으로 바꿨다(사용자 결정). 헤더 이름은 numberOfLines 1이라 넘치면 "…"로
// 잘리므로, 아이가 있어 헤더에 "아이 추가" 버튼까지 있는 가장 좁은 320px 폭에서도 4개 언어 이름이 다 보이는지 본다.
const HEADER_NAMES = [
  ["ko", "아이수첩"],
  ["en", "Kids Health"],
  ["ja", "子ども手帳"],
  ["zh", "儿童手册"],
] as const;

for (const [locale, name] of HEADER_NAMES) {
  test(`U-46 저장값 locale '${locale}'·아이 1명이면 320px 폭 헤더의 짧은 앱 이름 '${name}'이 잘리지 않는다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    await seed({
      "vaccination-app-locale": locale,
      "vaccination-app-birthdate": "2026-04-30",
    });
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto("/");
    const home = screenOf("home");
    await expect(home).toBeVisible();
    await expect(home.getByTestId("header-add-child-button")).toBeVisible();
    const appName = home.getByTestId("header-app-name");
    await expect(appName).toHaveText(name);
    const clipped = await appName.evaluate(
      (element) => element.scrollWidth > element.clientWidth
    );
    expect(clipped, `320px ${locale} 헤더 이름 잘림`).toBe(false);
  });
}
