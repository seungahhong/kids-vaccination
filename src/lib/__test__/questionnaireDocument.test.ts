import { toIsoDate } from "@/lib/date";
import {
  buildQuestionnaireDocument,
  escapeHtml,
} from "@/lib/questionnaireDocument";
import { QUESTIONNAIRES } from "@/lib/questionnaires";
import type { Child, QuestionnaireEntry } from "@/types";

import {
  FIXTURE_FORM,
  FIXTURE_FORM_SCHOOL,
} from "../../../test-utils/questionnaires";

// 문진표 인쇄용 HTML(2026-12-13): 항상 한국어 원문, 이스케이프, 체크 표시, 표, 빈 답, 주민등록번호 빈칸, 바깥 주소 없음.

const TODAY = toIsoDate(new Date(2026, 11, 13));
const BIRTHDATE = toIsoDate(new Date(2026, 0, 31));
const CHILD: Pick<Child, "name" | "birthdate"> = {
  name: "첫째",
  birthdate: BIRTHDATE,
};

const ENTRY: QuestionnaireEntry = {
  formVersion: 2,
  updatedAt: TODAY,
  respondent: { guardianName: "홍길동", relationship: "모", childSex: "male" },
  answers: {
    "s1-q1": { choice: 0, detail: "35주 2일" },
    "s1-q2": { choices: [0, 2], details: { "2": "기타 답" } },
    "s2-q1": { text: "밤에 자주 깸" },
    "s2-q2": { text: "6" },
    "s2-q3": { text: "2026-02-01" },
    "s2-q4": { cells: { "0-1": "3" } },
    "s2-q5": { cells: { "1": "0" } },
  },
};

function build(entry: QuestionnaireEntry | null, child = CHILD): string {
  return buildQuestionnaireDocument({
    form: FIXTURE_FORM,
    entry,
    child,
    today: TODAY,
  });
}

