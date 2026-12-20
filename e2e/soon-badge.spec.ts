import type { Locator, Page } from "@playwright/test";

import {
  CHILDREN_KEY,
  expect,
  readChildren,
  TAB_NAMES_KO,
  tabOf,
  test,
} from "./fixtures";

// 곧 해야 할 일정 숫자 배지(US-27·FR-20, 2026-12-13 사용자 결정).
// 접종(/schedule)·검진(/checkups) 하단 탭 아이콘에는 저장된 아이 전체의 "곧 접종"·"곧 검진" 건수 배지(tab-soon-badge-{탭})가,
// 각 화면의 아이 칩(child-option)에는 그 아이의 그 탭 건수 배지(child-soon-badge)가 있다.
// "곧"은 시작일이 오늘 + 30일 이내(기간 중 포함)인 항목이고 완료 체크한 것은 세지 않는다(src/lib/schedule.ts의 isSoonPending).
// 숫자 배지는 aria-hidden이고 건수는 탭·칩의 접근 이름("접종, 곧 4건", "철수, 곧 3건")이 알린다. 0건이면 배지도 덧붙임도 없다.
//
// 기대값은 고정 시각 2026-10-18의 실제 데이터(src/data/*.json, generateSchedule)로 센 것이다:
// - 철수(2021-01-07): 곧 접종 dtap-5·ipv-4·mmr-2(3건), 곧 검진 infant-checkup-8(1건)
// - 하늘(2025-12-01): 곧 접종 ipv-3(1건), 곧 검진 infant-checkup-3(1건)
// - 바다(2025-06-01): 곧 접종 5건(ipv-3·hepa-1·ijev-1·ijev-2·dtap-4), 곧 검진 0건
// - 단비(2026-04-30): 곧 접종 8건, 곧 검진 infant-checkup-2(1건)
// 화면의 "곧 접종"·"곧 검진" 상태 배지 수로도 다시 세어 배지 숫자와 카드가 어긋나지 않는지 함께 본다.

const TWO_CHILDREN = JSON.stringify({
  v: 1,
  activeId: "c1",
  children: [
    { id: "c1", name: "철수", birthdate: "2021-01-07", completed: [] },
    { id: "c2", name: "하늘", birthdate: "2025-12-01", completed: [] },
  ],
});

/** 곧 검진이 없는 아이(바다)를 둔 목록(AC-27.4) */
const WITH_NO_SOON_CHECKUP = JSON.stringify({
  v: 1,
  activeId: "c1",
  children: [
    { id: "c1", name: "철수", birthdate: "2021-01-07", completed: [] },
    { id: "c2", name: "바다", birthdate: "2025-06-01", completed: [] },
  ],
});

/** 곧 검진이 infant-checkup-2 하나뿐인 아이 1명(AC-27.3) */
const ONE_CHILD = JSON.stringify({
  v: 1,
  activeId: "c1",
  children: [
    { id: "c1", name: "단비", birthdate: "2026-04-30", completed: [] },
  ],
});

/**
 * 하단 탭 배지(탭 바는 화면 밖에 하나뿐이다). 탭 바 구현(react-navigation)이 탭 아이콘을 선택·비선택 두 벌 겹쳐 그리고
 * 투명도로 바꾸므로 tabBarIcon 안의 배지도 탭마다 두 개다. 그래서 개수 대신 "모든 배지가 같은 글자"로 판정한다
 */
function tabBadge(page: Page, tab: "schedule" | "checkups"): Locator {
  return page.getByTestId(`tab-soon-badge-${tab}`);
}

/** 그 탭의 배지가 1개 이상 있고 모두 text이며 aria-hidden이다 */
async function expectTabBadge(
  page: Page,
  tab: "schedule" | "checkups",
  text: string
): Promise<void> {
  const badges = tabBadge(page, tab);
  await expect
    .poll(async () => {
      const texts = await badges.allInnerTexts();
      return texts.length > 0 && texts.every((value) => value === text);
    })
    .toBe(true);
  for (const badge of await badges.all()) {
    await expect(badge).toHaveAttribute("aria-hidden", "true");
  }
}

/** 화면 안의 아이 칩(radio) */
function chip(scope: Locator, name: string): Locator {
  return scope.getByRole("radio", {
    name: new RegExp(`^${name}([,、，].*)?$`),
  });
}

/** 선택된 아이의 카드 중 상태 배지 글자가 text인 것의 수(전체 필터) */
function badgesWithText(scope: Locator, text: string): Locator {
  return scope.getByTestId("status-badge").filter({ hasText: text });
}

