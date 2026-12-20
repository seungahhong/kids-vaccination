import { useMemo } from "react";

import { useChildren } from "@/contexts/ChildrenContext";
import { useToday } from "@/hooks/useToday";
import { isoDateToDate, toIsoDate } from "@/lib/date";
import { type SoonCounts, soonCountsByChild } from "@/lib/schedule";
import { SCHEDULE_ENTRIES } from "@/lib/vaccinationData";
import type { ChildId } from "@/types";

/**
 * 저장된 아이마다 접종·검진 탭별 "곧" 항목 수(2026-12-13 사용자 결정: 하단 탭과 아이 칩의 숫자 배지).
 * 아이 목록(완료 기록 포함)과 오늘 날짜 문자열에만 의존해 같은 날에는 다시 세지 않는다(설계서 §5.6과 같은 규칙)
 */
export function useSoonCounts(): ReadonlyMap<ChildId, SoonCounts> {
  const { children } = useChildren();
  const todayKey = toIsoDate(useToday());
  return useMemo(
    () =>
      soonCountsByChild(children, SCHEDULE_ENTRIES, isoDateToDate(todayKey)),
    [children, todayKey]
  );
}
