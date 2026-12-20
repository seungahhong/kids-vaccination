import { isoDateToDate } from "@/lib/date";
import { formatDisplayDate } from "@/lib/format";
import {
  choiceDetail,
  gridCellKey,
  gridCellValue,
  gridChoiceOf,
  isChoiceSelected,
  usableEntry,
} from "@/lib/questionnaireAnswers";
import type {
  Child,
  IsoDate,
  Questionnaire,
  QuestionnaireAnswer,
  QuestionnaireEntry,
  QuestionnaireItem,
  RespondentField,
} from "@/types";

// 문진표 인쇄용 HTML(2026-12-13). React·RN을 import하지 않는다(ESLint 순수 레이어).
// - 병원에 내는 서식이라 앱 언어와 관계없이 항상 한국어 원문으로 쓴다.
// - A4 한 면 폭(@page), 머리(서식 번호·제목·근거), 인적사항 표, 구역·문항 순서대로 번호 + 원문 + 답, K-DST 안내(해당 차수), 꼬리(사본 안내·작성일).
// - 보기는 모두 나열하고 고른 것만 ☑, 나머지는 ☐다. 답하지 않은 문항도 빈 답 칸을 두어 손으로 적을 수 있게 한다.
// - 주민등록번호 칸은 늘 빈칸이다(앱은 그 값을 받지도 저장하지도 않는다).
// - 사용자 입력과 데이터 글자를 모두 HTML 이스케이프한다. 바깥 리소스(글꼴·이미지·스크립트·링크)는 넣지 않는다: 서식 PDF 주소(sourceUrl)도 넣지 않는다.

/** 인쇄 문서 꼬리에 쓰는 앱 이름(설치 이름과 같다) */
const APP_NAME_KO = "아이수첩";
const CHECKED = "☑";
const UNCHECKED = "☐";

