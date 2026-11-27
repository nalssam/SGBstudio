// 한글(HWP)이 만든 PDF처럼 만든 '가짜' 평가계획서(시험용): node tests/make-fixtures.cjs 가 tests/fixtures/plan-hangul-split.pdf 로 쓴다.
//  - 띄어쓰기가 PDF 안에 공백 글자로 남는다(줄 끝에서 낱말이 끊기면 줄 끝 공백 글자가 있고, 낱말 중간에서 끊기면 없다).
//  - 쉼표 바로 뒤에서 줄이 바뀌면 그 뒤 공백 글자가 남지 않는다(실제 한글 PDF에서 본 모양).
//  - 표의 한 줄(행)이 쪽 끝에서 둘로 나뉜다: 단계 기준 칸(사회), 성취기준·평가 요소 칸(미술).
// 글은 모두 이 시험을 위해 지어낸 것이며 실제 학교 문서가 아니다.
const FS = 8; // 글자 크기(pt)
const LH = 11; // 줄 간격
const PAD = 2; // 칸 안 여백

// 완성형(CP949) 바이트: TextDecoder('euc-kr')로 모든 글자의 바이트를 알아 둔다
const BYTES = new Map();
{
  const dec = new TextDecoder('euc-kr');
  for (let hi = 0x81; hi <= 0xfe; hi += 1) {
    for (let lo = 0x41; lo <= 0xfe; lo += 1) {
      const ch = dec.decode(Uint8Array.of(hi, lo));
      if (ch.length === 1 && ch !== '�' && !BYTES.has(ch)) BYTES.set(ch, [hi, lo]);
    }
  }
}
const cp949hex = (str) => {
  let out = '';
  for (const ch of str) {
    const c = ch.codePointAt(0);
    const b = c < 0x80 ? [c] : BYTES.get(ch);
    if (!b) throw new Error(`CP949로 쓸 수 없는 글자: ${ch}`);
    out += b.map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  return out;
};

// 글자 폭(em): 한글·● 1, 공백·쉼표·마침표·괄호·줄표 1/3, 나머지 반각
const NARROW = new Set([' ', ',', '.', '-', '[', ']', '/', '(', ')']);
const wEm = (ch) => (/[가-힣●]/.test(ch) ? 1 : NARROW.has(ch) ? 0.333 : 0.5);
const adv = (s) => [...s].reduce((a, ch) => a + wEm(ch), 0) * FS;

// 글자 단위 줄 나눔: 공백은 줄 끝에 걸려 남고, 칸이 차면 낱말 중간이라도 나눈다.
// 쉼표 뒤에서 줄이 바뀌면 그 뒤 공백 글자는 PDF에 남지 않는다.
function wrapChars(text, inner) {
  const lines = [];
  let cur = '';
  let w = 0; // 끝 공백을 뺀 폭
  for (const ch of text) {
    if (ch === ' ') { cur += ch; continue; }
    const trail = cur.length - cur.trimEnd().length;
    const need = w + trail * 0.333 * FS + wEm(ch) * FS;
    if (cur && need > inner) {
      lines.push(/,\s+$/.test(cur) ? cur.replace(/\s+$/, '') : cur);
      cur = ch;
      w = wEm(ch) * FS;
    } else { cur += ch; w = need; }
  }
  if (cur) lines.push(cur);
  return lines;
}
// 어절 단위 줄 나눔: 낱말이 한 줄에 안 들어가면 낱말째 다음 줄로 보낸다(낱말이 한 줄보다 길면 글자 단위로 나눈다)
function wrapWords(text, inner) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  words.forEach((word, i) => {
    if (!word) { if (i === words.length - 1 && cur) cur += ' '; return; }
    if (!cur || adv(`${cur.trimEnd()} ${word}`) <= inner) { cur = cur ? `${cur.trimEnd()} ${word}` : word; return; }
    lines.push(/,$/.test(cur.trimEnd()) ? cur.trimEnd() : `${cur.trimEnd()} `);
    cur = word;
  });
  if (cur) lines.push(cur);
  return lines;
}

const HEAD = ['과목', '단원', '성취기준', '평가요소', '매우잘함', '잘함', '보통', '노력요함', '평가방법', '시기'];
const WIDTH = [30, 60, 100, 100, 90, 90, 90, 90, 56, 44];
const X0 = 46;
const XS = WIDTH.reduce((a, w) => { a.push(a[a.length - 1] + w); return a; }, [X0]);
const INNER = WIDTH.map((w) => w - 2 * PAD);
const METHOD_COL = 8; // 평가방법 칸은 어절 단위로 줄을 나눈다

