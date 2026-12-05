import { ArrowRight } from "lucide-react-native";
import type { ReactElement } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { withPressFeedback } from "@/components/common/pressFeedback";
import { BabyMascot } from "@/components/common/BabyMascot";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { childBirthdateNote, childLabel } from "@/lib/children";
import { FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from "@/theme/tokens";
import type { Child, ChildId } from "@/types";

// 저장된 아이 목록(FR-16, U-26·U-27). v1.6까지의 "이전에 입력한 생년월일" 바로가기 하나를 아이별 바로가기로 바꿨다.
//   home-children: 제목(level 2 heading "저장된 아이") + 아이마다 child-shortcut 버튼
// 버튼 내용은 아이 이름표(이름이 있으면 이름, 없으면 생년월일) + (이름이 있으면) 그 아래 "생년월일: YYYY-MM-DD"(child-shortcut-birthdate)
// + 오른쪽 화살표다. 줄마다 되풀이되던 "일정 바로 보기" 글자는 화면에서 뺐다(U-37, 2026-11-29 모바일 가독성 리서치).
// 그 글자는 화살표의 대체 텍스트(child-shortcut-action, role="img" + aria-label)로 남는다. 그래서 버튼의 접근 이름은 그대로
// "{이름표} (생년월일: …) 일정 바로 보기"다: 보이는 글자가 먼저 순서대로 오고(WCAG 2.5.3) 동작이 뒤에 붙는다.
// 버튼에 aria-label을 직접 달지 않는다. 달면 웹에서 보이는 두 줄("서준" / "생년월일: …")이 이름의 일부여도 axe가 두 줄을 붙여 읽어
// label-content-name-mismatch로 본다(e2e/axe.spec.ts).
// 왼쪽 아바타는 흰 원 안의 아기 마스코트(장식, aria-hidden)다(2026-12-05 아기자기 UI, 그 전에는 Baby 아이콘).
// 누르면 그 아이를 선택하고 일정 화면으로 간다(onOpen). 색은 onPrimarySoft on primarySoft(CONTRAST_PAIRS 등록 쌍).

export type SavedChildrenProps = {
  readonly items: readonly Child[];
  readonly onOpen: (id: ChildId) => void;
};

export function SavedChildren({
  items,
  onOpen,
}: SavedChildrenProps): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();

  return (
    <View testID="home-children" style={styles.section}>
      <Text
        role="heading"
        aria-level={2}
        style={[styles.heading, { color: tokens.text }]}
      >
        {t("home.savedChildren")}
      </Text>
      {items.map((child) => {
        const label = childLabel(child);
        const birthdate = childBirthdateNote(child);
        const birthdateText =
          birthdate === null
            ? null
            : `${t("home.birthdateLabel")}: ${birthdate}`;
        return (
          <Pressable
            key={child.id}
            testID="child-shortcut"
            role="button"
            onPress={() => onOpen(child.id)}
            style={withPressFeedback([
              styles.item,
              { backgroundColor: tokens.primarySoft },
            ])}
          >
            <View style={[styles.avatar, { backgroundColor: tokens.surface }]}>
              <BabyMascot size={30} />
            </View>
            <View style={styles.labels}>
              <Text
                numberOfLines={1}
                style={[styles.label, { color: tokens.onPrimarySoft }]}
              >
                {label}
              </Text>
              {birthdateText === null ? null : (
                <Text
                  testID="child-shortcut-birthdate"
                  numberOfLines={2}
                  style={[styles.birthdate, { color: tokens.onPrimarySoft }]}
                >
                  {birthdateText}
                </Text>
              )}
            </View>
            <View
              testID="child-shortcut-action"
              role="img"
              aria-label={t("home.goToSchedule")}
            >
              <ArrowRight color={tokens.onPrimarySoft} size={20} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, marginBottom: SPACING.xl },
  heading: { fontSize: FONT_SIZE.md, fontWeight: "800" },
  item: {
    minHeight: MIN_TOUCH_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderRadius: RADIUS.lg,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  labels: { flex: 1, gap: SPACING.xs },
  label: { fontSize: FONT_SIZE.md, fontWeight: "700" },
  birthdate: { fontSize: FONT_SIZE.sm },
});
