import rawCheckups from "@/data/checkups.json";
import { isChildId } from "@/lib/children";
import { toIsoDate } from "@/lib/date";
import { formatItemTitle, ROUND_LABELS } from "@/lib/format";
import { planReminders } from "@/lib/reminders";
import {
  calculateScheduleDate,
  filterScheduleByKind,
  generateSchedule,
  groupScheduleByAge,
  isSoonPending,
  kindOf,
  soonCountsByChild,
  totalSoon,
} from "@/lib/schedule";
import {
  CHECKUPS,
  laterIsoDate,
  loadCheckupData,
  mergeScheduleEntries,
  SCHEDULE_DATA_UPDATED_AT,
  SCHEDULE_ENTRIES,
  VACCINATIONS,
  validateVaccinationData,
} from "@/lib/vaccinationData";
import type { Child, ScheduleItem, ScheduleItemId } from "@/types";
import { day, FIXED_NOW } from "../../../test-utils/render";

// 건강검진·구강검진(2026-12-10 사용자 결정). 근거는 .claude/reports/research/2026-12-10-child-health-checkups.json:
// 영유아 건강검진 8회·구강검진 4회는 보건복지부 고시 「건강검진 실시기준」 제8조②, 학생 건강검진 초1·초4·중1·고1은 학교보건법 제7조②.
// 날짜는 toIsoDate 문자열로 비교해 서울·뉴욕 두 시간대에서 모두 통과한다.

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 실제 checkups.json의 깊은 복사본. 한 곳만 손상시켜 음성 사본을 만든다 */
function cloneCheckups(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(rawCheckups));
}

function entryAt(root: Record<string, unknown>, index: number) {
  const list = root.checkups;
  if (!Array.isArray(list)) throw new Error("checkups가 배열이 아니다");
  const item: unknown = list[index];
  if (!isRecord(item)) throw new Error(`checkups[${index}]가 없다`);
  return item;
}

function ageAt(root: Record<string, unknown>, entry: number, dose: number) {
  const doses = entryAt(root, entry).doses;
  if (!Array.isArray(doses)) throw new Error("doses가 배열이 아니다");
  const item: unknown = doses[dose];
  if (!isRecord(item) || !isRecord(item.recommendedAge)) {
    throw new Error("recommendedAge가 없다");
  }
  return item.recommendedAge;
}

/** checkups.json 모양을 validateVaccinationData가 읽는 모양으로 바꿔 검증한다 */
function validateCheckups(root: Record<string, unknown>) {
  return validateVaccinationData({
    updatedAt: root.updatedAt,
    vaccinations: root.checkups,
  });
}

function itemOf(items: readonly ScheduleItem[], id: string): ScheduleItem {
  const found = items.find((item) => item.id === id);
  if (found === undefined) throw new Error(`일정에 ${id}가 없다`);
  return found;
}

function rangeOf(item: ScheduleItem): string {
  const end = item.scheduledEndDate;
  return `${toIsoDate(item.scheduledDate)}~${end === undefined ? "" : toIsoDate(end)}`;
}

