import type { ReactElement } from "react";

import { ScheduleView } from "@/components/schedule/ScheduleView";

// 접종 탭(/schedule). 2026-12-13 사용자 결정으로 접종과 검진은 하단 탭이 따로다. 화면 본문은 검진 탭(/checkups)과 같은
// ScheduleView이고 tab만 다르다(src/components/schedule/ScheduleView.tsx의 머리 주석 참고).
export default function ScheduleScreen(): ReactElement {
  return <ScheduleView tab="vaccination" />;
}
