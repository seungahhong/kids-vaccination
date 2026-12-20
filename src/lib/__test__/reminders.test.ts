import { isChildId } from "@/lib/children";
import { toIsoDate } from "@/lib/date";
import {
  MAX_BODY_LINES,
  MAX_SCHEDULED_REMINDERS,
  planReminders,
  REMINDER_HOUR,
  reminderFireAt,
} from "@/lib/reminders";
import { VACCINATIONS } from "@/lib/vaccinationData";
import type {
  Child,
  ChildId,
  IsoDate,
  LocalizedText,
  ScheduleItemId,
  Vaccination,
} from "@/types";
import { day, FIXED_NOW } from "../../../test-utils/render";

// 접종 알림 계획(2026-12-05 사용자 결정): 시작일·종료일 한 달 전 오전 9시, 완료 체크·지난 접종 제외, 같은 날은 한 알림으로 묶음.
// 날짜는 toIsoDate 문자열로 비교해 서울·뉴욕 두 시간대에서 모두 통과한다.

function childId(value: string): ChildId {
  if (!isChildId(value)) throw new Error(`아이 id 형식이 아니다: ${value}`);
  return value;
}

function child(
  id: string,
  birthdate: string,
  extra: { name?: string; completed?: ScheduleItemId[] } = {}
): Child {
  return {
    id: childId(id),
    birthdate: toIsoDate(day(birthdate)),
    completed: extra.completed ?? [],
    ...(extra.name === undefined ? {} : { name: extra.name }),
  };
}

function text(ko: string): LocalizedText {
  return { ko, en: ko, ja: ko, zh: ko };
}

/** 회차 하나짜리 시험용 백신 */
function vaccine(
  id: string,
  minMonths: number,
  maxMonths?: number
): Vaccination {
  return {
    id,
    name: text(`백신${id.toUpperCase()}`),
    disease: text("질병"),
    category: "national",
    doses: [
      {
        doseNumber: 1,
        recommendedAge: {
          minMonths,
          ...(maxMonths === undefined ? {} : { maxMonths }),
          label: text("월령"),
        },
      },
    ],
    description: text(""),
    detailedDescription: text(""),
    sideEffects: text(""),
    notes: text(""),
  };
}

/** 알림 요약: [알리는 날, 시각(시), 항목 "itemId:kind"] */
function summary(
  plan: ReturnType<typeof planReminders>
): [IsoDate, number, string[]][] {
  return plan.map((reminder) => [
    reminder.day,
    reminder.fireAt.getHours(),
    reminder.entries.map((entry) => `${entry.itemId}:${entry.kind}`),
  ]);
}

describe("reminderFireAt — 한 달 전 오전 9시", () => {
  it("2027-03-15의 알림은 2027-02-15 9시, 3/31은 말일로 고정해 2/28 9시다", () => {
    const fireAt = reminderFireAt(day("2027-03-15"));
    expect(toIsoDate(fireAt)).toBe("2027-02-15");
    expect(fireAt.getHours()).toBe(REMINDER_HOUR);
    expect(fireAt.getMinutes()).toBe(0);
    expect(toIsoDate(reminderFireAt(day("2027-03-31")))).toBe("2027-02-28");
  });
});

describe("planReminders — 무엇을 언제 알리는지", () => {
  // FIXED_NOW = 2026-10-18 15:00. 생년월일 2026-10-01이면 2개월 = 2026-12-01, 4개월 = 2027-02-01
  const birth = "2026-10-01";

  it("시작일과 종료일이 다르면 각각 한 달 전에 알리고, 종료일이 없으면 시작일 한 달 전에만 알린다", () => {
    const plan = planReminders(
      [child("c1", birth)],
      [vaccine("a", 2, 4), vaccine("b", 6)],
      "ko",
      FIXED_NOW
    );

    expect(summary(plan)).toEqual([
      ["2026-11-01", 9, ["a-1:start"]],
      ["2027-01-01", 9, ["a-1:end"]],
      ["2027-03-01", 9, ["b-1:start"]],
    ]);
  });

  it("종료일이 시작일과 같은 날이면 한 번만 알린다", () => {
    const plan = planReminders(
      [child("c1", birth)],
      [vaccine("a", 2, 2)],
      "ko",
      FIXED_NOW
    );

    expect(summary(plan)).toEqual([["2026-11-01", 9, ["a-1:start"]]]);
  });

  it("완료 체크한 접종은 알리지 않는다", () => {
    const plan = planReminders(
      [child("c1", birth, { completed: ["a-1"] })],
      [vaccine("a", 2, 4), vaccine("b", 6)],
      "ko",
      FIXED_NOW
    );

    expect(summary(plan)).toEqual([["2027-03-01", 9, ["b-1:start"]]]);
  });

  it("지난 접종(종료일이 오늘보다 앞)은 알리지 않고, 알릴 시각이 이미 지난 알림도 뺀다", () => {
    // 생년월일 2026-06-10: a(0~2개월) 종료 2026-08-10 → 지남. b(4~6개월) 시작 2026-10-10은 지났고 종료 2026-12-10은 남음
    // → 시작일 알림(2026-09-10)은 이미 지나 빠지고 종료일 알림(2026-11-10)만 남는다
    const plan = planReminders(
      [child("c1", "2026-06-10")],
      [vaccine("a", 0, 2), vaccine("b", 4, 6)],
      "ko",
      FIXED_NOW
    );

    expect(summary(plan)).toEqual([["2026-11-10", 9, ["b-1:end"]]]);
  });

  it("오늘 9시 알림은 9시 전이면 넣고, 9시가 지났으면 뺀다", () => {
    // 생년월일 2026-09-18 + 2개월 = 2026-11-18 → 알림 2026-10-18 9시(오늘)
    const children = [child("c1", "2026-09-18")];
    const vaccinations = [vaccine("a", 2)];

    expect(
      summary(
        planReminders(children, vaccinations, "ko", new Date(2026, 9, 18, 8))
      )
    ).toEqual([["2026-10-18", 9, ["a-1:start"]]]);
    expect(
      planReminders(children, vaccinations, "ko", new Date(2026, 9, 18, 9))
    ).toEqual([]);
  });

  it("아이가 없으면 알림이 없다", () => {
    expect(planReminders([], VACCINATIONS, "ko", FIXED_NOW)).toEqual([]);
  });
});

