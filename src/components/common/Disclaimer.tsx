import { Info } from "lucide-react-native";
import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ExternalLink } from "@/components/common/ExternalLink";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { formatMessage } from "@/i18n/translate";
import type { TranslationKey } from "@/i18n/types";
import { DATA_SOURCES, type DataSourceId } from "@/lib/dataSources";
import { isoDateToDate } from "@/lib/date";
import { formatDisplayDate } from "@/lib/format";
import { VACCINATIONS_UPDATED_AT } from "@/lib/vaccinationData";
import { FONT_SIZE, MIN_TOUCH_TARGET, RADIUS, SPACING } from "@/theme/tokens";

// 의료 면책 문구(FR-12, 설계서 §5.8): 일정·설정 화면 공용. testID disclaimer, 텍스트는 t('common.disclaimer').
// placement "bottom"(기본, 설정 화면 하단)은 자체 배경 없이 화면 배경 위에 가운데 정렬로 놓인다 → textSecondary on background.
// 그 아래 줄(testID disclaimer-source)은 데이터 출처와 마지막 업데이트 날짜다. 면책 문구 자체(common.disclaimer)는 AC-16.4가 원문으로
// 고정하므로 키를 따로 둔다.
// "top"(일정 화면 목록 위, U-14)은 surface 배경 + border 안내 상자다 → textSecondary on surface. 둘 다 CONTRAST_PAIRS 등록 쌍이다.
// "top"은 정보 아이콘 + 면책 문구 한 문장을 캡션 크기(12pt)로 둔다(U-36, 2026-11-29 모바일 가독성 리서치). 그 전에는 출처 줄까지
// 14pt 3줄이라 첫 카드를 아래로 밀었다. 출처 문장 전체와 업데이트 날짜는 설정 화면 하단("bottom")에서만 보인다.
// 그 아래 줄 disclaimer-sources는 출처를 짧은 바깥 링크로 보여 준다(U-38): "출처:" + 기관 이름 링크 disclaimer-source-link-{kdca|kps}
// (DATA_SOURCES, 기관 누리집을 기기 브라우저로 연다). 링크 글자는 link on surface(CONTRAST_PAIRS 등록 쌍) + 밑줄이다(색만으로 구분하지 않음).
// 링크의 터치 영역은 48×48(MIN_TOUCH_TARGET)이지만 글자는 12pt 한 줄이라, 줄을 위로 겹쳐(음수 marginTop) 상자가 길어지지 않게 한다.
// 터치 영역은 상자 밖으로 내보내지 않는다(Android는 부모 밖으로 나간 자식의 터치를 받지 않는다) — 상자의 아래 여백을 없애고
// 링크 터치 영역의 아래쪽이 그 자리를 채운다.
export type DisclaimerProps = {
  readonly placement?: "top" | "bottom";
};

/** 출처 링크의 이름 키(기관 이름). 언어 누락·초과는 컴파일 오류다 */
const SOURCE_NAME_KEYS = {
  kdca: "common.sourceKdca",
  kps: "common.sourceKps",
} as const satisfies Readonly<Record<DataSourceId, TranslationKey>>;

export function Disclaimer({
  placement = "bottom",
}: DisclaimerProps): ReactElement {
  const { t, locale } = useI18n();
  const { tokens } = useTheme();

  if (placement === "top") {
    return (
      <View
        style={[
          styles.topContainer,
          { backgroundColor: tokens.surface, borderColor: tokens.border },
        ]}
      >
        <View style={styles.topIcon}>
          <Info color={tokens.textSecondary} size={TOP_ICON_SIZE} />
        </View>
        <View style={styles.topBody}>
          <Text
            testID="disclaimer"
            lineBreakStrategyIOS="hangul-word"
            style={[styles.topText, { color: tokens.textSecondary }]}
          >
            {t("common.disclaimer")}
          </Text>
          <View testID="disclaimer-sources" style={styles.topSources}>
            <Text style={[styles.topText, { color: tokens.textSecondary }]}>
              {t("common.sourcesLabel")}
            </Text>
            {DATA_SOURCES.map(({ id, url }) => (
              <ExternalLink
                key={id}
                testID={`disclaimer-source-link-${id}`}
                href={url}
                style={styles.topLink}
              >
                <Text style={[styles.topLinkText, { color: tokens.link }]}>
                  {t(SOURCE_NAME_KEYS[id])}
                </Text>
              </ExternalLink>
            ))}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text
        testID="disclaimer"
        style={[styles.text, { color: tokens.textSecondary }]}
      >
        {t("common.disclaimer")}
      </Text>
      <Text
        testID="disclaimer-source"
        style={[styles.text, styles.source, { color: tokens.textSecondary }]}
      >
        {formatMessage(t("common.dataSource"), {
          date: formatDisplayDate(
            isoDateToDate(VACCINATIONS_UPDATED_AT),
            locale
          ),
        })}
      </Text>
    </View>
  );
}

/** "top" 안내 상자의 정보 아이콘 크기(pt) */
const TOP_ICON_SIZE = 16;

/** "top" 면책 문구 줄 높이(pt). 아이콘을 첫 줄 가운데에 맞춘다 */
const TOP_LINE_HEIGHT = 18;

/** 출처 링크의 터치 영역이 글자 한 줄 위·아래로 더 차지하는 높이(pt) */
const TOP_LINK_PADDING = (MIN_TOUCH_TARGET - TOP_LINE_HEIGHT) / 2;

const styles = StyleSheet.create({
  container: { paddingVertical: SPACING.xl },
  topContainer: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.sm,
    paddingTop: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderWidth: 1,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.lg,
  },
  topIcon: { height: TOP_LINE_HEIGHT, justifyContent: "center" },
  topBody: { flex: 1 },
  topText: { fontSize: FONT_SIZE.xs, lineHeight: TOP_LINE_HEIGHT },
  // 링크 글자 줄이 면책 문구 바로 아래(간격 xs)에 오도록 터치 영역의 위쪽 여분만큼 겹친다
  topSources: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: SPACING.sm,
    marginTop: SPACING.xs - TOP_LINK_PADDING,
  },
  topLink: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  topLinkText: {
    fontSize: FONT_SIZE.xs,
    lineHeight: TOP_LINE_HEIGHT,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  text: { fontSize: FONT_SIZE.sm, lineHeight: 20, textAlign: "center" },
  source: { marginTop: SPACING.xs },
});
