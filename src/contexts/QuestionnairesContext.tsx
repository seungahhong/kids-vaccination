import {
  createContext,
  type ReactElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useChildren } from "@/contexts/ChildrenContext";
import { ClockContext } from "@/hooks/useToday";
import { toIsoDate } from "@/lib/date";
import {
  clearForm as clearFormIn,
  NO_QUESTIONNAIRE_ANSWERS,
  pruneQuestionnaireAnswers,
  removeChildrenAnswers,
  setAnswer as setAnswerIn,
  setRespondentField as setRespondentFieldIn,
  storedEntry,
  usableEntry,
} from "@/lib/questionnaireAnswers";
import { findQuestionnaire, QUESTIONNAIRES } from "@/lib/questionnaires";
import {
  defaultStore,
  type KeyValueStore,
  loadQuestionnaireAnswers,
  saveQuestionnaireAnswers,
} from "@/lib/storage";
import type {
  ChildId,
  EditableRespondentFieldKey,
  Questionnaire,
  QuestionnaireAnswer,
  QuestionnaireAnswersState,
  QuestionnaireEntry,
} from "@/types";

// 문진표 답 상태(2026-12-13). 저장은 키 하나 vaccination-app-questionnaires(검증된 JSON, src/lib/questionnaireAnswers.ts)이고,
// 화면은 이 Context의 함수만 쓰며 저장소를 직접 만지지 않는다.
// - 하이드레이션: 마운트 때 한 번 읽는다. 손상 값은 답 없음으로 읽고 덮어쓰지 않는다. 읽기 전에 사용자가 바꿨으면 늦게 온 읽기
//   결과로 덮어쓰지 않는다(ChildrenContext와 같은 규칙). LoadingGate가 isReady를 기다린다.
// - 아이를 지우면 그 아이의 답도 지운다: 아이 목록과 이 상태가 모두 준비된 뒤 목록에서 빠진 아이 id의 답을 정리한다(지울 것이 있을 때만
//   저장). 아이 목록이 빈 채로 준비되면(읽기 실패·손상일 수 있음) 하이드레이션 결과만으로는 답을 지우지 않는다(아래 effect 주석).
// - 답은 현재 서식과 대조한 값(usableEntry)만 내준다. 서식 버전이 바뀐 옛 답은 버리고, 다음에 답을 고칠 때 저장소에서도 정리된다.
// - 주민등록번호는 받는 함수 자체가 없다(setRespondentField는 입력 칸 어휘만 받는다).
// - 최신 상태는 ref로도 들고 있어 연달아 부른 함수가 직전 결과 위에서 계산한다.

export type QuestionnairesContextValue = {
  /** 아이 한 명의 문진표 하나에 대한 답(현재 서식과 대조한 값). 없거나 서식이 없으면 null */
  readonly answersFor: (
    childId: ChildId,
    formId: string
  ) => QuestionnaireEntry | null;
  /** 문항 하나의 답을 바꾼다. null이면 지운다 */
  readonly setAnswer: (
    childId: ChildId,
    formId: string,
    itemId: string,
    answer: QuestionnaireAnswer | null
  ) => void;
  /** 인적사항 입력 칸 하나를 바꾼다. 빈 문자열이면 지운다 */
  readonly setRespondentField: (
    childId: ChildId,
    formId: string,
    key: EditableRespondentFieldKey,
    value: string
  ) => void;
  /** 이 문진표의 답을 모두 지운다 */
  readonly clearForm: (childId: ChildId, formId: string) => void;
  readonly isReady: boolean;
};

const QuestionnairesContext = createContext<QuestionnairesContextValue | null>(
  null
);

/**
 * 현재 서식과 대조한 값을 저장된 답 객체·서식마다 한 번만 만든다. 저장된 답은 바뀔 때마다 새 객체라(불변),
 * 같은 답이면 같은 결과 객체가 나와 화면의 메모가 유지된다
 */
const usableCache = new WeakMap<
  QuestionnaireEntry,
  { readonly form: Questionnaire; readonly usable: QuestionnaireEntry | null }
>();

function cachedUsableEntry(
  form: Questionnaire,
  stored: QuestionnaireEntry
): QuestionnaireEntry | null {
  const cached = usableCache.get(stored);
  if (cached?.form === form) return cached.usable;
  const usable = usableEntry(form, stored);
  usableCache.set(stored, { form, usable });
  return usable;
}

