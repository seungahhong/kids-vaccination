import { StyleSheet, Text, View } from "react-native";

import { FONT_SIZE } from "@/theme/tokens";

import type { SoonTabLabel } from "./soonTabLabel.types";

// 웹 구현: 탭에 aria-label을 달지 않고, 화면에서 숨긴 글자("접종, 곧 2건")로 접근 이름을 만든다.
// 탭에 보이는 글자는 배지 숫자가 라벨보다 먼저라 "2 접종"이다. aria-label "접종, 곧 2건"을 달면 보이는 글자가 이름에 그 순서로
// 들어 있지 않아 axe label-content-name-mismatch(WCAG 2.5.3)가 된다. 배지를 aria-hidden으로 숨겨도 이 규칙은 보이는 글자로 센다.
// 보이는 라벨은 aria-hidden이라 이름에 두 번 들어가지 않는다.
// jest 대상이 아니며(설계서 §9.1) e2e/soon-badge.spec.ts(이름)·axe.spec.ts(AXE-6)가 검증한다.
export const soonTabLabel: SoonTabLabel = ({ label, spokenName }) => ({
  tabBarLabel: ({ color }) => (
    <View>
      <Text aria-hidden numberOfLines={1} style={[styles.label, { color }]}>
        {label}
      </Text>
      <View style={styles.visuallyHidden}>
        <Text style={{ color }}>{spokenName}</Text>
      </View>
    </View>
  ),
});

const styles = StyleSheet.create({
  // app/(tabs)/_layout.tsx의 tabLabel(tabBarLabelStyle)과 같은 크기다. 라벨을 함수로 그리면 그 스타일이 적용되지 않는다
  label: {
    fontSize: FONT_SIZE.xs,
    lineHeight: 17,
    fontWeight: "600",
    textAlign: "center",
  },
  visuallyHidden: {
    position: "absolute",
    width: 1,
    height: 1,
    overflow: "hidden",
  },
});
