import type { Page } from "@playwright/test";

import {
  expect,
  expectTabsInOrder,
  type ScreenName,
  TAB_NAMES_KO,
  tabOf,
  test,
  textColor,
} from "./fixtures";

// FR-11 하단 탭(US-15) E2E 판정 테스트. 제목은 AC ID로 시작한다(PRD §7.3 집계 규칙).
// 하단 탭은 웹에서 role="tab" + aria-selected로 렌더되고 접근 이름은 tabBarAccessibilityLabel이다(R-10 실측).
// 2026-12-13 사용자 결정으로 일정 탭을 접종(/schedule)·검진(/checkups) 탭으로 나눠 탭은 4개(홈·접종·검진·설정)다.
// 접종·검진 탭은 곧 할 일정이 있으면 접근 이름 뒤에 건수가 붙으므로("접종, 곧 8건") 탭은 tabOf로 라벨만 맞춰 찾는다.

type TabName = (typeof TAB_NAMES_KO)[number];

/** 이름이 selected인 탭만 aria-selected="true"이고 나머지는 "false"다 */
async function expectOnlySelected(
  page: Page,
  selected: TabName
): Promise<void> {
  for (const name of TAB_NAMES_KO) {
    await expect(tabOf(page, name)).toHaveAttribute(
      "aria-selected",
      name === selected ? "true" : "false"
    );
  }
}

test("AC-15.1 '/'에 진입하면 role=tab이 정확히 4개(홈·접종·검진·설정 순)이고 홈 탭만 aria-selected=true다", async ({
  page,
  screenOf,
}) => {
  await page.goto("/");
  await expect(screenOf("home")).toBeVisible();

  await expectTabsInOrder(page, TAB_NAMES_KO);
  await expectOnlySelected(page, "홈");
});

const SCHEDULE_TABS: readonly {
  tab: TabName;
  path: string;
  screen: ScreenName;
  title: string;
}[] = [
  { tab: "접종", path: "/schedule", screen: "schedule", title: "접종 일정" },
  { tab: "검진", path: "/checkups", screen: "checkups", title: "검진 일정" },
];

for (const { tab, path, screen, title } of SCHEDULE_TABS) {
  test(`AC-15.2 ${tab} 탭을 누르면 경로가 ${path}이고 제목이 '${title}'이며 그 탭만 selected이고 활성 라벨 rgb(198, 61, 87)·비활성 라벨 rgb(133, 105, 95)이다`, async ({
    page,
    screenOf,
  }) => {
    await page.goto("/");
    await expect(screenOf("home")).toBeVisible();

    await tabOf(page, tab).click();

    await expect(page).toHaveURL(path);
    await expect(
      screenOf(screen).getByRole("heading", { level: 1 })
    ).toHaveText(title);
    await expectOnlySelected(page, tab);

    const activeLabel = tabOf(page, tab).getByText(tab, { exact: true });
    const inactiveLabel = tabOf(page, "홈").getByText("홈", { exact: true });
    expect(await textColor(activeLabel)).toBe("rgb(198, 61, 87)");
    expect(await textColor(inactiveLabel)).toBe("rgb(133, 105, 95)");
  });
}

test("AC-15.3 /schedule에서 검진 탭, 설정 탭, 이어서 홈 탭을 누르면 경로가 /checkups, /settings, /가 되고 각 시점의 활성 탭이 selected다", async ({
  page,
  screenOf,
}) => {
  await page.goto("/schedule");
  await expect(screenOf("schedule")).toBeVisible();
  await expectOnlySelected(page, "접종");

  await tabOf(page, "검진").click();
  await expect(page).toHaveURL("/checkups");
  await expect(screenOf("checkups")).toBeVisible();
  await expectOnlySelected(page, "검진");

  await tabOf(page, "설정").click();
  await expect(page).toHaveURL("/settings");
  await expectOnlySelected(page, "설정");

  await tabOf(page, "홈").click();
  await expect(page).toHaveURL("/");
  await expectOnlySelected(page, "홈");
});

// 보조 테스트(U-46 탭 분리, AC 집계 제외): 탭을 누르지 않고 주소로 바로 들어오거나(북마크·바로가기) 새로고침해도 그 탭이 선택된다.
// SDK 58은 선언되지 않은 화면을 렌더하지 않으므로, 새로 생긴 /checkups가 탭 화면으로 등록돼 있는지도 여기서 드러난다.
for (const { tab, path, screen, title } of SCHEDULE_TABS) {
  test(`U-46 ${path}로 바로 진입하고 새로고침해도 ${tab} 탭만 selected이고 제목이 '${title}'이다`, async ({
    page,
    screenOf,
  }) => {
    await page.goto(path);
    const heading = screenOf(screen).getByRole("heading", { level: 1 });
    await expect(heading).toHaveText(title);
    // 저장된 아이가 없어 화면에 상태 필터(role=tab)가 없으므로 role=tab은 하단 탭 4개뿐이다
    await expectTabsInOrder(page, TAB_NAMES_KO);
    await expectOnlySelected(page, tab);

    await page.reload();

    await expect(page).toHaveURL(path);
    await expect(heading).toHaveText(title);
    await expectOnlySelected(page, tab);
  });
}

test("AC-15.4 저장값 locale 'zh'로 '/'에 진입하면 탭 라벨이 순서대로 首页·接种·检查·设置다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ "vaccination-app-locale": "zh" });
  await page.goto("/");
  await expect(screenOf("home")).toBeVisible();

  await expectTabsInOrder(page, ["首页", "接种", "检查", "设置"]);
});
