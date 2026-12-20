import { localize } from "@/i18n/translate";
import type { Locale, ScheduleItem } from "@/types";

// 로케일 템플릿 포매터(설계서 §5.3, P-05). Intl·toLocaleDateString은 엔진별 ICU 차이가 있어 쓰지 않는다(R-07).

type MonthIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

const MONTHS_EN: Readonly<Record<MonthIndex, string>> = {
  0: "January",
  1: "February",
  2: "March",
  3: "April",
  4: "May",
  5: "June",
  6: "July",
  7: "August",
  8: "September",
  9: "October",
  10: "November",
  11: "December",
};

/** ko `${y}년 ${m}월 ${d}일` · en `${Month} ${d}, ${y}` · ja/zh `${y}年${m}月${d}日` */
export function formatDisplayDate(date: Date, locale: Locale): string {
  const year = date.getFullYear();
  // Date.getMonth()는 0~11만 반환한다
  const monthIndex = date.getMonth() as MonthIndex;
  const month = monthIndex + 1;
  const day = date.getDate();
  switch (locale) {
    case "ko":
      return `${year}년 ${month}월 ${day}일`;
    case "en":
      return `${MONTHS_EN[monthIndex]} ${day}, ${year}`;
    case "ja":
    case "zh":
      return `${year}年${month}月${day}日`;
  }
}

/** end가 있으면 `${start} ~ ${end}`, 없으면 start만 */
export function formatDateRange(
  start: Date,
  end: Date | undefined,
  locale: Locale
): string {
  const startText = formatDisplayDate(start, locale);
  return end === undefined
    ? startText
    : `${startText} ~ ${formatDisplayDate(end, locale)}`;
}

/** 줄바꿈 없는 공백(U+00A0) */
const NO_BREAK_SPACE = "\u00a0";

/**
 * 카드 표시용 기간 조각: 시작일(끝날이 있으면 뒤에 " ~ ")과 끝날. 조각을 이어 붙이면 formatDateRange와 같은 글자다(날짜 안의 공백만 U+00A0).
 * 카드는 조각마다 Text 하나를 줄바꿈되는 가로 줄에 놓아 줄이 두 날짜 사이에서만 바뀌게 한다(2026-12-05 모바일 검증 L-3:
 * 좁은 폭에서 "2026년 10월 30 / 일"처럼 날짜 중간이 끊겼다. Android는 한글을 음절마다 끊을 수 있어 공백 처리만으로는 막지 못한다)
 */
export function formatDateRangeParts(
  start: Date,
  end: Date | undefined,
  locale: Locale
): readonly string[] {
  const unbroken = (date: Date) => formatUnbrokenDate(date, locale);
  return end === undefined
    ? [unbroken(start)]
    : [`${unbroken(start)} ~ `, unbroken(end)];
}

/** formatDisplayDate와 같은 글자이되 날짜 안의 공백을 U+00A0로 바꿔 한 날짜가 두 줄로 끊기지 않게 한다(설정 하단 출처 줄의 "최종 업데이트" 날짜 등) */
export function formatUnbrokenDate(date: Date, locale: Locale): string {
  return formatDisplayDate(date, locale).split(" ").join(NO_BREAK_SPACE);
}

/** 로케일별 회차 표기(U-07 · AD-28). 언어 누락·초과는 컴파일 오류다 */
export const DOSE_LABELS = {
  ko: (n: number) => `${n}차`,
  en: (n: number) => `Dose ${n}`,
  ja: (n: number) => `${n}回目`,
  zh: (n: number) => `${n}次`,
} as const satisfies Readonly<Record<Locale, (n: number) => string>>;

/** 예: ("BCG(피내용)", 1, ko) → "BCG(피내용) 1차", ("BCG (Intradermal)", 1, en) → "BCG (Intradermal) Dose 1" */
export function formatDoseLabel(
  name: string,
  doseNumber: number,
  locale: Locale
): string {
  return `${name} ${DOSE_LABELS[locale](doseNumber)}`;
}

/** 검진의 차수 표기(2026-12-10). en은 "Dose"(접종 회차)가 맞지 않아 "Round"다 */
export const ROUND_LABELS = {
  ko: (n: number) => `${n}차`,
  en: (n: number) => `Round ${n}`,
  ja: (n: number) => `${n}回目`,
  zh: (n: number) => `第${n}次`,
} as const satisfies Readonly<Record<Locale, (n: number) => string>>;

/**
 * 일정 카드·알림·고지에 쓰는 항목 이름. 접종은 formatDoseLabel, 검진은 차수(ROUND_LABELS)이고,
 * 회차 이름(dose.title, 예: 학생 건강검진 "초등학교 1학년")이 있으면 차수 대신 괄호로 붙인다(ja·zh는 전각 괄호)
 */
export function formatItemTitle(item: ScheduleItem, locale: Locale): string {
  const { vaccination, dose } = item;
  const name = localize(vaccination.name, locale);
  if (dose.title !== undefined) {
    const title = localize(dose.title, locale);
    return locale === "ja" || locale === "zh"
      ? `${name}（${title}）`
      : `${name} (${title})`;
  }
  if ((vaccination.kind ?? "vaccination") === "vaccination") {
    return formatDoseLabel(name, dose.doseNumber, locale);
  }
  return `${name} ${ROUND_LABELS[locale](dose.doseNumber)}`;
}

// 연·월·일 선택지 표기(v1.8 U-32). 웹 선택 상자·Android 선택 창이 앱 언어로 보이게 한다(브라우저·기기 날짜 UI는 앱 언어를 따르지 않음).

/** ko `${y}년` · en `${y}` · ja/zh `${y}年` */
export function formatYearPart(year: number, locale: Locale): string {
  switch (locale) {
    case "ko":
      return `${year}년`;
    case "en":
      return String(year);
    case "ja":
    case "zh":
      return `${year}年`;
  }
}

/** month 1~12. ko `${m}월` · en 영문 월 이름 · ja/zh `${m}月` */
export function formatMonthPart(month: number, locale: Locale): string {
  switch (locale) {
    case "ko":
      return `${month}월`;
    case "en":
      return MONTHS_EN[toMonthIndex(month)];
    case "ja":
    case "zh":
      return `${month}月`;
  }
}

/** ko `${d}일` · en `${d}` · ja/zh `${d}日` */
export function formatDayPart(day: number, locale: Locale): string {
  switch (locale) {
    case "ko":
      return `${day}일`;
    case "en":
      return String(day);
    case "ja":
    case "zh":
      return `${day}日`;
  }
}

/** 1~12 → 0~11(범위 밖은 가장 가까운 끝) */
function toMonthIndex(month: number): MonthIndex {
  const index = Math.min(11, Math.max(0, Math.round(month) - 1));
  // 0~11로 잘랐으므로 MonthIndex다
  return index as MonthIndex;
}
