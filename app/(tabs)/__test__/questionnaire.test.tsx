import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, within } from "@testing-library/react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import { encodeChildren, isChildId } from "@/lib/children";
import { toIsoDate } from "@/lib/date";
import {
  decodeQuestionnaireAnswers,
  encodeQuestionnaireAnswers,
} from "@/lib/questionnaireAnswers";
import { findQuestionnaire, totalCount } from "@/lib/questionnaires";
import { STORAGE_KEYS, type StorageKey } from "@/lib/storage";
import type { ChildId, ChildrenState, Questionnaire } from "@/types";

import {
  day,
  flushRouterMacrotask,
  getTabButtons,
  renderApp,
  seedStorage,
  TAB_NAMES_KO,
} from "../../../test-utils/render";

// 문진표 화면(숨은 탭 라우트 /questionnaire, 2026-12-13)과 검진 탭(/checkups) 카드의 진입 버튼. 실제 서식 데이터(src/data/questionnaires)로 본다.
// 접종·검진은 하단 탭이 따로라(2026-12-13 사용자 결정) 문진표 버튼은 검진 탭 카드에만 있고, 문진표의 돌아가기도 검진 탭으로 간다.
// 기본 시각은 FIXED_NOW(2026-10-18)이고, 아이는 c1 "첫째"(2026-04-30 출생)다. 영유아 건강검진 1차(생후 14~35일)는 지난 카드다.
// 웹 인쇄(iframe srcdoc)는 e2e/questionnaire.spec.ts, 실제 인쇄 창·공유 시트는 기기에서 본다. 여기서는 jest의 네이티브 어댑터
// (expo-print·expo-sharing 수동 mock)가 불리는지를 본다.

function childId(value: string): ChildId {
  if (!isChildId(value)) throw new Error(`아이 id 형식이 아니다: ${value}`);
  return value;
}

const C1 = childId("c1");
const BIRTHDATE = toIsoDate(day("2026-04-30"));

const CHILDREN: ChildrenState = {
  activeId: C1,
  children: [{ id: C1, name: "첫째", birthdate: BIRTHDATE, completed: [] }],
};

function form(id: string): Questionnaire {
  const found = findQuestionnaire(id);
  if (found === null) throw new Error(`서식이 없다: ${id}`);
  return found;
}

async function seed(values: Partial<Record<StorageKey, string>> = {}) {
  await seedStorage({
    [STORAGE_KEYS.children]: encodeChildren(CHILDREN),
    ...values,
  });
}

/** 문진표 화면을 직접 열고 그 범위 질의를 돌려준다 */
async function openQuestionnaire(query: string) {
  await renderApp({ initialUrl: `/questionnaire?${query}` });
  return within(await screen.findByTestId("screen-questionnaire"));
}

/**
 * 제목 포커스 요청(requestTitleFocus)의 호출 기록. 네이티브 구현은 아무것도 하지 않으므로(웹만 동작, 실제 포커스는 E2E가 본다)
 * 어느 화면 제목을 요청했는지만 본다. 화면 코드가 부르는 모듈 객체에 spy를 건다(afterEach의 restoreAllMocks가 되돌린다)
 */
function spyTitleFocus() {
  return jest.spyOn(
    jest.requireActual<typeof import("@/hooks/useScreenDocument")>(
      "@/hooks/useScreenDocument"
    ),
    "requestTitleFocus"
  );
}

/** 저장된 문진표 답(디코드). 없으면 null */
async function storedAnswers() {
  const raw = await AsyncStorage.getItem(STORAGE_KEYS.questionnaires);
  return raw === null ? null : decodeQuestionnaireAnswers(raw);
}

