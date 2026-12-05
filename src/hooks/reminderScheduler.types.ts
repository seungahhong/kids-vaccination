import type { ReminderNotification } from "@/lib/reminders";

// 접종 알림 예약 어댑터의 공통 계약(2026-12-05). 네이티브(reminderScheduler.ts)는 expo-notifications로 기기 안에 로컬 알림을
// 예약하고, 웹(reminderScheduler.web.ts)은 알림을 지원하지 않는다(supported false, 모두 아무것도 하지 않음).
// 서버 푸시가 아니라 기기 로컬 알림이라 앱이 보내는 네트워크 요청은 여전히 0건이다.
// 두 구현이 이 타입을 따르므로 tsc가 웹 구현도 같은 계약으로 검사한다(useToggleKeys.types.ts와 같은 방식).

/** 알림 권한. undetermined는 "아직 묻지 않았거나 다시 물을 수 있음", unsupported는 웹처럼 알림이 없는 플랫폼 */
export type NotificationPermission =
  "granted" | "denied" | "undetermined" | "unsupported";

export type ReminderScheduler = {
  /** 이 플랫폼이 로컬 알림을 보낼 수 있는지 */
  readonly supported: boolean;
  readonly getPermission: () => Promise<NotificationPermission>;
  /** OS 권한 요청 창을 띄운다. channelName은 Android 알림 채널 이름이다(Android 13+는 채널이 있어야 창이 뜬다) */
  readonly requestPermission: (
    channelName: string
  ) => Promise<NotificationPermission>;
  /** 예약된 접종 알림을 모두 지우고 plan으로 다시 예약한다 */
  readonly replaceAll: (
    plan: readonly ReminderNotification[],
    channelName: string
  ) => Promise<void>;
};
