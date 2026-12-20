import { Tabs } from "expo-router/js-tabs";
import {
  House,
  type LucideIcon,
  Settings,
  Stethoscope,
  Syringe,
} from "lucide-react-native";
import type { ReactElement } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SoonBadge } from "@/components/common/SoonBadge";
import { soonTabLabel } from "@/components/common/soonTabLabel";
import { useSoonCounts } from "@/components/schedule/useSoonCounts";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { formatMessage } from "@/i18n/translate";
import type { TranslationKey } from "@/i18n/types";
import { totalSoon } from "@/lib/schedule";
import { FONT_SIZE } from "@/theme/tokens";

// 하단 탭(FR-11, 설계서 §2.2): SDK 58은 선언되지 않은 화면을 렌더하지 않으므로 Tabs.Screen 4개를 TABS 순서대로 명시한다.
// 2026-12-13 사용자 결정: 일정 탭을 접종(/schedule, 주사기)·검진(/checkups, 청진기) 탭으로 나눴다(홈·접종·검진·설정).
// 두 탭의 아이콘 오른쪽 위에는 저장된 아이 전체의 "곧 접종"·"곧 검진"(완료 체크하지 않은 것) 건수 배지(tab-soon-badge-{탭})가 있고,
// 접근 이름은 "접종, 곧 2건"이다(배지 숫자는 접근성 트리에서 숨김, SoonBadge. 이름을 만드는 방법은 플랫폼마다 달라 soonTabLabel이 맡는다). 0건이면 배지도 접근 이름 덧붙임도 없다.
// 문진표 화면(questionnaire, 2026-12-13)은 탭 그룹 안의 숨은 화면이다: 탭 바 버튼을 그리지 않아(tabBarButton null, 칸도 display none)
// 탭은 그대로 4개이고, 검진 카드의 "문진표 작성" 버튼으로만 연다. 탭 그룹 안에 두어 다른 탭처럼 헤더(AppHeader)·하단 탭 바·화면 유지
// 규칙을 그대로 따른다. href null은 쓰지 않는다: SDK 58에서 href null은 화면을 hidden으로 만들어 그 경로로 가면 첫 탭으로 돌려보낸다(실측).
// 헤더는 끄고 제목은 각 화면 본문의 role="heading"이 맡는다(비평 C-16).
// 웹은 role="tab" + aria-selected, 네이티브는 role button + selected 상태로 렌더되고 접근 이름은 tabBarAccessibilityLabel이다(R-10).
// 활성 탭은 아이콘 선과 라벨 색(tabActive)으로만 표시한다. 알약 배경은 넣었다가 사용자 결정으로 뺐다(2026-12-05).
// 활성·비활성 라벨 색과 탭 바 배경은 토큰(tabActive/tabInactive on surface, CONTRAST_PAIRS 등록 쌍)이다.
// 크기(2026-12-05 모바일 검증 T-1·B-2·L-5): 기본 탭 바는 높이 49 · 라벨 10pt였고, 라벨 상자가 10px이라 글자 아래가 잘렸다.
// 라벨 13/17(Material 3 labelMedium 12보다 한 단계 크게, 사용자 결정), 아이콘 24, 바 높이 TAB_BAR_HEIGHT + 아래 inset이다. 높이를 직접 주면
// 기본값 계산이 inset을 더하지 않으므로 useSafeAreaInsets의 bottom을 직접 더한다(아래 padding은 탭 바가 여전히 inset만큼 준다).
const TABS = [
  { name: "index", labelKey: "common.home", Icon: House },
  { name: "schedule", labelKey: "common.vaccinations", Icon: Syringe },
  { name: "checkups", labelKey: "common.checkups", Icon: Stethoscope },
  { name: "settings", labelKey: "common.settings", Icon: Settings },
] as const satisfies readonly {
  name: string;
  labelKey: TranslationKey;
  Icon: LucideIcon;
}[];

export default function TabsLayout(): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const soonCounts = useSoonCounts();
  /** 탭 이름 → 배지 수(접종·검진 탭만) */
  const badgeCounts: Readonly<Record<string, number>> = {
    schedule: totalSoon(soonCounts, "vaccination"),
    checkups: totalSoon(soonCounts, "checkup"),
  };

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: tokens.tabActive,
        tabBarInactiveTintColor: tokens.tabInactive,
        // 선택된 탭에도 배경을 칠하지 않는다(사용자 결정). 탭 바 구현의 기본값도 투명이지만 material 변형·사이드바처럼
        // 기본값이 색을 칠하는 경우가 있어 명시해 둔다
        tabBarActiveBackgroundColor: "transparent",
        tabBarInactiveBackgroundColor: "transparent",
        tabBarStyle: {
          height: TAB_BAR_HEIGHT + insets.bottom,
          backgroundColor: tokens.surface,
          borderTopColor: tokens.border,
        },
        tabBarLabelStyle: styles.tabLabel,
        tabBarItemStyle: styles.tabItem,
      }}
    >
      {TABS.map(({ name, labelKey, Icon }) => {
        const soon = badgeCounts[name] ?? 0;
        return (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title: t(labelKey),
              ...(soon > 0
                ? soonTabLabel({
                    label: t(labelKey),
                    spokenName: formatMessage(t("common.soonCount"), {
                      name: t(labelKey),
                      count: soon,
                    }),
                  })
                : { tabBarAccessibilityLabel: t(labelKey) }),
              tabBarIcon: ({ color }) => (
                <View style={styles.iconWrap}>
                  <Icon color={color} size={TAB_ICON_SIZE} />
                  <View style={styles.badgeSpot}>
                    <SoonBadge testID={`tab-soon-badge-${name}`} count={soon} />
                  </View>
                </View>
              ),
            }}
          />
        );
      })}
      <Tabs.Screen
        name="questionnaire"
        options={{
          title: t("questionnaire.screenName"),
          tabBarButton: () => null,
          tabBarItemStyle: styles.hiddenTab,
        }}
      />
    </Tabs>
  );
}

/** 탭 바 높이(아래 inset 제외, pt). Material 3 내비게이션 바(80)보다 낮게, 기본값 49보다 넉넉하게 */
const TAB_BAR_HEIGHT = 64;

/** 탭 아이콘 크기(pt). Material 3 내비게이션 아이콘 24 */
const TAB_ICON_SIZE = 24;

const styles = StyleSheet.create({
  // 아이콘 칸 높이는 탭 바 구현이 28로 고정한다. 위 4 + 아이콘 28 + 라벨 17 + 아래 2가 탭 안에 들어가야 라벨이 줄어들어 잘리지 않는다
  tabItem: { paddingTop: 4, paddingBottom: 2 },
  tabLabel: { fontSize: FONT_SIZE.xs, lineHeight: 17, fontWeight: "600" },
  hiddenTab: { display: "none" },
  iconWrap: { width: TAB_ICON_SIZE, height: TAB_ICON_SIZE },
  // 배지는 아이콘 오른쪽 위에 걸친다. 아이콘 칸 크기를 바꾸지 않아 배지가 생겨도 라벨 위치가 그대로다
  badgeSpot: { position: "absolute", top: -6, left: TAB_ICON_SIZE - 8 },
});
