import {
  DEFAULT_REMINDER_SETTING,
  isReminderSetting,
} from "@/lib/reminderSetting";
import { reminderSettingCodec } from "@/lib/storage";

// 접종 알림 켜기·끄기 저장값(2026-12-05): "on" | "off" 원시 문자열, 없거나 손상되면 켜짐.
describe("접종 알림 저장값", () => {
  it("on·off만 유효하고 기본값은 on이다", () => {
    expect(isReminderSetting("on")).toBe(true);
    expect(isReminderSetting("off")).toBe(true);
    expect(isReminderSetting("true")).toBe(false);
    expect(isReminderSetting(undefined)).toBe(false);
    expect(DEFAULT_REMINDER_SETTING).toBe("on");
  });

  it("코덱은 손상 값을 null로 읽고 그대로 쓴다", () => {
    expect(reminderSettingCodec.decode("off")).toBe("off");
    expect(reminderSettingCodec.decode("yes")).toBeNull();
    expect(reminderSettingCodec.encode("on")).toBe("on");
  });
});