describe("검진 탭 카드의 문진표 진입", () => {
  it("검진 탭(/checkups)의 영유아 건강검진 1차 카드를 펼치면 문진표 버튼(제목 / '문진표 작성 · 0/N')이 있고, 누르면 문진표 화면 제목으로 포커스를 요청하고 /questionnaire로 가서 그 문진표를 연다", async () => {
    const titleFocus = spyTitleFocus();
    await seed();
    await renderApp({ initialUrl: "/checkups" });
    const checkups = within(await screen.findByTestId("screen-checkups"));
    const card = within(checkups.getByTestId("schedule-card-infant-checkup-1"));
    expect(card.queryByTestId("card-questionnaires")).toBeNull();

    await fireEvent.press(card.getByTestId("card-toggle"));
    const open = card.getByTestId("questionnaire-open-infant-checkup-1");
    const total = totalCount(form("infant-checkup-1"));
    expect(open).toHaveTextContent(
      `영유아건강검진 문진표 (14~35일용)문진표 작성 · 0/${total}`
    );

    await fireEvent.press(open);

    expect(titleFocus.mock.calls).toEqual([["screen-questionnaire"]]);
    expect(screen).toHavePathname("/questionnaire");
    expect(screen).toHaveSearchParams({
      form: "infant-checkup-1",
      child: "c1",
      dose: "1",
    });
    const page = within(await screen.findByTestId("screen-questionnaire"));
    expect(
      page.getByRole("heading", { name: "영유아건강검진 문진표 (14~35일용)" })
    ).toBeOnTheScreen();
    expect(page.getByTestId("questionnaire-subtitle")).toHaveTextContent(
      /^첫째 · /
    );
  });

  it("검진 탭의 학생 건강검진(초1) 카드에는 초등학생 문진표와 구강검진 문진표 버튼 2개가 있다", async () => {
    await seed();
    await renderApp({ initialUrl: "/checkups" });
    const card = within(
      await screen.findByTestId("schedule-card-school-checkup-1")
    );
    await fireEvent.press(card.getByTestId("card-toggle"));

    expect(
      within(card.getByTestId("card-questionnaires"))
        .getAllByRole("button")
        .map((node) => node.props.testID)
    ).toEqual([
      "questionnaire-open-school-elementary",
      "questionnaire-open-school-dental",
    ]);
  });

  it("접종 탭(/schedule)에는 검진 카드가 없고, 접종 카드를 펼쳐도 문진표 버튼이 없다", async () => {
    await seed();
    await renderApp({ initialUrl: "/schedule" });
    const schedule = within(await screen.findByTestId("screen-schedule"));
    expect(schedule.queryByTestId("schedule-card-infant-checkup-1")).toBeNull();
    const card = within(schedule.getByTestId("schedule-card-hepb-1"));
    await fireEvent.press(card.getByTestId("card-toggle"));

    expect(card.getByTestId("card-details")).toBeOnTheScreen();
    expect(card.queryByTestId("card-questionnaires")).toBeNull();
    expect(schedule.queryAllByTestId(/^questionnaire-open-/)).toHaveLength(0);
  });

  it("검진 카드에서 연 문진표에서 돌아가기를 누르면 검진 탭으로 돌아오고, 펼쳐 둔 카드와 문진표 버튼이 그대로 있다(탭 화면은 언마운트되지 않는다)", async () => {
    await seed();
    await renderApp({ initialUrl: "/checkups" });
    const checkups = within(await screen.findByTestId("screen-checkups"));
    const card = within(checkups.getByTestId("schedule-card-infant-checkup-2"));
    await fireEvent.press(card.getByTestId("card-toggle"));
    await fireEvent.press(
      card.getByTestId("questionnaire-open-infant-checkup-2")
    );
    const page = within(await screen.findByTestId("screen-questionnaire"));
    expect(page.getByTestId("questionnaire-subtitle")).toHaveTextContent(
      "첫째 · 영유아 건강검진 2차"
    );

    await fireEvent.press(page.getByTestId("questionnaire-back"));

    expect(screen).toHavePathname("/checkups");
    const reopened = within(
      within(await screen.findByTestId("screen-checkups")).getByTestId(
        "schedule-card-infant-checkup-2"
      )
    );
    expect(reopened.getByTestId("card-details")).toBeOnTheScreen();
    expect(
      reopened.getByTestId("questionnaire-open-infant-checkup-2")
    ).toBeOnTheScreen();
  });
});

