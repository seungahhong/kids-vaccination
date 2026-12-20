import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ChildrenProvider, useChildren } from "@/contexts/ChildrenContext";
import {
  QuestionnairesProvider,
  useQuestionnaires,
} from "@/contexts/QuestionnairesContext";
import { ClockContext } from "@/hooks/useToday";
import { encodeChildren, isChildId } from "@/lib/children";
import { toIsoDate } from "@/lib/date";
import { encodeQuestionnaireAnswers } from "@/lib/questionnaireAnswers";
import { type KeyValueStore, STORAGE_KEYS } from "@/lib/storage";
import type {
  ChildId,
  ChildrenState,
  QuestionnaireAnswersState,
} from "@/types";

import { FIXTURE_FORMS } from "../../../test-utils/questionnaires";
import {
  deferStorage,
  FIXED_NOW,
  flushMacrotask,
  seedStorage,
} from "../../../test-utils/render";

// 문진표 답 상태(2026-12-13): 하이드레이션(손상 값은 없음, 덮어쓰지 않음), 답 바꾸기·저장, 지운 아이의 답 정리, 서식 버전 대조.
// 서식은 fixture(test-utils/questionnaires.ts)를 쓴다. 화면 수준 판정은 문진표 화면 테스트와 E2E가 한다.

function childId(value: string): ChildId {
  if (!isChildId(value)) throw new Error(`아이 id 형식이 아니다: ${value}`);
  return value;
}

const C1 = childId("c1");
const C2 = childId("c2");
const TODAY = toIsoDate(FIXED_NOW);
const getNow = () => FIXED_NOW;

const CHILDREN: ChildrenState = {
  activeId: C1,
  children: [
    { id: C1, birthdate: toIsoDate(new Date(2026, 0, 31)), completed: [] },
    { id: C2, birthdate: toIsoDate(new Date(2025, 5, 1)), completed: [] },
  ],
};

const ANSWERS: QuestionnaireAnswersState = {
  c1: {
    "test-form": {
      formVersion: 2,
      updatedAt: toIsoDate(new Date(2026, 9, 1)),
      respondent: { guardianName: "홍길동" },
      answers: { "s1-q1": { choice: 1 }, "s9-q1": { text: "서식 밖" } },
    },
  },
  c2: {
    "test-school": {
      formVersion: 1,
      updatedAt: toIsoDate(new Date(2026, 9, 1)),
      respondent: {},
      answers: { "s1-q1": { text: "둘째 답" } },
    },
  },
};

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <ClockContext.Provider value={getNow}>
      <ChildrenProvider>
        <QuestionnairesProvider forms={FIXTURE_FORMS}>
          {children}
        </QuestionnairesProvider>
      </ChildrenProvider>
    </ClockContext.Provider>
  );
}

function useBoth() {
  return { questionnaires: useQuestionnaires(), children: useChildren() };
}

async function renderReady() {
  const rendered = await renderHook(useBoth, { wrapper: Wrapper });
  await waitFor(() =>
    expect(rendered.result.current.questionnaires.isReady).toBe(true)
  );
  return rendered;
}

async function stored(): Promise<unknown> {
  await flushMacrotask();
  const raw = await AsyncStorage.getItem(STORAGE_KEYS.questionnaires);
  return raw === null ? null : JSON.parse(raw);
}

