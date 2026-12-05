import {
  AndroidImportance,
  cancelAllScheduledNotificationsAsync,
  getPermissionsAsync,
  IosAuthorizationStatus,
  type NotificationPermissionsStatus,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  SchedulableTriggerInputTypes,
  setNotificationChannelAsync,
  setNotificationHandler,
} from "expo-notifications";

import type {
  NotificationPermission,
  ReminderScheduler,
} from "@/hooks/reminderScheduler.types";

// 네이티브: expo-notifications 로컬 알림(계약은 reminderScheduler.types.ts). 알림은 날짜 트리거(DATE)라 앱이 꺼져 있어도 OS가 보낸다.
// - 앱을 보고 있는 동안 온 알림도 배너로 보여 준다(setNotificationHandler, 처음 쓸 때 한 번).
// - Android는 알림 채널 REMINDER_CHANNEL_ID를 만들어 쓴다. setNotificationChannelAsync는 iOS에서 아무것도 하지 않는다.
// - 권한: 허용(iOS 임시 허용 포함)이면 granted, 거부됐어도 다시 물을 수 있으면(Android) undetermined, 아니면 denied.

export const REMINDER_CHANNEL_ID = "vaccination-reminders";
/** 접종 알림 식별자 접두어. 같은 날 알림은 하나라 `${접두어}${알리는 날}`이다 */
export const REMINDER_ID_PREFIX = "reminder-";

let handlerReady = false;

function ensureHandler(): void {
  if (handlerReady) return;
  handlerReady = true;
  setNotificationHandler({
    handleNotification: () =>
      Promise.resolve({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
  });
}

async function ensureChannel(channelName: string): Promise<void> {
  await setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
    name: channelName,
    importance: AndroidImportance.DEFAULT,
  });
}

function toPermission(
  status: NotificationPermissionsStatus
): NotificationPermission {
  if (
    status.granted ||
    status.ios?.status === IosAuthorizationStatus.PROVISIONAL
  ) {
    return "granted";
  }
  return status.canAskAgain ? "undetermined" : "denied";
}

export const reminderScheduler: ReminderScheduler = {
  supported: true,
  getPermission: async () => toPermission(await getPermissionsAsync()),
  requestPermission: async (channelName) => {
    await ensureChannel(channelName);
    return toPermission(await requestPermissionsAsync());
  },
  replaceAll: async (plan, channelName) => {
    ensureHandler();
    await ensureChannel(channelName);
    await cancelAllScheduledNotificationsAsync();
    for (const reminder of plan) {
      await scheduleNotificationAsync({
        identifier: `${REMINDER_ID_PREFIX}${reminder.day}`,
        content: {
          title: reminder.title,
          body: reminder.body,
          data: { day: reminder.day },
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: reminder.fireAt,
          channelId: REMINDER_CHANNEL_ID,
        },
      });
    }
  },
};
