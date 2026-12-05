import { fireEvent, screen, within } from "@testing-library/react-native";
import { View } from "react-native";

import { ScheduleCard } from "@/components/schedule/ScheduleCard";
import { generateSchedule } from "@/lib/schedule";
import { STORAGE_KEYS } from "@/lib/storage";
import { VACCINATIONS } from "@/lib/vaccinationData";
import { lightTokens, MIN_TOUCH_TARGET, SPACING } from "@/theme/tokens";
import type { ScheduleItem } from "@/types";

import {
  FIXED_NOW,
  fireLayout,
  hostWithProps,
  renderWithProviders,
  seedStorage,
} from "../../../../test-utils/render";

// 일정 카드 컴포넌트 수준 거울 테스트(FR-06 US-8·US-9, [unit] — 공식 판정은 e2e/schedule.spec.ts, PRD §2.3.0).
// 항목은 실제 접종 데이터로 만든다: 생년월일 2026-04-30, 기준 시각 FIXED_NOW(2026-10-18 15:00) → bcg-1 지남, hepb-3 곧 접종, hib-4 예정.
// 카드 구조(U-02): 컨테이너 schedule-card-{id}(role 없음) > 헤더 토글 card-toggle(role=button, expanded) + 펼침 시 형제 card-details.
// 접힌 카드는 이름+회차·배지·날짜 2줄이다(U-35): 상태 점은 없고 상태 배지가 아이콘을 갖고, 질병은 펼친 상세의 첫 줄(card-disease)이다.

const ITEMS = generateSchedule(new Date(2026, 3, 30), VACCINATIONS, FIXED_NOW);

/** 완료 체크 전 카드 props(FR-14). 완료 체크박스를 보지 않는 테스트가 쓴다 */
const UNCHECKED = { completed: false, onToggleCompleted: () => {} } as const;

function itemOf(id: string): ScheduleItem {
  const item = ITEMS.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`일정 항목이 없다: ${id}`);
  return item;
}

/** 카드 여러 장을 Provider 트리 안에 렌더하고 하이드레이션(LoadingGate)이 끝나길 기다린다 */
async function renderCards(ids: readonly string[]): Promise<void> {
  await renderWithProviders(
    <View>
      {ids.map((id) => (
        <ScheduleCard key={id} item={itemOf(id)} {...UNCHECKED} />
      ))}
    </View>
  );
  await screen.findByTestId(`schedule-card-${ids[0] ?? ""}`);
}

function cardScope(id: string) {
  return within(screen.getByTestId(`schedule-card-${id}`));
}

/** 카드 안에 texts가 각각 정확히 일치하는 텍스트 요소로 있다 */
function expectCardTexts(id: string, texts: readonly string[]): void {
  const card = cardScope(id);
  for (const text of texts) {
    // 기간은 조각(시작일 " ~ " / 끝날)마다 Text라(L-3) schedule-date 전체 글자로 확인한다
    if (text.includes(" ~ ")) {
      expect(card.getByTestId("schedule-date")).toHaveTextContent(text);
      continue;
    }
    expect(card.getByText(text)).toBeOnTheScreen();
  }
}

describe("AC-8.1 [unit] 카드 이름+회차·배지·날짜", () => {
  it("AC-8.1 [unit] 생년월일 2026-04-30이면 bcg-1은 'BCG(피내용) 1차'·'지남'·'2026년 4월 30일 ~ 2026년 5월 30일'(4주 이내), hib-4는 'Hib(뇌수막염) 4차'·'예정'·'2027년 4월 30일 ~ 2027년 7월 30일', hepb-3은 'B형간염 3차'·'곧 접종'·'2026년 10월 30일'을 포함하고, 접힌 bcg-1에 질병 '결핵'은 없다(U-35)", async () => {
    await renderCards(["bcg-1", "hib-4", "hepb-3"]);

    expectCardTexts("bcg-1", [
      "BCG(피내용) 1차",
      "지남",
      "2026년 4월 30일 ~ 2026년 5월 30일",
    ]);
    expect(cardScope("bcg-1").queryByText("결핵")).toBeNull();
    expect(cardScope("bcg-1").queryByTestId("card-disease")).toBeNull();
    expectCardTexts("hib-4", [
      "Hib(뇌수막염) 4차",
      "예정",
      "2027년 4월 30일 ~ 2027년 7월 30일",
    ]);
    expectCardTexts("hepb-3", ["B형간염 3차", "곧 접종", "2026년 10월 30일"]);
  });
});

