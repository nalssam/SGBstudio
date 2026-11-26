// 평가계획서 인식(여러 쪽에 걸친 표 포함) 단위 테스트: node tests/unit-recognize.mjs
// PDF 읽기(pdf.js)는 쓰지 않고, 읽기 단계가 만들어 주는 '문단/표 블록'을 직접 지어 넣는다.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['10-korean.js', '15-rubric.js', '70-parse.js', '75-recognize.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const P = globalThis.SGB.parse;

let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  if (g === w) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${g}\n    want: ${w}`); }
};

// ── 시험용 표 만들기 ────────────────────────────────────────────────────
// 칸: 교과 | 단원 | 성취기준 | 평가요소 | 단계 | 기준  (세로선 위치 XS; 성취수준 머리칸은 단계·기준 두 칸에 걸친다)
const LV = ['매우 잘함', '잘함', '보통', '노력 요함'];
const XS = [40, 90, 160, 280, 380, 430, 550];
const ITEMS = {
  A: { subject: '국어', unit: '1. 경험과 관련지으며 이해해요', std: '[4국01-01] 중요한 내용을 파악하며 듣는다.', element: '▪중요한 내용 파악하기' },
  B: { subject: '국어', unit: '3. 알맞은 낱말로 표현해요', std: '[4국01-04] 상황에 알맞은 낱말로 표현한다.', element: '▪상황에 알맞게 표현하기' },
  C: { subject: '국어', unit: '5. 정확하게 글을 써요', std: '[4국03-01] 글의 의미를 정확하게 쓴다.', element: '▪글의 의미 정확하게 쓰기' },
  D: { subject: '사회', unit: '1. 사회 변화와 다양한 문화', std: '[4사01-01] 주변 여러 장소를 살펴본다.', element: '▪주변 장소 살펴보기' },
};
// entries: { head: true, dot? }(머리 행), { span: 글 }(가로로 합친 줄) 또는 항목. o: { page, top, bottom, noSubject(첫 칸 없음), levelsOf }
function planTable(entries, o = {}) {
  const off = o.noSubject ? 1 : 0;
  const cells = [];
  const add = (r, c, text, rs, cs) => { if (c - off >= 0) cells.push({ r, c: c - off, rs: rs || 1, cs: cs || 1, text }); };
  let r = 0;
  for (const e of entries) {
    if (e.span) { cells.push({ r, c: 0, rs: 1, cs: 6 - off, text: e.span }); r += 1; continue; } // 표 너비에 걸쳐 합친 줄
    if (e.head) {
      const dot = e.dot || '·';
      add(r, 0, '교과'); add(r, 1, `관련${dot}단원`); add(r, 2, '성취기준'); add(r, 3, '평가요소'); add(r, 4, '성취수준', 1, 2);
      r += 1;
      continue;
    }
    add(r, 0, e.subject, 4); add(r, 1, e.unit, 4); add(r, 2, e.std, 4); add(r, 3, e.element, 4);
    LV.forEach((lv, k) => { add(r + k, 4, lv); add(r + k, 5, `${e.element.replace(/^▪/, '')} ${lv} 수준의 기준 문장이다.`); });
    r += 4;
  }
  const t = { type: 'table', cells, rows: r, cols: 6 - off, page: o.page, top: o.top == null ? 0.06 : o.top, bottom: o.bottom == null ? 0.94 : o.bottom, xs: XS.slice(off) };
  return P.buildGrid(t);
}
const rec = (blocks) => P.recognize(blocks, {});
const names = (r) => r.subjects.map((s) => `${s.name}:${s.items.length}`).join(' ');
const allItems = (r) => r.subjects.flatMap((s) => s.items);
const full = (r) => allItems(r).every((it) => Object.keys(it.levels).length === 4);
const H = { head: true };

// 1) 머리글은 첫 쪽에만 — 둘째 쪽 표(머리글 없음)도 이어서 읽는다
{
  const r = rec([planTable([H, ITEMS.A, ITEMS.B], { page: 1, bottom: 0.95 }), planTable([ITEMS.C, ITEMS.D], { page: 2, top: 0.05, bottom: 0.5 })]);
  eq(names(r), '국어:3 사회:1', '머리글 없는 둘째 쪽 표도 읽는다');
  eq(full(r), true, '둘째 쪽 항목도 단계 4개를 다 읽는다');
  eq(r.pages, [1, 2], '읽은 쪽 번호가 1·2쪽이다');
}

// 2) 머리 행만 쪽 아래에 남고 내용은 다음 쪽에서 시작 — 같은 칸 구조면 이어 읽는다
{
  const r = rec([planTable([H], { page: 1, top: 0.86, bottom: 0.9 }), planTable([ITEMS.A, ITEMS.D], { page: 2, top: 0.05, bottom: 0.5 })]);
  eq(names(r), '국어:1 사회:1', '머리 행만 있는 표 뒤의 내용 표를 읽는다');
  eq(full(r), true, '단계 4개를 읽는다(단계 이름 칸은 내용 표에서 찾는다)');
}

// 3) 둘째 쪽 표에 첫 칸(교과)이 빠져 칸 수가 달라도, 세로선 위치로 짝지어 읽는다 — 과목은 앞에서 이어 온다
{
  const r = rec([planTable([H, ITEMS.A], { page: 1, bottom: 0.95 }), planTable([ITEMS.B], { page: 2, top: 0.05, bottom: 0.4, noSubject: true })]);
  eq(names(r), '국어:2', '칸 수가 다른 둘째 쪽 표를 위치로 짝지어 읽는다');
  eq(full(r), true, '그 표의 단계도 4개');
}

// 4) 이어 붙이면 안 되는 표들
{
  // 칸 수는 같지만 세로선 위치가 다른 표(수업 설계안 같은 다른 표): 내용이 평가 항목처럼 보여도 잇지 않는다
  const other = { type: 'table', cells: [], rows: 2, cols: 6, page: 2, top: 0.05, bottom: 0.4, xs: [40, 120, 200, 300, 400, 480, 550] };
  const rows = [['수업', '활동', '[4국01-01] 중요한 내용을 파악하며 듣는다.', '▪중요한 내용 파악하기 놀이', '매우 잘함', '중요한 내용을 정확하게 말한다.'], ['수업', '활동', '', '', '잘함', '중요한 내용을 알맞게 말한다.']];
  rows.forEach((row, i) => row.forEach((text, c) => other.cells.push({ r: i, c, rs: 1, cs: 1, text })));
  eq(names(rec([planTable([H, ITEMS.A], { page: 1 }), P.buildGrid(other)])), '국어:1', '세로선 위치가 다른 표는 잇지 않는다');
  // 앞 쪽 표가 쪽 중간에서 끝났다(다음 쪽으로 이어질 까닭이 없다)
  eq(names(rec([planTable([H, ITEMS.A], { page: 1, bottom: 0.4 }), planTable([ITEMS.D], { page: 2, top: 0.05 })])), '국어:1', '앞 표가 쪽 중간에서 끝났으면 잇지 않는다');
  // 다음 쪽이 아니다
  eq(names(rec([planTable([H, ITEMS.A], { page: 1 }), planTable([ITEMS.D], { page: 3, top: 0.05 })])), '국어:1', '쪽이 떨어져 있으면 잇지 않는다');
  // 둘째 표가 쪽 가운데에서 시작한다
  eq(names(rec([planTable([H, ITEMS.A], { page: 1 }), planTable([ITEMS.D], { page: 2, top: 0.5 })])), '국어:1', '쪽 위에서 시작하지 않으면 잇지 않는다');
  // 쪽 번호를 모르는 문서(HWP·HWPX)
  eq(names(rec([planTable([H, ITEMS.A], {}), planTable([ITEMS.D], {})])), '국어:1', '쪽 번호가 없으면 잇지 않는다');
}

// 5) 한 표 안에 되풀이된 머리 행(가운뎃점이 다른 글자여도)은 항목으로 읽지 않는다
{
  const r = rec([planTable([H, ITEMS.A, { head: true, dot: '･' }, ITEMS.B, { head: true, dot: '·' }, ITEMS.C], { page: 1 })]);
  eq(names(r), '국어:3', '되풀이된 머리 행을 건너뛴다');
  eq(allItems(r).map((it) => it.element), ['중요한 내용 파악하기', '상황에 알맞게 표현하기', '글의 의미 정확하게 쓰기'], '머리 행이 항목 글에 섞이지 않는다');
}

// 6) 과목 칸이 없는 표: 쪽 위에 적힌 과목 제목을 따라간다
{
  const noCode = (it) => Object.assign({}, it, { std: it.std.replace(/^\[[^\]]+\]\s*/, '') });
  const title = (text, page) => ({ type: 'p', text, page });
  const bare = (items, page) => {
    const t = planTable([H, ...items], { page, noSubject: true });
    return t;
  };
  const r = rec([title('2026학년도 3학년 2학기 교사별 평가계획', 1), title('국어', 1), bare([noCode(ITEMS.A)], 1), title('02 3학년 2학기 사회', 2), bare([noCode(ITEMS.D)], 2)]);
  eq(names(r), '국어:1 사회:1', '쪽 위 과목 제목으로 과목이 바뀐다');
  eq(r.hints, { year: 2026, grade: 3, semester: 2 }, '학년도·학년·학기 단서를 읽는다');
}

// 6-2) 과목이 아닌 줄: 표 아래의 문항 수 요약 줄, 과목 칸에 든 주석, 과목이 여럿 적힌 목록
{
  const SUM = '▣ 2학기 문항수: 국어(3), 사회(2), 도덕(2), 수학(3), 과학(5), 실과(3), 체육(3), 음악(2), 미술(2), 영어(2)';
  const r = rec([planTable([H, ITEMS.A, ITEMS.D, { span: SUM }], { page: 1 })]);
  eq(names(r), '국어:1 사회:1', '표 너비에 걸친 요약 줄은 과목도 평가 항목도 아니다');
  const junk = Object.assign({}, ITEMS.B, { subject: SUM });
  eq(names(rec([planTable([H, ITEMS.A, junk], { page: 1 })])), '국어:2', '과목 칸에 든 요약 글은 과목 이름으로 쓰지 않는다');
  eq(names(rec([planTable([H, Object.assign({}, ITEMS.A, { subject: '국어(3)' })], { page: 1 })])), '국어:1', "'국어(3)'은 국어로 읽는다");
  eq(P.subjectLike(SUM), null, '요약 줄은 과목 이름이 아니다');
  eq(P.subjectLike('국어, 사회'), null, '쉼표로 늘어놓은 글은 과목 이름이 아니다');
  eq(P.subjectLike('창의적 체험활동'), '창의적 체험활동', '아는 과목은 그대로');
  eq(P.subjectLike('우리 마을 프로젝트'), '우리 마을 프로젝트', '짧은 이름은 학교가 정한 과목으로 받아들인다');
  // 과목 칸이 없는 표: 가로로 합친 과목 제목 줄을 따라간다
  const noCode = (it) => Object.assign({}, it, { std: it.std.replace(/^\[[^\]]+\]\s*/, '') });
  const r2 = rec([planTable([H, { span: '국어' }, noCode(ITEMS.A), { span: '사회' }, noCode(ITEMS.D), { span: SUM }], { page: 1, noSubject: true })]);
  eq(names(r2), '국어:1 사회:1', '표 안의 과목 제목 줄로 과목이 바뀐다');
  // 과목이 여럿 적힌 문단은 제목이 아니다(마지막 과목으로 바뀌지 않는다)
  const p = (text) => ({ type: 'p', text, page: 1 });
  const r3 = rec([p('국어'), planTable([H, noCode(ITEMS.A)], { page: 1, noSubject: true }), p('국어(3), 사회(2), 도덕(2)'), planTable([H, noCode(ITEMS.B)], { page: 2, noSubject: true })]);
  eq(names(r3), '국어:2', '과목을 늘어놓은 문단은 과목 제목으로 읽지 않는다');
}

// 7) 성취기준 코드: 줄표 모양이 달라도, 칸 안 띄어쓰기가 있어도 같은 코드로
{
  const std = (s) => P.parseStandards(s, null).map((x) => x.code);
  eq(std('[4사07–01] 가'), ['4사07-01'], '긴 줄표(–)');
  eq(std('[4사07—01] 가'), ['4사07-01'], '더 긴 줄표(—)');
  eq(std('[4사07−01] 가'), ['4사07-01'], '수학 빼기표(−)');
  eq(std('[ 4국01 - 01 ] 가 [4국01-02] 나'), ['4국01-01', '4국01-02'], '괄호 안 띄어쓰기와 코드 여럿');
}

// 8) 쪽 점검: 읽지 못한 쪽·빈 쪽을 알려 준다
{
  const info = { 1: { codes: 3, tables: 1, chars: 900 }, 2: { codes: 2, tables: 1, chars: 800 }, 3: { codes: 4, tables: 1, chars: 850 }, 4: { codes: 0, tables: 0, chars: 300 }, 5: { codes: 0, tables: 0, chars: 0 } };
  const c = P.coverage(5, info, { pages: [1, 2] });
  eq(c, { total: 5, read: [1, 2], missed: [3], blank: [5] }, '읽지 못한 쪽(3)과 빈 쪽(5)');
  eq(P.coverage(0, null, { pages: [] }), null, '쪽 정보가 없는 문서(HWP 등)는 점검하지 않는다');
  eq(P.coverage(2, { 1: { codes: 1, chars: 500 }, 2: { codes: 0, chars: 400 } }, { pages: [1] }).missed, [], '코드가 없는 쪽은 놓친 쪽이 아니다');
}

// 9) AI에 보낼 글: 쪽 표시와 나누기
{
  const t = { type: 'table', cells: [{ r: 0, c: 0, rs: 1, cs: 1, text: '가' }, { r: 0, c: 1, rs: 1, cs: 1, text: '나' }, { r: 1, c: 0, rs: 1, cs: 1, text: '다' }, { r: 1, c: 1, rs: 1, cs: 1, text: '라' }], page: 1, rowPage: [1, 2] };
  P.buildGrid(t);
  const text = P.toText([{ type: 'p', text: '제목', page: 1 }, t]);
  const lines = text.split('\n');
  eq(lines.filter((l) => P.PAGE_MARK.test(l)), ['── 1쪽 ──', '── 2쪽 ──'], '쪽이 바뀔 때마다 쪽 표시를 넣는다');
  eq(lines.indexOf('── 2쪽 ──') > lines.indexOf('| 가 | 나 |'), true, '표 안에서 쪽이 바뀌는 줄 앞에 표시가 놓인다');

  // 쪽마다 1500자 안팎인 6쪽 → 쪽 경계에서 자른다
  const page = (n) => [`── ${n}쪽 ──`, ...Array.from({ length: 30 }, (_, i) => `${n}쪽 ${i}번째 줄 ${'가'.repeat(40)}`)].join('\n');
  const doc = [1, 2, 3, 4, 5, 6].map(page).join('\n');
  const chunks = P.chunkText(doc, 4000);
  eq(chunks.length, 3, '쪽 경계에서 3덩이로 나눈다');
  eq(chunks.every((c) => P.PAGE_MARK.test(c.split('\n')[0]) && c.length <= 4000), true, '덩이마다 쪽 표시로 시작하고 크기를 넘지 않는다');
  eq(chunks.join('\n'), doc, '나눈 덩이를 이으면 원래 글이다');
  // 한 쪽이 너무 길면 줄 단위로 자른다
  const long = ['── 1쪽 ──', ...Array.from({ length: 300 }, (_, i) => `줄 ${i} ${'나'.repeat(40)}`)].join('\n');
  const parts = P.chunkText(long, 4000);
  eq(parts.length >= 4 && parts.every((c) => c.length <= 4000), true, '쪽이 길면 줄 단위로 자른다');
  eq(parts.join('\n'), long, '그래도 이으면 원래 글이다');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
