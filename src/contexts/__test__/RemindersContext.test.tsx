import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import type { ReactNode } from "react";

import { ChildrenProvider } from "@/contexts/ChildrenContext";
import { I18nProvider } from "@/contexts/I18nContext";
import { RemindersProvider, useReminders } from "@/contexts/RemindersContext";
import type {
  NotificationPermission,
  ReminderScheduler,
} from "@/hooks/reminderScheduler.types";
import { ClockContext } from "@/hooks/useToday";
import { LEGACY_CHILD_ID, isChildId } from "@/lib/children";
import { startOfDay, toIsoDate } from "@/lib/date";
import { planReminders, type ReminderNotification } from "@/lib/reminders";
import { STORAGE_KEYS } from "@/lib/storage";
import { SCHEDULE_ENTRIES } from "@/lib/vaccinationData";
import type { Child } from "@/types";
import {
  day,
  FIXED_NOW,
  restoreDefaultImplementationAfterEach,
  seedStorage,
  spyAppState,
} from "../../../test-utils/render";

// 접종·검진 알림 Provider(2026-12-05, 2026-12-10 검진 추가): 계획(planReminders, 접종 + 검진 SCHEDULE_ENTRIES)을 기기 예약(ReminderScheduler)과 맞춘다. 예약 어댑터는 가짜로 주입한다.
// 생년월일은 예전 키(vaccination-app-birthdate)로 시드하면 아이 1명으로 열린다(ChildrenContext 이전 규칙).

restoreDefaultImplementationAfterEach(jest.mocked(AppState.addEventListener));

const getPermission = jest.fn<Promise<NotificationPermission>, []>();
const requestPermission = jest.fn<Promise<NotificationPermission>, [string]>();
const replaceAll = jest.fn<
  Promise<void>,
  [readonly ReminderNotification[], string]
>();

const SCHEDULER: ReminderScheduler = {
  supported: true,
  getPermission,
  requestPermission,
  replaceAll,
};
const UNSUPPORTED: ReminderScheduler = { ...SCHEDULER, supported: false };

const getNow = () => FIXED_NOW;

/** 예전 생년월일 키를 옮긴 아이 1명(id c1)과 같은 값 */
function legacyChild(birthdate: string): Child {
  if (!isChildId(LEGACY_CHILD_ID)) throw new Error("LEGACY_CHILD_ID 형식");
  return {
    id: LEGACY_CHILD_ID,
    birthdate: toIsoDate(day(birthdate)),
    completed: [],
  };
}

function wrapperWith(scheduler: ReminderScheduler) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ClockContext.Provider value={getNow}>
        <I18nProvider>
          <ChildrenProvider>
            <RemindersProvider scheduler={scheduler}>
              {children}
            </RemindersProvider>
          </ChildrenProvider>
        </I18nProvider>
      </ClockContext.Provider>
    );
  };
}

async function renderReminders(scheduler: ReminderScheduler = SCHEDULER) {
  const rendered = await renderHook(() => useReminders(), {
    wrapper: wrapperWith(scheduler),
  });
  await waitFor(() => expect(rendered.result.current.isReady).toBe(true));
  return rendered;
}

/** 마지막으로 예약한 계획의 알리는 날 목록 */
function lastScheduledDays(): string[] {
  const plan = replaceAll.mock.calls.at(-1)?.[0] ?? [];
  return plan.map((reminder) => reminder.day);
}

beforeEach(() => {
  getPermission.mockReset().mockResolvedValue("undetermined");
  requestPermission.mockReset().mockResolvedValue("granted");
  replaceAll.mockReset().mockResolvedValue(undefined);
});