// U-35: 상태는 카드마다 status-badge 하나가 색 + 아이콘(status-icon) + 글자로 알린다(색 점 status-dot은 없다).
// 아이콘 색은 배지 글자색이라 CONTRAST_PAIRS 등록 쌍(badge*Text on badge*Background) 그대로다.
describe("AC-8.2 [unit] 상태 배지 색·아이콘(라이트)", () => {
  it("AC-8.2 [unit] 라이트 테마에서 status-badge 배경·글자·아이콘 색이 hepb-3(곧 접종) badgeSoon*, hib-4(예정) badgeUpcoming*, bcg-1(지남) badgePast*이고 아이콘은 배지 안에 1개씩이며 status-dot은 없다", async () => {
    await renderCards(["bcg-1", "hib-4", "hepb-3"]);

    for (const [id, label, background, text] of [
      [
        "hepb-3",
        "곧 접종",
        lightTokens.badgeSoonBackground,
        lightTokens.badgeSoonText,
      ],
      [
        "hib-4",
        "예정",
        lightTokens.badgeUpcomingBackground,
        lightTokens.badgeUpcomingText,
      ],
      [
        "bcg-1",
        "지남",
        lightTokens.badgePastBackground,
        lightTokens.badgePastText,
      ],
    ] as const) {
      const card = cardScope(id);
      const badge = card.getByTestId("status-badge");
      expect(badge).toHaveStyle({ backgroundColor: background });
      expect(within(badge).getByText(label)).toHaveStyle({ color: text });
      // 아이콘은 장식이라 접근성 트리에서 숨는다(aria-hidden). 색은 svg stroke로 간다
      const icons = within(badge).getAllByTestId("status-icon", {
        includeHiddenElements: true,
      });
      expect(icons).toHaveLength(1);
      expect(icons[0]).toHaveProp("stroke", text);
      expect(icons[0]).toHaveProp("aria-hidden", "true");
      expect(card.queryByTestId("status-dot")).toBeNull();
    }
  });
});

describe("AC-8.3 [unit] 영어 카드 텍스트", () => {
  it("AC-8.3 [unit] 저장값 locale 'en'이면 bcg-1은 'BCG (Intradermal) Dose 1'·'Past'·'April 30, 2026 ~ May 30, 2026', hib-4는 'Hib (Meningitis) Dose 4'·'April 30, 2027 ~ July 30, 2027', hepb-3은 'Hepatitis B Dose 3'·'Coming Soon'을 포함하고 bcg-1에 원본 표기 '1dose'는 없다", async () => {
    await seedStorage({ [STORAGE_KEYS.locale]: "en" });
    await renderCards(["bcg-1", "hib-4", "hepb-3"]);

    expectCardTexts("bcg-1", [
      "BCG (Intradermal) Dose 1",
      "Past",
      "April 30, 2026 ~ May 30, 2026",
    ]);
    expect(
      cardScope("bcg-1").queryAllByText(/1dose/, {
        includeHiddenElements: true,
      })
    ).toHaveLength(0);
    expectCardTexts("hib-4", [
      "Hib (Meningitis) Dose 4",
      "April 30, 2027 ~ July 30, 2027",
    ]);
    expectCardTexts("hepb-3", ["Hepatitis B Dose 3", "Coming Soon"]);
  });
});

const DETAIL_HEADINGS_KO = ["상세 정보", "부작용", "참고사항"] as const;