describe("QuestionnairesProvider 하이드레이션", () => {
  it("저장된 답을 현재 서식과 대조해 내주고(서식 밖 문항은 뺌), 쓰지 않으며, 같은 답이면 같은 객체다", async () => {
    await seedStorage({
      [STORAGE_KEYS.children]: encodeChildren(CHILDREN),
      [STORAGE_KEYS.questionnaires]: encodeQuestionnaireAnswers(ANSWERS),
    });

    const { result, rerender } = await renderReady();
    const entry = result.current.questionnaires.answersFor(C1, "test-form");

    expect(entry?.answers).toEqual({ "s1-q1": { choice: 1 } });
    expect(entry?.respondent).toEqual({ guardianName: "홍길동" });
    expect(
      result.current.questionnaires.answersFor(C2, "test-school")?.answers
    ).toEqual({ "s1-q1": { text: "둘째 답" } });
    expect(
      result.current.questionnaires.answersFor(C2, "test-form")
    ).toBeNull();
    expect(result.current.questionnaires.answersFor(C1, "nope")).toBeNull();
    await rerender({});
    expect(result.current.questionnaires.answersFor(C1, "test-form")).toBe(
      entry
    );
    await flushMacrotask();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  it("읽기 전에는 isReady=false이고, 읽기가 끝나면 true다", async () => {
    const storage = deferStorage([STORAGE_KEYS.questionnaires]);
    const { result } = await renderHook(useBoth, { wrapper: Wrapper });
    expect(result.current.questionnaires.isReady).toBe(false);

    await storage.resolve(STORAGE_KEYS.questionnaires, null);

    expect(result.current.questionnaires.isReady).toBe(true);
  });

  it("손상 값은 답 없음으로 읽고 덮어쓰지 않으며, 사용자가 답하면 그때 새 값으로 쓴다", async () => {
    await seedStorage({
      [STORAGE_KEYS.children]: encodeChildren(CHILDREN),
      [STORAGE_KEYS.questionnaires]: "{broken",
    });

    const { result } = await renderReady();
    expect(
      result.current.questionnaires.answersFor(C1, "test-form")
    ).toBeNull();
    await flushMacrotask();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(AsyncStorage.removeItem).not.toHaveBeenCalled();

    await act(() =>
      result.current.questionnaires.setAnswer(C1, "test-form", "s2-q1", {
        text: "새 답",
      })
    );

    expect(await stored()).toEqual({
      v: 1,
      children: {
        c1: {
          "test-form": {
            formVersion: 2,
            updatedAt: TODAY,
            respondent: {},
            answers: { "s2-q1": { text: "새 답" } },
          },
        },
      },
    });
  });

  it("주입한 저장소를 쓰고, 읽기가 실패해도 답 없음으로 준비된다(서식은 기본 목록)", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    const store: KeyValueStore = {
      getItem: () => Promise.reject(new Error("broken")),
      setItem: jest.fn(() => Promise.resolve()),
      removeItem: jest.fn(() => Promise.resolve()),
    };
    function StoreWrapper({ children }: { children: ReactNode }) {
      return (
        <ChildrenProvider>
          <QuestionnairesProvider store={store}>
            {children}
          </QuestionnairesProvider>
        </ChildrenProvider>
      );
    }
    const { result } = await renderHook(useQuestionnaires, {
      wrapper: StoreWrapper,
    });

    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.answersFor(C1, "test-form")).toBeNull();
    expect(result.current.answersFor(C1, "infant-checkup-1")).toBeNull();
  });

  it("언마운트 뒤에 도착한 읽기 결과는 버린다", async () => {
    const storage = deferStorage([STORAGE_KEYS.questionnaires]);
    const { unmount } = await renderHook(useBoth, { wrapper: Wrapper });
    await unmount();

    await storage.resolve(
      STORAGE_KEYS.questionnaires,
      encodeQuestionnaireAnswers(ANSWERS)
    );
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  });

  it("읽기 전에 사용자가 답했으면 늦게 온 저장값으로 덮어쓰지 않는다", async () => {
    await seedStorage({ [STORAGE_KEYS.children]: encodeChildren(CHILDREN) });
    const storage = deferStorage([STORAGE_KEYS.questionnaires]);
    const { result } = await renderHook(useBoth, { wrapper: Wrapper });
    await waitFor(() => expect(result.current.children.isReady).toBe(true));

    await act(() =>
      result.current.questionnaires.setAnswer(C1, "test-form", "s2-q1", {
        text: "먼저 쓴 답",
      })
    );
    await storage.resolve(
      STORAGE_KEYS.questionnaires,
      encodeQuestionnaireAnswers(ANSWERS)
    );

    expect(
      result.current.questionnaires.answersFor(C1, "test-form")?.answers
    ).toEqual({ "s2-q1": { text: "먼저 쓴 답" } });
  });
});

describe("QuestionnairesProvider 답 바꾸기", () => {
  beforeEach(async () => {
    await seedStorage({ [STORAGE_KEYS.children]: encodeChildren(CHILDREN) });
  });

  it("setAnswer·setRespondentField는 메모리를 먼저 바꾸고 저장하며, updatedAt은 주입 시계의 오늘이다", async () => {
    const { result } = await renderReady();

    await act(() => {
      result.current.questionnaires.setAnswer(C1, "test-form", "s1-q1", {
        choice: 0,
        detail: "35주",
      });
      result.current.questionnaires.setRespondentField(
        C1,
        "test-form",
        "relationship",
        "모"
      );
    });

    const entry = result.current.questionnaires.answersFor(C1, "test-form");
    expect(entry).toEqual({
      formVersion: 2,
      updatedAt: TODAY,
      respondent: { relationship: "모" },
      answers: { "s1-q1": { choice: 0, detail: "35주" } },
    });
    expect(await stored()).toEqual({
      v: 1,
      children: { c1: { "test-form": entry } },
    });
  });

  it("저장된 아이가 아니거나 없는 서식이면 아무것도 하지 않는다", async () => {
    const { result } = await renderReady();

    await act(() => {
      result.current.questionnaires.setAnswer(
        childId("c9"),
        "test-form",
        "s2-q1",
        { text: "a" }
      );
      result.current.questionnaires.setAnswer(C1, "nope", "s2-q1", {
        text: "a",
      });
      result.current.questionnaires.setRespondentField(
        C1,
        "nope",
        "email",
        "a"
      );
      result.current.questionnaires.clearForm(C1, "nope");
    });

    await flushMacrotask();
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    expect(AsyncStorage.removeItem).not.toHaveBeenCalled();
  });

  it("clearForm은 그 서식의 답을 모두 지우고, 답이 하나도 남지 않으면 키를 지운다", async () => {
    const { result } = await renderReady();
    await act(() =>
      result.current.questionnaires.setAnswer(C1, "test-form", "s2-q1", {
        text: "a",
      })
    );
    expect(await stored()).not.toBeNull();

    await act(() => result.current.questionnaires.clearForm(C1, "test-form"));

    expect(
      result.current.questionnaires.answersFor(C1, "test-form")
    ).toBeNull();
    expect(await stored()).toBeNull();
  });

  it("버전이 다른 옛 답은 내주지 않는다", async () => {
    await seedStorage({
      [STORAGE_KEYS.questionnaires]: encodeQuestionnaireAnswers({
        c1: { "test-form": { ...ANSWERS.c1!["test-form"]!, formVersion: 1 } },
      }),
    });
    const { result } = await renderReady();

    expect(
      result.current.questionnaires.answersFor(C1, "test-form")
    ).toBeNull();
  });
});