describe("검진 데이터(checkups.json)", () => {
  it("검증을 통과하고 4종 20회차다: 영유아 건강검진 8 · 영유아 구강검진 4 · 학생 건강검진 4 · 초등학생 구강검진 4", () => {
    expect(validateCheckups(cloneCheckups()).ok).toBe(true);
    expect(
      CHECKUPS.map(({ id, kind, doses }) => [id, kind, doses.length])
    ).toEqual([
      ["infant-checkup", "checkup", 8],
      ["infant-dental", "dental", 4],
      ["school-checkup", "checkup", 4],
      ["elementary-dental", "dental", 4],
    ]);
  });

  it("고시 제8조②의 월령 구간을 그대로 담는다(1차만 생후 14~35일)", () => {
    const [infant, dental] = CHECKUPS;
    expect(
      infant?.doses.map(({ recommendedAge: { minMonths, maxMonths } }) => [
        minMonths,
        maxMonths,
      ])
    ).toEqual([
      [0, 1],
      [4, 6],
      [9, 12],
      [18, 24],
      [30, 36],
      [42, 48],
      [54, 60],
      [66, 71],
    ]);
    expect(infant?.doses[0]?.recommendedAge.period).toEqual({
      type: "days",
      minDays: 14,
      maxDays: 35,
    });
    expect(
      dental?.doses.map(({ recommendedAge: { minMonths, maxMonths } }) => [
        minMonths,
        maxMonths,
      ])
    ).toEqual([
      [18, 29],
      [30, 41],
      [42, 53],
      [54, 65],
    ]);
  });

  it("검진에는 질병·부작용이 없고, 일정 목록은 접종 14종 뒤에 검진 4종을 이어 붙인 18종 61회차다", () => {
    for (const entry of CHECKUPS) {
      expect(entry.disease).toBeUndefined();
      expect(entry.sideEffects).toBeUndefined();
    }
    expect(SCHEDULE_ENTRIES).toEqual([...VACCINATIONS, ...CHECKUPS]);
    expect(
      SCHEDULE_ENTRIES.reduce((sum, entry) => sum + entry.doses.length, 0)
    ).toBe(61);
    expect(SCHEDULE_DATA_UPDATED_AT).toBe("2026-12-19");
  });

  it.each<[string, (root: Record<string, unknown>) => void, string]>([
    [
      "기간 방식이 객체가 아니다",
      (root) => {
        ageAt(root, 0, 1).period = "throughMaxMonth";
      },
      "period: 객체여야 한다",
    ],
    [
      "모르는 기간 방식",
      (root) => {
        ageAt(root, 0, 1).period = { type: "weeks" };
      },
      "period.type",
    ],
    [
      "일 단위 끝이 시작보다 앞",
      (root) => {
        ageAt(root, 0, 0).period = { type: "days", minDays: 35, maxDays: 14 };
      },
      "0 ≤ minDays ≤ maxDays",
    ],
    [
      "throughMaxMonth인데 끝 월령이 없다",
      (root) => {
        delete ageAt(root, 0, 1).maxMonths;
      },
      "throughMaxMonth는 maxMonths가 있어야 한다",
    ],
    [
      "학년 순서가 음수",
      (root) => {
        ageAt(root, 2, 0).period = { type: "schoolYear", gradeIndex: -1 };
      },
      "gradeIndex: 0 이상 정수",
    ],
    [
      "일정 id가 완료 기록 형식이 아니다",
      (root) => {
        entryAt(root, 0).id = "infant_checkup";
      },
      "완료 기록 형식",
    ],
    [
      "모르는 종류",
      (root) => {
        entryAt(root, 0).kind = "eye";
      },
      "kind: 있으면",
    ],
    [
      "검진에 둔 질병 글이 4개 언어가 아니다",
      (root) => {
        entryAt(root, 0).disease = { ko: "질병" };
      },
      "disease.en",
    ],
    [
      "회차 이름이 4개 언어가 아니다",
      (root) => {
        const doses = entryAt(root, 2).doses;
        if (Array.isArray(doses) && isRecord(doses[0])) {
          doses[0].title = { ko: "초1" };
        }
      },
      "title.en",
    ],
  ])("%s이면 검증에 실패한다", (_, corrupt, message) => {
    const root = cloneCheckups();
    corrupt(root);
    const result = validateCheckups(root);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join("; ")).toContain(message);
  });

  it("백신(kind 없음)은 질병·부작용이 필수다", () => {
    const root = cloneCheckups();
    delete entryAt(root, 0).kind;
    const result = validateCheckups(root);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join("; ")).toContain("disease: LocalizedText");
    expect(result.errors.join("; ")).toContain("sideEffects: LocalizedText");
  });

  it("loadCheckupData는 checkups 목록을 읽고, 손상되었거나 객체가 아니면 throw한다", () => {
    expect(loadCheckupData(rawCheckups).vaccinations).toEqual(CHECKUPS);
    const root = cloneCheckups();
    ageAt(root, 0, 1).period = { type: "weeks" };
    expect(() => loadCheckupData(root)).toThrow("checkups.json 검증 실패");
    expect(() => loadCheckupData(null)).toThrow("checkups.json 검증 실패");
  });

  it("mergeScheduleEntries는 접종과 검진 id가 겹치면 throw하고, laterIsoDate는 둘 중 늦은 날이다", () => {
    expect(() => mergeScheduleEntries(VACCINATIONS, VACCINATIONS)).toThrow(
      "접종·검진 id 중복: 'bcg'"
    );
    const early = toIsoDate(day("2026-11-07"));
    const late = toIsoDate(day("2026-12-10"));
    expect(laterIsoDate(early, late)).toBe(late);
    expect(laterIsoDate(late, early)).toBe(late);
    expect(laterIsoDate(late, late)).toBe(late);
  });
});