describe("문진표 화면 구조", () => {
  it("숨은 탭이라 하단 탭은 홈·접종·검진·설정 4개 그대로이고(이름은 '곧' 건수 덧붙임 포함), '문진표' 탭 버튼은 없다", async () => {
    await seed();
    await openQuestionnaire("form=infant-checkup-1&child=c1");

    // 2026-04-30 출생 아이의 곧 접종 8건·곧 검진 1건(infant-checkup-2)이 탭 이름에 붙는다(탭 배지, 2026-12-13)
    expect(
      getTabButtons(TAB_NAMES_KO).map((tab) => tab.props.accessibilityLabel)
    ).toEqual(["홈", "접종, 곧 8건", "검진, 곧 1건", "설정"]);
    expect(screen.queryByRole("button", { name: "문진표" })).toBeNull();
  });

  it("제목(h1) · 소개(기기 저장 안내) · 진행 · 구역 제목(h2)이 있고, K-DST 없는 1차에는 K-DST 안내가 없다", async () => {
    await seed();
    const page = await openQuestionnaire(
      "form=infant-checkup-1&child=c1&dose=1"
    );
    const data = form("infant-checkup-1");

    expect(page.getByTestId("questionnaire-subtitle")).toHaveTextContent(
      "첫째 · 영유아 건강검진 1차"
    );
    expect(page.getByTestId("questionnaire-intro")).toHaveTextContent(
      /답은 이 기기에만 저장돼요\.$/
    );
    expect(page.getByTestId("questionnaire-progress")).toHaveTextContent(
      `0 / ${totalCount(data)} 작성`
    );
    expect(page.queryByTestId("questionnaire-kdst")).toBeNull();
    expect(page.queryByTestId("questionnaire-student-note")).toBeNull();

    const h2 = page
      .getAllByRole("heading")
      .filter((node) => node.props["aria-level"] === 2)
      .map((node) => node.props.children);
    // 제목 없는 s1·s2는 "기본 문항" 하나로 묶이고 그 뒤로 서식의 구역 제목이 이어진다
    expect(h2).toEqual([
      "작성자 정보",
      "기본 문항",
      ...data.sections.flatMap((section) =>
        section.title === null ? [] : [section.title.ko]
      ),
      "출력·보내기",
    ]);
    expect(page.getAllByTestId(/^questionnaire-item-s/).length).toBeGreaterThan(
      0
    );
  });

  it("K-DST가 있는 차수(3차)는 '검진기관에서 따로 작성' 안내를 둔다", async () => {
    await seed();
    const page = await openQuestionnaire("form=infant-checkup-3&child=c1");

    expect(page.getByTestId("questionnaire-kdst")).toHaveTextContent(
      "발달선별검사(K-DST) 문항은 검진기관에서 따로 작성해요."
    );
  });

  it("학생 본인 작성 서식(중·고등학생용)은 본인 작성 안내를 둔다", async () => {
    await seed();
    const page = await openQuestionnaire("form=school-secondary&child=c1");

    expect(page.getByTestId("questionnaire-student-note")).toHaveTextContent(
      "학생 본인이 작성하는 문진표예요. 아이와 함께 작성하세요."
    );
    expect(page.getByTestId("questionnaire-subtitle")).toHaveTextContent(
      /^첫째 · /
    );
  });

  it("작성자 정보: 아이 이름·생년월일은 읽기 전용, 주민등록번호는 입력 칸 없이 안내, 나머지는 입력 칸이다", async () => {
    await seed();
    const page = await openQuestionnaire("form=infant-checkup-1&child=c1");
    const respondent = within(page.getByTestId("questionnaire-respondent"));

    expect(
      respondent.getByTestId("questionnaire-field-childName")
    ).toHaveTextContent("아이 이름첫째");
    expect(
      respondent.getByTestId("questionnaire-field-childBirthdate")
    ).toHaveTextContent("아이 생년월일2026년 4월 30일");
    expect(
      respondent.getByTestId("questionnaire-resident-note")
    ).toHaveTextContent(/앱에 저장하지 않아요/);
    expect(
      respondent.queryByTestId("questionnaire-field-residentNumber")
    ).toBeNull();
    // 1차 서식의 칸은 보호자 번호다(원문 "보호자 주민등록번호"): 아이 번호로 착각하지 않게 누구의 번호인지 보인다
    expect(respondent.getByText("보호자 주민등록번호")).toBeOnTheScreen();
    expect(
      respondent.getByTestId("questionnaire-field-guardianName")
    ).toHaveAccessibleName("보호자 이름");
  });

  it("원문 칸 이름이 '주민등록번호'(수검자 = 아이 칸)인 서식은 원문처럼 '주민등록번호'로 보인다", async () => {
    await seed();
    const page = await openQuestionnaire("form=infant-checkup-2&child=c1");
    const respondent = within(page.getByTestId("questionnaire-respondent"));

    expect(respondent.getByText("주민등록번호")).toBeOnTheScreen();
    expect(respondent.queryByText("보호자 주민등록번호")).toBeNull();
  });

  it("잘못된 서식이나 없는 아이면 안내만 보이고 돌아가기 버튼은 그대로 있다", async () => {
    await seed();
    const page = await openQuestionnaire("form=nope&child=c1");
    expect(page.getByTestId("questionnaire-not-found")).toBeOnTheScreen();
    expect(page.getByRole("heading", { name: "문진표" })).toBeOnTheScreen();
    expect(page.getByTestId("questionnaire-back")).toBeOnTheScreen();
    expect(page.queryByTestId("questionnaire-progress")).toBeNull();
  });

  it("아이가 없으면(지운 아이) 안내다", async () => {
    await seed();
    const page = await openQuestionnaire("form=infant-checkup-1&child=c9");
    expect(page.getByTestId("questionnaire-not-found")).toBeOnTheScreen();
  });

  it("돌아가기('← 검진', 이름 '돌아가기 검진': 화살표 대체 텍스트 + 보이는 글자, WCAG 2.5.3)를 누르면 검진 화면 제목으로 포커스를 요청하고 검진 탭(/checkups)으로 간다", async () => {
    const titleFocus = spyTitleFocus();
    await seed();
    const page = await openQuestionnaire("form=infant-checkup-1&child=c1");
    const back = page.getByTestId("questionnaire-back");
    expect(back).toHaveAccessibleName("돌아가기 검진");
    expect(back).toHaveTextContent("검진");
    expect(back.props["aria-label"]).toBeUndefined();

    await fireEvent.press(back);

    expect(titleFocus.mock.calls).toEqual([["screen-checkups"]]);
    expect(screen).toHavePathname("/checkups");
    const checkups = within(await screen.findByTestId("screen-checkups"));
    expect(
      checkups.getByRole("heading", { name: "검진 일정" })
    ).toBeOnTheScreen();
    expect(screen.queryByTestId("screen-schedule")).toBeNull();
  });

  it("앱 언어가 en이면 돌아가기는 'Checkups'(이름 'Back Checkups')이고 누르면 /checkups의 'Checkup Schedule'로 간다", async () => {
    await seed({ [STORAGE_KEYS.locale]: "en" });
    const page = await openQuestionnaire("form=infant-checkup-1&child=c1");
    const back = page.getByTestId("questionnaire-back");
    expect(back).toHaveAccessibleName("Back Checkups");
    expect(back).toHaveTextContent("Checkups");

    await fireEvent.press(back);

    expect(screen).toHavePathname("/checkups");
    expect(
      within(await screen.findByTestId("screen-checkups")).getByRole(
        "heading",
        { name: "Checkup Schedule" }
      )
    ).toBeOnTheScreen();
  });

  it("앱 언어가 en이면 제목·문항은 영어이고 문항 아래 한국어 원문 줄이 있다", async () => {
    await seed({ [STORAGE_KEYS.locale]: "en" });
    const page = await openQuestionnaire("form=infant-checkup-1&child=c1");
    const data = form("infant-checkup-1");

    expect(
      page.getByRole("heading", { name: data.title.en })
    ).toBeOnTheScreen();
    const item = within(page.getByTestId("questionnaire-item-s3-q1"));
    expect(item.getByTestId("questionnaire-item-original")).toHaveTextContent(
      /^Korean original: 1\. /
    );
  });
});