// U-02: 헤더만 토글 버튼이고 상세는 토글 버튼 밖 형제 영역이다. 토글의 접근 이름은 헤더 텍스트(이름+회차·배지·날짜)다(G-6 (c)).
describe("AC-9.1 [unit] 카드 펼치기", () => {
  it("AC-9.1 [unit] 접힌 bcg-1의 토글 버튼(expanded=false, 상세 정보 0개)을 누르면 expanded=true가 되고 질병 '결핵'(card-disease)과 상세 정보·부작용·참고사항 heading 각 1개와 본문이 토글 버튼 밖 card-details에 표시되며 'AI에게 더 물어보기'는 0개다", async () => {
    await renderCards(["bcg-1"]);
    const card = cardScope("bcg-1");
    const toggle = card.getByRole("button", {
      name: /^BCG\(피내용\) 1차 지남 필수 2026년 4월 30일 ~ 2026년 5월 30일$/,
      expanded: false,
    });
    expect(toggle).toBe(card.getByTestId("card-toggle"));
    expect(card.queryAllByText("상세 정보")).toHaveLength(0);
    expect(card.queryByTestId("card-details")).toBeNull();

    await fireEvent.press(toggle);

    expect(card.getByTestId("card-toggle")).toBeExpanded();
    for (const text of [
      "상세 정보",
      "결핵을 예방하는 백신으로, 출생 후 4주 이내에 접종합니다.",
      "부작용",
      "접종 부위 궤양, 림프절 비대 (드물게)",
      "참고사항",
      "국가 지원 백신은 피내용 BCG이며, 경피용 BCG는 국가 지원 대상이 아니라 비용을 본인이 부담합니다. 미숙아는 담당 의사와 상담 후 접종 시기를 결정합니다.",
    ]) {
      expect(card.getByText(text)).toBeOnTheScreen();
    }
    for (const name of DETAIL_HEADINGS_KO) {
      expect(card.getAllByRole("heading", { name })).toHaveLength(1);
    }
    const details = card.getByTestId("card-details");
    expect(
      within(card.getByTestId("card-toggle")).queryByTestId("card-details")
    ).toBeNull();
    expect(within(details).getByText("상세 정보")).toBeOnTheScreen();
    // U-35: 질병은 상세의 첫 줄이고 토글 버튼 안에는 없다
    expect(within(details).getByTestId("card-disease")).toHaveTextContent(
      "결핵"
    );
    expect(
      within(card.getByTestId("card-toggle")).queryByText("결핵")
    ).toBeNull();
    expect(
      screen.queryAllByText("AI에게 더 물어보기", {
        includeHiddenElements: true,
      })
    ).toHaveLength(0);
  });
});

describe("AC-9.2 [unit] 카드 접기와 카드별 독립", () => {
  it("AC-9.2 [unit] 펼친 bcg-1의 토글 버튼을 다시 누르면 expanded=false이고 상세 정보 0개이며, bcg-1이 펼쳐진 동안에도 hepb-1 토글은 expanded=false다", async () => {
    await renderCards(["bcg-1", "hepb-1"]);
    const bcg1 = cardScope("bcg-1");
    const hepb1Toggle = cardScope("hepb-1").getByTestId("card-toggle");

    await fireEvent.press(bcg1.getByTestId("card-toggle"));
    expect(bcg1.getByTestId("card-toggle")).toBeExpanded();
    expect(bcg1.getByText("상세 정보")).toBeOnTheScreen();
    expect(hepb1Toggle).not.toBeExpanded();
    expect(cardScope("hepb-1").queryByTestId("card-details")).toBeNull();

    await fireEvent.press(bcg1.getByTestId("card-toggle"));

    expect(bcg1.getByTestId("card-toggle")).not.toBeExpanded();
    expect(
      bcg1.getByRole("button", { name: /^BCG\(피내용\) 1차/, expanded: false })
    ).toBeOnTheScreen();
    expect(bcg1.queryAllByText("상세 정보")).toHaveLength(0);
    expect(bcg1.queryByTestId("card-details")).toBeNull();
    expect(hepb1Toggle).not.toBeExpanded();
  });
});

