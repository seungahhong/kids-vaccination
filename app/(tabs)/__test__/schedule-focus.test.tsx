import { fireEvent, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";

import { STORAGE_KEYS } from "@/lib/storage";

import {
  describeHost,
  fireLayout,
  renderApp,
  seedStorage,
  sharedHostFocus,
} from "../../../test-utils/render";

// U-22·V-01: 체크한 카드가 목록에 혼자면 포커스 대상이 그 카드 자신이다. 그 카드는 완료 구역에서 새로 마운트되므로
// 네이티브는 커밋 직후(effect)가 아니라 새 체크박스의 onLayout에서 화면 낭독기 포커스를 옮겨야 한다(V-01과 같은 시점 규칙).
// 2026-12-13 탭 분리: 접종 카드는 접종 탭(/schedule), 검진 카드는 검진 탭(/checkups)에만 있고, 토글 뒤 포커스 대상도 그 탭의 목록에서만 고른다.
// 실제 데이터로는 보이는 카드가 하나뿐인 경우가 없어서, 이 파일만 화면이 쓰는 일정 데이터(SCHEDULE_ENTRIES)를 탭마다 카드 하나로 줄인다:
// 접종 = RSV 항체주사 1회차(nirsevimab-1), 검진 = 영유아 건강검진 1차(infant-checkup-1, 2~8차는 뺀다).
// 생년월일 2026-10-18(오늘)이면 nirsevimab-1은 곧 접종, infant-checkup-1(생후 14~35일)은 곧 검진이라 둘 다 체크박스가 있다.
// 그래서 포커스 대상을 두 탭을 합친 목록에서 고르면 대상이 다른 탭의 카드가 되어(이 화면에는 없는 체크박스) 아래 단언이 실패한다.
// CHECKUPS는 그대로 둔다: 문진표 서식 검증(src/lib/questionnaires.ts)이 import 때 appliesTo를 CHECKUPS의 회차와 대조한다.
jest.mock("@/lib/vaccinationData", () => {
  const actual = jest.requireActual<typeof import("@/lib/vaccinationData")>(
    "@/lib/vaccinationData"
  );
  return {
    ...actual,
    SCHEDULE_ENTRIES: actual.SCHEDULE_ENTRIES.flatMap((entry) => {
      if (entry.id === "nirsevimab") return [entry];
      if (entry.id === "infant-checkup") {
        return [{ ...entry, doses: entry.doses.slice(0, 1) }];
      }
      return [];
    }),
  };
});

/** 탭마다 하나뿐인 카드. checkbox는 그 카드 완료 체크박스의 접근 이름이다 */
const SINGLE_CARD_TABS = [
  {
    tab: "접종",
    url: "/schedule",
    screenID: "screen-schedule",
    card: "nirsevimab-1",
    checkbox: "RSV 항체주사(니르세비맙) 1차: 접종 완료",
  },
  {
    tab: "검진",
    url: "/checkups",
    screenID: "screen-checkups",
    card: "infant-checkup-1",
    checkbox: "영유아 건강검진 1차: 검진 완료",
  },
] as const;

type SingleCardTab = (typeof SINGLE_CARD_TABS)[number];

/** 생년월일 2026-10-18 아이로 그 탭 화면을 열고 범위 질의를 돌려준다. 카드는 그 탭의 하나뿐이다 */
async function openSingleCardTab({ url, screenID, card }: SingleCardTab) {
  await seedStorage({ [STORAGE_KEYS.birthdate]: "2026-10-18" });
  await renderApp({ initialUrl: url });
  const view = within(await screen.findByTestId(screenID));
  expect(
    view.getAllByTestId(/^schedule-card-/).map((node) => node.props.testID)
  ).toEqual([`schedule-card-${card}`]);
  return view;
}

// Platform.OS는 앱을 렌더하기 전에 바꾼다. 하단 탭 레이아웃이 "곧" 건수 배지 때문에 아이 목록(완료 기록)을 읽으므로(useSoonCounts)
// 체크할 때마다 탭 내비게이터도 다시 렌더된다. 렌더한 뒤에 OS를 바꾸면 그 다시 렌더에서 플랫폼마다 다른 호스트를 쓰는 부분
// (react-native-screens 화면 컨테이너: iOS RNSScreenNavigationContainer, Android RNSScreenContainer)이 바뀌어 화면이 통째로 다시
// 마운트되고, 토글 전에 정해 둔 포커스 요청이 사라진다(실측). 실제 기기에서는 OS가 바뀌지 않으므로 처음부터 그 OS로 렌더한다.
describe.each(SINGLE_CARD_TABS)(
  "U-22 $tab 탭에서 혼자인 카드의 체크 뒤 포커스(새로 마운트된 체크박스)",
  (single) => {
    const { card, checkbox } = single;

    it.each(["ios", "android"] as const)(
      `U-22 %s에서 하나뿐인 ${card}을 체크하면 완료 구역의 새 체크박스가 배치될 때(onLayout) 그리로 화면 낭독기 포커스를 1번 옮긴다`,
      async (os) => {
        const replaced = jest.replaceProperty(Platform, "OS", os);
        const view = await openSingleCardTab(single);
        // 프리셋 AccessibilityInfo.sendAccessibilityEvent는 jest.fn이라 restoreAllMocks가 기록을 지우지 않으므로 비운다
        const sendEvent = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
        sendEvent.mockClear();
        const before = view.getByRole("checkbox", {
          name: checkbox,
          checked: false,
        });

        await fireEvent.press(before);

        // 커밋 직후에는 아직 옮기지 않는다(새 네이티브 뷰가 없다)
        expect(sendEvent).not.toHaveBeenCalled();
        const after = view.getByRole("checkbox", {
          name: checkbox,
          checked: true,
        });
        // 완료 구역에서 새로 마운트된 체크박스다(호스트 객체를 matcher로 직접 비교하지 않는다: 실패 시 diff가 멈춘다)
        expect(after === before).toBe(false);
        expect(view.getAllByRole("checkbox")).toHaveLength(1);

        await fireLayout(after);
        await fireLayout(after);

        expect(
          sendEvent.mock.calls.map(([target, type]) => [
            describeHost(target),
            type,
          ])
        ).toEqual([[`complete-checkbox(${checkbox})`, "focus"]]);
        replaced.restore();
      }
    );

    it(`U-22 웹에서는 ${card}의 새 체크박스가 커밋과 함께 DOM에 붙으므로 커밋 직후 그 체크박스에 focus()를 주고, onLayout은 무시한다`, async () => {
      const focus = await sharedHostFocus();
      const replaced = jest.replaceProperty(Platform, "OS", "web");
      const view = await openSingleCardTab(single);
      focus.mockClear();

      await fireEvent.press(view.getByTestId("complete-checkbox"));

      expect(focus.mock.contexts.map(describeHost)).toEqual([
        `complete-checkbox(${checkbox})`,
      ]);
      const after = view.getByRole("checkbox", {
        name: checkbox,
        checked: true,
      });
      await fireLayout(after);
      expect(focus).toHaveBeenCalledTimes(1);
      replaced.restore();
    });
  }
);
