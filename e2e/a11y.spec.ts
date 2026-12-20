import type { Locator, Page } from "@playwright/test";

import {
  bgColor,
  birthdateParts,
  CHILDREN_KEY,
  DARK_BG,
  expect,
  fillBirthdate,
  LIGHT_BG,
  type SeedValues,
  test,
} from "./fixtures";

// G-6(NFR-05) 접근성 보조 테스트(PRD §7.2 G-6 (b)·(d), §4 Phase 11, 설계서 §9.8). AC 판정 테스트가 아니므로
// 제목은 "G-6 …"로 시작해 PRD §7.3 AC 집계(^AC-n.m)에서 빠진다.
// (d) 터치 영역: G-6 표에서 웹 role 열이 "—"가 아닌 상호작용 요소의 boundingBox가 모두 48×48 이상이다(뷰포트 390×844).
//     PRD G-6 (d)의 기준은 44×44(iOS HIG)이고, 앱은 Android 권장 48dp에 맞춰 더 엄격하게 본다(MIN_TOUCH_TARGET, 2026-11-29).
//     네이티브 전용 행(birthdate-picker-button, iOS 모달 확인·취소)은 웹에 없으므로 제외한다.
// (b) 렌더 대비: 홈(birthdate-input 연·월·일 선택 상자에 2024-01-31 선택 포함)·접종(bcg-1 펼침, 지남 카드 포함)·검진(문진표 버튼·지남 카드 포함)
//     ·문진표·설정 × 라이트·다크에서
//     직접 텍스트 노드를 가진 모든 요소와 모든 input 요소의 computed color와, 자신 또는 가장 가까운 조상의 불투명
//     backgroundColor 사이의 WCAG 대비가 4.5 이상이다. aria-disabled="true" 하위는 제외한다(WCAG 1.4.3 비활성 예외).
//     범위는 활성 화면 컨테이너(screen-*)와 하단 탭 바다. 떠난 화면은 aria-hidden 상태로 DOM에 남으므로 범위로 한정한다(AD-08).
//     곧 배지(하단 탭 tab-soon-badge-*, 아이 칩 child-soon-badge, 2026-12-13)의 숫자는 접근성 트리에서 숨겼지만(aria-hidden)
//     화면에 보이는 글자라 대비 대상이다. 이 스캔은 aria-hidden을 건너뛰지 않으므로 배지 숫자도 함께 보고, 배지만 따로 재는 테스트도 둔다.

const BIRTHDATE_KEY = "vaccination-app-birthdate";
const THEME_KEY = "vaccination-app-theme";
const MIN_TARGET_PX = 48;
const MIN_CONTRAST = 4.5;
const SCREEN_BACKGROUND = { light: LIGHT_BG, dark: DARK_BG } as const;
const SCHEMES = ["light", "dark"] as const;

type Scheme = (typeof SCHEMES)[number];

/**
 * 하단 탭(이름이 홈·접종·검진·설정인 role=tab, 2026-12-13 탭 분리). 접종·검진 화면의 상태 필터도 role=tab이라 이름으로 한정한다.
 * 접종·검진 탭은 "곧" 항목이 있으면 이름 뒤에 건수가 붙는다("접종, 곧 8건")
 */
function bottomTabs(page: Page): Locator {
  return page.getByRole("tab", { name: /^(홈|접종|검진|설정)([,、，].*)?$/ });
}

/** 하단 탭 바(하단 탭을 담은 tablist) */
function bottomTabBar(page: Page): Locator {
  return page
    .getByRole("tablist")
    .filter({ has: page.getByRole("tab", { name: "홈", exact: true }) });
}

// ---------------------------------------------------------------------------
// (d) 터치 영역 ≥ 48×48
// ---------------------------------------------------------------------------

type TargetSize = {
  readonly target: string;
  readonly width: number;
  readonly height: number;
};

/** locator가 정확히 expectedCount개이고, 각 요소의 크기(px)를 돌려준다. boundingBox가 없으면 0×0으로 기록해 실패로 드러낸다 */
async function measureTargets(
  target: string,
  locator: Locator,
  expectedCount: number
): Promise<TargetSize[]> {
  await expect(locator).toHaveCount(expectedCount);
  const sizes: TargetSize[] = [];
  for (let index = 0; index < expectedCount; index += 1) {
    const box = await locator.nth(index).boundingBox();
    sizes.push({
      target: `${target}[${index}]`,
      width: box?.width ?? 0,
      height: box?.height ?? 0,
    });
  }
  return sizes;
}

