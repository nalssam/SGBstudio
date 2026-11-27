// 나이스 자동 입력 스크립트 단위 테스트: node tests/unit-neis.mjs
// 줄 맞추기(건너뛰기·전출·목록에 없는 번호), 키 제한, 문자열 이스케이프, 스크립트 모양을 확인한다.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['10-korean.js', '68-neis.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const S = globalThis.SGB;
const N = S.neis;

let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  if (g === w) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${g}\n    want: ${w}`); }
};

// ── 키 제한 ──
for (const [src, want] of [
  ['{Tab}', '{Tab}'], ['{Tab 2}', '{Tab 2}'], ['{tab}{down}', '{Tab}{Down}'], ['{Enter} {Down}', '{Enter}{Down}'], ['+{Tab}', '+{Tab}'], ['^s', '^s'], ['^s {Tab}', '^s{Tab}'],
  ['', ''], ['#r', ''], ['!{F4}', ''], ['{F8}', ''], ['{Esc}', ''], ['^S', ''], ['{Tab 99}', ''], ['abc', ''], ['{Tab}hello', ''], ['{LWin}', ''], ['{Tab 2}{Tab 2}{Tab 2}{Tab 2}{Tab 2}{Tab 2}{Tab 2}{Tab 2}{Tab 2}{Tab 2}{Tab 2}{Tab 2}{Tab 2}', ''], [null, ''],
]) eq(N.cleanKeys(src), want, `키 ${JSON.stringify(src)}`);
eq(N.nextKeys({ next: 'tab', nextCount: 1 }), '{Tab}', '이동: Tab');
eq(N.nextKeys({ next: 'down', nextCount: 3 }), '{Down 3}', '이동: 아래 3번');
eq(N.nextKeys({ next: 'enter', nextCount: 99 }), '{Enter 10}', '이동 횟수는 10번까지');
eq(N.nextKeys({ next: 'custom', nextKeys: '{Tab}{Tab}{Down}' }), '{Tab}{Tab}{Down}', '직접 입력한 이동 키');
eq(N.nextKeys({ next: 'custom', nextKeys: '#r' }), '{Tab}', '허용하지 않는 키는 Tab으로');

// ── 설정 정리 ──
const c = N.normalize({ skip: ['3', 3, 'x', -1, 7], gone: [7, 9, '9'], next: 'zzz', delay: 5, save: 'keys', saveKeys: '#r', from: 0, edit: '{F2}' });
eq(c.skip, [3, 7], '전출 번호 정리');
eq(c.gone, [9], '목록에 없는 번호에서 겹친 번호 뺌');
eq([c.next, c.delay, c.save, c.from, c.edit], ['tab', 100, 'ask', 1, '{F2}'], '알 수 없는 값은 기본값으로');
eq(N.normalize(null).skipFlag, true, '기본: 유의 표현 칸 건너뜀');

// ── 계획 ──
// 번호 1~8. 3·6번은 초안 없음, 2번은 전출(줄 있음), 5번은 목록에 줄이 없음, 4번은 유의 표현, 8번은 글자 수 초과
const long = '가'.repeat(600);
const table = {
  cols: [{ id: 'subj:a', title: '국어', kind: 'subj' }],
  rows: [
    { no: 1, cells: [{ text: '첫 글' }] },
    { no: 2, cells: [{ text: '전출생 글' }] },
    { no: 3, cells: [{ text: '' }] },
    { no: 4, cells: [{ text: '유의 글', flag: { word: '학원' } }] },
    { no: 5, cells: [{ text: '없는 줄 글' }] },
    { no: 6, cells: [{ text: '   ' }] },
    { no: 7, cells: [{ text: '마지막\n줄 글' }] },
    { no: 8, cells: [{ text: long }] },
  ],
};
const H = { limit: () => 500, bytes: (t) => S.ko.bytes(t) };
const cfg = { skip: [2], gone: [5] };
const plan = N.plan(table, 0, cfg, H);
eq(plan.items.map((i) => i.no + i.act), ['1p', '2s', '3s', '4s', '5g', '6s', '7p', '8s'], '줄 동작');
eq(plan.items.map((i) => i.why || ''), ['', 'manual', 'blank', 'flag', 'gone', 'blank', '', 'over'], '건너뛴 까닭');
eq(plan.counts, { paste: 2, blank: 2, manual: 1, flag: 1, over: 1, gone: 1 }, '개수');
eq(plan.items[6].text, '마지막 줄 글', '줄바꿈은 공백 하나로');
const loose = N.plan(table, 0, Object.assign({}, cfg, { skipFlag: false, skipOver: false }), H);
eq(loose.items.map((i) => i.act).join(''), 'psspgspp', '유의·초과 건너뛰기를 끄면 그대로 넣는다');

// ── 키 흐름: 줄이 맞는지 ──
const ev = N.simulate(plan, cfg).events;
eq(ev, ['paste:1', '{Tab}', '{Tab}', '{Tab}', '{Tab}', '{Tab}', 'paste:7', '{Tab}', '{Tab}'], '키 흐름 모양');
// 이동 키 수 = 나이스 목록에 있는 줄 수(8줄 중 목록에 없는 1줄 제외 = 7)
eq(ev.filter((e) => e === '{Tab}').length, 7, '이동 키는 목록에 있는 줄마다 한 번');
eq(ev.filter((e) => e.startsWith('paste')).length, plan.counts.paste, '붙여넣기 횟수');
// 7번 글이 붙는 위치: 앞에 놓인 이동 키 수 = 1·2·3·4·6번 줄 다섯 번(5번은 목록에 없음)
eq(ev.indexOf('paste:7') - 1, 1 + 4, '7번 앞의 줄 수가 맞는다');
const withEdit = N.simulate(plan, Object.assign({ edit: '{F2}', next: 'down' }, cfg)).events;
eq(withEdit.slice(0, 3), ['edit', 'paste:1', '{Down}'], '입력 전 키와 이동 키');
// 시험 실행과 이어하기
const t1 = N.simulate(plan, cfg, { test: 3 });
eq([t1.events.length, t1.pos], [1 + 1 + 2, 4], '앞 3줄 시험: 1번 붙임(2키) + 2·3번 건너뜀(2키)');
const t2 = N.simulate(plan, cfg, { pos: t1.pos });
eq(t1.events.concat(t2.events), ev, '시험 뒤 이어하기 = 한 번에 한 것과 같다');
// 시작 번호
const from4 = N.plan(table, 0, Object.assign({}, cfg, { from: 4 }), H);
eq(from4.fromIndex, 4, '시작 번호 4 → 네 번째 줄');
eq(N.simulate(from4, cfg).events.filter((e) => e.startsWith('paste')), ['paste:7'], '4번부터는 7번만 붙인다');
eq(N.plan(table, 0, { from: 99 }, H).fromIndex, 9, '범위를 벗어난 시작 번호는 끝 다음');

// ── 문자열 이스케이프 ──
const nasty = '그는 "큰 소리"로 말함; 100% `백틱` 포함, 줄\n바꿈\t탭 {중괄호} $달러 %변수% ^캐럿 !느낌표 #샵';
const lit = N.quote(nasty);
eq(/\n|\r/.test(lit), false, '한 줄 문자열');
eq(N.unquote(lit), N.flat(nasty), '이스케이프를 되돌리면 원래 글(줄바꿈은 공백)');
eq(N.quote('a"b'), '"a`"b"', '따옴표');
eq(N.quote('a`b'), '"a``b"', '역따옴표');