describe("AC-9.3 [unit] 영어 상세 정보", () => {
  it("AC-9.3 [unit] 저장값 locale 'en'에서 bcg-1을 펼치면 영어 설명과 부작용이 표시된다", async () => {
    await seedStorage({ [STORAGE_KEYS.locale]: "en" });
    await renderCards(["bcg-1"]);
    const card = cardScope("bcg-1");

    await fireEvent.press(card.getByRole("button", { expanded: false }));

    expect(
      card.getByText(
        "A vaccine to prevent tuberculosis, administered within 4 weeks of birth."
      )
    ).toBeOnTheScreen();
    expect(
      card.getByText("Injection site ulcer, lymph node enlargement (rare)")
    ).toBeOnTheScreen();
    for (const name of ["Details", "Side Effects", "Notes"]) {
      expect(card.getAllByRole("heading", { name })).toHaveLength(1);
    }
  });
});

// U-15: 분류 배지 category-badge(필수 = national, 선택 = optional)는 상태 배지 옆, 토글 버튼 안에 있다.
// 실제 데이터의 선택 접종에 기대지 않도록 선택 카드는 bcg-1 항목의 category만 바꿔 만든다.
describe("U-15 [unit] 분류 배지", () => {
  /** bcg-1 항목을 category optional로 바꾼 사본(id는 optionalbcg-1) */
  function optionalItem(): ScheduleItem {
    const item = itemOf("bcg-1");
    return {
      ...item,
      id: "optionalbcg-1",
      vaccination: { ...item.vaccination, category: "optional" },
    };
  }

  it("U-15 [unit] 라이트 테마에서 national 카드(bcg-1)는 '필수'(badgeNational 색), optional 카드는 '선택'(badgeOptional 색)이고 둘 다 토글 버튼 안에 있다", async () => {
    await renderWithProviders(
      <View>
        <ScheduleCard item={itemOf("bcg-1")} {...UNCHECKED} />
        <ScheduleCard item={optionalItem()} {...UNCHECKED} />
      </View>
    );
    await screen.findByTestId("schedule-card-bcg-1");

    const national = cardScope("bcg-1").getByTestId("category-badge");
    const optional = cardScope("optionalbcg-1").getByTestId("category-badge");
    expect(national).toHaveTextContent("필수");
    expect(national).toHaveStyle({
      backgroundColor: lightTokens.badgeNationalBackground,
    });
    expect(within(national).getByText("필수")).toHaveStyle({
      color: lightTokens.badgeNationalText,
    });
    expect(optional).toHaveTextContent("선택");
    expect(optional).toHaveStyle({
      backgroundColor: lightTokens.badgeOptionalBackground,
    });
    expect(within(optional).getByText("선택")).toHaveStyle({
      color: lightTokens.badgeOptionalText,
    });
    for (const id of ["bcg-1", "optionalbcg-1"]) {
      const card = cardScope(id);
      expect(
        within(card.getByTestId("card-toggle")).getByTestId("category-badge")
      ).toBeOnTheScreen();
    }
  });

  it("U-15 [unit] 저장값 locale 'en'이면 분류 배지가 'Required'·'Optional'이다", async () => {
    await seedStorage({ [STORAGE_KEYS.locale]: "en" });
    await renderWithProviders(
      <View>
        <ScheduleCard item={itemOf("bcg-1")} {...UNCHECKED} />
        <ScheduleCard item={optionalItem()} {...UNCHECKED} />
      </View>
    );
    await screen.findByTestId("schedule-card-bcg-1");

    expect(cardScope("bcg-1").getByTestId("category-badge")).toHaveTextContent(
      "Required"
    );
    expect(
      cardScope("optionalbcg-1").getByTestId("category-badge")
    ).toHaveTextContent("Optional");
  });
});

// U-15: 실제 데이터의 분류. 수두는 백신이 필수이고 2차만 회차 category가 선택이다. RSV 항체주사는 백신 전체가 선택이다.
describe("U-15 [unit] 실제 데이터 분류 배지", () => {
  it("U-15 [unit] 생년월일 2026-04-30이면 var-1은 '필수', var-2(회차 category)와 nirsevimab-1은 '선택'이다", async () => {
    await renderCards(["var-1", "var-2", "nirsevimab-1"]);

    expect(cardScope("var-1").getByTestId("category-badge")).toHaveTextContent(
      "필수"
    );
    expect(cardScope("var-2").getByTestId("category-badge")).toHaveTextContent(
      "선택"
    );
    expect(
      cardScope("nirsevimab-1").getByTestId("category-badge")
    ).toHaveTextContent("선택");
    expectCardTexts("nirsevimab-1", ["RSV 항체주사(니르세비맙) 1차"]);
  });
});