// 항목: 칸마다 읽혀야 할 글(expected)을 그대로 적는다. split: 쪽 끝에서 나뉘는 칸과 나뉘는 자리(그 글자 바로 뒤)
const ITEMS = [
  {
    subject: '국어', unit: '3. 짜임새 있게 쓰기',
    std: '[4국03-02] 관심 있는 주제에 대해 짜임새 있게 글을 쓴다.',
    element: '관심 주제로 글쓰기 ● 관심 있는 주제를 정해 처음, 가운데, 끝으로 나누어 글을 쓰는 모습을 확인한다.',
    levels: ['관심 있는 주제를 정하고 처음과 가운데, 끝의 짜임이 잘 드러나게 글을 쓸 수 있다.', '관심 있는 주제를 정하고 글의 짜임에 맞게 글을 쓸 수 있다.', '관심 있는 주제를 정하고 글의 짜임을 생각하며 글을 쓸 수 있다.', '교사의 도움을 받아 관심 있는 주제로 글을 쓸 수 있다.'],
    method: '서술형 평가, 협력적 문제해결력 평가', period: '4월 3주',
  },
  {
    subject: '사회', unit: '1. 우리 지역',
    std: '[4사01-02] 지역의 장소를 조사하여 특징을 설명한다.',
    element: '지역 장소 조사하기 ● 우리 지역의 여러 장소를 조사하여 장단점을 정리하는 모습을 확인한다.',
    levels: ['주변 장소를 적극적으로 조사하고 장단점을 살펴본 뒤 더 살기 좋은 곳으로 만드는 합리적인 방법을 제시할 수 있다.', '주변 장소를 조사하고 장단점을 살펴본 뒤 살기 좋은 곳으로 만드는 방법을 제시할 수 있다.', '주변 장소를 조사하고 장단점을 살펴볼 수 있다.', '교사의 도움을 받아 주변 장소를 조사할 수 있다.'],
    method: '활동 보고서, 협력적 문제해결력 평가', period: '4월 4주',
    split: { 'levels.0': '제시할' }, // 낱말 경계(줄 끝 공백 글자가 남는다)
  },
  {
    subject: '수학', unit: '4. 곱셈',
    std: '[4수01-04] 곱하는 수가 한 자리 수 또는 두 자리 수인 곱셈을 할 수 있다.',
    element: '올림이 있는 곱셈 ● 일의 자리나 십의 자리에서 올림이 있는 곱셈을 하는 모습을 확인한다.',
    levels: ['일의 자리나 십의 자리에서 올림이 있는 곱셈의 원리를 설명하며 정확하게 계산할 수 있다.', '일의 자리나 십의 자리에서 올림이 있는 곱셈을 정확하게 계산할 수 있다.', '일의 자리에서 올림이 있는 곱셈을 계산할 수 있다.', '교사의 도움을 받아 올림이 있는 곱셈을 계산할 수 있다.'],
    method: '서술형 평가', period: '5월 4주',
  },
  {
    subject: '미술', unit: '6. 보이는 대로',
    std: '[4미02-01] 관찰과 상상을 바탕으로 주제를 자유롭게 표현하고 다양한 재료와 용구를 선택하여 활용할 수 있다. [4미01-02] 미술 활동에 흥미를 갖고 즐겁게 참여한다.',
    element: '대상의 모습을 자세히 관찰하고 특징을 살려 표현하기 ● 대상의 모습을 관찰하여 특징을 파악하고 이를 다양한 재료를 활용하여 창의적이고 생동감 있게 나타내는 모습을 확인한다.',
    levels: ['대상의 선, 색, 모양 등을 자세히 관찰하여 특징을 살려 표현할 수 있다.', '대상의 선, 색, 모양 등을 관찰하여 표현할 수 있다.', '대상의 모습을 관찰하여 표현할 수 있다.', '교사의 도움을 받아 대상의 모습을 표현할 수 있다.'],
    method: '실기 평가', period: '6월 3주',
    split: { std: '활용', element: '생동' }, // 낱말 중간(끝 공백 글자가 없다)
  },
  {
    subject: '영어', unit: '3. What is This?',
    std: '[4영01-01] 알파벳의 소리를 듣고 식별한다.',
    element: '알파벳 소리 식별하기 ● 알파벳의 소리를 듣고 식별하는 모습을 확인한다.',
    levels: ['여러 가지 알파벳의 소리를 듣고 정확하게 식별할 수 있다.', '알파벳의 소리를 듣고 식별할 수 있다.', '알파벳의 소리를 듣고 대부분 식별할 수 있다.', '교사의 도움을 받아 알파벳의 소리를 식별할 수 있다.'],
    method: '구술 평가', period: '5월 3주',
  },
];
const PAGES = [[0, 1], [2, 3], [4]]; // 쪽마다 들어가는 항목(앞 쪽 마지막 항목의 split 글은 다음 쪽 맨 위 줄로 이어진다)