describe("검진 기간 계산(calculateScheduleDate)", () => {
  it.each([
    // 1차: 생후 14일 ~ 35일(고시 별표 3 각주 1)
    ["2026-04-30", "infant-checkup-1", "2026-05-14~2026-06-04"],
    // 4~6개월: 4개월이 되는 날 ~ 7개월이 되는 날의 전날
    ["2026-04-30", "infant-checkup-2", "2026-08-30~2026-11-29"],
    ["2026-04-30", "infant-checkup-3", "2027-01-30~2027-05-29"],
    ["2026-04-30", "infant-dental-1", "2027-10-30~2028-10-29"],
    ["2026-04-30", "infant-checkup-8", "2031-10-30~2032-04-29"],
    // 말일생: 월 덧셈은 말일 고정(addMonthsClamped), 끝날은 그 전날
    ["2024-01-31", "infant-checkup-1", "2024-02-14~2024-03-06"],
    ["2024-01-31", "infant-checkup-2", "2024-05-31~2024-08-30"],
    ["2025-07-31", "infant-checkup-2", "2025-11-30~2026-02-27"],
    // 학년 기준: 출생 연도 + 7년 3월 1일 입학, 학년도는 3월 1일 ~ 이듬해 2월 말일
    ["2026-04-30", "school-checkup-1", "2033-03-01~2034-02-28"],
    ["2026-04-30", "school-checkup-4", "2042-03-01~2043-02-28"],
    ["2020-01-01", "school-checkup-1", "2027-03-01~2028-02-29"],
    ["2020-12-31", "school-checkup-2", "2030-03-01~2031-02-28"],
    // 초등학생 구강검진(2026-12-19): 초1·초4는 학생 건강검진 안이라 2·3·5·6학년 학년도
    ["2026-04-30", "elementary-dental-1", "2034-03-01~2035-02-28"],
    ["2026-04-30", "elementary-dental-2", "2035-03-01~2036-02-29"],
    ["2026-04-30", "elementary-dental-3", "2037-03-01~2038-02-28"],
    ["2026-04-30", "elementary-dental-4", "2038-03-01~2039-02-28"],
  ])("생년월일 %s의 %s는 %s다", (birthdate, id, expected) => {
    const items = generateSchedule(day(birthdate), CHECKUPS, FIXED_NOW);
    expect(rangeOf(itemOf(items, id))).toBe(expected);
  });

  it("period가 없으면 접종 규칙(maxMonths개월이 되는 날이 끝)이고, throughMaxMonth인데 maxMonths가 없으면 끝날이 없다", () => {
    const birth = day("2026-04-30");
    const vaccine = calculateScheduleDate(birth, {
      minMonths: 4,
      maxMonths: 6,
    });
    expect(toIsoDate(vaccine.start)).toBe("2026-08-30");
    expect(vaccine.end && toIsoDate(vaccine.end)).toBe("2026-10-30");
    const open = calculateScheduleDate(birth, {
      minMonths: 4,
      period: { type: "throughMaxMonth" },
    });
    expect(toIsoDate(open.start)).toBe("2026-08-30");
    expect(open.end).toBeUndefined();
  });

  it("상태는 접종과 같은 규칙이다: 2026-04-30생은 2026-10-18에 1차 지남 · 2차 곧(기간 중) · 3차 예정", () => {
    const items = generateSchedule(day("2026-04-30"), CHECKUPS, FIXED_NOW);
    expect(
      ["infant-checkup-1", "infant-checkup-2", "infant-checkup-3"].map(
        (id) => itemOf(items, id).status
      )
    ).toEqual(["past", "soon", "upcoming"]);
  });

  it("만 20세 미만까지 고를 수 있으므로 11세 아이는 초4 검진이 지났고 중1·고1이 남는다", () => {
    const items = generateSchedule(day("2015-06-15"), CHECKUPS, FIXED_NOW);
    expect(
      items
        .filter((item) => item.vaccination.id === "school-checkup")
        .map((item) => `${item.id}:${item.status}`)
    ).toEqual([
      "school-checkup-1:past",
      "school-checkup-2:past",
      "school-checkup-3:upcoming",
      "school-checkup-4:upcoming",
    ]);
  });

  it("초등학생 구강검진은 초2·초3·초5·초6이고(초1·초4는 학생 건강검진에 구강검사가 들어 있다) 2015-06-15생(초5)은 2026-10-18에 초2·초3 지남 · 초5 곧 검진(학년도 중) · 초6 예정이다", () => {
    const dental = CHECKUPS.find((entry) => entry.id === "elementary-dental");
    expect(
      dental?.doses.map(({ recommendedAge: { period } }) =>
        period?.type === "schoolYear" ? period.gradeIndex + 1 : undefined
      )
    ).toEqual([2, 3, 5, 6]);
    const items = generateSchedule(day("2015-06-15"), CHECKUPS, FIXED_NOW);
    expect(
      items
        .filter((item) => item.vaccination.id === "elementary-dental")
        .map((item) => `${item.id}:${item.status}`)
    ).toEqual([
      "elementary-dental-1:past",
      "elementary-dental-2:past",
      "elementary-dental-3:soon",
      "elementary-dental-4:upcoming",
    ]);
  });
});