// U-35: 질병 줄은 펼친 상세의 첫 줄이다. 접종 이름과 글자가 같은 질병은 반복이라 두지 않는다(언어마다 따로 판단).
describe("U-35 [unit] 상세의 질병 줄", () => {
  it("U-35 [unit] 한국어에서 nirsevimab-1을 펼치면 card-disease가 'RSV(호흡기세포융합바이러스) 감염'이고, 이름과 질병이 같은 hepb-3('B형간염')·var-1('수두')은 펼쳐도 card-disease가 없다", async () => {
    await renderCards(["nirsevimab-1", "hepb-3", "var-1"]);

    for (const id of ["nirsevimab-1", "hepb-3", "var-1"]) {
      await fireEvent.press(cardScope(id).getByTestId("card-toggle"));
      expect(cardScope(id).getByTestId("card-details")).toBeOnTheScreen();
    }

    expect(
      cardScope("nirsevimab-1").getByTestId("card-disease")
    ).toHaveTextContent("RSV(호흡기세포융합바이러스) 감염");
    expect(cardScope("hepb-3").queryByTestId("card-disease")).toBeNull();
    expect(cardScope("var-1").queryByTestId("card-disease")).toBeNull();
  });

  it("U-35 [unit] 저장값 locale 'en'이면 var-1('Varicella')은 질병 'Chickenpox (Varicella)'가 이름과 달라 card-disease가 있고, hepb-3('Hepatitis B')은 없다", async () => {
    await seedStorage({ [STORAGE_KEYS.locale]: "en" });
    await renderCards(["var-1", "hepb-3"]);

    for (const id of ["var-1", "hepb-3"]) {
      await fireEvent.press(cardScope(id).getByTestId("card-toggle"));
    }

    expect(cardScope("var-1").getByTestId("card-disease")).toHaveTextContent(
      "Chickenpox (Varicella)"
    );
    expect(cardScope("hepb-3").queryByTestId("card-disease")).toBeNull();
  });
});

