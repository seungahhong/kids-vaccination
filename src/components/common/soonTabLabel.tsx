import type { SoonTabLabel } from "./soonTabLabel.types";

// 네이티브 구현: 탭 버튼의 접근 이름(tabBarAccessibilityLabel)에 건수를 넣는다. 라벨은 탭 바 기본 구현이 그린다.
// 웹 번들은 Metro가 같은 이름의 soonTabLabel.web.tsx를 고른다(이유는 그 파일 주석).
// JSX가 없어도 확장자는 웹 구현과 같은 .tsx다: Metro는 .ts 후보를 .tsx보다 먼저 찾아, .ts로 두면 웹 번들도 이 파일을 고른다(실측).
export const soonTabLabel: SoonTabLabel = ({ spokenName }) => ({
  tabBarAccessibilityLabel: spokenName,
});