describe("문진표 답 저장과 하이드레이션", () => {
  it("보기를 고르면 저장되고 진행이 1 올라간다. 인적사항 입력·성별도 저장된다", async () => {
    await seed();
    const page = await openQuestionnaire("form=infant-checkup-1&child=c1");
    const total = totalCount(form("infant-checkup-1"));
    const item = within(page.getByTestId("questionnaire-item-s3-q1"));

    await fireEvent.press(item.getByTestId("questionnaire-option-0"));
    await fireEvent.changeText(
      page.getByTestId("questionnaire-field-guardianName"),
      "홍길동"
    );
    await fireEvent.press(page.getByTestId("questionnaire-sex-female"));
    await flushRouterMacrotask();

    expect(page.getByTestId("questionnaire-progress")).toHaveTextContent(
      `1 / ${total} 작성`
    );
    expect(page.getByTestId("questionnaire-sex-female")).toBeChecked();
    const entry = (await storedAnswers())?.[C1]?.["infant-checkup-1"];
    expect(entry?.answers).toEqual({ "s3-q1": { choice: 0 } });
    expect(entry?.respondent).toEqual({
      guardianName: "홍길동",
      childSex: "female",
    });
    expect(entry?.updatedAt).toBe("2026-10-18");
  });

  it("저장된 답으로 열면 고른 보기·진행·입력 값이 그대로 보인다", async () => {
    const data = form("infant-checkup-1");
    await seed({
      [STORAGE_KEYS.questionnaires]: encodeQuestionnaireAnswers({
        [C1]: {
          "infant-checkup-1": {
            formVersion: data.version,
            updatedAt: toIsoDate(day("2026-10-01")),
            respondent: { relationship: "모" },
            answers: { "s3-q1": { choice: 1 } },
          },
        },
      }),
    });
    const page = await openQuestionnaire("form=infant-checkup-1&child=c1");
    const item = within(page.getByTestId("questionnaire-item-s3-q1"));

    expect(item.getByTestId("questionnaire-option-1")).toBeChecked();
    expect(page.getByTestId("questionnaire-progress")).toHaveTextContent(
      `1 / ${totalCount(data)} 작성`
    );
    expect(page.getByTestId("questionnaire-field-relationship")).toHaveProp(
      "value",
      "모"
    );
  });

  it("모두 지우기 → 확인하면 이 문진표의 답이 저장소에서도 사라진다", async () => {
    await seed();
    const page = await openQuestionnaire("form=infant-checkup-1&child=c1");
    await fireEvent.press(
      within(page.getByTestId("questionnaire-item-s3-q1")).getByTestId(
        "questionnaire-option-0"
      )
    );
    await flushRouterMacrotask();
    expect(await storedAnswers()).not.toBeNull();

    await fireEvent.press(page.getByTestId("questionnaire-clear-all"));
    await fireEvent.press(page.getByTestId("questionnaire-clear-confirm"));
    await flushRouterMacrotask();

    expect(await storedAnswers()).toBeNull();
    expect(page.getByTestId("questionnaire-progress")).toHaveTextContent(
      /^0 \/ /
    );
  });
});