// FR-14 완료 체크박스(U-19·U-22). 체크박스는 토글 버튼 밖(왼쪽)의 role="checkbox"이고, 이름은 "{이름+회차}: 접종 완료"다.
// 곧 접종·예정 카드에만 있다(U-34, 지난 카드는 아래 AC-19.5).
// 완료 카드는 상태 배지가 "완료"(badgeCompleted*)이고 배경이 옅다(surfaceMuted). 구역 이동은 화면 테스트가 본다.
describe("AC-19.1 [unit] 완료 체크박스", () => {
  it("AC-19.1 [unit] 곧 접종 카드 hepb-3에 체크박스가 1개(role checkbox, checked=false, 이름 'B형간염 3차: 접종 완료')이고 토글 버튼 밖에 있으며, 누르면 onToggleCompleted('hepb-3')이 1번 불린다", async () => {
    const onToggleCompleted = jest.fn();
    await renderWithProviders(
      <ScheduleCard
        item={itemOf("hepb-3")}
        completed={false}
        onToggleCompleted={onToggleCompleted}
      />
    );
    await screen.findByTestId("schedule-card-hepb-3");
    const card = cardScope("hepb-3");

    const checkbox = card.getByRole("checkbox", {
      name: "B형간염 3차: 접종 완료",
      checked: false,
    });
    expect(checkbox).toBe(card.getByTestId("complete-checkbox"));
    expect(card.getAllByRole("checkbox")).toHaveLength(1);
    expect(
      within(card.getByTestId("card-toggle")).queryByTestId("complete-checkbox")
    ).toBeNull();
    // 폭 48, 높이는 헤더 전체로 늘어나되 최소 48(2026-12-05 모바일 검증 B-3: 카드 왼쪽 띠에 죽은 영역이 없게)
    expect(checkbox).toHaveStyle({
      width: MIN_TOUCH_TARGET,
      minHeight: MIN_TOUCH_TARGET,
    });

    await fireEvent.press(checkbox);

    expect(onToggleCompleted).toHaveBeenCalledTimes(1);
    expect(onToggleCompleted).toHaveBeenCalledWith("hepb-3");
  });

  it("AC-19.1 [unit] completed면 체크박스 checked=true(상자 checkboxChecked), 상태 배지가 '완료'(badgeCompleted 색, 아이콘 1개), 카드 배경이 surfaceMuted이고 토글 이름에 '완료'가 들어간다", async () => {
    await renderWithProviders(
      <ScheduleCard
        item={itemOf("hepb-3")}
        completed
        onToggleCompleted={() => {}}
      />
    );
    await screen.findByTestId("schedule-card-hepb-3");
    const card = cardScope("hepb-3");

    expect(
      card.getByRole("checkbox", { name: "B형간염 3차: 접종 완료" })
    ).toBeChecked();
    expect(card.getByTestId("complete-checkbox-box")).toHaveStyle({
      backgroundColor: lightTokens.checkboxChecked,
    });
    const badge = card.getByTestId("status-badge");
    expect(badge).toHaveTextContent("완료");
    expect(badge).toHaveStyle({
      backgroundColor: lightTokens.badgeCompletedBackground,
    });
    expect(within(badge).getByText("완료")).toHaveStyle({
      color: lightTokens.badgeCompletedText,
    });
    expect(
      within(badge).getByTestId("status-icon", { includeHiddenElements: true })
    ).toHaveProp("stroke", lightTokens.badgeCompletedText);
    expect(screen.getByTestId("schedule-card-hepb-3")).toHaveStyle({
      backgroundColor: lightTokens.surfaceMuted,
    });
    expect(card.getByText("B형간염 3차")).toHaveStyle({
      color: lightTokens.textPast,
    });
    expect(
      card.getByRole("button", {
        name: /^B형간염 3차 완료 필수 2026년 10월 30일$/,
      })
    ).toBe(card.getByTestId("card-toggle"));
    expect(card.queryByText("곧 접종")).toBeNull();
  });

  it("AC-19.1 [unit] 체크 전 체크박스 상자는 채움 없이 테두리만 있고, 테두리는 카드 보조 글자색 textSecondary다(곧 접종 hepb-3·예정 hib-4)", async () => {
    await renderCards(["hepb-3", "hib-4"]);

    for (const id of ["hepb-3", "hib-4"]) {
      const box = cardScope(id).getByTestId("complete-checkbox-box");
      expect(box).toHaveStyle({ borderColor: lightTokens.textSecondary });
      expect(box).not.toHaveStyle({
        backgroundColor: lightTokens.checkboxChecked,
      });
    }
  });

  it("AC-19.10 [unit] 저장값 locale 'en'이면 체크박스 이름이 'Hepatitis B Dose 3: Vaccinated'이고 완료 배지는 'Done'이다", async () => {
    await seedStorage({ [STORAGE_KEYS.locale]: "en" });
    await renderWithProviders(
      <ScheduleCard
        item={itemOf("hepb-3")}
        completed
        onToggleCompleted={() => {}}
      />
    );
    await screen.findByTestId("schedule-card-hepb-3");
    const card = cardScope("hepb-3");

    expect(
      card.getByRole("checkbox", { name: "Hepatitis B Dose 3: Vaccinated" })
    ).toBeChecked();
    expect(card.getByTestId("status-badge")).toHaveTextContent("Done");
  });
});