test("AC-27.1 아이 '철수'(2021-01-07)·'하늘'(2025-12-01)이 저장돼 있으면 홈·설정 어느 화면에서든 접종 탭 배지는 두 아이의 곧 접종 합 4, 검진 탭 배지는 곧 검진 합 2이고 탭 접근 이름은 '접종, 곧 4건'·'검진, 곧 2건'이며 배지는 aria-hidden이다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: TWO_CHILDREN });
  await page.goto("/");
  await expect(screenOf("home")).toBeVisible();

  for (const screen of ["home", "settings"] as const) {
    if (screen === "settings") {
      await tabOf(page, "설정").click();
      await expect(screenOf("settings")).toBeVisible();
    }
    const vaccinationTab = tabOf(page, "접종");
    const checkupTab = tabOf(page, "검진");
    await expect(vaccinationTab).toHaveAccessibleName("접종, 곧 4건");
    await expect(checkupTab).toHaveAccessibleName("검진, 곧 2건");
    // 배지는 각 탭 버튼 안에 있다
    await expect(
      vaccinationTab.getByTestId("tab-soon-badge-schedule").first()
    ).toHaveText("4");
    await expect(
      checkupTab.getByTestId("tab-soon-badge-checkups").first()
    ).toHaveText("2");
    await expectTabBadge(page, "schedule", "4");
    await expectTabBadge(page, "checkups", "2");
    // 홈·설정 탭에는 배지가 없고 이름도 라벨 그대로다
    await expect(
      page.getByRole("tab", { name: "홈", exact: true })
    ).toHaveCount(1);
    await expect(
      page.getByRole("tab", { name: "설정", exact: true })
    ).toHaveCount(1);
  }
});

test("AC-27.2 같은 두 아이일 때 접종 탭(/schedule)의 아이 칩 배지는 철수 3·하늘 1(이름 '철수, 곧 3건'·'하늘, 곧 1건')이고 검진 탭(/checkups)은 철수 1·하늘 1이며, 각 수는 그 아이 카드의 '곧 접종'·'곧 검진' 상태 배지 수와 같다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: TWO_CHILDREN });

  const cases = [
    {
      path: "/schedule",
      screen: "schedule",
      soonText: "곧 접종",
      counts: { 철수: 3, 하늘: 1 },
    },
    {
      path: "/checkups",
      screen: "checkups",
      soonText: "곧 검진",
      counts: { 철수: 1, 하늘: 1 },
    },
  ] as const;

  for (const { path, screen: name, soonText, counts } of cases) {
    await page.goto(path);
    const screen = screenOf(name);
    await expect(screen.getByTestId("child-option")).toHaveCount(2);
    for (const [childName, count] of Object.entries(counts)) {
      const option = chip(screen, childName);
      await expect(option).toHaveAccessibleName(`${childName}, 곧 ${count}건`);
      await expect(option.getByTestId("child-soon-badge")).toHaveText(
        String(count)
      );
      await expect(option.getByTestId("child-soon-badge")).toHaveAttribute(
        "aria-hidden",
        "true"
      );
      // 칩을 골라 그 아이의 카드에서 곧 항목 수를 다시 센다
      await option.click();
      await expect(option).toHaveAttribute("aria-checked", "true");
      await expect(badgesWithText(screen, soonText)).toHaveCount(count);
    }
  }
});

test("AC-27.3 두 아이일 때 접종 탭에서 철수의 곧 접종 dtap-5를 완료 체크하면 접종 탭 배지가 4 → 3('접종, 곧 3건'), 철수 칩 배지가 3 → 2('철수, 곧 2건')로 줄고 하늘 칩·검진 탭 배지는 그대로다", async ({
  page,
  seed,
  screenOf,
}) => {
  // 두 아이: 접종 탭에서 철수의 dtap-5(곧 접종)를 체크한다
  await seed({ [CHILDREN_KEY]: TWO_CHILDREN });
  await page.goto("/schedule");
  const schedule = screenOf("schedule");
  const cheolsu = chip(schedule, "철수");
  await expect(cheolsu).toHaveAttribute("aria-checked", "true");
  await expectTabBadge(page, "schedule", "4");
  await expect(cheolsu.getByTestId("child-soon-badge")).toHaveText("3");

  await schedule
    .getByTestId("schedule-card-dtap-5")
    .getByTestId("complete-checkbox")
    .click();
  await expect(
    schedule
      .getByTestId("schedule-card-dtap-5")
      .getByTestId("complete-checkbox")
  ).toHaveAttribute("aria-checked", "true");

  await expectTabBadge(page, "schedule", "3");
  await expect(tabOf(page, "접종")).toHaveAccessibleName("접종, 곧 3건");
  await expect(cheolsu).toHaveAccessibleName("철수, 곧 2건");
  await expect(cheolsu.getByTestId("child-soon-badge")).toHaveText("2");
  // 다른 아이·다른 탭의 수는 그대로다
  await expect(chip(schedule, "하늘")).toHaveAccessibleName("하늘, 곧 1건");
  await expectTabBadge(page, "checkups", "2");
});

