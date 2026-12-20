import {
  decodeCompletion,
  isScheduleItemId,
  NO_COMPLETIONS,
} from "@/lib/completion";
import { SCHEDULE_ENTRIES } from "@/lib/vaccinationData";

// 접종 완료 기록 도우미(FR-14). v1.7(FR-16)부터 완료 기록은 아이마다 아이 목록 안에 들어가고(src/lib/__test__/children.test.ts),
// 여기서는 일정 항목 id 가드와 예전(v1.6까지) 단독 키 형식 `${생년월일}|${id},…`를 읽는 decodeCompletion을 본다.
// decodeCompletion은 예전 데이터를 아이 1명으로 옮길 때만 쓰고(AC-21.7), 손상 값은 null이라 체크 없이 옮긴다.

describe("AC-21.7 예전 완료 기록 decode — 손상 값은 null", () => {
  it.each([
    "",
    "abc",
    "2026-04-30",
    "2026-02-30|hepb-3",
    "2026-4-30|hepb-3",
    "2026-04-30|hepb",
    "2026-04-30|hepb-0",
    "2026-04-30|HEPB-3",
    "2026-04-30|hepb-3,",
    "2026-04-30|hepb-3,,dtap-3",
    "2026-04-30|hepb-3|dtap-3",
    "2026-04-30|1hepb-3",
  ])("AC-21.7 decodeCompletion(%j)는 null이다", (raw) => {
    expect(decodeCompletion(raw)).toBeNull();
  });

  it("AC-21.7 유효한 값은 생년월일과 id 목록(순서 유지, 중복 제거)으로 읽고, 완료가 없으면 빈 목록이다", () => {
    expect(decodeCompletion("2026-04-30|hepb-3,dtap-3,hepb-3")).toEqual({
      birthdate: "2026-04-30",
      ids: ["hepb-3", "dtap-3"],
    });
    expect(decodeCompletion("2026-04-30|")).toEqual({
      birthdate: "2026-04-30",
      ids: [],
    });
    // 형식만 맞으면 데이터에 없는 id도 그대로 둔다(그 id의 카드가 없을 뿐이다)
    expect(decodeCompletion("2026-04-30|nirsevimab-12")).toEqual({
      birthdate: "2026-04-30",
      ids: ["nirsevimab-12"],
    });
  });
});

describe("FR-14 완료 기록 도우미", () => {
  it("FR-14 isScheduleItemId는 소문자로 시작하는 영숫자 조각을 하이픈으로 이은 일정 id + '-' + 양의 정수 회차만 받는다", () => {
    expect(
      [
        "hepb-3",
        "nirsevimab-1",
        "hpv-12",
        "a1-2",
        // 검진 id(2026-12-10)는 하이픈이 든다
        "infant-checkup-2",
        "infant-dental-1",
        "school-checkup-4",
      ].map(isScheduleItemId)
    ).toEqual([true, true, true, true, true, true, true]);
    expect(
      [
        "hepb",
        "hepb-0",
        "hepb-03",
        "-3",
        "Hepb-3",
        "hep b-3",
        "hepb-3a",
        "infant--checkup-2",
        "infant-checkup-",
        "infant-Checkup-2",
      ].map(isScheduleItemId)
    ).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("2026-12-10 실제 일정(접종·검진)의 모든 항목 id가 저장 형식에 맞다(맞지 않으면 체크한 아이 목록이 손상 값으로 읽힌다)", () => {
    const ids = SCHEDULE_ENTRIES.flatMap((entry) =>
      entry.doses.map((dose) => `${entry.id}-${dose.doseNumber}`)
    );
    expect(ids).toHaveLength(61);
    expect(ids.filter((id) => !isScheduleItemId(id))).toEqual([]);
  });

  it("FR-14 NO_COMPLETIONS는 빈 집합이다", () => {
    expect(NO_COMPLETIONS.size).toBe(0);
  });
});
