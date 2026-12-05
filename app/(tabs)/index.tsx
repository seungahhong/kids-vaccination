import { useRouter } from "expo-router";
import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Sparkle } from "@/components/common/BabyMascot";
import { Screen } from "@/components/common/Screen";
import { VaccineCalendar } from "@/components/common/VaccineCalendar";
import { AddChildForm } from "@/components/home/AddChildForm";
import { SavedChildren } from "@/components/home/SavedChildren";
import { useChildren } from "@/contexts/ChildrenContext";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { requestTitleFocus } from "@/hooks/useScreenDocument";
import { FONT_SIZE, RADIUS, SPACING } from "@/theme/tokens";
import type { ChildId } from "@/types";

// 홈(FR-01·FR-02·FR-16, 설계서 §5.9): 제목(/부제) → (아이가 없으면) 아이 추가 폼 / (있으면) 저장된 아이 목록.
// 부제("생년월일을 입력하면 …")는 입력 안내라 아이가 없을 때만 보인다(home-subtitle, U-37 — 2026-11-29 모바일 가독성 리서치).
// 아이 추가는 처음에만 홈 화면에서 한다(U-30). 한 명이라도 저장되면 홈에서는 폼을 숨기고 저장된 아이 목록(SavedChildren)만 보이며,
// 더 추가하려면 헤더의 "아이 추가" 버튼(AppHeader)을 쓴다. 폼은 AddChildForm(생년월일 필수 → 이름 선택)이고, 제출하면 그 아이를
// 선택해 일정 화면으로 간다. 목록의 바로가기도 그 아이를 선택하고 일정 화면으로 간다.
// 저장은 ChildrenContext 함수만 쓴다(화면은 AsyncStorage를 직접 만지지 않는다, 설계서 §2.1 규칙 4).
// 본문은 스크롤한다: 짧은 화면(가로 모드·200% 확대)이나 큰 글꼴에서도 제출 버튼까지 닿아야 한다(리뷰 R1-02).
export default function HomeScreen(): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const { children, selectChild } = useChildren();
  const router = useRouter();
  const hasChildren = children.length > 0;

  // 제출 버튼이 사라지며 화면이 바뀌므로 일정 화면 제목으로 포커스를 옮기게 요청한다(웹, 리뷰 R4-03)
  const goToSchedule = () => {
    requestTitleFocus("screen-schedule");
    router.navigate("/schedule");
  };
  const openChild = (id: ChildId) => {
    selectChild(id);
    goToSchedule();
  };

  return (
    <Screen testID="screen-home" scroll>
      <View style={styles.hero}>
        <View style={styles.heroArt}>
          <View
            style={[styles.iconCircle, { backgroundColor: tokens.primarySoft }]}
          >
            <VaccineCalendar testID="home-hero-art" size={68} />
          </View>
          <Sparkle size={22} style={styles.sparkleTopRight} />
          <Sparkle size={14} tone="alt" style={styles.sparkleLeft} />
          <Sparkle size={12} style={styles.sparkleBottomRight} />
        </View>
        <Text role="heading" style={[styles.title, { color: tokens.text }]}>
          {t("home.title")}
        </Text>
        {hasChildren ? null : (
          <Text
            testID="home-subtitle"
            style={[styles.subtitle, { color: tokens.textSecondary }]}
          >
            {t("home.subtitle")}
          </Text>
        )}
      </View>
      {hasChildren ? (
        <SavedChildren items={children} onOpen={openChild} />
      ) : (
        <AddChildForm testID="home-add-child" onAdded={goToSchedule} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  // 그림 원 96 · 위아래 여백 lg(2026-12-05 모바일 검증 L-8: 112 · xl이었을 때 320×568에서 제출 버튼이 첫 화면 밖이었다)
  hero: { alignItems: "center", paddingVertical: SPACING.lg },
  // 달력 + 주사기 그림 원(장식, 2026-12-05 아기자기 UI. 예전 주사기 아이콘을 테마 색 그림으로 바꿈). 반짝이는 원 둘레에 절대 위치라 제목 위치를 밀지 않는다
  heroArt: { marginBottom: SPACING.lg },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: RADIUS.full,
    alignItems: "center",
    justifyContent: "center",
  },
  sparkleTopRight: { position: "absolute", top: -4, right: -14 },
  sparkleLeft: { position: "absolute", top: 34, left: -22 },
  sparkleBottomRight: { position: "absolute", bottom: 6, right: -18 },
  title: {
    fontSize: FONT_SIZE.xxl,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: FONT_SIZE.md,
    lineHeight: 25,
    textAlign: "center",
    marginTop: SPACING.md,
  },
});