export function QuestionnairesProvider(props: {
  children: ReactNode;
  /** 테스트용 저장소(기본 AsyncStorage). 모듈 상수여야 한다 */
  store?: KeyValueStore;
  /** 테스트용 서식 목록(기본 QUESTIONNAIRES). 모듈 상수여야 한다 */
  forms?: readonly Questionnaire[];
}): ReactElement {
  const store = props.store ?? defaultStore;
  const forms = props.forms ?? QUESTIONNAIRES;
  const { children, isReady: childrenReady } = useChildren();
  const getNow = useContext(ClockContext);
  const [state, setState] = useState<QuestionnaireAnswersState>(
    NO_QUESTIONNAIRE_ANSWERS
  );
  const [isReady, setIsReady] = useState(false);
  const stateRef = useRef<QuestionnaireAnswersState>(NO_QUESTIONNAIRE_ANSWERS);
  const touchedRef = useRef(false);
  const childIdsRef = useRef<readonly ChildId[]>([]);
  /** 답 정리가 마지막으로 본 아이 id 목록. null = 아직 못 봄(하이드레이션 결과를 볼 차례) */
  const knownChildIdsRef = useRef<readonly ChildId[] | null>(null);

  useEffect(() => {
    childIdsRef.current = children.map((child) => child.id);
  }, [children]);

  useEffect(() => {
    let active = true;
    void loadQuestionnaireAnswers(store).then((loaded) => {
      if (!active) return;
      if (!touchedRef.current) {
        stateRef.current = loaded;
        setState(loaded);
      }
      setIsReady(true);
    });
    return () => {
      active = false;
    };
  }, [store]);

  /** 새 상태를 반영하고 저장한다(답이 하나도 없으면 키를 지운다). 바뀐 것이 없으면 아무것도 하지 않는다 */
  const commit = useCallback(
    (next: QuestionnaireAnswersState) => {
      if (next === stateRef.current) return;
      touchedRef.current = true;
      stateRef.current = next;
      setState(next);
      void saveQuestionnaireAnswers(next, store);
    },
    [store]
  );

  // 지운 아이의 답 정리. 둘 다 준비된 뒤에만 본다(하이드레이션 전의 빈 아이 목록으로 답을 지우지 않게).
  // - 그 뒤로는 직전 목록에 있다가 빠진 아이(removeChild)의 답만 지운다.
  // - 처음(하이드레이션 결과)에는 아이 목록이 비어 있지 않을 때만 목록에 없는 아이의 답을 정리한다. 빈 목록은 "모두 지웠다"가 아니라
  //   아이 목록 읽기 실패·손상 값일 수 있다(ChildrenContext는 그때도 빈 목록으로 준비되고 아이 목록 키는 그대로 둔다, AC-18.4).
  //   그때 답을 지우면 다음 실행에 아이 목록이 돌아와도 답은 사라진다. 두 키를 나눈 목적(한쪽 손상이 다른 쪽을 지우지 않게)을 지킨다.
  //   마지막 아이를 지운 경우는 그 세션에서 아래 "빠진 아이" 규칙이 이미 정리한다.
  useEffect(() => {
    if (!isReady || !childrenReady) return;
    const ids = children.map((child) => child.id);
    const known = knownChildIdsRef.current;
    knownChildIdsRef.current = ids;
    if (known === null) {
      if (ids.length > 0) {
        commit(pruneQuestionnaireAnswers(stateRef.current, ids));
      }
      return;
    }
    commit(
      removeChildrenAnswers(
        stateRef.current,
        known.filter((id) => !ids.includes(id))
      )
    );
  }, [isReady, childrenReady, children, commit]);

  const answersFor = useCallback(
    (childId: ChildId, formId: string): QuestionnaireEntry | null => {
      const form = findQuestionnaire(formId, forms);
      const stored = storedEntry(state, childId, formId);
      if (form === null || stored === null) return null;
      return cachedUsableEntry(form, stored);
    },
    [state, forms]
  );

  /** 저장된 아이와 있는 서식일 때만 바꾼다 */
  const update = useCallback(
    (
      childId: ChildId,
      formId: string,
      change: (
        current: QuestionnaireAnswersState,
        form: Questionnaire
      ) => QuestionnaireAnswersState
    ) => {
      const form = findQuestionnaire(formId, forms);
      if (form === null || !childIdsRef.current.includes(childId)) return;
      commit(change(stateRef.current, form));
    },
    [forms, commit]
  );

  const setAnswer = useCallback(
    (
      childId: ChildId,
      formId: string,
      itemId: string,
      answer: QuestionnaireAnswer | null
    ) =>
      update(childId, formId, (current, form) =>
        setAnswerIn(current, childId, form, itemId, answer, toIsoDate(getNow()))
      ),
    [update, getNow]
  );

  const setRespondentField = useCallback(
    (
      childId: ChildId,
      formId: string,
      key: EditableRespondentFieldKey,
      value: string
    ) =>
      update(childId, formId, (current, form) =>
        setRespondentFieldIn(
          current,
          childId,
          form,
          key,
          value,
          toIsoDate(getNow())
        )
      ),
    [update, getNow]
  );

  const clearForm = useCallback(
    (childId: ChildId, formId: string) =>
      update(childId, formId, (current) =>
        clearFormIn(current, childId, formId)
      ),
    [update]
  );

  const contextValue = useMemo<QuestionnairesContextValue>(
    () => ({ answersFor, setAnswer, setRespondentField, clearForm, isReady }),
    [answersFor, setAnswer, setRespondentField, clearForm, isReady]
  );

  return (
    <QuestionnairesContext.Provider value={contextValue}>
      {props.children}
    </QuestionnairesContext.Provider>
  );
}

export function useQuestionnaires(): QuestionnairesContextValue {
  const context = useContext(QuestionnairesContext);
  if (context === null) {
    throw new Error(
      "useQuestionnaires는 QuestionnairesProvider 안에서만 쓸 수 있습니다"
    );
  }
  return context;
}