// 인식 결과로 기대하는 값(SGB.readPlans 결과의 항목 모양)
const LABELS = ['매우 잘함', '잘함', '보통', '노력 요함'];
const EXPECT = ITEMS.map((it) => ({
  subject: it.subject, unit: it.unit, stdRaw: it.std, element: it.element, method: it.method, period: it.period,
  levels: Object.fromEntries(LABELS.map((l, i) => [l, it.levels[i]])),
}));

// 칸 글 하나를 앞 조각과 뒤 조각으로 가른다(앞 조각이 낱말 경계에서 끝나면 끝 공백을 남긴다)
function splitAt(text, after) {
  const k = text.indexOf(after) + after.length;
  const head = text.slice(0, k);
  const tail = text.slice(k);
  return tail.startsWith(' ') ? [`${head} `, tail.trimStart()] : [head, tail];
}
function rowCells(it, part) {
  // part: 'whole' | 'head'(쪽 끝에서 나뉘기 전 조각) | 'tail'(이어지는 조각)
  const cells = [it.subject, it.unit, it.std, it.element, ...it.levels, it.method, it.period];
  const keys = { std: 2, element: 3, 'levels.0': 4, 'levels.1': 5, 'levels.2': 6, 'levels.3': 7 };
  if (part === 'whole' || !it.split) return cells;
  const tail = HEAD.map(() => '');
  for (const [key, after] of Object.entries(it.split)) {
    const c = keys[key];
    const [h, t] = splitAt(cells[c], after);
    cells[c] = h;
    tail[c] = t;
  }
  return part === 'head' ? cells : tail;
}

// 쪽 하나: 표를 그리고 글자를 놓는다. rows: 칸 글의 배열들(첫 줄은 머리 행)
function pageContent(rows, top, title) {
  const out = [];
  const text = (x, y, s) => out.push(`BT /F1 ${FS} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm <${cp949hex(s)}> Tj ET`);
  if (title) text(X0, top + 20, title);
  let y = top;
  const ys = [y];
  for (const row of rows) {
    const lines = row.map((c, i) => (c ? (i === METHOD_COL ? wrapWords(c, INNER[i]) : wrapChars(c, INNER[i])) : []));
    lines.forEach((ls, i) => ls.forEach((s, k) => text(XS[i] + PAD, y - PAD - (k + 1) * LH + 3, s)));
    y -= Math.max(1, ...lines.map((l) => l.length)) * LH + 2 * PAD + 1;
    ys.push(y);
  }
  out.push('0.5 w');
  for (const yy of ys) out.push(`${XS[0]} ${yy.toFixed(2)} m ${XS[XS.length - 1]} ${yy.toFixed(2)} l S`);
  for (const xx of XS) out.push(`${xx} ${ys[0].toFixed(2)} m ${xx} ${ys[ys.length - 1].toFixed(2)} l S`);
  return out.join('\n');
}

// PDF 파일 만들기: 글꼴은 문서에 넣지 않고 이름과 글자표(KSCms-UHC-H)만 적는다(CID 1~95가 영문 비례 글자 — 폭을 따로 적는다)
function buildPdf(pageBodies) {
  const widths = [];
  for (let c = 0x20; c <= 0x7e; c += 1) widths.push(Math.round(wEm(String.fromCharCode(c)) * 1000));
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const catalog = add(null);
  const pagesObj = add(null);
  const font = add(null);
  const cid = add(null);
  const desc = add('<< /Type /FontDescriptor /FontName /HYGoThic-Medium /Flags 6 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>');
  objs[font - 1] = `<< /Type /Font /Subtype /Type0 /BaseFont /HYGoThic-Medium /Encoding /KSCms-UHC-H /DescendantFonts [${cid} 0 R] >>`;
  objs[cid - 1] = `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HYGoThic-Medium /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 1 >> /FontDescriptor ${desc} 0 R /DW 1000 /W [1 [${widths.join(' ')}]] >>`;
  const kids = [];
  for (const body of pageBodies) {
    const content = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function makeHangulSplitPdf() {
  const bodies = [];
  let carry = null; // 앞 쪽 끝에서 나뉜 항목: 다음 쪽 맨 위 줄로 이어질 조각
  PAGES.forEach((list, p) => {
    const rows = p === 0 ? [HEAD] : [];
    if (carry) rows.push(rowCells(carry, 'tail'));
    carry = null;
    list.forEach((idx, k) => {
      const it = ITEMS[idx];
      const last = k === list.length - 1;
      if (last && it.split) { rows.push(rowCells(it, 'head')); carry = it; } else rows.push(rowCells(it, 'whole'));
    });
    bodies.push(pageContent(rows, p === 0 ? 520 : 560, p === 0 ? '3학년 1학기 교사별 평가 계획' : null));
  });
  return buildPdf(bodies);
}

module.exports = { makeHangulSplitPdf, ITEMS, EXPECT, LABELS };
