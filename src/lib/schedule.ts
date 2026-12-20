import { NO_COMPLETIONS } from "@/lib/completion";
import {
  addDays,
  addMonthsClamped,
  compareDay,
  isoDateToDate,
  schoolYearRange,
  startOfDay,
  wholeMonthsBetween,
} from "@/lib/date";
import type {
  Locale,
  RecommendedAge,
  Child,
  ChildId,
  ScheduleKind,
  ScheduleFilter,
  ScheduleGroup,
  ScheduleItem,
  ScheduleItemId,
  ScheduleSection,
  ScheduleSectionKind,
  ScheduleStatus,
  ScheduleTab,
  Vaccination,
} from "@/types";

// 일정 계산 순수 모듈(설계서 §5.2). 시각은 항상 인자 `now`로 받는다(T6 결함 3 — 내부 `new Date()` 금지).

/** 시작일이 오늘부터 이 일수 안이면 "곧 접종" */
export const SOON_WINDOW_DAYS = 30;

/**
 * 권장 시기의 시작일·끝날(둘 다 로컬 자정). period가 없으면 접종 규칙(minMonths·maxMonths개월이 되는 날)이고,
 * 검진은 AgePeriod(src/types)의 규칙을 따른다(2026-12-10)
 */
export function calculateScheduleDate(
  birthdate: Date,
  age: Pick<RecommendedAge, "minMonths" | "maxMonths" | "period">
): { start: Date; end?: Date } {
  const { period } = age;
  if (period?.type === "days") {
    return {
      start: addDays(birthdate, period.minDays),
      end: addDays(birthdate, period.maxDays),
    };
  }
  if (period?.type === "schoolYear") {
    // 만 6세가 된 해(출생 연도 + 6)의 다음 해 3월 1일에 입학한다(초·중등교육법 제13조)
    const range = schoolYearRange(
      birthdate.getFullYear() + 7 + period.gradeIndex
    );
    return { start: range.min, end: range.max };
  }
  const start = addMonthsClamped(birthdate, age.minMonths);
  if (period?.type === "throughMaxMonth" && age.maxMonths !== undefined) {
    // maxMonths개월이 "끝나는 날" = (maxMonths + 1)개월이 되는 날의 전날
    return {
      start,
      end: addDays(addMonthsClamped(birthdate, age.maxMonths + 1), -1),
    };
  }
  const end =
    age.maxMonths === undefined
      ? undefined
      : addMonthsClamped(birthdate, age.maxMonths);
  return { start, end };
}

/**
 * past: (종료일 ?? 시작일)이 오늘보다 앞 · soon: 시작일이 오늘+30일 이내(접종 기간 중 포함, 오늘 시작 포함) · 그 밖은 upcoming.
 * 모든 비교는 로컬 일 단위다(AC-5.1). +30일은 달력 일 덧셈이라 DST 전환일을 지나도 어긋나지 않는다(AC-5.2).
 */
export function determineStatus(
  start: Date,
  end: Date | undefined,
  now: Date
): ScheduleStatus {
  const today = startOfDay(now);
  const limit = addDays(today, SOON_WINDOW_DAYS);
  if (compareDay(end ?? start, today) < 0) return "past";
  if (compareDay(start, limit) <= 0) return "soon";
  return "upcoming";
}

export function generateSchedule(
  birthdate: Date,
  vaccinations: readonly Vaccination[],
  now: Date
): ScheduleItem[] {
  const items: ScheduleItem[] = [];

  for (const vaccination of vaccinations) {
    for (const dose of vaccination.doses) {
      const { start, end } = calculateScheduleDate(
        birthdate,
        dose.recommendedAge
      );
      items.push({
        id: `${vaccination.id}-${dose.doseNumber}`,
        vaccination,
        dose,
        scheduledDate: start,
        scheduledEndDate: end,
        status: determineStatus(start, end, now),
        // 학년 기준 검진은 아이마다 시작 나이가 달라(1~12월생이 같은 학년) 실제 시작일로 그룹을 정한다
        ageMonths:
          dose.recommendedAge.period?.type === "schoolYear"
            ? wholeMonthsBetween(birthdate, start)
            : dose.recommendedAge.minMonths,
      });
    }
  }

  // (시작일, 원래 인덱스) 2단 키로 명시 정렬한다. 엔진의 안정 정렬에 기대지 않는다(AC-4.4: bcg-1 → hepb-1)
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        a.item.scheduledDate.getTime() - b.item.scheduledDate.getTime() ||
        a.index - b.index
    )
    .map(({ item }) => item);
}