describe("월령 그룹과 종류 필터", () => {
  const items = generateSchedule(
    day("2026-04-30"),
    SCHEDULE_ENTRIES,
    FIXED_NOW
  );

  it("월령 그룹 기준(ageMonths)은 보통 minMonths이고, 학년 기준은 생년월일부터 시작일까지 꽉 찬 개월 수다", () => {
    expect(itemOf(items, "infant-checkup-1").ageMonths).toBe(0);
    expect(itemOf(items, "infant-dental-2").ageMonths).toBe(30);
    // 2026-04-30 → 2033-03-01: 82개월(만 6세 10개월)
    expect(itemOf(items, "school-checkup-1").ageMonths).toBe(82);
    const groups = groupScheduleByAge(items);
    const schoolGroup = groups.find((group) => group.minMonths === 82);
    expect(schoolGroup?.items.map((item) => item.id)).toEqual([
      "school-checkup-1",
    ]);
    // 같은 월령·시작일이면 데이터 순서다(generateSchedule의 2단 키 정렬)
    expect(
      groups.find((group) => group.minMonths === 30)?.items.map((i) => i.id)
    ).toEqual(["infant-checkup-5", "infant-dental-2"]);
  });

  it("kindOf는 kind가 없으면 vaccination이고, filterScheduleByKind는 탭별로 거른다(검진 = 건강검진 + 구강검진, 입력 불변)", () => {
    expect(kindOf(itemOf(items, "bcg-1"))).toBe("vaccination");
    expect(kindOf(itemOf(items, "infant-dental-1"))).toBe("dental");
    expect(filterScheduleByKind(items, "vaccination")).toHaveLength(41);
    const checkups = filterScheduleByKind(items, "checkup");
    expect(checkups).toHaveLength(20);
    expect(new Set(checkups.map(kindOf))).toEqual(
      new Set(["checkup", "dental"])
    );
    expect(items).toHaveLength(61);
  });
});