// ── 스크립트 모양 ──
const nastyTable = { cols: [{ id: 'x', title: '국어 "특별" 항목', kind: 'subj' }], rows: [{ no: 1, cells: [{ text: nasty }] }, { no: 2, cells: [{ text: '' }] }, { no: 3, cells: [{ text: '둘째 글' }] }] };
const p2 = N.plan(nastyTable, 0, {}, H);
const src = N.script(p2, { save: 'click', delay: 600, replace: true }, { klass: '초등학교 3학년 2반 · 1학기' });
eq(src.charCodeAt(0), 0xfeff, 'UTF-8 BOM으로 시작');
eq(/\r\n/.test(src) && !/[^\r]\n/.test(src), true, '줄 끝은 CRLF');
eq(/[\u2028\u2029\u0000]/.test(src), false, '줄 구분 문자나 NUL이 없다');
const lines = src.slice(1).split('\r\n');
eq(lines[0], '#Requires AutoHotkey v2.0', 'v2 요구 선언');
// 모든 줄에서 큰따옴표가 짝을 이루는가(AutoHotkey는 문자열이 줄을 넘지 못한다)
const unbalanced = lines.filter((ln) => { let inStr = false; for (let i = 0; i < ln.length; i += 1) { if (ln[i] === '`') { i += 1; continue; } if (ln[i] === '"') inStr = !inStr; else if (!inStr && ln[i] === ';') break; } return inStr; });
eq(unbalanced, [], '큰따옴표가 짝이 맞지 않는 줄이 없다');
const rowLines = lines.filter((ln) => /^SgbRow\(\d/.test(ln));
eq(rowLines.length, 3, '줄 수');
eq(rowLines[1], 'SgbRow(2, "s")', '건너뛴 줄');
eq(N.unquote(rowLines[0].slice(rowLines[0].indexOf('"p", ') + 5, -1)), N.flat(nasty), '글이 그대로 들어간다');
eq(lines.includes('DELAY := 600') && lines.includes('REPLACE := true') && lines.includes('SAVE_MODE := "click"') && lines.includes('NEXT_KEYS := "{Tab}"'), true, '설정이 들어간다');
eq(lines.includes('FROM_INDEX := 1'), true, '시작 줄');
eq(['F7::SgbStart(TEST_COUNT)', 'F8::SgbStart(0)', 'F9::SgbRemember()', '#HotIf running', 'Esc::SgbStop()'].every((x) => lines.includes(x)), true, '단축키');
// 위험한 입력은 스크립트에 새 명령으로 새어 나가지 않는다
const evil = N.script(N.plan(table, 0, {}, H), { next: 'custom', nextKeys: '#r{Text}calc', edit: '!{F4}', save: 'keys', saveKeys: 'Run("calc")' }, { klass: '반\nRun("calc")' });
eq(/\nRun\("calc"\)/.test(evil), false, '이름 속 줄바꿈이 명령이 되지 않는다');
eq(evil.includes('NEXT_KEYS := "{Tab}"') && evil.includes('EDIT_KEYS := ""') && evil.includes('SAVE_MODE := "ask"') && evil.includes('SAVE_KEYS := ""'), true, '허용하지 않는 키 설정은 안전한 값으로');
// 글이 하나도 없어도 스크립트는 만들어진다
const none = N.script(N.plan({ cols: [{ id: 'x', title: '빈 항목' }], rows: [{ no: 1, cells: [{ text: '' }] }] }, 0, {}, H), {}, {});
eq(none.includes('SgbRow(1, "s")'), true, '빈 항목도 건너뜀 줄로 만든다');

// ── 파일 이름 ──
eq(N.fileName({ klass: '초등학교 3학년 2반 · 1학기' }, { col: { title: '국어/수학: "통합"' } }), '나이스입력_초등학교_3학년_2반_·_1학기_국어_수학_통합_.ahk', '윈도에서 못 쓰는 글자를 바꾼다');

console.log(`${fail ? '✗' : '✓'} 나이스 자동 입력: ${pass}개 통과${fail ? ', ' + fail + '개 실패' : ''}`);
process.exit(fail ? 1 : 0);