describe("RemindersProvider 동기화", () => {
  it("아이가 있고 기본(켜짐)이면 권한을 한 번 묻고, 허용되면 그 아이의 알림을 예약한다(채널 이름은 언어별 문구)", async () => {
    await seedStorage({ [STORAGE_KEYS.birthdate]: "2026-04-30" });
    const { result } = await renderReminders();

    await waitFor(() => expect(result.current.permission).toBe("granted"));
    await waitFor(() => expect(replaceAll).toHaveBeenCalled());
    expect(result.current.enabled).toBe(true);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(requestPermission).toHaveBeenCalledWith("접종·검진 알림");
    const expected = planReminders(
      [legacyChild("2026-04-30")],
      SCHEDULE_ENTRIES,
      "ko",
      FIXED_NOW
    ).map((reminder) => reminder.day);
    expect(lastScheduledDays()).toEqual(expected);
    expect(replaceAll.mock.calls.at(-1)?.[1]).toBe("접종·검진 알림");
  });

  it("아이가 없으면 권한을 묻지 않고 예약을 비운다", async () => {
    const { result } = await renderReminders();

    await waitFor(() => expect(replaceAll).toHaveBeenCalled());
    expect(requestPermission).not.toHaveBeenCalled();
    expect(lastScheduledDays()).toEqual([]);
    expect(result.current.permission).toBe("undetermined");
  });

  it("권한이 거부돼 있으면(다시 물을 수 없음) 묻지 않고 예약을 비우며 permission이 denied다", async () => {
    getPermission.mockResolvedValue("denied");
    await seedStorage({ [STORAGE_KEYS.birthdate]: "2026-04-30" });
    const { result } = await renderReminders();

    await waitFor(() => expect(result.current.permission).toBe("denied"));
    await waitFor(() => expect(replaceAll).toHaveBeenCalled());
    expect(requestPermission).not.toHaveBeenCalled();
    expect(lastScheduledDays()).toEqual([]);
  });

  it("저장값이 off면 꺼짐이고 묻지 않고 예약을 비운다", async () => {
    await seedStorage({
      [STORAGE_KEYS.birthdate]: "2026-04-30",
      [STORAGE_KEYS.reminders]: "off",
    });
    const { result } = await renderReminders();

    await waitFor(() => expect(replaceAll).toHaveBeenCalled());
    expect(result.current.enabled).toBe(false);
    expect(requestPermission).not.toHaveBeenCalled();
    expect(lastScheduledDays()).toEqual([]);
  });

  it("끄면 off를 저장하고 예약을 비우며, 다시 켜면 권한을 다시 묻고 예약한다", async () => {
    await seedStorage({ [STORAGE_KEYS.birthdate]: "2026-04-30" });
    const { result } = await renderReminders();
    await waitFor(() => expect(result.current.permission).toBe("granted"));

    getPermission.mockResolvedValue("undetermined");
    await act(async () => result.current.setEnabled(false));
    await waitFor(() => expect(lastScheduledDays()).toEqual([]));
    await waitFor(async () =>
      expect(await AsyncStorage.getItem(STORAGE_KEYS.reminders)).toBe("off")
    );
    expect(result.current.enabled).toBe(false);

    await act(async () => result.current.setEnabled(true));
    await waitFor(() => expect(requestPermission).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(lastScheduledDays().length).toBeGreaterThan(0));
    expect(await AsyncStorage.getItem(STORAGE_KEYS.reminders)).toBe("on");
  });

  it("오늘 알릴 시각(9시)이 이미 지난 알림은 예약하지 않는다(계획은 자정 기준이라 들어 있다)", async () => {
    getPermission.mockResolvedValue("granted");
    // 생년월일 2026-10-18 → 1개월 접종 시작일 2026-11-18 → 알림 2026-10-18 9시 < 지금(15시)
    await seedStorage({ [STORAGE_KEYS.birthdate]: "2026-10-18" });
    const midnightPlan = planReminders(
      [legacyChild("2026-10-18")],
      SCHEDULE_ENTRIES,
      "ko",
      startOfDay(FIXED_NOW)
    ).map((reminder) => reminder.day);
    expect(midnightPlan).toContain("2026-10-18");

    await renderReminders();

    await waitFor(() => expect(lastScheduledDays().length).toBeGreaterThan(0));
    expect(lastScheduledDays()).not.toContain("2026-10-18");
    expect(lastScheduledDays()).toEqual(
      midnightPlan.filter((day) => day !== "2026-10-18")
    );
    // 검진도 알린다: 학생 건강검진(초등학교 1학년) 2033-03-01 ~ 2034-02-28의 한 달 전
    expect(lastScheduledDays()).toEqual(
      expect.arrayContaining(["2033-02-01", "2034-01-28"])
    );
  });

  it("앱이 다시 앞으로 오면(active) 권한을 다시 읽고 다시 맞춘다", async () => {
    const appState = spyAppState();
    getPermission.mockResolvedValue("granted");
    await seedStorage({ [STORAGE_KEYS.birthdate]: "2026-04-30" });
    const { result } = await renderReminders();
    await waitFor(() => expect(replaceAll).toHaveBeenCalledTimes(1));

    getPermission.mockResolvedValue("denied");
    await appState.emit("background");
    await appState.emit("active");

    await waitFor(() => expect(result.current.permission).toBe("denied"));
    await waitFor(() => expect(replaceAll).toHaveBeenCalledTimes(2));
    expect(lastScheduledDays()).toEqual([]);
  });

  it("예약이 실패하면 경고만 남기고, 다음 맞추기는 계속된다", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    getPermission.mockResolvedValue("granted");
    replaceAll.mockRejectedValueOnce(new Error("boom"));
    await seedStorage({ [STORAGE_KEYS.birthdate]: "2026-04-30" });
    const { result } = await renderReminders();

    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith("[reminders]", expect.any(Error))
    );
    await act(async () => result.current.setEnabled(false));
    await waitFor(() => expect(replaceAll).toHaveBeenCalledTimes(2));
  });

  it("알림이 없는 플랫폼(웹)이면 supported false, permission unsupported이고 어댑터를 부르지 않는다", async () => {
    await seedStorage({ [STORAGE_KEYS.birthdate]: "2026-04-30" });
    const { result } = await renderReminders(UNSUPPORTED);

    expect(result.current.supported).toBe(false);
    expect(result.current.permission).toBe("unsupported");
    expect(getPermission).not.toHaveBeenCalled();
    expect(replaceAll).not.toHaveBeenCalled();
  });

  it("Provider 밖에서 쓰면 오류다", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await expect(renderHook(() => useReminders())).rejects.toThrow(
      "useReminders는 RemindersProvider 안에서만 쓸 수 있습니다"
    );
  });
});
