import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { CHILDREN_KEY, expect, tabOf, test } from "./fixtures";

// axe-core 자동 검사(WCAG 2.1 A·AA + best-practice): 사람이 정한 항목만 보던 a11y 스펙(G-6·R1~R3)이 놓치는 규칙 위반을 화면 상태별로 잡는다.
// 떠난 탭은 DOM에 남지만 useBlurInert가 inert를 붙이므로 axe도 숨은 것으로 본다. 그래서 페이지 전체를 검사한다.
// 하단 탭은 홈·접종(/schedule)·검진(/checkups)·설정 4개다(2026-12-13 일정 탭 분리). 아이 2명 상태는 두 아이 모두 두 탭에 "곧" 항목이 있어
// 하단 탭 배지(tab-soon-badge-*)와 아이 칩 배지(child-soon-badge, 선택 칩 soft·비선택 칩 strong)가 그려진 채로 검사된다.
// 배지 숫자는 접근성 트리에서 숨겼지만(aria-hidden) 화면에 보이는 글자라 axe도 본다: color-contrast는 숨긴 요소를 빼지 않고
// (excludeHidden false), label-content-name-mismatch(WCAG 2.5.3)는 보이는 글자(배지 숫자 + 라벨)가 접근 이름("접종, 곧 9건")에
// 낱말 순서대로 들어 있는지 본다. 배지 글자의 대비는 e2e/a11y.spec.ts G-6 (b)도 따로 잰다.

// best-practice는 WCAG 조항은 아니지만 랜드마크(region)·제목 구조 같은 화면 낭독기 탐색 품질을 본다(리뷰 R4-05)
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"];

const TWO_CHILDREN = JSON.stringify({
  v: 1,
  activeId: "c2",
  children: [
    {
      id: "c1",
      name: "서준",
      birthdate: "2024-01-31",
      completed: ["bcg-1", "hepb-1"],
    },
    // hepb-3 = 체크된 체크박스(완료 구역), hepb-1 = 체크박스 없는 지난 카드의 '완료' 배지(U-34).
    // 고정 시각 2026-10-18의 "곧" 건수(완료 체크한 것 제외): 이 아이는 곧 접종 7건(8건 중 hepb-3 완료)·곧 검진 1건(infant-checkup-2),
    // 서준은 곧 접종 2건(hepa-2·ijev-3)·곧 검진 2건(infant-checkup-5·infant-dental-2)이다. 탭 배지는 두 아이의 합(접종 9·검진 3)이다
    { id: "c2", birthdate: "2026-04-30", completed: ["hepb-1", "hepb-3"] },
  ],
});

// 하단 탭 바는 region 규칙에서만 뺀다. 탭 바 뿌리 View는 expo-router(react-navigation BottomTabBar) 내부라 role을 줄 수 없고,
// BottomTabBar를 감싸 navigation 랜드마크를 주려면 공개되지 않은 경로를 import해야 한다. 탭 바 자체는 role tablist·tab이라
// 키보드·화면 낭독기로 쓸 수 있다(G-6·R2-01). 다른 규칙(대비·이름 등)은 탭 바에도 그대로 적용한다.
const TAB_BAR_MARK = "data-axe-tab-bar";

async function markTabBar(page: Page): Promise<void> {
  await page.evaluate((mark) => {
    for (const tab of document.querySelectorAll('a[role="tab"]')) {
      tab.closest('[role="tablist"]')?.parentElement?.setAttribute(mark, "");
    }
  }, TAB_BAR_MARK);
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  await markTabBar(page);
  const rest = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .disableRules(["region"])
    .analyze();
  const region = await new AxeBuilder({ page })
    .withRules(["region"])
    .exclude(`[${TAB_BAR_MARK}]`)
    .analyze();
  const violations = [...rest.violations, ...region.violations];
  const summary = violations.map(
    (v) =>
      `${v.id} [${v.impact ?? "-"}] ${v.help}\n` +
      v.nodes
        .slice(0, 5)
        .map((n) => `    ${n.target.join(" ")} :: ${n.failureSummary ?? ""}`)
        .join("\n")
  );
  expect(summary, summary.join("\n")).toEqual([]);
}