export type QuestionnaireDocumentInput = {
  readonly form: Questionnaire;
  /** 저장된 답(현재 서식과 대조는 이 함수가 한다). 없으면 빈 서식 */
  readonly entry: QuestionnaireEntry | null;
  readonly child: Pick<Child, "name" | "birthdate">;
  /** 작성일 */
  readonly today: IsoDate;
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const STYLE = `
@page { size: A4; margin: 15mm; }
* { box-sizing: border-box; }
body { margin: 0; color: #000; background: #fff; font-family: "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Noto Sans CJK KR", sans-serif; font-size: 10.5pt; line-height: 1.45; word-break: keep-all; }
header { border-bottom: 2px solid #000; margin-bottom: 8pt; padding-bottom: 4pt; }
.form-number { margin: 0; font-size: 9pt; }
h1 { margin: 4pt 0; font-size: 16pt; text-align: center; }
.legal { margin: 0; font-size: 8.5pt; text-align: right; }
h2 { margin: 12pt 0 4pt; font-size: 12pt; border-bottom: 1px solid #000; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 1px solid #000; padding: 3pt 5pt; vertical-align: top; text-align: left; }
th { background: #f0f0f0; font-weight: 600; }
.respondent th { width: 30%; }
.item { padding: 5pt 0; border-bottom: 1px dotted #888; page-break-inside: avoid; break-inside: avoid; }
.question { margin: 0; font-weight: 600; }
.note { margin: 2pt 0 0; font-size: 9pt; }
.options { margin: 3pt 0 0; padding: 0; list-style: none; display: flex; flex-wrap: wrap; gap: 2pt 14pt; }
.blank { display: inline-block; min-width: 50%; min-height: 1.45em; margin-top: 3pt; border-bottom: 1px solid #000; }
.options .with-detail { flex-basis: 100%; }
.detail { display: inline-block; min-width: 12em; min-height: 1.3em; border-bottom: 1px solid #000; }
.grid { margin-top: 3pt; }
.grid td { text-align: center; }
.kdst { margin: 10pt 0 0; padding: 5pt; border: 1px solid #000; }
footer { margin-top: 14pt; padding-top: 4pt; border-top: 1px solid #000; font-size: 8.5pt; }
`;

function birthdateText(birthdate: IsoDate): string {
  return formatDisplayDate(isoDateToDate(birthdate), "ko");
}

function blank(value: string): string {
  return `<span class="blank">${escapeHtml(value)}</span>`;
}

function respondentValueHtml(
  field: RespondentField,
  entry: QuestionnaireEntry | null,
  child: Pick<Child, "name" | "birthdate">
): string {
  switch (field.key) {
    case "childName":
      return escapeHtml(child.name ?? "");
    case "childBirthdate":
      return escapeHtml(birthdateText(child.birthdate));
    case "residentNumber":
      return "";
    case "childSex": {
      const sex = entry?.respondent.childSex;
      return `${sex === "male" ? CHECKED : UNCHECKED} 남 ${sex === "female" ? CHECKED : UNCHECKED} 여`;
    }
    default:
      return escapeHtml(entry?.respondent[field.key] ?? "");
  }
}

function respondentTable(
  form: Questionnaire,
  entry: QuestionnaireEntry | null,
  child: Pick<Child, "name" | "birthdate">
): string {
  if (form.respondentFields.length === 0) return "";
  const rows = form.respondentFields
    .map(
      (field) =>
        `<tr><th scope="row">${escapeHtml(field.label)}</th><td>${respondentValueHtml(field, entry, child)}</td></tr>`
    )
    .join("");
  return `<table class="respondent"><tbody>${rows}</tbody></table>`;
}

function prefillText(
  item: QuestionnaireItem,
  child: Pick<Child, "name" | "birthdate">
): string {
  return item.prefill === "childBirthdate"
    ? birthdateText(child.birthdate)
    : (child.name ?? "");
}

function answerHtml(
  item: QuestionnaireItem,
  answer: QuestionnaireAnswer | undefined,
  child: Pick<Child, "name" | "birthdate">
): string {
  if (item.prefill !== undefined) return blank(prefillText(item, child));
  const input = item.input;
  switch (input.type) {
    case "choice": {
      const options = input.options
        .map((option, index) => {
          const mark = isChoiceSelected(answer, index) ? CHECKED : UNCHECKED;
          const detail =
            option.detail === undefined
              ? ""
              : ` (${escapeHtml(option.detail.ko)}: <span class="detail">${escapeHtml(choiceDetail(answer, index))}</span>)`;
          // 덧붙임 칸이 있는 보기는 한 줄을 다 쓴다. 다른 보기와 한 줄에 두면 칸이 다음 줄로 떨어져 어느 보기의 값인지 흐려졌다
          // (2026-12-13 웹 확인)
          const className =
            option.detail === undefined ? "" : ' class="with-detail"';
          return `<li${className}>${mark} ${escapeHtml(option.label.ko)}${detail}</li>`;
        })
        .join("");
      return `<ul class="options">${options}</ul>`;
    }
    case "text":
    case "date": {
      const text = answer !== undefined && "text" in answer ? answer.text : "";
      return blank(text);
    }
    case "number": {
      const text = answer !== undefined && "text" in answer ? answer.text : "";
      const unit =
        input.unit === undefined ? "" : ` ${escapeHtml(input.unit.ko)}`;
      return `${blank(text)}${unit}`;
    }
    case "grid": {
      const head = input.columns
        .map((column) => `<th scope="col">${escapeHtml(column.ko)}</th>`)
        .join("");
      const body = input.rows
        .map((row, rowIndex) => {
          const chosen = gridChoiceOf(answer, rowIndex);
          const cells = input.columns
            .map((_, columnIndex) =>
              input.cell === "number"
                ? `<td>${escapeHtml(gridCellValue(answer, gridCellKey(rowIndex, columnIndex)))}</td>`
                : `<td>${chosen === columnIndex ? CHECKED : UNCHECKED}</td>`
            )
            .join("");
          return `<tr><th scope="row">${escapeHtml(row.ko)}</th>${cells}</tr>`;
        })
        .join("");
      return `<table class="grid"><thead><tr><td></td>${head}</tr></thead><tbody>${body}</tbody></table>`;
    }
  }
}

function itemHtml(
  item: QuestionnaireItem,
  entry: QuestionnaireEntry | null,
  child: Pick<Child, "name" | "birthdate">
): string {
  const number = item.number === "" ? "" : `${escapeHtml(item.number)}. `;
  const note =
    item.note === undefined
      ? ""
      : `<p class="note">${escapeHtml(item.note.ko)}</p>`;
  return `<div class="item"><p class="question">${number}${escapeHtml(item.text.ko)}</p>${note}${answerHtml(item, entry?.answers[item.id], child)}</div>`;
}

/** 인쇄·PDF용 HTML 문서 한 장(완결된 <!DOCTYPE html> 문서) */
export function buildQuestionnaireDocument(
  input: QuestionnaireDocumentInput
): string {
  const { form, child, today } = input;
  const entry = usableEntry(form, input.entry);
  const sections = form.sections
    .map((section) => {
      const title =
        section.title === null
          ? ""
          : `<h2>${escapeHtml(section.title.ko)}</h2>`;
      const items = section.items
        .map((item) => itemHtml(item, entry, child))
        .join("");
      return `<section>${title}${items}</section>`;
    })
    .join("");
  const kdst = form.includesKdst
    ? `<p class="kdst">※ 발달선별검사(K-DST) 문항은 이 사본에 넣지 않았습니다. 검진기관에서 따로 작성합니다.</p>`
    : "";
  return [
    "<!DOCTYPE html>",
    '<html lang="ko"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(form.title.ko)}</title>`,
    `<style>${STYLE}</style></head><body>`,
    `<header><p class="form-number">${escapeHtml(form.formNumber)}</p>`,
    `<h1>${escapeHtml(form.title.ko)}</h1>`,
    `<p class="legal">${escapeHtml(form.legalBasis)}</p></header>`,
    respondentTable(form, entry, child),
    sections,
    kdst,
    `<footer>이 문서는 「${escapeHtml(form.formNumber)}」 서식의 문항을 옮겨 '${APP_NAME_KO}' 앱에서 작성한 사본입니다. 작성일 ${today}</footer>`,
    "</body></html>",
  ].join("");
}