function expectTouchTargets(sizes: readonly TargetSize[]): void {
  const smallest = (key: "width" | "height") =>
    Math.min(...sizes.map((size) => size[key]));
  test.info().annotations.push({
    type: "touch-target",
    description: `${sizes.length}개 측정, 최소 너비 ${smallest("width")}px · 최소 높이 ${smallest("height")}px`,
  });
  const tooSmall = sizes.filter(
    (size) => size.width < MIN_TARGET_PX || size.height < MIN_TARGET_PX
  );
  expect(tooSmall, `${MIN_TARGET_PX}×${MIN_TARGET_PX}px 미만 요소`).toEqual([]);
}

test("G-6 (d) 홈: 하단 탭 4개·저장된 아이 바로가기·헤더의 아이 추가·테마 스위치·언어 버튼, 펼친 아이 추가 메뉴의 연·월·일 선택 상자 3개·child-name-input·birthdate-submit, 펼친 언어 항목 4개의 boundingBox가 모두 48×48 이상이다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [BIRTHDATE_KEY]: "2026-04-30" });
  await page.goto("/");
  const home = screenOf("home");
  await expect(home).toBeVisible();

  expectTouchTargets([
    ...(await measureTargets("하단 탭", bottomTabs(page), 4)),
    ...(await measureTargets(
      "child-shortcut",
      home.getByTestId("child-shortcut"),
      1
    )),
    ...(await measureTargets(
      "header-add-child-button",
      home.getByTestId("header-add-child-button"),
      1
    )),
    ...(await measureTargets(
      "header-theme-toggle",
      home.getByTestId("header-theme-toggle"),
      1
    )),
    ...(await measureTargets(
      "header-language-button",
      home.getByTestId("header-language-button"),
      1
    )),
  ]);
  // FR-16 U-30: 헤더 아이 추가 메뉴(아이가 있을 때의 추가 폼)
  await home.getByTestId("header-add-child-button").click();
  const panel = home.getByTestId("header-add-panel");
  await fillBirthdate(panel, "2024-01-31");
  expectTouchTargets([
    // v1.8 U-32: 웹 피커는 연·월·일 <select> 3개다
    ...(await measureTargets(
      "birthdate-select",
      panel.getByTestId("birthdate-input").getByRole("combobox"),
      3
    )),
    ...(await measureTargets(
      "child-name-input",
      panel.getByTestId("child-name-input"),
      1
    )),
    ...(await measureTargets(
      "birthdate-submit",
      panel.getByTestId("birthdate-submit"),
      1
    )),
  ]);
  await home.getByTestId("header-add-child-button").click();
  // FR-15: 헤더 언어 목록을 펼친 상태의 항목
  await home.getByTestId("header-language-button").click();
  expectTouchTargets(
    await measureTargets(
      "header-locale-option",
      home.getByTestId(/^header-locale-option-/),
      4
    )
  );
});

// 2026-12-13: 접종(/schedule)·검진(/checkups) 탭 분리. 생년월일 2026-04-30의 접종 41장(곧 접종 8·예정 20·지남 13)과
// 검진 20장(곧 검진 1·예정 18·지남 1)이고, 체크박스는 지난 카드에는 없다(U-34). 안내 줄의 출처 링크는 그 탭의 2개다
const SCHEDULE_SCREENS = [
  {
    path: "/schedule",
    screen: "schedule",
    label: "접종",
    cards: 41,
    checkboxes: 28,
    sources: ["kdca", "kps"],
  },
  {
    path: "/checkups",
    screen: "checkups",
    label: "검진",
    cards: 20,
    checkboxes: 19,
    sources: ["mohw", "schoolLaw"],
  },
] as const;

