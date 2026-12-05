import { Tabs } from "expo-router/js-tabs";
import {
  Calendar,
  House,
  type LucideIcon,
  Settings,
} from "lucide-react-native";
import type { ReactElement } from "react";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import type { TranslationKey } from "@/i18n/types";
import { FONT_SIZE } from "@/theme/tokens";

// 하단 탭(FR-11, 설계서 §2.2): SDK 58은 선언되지 않은 화면을 렌더하지 않으므로 Tabs.Screen 3개를 TABS 순서대로 명시한다.
// 헤더는 끄고 제목은 각 화면 본문의 role="heading"이 맡는다(비평 C-16).
// 웹은 role="tab" + aria-selected, 네이티브는 role button + selected 상태로 렌더되고 접근 이름은 tabBarAccessibilityLabel이다(R-10).
// 활성 탭은 아이콘 선과 라벨 색(tabActive)으로만 표시한다. 알약 배경은 넣었다가 사용자 결정으로 뺐다(2026-12-05).
// 활성·비활성 라벨 색과 탭 바 배경은 토큰(tabActive/tabInactive on surface, CONTRAST_PAIRS 등록 쌍)이다.
// 크기(2026-12-05 모바일 검증 T-1·B-2·L-5): 기본 탭 바는 높이 49 · 라벨 10pt였고, 라벨 상자가 10px이라 글자 아래가 잘렸다.
// 라벨 13/17(Material 3 labelMedium 12보다 한 단계 크게, 사용자 결정), 아이콘 24, 바 높이 TAB_BAR_HEIGHT + 아래 inset이다. 높이를 직접 주면
// 기본값 계산이 inset을 더하지 않으므로 useSafeAreaInsets의 bottom을 직접 더한다(아래 padding은 탭 바가 여전히 inset만큼 준다).
const TABS = [
  { name: "index", labelKey: "common.home", Icon: House },
  { name: "schedule", labelKey: "common.schedule", Icon: Calendar },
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
      {TABS.map(({ name, labelKey, Icon }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: t(labelKey),
            tabBarAccessibilityLabel: t(labelKey),
            tabBarIcon: ({ color }) => (
              <Icon color={color} size={TAB_ICON_SIZE} />
            ),
          }}
        />
      ))}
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
});
