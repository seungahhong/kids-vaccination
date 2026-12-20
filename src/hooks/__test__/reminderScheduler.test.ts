import * as Notifications from "expo-notifications";
import { IosAuthorizationStatus } from "expo-notifications";

import {
  REMINDER_CHANNEL_ID,
  reminderScheduler,
} from "@/hooks/reminderScheduler";
import { reminderScheduler as webScheduler } from "@/hooks/reminderScheduler.web";
import { toIsoDate } from "@/lib/date";
import type { ReminderNotification } from "@/lib/reminders";

// 접종 알림 예약 어댑터(2026-12-05). 네이티브는 expo-notifications(수동 mock, src/mocks/expo-notifications.ts)로,
// 웹 구현은 경로에 .web을 붙여 직접 불러 검증한다(useToggleKeys.test.tsx와 같은 방식).

const mocked = jest.mocked(Notifications);

function permission(
  overrides: Partial<Notifications.NotificationPermissionsStatus>
): Notifications.NotificationPermissionsStatus {
  return {
    status: Notifications.PermissionStatus.UNDETERMINED,
    granted: false,
    canAskAgain: true,
    expires: "never",
    ...overrides,
  };
}

function reminder(dayText: string, title: string): ReminderNotification {
  const [y, m, d] = dayText.split("-").map(Number);
  const fireAt = new Date(y ?? 0, (m ?? 1) - 1, d ?? 1, 9);
  return {
    day: toIsoDate(fireAt),
    fireAt,
    title,
    body: `${title} 본문`,
    entries: [],
  };
}

describe("reminderScheduler(네이티브) 권한", () => {
  it("허용이면 granted, iOS 임시 허용도 granted다", async () => {
    mocked.getPermissionsAsync.mockResolvedValueOnce(
      permission({ granted: true })
    );
    await expect(reminderScheduler.getPermission()).resolves.toBe("granted");

    mocked.getPermissionsAsync.mockResolvedValueOnce(
      permission({
        ios: {
          status: IosAuthorizationStatus.PROVISIONAL,
        } as Notifications.NotificationPermissionsStatus["ios"],
      })
    );
    await expect(reminderScheduler.getPermission()).resolves.toBe("granted");
  });

  it("허용되지 않았어도 다시 물을 수 있으면 undetermined, 물을 수 없으면 denied다", async () => {
    mocked.getPermissionsAsync.mockResolvedValueOnce(
      permission({ canAskAgain: true })
    );
    await expect(reminderScheduler.getPermission()).resolves.toBe(
      "undetermined"
    );

    mocked.getPermissionsAsync.mockResolvedValueOnce(
      permission({ canAskAgain: false })
    );
    await expect(reminderScheduler.getPermission()).resolves.toBe("denied");
  });

  it("권한을 요청하기 전에 Android 알림 채널을 만든다(Android 13+는 채널이 있어야 요청 창이 뜬다)", async () => {
    await expect(
      reminderScheduler.requestPermission("접종·검진 알림")
    ).resolves.toBe("granted");

    expect(mocked.setNotificationChannelAsync).toHaveBeenCalledWith(
      REMINDER_CHANNEL_ID,
      expect.objectContaining({ name: "접종·검진 알림" })
    );
    expect(
      mocked.setNotificationChannelAsync.mock.invocationCallOrder[0]
    ).toBeLessThan(
      mocked.requestPermissionsAsync.mock.invocationCallOrder[0] ?? 0
    );
  });
});

describe("reminderScheduler(네이티브) 예약", () => {
  it("예약을 모두 지운 뒤 계획의 알림을 날짜 트리거로 예약하고, 식별자는 reminder-{알리는 날}이다", async () => {
    const plan = [
      reminder("2026-11-01", "예방접종 알림"),
      reminder("2027-01-01", "예방접종 알림 2건"),
    ];

    await reminderScheduler.replaceAll(plan, "접종·검진 알림");

    // 앱을 보고 있는 동안 온 알림도 배너·알림 목록에 보이고 소리·배지는 없다
    const handler = mocked.setNotificationHandler.mock.calls[0]?.[0];
    await expect(
      handler?.handleNotification({} as Notifications.Notification)
    ).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
    expect(
      mocked.cancelAllScheduledNotificationsAsync.mock.invocationCallOrder[0]
    ).toBeLessThan(
      mocked.scheduleNotificationAsync.mock.invocationCallOrder[0] ?? 0
    );
    expect(mocked.scheduleNotificationAsync.mock.calls).toEqual([
      [
        {
          identifier: "reminder-2026-11-01",
          content: {
            title: "예방접종 알림",
            body: "예방접종 알림 본문",
            data: { day: "2026-11-01" },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: plan[0]?.fireAt,
            channelId: REMINDER_CHANNEL_ID,
          },
        },
      ],
      [
        expect.objectContaining({
          identifier: "reminder-2027-01-01",
        }),
      ],
    ]);
  });

  it("빈 계획이면 지우기만 한다", async () => {
    await reminderScheduler.replaceAll([], "접종·검진 알림");

    expect(mocked.cancelAllScheduledNotificationsAsync).toHaveBeenCalledTimes(
      1
    );
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});

describe("reminderScheduler(웹)", () => {
  it("알림을 지원하지 않는다: supported false, 권한은 unsupported, 예약은 아무것도 하지 않는다", async () => {
    expect(webScheduler.supported).toBe(false);
    await expect(webScheduler.getPermission()).resolves.toBe("unsupported");
    await expect(webScheduler.requestPermission("x")).resolves.toBe(
      "unsupported"
    );
    await expect(
      webScheduler.replaceAll([reminder("2026-11-01", "t")], "x")
    ).resolves.toBeUndefined();
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});
