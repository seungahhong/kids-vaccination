import { Info } from "lucide-react-native";
import type { ReactElement } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ExternalLink } from "@/components/common/ExternalLink";
import { useI18n } from "@/contexts/I18nContext";
import { useTheme } from "@/contexts/ThemeContext";
import { formatMessage } from "@/i18n/translate";
import type { TranslationKey } from "@/i18n/types";
import {
  DATA_SOURCES,
  type DataSource,
  type DataSourceId,
  type DataSourceKind,
} from "@/lib/dataSources";
import { isoDateToDate } from "@/lib/date";
import { formatUnbrokenDate } from "@/lib/format";
import { SCHEDULE_DATA_UPDATED_AT } from "@/lib/vaccinationData";
import { FONT_SIZE, MIN_TOUCH_TARGET, SPACING } from "@/theme/tokens";

// 의료 면책 문구(FR-12, 설계서 §5.8): 일정·설정 화면 공용. testID disclaimer, 텍스트는 t('common.disclaimer').
// placement "bottom"(기본, 설정 화면 하단)은 자체 배경 없이 화면 배경 위에 가운데 정렬로 놓인다 → textSecondary on background.
// 그 아래 줄(testID disclaimer-source)은 데이터 출처와 마지막 업데이트 날짜다. 면책 문구 자체(common.disclaimer)는 AC-16.4가 원문으로
// 고정하므로 키를 따로 둔다.
// "caption"(일정 화면 제목 바로 아래)은 상자 없이 화면 배경 위에 놓인 부제 같은 안내 줄이다 → textSecondary on background.
// 둘 다 CONTRAST_PAIRS 등록 쌍이다. 2026-12-05 사용자 결정: 그 전에는 surface 배경 + border 상자("top", U-14)로 아이 칩과 필터 사이에
// 있었는데, 목록 중간에 낀 상자처럼 어색해 보였다. 맨 아래로 내리면 카드 41장(당시 접종만) 뒤라 보이지 않아 제목 아래 부제 자리로 옮겼다.
// "caption"은 정보 아이콘 + 면책 문구 한 문장을 캡션 크기(13pt)로 둔다(U-36, 2026-11-29 모바일 가독성 리서치). 그 전에는 출처 줄까지
// 14pt 3줄이라 첫 카드를 아래로 밀었다. 출처 문장 전체와 업데이트 날짜는 설정 화면 하단("bottom")에서만 보인다.
// 그 아래 줄 disclaimer-sources는 출처를 짧은 바깥 링크로 보여 준다(U-38): "출처:" + 기관 이름 링크 disclaimer-source-link-{id}
// (DATA_SOURCES: 접종 질병관리청·대한소아청소년과학회, 검진 보건복지부·학교보건법(2026-12-11), 기기 브라우저로 연다).
// 설정 화면 하단에도 출처 문장 아래 같은 링크 줄을 둔다(2026-12-11 사용자 결정). 거기서는 바로 위 문장이 "출처:"로 시작하므로
// 라벨 없이 링크만 가운데 정렬로 둔다. 링크 글자는 link on background(CONTRAST_PAIRS 등록 쌍) + 밑줄이다(색만으로 구분하지 않음).
// 링크의 터치 영역은 48×48(MIN_TOUCH_TARGET)이지만 글자는 한 줄이라, 줄을 위로 겹쳐(음수 marginTop) 상자가 길어지지 않게 한다.
// 터치 영역은 안내 줄 밖으로 내보내지 않는다(Android는 부모 밖으로 나간 자식의 터치를 받지 않는다) — 아래 여백을 없애고
// 링크 터치 영역의 아래쪽이 그 자리를 채운다.
export type DisclaimerProps = {
  readonly placement?: "caption" | "bottom";
  /**
   * "caption" 안내 줄에 둘 출처 종류(2026-12-13: 접종·검진 탭을 나누며 화면마다 그 일정의 출처만 둔다).
   * 없으면 접종·검진 출처를 모두 둔다(설정 화면 하단 "bottom"은 늘 모두)
   */
  readonly sources?: DataSourceKind;
};

/** 출처 링크의 이름 키(기관 이름). 언어 누락·초과는 컴파일 오류다 */
const SOURCE_NAME_KEYS = {
  kdca: "common.sourceKdca",
  kps: "common.sourceKps",
  mohw: "common.sourceMohw",
  schoolLaw: "common.sourceSchoolLaw",
} as const satisfies Readonly<Record<DataSourceId, TranslationKey>>;

export function Disclaimer({
  placement = "bottom",
  sources,
}: DisclaimerProps): ReactElement {
  const { t, locale } = useI18n();
  const { tokens } = useTheme();

  if (placement === "caption") {
    return (
      <View style={styles.topContainer}>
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
          <SourceLinks placement="caption" kind={sources} />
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
          // 날짜 안에서는 줄을 바꾸지 않는다(긴 출처 문장 끝에서 "12월 / 10일"로 끊겼다, 2026-12-10 브라우저 확인)
          date: formatUnbrokenDate(
            isoDateToDate(SCHEDULE_DATA_UPDATED_AT),
            locale
          ),
        })}
      </Text>
      <SourceLinks placement="bottom" />
    </View>
  );
}

/** 화면에 묶어 두는 출처 순서: 접종 출처 → 검진 출처 */
const SOURCE_GROUPS: readonly (readonly DataSource[])[] = [
  DATA_SOURCES.filter(({ kind }) => kind === "vaccination"),
  DATA_SOURCES.filter(({ kind }) => kind === "checkup"),
];

