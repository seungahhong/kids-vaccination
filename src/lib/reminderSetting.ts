// 접종 알림 켜기·끄기 저장값(2026-12-05 사용자 결정: 설정 스위치, 기본 켜짐). 테마·언어처럼 원시 문자열이다.

export type ReminderSetting = "on" | "off";

/** 저장값이 없거나 손상됐으면 켜짐이다 */
export const DEFAULT_REMINDER_SETTING: ReminderSetting = "on";

export function isReminderSetting(value: unknown): value is ReminderSetting {
  return value === "on" || value === "off";
}