test("AC-27.3 아이가 단비(2026-04-30) 1명일 때 검진 탭에서 infant-checkup-2를 체크하면 검진 탭 배지와 칩 배지가 사라지고 탭 이름은 '검진', 칩 이름은 '단비'가 되며 접종 탭은 '접종, 곧 8건' 그대로다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: ONE_CHILD });
  await page.goto("/checkups");
  const checkups = screenOf("checkups");
  const danbi = chip(checkups, "단비");
  await expectTabBadge(page, "checkups", "1");
  await expect(tabOf(page, "검진")).toHaveAccessibleName("검진, 곧 1건");
  await expect(tabOf(page, "접종")).toHaveAccessibleName("접종, 곧 8건");
  await expect(danbi).toHaveAccessibleName("단비, 곧 1건");
  await expect(danbi.getByTestId("child-soon-badge")).toHaveText("1");

  const checkbox = checkups
    .getByTestId("schedule-card-infant-checkup-2")
    .getByTestId("complete-checkbox");
  await checkbox.click();
  await expect(checkbox).toHaveAttribute("aria-checked", "true");

  await expect(tabBadge(page, "checkups")).toHaveCount(0);
  await expect(tabOf(page, "검진")).toHaveAccessibleName("검진");
  await expect(
    page.getByRole("tab", { name: "검진", exact: true })
  ).toHaveCount(1);
  await expect(danbi.getByTestId("child-soon-badge")).toHaveCount(0);
  await expect(danbi).toHaveAccessibleName("단비");
  await expectTabBadge(page, "schedule", "8");
  await expect(tabOf(page, "접종")).toHaveAccessibleName("접종, 곧 8건");
  await expect
    .poll(() => readChildren(page))
    .toEqual({
      v: 1,
      activeId: "c1",
      children: [
        {
          id: "c1",
          name: "단비",
          birthdate: "2026-04-30",
          completed: ["infant-checkup-2"],
        },
      ],
    });
});

test("AC-27.4 곧 검진이 없는 아이 '바다'(2025-06-01)의 검진 탭 칩에는 배지가 없고 이름은 '바다' 그대로이며(접종 탭에서는 '바다, 곧 5건'), 철수 칩은 '철수, 곧 1건'이다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: WITH_NO_SOON_CHECKUP });
  await page.goto("/checkups");
  const checkups = screenOf("checkups");
  const bada = chip(checkups, "바다");
  await expect(checkups.getByTestId("child-option")).toHaveCount(2);
  await expect(bada).toHaveAccessibleName("바다");
  await expect(bada.getByTestId("child-soon-badge")).toHaveCount(0);
  await expect(chip(checkups, "철수")).toHaveAccessibleName("철수, 곧 1건");
  await expect(checkups.getByTestId("child-soon-badge")).toHaveCount(1);
  await expect(tabOf(page, "검진")).toHaveAccessibleName("검진, 곧 1건");
  // 바다를 골라도 곧 검진 카드는 없다
  await bada.click();
  await expect(bada).toHaveAttribute("aria-checked", "true");
  await expect(badgesWithText(checkups, "곧 검진")).toHaveCount(0);

  await tabOf(page, "접종").click();
  const schedule = screenOf("schedule");
  await expect(schedule).toBeVisible();
  await expect(chip(schedule, "바다")).toHaveAccessibleName("바다, 곧 5건");
  await expect(tabOf(page, "접종")).toHaveAccessibleName("접종, 곧 8건");
});

test("AC-27.4 저장된 아이가 없으면 탭 배지가 하나도 없고 하단 탭 이름은 정확히 홈·접종·검진·설정이다", async ({
  page,
  screenOf,
}) => {
  await page.goto("/");
  await expect(screenOf("home")).toBeVisible();
  const tabs = page.getByRole("tab");
  await expect(tabs).toHaveCount(TAB_NAMES_KO.length);
  for (const [index, name] of TAB_NAMES_KO.entries()) {
    await expect(tabs.nth(index)).toHaveAccessibleName(name);
  }
  await expect(page.locator('[data-testid^="tab-soon-badge-"]')).toHaveCount(0);
});