/** 출처 기관 이름 링크 줄(U-38). 안내 줄("caption")은 "출처:" 라벨을 앞에 두고, 설정 화면 하단("bottom")은 가운데 정렬이다 */
function SourceLinks({
  placement,
  kind,
}: {
  readonly placement: "caption" | "bottom";
  readonly kind?: DataSourceKind;
}): ReactElement {
  const { t } = useI18n();
  const { tokens } = useTheme();
  const caption = placement === "caption";

  const groups = (
    <View
      style={[styles.sourceGroups, caption ? null : styles.bottomSourceGroups]}
    >
      {SOURCE_GROUPS.filter(
        (group) => kind === undefined || group[0]?.kind === kind
      ).map((group) => (
        <View key={group[0]?.kind} style={styles.sourceGroup}>
          {group.map(({ id, url }, index) => (
            <ExternalLink
              key={id}
              testID={`disclaimer-source-link-${id}`}
              href={url}
              style={[
                styles.link,
                index === group.length - 1 && styles.linkLast,
              ]}
            >
              <Text
                style={[
                  styles.linkText,
                  caption ? styles.topText : styles.bottomLinkText,
                  { color: tokens.link },
                ]}
              >
                {t(SOURCE_NAME_KEYS[id])}
              </Text>
            </ExternalLink>
          ))}
        </View>
      ))}
    </View>
  );

  return (
    <View
      testID="disclaimer-sources"
      style={caption ? styles.topSources : styles.bottomSources}
    >
      {caption ? (
        <Text
          style={[
            styles.topText,
            styles.topLabel,
            { color: tokens.textSecondary },
          ]}
        >
          {t("common.sourcesLabel")}
        </Text>
      ) : null}
      {groups}
    </View>
  );
}

/** "caption" 안내 줄의 정보 아이콘 크기(pt) */
const TOP_ICON_SIZE = 16;

/** "caption" 면책 문구 줄 높이(pt). 아이콘을 첫 줄 가운데에 맞춘다 */
const TOP_LINE_HEIGHT = 19;

/** 출처 링크의 터치 영역이 글자 한 줄 위·아래로 더 차지하는 높이(pt) */
const TOP_LINK_PADDING = (MIN_TOUCH_TARGET - TOP_LINE_HEIGHT) / 2;

/** 설정 화면 하단("bottom") 문장 줄 높이(pt) */
const BOTTOM_LINE_HEIGHT = 23;

/** 설정 화면 하단 출처 링크의 터치 영역이 글자 한 줄 위·아래로 더 차지하는 높이(pt) */
const BOTTOM_LINK_PADDING = (MIN_TOUCH_TARGET - BOTTOM_LINE_HEIGHT) / 2;

const styles = StyleSheet.create({
  container: { paddingVertical: SPACING.xl },
  topContainer: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  topIcon: { height: TOP_LINE_HEIGHT, justifyContent: "center" },
  topBody: { flex: 1 },
  topText: { fontSize: FONT_SIZE.xs, lineHeight: TOP_LINE_HEIGHT },
  // 링크가 4개라(2026-12-11 검진 출처 추가) 접종 출처 2개·검진 출처 2개를 묶음으로 두고, 좁으면 묶음 단위로 줄을 바꾼다.
  // 링크 하나만 다음 줄로 떨어지면 48pt 줄에 링크 하나만 남아 듬성듬성해 보였다(2026-12-11 브라우저 확인).
  // 줄을 바꾼 묶음은 "출처:" 라벨 뒤 열에 맞춰 첫 묶음 아래에 놓인다.
  // 링크 글자 줄이 면책 문구 바로 아래(간격 xs)에 오도록 터치 영역의 위쪽 여분만큼 겹친다
  topSources: {
    flexDirection: "row",
    alignItems: "flex-start",
    columnGap: SPACING.sm,
    marginTop: SPACING.xs - TOP_LINK_PADDING,
  },
  // "출처:"는 줄어들지 않고 첫 줄 가운데(터치 영역 높이)에 맞춘다
  topLabel: {
    flexShrink: 0,
    paddingVertical: TOP_LINK_PADDING,
  },
  bottomSources: { marginTop: SPACING.xs - BOTTOM_LINK_PADDING },
  sourceGroups: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: SPACING.sm,
  },
  bottomSourceGroups: { justifyContent: "center" },
  // 묶음 안에서는 줄을 바꾸지 않는다. 묶음이 한 줄보다 넓으면 마지막 링크만 줄어 글자가 자기 터치 영역(48pt) 안에서
  // 줄을 바꾼다. 모든 링크가 함께 줄면 짧은 이름(ja·zh 기관명)의 상자가 글자보다 좁아져 글자가 터치 영역 밖으로
  // 나가고 옆 링크와 붙었다(2026-12-10 브라우저 확인)
  sourceGroup: {
    flexDirection: "row",
    flexShrink: 1,
    alignItems: "center",
    columnGap: SPACING.sm,
  },
  link: {
    flexShrink: 0,
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  linkLast: { flexShrink: 1 },
  linkText: { fontWeight: "600", textDecorationLine: "underline" },
  bottomLinkText: { fontSize: FONT_SIZE.sm, lineHeight: BOTTOM_LINE_HEIGHT },
  text: {
    fontSize: FONT_SIZE.sm,
    lineHeight: BOTTOM_LINE_HEIGHT,
    textAlign: "center",
  },
  source: { marginTop: SPACING.xs },
});
