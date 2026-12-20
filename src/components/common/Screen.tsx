import {
  type ComponentType,
  type ReactElement,
  type ReactNode,
  type RefAttributes,
  useRef,
} from "react";
import {
  type HostInstance,
  ScrollView,
  StyleSheet,
  View,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/components/common/AppHeader";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { useBlurInert } from "@/hooks/useBlurInert";
import type { BlurInertProps } from "@/hooks/useBlurInert.types";
import { useKeyboardOverlap } from "@/hooks/useKeyboardOverlap";
import { useScreenDocument } from "@/hooks/useScreenDocument";
import type { TranslationKey } from "@/i18n/types";
import { SPACING } from "@/theme/tokens";

// 화면 셸(설계서 §5.8): 최외곽 View에 testID(screen-*)와 배경 토큰, SafeArea left/right 패딩.
// 맨 위에는 앱 헤더(AppHeader, FR-15)가 스크롤 밖에 고정되고, SafeArea top 패딩은 헤더가 준다(상태 표시줄 뒤까지 헤더 배경이 이어지게).
// 하단 inset은 탭 바가 처리한다. 색은 렌더 시 tokens에서 인라인으로 합친다(§7.3).
// 최외곽 View는 useBlurInert의 props도 받는다. 웹에서 하단 탭으로 떠난 화면은 inert라 Tab 순서·보조기기에서 빠지고
// (활성 화면 뒤에 남아 있어도 키보드로 닿지 않음), 네이티브는 아무것도 더하지 않는다(리뷰 R2-01).
// 랜드마크(리뷰 R4-05): 헤더는 banner(AppHeader), 본문(스크롤 영역)은 main이다. 웹에서 <header>·<main>이 되어 화면 낭독기가 본문으로
// 바로 건너뛸 수 있다. 문서 제목·제목 포커스 요청은 useScreenDocument가 맡는다(R4-03, 웹만): 홈은 앱 이름, 다른 화면은 "화면 · 앱 이름".
// 화면 키보드: 본문의 입력 칸(홈 아이 추가 폼의 이름)이 키보드에 가리지 않게 스크롤 영역이 키보드를 피한다. iOS는 ScrollView의
// automaticallyAdjustKeyboardInsets(아래 inset + 포커스된 입력 칸으로 스크롤), Android는 useKeyboardOverlap이 준 높이만큼 스크롤 영역을
// 줄인다(marginBottom. 크기가 줄면 Android ScrollView가 포커스된 입력 칸을 보이는 곳으로 옮긴다). 키보드가 뜬 채로 제출 버튼을 한 번에
// 누를 수 있게 keyboardShouldPersistTaps는 "handled"다(기본값은 첫 탭이 키보드만 닫는다. 빈 곳을 누르면 그대로 닫힌다).

/**
 * 최외곽 View. RN 0.88 View 타입에는 inert가 없지만 react-native-web View는 inert를 DOM 속성으로 넘긴다.
 * 더 많은 props를 받는 타입으로의 대입이라 tsc가 매개변수 호환성으로 검사한다(단언 없음, LanguagePressable.web.tsx와 같은 방식).
 */
const ScreenFrame: ComponentType<
  ViewProps & BlurInertProps & RefAttributes<HostInstance>
> = View;

export type ScreenTestID =
  | "screen-home"
  | "screen-schedule"
  | "screen-checkups"
  | "screen-settings"
  | "screen-questionnaire";

/** 화면별 문서 제목의 화면 이름. 홈은 앱 이름만 쓴다(검색 결과에 보이는 첫 화면 제목, e2e/seo.spec.ts) */
const SCREEN_TITLE_KEYS: Readonly<Record<ScreenTestID, TranslationKey | null>> =
  {
    "screen-home": null,
    // 접종·검진은 하단 탭이 따로다(2026-12-13): 접종 = /schedule, 검진 = /checkups
    "screen-schedule": "common.vaccinations",
    "screen-checkups": "common.checkups",
    "screen-settings": "common.settings",
    // 문진표(2026-12-13)는 탭 바에 버튼이 없는 숨은 탭 화면이다(app/(tabs)/questionnaire.tsx)
    "screen-questionnaire": "questionnaire.screenName",
  };

export type ScreenProps = {
  readonly testID: ScreenTestID;
  /** true면 본문을 ScrollView에 담는다(홈·접종·검진·설정·문진표 화면 모두. 홈은 리뷰 R1-02에서 추가) */
  readonly scroll?: boolean;
  /**
   * 본문이 "다른 내용"이 되는 값(scroll일 때만). 바뀌면 스크롤 영역을 다시 마운트해 맨 위에서 시작한다. 탭 화면은 언마운트되지
   * 않아 같은 화면에 다른 내용을 열면 이전 스크롤 위치가 남는다(문진표: 다른 서식을 열면 제목·소개를 지나 중간에서 열렸다).
   * 네이티브는 제목 포커스 요청(requestTitleFocus)이 스크롤을 옮기지 않으므로 다시 마운트로 맨 위로 돌린다
   */
  readonly contentKey?: string;
  readonly children: ReactNode;
};

export function Screen({
  testID,
  scroll = false,
  contentKey,
  children,
}: ScreenProps): ReactElement {
  const { tokens } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const blurInert = useBlurInert();
  const keyboard = useKeyboardOverlap();
  const frameRef = useRef<HostInstance>(null);
  const titleKey = SCREEN_TITLE_KEYS[testID];
  useScreenDocument({
    screen: testID,
    frameRef,
    title:
      titleKey === null
        ? t("common.appName")
        : `${t(titleKey)} · ${t("common.appName")}`,
  });
  const frame = {
    backgroundColor: tokens.background,
    paddingLeft: insets.left,
    paddingRight: insets.right,
  };

  return (
    <ScreenFrame
      ref={frameRef}
      testID={testID}
      onLayout={keyboard.onLayout}
      style={[styles.fill, frame]}
      {...blurInert}
    >
      <AppHeader />
      {scroll ? (
        <ScrollView
          key={contentKey}
          role="main"
          style={[styles.fill, { marginBottom: keyboard.overlap }]}
          contentContainerStyle={styles.content}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View role="main" style={[styles.fill, styles.content]}>
          {children}
        </View>
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: SPACING.lg },
});
