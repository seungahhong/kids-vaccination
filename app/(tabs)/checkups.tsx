import type { ReactElement } from "react";

import { ScheduleView } from "@/components/schedule/ScheduleView";

// 검진 탭(/checkups, 2026-12-13 사용자 결정): 영유아 건강검진·영유아 구강검진·학생 건강검진 일정. 접종 탭(/schedule)과 같은
// ScheduleView를 tab "checkup"으로 쓴다. 검진 카드의 펼친 상세에서 그 회차의 문진표(/questionnaire)를 연다.
export default function CheckupsScreen(): ReactElement {
  return <ScheduleView tab="checkup" />;
}