describe("planReminders — 같은 날 알림 묶기", () => {
  it("같은 날 알릴 것이 여럿이면(아이 2명 포함) 알림 하나로 묶고, 제목은 건수, 본문은 줄마다 아이 이름표 · 접종이다", () => {
    const plan = planReminders(
      [child("c1", "2026-10-01", { name: "서준" }), child("c2", "2026-10-01")],
      [vaccine("a", 2), vaccine("b", 2, 4)],
      "ko",
      FIXED_NOW
    );

    expect(plan.map((reminder) => reminder.day)).toEqual([
      "2026-11-01",
      "2027-01-01",
    ]);
    const [first] = plan;
    expect(first?.entries).toHaveLength(4);
    expect(first?.title).toBe("접종·검진 알림 4건");
    expect(first?.body.split("\n")).toEqual([
      "서준 · 백신A 1차: 한 달 뒤 2026년 12월 1일부터 접종할 수 있어요",
      "서준 · 백신B 1차: 한 달 뒤 2026년 12월 1일부터 접종할 수 있어요",
      "2026-10-01 · 백신A 1차: 한 달 뒤 2026년 12월 1일부터 접종할 수 있어요",
      "2026-10-01 · 백신B 1차: 한 달 뒤 2026년 12월 1일부터 접종할 수 있어요",
    ]);
  });

  it("한 건이면 제목이 '접종·검진 알림'이고, 아이가 1명이면 줄에 아이 이름표를 붙이지 않는다. 종료일 줄은 기간이 끝난다는 문구다", () => {
    const plan = planReminders(
      [child("c1", "2026-10-01", { name: "서준" })],
      [vaccine("a", 2, 4)],
      "ko",
      FIXED_NOW
    );

    expect(plan.map(({ title, body }) => [title, body])).toEqual([
      [
        "접종·검진 알림",
        "백신A 1차: 한 달 뒤 2026년 12월 1일부터 접종할 수 있어요",
      ],
      [
        "접종·검진 알림",
        "백신A 1차: 한 달 뒤 2027년 2월 1일에 권장 접종 기간이 끝나요",
      ],
    ]);
  });

  it(`묶은 알림이 ${MAX_BODY_LINES}건을 넘으면 본문은 앞 ${MAX_BODY_LINES - 1}줄 + '외 n건'이다`, () => {
    const vaccinations = ["a", "b", "c", "d", "e", "f"].map((id) =>
      vaccine(id, 2)
    );
    const [reminder] = planReminders(
      [child("c1", "2026-10-01")],
      vaccinations,
      "ko",
      FIXED_NOW
    );

    expect(reminder?.title).toBe("접종·검진 알림 6건");
    expect(reminder?.body.split("\n")).toEqual([
      "백신A 1차: 한 달 뒤 2026년 12월 1일부터 접종할 수 있어요",
      "백신B 1차: 한 달 뒤 2026년 12월 1일부터 접종할 수 있어요",
      "백신C 1차: 한 달 뒤 2026년 12월 1일부터 접종할 수 있어요",
      "외 3건",
    ]);
  });

  it("영어면 영어 문구와 날짜 표기다", () => {
    const vaccinations = ["a", "b", "c", "d", "e"].map((id) => vaccine(id, 2));
    const [reminder] = planReminders(
      [child("c1", "2026-10-01")],
      vaccinations,
      "en",
      FIXED_NOW
    );

    expect(reminder?.title).toBe("5 vaccination & checkup reminders");
    expect(reminder?.body.split("\n").at(-1)).toBe("and 2 more");
  });
});

describe("planReminders — 실제 접종 데이터와 상한", () => {
  it(`실제 데이터·아이 10명이어도 가까운 날부터 ${MAX_SCHEDULED_REMINDERS}개까지이고, 날짜가 겹치지 않으며 모두 지금 뒤다`, () => {
    const children = Array.from({ length: 10 }, (_, index) =>
      child(`c${index + 1}`, `2026-0${(index % 9) + 1}-1${index % 10}`)
    );
    const plan = planReminders(children, VACCINATIONS, "ko", FIXED_NOW);
    const days = plan.map((reminder) => reminder.day);

    expect(plan).toHaveLength(MAX_SCHEDULED_REMINDERS);
    expect(new Set(days).size).toBe(days.length);
    expect([...days].sort()).toEqual(days);
    for (const reminder of plan) {
      expect(reminder.fireAt.getTime()).toBeGreaterThan(FIXED_NOW.getTime());
      expect(toIsoDate(reminder.fireAt)).toBe(reminder.day);
    }
  });

  it("생년월일 2026-04-30이면 알림이 있고, 묶인 항목마다 그 시작일·종료일의 한 달 전이 알리는 날이다", () => {
    const plan = planReminders(
      [child("c1", "2026-04-30")],
      VACCINATIONS,
      "ko",
      FIXED_NOW
    );

    expect(plan.length).toBeGreaterThan(0);
    for (const reminder of plan) {
      for (const entry of reminder.entries) {
        expect(
          toIsoDate(reminderFireAt(entry.targetDate)) === reminder.day
        ).toBe(true);
      }
    }
  });
});