describe("QuestionnairesProvider 지운 아이 정리", () => {
  it("아이를 지우면 그 아이의 답도 지운다", async () => {
    await seedStorage({
      [STORAGE_KEYS.children]: encodeChildren(CHILDREN),
      [STORAGE_KEYS.questionnaires]: encodeQuestionnaireAnswers(ANSWERS),
    });
    const { result } = await renderReady();

    await act(() => result.current.children.removeChild(C2));

    expect(
      result.current.questionnaires.answersFor(C2, "test-school")
    ).toBeNull();
    expect(
      result.current.questionnaires.answersFor(C1, "test-form")
    ).not.toBeNull();
    expect(await stored()).toEqual({
      v: 1,
      children: { c1: ANSWERS.c1 },
    });
  });

  it("하이드레이션 때 목록에 없는 아이의 답이 있으면 정리해 저장한다(지울 답만 남았으면 키를 지운다)", async () => {
    await seedStorage({
      [STORAGE_KEYS.children]: encodeChildren({
        activeId: C1,
        children: [CHILDREN.children[0]!],
      }),
      [STORAGE_KEYS.questionnaires]: encodeQuestionnaireAnswers({
        c2: ANSWERS.c2!,
      }),
    });
    await renderReady();

    expect(await stored()).toBeNull();
    expect(AsyncStorage.removeItem).toHaveBeenCalledWith(
      STORAGE_KEYS.questionnaires
    );
  });
});

describe("QuestionnairesProvider 아이 목록을 읽지 못했을 때", () => {
  it("아이 목록 읽기가 실패하면(빈 목록으로 준비) 답을 지우지 않는다", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    await seedStorage({
      [STORAGE_KEYS.children]: encodeChildren(CHILDREN),
      [STORAGE_KEYS.questionnaires]: encodeQuestionnaireAnswers(ANSWERS),
    });
    const getItem = jest.mocked(AsyncStorage.getItem);
    const original = getItem.getMockImplementation();
    getItem.mockImplementation((key: string) =>
      key === STORAGE_KEYS.children
        ? Promise.reject(new Error("read failed"))
        : (original?.(key) ?? Promise.resolve(null))
    );

    const { result } = await renderReady();
    await waitFor(() => expect(result.current.children.isReady).toBe(true));

    expect(result.current.children.children).toEqual([]);
    expect(await stored()).toEqual({ v: 1, children: ANSWERS });
    expect(AsyncStorage.removeItem).not.toHaveBeenCalledWith(
      STORAGE_KEYS.questionnaires
    );
    expect(AsyncStorage.setItem).not.toHaveBeenCalledWith(
      STORAGE_KEYS.questionnaires,
      expect.anything()
    );
  });

  it("아이 목록이 손상 값이면 답을 지우지 않고, 그 세션에 새 아이를 더했다 지워도 그 아이의 답만 정리한다", async () => {
    await seedStorage({
      [STORAGE_KEYS.children]: "{broken",
      [STORAGE_KEYS.questionnaires]: encodeQuestionnaireAnswers(ANSWERS),
    });

    const { result } = await renderReady();
    await waitFor(() => expect(result.current.children.isReady).toBe(true));
    await flushMacrotask();
    expect(AsyncStorage.removeItem).not.toHaveBeenCalledWith(
      STORAGE_KEYS.questionnaires
    );

    let added: ChildId | null = null;
    await act(() => {
      added = result.current.children.addChild({
        birthdate: toIsoDate(new Date(2026, 2, 1)),
      });
    });
    if (added === null) throw new Error("아이를 더하지 못했다");
    const newId: ChildId = added;
    await act(() =>
      result.current.questionnaires.setAnswer(newId, "test-form", "s2-q1", {
        text: "새 아이 답",
      })
    );
    await act(() => result.current.children.removeChild(newId));

    expect(await stored()).toEqual({ v: 1, children: ANSWERS });
  });
});

it("Provider 밖에서 useQuestionnaires를 쓰면 throw한다", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  await expect(renderHook(() => useQuestionnaires())).rejects.toThrow(
    "useQuestionnaires는 QuestionnairesProvider 안에서만 쓸 수 있습니다"
  );
});