/** 'all' → 복사본, 'upcoming' → soon|upcoming, 'past' → past. 원래 순서 유지, 입력 불변(AC-7.5) */
export function filterSchedule(
  items: readonly ScheduleItem[],
  filter: ScheduleFilter
): ScheduleItem[] {
  switch (filter) {
    case "all":
      return [...items];
    case "upcoming":
      return items.filter(
        (item) => item.status === "soon" || item.status === "upcoming"
      );
    case "past":
      return items.filter((item) => item.status === "past");
  }
}

/** 항목의 일정 종류. 데이터에 kind가 없으면 예방접종이다 */
export function kindOf(item: ScheduleItem): ScheduleKind {
  return item.vaccination.kind ?? "vaccination";
}

/** 일정 탭의 항목만(2026-12-13): 'vaccination' → 접종, 'checkup' → 건강검진·구강검진. 원래 순서 유지, 입력 불변 */
export function filterScheduleByKind(
  items: readonly ScheduleItem[],
  tab: ScheduleTab
): ScheduleItem[] {
  return items.filter((item) =>
    tab === "vaccination"
      ? kindOf(item) === "vaccination"
      : kindOf(item) !== "vaccination"
  );
}

/** 탭 배지가 세는 항목인가: "곧 접종"·"곧 검진"(status soon)이고 아직 완료 체크하지 않았다 */
export function isSoonPending(
  item: ScheduleItem,
  completed: ReadonlySet<ScheduleItemId>
): boolean {
  return item.status === "soon" && !completed.has(item.id);
}

/** 아이 한 명의 탭별 곧 해야 할 항목 수 */
export type SoonCounts = Readonly<Record<ScheduleTab, number>>;

/**
 * 아이마다 탭별 "곧" 항목 수(2026-12-13 사용자 결정: 하단 탭과 아이 칩의 숫자 배지는 저장된 아이 전체 기준).
 * entries는 접종과 검진을 함께 담은 일정 데이터(SCHEDULE_ENTRIES)다. 결과는 children 순서의 Map이다
 */
export function soonCountsByChild(
  children: readonly Pick<Child, "id" | "birthdate" | "completed">[],
  entries: readonly Vaccination[],
  now: Date
): ReadonlyMap<ChildId, SoonCounts> {
  const counts = new Map<ChildId, SoonCounts>();
  for (const child of children) {
    const completed = new Set(child.completed);
    const soon = generateSchedule(
      isoDateToDate(child.birthdate),
      entries,
      now
    ).filter((item) => isSoonPending(item, completed));
    counts.set(child.id, {
      vaccination: soon.filter((item) => kindOf(item) === "vaccination").length,
      checkup: soon.filter((item) => kindOf(item) !== "vaccination").length,
    });
  }
  return counts;
}

/** 탭의 배지 수 = 모든 아이의 그 탭 "곧" 항목 수 합 */
export function totalSoon(
  counts: ReadonlyMap<ChildId, SoonCounts>,
  tab: ScheduleTab
): number {
  let total = 0;
  for (const value of counts.values()) total += value[tab];
  return total;
}

