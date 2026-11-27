// 시험용 평가계획서(HWPX) 만들기: node tests/make-fixtures.cjs
// 인식기를 점검하기 위한 최소 구조의 파일이다(내용은 직접 지은 예시).
const fs = require('node:fs');
const path = require('node:path');
const fflate = require('../vendor/fflate.min.js');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const para = (text) => `<hp:p><hp:run><hp:t>${esc(text).split('\n').join('<hp:lineBreak/>')}</hp:t></hp:run></hp:p>`;
// rows: [[{t, cs, rs}]] — 병합된 칸은 시작 칸에만 적는다
function table(rows) {
  const occupied = new Set();
  let cols = 0;
  let out = '';
  rows.forEach((row, r) => {
    let c = 0;
    out += '<hp:tr>';
    for (const cell of row) {
      while (occupied.has(r + ':' + c)) c += 1;
      const cs = cell.cs || 1;
      const rs = cell.rs || 1;
      for (let i = 0; i < rs; i += 1) for (let j = 0; j < cs; j += 1) occupied.add(r + i + ':' + (c + j));
      out += `<hp:tc><hp:subList>${String(cell.t).split('\n\n').map(para).join('')}</hp:subList><hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="${cs}" rowSpan="${rs}"/></hp:tc>`;
      c += cs;
      cols = Math.max(cols, c);
    }
    out += '</hp:tr>';
  });
  return `<hp:p><hp:run><hp:tbl rowCnt="${rows.length}" colCnt="${cols}">${out}</hp:tbl></hp:run></hp:p>`;
}
function hwpx(body) {
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">${body}</hs:sec>`;
  return fflate.zipSync({ mimetype: [fflate.strToU8('application/hwp+zip'), { level: 0 }], 'Contents/section0.xml': fflate.strToU8(xml) });
}
const T = (t, cs, rs) => ({ t, cs, rs });

// 1) 단계가 가로로 놓인 표(상·중·하)
const horizontal = hwpx([
  para('2026학년도 4학년 2학기 수학과 평가 계획'),
  table([
    [T('영역', 1, 2), T('성취기준', 1, 2), T('평가 요소', 1, 2), T('평가 방법', 1, 2), T('평가 기준', 3, 1)],
    [T('상'), T('중'), T('하')],
    [T('수와 연산'), T('[4수01-03] 세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 할 수 있다.'), T('세 자리 수의 덧셈과 뺄셈 계산하기'), T('서술형'),
      T('받아올림과 받아내림이 있는 세 자리 수의 덧셈과 뺄셈을 정확하게 계산하고 계산 방법을 설명한다.'), T('세 자리 수의 덧셈과 뺄셈을 계산한다.'), T('도움을 받아 세 자리 수의 덧셈과 뺄셈을 계산한다.')],
    [T('자료와 가능성'), T('[4수04-01] 자료를 수집하여 그림그래프나 막대그래프로 나타내고 해석할 수 있다.'), T('막대그래프로 나타내고 해석하기'), T('프로젝트'),
      T('자료를 스스로 수집하여 막대그래프로 정확하게 나타내고 알 수 있는 내용을 여러 가지로 해석한다.'), T('자료를 막대그래프로 나타내고 해석한다.'), T('주어진 자료를 도움을 받아 막대그래프로 나타낸다.')],
  ]),
].join(''));

// 2) 한 칸 안에 단계가 줄로 적힌 표(잘함·보통·노력요함) + 과목 칸
const inline = hwpx([
  para('3학년 1학기 평가 계획'),
  table([
    [T('교과'), T('단원'), T('성취기준'), T('평가 내용'), T('평가 기준'), T('시기')],
    [T('국어', 1, 2), T('1. 재미가 톡톡톡'), T('[4국05-04] 감각적 표현에 유의하여 작품을 감상하고, 감각적 표현을 활용하여 자신의 생각이나 감정을 표현한다.'), T('감각적 표현을 살려 시 낭송하기'),
      T('잘함: 감각적 표현의 느낌을 살려 시를 실감 나게 낭송한다.\n보통: 감각적 표현을 찾아 시를 낭송한다.\n노력요함: 시를 소리 내어 읽는다.'), T('4월')],
    [T('2. 문단의 짜임'), T('[4국03-01] 중심 문장과 뒷받침 문장을 갖추어 문단을 쓰고, 문장과 문단을 중심으로 고쳐 쓴다.'), T('중심 문장과 뒷받침 문장을 갖추어 문단 쓰기'),
      T('잘함: 중심 문장과 뒷받침 문장을 갖추어 짜임새 있는 문단을 쓴다.\n보통: 중심 문장과 뒷받침 문장을 갖추어 문단을 쓴다.\n노력요함: 중심 문장을 찾아 쓴다.'), T('5월')],
    [T('과학'), T('1. 힘과 우리 생활'), T('[4과01-03] 무게를 정확히 비교하기 위해서는 저울이 필요함을 알고, 저울을 사용해 무게를 비교할 수 있다.'), T('저울로 무게 비교하기'),
      T('잘함: 저울을 바르게 사용하여 여러 물체의 무게를 정확하게 비교한다.\n보통: 저울을 사용하여 물체의 무게를 비교한다.\n노력요함: 도움을 받아 저울로 무게를 잰다.'), T('4월')],
  ]),
].join(''));

