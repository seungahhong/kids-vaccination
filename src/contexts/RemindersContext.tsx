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
import { AppState } from "react-native";

import { useChildren } from "@/contexts/ChildrenContext";
import { useI18n } from "@/contexts/I18nContext";
import { reminderScheduler } from "@/hooks/reminderScheduler";
import type {
  NotificationPermission,
  ReminderScheduler,
} from "@/hooks/reminderScheduler.types";
import { usePersistentState } from "@/hooks/usePersistentState";
import { ClockContext, useToday } from "@/hooks/useToday";
import { isoDateToDate, toIsoDate } from "@/lib/date";
import { DEFAULT_REMINDER_SETTING } from "@/lib/reminderSetting";
import { planReminders } from "@/lib/reminders";
import { reminderSettingCodec, STORAGE_KEYS } from "@/lib/storage";
import { SCHEDULE_ENTRIES } from "@/lib/vaccinationData";

// 접종·검진 알림(2026-12-05 사용자 결정, 2026-12-10 검진 추가): 저장된 아이 전원의 접종·검진 시작일·종료일 한 달 전 오전 9시에 기기 로컬 알림을 보낸다.
// 무엇을 언제 알릴지는 src/lib/reminders.ts(planReminders)가 정하고, 이 Provider는 그 계획을 기기 예약과 맞춘다.
// - 설정 스위치(기본 켜짐, 저장값 vaccination-app-reminders "on" | "off")가 꺼져 있으면 예약을 모두 지운다.
// - 아이·완료 체크·언어·날짜·스위치가 바뀌거나 앱이 다시 앞으로 오면(AppState active: OS 설정에서 권한을 바꿨을 수 있음) 다시 맞춘다.
//   예약은 늘 "모두 지우고 다시"라 체크한 접종·지운 아이의 알림이 남지 않는다. 맞추기는 한 줄로 세워 서로 겹치지 않게 한다.
// - 권한은 알릴 것이 생겼을 때(보통 아이를 처음 추가할 때) 한 번 묻는다. 스위치를 다시 켜면 다시 묻는다(OS가 허용할 때만 창이 뜬다).
// - 알릴 시각이 이미 지난 알림은 예약 직전에 실제 시각으로 한 번 더 거른다(계획은 같은 날에는 다시 계산하지 않도록 자정 기준이다).
// - 웹은 알림이 없다(scheduler.supported false). 설정 화면도 섹션을 숨긴다.

export type RemindersContextValue = {
  /** 이 플랫폼이 알림을 보낼 수 있는지(웹 false) */
  readonly supported: boolean;
  readonly enabled: boolean;
  readonly setEnabled: (next: boolean) => void;
  readonly permission: NotificationPermission;
  readonly isReady: boolean;
};

const RemindersContext = createContext<RemindersContextValue | null>(null);

function reportReminderError(error: unknown): void {
  if (__DEV__) {
    console.warn("[reminders]", error);
  }
}

export function RemindersProvider(props: {
  children: ReactNode;
  /** 테스트용 예약 어댑터(기본은 플랫폼 구현). 모듈 상수여야 한다 */
  scheduler?: ReminderScheduler;
}): ReactElement {
  const scheduler = props.scheduler ?? reminderScheduler;
  const { value, isReady, setValue } = usePersistentState(
    STORAGE_KEYS.reminders,
    reminderSettingCodec
  );
  const enabled = (value ?? DEFAULT_REMINDER_SETTING) === "on";
  const { children, isReady: childrenReady } = useChildren();
  const { t, locale, isReady: localeReady } = useI18n();
  const getNow = useContext(ClockContext);
  const todayKey = toIsoDate(useToday());
  const [permission, setPermission] = useState<NotificationPermission>(
    scheduler.supported ? "undetermined" : "unsupported"
  );
  const [resumeCount, setResumeCount] = useState(0);
  /** 이번에 권한을 물어도 되는지. 한 번 물으면 스위치를 다시 켤 때까지 묻지 않는다 */
  const mayAskRef = useRef(true);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const ready = isReady && childrenReady && localeReady;
  const channelName = t("reminders.channelName");
  const plan = useMemo(
    () =>
      enabled
        ? planReminders(
            children,
            SCHEDULE_ENTRIES,
            locale,
            isoDateToDate(todayKey)
          )
        : [],
    [enabled, children, locale, todayKey]
  );

  useEffect(() => {
    if (!scheduler.supported) return undefined;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setResumeCount((count) => count + 1);
    });
    return () => subscription.remove();
  }, [scheduler]);

  useEffect(() => {
    if (!ready || !scheduler.supported) return undefined;
    let stale = false;
    const sync = async (): Promise<void> => {
      if (stale) return;
      let next = await scheduler.getPermission();
      if (next === "undetermined" && plan.length > 0 && mayAskRef.current) {
        mayAskRef.current = false;
        next = await scheduler.requestPermission(channelName);
      }
      if (stale) return;
      setPermission(next);
      const now = getNow().getTime();
      await scheduler.replaceAll(
        next === "granted"
          ? plan.filter((reminder) => reminder.fireAt.getTime() > now)
          : [],
        channelName
      );
    };
    queueRef.current = queueRef.current.then(sync).catch(reportReminderError);
    return () => {
      stale = true;
    };
  }, [ready, scheduler, plan, channelName, getNow, resumeCount]);

  const setEnabled = useCallback(
    (next: boolean) => {
      if (next) mayAskRef.current = true;
      setValue(next ? "on" : "off");
    },
    [setValue]
  );

  const contextValue = useMemo<RemindersContextValue>(
    () => ({
      supported: scheduler.supported,
      enabled,
      setEnabled,
      permission,
      isReady,
    }),
    [scheduler.supported, enabled, setEnabled, permission, isReady]
  );

  return (
    <RemindersContext.Provider value={contextValue}>
      {props.children}
    </RemindersContext.Provider>
  );
}

export function useReminders(): RemindersContextValue {
  const context = useContext(RemindersContext);
  if (context === null) {
    throw new Error("useReminders는 RemindersProvider 안에서만 쓸 수 있습니다");
  }
  return context;
}
