import type { ReactElement } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { withPressFeedback } from "@/components/common/pressFeedback";
import { useI18n } from "@/contexts/I18nContext";
import { useReminders } from "@/contexts/RemindersContext";
import { useTheme } from "@/contexts/ThemeContext";
import { FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from "@/theme/tokens";

// 설정 화면 "접종 알림" 섹션의 본문(2026-12-05 사용자 결정). 웹은 알림이 없어 설정 화면이 이 섹션을 그리지 않는다.
// 줄 전체가 스위치(role="switch", aria-checked, testID reminders-toggle)이고 이름은 보이는 글자 settings.remindersToggle이다.
// 오른쪽 트랙·손잡이는 장식이다(aria-hidden). 켜짐은 primary 트랙, 꺼짐은 inputBorder 트랙(surface 대비 3:1 이상, 비텍스트 대비).
// 그 아래 안내(reminders-hint)는 언제 무엇을 알리는지, 권한이 거부됐으면(reminders-denied) 기기 설정에서 허용하라는 줄이다.
// 글자색: 이름 text on surface, 안내 textSecondary on surface, 거부 안내 danger on surface(모두 CONTRAST_PAIRS 등록 쌍).
export function RemindersSection(): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const { enabled, setEnabled, permission } = useReminders();

  return (
    <View style={styles.container}>
      <Pressable
        testID="reminders-toggle"
        role="switch"
        aria-checked={enabled}
        onPress={() => setEnabled(!enabled)}
        style={withPressFeedback(styles.row)}
      >
        <Text style={[styles.label, { color: tokens.text }]}>
          {t("settings.remindersToggle")}
        </Text>
        <View
          aria-hidden
          style={[
            styles.track,
            { backgroundColor: enabled ? tokens.primary : tokens.inputBorder },
            enabled ? styles.trackOn : null,
          ]}
        >
          <View style={[styles.thumb, { backgroundColor: tokens.surface }]} />
        </View>
      </Pressable>
      <Text
        testID="reminders-hint"
        style={[styles.hint, { color: tokens.textSecondary }]}
      >
        {t("settings.remindersHint")}
      </Text>
      {enabled && permission === "denied" ? (
        <Text
          testID="reminders-denied"
          style={[styles.hint, { color: tokens.danger }]}
        >
          {t("settings.remindersDenied")}
        </Text>
      ) : null}
    </View>
  );
}

const TRACK_WIDTH = 52;
const TRACK_HEIGHT = 32;
const THUMB_SIZE = 26;

const styles = StyleSheet.create({
  container: { gap: SPACING.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    minHeight: MIN_TOUCH_TARGET,
  },
  label: { flex: 1, fontSize: FONT_SIZE.md, lineHeight: 24, fontWeight: "600" },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: RADIUS.full,
    padding: (TRACK_HEIGHT - THUMB_SIZE) / 2,
    justifyContent: "center",
    alignItems: "flex-start",
  },
  trackOn: { alignItems: "flex-end" },
  thumb: { width: THUMB_SIZE, height: THUMB_SIZE, borderRadius: RADIUS.full },
  hint: { fontSize: FONT_SIZE.sm, lineHeight: 23 },
});