// 곧 할 일 요약 줄(2026-12-19 사용자 결정): 하단 탭의 빨간 숫자 배지는 그대로 두고, 화면 안에서 그 숫자가 "곧 접종"이라는 것을 잇는다.
// 상태 필터 아래·목록 위에 빨간 숫자(같은 SoonBadge, aria-hidden) → 카드와 같은 주황 배지 "곧 접종 n건" → "맨 위 카드부터 확인하세요"가 있고,
// 그 바로 아래 맨 위 카드 n장이 "곧 접종" 카드다. 건수는 선택된 아이의 그 탭 곧 항목(완료 체크 제외) = 아이 칩 배지 수다.
test("AC-27.6 두 아이일 때 접종 탭(철수 선택)의 필터 아래·목록 위에 요약 줄이 있고 빨간 숫자 3(aria-hidden)·주황 배지 '곧 접종 3건'·'맨 위 카드부터 확인하세요'이며, 바로 아래 맨 위 카드 3장이 '곧 접종' 카드다. '지남'에서는 없고 '예정'에서는 다시 있으며, 하늘을 고르면 '곧 접종 1건'이다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: TWO_CHILDREN });
  await page.goto("/schedule");
  const schedule = screenOf("schedule");
  const summary = schedule.getByTestId("schedule-soon-summary");
  await expect(summary).toBeVisible();
  const badge = summary.getByTestId("schedule-soon-summary-badge");
  await expect(badge).toHaveText("3");
  await expect(badge).toHaveAttribute("aria-hidden", "true");
  await expect(summary.getByTestId("schedule-soon-summary-label")).toHaveText(
    "곧 접종 3건"
  );
  await expect(summary.getByTestId("schedule-soon-summary-hint")).toHaveText(
    "맨 위 카드부터 확인하세요"
  );
  // 누르는 요소가 아니다(Tab 정지점이 늘지 않음)
  await expect(summary.locator("[tabindex], a, button")).toHaveCount(0);

  // 위치: 상태 필터 아래, 목록 패널 위
  const filterBox = await schedule.getByRole("tablist").boundingBox();
  const summaryBox = await summary.boundingBox();
  const panelBox = await schedule.getByRole("tabpanel").boundingBox();
  expect(filterBox && summaryBox && panelBox).toBeTruthy();
  if (filterBox && summaryBox && panelBox) {
    expect(summaryBox.y).toBeGreaterThanOrEqual(filterBox.y + filterBox.height);
    expect(panelBox.y).toBeGreaterThanOrEqual(summaryBox.y + summaryBox.height);
  }

  // 맨 위 카드 3장이 곧 접종이고 넷째 카드는 아니다
  const statuses = schedule
    .locator('[data-testid^="schedule-card-"]')
    .getByTestId("status-badge");
  for (const index of [0, 1, 2]) {
    await expect(statuses.nth(index)).toHaveText("곧 접종");
  }
  await expect(statuses.nth(3)).not.toHaveText("곧 접종");

  await schedule.getByRole("tab", { name: "지남" }).click();
  await expect(summary).toHaveCount(0);
  await schedule.getByRole("tab", { name: "예정" }).click();
  await expect(summary.getByTestId("schedule-soon-summary-label")).toHaveText(
    "곧 접종 3건"
  );

  await chip(schedule, "하늘").click();
  await expect(summary.getByTestId("schedule-soon-summary-label")).toHaveText(
    "곧 접종 1건"
  );
  await expect(summary.getByTestId("schedule-soon-summary-badge")).toHaveText(
    "1"
  );
});

test("AC-27.6 아이가 단비(2026-04-30) 1명이면 검진 탭 요약 줄이 '곧 검진 1건'이고 맨 위 카드가 infant-checkup-2이며, 그 카드를 완료 체크하면 탭 배지와 함께 요약 줄도 사라진다. 영어로 바꾸면 요약은 'Coming Soon: 8'·'Start with the cards at the top'이다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [CHILDREN_KEY]: ONE_CHILD });
  await page.goto("/checkups");
  const checkups = screenOf("checkups");
  const summary = checkups.getByTestId("schedule-soon-summary");
  await expect(summary.getByTestId("schedule-soon-summary-label")).toHaveText(
    "곧 검진 1건"
  );
  await expect(
    checkups.locator('[data-testid^="schedule-card-"]').first()
  ).toHaveAttribute("data-testid", "schedule-card-infant-checkup-2");

  const checkbox = checkups
    .getByTestId("schedule-card-infant-checkup-2")
    .getByTestId("complete-checkbox");
  await checkbox.click();
  await expect(checkbox).toHaveAttribute("aria-checked", "true");
  await expect(summary).toHaveCount(0);
  await expect(tabBadge(page, "checkups")).toHaveCount(0);

  await page.evaluate(() =>
    window.localStorage.setItem("vaccination-app-locale", "en")
  );
  await page.goto("/schedule");
  const schedule = screenOf("schedule");
  const english = schedule.getByTestId("schedule-soon-summary");
  await expect(english.getByTestId("schedule-soon-summary-label")).toHaveText(
    "Coming Soon: 8"
  );
  await expect(english.getByTestId("schedule-soon-summary-hint")).toHaveText(
    "Start with the cards at the top"
  );
});
