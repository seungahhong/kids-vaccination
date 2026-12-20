import { childLabel } from "@/lib/children";
import {
  addMonthsClamped,
  compareDay,
  isoDateToDate,
  toIsoDate,
} from "@/lib/date";
import { formatDisplayDate, formatItemTitle } from "@/lib/format";
import { generateSchedule, kindOf } from "@/lib/schedule";
import { formatMessage, translate } from "@/i18n/translate";
import type { TranslationKey } from "@/i18n/types";
import type {
  Child,
  IsoDate,
  Locale,
  ScheduleItemId,
  Vaccination,
} from "@/types";

// 접종·검진 알림 계획(2026-12-05 사용자 결정, 2026-12-10 검진도 같은 규칙). 순수 모듈이라 예약 자체는 하지 않고 "언제 무엇을 알릴지"만 정한다.
// - 접종마다 시작일 한 달 전, 종료일 한 달 전 오전 9시(REMINDER_HOUR)에 알린다. 종료일이 없거나 시작일과 같은 날이면 한 번이다.
// - 완료 체크한 접종과 지난 접종(상태 past)은 알리지 않는다. 알릴 시각이 이미 지난 알림도 뺀다.
// - 같은 날 알릴 것이 여럿이면(아이·접종을 가리지 않고) 알림 하나로 묶는다. 묶은 알림 본문은 MAX_BODY_LINES줄까지 쓰고 나머지는 "외 n건"이다.
// - iOS는 앱 하나가 예약해 둘 수 있는 알림이 64개까지라 가까운 날부터 MAX_SCHEDULED_REMINDERS개만 돌려준다.
//   앱을 열 때마다 다시 계획하므로 뒤의 알림은 앞의 알림이 지나면서 차례로 예약된다.
// - "한 달 전"은 addMonthsClamped(-1)이다(3/31의 한 달 전 = 2/28·29).

/** 알림 시각(로컬 시) */
export const REMINDER_HOUR = 9;
/** 시작일·종료일 몇 달 전에 알리는지 */
export const REMINDER_LEAD_MONTHS = 1;
/** 한 번에 예약하는 알림 수 상한(iOS 64개 제한에 여유를 둔다) */
export const MAX_SCHEDULED_REMINDERS = 60;
/** 묶은 알림 본문에 쓰는 최대 줄 수. 넘으면 마지막 줄이 "외 n건"이다 */
export const MAX_BODY_LINES = 4;

export type ReminderKind = "start" | "end";

/** 알림 하나에 들어가는 접종 한 건 */
export type ReminderEntry = {
  readonly childId: Child["id"];
  readonly itemId: ScheduleItemId;
  readonly kind: ReminderKind;
  /** 시작일 또는 종료일 */
  readonly targetDate: Date;
  /** 본문 한 줄 */
  readonly line: string;
};

/** 예약할 알림 하나(같은 날 알릴 것을 묶은 단위) */
export type ReminderNotification = {
  /** 알리는 날(로컬). 같은 날 알림은 하나라 식별자로도 쓴다 */
  readonly day: IsoDate;
  readonly fireAt: Date;
  readonly title: string;
  readonly body: string;
  readonly entries: readonly ReminderEntry[];
};

/** day(로컬)의 REMINDER_HOUR시 */
function atReminderHour(day: Date): Date {
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    REMINDER_HOUR
  );
}

/** targetDate 한 달 전 날의 REMINDER_HOUR시(로컬) */
export function reminderFireAt(targetDate: Date): Date {
  return atReminderHour(addMonthsClamped(targetDate, -REMINDER_LEAD_MONTHS));
}

type PendingEntry = ReminderEntry & { readonly fireAt: Date };

/** 본문 한 줄 문구. 검진은 "접종할 수 있어요" 대신 "검진받을 수 있어요"다(2026-12-10) */
const LINE_KEYS = {
  vaccine: { start: "reminders.startLine", end: "reminders.endLine" },
  checkup: {
    start: "reminders.checkupStartLine",
    end: "reminders.checkupEndLine",
  },
} as const satisfies Readonly<
  Record<string, Readonly<Record<ReminderKind, TranslationKey>>>
