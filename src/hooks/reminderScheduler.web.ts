import type { ReminderScheduler } from "@/hooks/reminderScheduler.types";

// 웹: 알림을 보내지 않는다(설정 화면에서도 접종 알림 섹션을 숨긴다). 계약은 reminderScheduler.types.ts.

export const reminderScheduler: ReminderScheduler = {
  supported: false,
  getPermission: () => Promise.resolve("unsupported"),
  requestPermission: () => Promise.resolve("unsupported"),
  replaceAll: () => Promise.resolve(),
};
