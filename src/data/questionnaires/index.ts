import infantCheckup1 from "./infant-checkup-1.json";
import infantCheckup2 from "./infant-checkup-2.json";
import infantCheckup3 from "./infant-checkup-3.json";
import infantCheckup4 from "./infant-checkup-4.json";
import infantCheckup5 from "./infant-checkup-5.json";
import infantCheckup6 from "./infant-checkup-6.json";
import infantCheckup7 from "./infant-checkup-7.json";
import infantCheckup8 from "./infant-checkup-8.json";
import infantDental1 from "./infant-dental-1.json";
import infantDental2 from "./infant-dental-2.json";
import infantDental3 from "./infant-dental-3.json";
import infantDental4 from "./infant-dental-4.json";
import schoolDental from "./school-dental.json";
import schoolElementary from "./school-elementary.json";
import schoolSecondary from "./school-secondary.json";

// 문진표 서식 15개 묶음(2026-12-13). 검증 전 원본이라 unknown으로 내보내고, src/lib/questionnaires.ts가 모듈 로드 때 한 번 검증한다.
// 순서는 일정 카드에 문진표 버튼이 놓이는 순서다(학생 건강검진 카드: 학생 문진표 → 구강검진 문진표).
export const QUESTIONNAIRE_FORMS: readonly unknown[] = [
  infantCheckup1,
  infantCheckup2,
  infantCheckup3,
  infantCheckup4,
  infantCheckup5,
  infantCheckup6,
  infantCheckup7,
  infantCheckup8,
  infantDental1,
  infantDental2,
  infantDental3,
  infantDental4,
  schoolElementary,
  schoolSecondary,
  schoolDental,
];