for (const {
  path,
  screen: name,
  label,
  cards,
  checkboxes,
  sources,
} of SCHEDULE_SCREENS) {
  test(`G-6 (d) ${label}(${path}): 상태 필터 3개(filter-all·upcoming·past)·아이 칩(child-option)과 card-toggle ${cards}개·완료 체크박스 complete-checkbox ${checkboxes}개(지난 카드에는 없음, U-34)·제목 아래 안내 줄의 출처 링크 ${sources.length}개(U-38, 2026-12-13 탭별)의 boundingBox가 모두 48×48 이상이다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    await seed({ [BIRTHDATE_KEY]: "2026-04-30" });
    await page.goto(path);
    const scope = screenOf(name);
    await expect(scope).toBeVisible();

    expectTouchTargets([
      ...(await measureTargets(
        "filter",
        scope.getByTestId(/^filter-(all|upcoming|past)$/),
        3
      )),
      // 2026-12-13: 칩에 곧 건수 배지(child-soon-badge)가 붙어도 칩 크기는 터치 영역 이상이다
      ...(await measureTargets(
        "child-option",
        scope.getByTestId("child-option"),
        1
      )),
      ...(await measureTargets(
        "card-toggle",
        scope.getByTestId("card-toggle"),
        cards
      )),
      ...(await measureTargets(
        "complete-checkbox",
        scope.getByTestId("complete-checkbox"),
        checkboxes
      )),
      // U-38: 글자는 13pt 한 줄이지만 터치 영역은 다른 컨트롤과 같다
      ...(await measureTargets(
        "disclaimer-source-link",
        scope.getByTestId(
          new RegExp(`^disclaimer-source-link-(${sources.join("|")})$`)
        ),
        sources.length
      )),
    ]);
    await expect(scope.getByTestId(/^disclaimer-source-link-/)).toHaveCount(
      sources.length
    );
  });

  test(`G-6 (d) ${label}(${path}) 빈 상태: go-home 버튼의 boundingBox가 48×48 이상이다`, async ({
    page,
    screenOf,
  }) => {
    await page.goto(path);
    const scope = screenOf(name);
    await expect(scope.getByTestId("schedule-empty")).toBeVisible();

    expectTouchTargets(
      await measureTargets("go-home", scope.getByTestId("go-home"), 1)
    );
  });
}

test("G-6 (d) 설정: theme-option 2개·locale-option 4개·아이 삭제 버튼(child-delete)·하단 출처 링크 4개(2026-12-11), 확인 단계의 child-delete-confirm·child-delete-cancel boundingBox가 모두 48×48 이상이다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({ [BIRTHDATE_KEY]: "2026-04-30" });
  await page.goto("/settings");
  const settings = screenOf("settings");
  await expect(settings).toBeVisible();

  const sizes = [
    ...(await measureTargets(
      "theme-option",
      settings.getByTestId(/^theme-option-/),
      2
    )),
    ...(await measureTargets(
      "locale-option",
      settings.getByTestId(/^locale-option-/),
      4
    )),
    ...(await measureTargets(
      "child-delete",
      settings.getByTestId("child-delete"),
      1
    )),
    ...(await measureTargets(
      "disclaimer-source-link",
      settings.getByTestId(/^disclaimer-source-link-/),
      4
    )),
  ];
  await settings.getByTestId("child-delete").click();
  sizes.push(
    ...(await measureTargets(
      "child-delete-confirm",
      settings.getByTestId("child-delete-confirm"),
      1
    )),
    ...(await measureTargets(
      "child-delete-cancel",
      settings.getByTestId("child-delete-cancel"),
      1
    ))
  );

  expectTouchTargets(sizes);
});

/** locator의 모든 요소(1개 이상)의 크기. 문진표처럼 서식마다 개수가 다른 요소에 쓴다 */
async function measureAll(
  target: string,
  locator: Locator
): Promise<TargetSize[]> {
  const count = await locator.count();
  expect(count, `${target}가 없다`).toBeGreaterThan(0);
  return measureTargets(target, locator, count);
}

test("G-6 (d) 문진표(2026-12-13): 검진 탭 카드의 문진표 버튼, 영유아 건강검진 1차 문진표의 돌아가기·작성자 입력 칸·성별·쉬운 설명·보기·덧붙임 칸·표 칸·답 지우기·인쇄·모두 지우기와 확인 단계의 확인·취소, 학생용 증상 표의 보기의 boundingBox가 모두 48×48 이상이다", async ({
  page,
  seed,
  screenOf,
}) => {
  await seed({
    [CHILDREN_KEY]: JSON.stringify({
      v: 1,
      activeId: "c1",
      children: [{ id: "c1", birthdate: "2025-12-01", completed: [] }],
    }),
  });
  await page.goto("/checkups");
  const card = screenOf("checkups").getByTestId(
    "schedule-card-infant-checkup-3"
  );
  await card.getByTestId("card-toggle").click();
  const sizes = await measureAll(
    "questionnaire-open",
    card.getByTestId(/^questionnaire-open-/)
  );

  await page.goto("/questionnaire?form=infant-checkup-1&child=c1&dose=1");
  const screen = screenOf("questionnaire");
  await expect(screen.getByTestId("questionnaire-progress")).toBeVisible();
  const premature = screen.getByTestId("questionnaire-item-s2-q3");
  await premature.getByTestId("questionnaire-option-0").click();
  sizes.push(
    ...(await measureAll(
      "questionnaire-back",
      screen.getByTestId("questionnaire-back")
    )),
    ...(await measureAll(
      "questionnaire-field",
      screen
        .getByRole("textbox")
        .and(screen.getByTestId(/^questionnaire-field-/))
    )),
    ...(await measureAll(
      "questionnaire-sex",
      screen.getByTestId(/^questionnaire-sex-/)
    )),
    ...(await measureAll(
      "questionnaire-help-toggle",
      screen.getByTestId("questionnaire-help-toggle")
    )),
    ...(await measureAll(
      "questionnaire-option",
      screen.getByTestId(/^questionnaire-option-\d+$/)
    )),
    ...(await measureAll(
      "questionnaire-option-detail",
      screen.getByTestId(/^questionnaire-option-detail-/)
    )),
    ...(await measureAll(
      "questionnaire-grid-cell",
      screen.getByTestId(/^questionnaire-grid-\d+-\d+$/)
    )),
    ...(await measureAll(
      "questionnaire-item-clear",
      screen.getByTestId("questionnaire-item-clear")
    )),
    ...(await measureAll(
      "questionnaire-print",
      screen.getByTestId("questionnaire-print")
    )),
    ...(await measureAll(
      "questionnaire-clear-all",
      screen.getByTestId("questionnaire-clear-all")
    ))
  );
  await screen.getByTestId("questionnaire-clear-all").click();
  sizes.push(
    ...(await measureAll(
      "questionnaire-clear-confirm",
      screen.getByTestId("questionnaire-clear-confirm")
    )),
    ...(await measureAll(
      "questionnaire-clear-cancel",
      screen.getByTestId("questionnaire-clear-cancel")
    ))
  );

  await page.goto("/questionnaire?form=school-elementary&child=c1&dose=1");
  // 새로 연 페이지가 하이드레이션을 마칠 때까지 기다린다(count()는 기다리지 않는다)
  await expect(
    screen.getByTestId(/^questionnaire-grid-\d+-option-\d+$/).first()
  ).toBeVisible();
  sizes.push(
    ...(await measureAll(
      "questionnaire-grid-option",
      screen.getByTestId(/^questionnaire-grid-\d+-option-\d+$/)
    ))
  );

  expectTouchTargets(sizes);
});

// ---------------------------------------------------------------------------
// (b) 렌더 대비 ≥ 4.5:1
// ---------------------------------------------------------------------------

type ContrastViolation = {
  readonly text: string;
  readonly color: string;
  readonly background: string;
  readonly ratio: number;
};

type ContrastScan = {
  /** 검사한 요소의 텍스트(input은 <input value="…">) */
  readonly checked: string[];
  readonly violations: ContrastViolation[];
  /** 검사한 요소 중 가장 낮은 대비(소수 둘째 자리) */
  readonly lowest: number;
};

/**
 * 브라우저 안에서 실행된다(page 함수라 바깥 식별자를 참조하지 않는다).
 * scope와 그 하위에서 직접 텍스트 노드를 가진 요소와 input·textarea·select 요소마다, computed color를 자신부터 위로
 * 올라가며 처음 만나는 불투명(알파 1) backgroundColor 위에 합성해 WCAG 대비를 계산한다. 그 배경 아래 요소들의
 * opacity와 글자색 알파는 합성에 반영한다. aria-disabled="true" 하위는 건너뛴다.
 */
function scanContrast(scope: Element, minimum: number): ContrastScan {
  type Rgba = { r: number; g: number; b: number; a: number };
  const parse = (value: string): Rgba | null => {
    const body = /rgba?\(([^)]*)\)/.exec(value)?.[1];
    if (body === undefined) return null;
    const [r, g, b, a = 1] = body
      .split(/[\s,/]+/)
      .filter((part) => part !== "")
      .map(Number);
    if (r === undefined || g === undefined || b === undefined) return null;
    return { r, g, b, a };
  };
  const linear = (channel: number): number => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (c: Rgba): number =>
    0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b);
  const format = (c: Rgba): string =>
    `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;

  const checked: string[] = [];
  const violations: ContrastViolation[] = [];
  let lowest = Number.POSITIVE_INFINITY;
  for (const element of [scope, ...Array.from(scope.querySelectorAll("*"))]) {
    const isField =
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement;
    const hasDirectText = Array.from(element.childNodes).some(
      (node) =>
        node.nodeType === Node.TEXT_NODE &&
        (node.textContent ?? "").trim() !== ""
    );
    if (!isField && !hasDirectText) continue;
    if (element.closest('[aria-disabled="true"]') !== null) continue;

    const text = isField
      ? `<${element.tagName.toLowerCase()} value="${element.value}">`
      : (element.textContent ?? "").trim().slice(0, 60);
    checked.push(text);

    let background: Rgba | null = null;
    let opacity = 1;
    for (
      let node: Element | null = element;
      node !== null;
      node = node.parentElement
    ) {
      const nodeStyle = getComputedStyle(node);
      const nodeBackground = parse(nodeStyle.backgroundColor);
      if (nodeBackground !== null && nodeBackground.a === 1) {
        background = nodeBackground;
        break;
      }
      opacity *= Number(nodeStyle.opacity);
    }
    const color = getComputedStyle(element).color;
    const foreground = parse(color);
    if (background === null || foreground === null) {
      violations.push({
        text,
        color,
        background: background === null ? "(불투명 배경 없음)" : "",
        ratio: 0,
      });
      lowest = 0;
      continue;
    }
    const alpha = foreground.a * opacity;
    const shown: Rgba = {
      r: foreground.r * alpha + background.r * (1 - alpha),
      g: foreground.g * alpha + background.g * (1 - alpha),
      b: foreground.b * alpha + background.b * (1 - alpha),
      a: 1,
    };
    const lighter = Math.max(luminance(shown), luminance(background));
    const darker = Math.min(luminance(shown), luminance(background));
    const ratio = (lighter + 0.05) / (darker + 0.05);
    lowest = Math.min(lowest, ratio);
    if (ratio < minimum) {
      violations.push({
        text,
        color: format(shown),
        background: format(background),
        ratio: Math.round(ratio * 100) / 100,
      });
    }
  }
  return { checked, violations, lowest: Math.round(lowest * 100) / 100 };
}

/** 활성 화면 컨테이너와 하단 탭 바를 스캔한다 */
async function scanScreen(
  page: Page,
  screen: Locator
): Promise<ContrastScan[]> {
  const tabBar = bottomTabBar(page);
  await expect(tabBar).toHaveCount(1);
  return [
    await screen.evaluate(scanContrast, MIN_CONTRAST),
    await tabBar.evaluate(scanContrast, MIN_CONTRAST),
  ];
}

/**
 * 위반 0건이고, 검사 대상에 markers(렌더 확인용 텍스트)가 모두 들어 있다(빈 스캔으로 통과하지 않게).
 * markers는 부분 일치, exact는 요소의 글자 전체가 그 값인 것이 있어야 한다(하단 탭 라벨 "접종"·배지 숫자 "8"처럼 다른 글자에 묻히는 짧은 글자)
 */
function expectContrast(
  label: string,
  scans: readonly ContrastScan[],
  markers: readonly string[],
  exact: readonly string[] = []
): void {
  const checked = scans.flatMap((scan) => scan.checked);
  const lowest = Math.min(...scans.map((scan) => scan.lowest));
  test.info().annotations.push({
    type: "contrast",
    description: `${label}: ${checked.length}개 검사, 최저 대비 ${lowest}`,
  });
  expect(
    scans.flatMap((scan) => scan.violations),
    `${label}: 대비 ${MIN_CONTRAST}:1 미만 요소`
  ).toEqual([]);
  for (const marker of markers) {
    expect(
      checked.some((text) => text.includes(marker)),
      `${label}: 검사 대상에 "${marker}"가 없다`
    ).toBe(true);
  }
  for (const text of exact) {
    expect(
      checked.includes(text),
      `${label}: 검사 대상에 글자가 정확히 "${text}"인 요소가 없다`
    ).toBe(true);
  }
}

/** 하단 탭 라벨 4개(2026-12-13 탭 분리). 탭 바 스캔에 라벨이 모두 들어왔는지 exact로 확인한다 */
const TAB_LABELS = ["홈", "접종", "검진", "설정"] as const;

/**
 * 곧 배지 대비용 아이 2명(e2e/soon-badge.spec.ts와 같은 아이). 고정 시각 2026-10-18에 철수는 곧 접종 3건·곧 검진 1건,
 * 하늘은 곧 접종 1건·곧 검진 1건이라 하단 탭 배지는 접종 4·검진 2이고, 두 화면 모두 선택된 칩(철수)과 비선택 칩(하늘)에 배지가 있다
 */
const SOON_BADGE_CHILDREN = JSON.stringify({
  v: 1,
  activeId: "c1",
  children: [
    { id: "c1", name: "철수", birthdate: "2021-01-07", completed: [] },
    { id: "c2", name: "하늘", birthdate: "2025-12-01", completed: [] },
  ],
});

/** 배지 하나를 스캔한다. 배지 안의 글자 요소는 숫자 text 하나뿐이어야 한다(다른 것을 재고 통과하지 않게) */
async function scanBadge(badge: Locator, text: string): Promise<ContrastScan> {
  await expect(badge).toHaveText(text);
  const scan = await badge.evaluate(scanContrast, MIN_CONTRAST);
  expect(scan.checked).toEqual([text]);
  return scan;
}

/** 저장값 테마 scheme·생년월일 2026-04-30으로 path에 진입한다(v1.5 U-24: 앱은 OS 색 모드를 따르지 않으므로 저장값으로 고른다) */
async function openInScheme(
  page: Page,
  seed: (values: SeedValues) => Promise<void>,
  scheme: Scheme,
  path: string,
  screen: Locator
): Promise<void> {
  await seed({ [BIRTHDATE_KEY]: "2026-04-30", [THEME_KEY]: scheme });
  await page.goto(path);
  await expect(screen).toBeVisible();
  // 스캔 전에 해당 테마가 실제로 적용됐는지 확인한다
  await expect.poll(() => bgColor(screen)).toBe(SCREEN_BACKGROUND[scheme]);
}

for (const scheme of SCHEMES) {
  test(`G-6 (b) ${scheme} 홈: 저장된 아이 목록 상태와 헤더 아이 추가 메뉴에 2024-01-31·이름을 넣은 상태에서 텍스트·input 요소의 대비가 모두 4.5:1 이상이다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    const home = screenOf("home");
    await openInScheme(page, seed, scheme, "/", home);
    const listed = await scanScreen(page, home);

    await home.getByTestId("header-add-child-button").click();
    const panel = home.getByTestId("header-add-panel");
    await fillBirthdate(panel, "2024-01-31");
    expect(await birthdateParts(panel)).toEqual(["2024", "1", "31"]);
    await panel.getByTestId("child-name-input").fill("민준");
    const filled = await scanScreen(page, home);

    expectContrast(
      `${scheme} 홈`,
      [...listed, ...filled],
      [
        "우리 아이",
        "저장된 아이",
        "2026-04-30",
        "아이 추가",
        // v1.8 U-32: 연·월·일 선택 상자
        '<select value="2024">',
        '<select value="1">',
        '<select value="31">',
        '<input value="민준">',
        "일정 확인하기",
      ],
      // 하단 탭 라벨과 탭 배지 숫자: 생년월일 2026-04-30은 곧 접종 8건·곧 검진 1건이다
      [...TAB_LABELS, "8", "1"]
    );
  });

  test(`G-6 (b) ${scheme} 접종: schedule-card-bcg-1(지남)을 펼치고 hepb-3을 완료 체크한 상태(완료 구역·완료 배지)에서 텍스트 요소(아이 칩·하단 탭의 곧 배지 숫자 포함)의 대비가 모두 4.5:1 이상이다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    const schedule = screenOf("schedule");
    await openInScheme(page, seed, scheme, "/schedule", schedule);
    const bcg1 = schedule.getByTestId("schedule-card-bcg-1");
    await bcg1.getByTestId("card-toggle").click();
    await expect(bcg1.getByTestId("card-details")).toBeVisible();
    // 체크 전: 선택된 아이 칩의 곧 배지 8(soft), 하단 탭 배지 접종 8·검진 1(strong)
    await expect(schedule.getByTestId("child-soon-badge")).toHaveText("8");
    const before = await scanScreen(page, schedule);
    // FR-14: 완료 카드(옅은 배경 + 완료 배지)와 "완료한 일정" 구역 제목도 스캔 대상에 넣는다
    const hepb3Checkbox = schedule
      .getByTestId("schedule-card-hepb-3")
      .getByTestId("complete-checkbox");
    await hepb3Checkbox.click();
    await expect(hepb3Checkbox).toHaveAttribute("aria-checked", "true");
    await expect(
      schedule.getByTestId("schedule-completed-section")
    ).toBeVisible();
    const after = await scanScreen(page, schedule);

    expectContrast(
      `${scheme} 접종`,
      [...before, ...after],
      [
        "접종 일정",
        "2026-04-30",
        "출생 시",
        "BCG(피내용) 1차",
        "상세 정보",
        "결핵을 예방하는 백신으로",
        // U-35: 상세의 질병 줄(card-disease)
        "결핵",
        "곧 접종",
        "완료",
        "완료한 일정",
        "지난 일정",
        "이 정보는 참고용이며",
        // U-38: 제목 아래 안내 줄의 출처 링크(link on background). 접종 탭은 접종 출처 2개다(2026-12-13)
        "출처:",
        "질병관리청",
        "대한소아청소년과학회",
      ],
      // 상태 필터·category-badge·하단 탭 라벨, 곧 배지 숫자(체크 전 8 → 체크 뒤 7, 검진 탭 1)
      ["전체", "예정", "지남", "필수", "선택", ...TAB_LABELS, "8", "7", "1"]
    );
  });

  test(`G-6 (b) ${scheme} 검진: schedule-card-infant-checkup-1(지남)을 펼친 상태(문진표 버튼)와 infant-checkup-2를 완료 체크한 상태(완료 구역·완료 배지)에서 텍스트 요소(아이 칩·하단 탭의 곧 배지 숫자 포함)의 대비가 모두 4.5:1 이상이다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    const checkups = screenOf("checkups");
    await openInScheme(page, seed, scheme, "/checkups", checkups);
    const checkup1 = checkups.getByTestId("schedule-card-infant-checkup-1");
    await checkup1.getByTestId("card-toggle").click();
    await expect(checkup1.getByTestId("card-details")).toBeVisible();
    await expect(checkup1.getByTestId("card-questionnaires")).toBeVisible();
    // 체크 전: 곧 검진 카드 1장(infant-checkup-2), 선택된 아이 칩의 곧 배지 1(soft), 하단 탭 배지 접종 8·검진 1(strong)
    await expect(checkups.getByTestId("child-soon-badge")).toHaveText("1");
    const before = await scanScreen(page, checkups);
    // 완료 카드(옅은 배경 + 완료 배지)와 "완료한 일정" 구역 제목. 곧 검진이 0건이 되어 칩·검진 탭의 배지는 사라진다
    const checkup2Checkbox = checkups
      .getByTestId("schedule-card-infant-checkup-2")
      .getByTestId("complete-checkbox");
    await checkup2Checkbox.click();
    await expect(checkup2Checkbox).toHaveAttribute("aria-checked", "true");
    await expect(
      checkups.getByTestId("schedule-completed-section")
    ).toBeVisible();
    await expect(checkups.getByTestId("child-soon-badge")).toHaveCount(0);
    const after = await scanScreen(page, checkups);

    expectContrast(
      `${scheme} 검진`,
      [...before, ...after],
      [
        "검진 일정",
        "2026-04-30",
        "생후 4개월",
        "영유아 건강검진 1차",
        "영유아 건강검진 2차",
        "영유아 구강검진 1차",
        "상세 정보",
        "모두 8번 받는 국가 영유아 건강검진입니다",
        "참고사항",
        // 2026-12-13: 검진 카드 상세의 문진표 버튼(onPrimarySoft on primarySoft)
        "영유아건강검진 문진표 (14~35일용)",
        "문진표 작성 · 0/",
        "곧 검진",
        "완료한 일정",
        "지난 일정",
        "이 정보는 참고용이며",
        // U-38: 검진 탭 안내 줄은 검진 출처 2개다(2026-12-13)
        "출처:",
        "보건복지부",
        "학교보건법",
      ],
      // 상태 필터·상태 배지·kind-badge·하단 탭 라벨, 곧 배지 숫자(접종 탭 8, 체크 전 검진 탭·칩 1)
      [
        "전체",
        "예정",
        "지남",
        "완료",
        "건강검진",
        "구강검진",
        ...TAB_LABELS,
        "8",
        "1",
      ]
    );
  });

  // 곧 배지만 따로 잰다(2026-12-13). 화면 스캔에도 들어 있지만 여기서는 배지마다 색 쌍까지 확인한다:
  // strong = onPrimary on primary(하단 탭 배지·비선택 칩 배지), soft = onPrimarySoft on primarySoft(선택된 칩 배지. 칩 배경이 primary라서)
  test(`G-6 (b) ${scheme} 곧 배지: 아이 '철수'(2021-01-07)·'하늘'(2025-12-01)일 때 하단 탭 배지(접종 4·검진 2)와 접종·검진 화면의 아이 칩 배지(선택된 칩 soft·비선택 칩 strong) 숫자의 대비가 모두 4.5:1 이상이다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    await seed({ [CHILDREN_KEY]: SOON_BADGE_CHILDREN, [THEME_KEY]: scheme });
    const scans: ContrastScan[] = [];

    for (const { path, name, selectedCount, otherCount } of [
      {
        path: "/schedule",
        name: "schedule",
        selectedCount: "3",
        otherCount: "1",
      },
      {
        path: "/checkups",
        name: "checkups",
        selectedCount: "1",
        otherCount: "1",
      },
    ] as const) {
      await page.goto(path);
      const screen = screenOf(name);
      await expect(screen).toBeVisible();
      await expect.poll(() => bgColor(screen)).toBe(SCREEN_BACKGROUND[scheme]);

      // 아이 칩: 선택된 철수(soft)와 비선택 하늘(strong)
      const chips = screen.getByTestId("child-option");
      await expect(chips).toHaveCount(2);
      await expect(chips.nth(0)).toHaveAttribute("aria-checked", "true");
      await expect(chips.nth(1)).toHaveAttribute("aria-checked", "false");
      const selectedBadge = chips.nth(0).getByTestId("child-soon-badge");
      const otherBadge = chips.nth(1).getByTestId("child-soon-badge");
      scans.push(
        await scanBadge(selectedBadge, selectedCount),
        await scanBadge(otherBadge, otherCount)
      );
      // 두 변형이 실제로 다른 색이다(선택된 칩 위에서는 soft)
      const strongBackground = await bgColor(otherBadge);
      expect(await bgColor(selectedBadge)).not.toBe(strongBackground);

      // 하단 탭 배지: 탭 바 구현이 아이콘을 선택·비선택 두 벌 겹쳐 그려 탭마다 배지가 두 개다. 모두 잰다
      for (const [tab, count] of [
        ["schedule", "4"],
        ["checkups", "2"],
      ] as const) {
        const badges = page.getByTestId(`tab-soon-badge-${tab}`);
        await expect(badges.first()).toHaveText(count);
        const copies = await badges.all();
        expect(copies.length).toBeGreaterThan(0);
        for (const badge of copies) {
          scans.push(await scanBadge(badge, count));
          expect(await bgColor(badge)).toBe(strongBackground);
        }
      }
    }

    expectContrast(`${scheme} 곧 배지`, scans, []);
  });

  test(`G-6 (b) ${scheme} 문진표(2026-12-13): 검진 탭의 영유아 건강검진 3차 카드를 펼친 문진표 버튼과, 문진표 화면에서 쉬운 설명을 펼치고 보기·덧붙임 칸·작성자 칸을 채우고 모두 지우기 확인 상자를 연 상태, 학생용 문진표의 본인 작성 안내·증상 표를 고른 상태에서 텍스트·input 요소의 대비가 모두 4.5:1 이상이다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    // 문진표 버튼은 검진 탭(/checkups) 카드에만 있다(2026-12-13 탭 분리)
    const checkups = screenOf("checkups");
    await openInScheme(page, seed, scheme, "/checkups", checkups);
    const card = checkups.getByTestId("schedule-card-infant-checkup-3");
    await card.getByTestId("card-toggle").click();
    await expect(card.getByTestId("card-questionnaires")).toBeVisible();
    const cardScan = await scanScreen(page, checkups);

    await card.getByTestId("questionnaire-open-infant-checkup-3").click();
    const screen = screenOf("questionnaire");
    await expect(screen.getByTestId("questionnaire-kdst")).toBeVisible();
    const consent = screen.getByTestId("questionnaire-item-s1-q1");
    await consent.getByTestId("questionnaire-help-toggle").click();
    await consent.getByTestId("questionnaire-option-0").click();
    const premature = screen.getByTestId("questionnaire-item-s2-q3");
    await premature.getByTestId("questionnaire-option-0").click();
    await premature.getByTestId("questionnaire-option-detail-0").fill("36주");
    await screen.getByTestId("questionnaire-field-guardianName").fill("홍길동");
    await screen.getByTestId("questionnaire-clear-all").click();
    await expect(screen.getByTestId("questionnaire-clear-group")).toBeVisible();
    const filled = await scanScreen(page, screen);

    await page.goto("/questionnaire?form=school-secondary&child=c1&dose=3");
    await expect(
      screen.getByTestId("questionnaire-student-note")
    ).toBeVisible();
    await screen
      .getByTestId("questionnaire-item-s1-q6")
      .getByTestId("questionnaire-grid-0-option-0")
      .click();
    const student = await scanScreen(page, screen);

    expectContrast(
      `${scheme} 문진표`,
      [...cardScan, ...filled, ...student],
      [
        "영유아건강검진 문진표 (9~12개월용)",
        "문진표 작성 · 0/38",
        "발달선별검사(K-DST)",
        "답은 이 기기에만 저장돼요.",
        "작성자 정보",
        "개인정보 보호를 위해",
        "기본 문항",
        "쉬운 설명",
        "예",
        "답 지우기",
        '<input value="36주">',
        '<input value="홍길동">',
        "출력·보내기",
        "인쇄·PDF 저장",
        "PDF를 팩스 앱이나 이메일로",
        "모두 지우기",
        "이 문진표의 답을 모두 지울까요?",
        "확인",
        "취소",
        "이 정보는 참고용이며",
        "학생 본인이 작성하는 문진표예요",
        "문진표(중학생ㆍ고등학생용)",
      ],
      TAB_LABELS
    );
  });

  test(`G-6 (b) ${scheme} 설정: 기본 상태·삭제 확인 단계·헤더 언어 목록을 펼친 상태에서 텍스트 요소(헤더 앱 이름 포함)의 대비가 모두 4.5:1 이상이다`, async ({
    page,
    seed,
    screenOf,
  }) => {
    const settings = screenOf("settings");
    await openInScheme(page, seed, scheme, "/settings", settings);
    const idle = await scanScreen(page, settings);

    await settings.getByTestId("child-delete").click();
    await expect(settings.getByTestId("child-delete-confirm")).toBeVisible();
    const confirming = await scanScreen(page, settings);
    // FR-15: 헤더 언어 목록(펼친 상태)
    await settings.getByTestId("header-language-button").click();
    await expect(settings.getByTestId("header-language-panel")).toBeVisible();
    const languagePanel = await scanScreen(page, settings);

    expectContrast(
      `${scheme} 설정`,
      [...idle, ...confirming, ...languagePanel],
      [
        "아이수첩",
        "라이트",
        "English",
        "저장된 아이 1명 (최대 10명)",
        "2026-04-30",
        "삭제",
        "2026-04-30 정보를 삭제할까요?",
        "확인",
        "취소",
        "이 정보는 참고용이며",
        // 2026-12-11: 하단 출처 문장 아래 링크 4개(link on background)
        "질병관리청",
        "대한소아청소년과학회",
        "보건복지부",
        "학교보건법",
      ],
      [...TAB_LABELS, "8", "1"]
    );
  });
}