// 3) 괘선 표가 있는 PDF(4단계 · 단계 칸과 기준 칸이 나란한 표, 두 쪽에 걸침)
//    브라우저로 그려서 PDF로 저장한다. 이 부분만 Playwright가 있어야 한다.
const PDF_LABELS = ['매우 잘함', '잘함', '보통', '노력 요함'];
const PDF_ITEMS = [
  { subject: '국어', area: '문학', std: '[4국05-04] 감각적 표현에 유의하여 작품을 감상하고, 감각적 표현을 활용하여 자신의 생각이나 감정을 표현한다.', element: '감각적 표현을 살려 시 낭송하기', method: '실기', period: '4월',
    levels: ['감각적 표현이 주는 느낌을 살려 시를 실감 나게 낭송하고 자신의 생각을 감각적 표현으로 나타낸다.', '감각적 표현의 느낌을 살려 시를 낭송한다.', '감각적 표현을 찾아 시를 낭송한다.', '도움을 받아 시를 소리 내어 읽는다.'] },
  { subject: '국어', area: '쓰기', std: '[4국03-01] 중심 문장과 뒷받침 문장을 갖추어 문단을 쓰고, 문장과 문단을 중심으로 고쳐 쓴다.', element: '중심 문장과 뒷받침 문장을 갖추어 문단 쓰기', method: '서술형', period: '5월',
    levels: ['중심 문장과 뒷받침 문장을 갖추어 짜임새 있는 문단을 쓰고 스스로 고쳐 쓴다.', '중심 문장과 뒷받침 문장을 갖추어 문단을 쓴다.', '중심 문장을 넣어 문단을 쓴다.', '도움을 받아 중심 문장을 찾아 쓴다.'] },
  { subject: '수학', area: '수와 연산', std: '[4수01-04] 곱하는 수가 한 자리 수 또는 두 자리 수인 곱셈의 계산 원리를 이해하고 그 계산을 할 수 있다.', element: '곱셈의 계산 원리를 이해하고 계산하기', method: '지필', period: '5월',
    levels: ['곱셈의 계산 원리를 설명하고 여러 가지 방법으로 정확하게 계산한다.', '곱셈의 계산 원리를 이해하고 정확하게 계산한다.', '곱셈을 계산한다.', '도움을 받아 곱셈을 계산한다.'] },
  { subject: '수학', area: '도형과 측정', std: '[4수03-02] 각과 직각을 이해하고, 직각과 비교하는 활동을 통하여 예각과 둔각을 구별할 수 있다.', element: '직각과 비교하여 예각과 둔각 구별하기', method: '구술', period: '6월',
    levels: ['각과 직각을 이해하고 예각과 둔각을 구별하여 그 까닭을 설명한다.', '직각과 비교하여 예각과 둔각을 구별한다.', '직각을 찾고 예각과 둔각을 일부 구별한다.', '도움을 받아 직각을 찾는다.'] },
  { subject: '사회', area: '우리가 사는 곳', std: '[4사01-02] 주변의 여러 장소를 살펴보고, 우리가 사는 곳을 더 살기 좋은 곳으로 만드는 방안을 탐색한다.', element: '우리가 사는 곳을 더 살기 좋게 만드는 방안 제안하기', method: '프로젝트', period: '6월',
    levels: ['주변의 여러 장소를 살펴보고 더 살기 좋은 곳으로 만드는 방안을 근거를 들어 제안한다.', '주변의 여러 장소를 살펴보고 더 살기 좋은 곳으로 만드는 방안을 제안한다.', '주변의 장소를 살펴보고 고치고 싶은 점을 말한다.', '도움을 받아 주변의 장소를 살펴본다.'] },
  { subject: '과학', area: '힘과 우리 생활', std: '[4과01-03] 무게를 정확히 비교하기 위해서는 저울이 필요함을 알고, 저울을 사용해 무게를 비교할 수 있다.', element: '저울로 여러 물체의 무게 비교하기', method: '실험', period: '4월',
    levels: ['저울이 필요한 까닭을 설명하고 저울을 바르게 사용하여 여러 물체의 무게를 정확하게 비교한다.', '저울을 바르게 사용하여 물체의 무게를 비교한다.', '저울을 사용하여 물체의 무게를 잰다.', '도움을 받아 저울로 물체의 무게를 잰다.'] },
];
function pdfHtml() {
  let body = '';
  PDF_ITEMS.forEach((it, i) => {
    const first = i === 0 || PDF_ITEMS[i - 1].subject !== it.subject;
    const span = PDF_ITEMS.filter((x) => x.subject === it.subject).length * PDF_LABELS.length;
    PDF_LABELS.forEach((label, k) => {
      body += '<tr>';
      if (k === 0) {
        if (first) body += `<td rowspan="${span}">${esc(it.subject)}</td>`;
        body += `<td rowspan="4">${esc(it.area)}</td><td rowspan="4" class="l">${esc(it.std)}</td><td rowspan="4" class="l">${esc(it.element)}</td>`;
      }
      body += `<td>${label}</td><td class="l">${esc(it.levels[k])}</td>`;
      if (k === 0) body += `<td rowspan="4">${esc(it.method)}</td><td rowspan="4">${esc(it.period)}</td>`;
      body += '</tr>';
    });
  });
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
@page { size: A4 landscape; margin: 14mm 12mm; }
body { font: 10.5pt/1.5 "Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", sans-serif; margin: 0; }
h1 { font-size: 15pt; text-align: center; margin: 0 0 10pt; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th, td { border: 0.75pt solid #000; padding: 4pt 5pt; text-align: center; vertical-align: middle; }
th { background: #e8e8e8; }
td.l { text-align: left; }
tr { break-inside: avoid; }
</style></head><body>
<h1>2026학년도 3학년 1학기 교과 평가 계획</h1>
<table><colgroup><col style="width:6%"><col style="width:9%"><col style="width:23%"><col style="width:15%"><col style="width:8%"><col style="width:27%"><col style="width:6%"><col style="width:6%"></colgroup>
<thead><tr><th>교과</th><th>영역</th><th>성취기준</th><th>평가 요소</th><th colspan="2">평가 기준</th><th>평가 방법</th><th>평가 시기</th></tr></thead>
<tbody>${body}</tbody></table></body></html>`;
}
async function makePdf(file) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(pdfHtml());
  await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
  await browser.close();
}

// 3-2) 여러 쪽에 걸친 PDF(한글에서 PDF로 저장한 계획서에서 흔한 모양). 성취기준 자료에서 항목을 뽑아 만든다.
//   a: 머리글이 첫 쪽에만 있고 쪽마다 바닥글(학교 이름·쪽 번호)이 낀다 — 둘째 쪽부터 머리글 없는 표
//   c: a와 같되 항목의 칸이 쪽 경계에서 둘로 나뉜다(쪽마다 머리말도 낀다). 한글처럼 나뉜 칸도 선으로 닫혀 있다
//   d: 과목마다 제목과 자기 표를 가지고 쪽을 바꾼다. 둘째 쪽부터는 머리글이 없다
//   gap: 표가 아닌 글로 된 성취기준 쪽과 빈 쪽이 끼어 있다(읽지 못한 쪽 알림 확인용)
const MP_UNITS = { 국어: ['경험과 관련지으며 이해해요', '알맞은 낱말로 표현해요', '정확하게 글을 써요', '마음을 나누며 대화해요', '사전으로 여는 세상'], 사회: ['사회 변화와 다양한 문화', '환경에 따른 삶의 모습'], 수학: ['곱셈', '나눗셈', '평면도형', '분수와 소수'], 과학: ['동물의 한살이', '물질의 상태'] };
const MP_PLAN = [['국어', 4], ['사회', 2], ['수학', 4], ['과학', 2]];
function mpItems() {
  const raw = fs.readFileSync(path.join(__dirname, '../data/std-elem.js'), 'utf8');
  const std = JSON.parse(raw.slice(raw.indexOf('= {') + 2).replace(/;\s*$/, ''));
  const band = std.groups.filter((g) => /3-4/.test(g.band));
  const items = [];
  for (const [subject, n] of MP_PLAN) {
    const g = band.find((x) => x.subject === subject);
    const list = g.areas.flatMap((a) => a.s.map(([code, text]) => ({ area: a.name, code, text })));
    for (let i = 0; i < n; i += 1) {
      const a = list[(i * 3) % list.length];
      const b = list[(i * 3 + 1) % list.length];
      const core = a.text.replace(/[.]$/, '').split(/[,，]/)[0].slice(0, 34);
      items.push({ subject, area: a.area, unit: `${i * 2 + 1}. ${MP_UNITS[subject][i % MP_UNITS[subject].length]}`,
        std: `[${a.code}] ${a.text}` + (i % 2 ? `\n[${b.code}] ${b.text}` : ''), element: `▪${core} 알아보기\n▪${core} 설명하기`, method: `[수업 중 평가] ${['관찰', '서술형', '발표', '실기'][i % 4]}`, period: `${9 + (i % 4)}월`,
        levels: [`${core} 과정을 스스로 설명하고 다양한 상황에 적용하여 나타낸다.`, `${core} 과정을 이해하고 알맞게 적용한다.`, `${core} 과정을 일부 이해하고 도움을 받아 적용한다.`, `도움을 받아 ${core} 활동에 참여한다.`] });
    }
  }
  return items;
}
const MP_COLS = '<colgroup><col style="width:6%"><col style="width:10%"><col style="width:6%"><col style="width:19%"><col style="width:15%"><col style="width:12%"><col style="width:6%"><col style="width:21%"><col style="width:5%"></colgroup>';
const MP_HEAD = '<tr><th>교과</th><th>관련단원</th><th>영역</th><th>성취기준</th><th>평가요소</th><th>수업·평가 방법</th><th colspan="2">성취수준</th><th>평가시기</th></tr>';
const mpBr = (t) => esc(t).replace(/\n/g, '<br>');
// 평가 항목마다 네 줄(단계 하나가 한 줄)로 된 표. 쪽마다 자기 표를 가지므로, 항목이 쪽에서 갈라져도 갈라진 칸이 선으로 닫힌다.
// 둘째 쪽에 이어진 칸은 비워 둔다(한글에서 칸이 쪽을 넘을 때처럼).
function mpTable(items, perPage, withHead) {
  const rows = [];
  items.forEach((it, i) => PDF_LABELS.forEach((label, k) => rows.push({ it, i, k, label })));
  const pages = [];
  for (let n = 0; n < rows.length;) {
    const size = perPage[Math.min(pages.length, perPage.length - 1)]; // 첫 쪽은 제목 때문에 줄이 적다
    pages.push(rows.slice(n, n + size));
    n += size;
  }
  return pages.map((list, pi) => {
    let body = pi === 0 && withHead ? MP_HEAD : '';
    list.forEach((row, r) => {
      const prev = list[r - 1];
      const startSubject = r === 0 || prev.it.subject !== row.it.subject;
      const startItem = r === 0 || prev.i !== row.i;
      const spanOf = (pred) => { let n = 0; while (list[r + n] && pred(list[r + n])) n += 1; return n; };
      body += '<tr>';
      if (startSubject) body += `<td rowspan="${spanOf((x) => x.it.subject === row.it.subject)}">${row.i === 0 || items[row.i - 1].subject !== row.it.subject ? (row.k === 0 || r === 0 ? esc(row.it.subject) : '') : ''}</td>`;
      if (startItem) {
        const n = spanOf((x) => x.i === row.i);
        const whole = row.k === 0; // 첫 줄에서 시작한 칸만 글이 있다
        const cell = (text, cls) => `<td rowspan="${n}"${cls ? ` class="${cls}"` : ''}>${whole ? text : ''}</td>`;
        body += cell(mpBr(row.it.unit)) + cell(mpBr(row.it.area)) + cell(mpBr(row.it.std), 'l') + cell(mpBr(row.it.element), 'l') + cell(mpBr(row.it.method), 'l');
      }
      body += `<td>${row.label}</td><td class="l">${esc(row.it.levels[row.k])}</td>`;
      if (startItem) body += `<td rowspan="${spanOf((x) => x.i === row.i)}">${row.k === 0 ? esc(row.it.period) : ''}</td>`;
      body += '</tr>';
    });
    return `<table${pi < pages.length - 1 ? ' style="page-break-after: always"' : ''}>${MP_COLS}<tbody>${body}</tbody></table>`;
  }).join('');
}
const mpDoc = (size, extra, body) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
@page { size: ${size}; margin: 16mm 10mm 18mm; }
body { font: 8.6pt/1.4 "Noto Sans CJK KR", "Noto Sans KR", "Malgun Gothic", sans-serif; margin: 0; }
h1 { font-size: 14pt; text-align: center; margin: 0 0 8pt; } h2 { font-size: 11pt; margin: 6pt 0 4pt; page-break-before: always; } h2:first-of-type { page-break-before: auto; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th, td { border: 0.6pt solid #000; padding: 3pt; text-align: center; vertical-align: middle; word-break: keep-all; overflow-wrap: anywhere; }
th { background: #e8e8e8; } td.l { text-align: left; }
${extra}</style></head><body>${body}</body></html>`;
const mpBar = (text) => `<div style="font-size:8px;width:100%;text-align:center;font-family:'Noto Sans CJK KR','Noto Sans KR'">${text}</div>`;
async function makeMultiPdfs(dir) {
  const { chromium } = require('playwright');
  const items = mpItems();
  const variants = {
    'plan-multipage-a.pdf': { html: mpDoc('A4', '', `<h1>2026학년도 3학년 2학기 교사별 평가계획(성취수준 포함)</h1>${mpTable(items, [8], true)}`), pdf: { displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: mpBar('반송초등학교 3학년 교사별 평가계획 · <span class="pageNumber"></span>') } },
    'plan-multipage-c.pdf': { html: mpDoc('A4', '', `<h1>3학년 2학기 교사별 평가계획</h1>${mpTable(items, [7, 10], true)}`), pdf: { displayHeaderFooter: true, headerTemplate: mpBar('반송초등학교'), footerTemplate: mpBar('') } },
    'plan-multipage-d.pdf': { html: mpDoc('A4 landscape', '', MP_PLAN.map(([s]) => `<h2>${s} 평가계획</h2>${mpTable(items.filter((x) => x.subject === s), [8], true)}`).join('')), pdf: {} },
    // gap: 1~2쪽은 표, 3쪽은 표가 아닌 글로 적은 성취기준 목록, 4쪽은 글자가 없는 쪽 — 읽지 못한 쪽을 알려 주는지 보는 파일
    'plan-multipage-gap.pdf': { html: mpDoc('A4', '', `<h1>3학년 2학기 교사별 평가계획</h1>${mpTable(items.filter((x) => x.subject === '국어'), [8], true)}<div style="page-break-before: always"><h2>성취기준 목록(참고)</h2>${items.filter((x) => x.subject === '국어').map((x) => `<p>${mpBr(x.std)}</p>`).join('')}</div><div style="page-break-before: always; height: 4px"></div>`), pdf: {} },
  };
  const browser = await chromium.launch();
  for (const [name, v] of Object.entries(variants)) {
    const page = await browser.newPage();
    await page.setContent(v.html);
    await page.pdf(Object.assign({ path: path.join(dir, name), preferCSSPageSize: true, printBackground: true }, v.pdf));
    await page.close();
  }
  await browser.close();
}

// 4) 옛 방식 한글 PDF: 글꼴과 글자표(CMap)를 문서에 넣지 않고 이름(KSCms-UHC-H)만 적어 둔 문서
//    '성취기준 평가 계획'을 완성형(CP949) 바이트로 적는다.
function legacyPdf() {
  const hex = 'BCBAC3EBB1E2C1D820C6F2B0A120B0E8C8B9';
  const stream = `BT /F1 14 Tf 72 760 Td <${hex}> Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 7 0 R >>',
    '<< /Type /Font /Subtype /Type0 /BaseFont /HYGoThic-Medium /Encoding /KSCms-UHC-H /DescendantFonts [5 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HYGoThic-Medium /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 1 >> /FontDescriptor 6 0 R /DW 1000 >>',
    '<< /Type /FontDescriptor /FontName /HYGoThic-Medium /Flags 6 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

(async () => {
  const dir = path.join(__dirname, 'fixtures');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'plan-horizontal.hwpx'), horizontal);
  fs.writeFileSync(path.join(dir, 'plan-inline.hwpx'), inline);
  fs.writeFileSync(path.join(dir, 'legacy-cmap.pdf'), legacyPdf());
  fs.writeFileSync(path.join(dir, 'plan-hangul-split.pdf'), require('./hangul-plan.cjs').makeHangulSplitPdf()); // 5) 한글이 만든 PDF처럼 공백 글자가 남고 칸이 쪽을 넘어 나뉘는 가짜 계획서
  try {
    await makePdf(path.join(dir, 'plan-table.pdf'));
    await makeMultiPdfs(dir);
  } catch (e) {
    console.log('PDF 시험 파일은 만들지 못했습니다(Playwright 필요): ' + (e && e.message));
  }
  console.log('fixtures written');
})();