describe("곧 해야 할 일정 수(soonCountsByChild·totalSoon, 2026-12-13 탭·칩 배지)", () => {
  function childOf(
    id: string,
    birthdate: string,
    completed: ScheduleItemId[] = []
  ): Child {
    if (!isChildId(id)) throw new Error("아이 id 형식이 아니다");
    return { id, birthdate: toIsoDate(day(birthdate)), completed };
  }

  it("아이마다 접종·검진 탭별로 곧(30일 안) 항목 중 완료 체크하지 않은 것만 센다", () => {
    const a = childOf("c1", "2021-01-07");
    const b = childOf("c2", "2025-12-01");
    const counts = soonCountsByChild([a, b], SCHEDULE_ENTRIES, FIXED_NOW);
    const soonOf = (birthdate: string) =>
      generateSchedule(day(birthdate), SCHEDULE_ENTRIES, FIXED_NOW).filter(
        (item) => item.status === "soon"
      );
    const soonA = soonOf("2021-01-07");
    expect(counts.get(a.id)).toEqual({
      vaccination: soonA.filter((i) => kindOf(i) === "vaccination").length,
      checkup: soonA.filter((i) => kindOf(i) !== "vaccination").length,
    });
    expect(counts.get(a.id)?.checkup).toBeGreaterThan(0);
    expect([...counts.keys()]).toEqual([a.id, b.id]);

    // 완료 체크한 곧 항목은 빠진다
    const firstSoon = soonA.find((i) => kindOf(i) === "vaccination");
    if (firstSoon === undefined) throw new Error("곧 접종 항목이 없다");
    const checked = childOf("c1", "2021-01-07", [firstSoon.id]);
    expect(
      soonCountsByChild([checked], SCHEDULE_ENTRIES, FIXED_NOW).get(checked.id)
        ?.vaccination
    ).toBe((counts.get(a.id)?.vaccination ?? 0) - 1);
  });

  it("isSoonPending은 soon이면서 완료 기록이 없을 때만 참이다", () => {
    const schedule = generateSchedule(
      day("2021-01-07"),
      SCHEDULE_ENTRIES,
      FIXED_NOW
    );
    const soon = schedule.find((i) => i.status === "soon");
    if (soon === undefined) throw new Error("곧 항목이 없다");
    expect(isSoonPending(soon, new Set())).toBe(true);
    expect(isSoonPending(soon, new Set([soon.id]))).toBe(false);
    // 지난 항목(BCG 1차)은 세지 않는다
    expect(isSoonPending(itemOf(schedule, "bcg-1"), new Set())).toBe(false);
  });

  it("totalSoon은 모든 아이의 그 탭 수를 더하고, 아이가 없으면 0이다", () => {
    const a = childOf("c1", "2021-01-07");
    const b = childOf("c2", "2025-12-01");
    const counts = soonCountsByChild([a, b], SCHEDULE_ENTRIES, FIXED_NOW);
    expect(totalSoon(counts, "vaccination")).toBe(
      (counts.get(a.id)?.vaccination ?? 0) +
        (counts.get(b.id)?.vaccination ?? 0)
    );
    expect(totalSoon(counts, "checkup")).toBe(
      (counts.get(a.id)?.checkup ?? 0) + (counts.get(b.id)?.checkup ?? 0)
    );
    expect(
      totalSoon(soonCountsByChild([], SCHEDULE_ENTRIES, FIXED_NOW), "checkup")
    ).toBe(0);
  });
});