/** 라벨이 name인 하단 탭을 누른다(접종·검진 탭 이름에는 "곧" 건수가 붙을 수 있다) */
async function openTab(page: Page, name: string): Promise<void> {
  await tabOf(page, name).click();
}

for (const theme of ["light", "dark"] as const) {
  test.describe(`AXE ${theme}`, () => {
    test.beforeEach(async ({ seed }) => {
      await seed({ "vaccination-app-theme": theme });
    });

    test(`AXE-1 ${theme} 아이 없는 홈(아이 추가 폼)`, async ({
      page,
      screenOf,
    }) => {
      await page.goto("/");
      await expect(screenOf("home")).toBeVisible();
      await expectNoAxeViolations(page);
    });

    for (const [tab, screen] of [
      ["접종", "schedule"],
      ["검진", "checkups"],
    ] as const) {
      test(`AXE-2 ${theme} 아이 없는 ${tab}(빈 상태)`, async ({
        page,
        screenOf,
      }) => {
        await page.goto("/");
        await openTab(page, tab);
        await expect(screenOf(screen).getByTestId("go-home")).toBeVisible();
        await expectNoAxeViolations(page);
      });
    }
  });

  test.describe(`AXE ${theme} 아이 2명`, () => {
    test.beforeEach(async ({ seed }) => {
      await seed({
        "vaccination-app-theme": theme,
        [CHILDREN_KEY]: TWO_CHILDREN,
      });
    });

    test(`AXE-3 ${theme} 홈 목록`, async ({ page, screenOf }) => {
      await page.goto("/");
      await expect(screenOf("home").getByTestId("home-children")).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`AXE-4 ${theme} 헤더 아이 추가 메뉴`, async ({ page }) => {
      await page.goto("/");
      await page.getByTestId("header-add-child-button").first().click();
      await expect(page.getByTestId("header-add-panel")).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`AXE-5 ${theme} 헤더 언어 메뉴`, async ({ page }) => {
      await page.goto("/");
      await page.getByTestId("header-language-button").first().click();
      await expect(page.getByTestId("header-language-panel")).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test(`AXE-6 ${theme} 접종 전체·카드 펼침·완료 체크·곧 배지`, async ({
      page,
      screenOf,
    }) => {
      await page.goto("/");
      await openTab(page, "접종");
      const schedule = screenOf("schedule");
      // 곧 배지가 그려진 상태를 검사한다: 하단 탭 배지(접종 9·검진 3)와 두 아이 칩의 배지(서준 2·선택된 아이 7)
      await expect(tabOf(page, "접종")).toHaveAccessibleName("접종, 곧 9건");
      await expect(tabOf(page, "검진")).toHaveAccessibleName("검진, 곧 3건");
      await expect(
        page.getByTestId("tab-soon-badge-schedule").first()
      ).toHaveText("9");
      await expect(
        page.getByTestId("tab-soon-badge-checkups").first()
      ).toHaveText("3");
      await expect(schedule.getByTestId("child-soon-badge")).toHaveText([
        "2",
        "7",
      ]);
      await schedule.getByTestId("card-toggle").first().click();
      await expect(schedule.getByTestId("card-details").first()).toBeVisible();
      await expectNoAxeViolations(page);
    });

    for (const filter of ["upcoming", "past"] as const) {
      test(`AXE-7 ${theme} 접종 필터 ${filter}`, async ({ page, screenOf }) => {
        await page.goto("/");
        await openTab(page, "접종");
        await screenOf("schedule").getByTestId(`filter-${filter}`).click();
        await expectNoAxeViolations(page);
      });
    }

    // 2026-12-13: 검진 탭(/checkups). 검진 카드(kind-badge·'곧 검진' 배지)와 펼친 상세의 문진표 버튼, 곧 배지가 있는 아이 칩
    test(`AXE-9 ${theme} 검진 전체·카드 펼침(문진표 버튼)·곧 배지`, async ({
      page,
      screenOf,
    }) => {
      await page.goto("/");
      await openTab(page, "검진");
      const checkups = screenOf("checkups");
      const card = checkups.getByTestId("schedule-card-infant-checkup-2");
      await expect(card.getByTestId("kind-badge")).toHaveText("건강검진");
      await expect(card.getByTestId("status-badge")).toHaveText("곧 검진");
      // 곧 배지: 하단 탭 배지(접종 9·검진 3)와 두 아이 칩의 배지(서준 2·선택된 아이 1)
      await expect(
        page.getByTestId("tab-soon-badge-checkups").first()
      ).toHaveText("3");
      await expect(checkups.getByTestId("child-soon-badge")).toHaveText([
        "2",
        "1",
      ]);
      await card.getByTestId("card-toggle").click();
      await expect(
        card.getByTestId("questionnaire-open-infant-checkup-2")
      ).toBeVisible();
      await expectNoAxeViolations(page);
    });

    for (const filter of ["upcoming", "past"] as const) {
      test(`AXE-12 ${theme} 검진 필터 ${filter}`, async ({
        page,
        screenOf,
      }) => {
        await page.goto("/");
        await openTab(page, "검진");
        const checkups = screenOf("checkups");
        await checkups.getByTestId(`filter-${filter}`).click();
        await expect(checkups.getByTestId(`filter-${filter}`)).toHaveAttribute(
          "aria-selected",
          "true"
        );
        await expectNoAxeViolations(page);
      });
    }

    // 2026-12-13: 문진표 화면(숨은 탭). 기본 상태와, 쉬운 설명 펼침·덧붙임 칸·표(숫자)·답 지우기·모두 지우기 확인 상자를 연 상태
    test(`AXE-10 ${theme} 문진표 영유아(설명 펼침·덧붙임 칸·표·모두 지우기 확인)`, async ({
      page,
      screenOf,
    }) => {
      await page.goto("/questionnaire?form=infant-checkup-1&child=c2&dose=1");
      const screen = screenOf("questionnaire");
      await expect(screen.getByTestId("questionnaire-progress")).toBeVisible();
      await expectNoAxeViolations(page);

      const premature = screen.getByTestId("questionnaire-item-s2-q3");
      await premature.getByTestId("questionnaire-help-toggle").click();
      await expect(premature.getByTestId("questionnaire-help")).toBeVisible();
      await premature.getByTestId("questionnaire-option-0").click();
      await premature.getByTestId("questionnaire-option-detail-0").fill("36주");
      await screen
        .getByTestId("questionnaire-item-s2-q2")
        .getByTestId("questionnaire-grid-0-0")
        .fill("50");
      await screen
        .getByTestId("questionnaire-field-guardianName")
        .fill("홍길동");
      await screen.getByTestId("questionnaire-clear-all").click();
      await expect(
        screen.getByTestId("questionnaire-clear-group")
      ).toBeVisible();
      await expectNoAxeViolations(page);
    });

    // 학생 본인 작성 안내·성별 radiogroup·증상 표(행마다 radiogroup)와 구강검진 문진표의 여러 개 고르기(group + checkbox)
    test(`AXE-11 ${theme} 문진표 학생(본인 작성 안내·성별·증상 표·여러 개 고르기)`, async ({
      page,
      screenOf,
    }) => {
      const screen = screenOf("questionnaire");
      await page.goto("/questionnaire?form=school-secondary&child=c1&dose=3");
      await expect(
        screen.getByTestId("questionnaire-student-note")
      ).toBeVisible();
      await screen.getByTestId("questionnaire-sex-female").click();
      await screen
        .getByTestId("questionnaire-item-s1-q6")
        .getByTestId("questionnaire-grid-0-option-0")
        .click();
      await expectNoAxeViolations(page);

      await page.goto("/questionnaire?form=school-dental&child=c1&dose=3");
      const multiple = screen.getByTestId("questionnaire-item-s2-q8");
      await multiple.getByTestId("questionnaire-option-0").click();
      await expect(
        multiple.getByTestId("questionnaire-option-0")
      ).toHaveAttribute("aria-checked", "true");
      await expectNoAxeViolations(page);
    });

    test(`AXE-8 ${theme} 설정·아이 삭제 확인`, async ({ page, screenOf }) => {
      await page.goto("/");
      await openTab(page, "설정");
      const settings = screenOf("settings");
      await expectNoAxeViolations(page);
      await settings.getByTestId("child-delete").first().click();
      await expect(
        settings.getByTestId("child-delete-question").first()
      ).toBeVisible();
      await expectNoAxeViolations(page);
    });
  });
}