// U-34: 지난 카드에는 완료 체크박스를 두지 않는다. 지나기 전에 체크해 둔 기록(completed)이 있으면 "지남" 대신 "완료" 배지를 보여 준다.
describe("AC-19.5 [unit] 지난 카드에는 체크박스가 없다", () => {
  it("AC-19.5 [unit] 지난 카드 bcg-1은 체크박스(role checkbox·complete-checkbox)가 0개이고 배지는 '지남'이며, 토글 버튼은 왼쪽 여백 lg(16)에서 시작하고 그대로 펼쳐진다. 체크박스가 있는 hepb-3의 토글은 xs(4)다", async () => {
    const registerCheckbox = jest.fn();
    const onToggleCompleted = jest.fn();
    await renderWithProviders(
      <View>
        <ScheduleCard
          item={itemOf("bcg-1")}
          completed={false}
          onToggleCompleted={onToggleCompleted}
          registerCheckbox={registerCheckbox}
        />
        <ScheduleCard item={itemOf("hepb-3")} {...UNCHECKED} />
      </View>
    );
    await screen.findByTestId("schedule-card-bcg-1");
    const card = cardScope("bcg-1");

    expect(card.queryAllByRole("checkbox")).toHaveLength(0);
    expect(card.queryByTestId("complete-checkbox")).toBeNull();
    expect(registerCheckbox).not.toHaveBeenCalled();
    expect(card.getByTestId("status-badge")).toHaveTextContent("지남");
    expect(card.getByTestId("card-toggle")).toHaveStyle({
      paddingLeft: SPACING.lg,
    });
    expect(cardScope("hepb-3").getByTestId("card-toggle")).toHaveStyle({
      paddingLeft: SPACING.xs,
    });

    await fireEvent.press(card.getByTestId("card-toggle"));

    expect(card.getByTestId("card-details")).toBeOnTheScreen();
    expect(onToggleCompleted).not.toHaveBeenCalled();
  });

  it("AC-19.5 [unit] 완료 기록이 있는 지난 카드 bcg-1은 체크박스 없이 배지가 '완료'(badgeCompleted)이고 '지남' 글자는 없으며, 토글 이름에 '완료'가 들어간다", async () => {
    await renderWithProviders(
      <ScheduleCard
        item={itemOf("bcg-1")}
        completed
        onToggleCompleted={() => {}}
      />
    );
    await screen.findByTestId("schedule-card-bcg-1");
    const card = cardScope("bcg-1");

    expect(card.queryAllByRole("checkbox")).toHaveLength(0);
    const badge = card.getByTestId("status-badge");
    expect(badge).toHaveTextContent("완료");
    expect(badge).toHaveStyle({
      backgroundColor: lightTokens.badgeCompletedBackground,
    });
    expect(card.queryByText("지남")).toBeNull();
    expect(screen.getByTestId("schedule-card-bcg-1")).toHaveStyle({
      backgroundColor: lightTokens.surfaceMuted,
    });
    expect(
      card.getByRole("button", { name: /^BCG\(피내용\) 1차 완료 필수 2026년/ })
    ).toBe(card.getByTestId("card-toggle"));
  });
});

// U-22: 화면이 토글 뒤 포커스를 옮길 수 있게 카드는 체크박스 호스트를 등록하고(마운트·해제), 네이티브 배치 시점을 알린다.
describe("U-22 [unit] 체크박스 등록·배치 알림", () => {
  it("U-22 [unit] 마운트하면 registerCheckbox(id, 체크박스 호스트), 언마운트하면 registerCheckbox(id, null)이고 체크박스 onLayout은 onCheckboxLayout(id)를 부른다", async () => {
    const registerCheckbox = jest.fn();
    const onCheckboxLayout = jest.fn();
    const { unmount } = await renderWithProviders(
      <ScheduleCard
        item={itemOf("hepb-3")}
        completed={false}
        onToggleCompleted={() => {}}
        registerCheckbox={registerCheckbox}
        onCheckboxLayout={onCheckboxLayout}
      />
    );
    const checkbox = await screen.findByTestId("complete-checkbox");

    expect(registerCheckbox).toHaveBeenLastCalledWith(
      "hepb-3",
      hostWithProps({ testID: "complete-checkbox" })
    );

    await fireLayout(checkbox);
    expect(onCheckboxLayout).toHaveBeenCalledWith("hepb-3");

    await unmount();
    expect(registerCheckbox).toHaveBeenLastCalledWith("hepb-3", null);
  });

  it("U-22 [unit] registerCheckbox·onCheckboxLayout 없이도 렌더되고 배치 알림을 무시한다", async () => {
    await renderCards(["hepb-3"]);

    await fireLayout(cardScope("hepb-3").getByTestId("complete-checkbox"));

    expect(
      cardScope("hepb-3").getByTestId("complete-checkbox")
    ).toBeOnTheScreen();
  });
});