/** 태그를 지운 글자(공백 하나로) */
function textOf(html: string): string {
  return html
    .replace(/<style>[\s\S]*?<\/style>/, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}

describe("문진표 인쇄 문서", () => {
  it("완결된 한국어 문서이고 머리에 서식 번호·제목·근거, 꼬리에 사본 안내·작성일이 있다", () => {
    const html = build(ENTRY);
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain('<html lang="ko">');
    expect(html).toContain("<title>시험 문진표</title>");
    expect(html).toContain("@page { size: A4;");
    const text = textOf(html);
    expect(text).toContain("시험 규칙 [별지 제1호 서식]");
    expect(text).toContain("시험 고시 제1호");
    expect(text).toContain(
      "이 문서는 「시험 규칙 [별지 제1호 서식]」 서식의 문항을 옮겨 '아이수첩' 앱에서 작성한 사본입니다. 작성일 2026-12-13"
    );
    // 앱 언어와 관계없이 한국어 원문만 쓴다
    expect(html).not.toContain("(en)");
  });

  it("인적사항: 아이 이름·생년월일은 아이 정보, 주민등록번호는 빈칸, 성별은 체크, 나머지는 입력값", () => {
    const html = build(ENTRY);
    expect(html).toContain(
      '<tr><th scope="row">수검자 성명</th><td>첫째</td></tr>'
    );
    expect(html).toContain(
      '<tr><th scope="row">생년월일</th><td>2026년 1월 31일</td></tr>'
    );
    expect(html).toContain(
      '<tr><th scope="row">주민등록번호</th><td></td></tr>'
    );
    expect(html).toContain(
      '<tr><th scope="row">성별</th><td>☑ 남 ☐ 여</td></tr>'
    );
    expect(html).toContain(
      '<tr><th scope="row">보호자 성명</th><td>홍길동</td></tr>'
    );
    expect(html).toContain('<tr><th scope="row">관계</th><td>모</td></tr>');
  });

  it("보기는 모두 나열하고 고른 것만 ☑, 덧붙임 칸 값을 함께 쓴다", () => {
    const html = build(ENTRY);
    const text = textOf(html);
    expect(text).toContain("1. 미숙아로 태어났습니까?");
    expect(text).toContain("※ 조건 각주");
    expect(text).toContain("☑ ① 예 (재태연령: 35주 2일 )");
    // 덧붙임 칸이 있는 보기는 한 줄을 다 쓰고 값은 그 보기 줄 안의 밑줄 칸에 있다(2026-12-13 웹 확인)
    expect(html).toContain(
      '<li class="with-detail">☑ ① 예 (재태연령: <span class="detail">35주 2일</span>)</li>'
    );
    expect(text).toContain("☐ ② 아니오");
    expect(text).toContain("☑ ① 가");
    expect(text).toContain("☐ ② 나");
    expect(text).toContain("☑ ③ 기타 (기타 내용: 기타 답 )");
  });

  it("글·숫자(단위)·날짜는 값, 미리 채우는 문항은 아이 정보, 번호가 없으면 번호를 쓰지 않는다", () => {
    const text = textOf(build(ENTRY));
    expect(text).toContain("1-1. 걱정되는 점을 적어 주세요 밤에 자주 깸");
    expect(text).toContain("2. 모유를 몇 개월 먹였습니까? 6 개월");
    expect(text).toContain("3. 분만 예정일 2026-02-01");
    expect(text).toContain("3. 아이의 생년월일 2026년 1월 31일");
    expect(text).toContain("7. 아이 이름 첫째");
    expect(text).toContain(" 키 ");
    expect(text).not.toContain(". 키");
    // 구역 제목이 있으면 h2, 없으면 두지 않는다
    expect(build(ENTRY)).toContain("<h2>둘째 구역</h2>");
    expect(build(ENTRY).match(/<h2>/g)).toHaveLength(1);
  });

  it("표: number는 칸 값, choice는 행마다 고른 열에 ☑", () => {
    const html = build(ENTRY);
    expect(html).toContain(
      '<thead><tr><td></td><th scope="col">BCG</th><th scope="col">B형간염</th></tr></thead><tbody><tr><th scope="row">예방 접종 시행 횟수</th><td></td><td>3</td></tr></tbody>'
    );
    expect(html).toContain(
      '<tr><th scope="row">기침</th><td>☐</td><td>☐</td></tr><tr><th scope="row">두통</th><td>☑</td><td>☐</td></tr>'
    );
  });

  it("답이 없으면 모든 보기가 ☐이고 빈 답 칸이 있으며, 이름 없는 아이는 이름 칸이 빈칸이다", () => {
    const html = build(null, { birthdate: BIRTHDATE });
    expect(html).not.toContain("☑");
    expect(html).toContain('<span class="blank"></span> 개월');
    expect(html).toContain(
      '<tr><th scope="row">수검자 성명</th><td></td></tr>'
    );
    expect(html).toContain(
      '<tr><th scope="row">성별</th><td>☐ 남 ☐ 여</td></tr>'
    );
    expect(html).toContain(
      '<tr><th scope="row">보호자 성명</th><td></td></tr>'
    );
    expect(html).toContain(
      '<p class="question">7. 아이 이름</p><span class="blank"></span>'
    );
  });

  it("성별 여는 여에 체크한다", () => {
    expect(build({ ...ENTRY, respondent: { childSex: "female" } })).toContain(
      '<tr><th scope="row">성별</th><td>☐ 남 ☑ 여</td></tr>'
    );
  });

  it("formVersion이 다른 옛 답은 쓰지 않는다", () => {
    expect(build({ ...ENTRY, formVersion: 1 })).not.toContain("☑");
  });

  it("사용자 입력은 모두 이스케이프해 글자로만 나온다", () => {
    const attack = '<script>alert("x")</script>';
    const html = build({
      ...ENTRY,
      respondent: { guardianName: attack },
      answers: {
        "s2-q1": { text: attack },
        "s1-q1": { choice: 0, detail: "<img src=x>" },
        "s2-q4": { cells: { "0-0": "<b>1</b>" } },
      },
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(escapeHtml(`a&b'c`)).toBe("a&amp;b&#39;c");
  });

  it("K-DST 안내는 해당 서식에만 있고, 인적사항 칸이 없는 서식은 표를 두지 않는다", () => {
    expect(build(null)).toContain("발달선별검사(K-DST)");
    const school = buildQuestionnaireDocument({
      form: FIXTURE_FORM_SCHOOL,
      entry: null,
      child: CHILD,
      today: TODAY,
    });
    expect(school).not.toContain("K-DST");
    expect(school).not.toContain('class="respondent"');
  });

  it("바깥 주소·리소스가 없다(서식 PDF 주소 sourceUrl도 넣지 않는다): 실제 서식 15개 모두", () => {
    expect(build(ENTRY)).not.toContain("http");
    for (const form of QUESTIONNAIRES) {
      const html = buildQuestionnaireDocument({
        form,
        entry: null,
        child: CHILD,
        today: TODAY,
      });
      expect(html).not.toMatch(/https?:|<script|<link|<img|url\(/);
      expect(html).toContain(`<h1>${escapeHtml(form.title.ko)}</h1>`);
    }
  });
});