>;

function entriesOf(
  child: Child,
  vaccinations: readonly Vaccination[],
  locale: Locale,
  now: Date,
  showChild: boolean
): PendingEntry[] {
  const completed = new Set(child.completed);
  const items = generateSchedule(
    isoDateToDate(child.birthdate),
    vaccinations,
    now
  );
  const entries: PendingEntry[] = [];

  for (const item of items) {
    if (item.status === "past" || completed.has(item.id)) continue;
    const doseLabel = formatItemTitle(item, locale);
    const vaccine = kindOf(item) === "vaccination";
    const name = showChild ? `${childLabel(child)} · ${doseLabel}` : doseLabel;
    const targets: [ReminderKind, Date][] = [["start", item.scheduledDate]];
    const end = item.scheduledEndDate;
    if (end !== undefined && compareDay(end, item.scheduledDate) !== 0) {
      targets.push(["end", end]);
    }

    for (const [kind, targetDate] of targets) {
      const fireAt = reminderFireAt(targetDate);
      if (fireAt.getTime() <= now.getTime()) continue;
      entries.push({
        childId: child.id,
        itemId: item.id,
        kind,
        targetDate,
        fireAt,
        line: formatMessage(
          translate(locale, LINE_KEYS[vaccine ? "vaccine" : "checkup"][kind]),
          { name, date: formatDisplayDate(targetDate, locale) }
        ),
      });
    }
  }
  return entries;
}

function bodyOf(entries: readonly ReminderEntry[], locale: Locale): string {
  if (entries.length <= MAX_BODY_LINES) {
    return entries.map((entry) => entry.line).join("\n");
  }
  const shown = entries.slice(0, MAX_BODY_LINES - 1).map((entry) => entry.line);
  const more = formatMessage(translate(locale, "reminders.more"), {
    count: entries.length - shown.length,
  });
  return [...shown, more].join("\n");
}

/**
 * 저장된 아이 전원의 접종 알림 계획. 가까운 날부터 정렬하고 같은 날 알림은 하나로 묶으며,
 * 최대 MAX_SCHEDULED_REMINDERS개다. 아이를 2명 이상 저장했으면 줄마다 아이 이름표(childLabel)를 붙인다.
 */
export function planReminders(
  children: readonly Child[],
  vaccinations: readonly Vaccination[],
  locale: Locale,
  now: Date
): ReminderNotification[] {
  const showChild = children.length > 1;
  const byDay = new Map<IsoDate, PendingEntry[]>();

  for (const child of children) {
    for (const entry of entriesOf(
      child,
      vaccinations,
      locale,
      now,
      showChild
    )) {
      const day = toIsoDate(entry.fireAt);
      const list = byDay.get(day);
      if (list === undefined) byDay.set(day, [entry]);
      else list.push(entry);
    }
  }

  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .slice(0, MAX_SCHEDULED_REMINDERS)
    .map(([day, pending]) => {
      const sorted = [...pending].sort(
        (a, b) => a.targetDate.getTime() - b.targetDate.getTime()
      );
      const entries: ReminderEntry[] = sorted.map((entry) => ({
        childId: entry.childId,
        itemId: entry.itemId,
        kind: entry.kind,
        targetDate: entry.targetDate,
        line: entry.line,
      }));
      return {
        day,
        // 같은 날 알림은 모두 같은 시각(그날 REMINDER_HOUR시)이다
        fireAt: atReminderHour(isoDateToDate(day)),
        title:
          entries.length === 1
            ? translate(locale, "reminders.title")
            : formatMessage(translate(locale, "reminders.groupTitle"), {
                count: entries.length,
              }),
        body: bodyOf(entries, locale),
        entries,
      };
    });
}