/** 월령(ageMonths)별 그룹. 월령 오름차순, 그룹 안에서는 입력 순서 유지. 빈 입력 → [] (AC-6.4) */
export function groupScheduleByAge(
  items: readonly ScheduleItem[]
): ScheduleGroup[] {
  const groups = new Map<number, ScheduleItem[]>();
  for (const item of items) {
    const key = item.ageMonths;
    const existing = groups.get(key);
    if (existing) {
      existing.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([minMonths, groupItems]) => ({ minMonths, items: groupItems }));
}

/**
 * 완료 체크박스를 두는 항목인가(U-34). 지난 항목에는 체크박스를 두지 않는다.
 * 지나기 전에 체크해 둔 기록은 남아서, 그 카드는 체크박스 없이 "완료" 배지만 보여 준다.
 */
export function canToggleCompleted(item: ScheduleItem): boolean {
  return item.status !== "past";
}

/**
 * 항목이 들어갈 화면 구역(U-19·U-20). 지난 항목은 완료 기록과 무관하게 past다(지난 구역 제자리).
 * 곧 접종·예정 항목은 완료 체크했으면 completed, 아니면 upcoming이다.
 */
export function sectionKindOf(
  item: ScheduleItem,
  completed: ReadonlySet<ScheduleItemId>
): ScheduleSectionKind {
  if (item.status === "past") return "past";
  return completed.has(item.id) ? "completed" : "upcoming";
}

/** 필터별 구역 순서(AC-6.5·U-13, AC-19.2·19.3 U-19) */
const SECTION_ORDER: Readonly<
  Record<ScheduleFilter, readonly ScheduleSectionKind[]>
> = {
  all: ["upcoming", "completed", "past"],
  upcoming: ["upcoming", "completed"],
  past: ["past"],
};

/**
 * 화면 목록 구역(AC-6.5·U-13, AC-19.2·19.3·U-19). 필터에 드는 항목(filterSchedule)을 구역으로 나눈다.
 * 'all'은 접종할 구역(완료 전 soon|upcoming) → 완료 구역(완료 체크한 soon|upcoming) → 지난 구역 순이라 완료 항목이
 * "지난 일정" 바로 위에 온다. 'upcoming'은 접종할 구역 → 완료 구역이라 완료 항목이 맨 아래에 온다. 'past'는 지난 구역 하나다.
 * 구역마다 groupScheduleByAge로 묶으므로 한 월령 그룹이 여러 구역에 나뉠 수 있다. 빈 구역은 뺀다(빈 입력 → [])
 */
export function sectionSchedule(
  items: readonly ScheduleItem[],
  filter: ScheduleFilter,
  completed: ReadonlySet<ScheduleItemId> = NO_COMPLETIONS
): ScheduleSection[] {
  const visible = filterSchedule(items, filter);
  return SECTION_ORDER[filter]
    .map((kind) => ({
      kind,
      groups: groupScheduleByAge(
        visible.filter((item) => sectionKindOf(item, completed) === kind)
      ),
    }))
    .filter((section) => section.groups.length > 0);
}

/** 구역 → 월령 그룹 → 카드의 화면 순서로 펼친 항목 id */
export function flattenSections(
  sections: readonly ScheduleSection[]
): ScheduleItemId[] {
  return sections.flatMap((section) =>
    section.groups.flatMap((group) => group.items.map((item) => item.id))
  );
}

/**
 * 완료 체크를 뒤집은 뒤 포커스를 둘 항목(U-22). 체크한 항목은 다른 구역으로 옮겨 가 그 카드가 새로 마운트되고 포커스가 사라지므로,
 * 토글 전 화면 목록에서 그 항목 바로 다음 항목(마지막이면 바로 앞 항목, 혼자면 그 항목 자신)을 돌려준다.
 * 할 일 목록처럼 키보드·화면 낭독기 사용자가 제자리에서 이어서 다음 카드를 체크할 수 있다.
 * 순서는 체크박스가 있는 카드만 센다(U-34): 지난 카드는 체크박스가 없어 포커스를 받을 수 없으므로 건너뛴다.
 * 지난 항목(체크박스 없음), 일정에 없거나 필터에 보이지 않는 id는 undefined다
 */
export function focusTargetAfterToggle(
  items: readonly ScheduleItem[],
  filter: ScheduleFilter,
  completed: ReadonlySet<ScheduleItemId>,
  id: ScheduleItemId
): ScheduleItemId | undefined {
  const order = flattenSections(
    sectionSchedule(items.filter(canToggleCompleted), filter, completed)
  );
  const index = order.indexOf(id);
  if (index < 0) return undefined;
  return order[index + 1] ?? order[index - 1] ?? id;
}

type MonthsLabels = {
  readonly birth: string;
  readonly months: (n: number) => string;
  /** rest = 남은 개월(0~11). 0이면 연만 쓴다 */
  readonly years: (n: number, rest: number) => string;
};

// 원본 규칙에 두 가지를 더했다. en은 months === 1일 때 단수 "1 month"(U-07). ≥24개월에서 12의 배수가 아니면 남은 개월을
// 붙인다(U-15: HPV 2차 150개월이 144개월과 같은 "만 12세" 헤더로 겹치지 않게). 연 단위는 ≥24개월이라 항상 2 이상(단수 불필요).
const MONTHS_LABELS: Readonly<Record<Locale, MonthsLabels>> = {
  ko: {
    birth: "출생 시",
    months: (n) => `생후 ${n}개월`,
    years: (n, rest) => (rest === 0 ? `만 ${n}세` : `만 ${n}세 ${rest}개월`),
  },
  en: {
    birth: "At birth",
    months: (n) => (n === 1 ? "1 month" : `${n} months`),
    years: (n, rest) =>
      rest === 0
        ? `${n} years`
        : `${n} years ${rest === 1 ? "1 month" : `${rest} months`}`,
  },
  ja: {
    birth: "出生時",
    months: (n) => `生後${n}ヶ月`,
    years: (n, rest) => (rest === 0 ? `${n}歳` : `${n}歳${rest}ヶ月`),
  },
  zh: {
    birth: "出生时",
    months: (n) => `出生后${n}个月`,
    years: (n, rest) => (rest === 0 ? `${n}岁` : `${n}岁${rest}个月`),
  },
};

/** 0 → 출생 시 / <24 → 생후 N개월 / ≥24 → 만 ⌊N/12⌋세(나머지가 있으면 + N%12개월) (4개 언어, AC-6.3) */
export function formatMonthsLabel(months: number, locale: Locale): string {
  const labels = MONTHS_LABELS[locale];
  if (months === 0) return labels.birth;
  if (months >= 24) return labels.years(Math.floor(months / 12), months % 12);
  return labels.months(months);
}