describe("검진 이름(formatItemTitle)", () => {
  const items = generateSchedule(
    day("2026-04-30"),
    SCHEDULE_ENTRIES,
    FIXED_NOW
  );

  it.each([
    ["bcg-1", "ko", "BCG(피내용) 1차"],
    ["bcg-1", "en", "BCG (Intradermal) Dose 1"],
    ["infant-checkup-1", "ko", "영유아 건강검진 1차"],
    ["infant-checkup-1", "en", "Infant health checkup Round 1"],
    ["infant-dental-2", "ja", "乳幼児歯科健診 2回目"],
    ["infant-dental-2", "zh", "婴幼儿口腔检查 第2次"],
    ["school-checkup-1", "ko", "학생 건강검진 (초등학교 1학년)"],
    [
      "school-checkup-3",
      "en",
      "Student health checkup (Middle school grade 1)",
    ],
    ["school-checkup-2", "ja", "児童生徒健康診断（小学4年）"],
    ["school-checkup-4", "zh", "学生健康检查（高中一年级）"],
  ] as const)("%s(%s) → %s", (id, locale, expected) => {
    expect(formatItemTitle(itemOf(items, id), locale)).toBe(expected);
  });

  it("ROUND_LABELS는 4개 언어의 차수 함수다", () => {
    expect(ROUND_LABELS.ko(3)).toBe("3차");
    expect(ROUND_LABELS.en(3)).toBe("Round 3");
    expect(ROUND_LABELS.ja(3)).toBe("3回目");
    expect(ROUND_LABELS.zh(3)).toBe("第3次");
  });
});

describe("검진 알림(planReminders)", () => {
  /** `${id}-${회차}`. 검진 id에는 '-'가 있어(infant-checkup) 문자열 리터럴은 ScheduleItemId 템플릿 타입에 맞지 않는다 */
  function itemId(vaccinationId: string, doseNumber: number): ScheduleItemId {
    return `${vaccinationId}-${doseNumber}`;
  }

  function child(completed: ScheduleItemId[] = []): Child {
    const id = "c1";
    if (!isChildId(id)) throw new Error("아이 id 형식이 아니다");
    return { id, birthdate: toIsoDate(day("2026-04-30")), completed };
  }

  it("검진도 시작일·종료일 한 달 전 오전 9시에 알리고, 문구는 '검진받을 수 있어요'·'검진 기간이 끝나요'다", () => {
    const plan = planReminders([child()], CHECKUPS, "ko", FIXED_NOW);
    const lines = plan.flatMap((reminder) =>
      reminder.entries.map(
        (entry) => `${toIsoDate(reminder.fireAt)} ${entry.itemId} ${entry.line}`
      )
    );
    // 2차는 기간 중이라 시작일 알림 시각이 지났고, 끝날(2026-11-29) 한 달 전만 남는다
    expect(lines[0]).toBe(
      "2026-10-29 infant-checkup-2 영유아 건강검진 2차: 한 달 뒤 2026년 11월 29일에 검진 기간이 끝나요"
    );
    expect(lines).toContain(
      "2026-12-30 infant-checkup-3 영유아 건강검진 3차: 한 달 뒤 2027년 1월 30일부터 검진받을 수 있어요"
    );
    expect(plan[0]?.fireAt.getHours()).toBe(9);
    expect(plan[0]?.title).toBe("접종·검진 알림");
  });

  it("완료 체크한 검진은 알리지 않는다", () => {
    const plan = planReminders(
      [child([itemId("infant-checkup", 2)])],
      CHECKUPS,
      "en",
      FIXED_NOW
    );
    const ids = plan.flatMap((reminder) =>
      reminder.entries.map((entry) => entry.itemId)
    );
    expect(ids).not.toContain("infant-checkup-2");
    expect(plan[0]?.body).toBe(
      "Infant health checkup Round 3: checkup available from January 30, 2027, one month from now"
    );
  });
});