describe("문진표 출력·공유(네이티브 어댑터)", () => {
  it("'인쇄'는 답이 체크된 한국어 문서로 시스템 인쇄 창을, 'PDF 공유'는 PDF를 만들어 공유 시트를 연다", async () => {
    await seed();
    const page = await openQuestionnaire("form=infant-checkup-1&child=c1");
    const data = form("infant-checkup-1");
    await fireEvent.press(
      within(page.getByTestId("questionnaire-item-s3-q1")).getByTestId(
        "questionnaire-option-0"
      )
    );

    await fireEvent.press(page.getByTestId("questionnaire-print"));
    await flushRouterMacrotask();

    const printAsync = jest.mocked(Print.printAsync);
    expect(printAsync).toHaveBeenCalledTimes(1);
    const html = printAsync.mock.calls[0]?.[0].html ?? "";
    expect(html).toContain(
      data.formNumber.replace(/</g, "&lt;").replace(/>/g, "&gt;")
    );
    expect(html).toContain("첫째");
    expect(html).toContain("☑");

    await fireEvent.press(page.getByTestId("questionnaire-share"));
    await flushRouterMacrotask();

    expect(jest.mocked(Print.printToFileAsync)).toHaveBeenCalledTimes(1);
    expect(jest.mocked(Sharing.shareAsync)).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        mimeType: "application/pdf",
        dialogTitle: data.title.ko,
      })
    );
    expect(page.queryByTestId("questionnaire-export-error")).toBeNull();
  });

  it("인쇄가 실패하면 앱 안 글자로 알린다", async () => {
    jest.mocked(Print.printAsync).mockRejectedValueOnce(new Error("인쇄 실패"));
    await seed();
    const page = await openQuestionnaire("form=infant-checkup-1&child=c1");

    await fireEvent.press(page.getByTestId("questionnaire-print"));
    await flushRouterMacrotask();

    expect(page.getByTestId("questionnaire-export-error")).toBeOnTheScreen();
  });
});
