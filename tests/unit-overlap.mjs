// 학생끼리 겹치는 글 찾기·AI 없이 바꿔 쓰기·AI로 바꿀 때의 기준: node tests/unit-overlap.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['10-korean.js', '60-ai.js', '65-polish.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const S = globalThis.SGB;
const P = S.polish;
const K = S.ko;
S.sleep = async () => {};

let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  if (g === w) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${g}\n    want: ${w}`); }
};
const ok = (v, label, extra) => { if (v) pass += 1; else { fail += 1; console.log(`✗ ${label}${extra ? '\n    ' + extra : ''}`); } };

const A1 = '주장을 파악하고 근거가 타당한지 평가할 수 있음.';
const A2 = '글의 구조를 고려하며 주제를 파악하고 내용을 요약할 수 있음.';
const NOTE = '주장과 근거의 타당성 평가하며 듣기 과제를 모둠 친구들과 의견을 나누며 해결함.';
const col = (texts) => [{ id: 'c', texts: texts.map((t, i) => (typeof t === 'string' ? { no: i + 1, t } : t)) }];

// 1) 겹침 찾기: 똑같은 글 · 같은 문장 · 글자가 많이 겹치는 두 글
{
  const o = P.overlap(col([`${A1} ${A2}`, `${A1} ${A2}`, `${A1} 맡은 역할을 성실하게 수행함.`, '학급 임원으로서 회의를 차분하게 이끎.']));
  eq(o.same.map((g) => g.nos), [[1, 2]], '글 전체가 똑같은 학생을 한 묶음으로 찾는다');
  eq(o.shared.map((g) => [g.sentence, g.nos]), [[A1, [1, 2, 3]]], '서로 다른 글에 든 똑같은 문장을 찾는다(똑같은 글의 학생도 함께 센다)');
  eq(o.cells, 3, '똑같은 글이거나 같은 문장이 든 칸 수');
  ok(o.near >= 1, '똑같은 글끼리도 닮은 두 학생으로 센다', String(o.near));
  const p = P.overlap(col(['모둠 활동에서 친구들과 힘을 모아 과제를 해결함.', '모둠 활동에서 친구들과 힘을 모아 과제를 해결하는 모습을 보임.']));
  eq([p.same.length, p.shared.length, p.pairs.length, p.near], [0, 0, 1, 1], '문장은 달라도 글자가 70% 이상 겹치면 닮은 두 글로 찾는다');
  ok(p.pairs[0].sim >= 0.7 && p.pairs[0].sim < 1, '닮은 정도는 0.7 이상 1 미만', String(p.pairs[0].sim));
  eq(P.overlap(col(['(1학기) 맡은 일을 끝까지 해냄. 친구를 도와줌.', '(1학기) 맡은 일을 끝까지 해냄. 책을 즐겨 읽음.'])).shared.length, 1, '학기 표시는 떼고 문장을 견준다');
}

// 2) 한 문장 바꿔 쓰기: 뜻과 수준은 그대로
{
  const f = P.forms('두 양의 관계를 비로 나타내고 그 의미를 설명할 수 있음.');
  for (const want of ['설명함.', '설명하는 모습을 보임.', '설명할 줄 앎.', '설명하는 능력을 갖춤.']) ok(f.some((x) => x.endsWith(want)), `'~할 수 있음'을 '${want}'로 바꿔 쓴다`, f.join(' | '));
  ok(!f.includes('두 양의 관계를 비로 나타내고 그 의미를 설명할 수 있음.') && new Set(f).size === f.length, '본디 문장은 넣지 않고 같은 꼴을 두 번 내지 않는다');
  ok(f.every((x) => /[가-힣]\.$/.test(x) && !/ {2}/.test(x)), '모두 마침표로 끝나고 띄어쓰기가 바르다');

  const low = P.forms('교사의 도움을 받아 화학 반응에서 질량이 보존됨을 실험 결과로 추론할 수 있음.');
  ok(low.length > 0 && !low.some((x) => /줄 앎|능력을 갖춤|해 냄/.test(x)), '도움을 받는 수준의 문장은 더 잘한 것처럼 읽히는 끝맺음을 쓰지 않는다', low.join(' | '));
  ok(low.every((x) => /^교사의 도움(?:을 받아|으로) /.test(x)), "'교사의 도움'이라는 수준 표시는 남는다");
  eq(P.forms('학교 생활 습관을 형성하여 안전하고 건강하게 생활하는 데 꾸준한 노력이 필요함.').filter((x) => !/필요함\.$/.test(x)), [], "상태를 말하는 끝('필요함')은 바꾸지 않는다");

  const named = P.forms('이차방정식을 풀고 활용하여 문제 해결하기 결과물을 꼼꼼히 다시 살펴 고쳐 씀.');
  ok(named.length > 0 && named.every((x) => x.includes('이차방정식을 풀고 활용하여 문제 해결하기 결과물')), "'○○하기 결과물'처럼 이름으로 쓰인 구절은 건드리지 않는다", named.join(' | '));
  const kept = P.forms(NOTE, { keep: ['주장과 근거의 타당성 평가하며 듣기'] });
  ok(kept.length > 0 && kept.every((x) => x.includes('주장과 근거의 타당성 평가하며 듣기')), '평가 항목 이름(keep)은 건드리지 않는다', kept.join(' | '));
  const quoted = P.forms("'끝까지 해내기' 다짐을 끝까지 지킴.");
  ok(quoted.every((x) => x.includes("'끝까지 해내기'")), '따옴표 안은 건드리지 않는다', quoted.join(' | '));

  ok(!P.forms('친구들이 자주 칭찬함.').some((x) => /모습을 보임/.test(x)), "다른 주어가 있는 문장은 '학생이 ~하는 모습'으로 바꾸지 않는다");
  ok(P.forms('맡은 일은 끝까지 해내는 책임감이 강함.').includes('맡은 일은 끝까지 해내는 강한 책임감을 지님.'), "'~는 책임감이 강함' → '~는 강한 책임감을 지님'");
  ok(P.forms('거짓 없이 바르게 행동하여 친구들에게 믿음을 줌.').includes('거짓 없이 바르게 행동하여 친구들에게 믿음을 주는 모습을 보임.'), "'믿음을 줌' → '믿음을 주는 모습을 보임'");
  ok(P.forms('누구와도 스스럼없이 어울려 친구들이 좋아함.').every((x) => !/모습을 보임/.test(x)), "'친구들이 좋아함'처럼 주어가 따로 있으면 건너뛴다");
  ok(P.forms('도움이 필요한 친구를 보면 먼저 다가가 도와줌.').some((x) => /도와주는 모습을 보임\.$/.test(x)), "'다가가'는 주어로 보지 않는다");
  ok(P.forms('친구들 사이의 오해를 풀어 주며 사이좋게 지내도록 도움.').some((x) => /돕는 모습을 보임\.$/.test(x)), "'도움' → '돕는 모습을 보임'");
  ok(P.forms('성격이 밝고 명랑하여 학급 분위기를 활기차게 만듦.').every((x) => !/만들는/.test(x)), "'만듦'을 '만들는'으로 잘못 바꾸지 않는다");
  eq(P.forms('작은 일에도 고마움을 표현할 줄 앎.').filter((x) => /수 있음\.$/.test(x)).length > 0, true, "'~할 줄 앎' → '~할 수 있음'");
  eq(P.forms('색과 형태에 대한 감각이 좋아 작품 표현이 섬세함.'), [], '바꿔 쓸 말이 없는 문장은 빈 목록');
  // 틀린 말을 만들지 않는다
  const all = (sen) => P.forms(sen, { max: 80 });
  ok(all('예술 활동에서 표현하고 싶은 주제를 정해 작품을 만들고 친구들의 감상 의견을 반영해 보완함.').every((x) => /표현하고 싶은/.test(x)), "'~하고 싶은'의 '고'는 바꾸지 않는다");
  ok(all('차분하게 살펴보는 습관을 기르고 있음.').every((x) => !/기르며 있음/.test(x)), "'~고 있음'의 '고'는 '며'로 바꾸지 않는다");
  ok(all('글의 내용을 정확하게 이해하고 있음.').every((x) => /이해하고 있음\.$/.test(x)), "상태를 말하는 '이해하고 있음'은 '~는 중임'으로 바꾸지 않는다");
  ok(all('자신의 물건을 정리하는 습관을 기르기 위해 노력하고 있음.').some((x) => /노력하는 중임\.$/.test(x)), "'노력하고 있음' → '노력하는 중임'");
  eq(all('학급 회장이 됨.'), [], "'회장이 됨'을 '되고 있음'으로 바꾸지 않는다");
  ok(all('학교 생활 습관과 학습 습관을 형성하여 안전하고 건강하게 생활함.').some((x) => /건강하고 안전하게 생활/.test(x)), "나란히 놓인 그림씨는 차례를 바꾼다: '안전하고 건강하게' → '건강하고 안전하게'");
  ok(all('여러 활동 중 가장 좋아하는 활동을 골라 발표함.').every((x) => /여러 활동 중 가장/.test(x)), "'여러 활동 중 가장'의 '중'은 건드리지 않는다");
}

// 3) '~며,'로 잇기
{
  eq(P.toMyeo('모둠 활동에서 친구들과 힘을 모아 과제를 해결함.'), '모둠 활동에서 친구들과 힘을 모아 과제를 해결하며,', "'~함' → '~하며,'");
  eq(P.toMyeo('친구들을 이끌면서도 의견을 존중하여 신뢰를 얻음.'), '친구들을 이끌면서도 의견을 존중하여 신뢰를 얻으며,', "'~음' → '~으며,'");
  eq(P.toMyeo('협력적인 분위기를 만듦.'), '협력적인 분위기를 만들며,', "'만듦' → '만들며,'");
  eq(P.toMyeo('친구를 먼저 생각하는 따뜻한 마음.'), null, '이름씨로 끝난 문장은 잇지 않는다');
  eq(P.toMyeo('맡은 일을 해내며, 친구를 도와줌.'), null, "이미 '~며,'로 이은 문장은 더 잇지 않는다");
}

// 4) 한 칸에서 학생끼리 똑같은 문장이 남지 않게
const apply = (texts, r) => texts.map((x) => Object.assign({}, x, { t: r.out.get(x.no) || x.t }));
{
  const texts = [1, 2, 3, 4, 5, 6].map((no) => ({ no, t: `${A1} ${A2}`, free: true }));
  const r = P.unshare(texts);
  const after = apply(texts, r);
  const o = P.overlap(col(after));
  eq([r.out.size, r.left, o.same.length, o.shared.length, o.cells], [5, 0, 0, 0, 0], '똑같은 글 여섯 개: 한 명만 그대로 두고 다섯 명을 바꿔 똑같은 문장이 하나도 남지 않는다');
  ok(!r.out.has(1), '번호가 가장 빠른 학생의 글은 그대로 둔다');
  ok(after.every((x) => /주장/.test(x.t) && /근거/.test(x.t) && /글의 구조/.test(x.t) && /요약/.test(x.t)), '바꾼 글에도 배운 내용의 낱말은 그대로 있다');
  eq(P.unshare(after).out.size, 0, '한 번 더 돌려도 더 바꾸지 않는다(끝난 상태)');

  // 손본 글(lock)은 그대로, 문장 차례를 바꿔도 되는 글(free)이 아니면 차례를 지킨다
  const locked = [{ no: 1, t: `${A1} ${A2}` }, { no: 2, t: `${A1} ${A2}`, lock: true }];
  const lr = P.unshare(locked);
  eq([lr.out.has(2), lr.out.has(1)], [false, true], '선생님이 손본 글은 번호가 뒤여도 그대로 두고 다른 글을 바꾼다');
  const fixed = lr.out.get(1);
  ok(/^주장을/.test(fixed) && fixed.indexOf('주장') < fixed.indexOf('글의 구조'), '차례를 바꿔도 되는 글이 아니면 문장 차례를 지킨다', fixed);

  // 학기 표시
  const sem = [1, 2, 3].map((no) => ({ no, t: `(1학기) ${A1} ${A2}`, free: true }));
  const sr = P.unshare(sem);
  ok([...sr.out.values()].every((t) => t.startsWith('(1학기) ')), '학기 표시는 글머리에 그대로 둔다');

  // 이음말: 한 글에 같은 이음말을 두 번 쓰지 않고, 이음말이 붙은 문장 옆에는 또 붙이지 않는다
  const many = Array.from({ length: 14 }, (_, i) => ({ no: i + 1, t: `${A1} ${A2} ${NOTE}`, free: true }));
  const mr = P.unshare(many);
  const LINK = /(?:^|\. )(또한|아울러|이와 함께|더불어) /g;
  ok(apply(many, mr).every((x) => { const m = x.t.match(LINK) || []; return m.length <= 1; }), '세 문장짜리 글에는 이음말을 한 번까지만 쓴다');
  eq(P.overlap(col(apply(many, mr))).same.length, 0, '열네 명이 같은 글이어도 글 전체가 똑같은 학생은 남지 않는다');

  // 글자 수 한도: 한도 안이던 글이 한도를 넘지 않는다
  const tight = [1, 2, 3, 4, 5, 6, 7, 8].map((no) => ({ no, t: `${A1} ${A2}`, free: true }));
  const cap = K.bytes(`${A1} ${A2}`) + 6;
  const tr = P.unshare(tight, { limitOf: () => cap });
  ok([...tr.out.values()].every((t) => K.bytes(t) <= cap), '바꾼 글이 글자 수 한도를 새로 넘지 않는다', [...tr.out.values()].map((t) => K.bytes(t)).join(','));

  // 바꿔 쓸 말이 없으면 남기고 수를 알린다
  const stuck = [1, 2].map((no) => ({ no, t: '색과 형태에 대한 감각이 좋아 작품 표현이 섬세함.', free: true }));
  const st = P.unshare(stuck);
  eq([st.out.size, st.left], [0, 1], '바꿔 쓸 말이 없는 한 문장짜리 글은 그대로 두고 남은 수를 센다');

  // 합쳐서 한 칸에 넣는 글(자율+동아리): 임자 표를 함께 쓰면 부분끼리도 같은 문장이 나오지 않는다
  const SEN = '학교 행사에서 맡은 역할을 성실하게 수행함.';
  const share = { owner: new Map(), all: new Set([P.norm(SEN)]) };
  const part1 = P.unshare([{ no: 1, t: SEN, free: true }], share);
  const part2 = P.unshare([{ no: 1, t: SEN, free: true }, { no: 2, t: SEN, free: true }], share);
  eq([part1.out.size, part2.out.has(1), part2.out.has(2)], [0, false, true], '같은 학생의 두 부분에 든 같은 문장은 두고, 다른 학생의 문장만 바꾼다');
}

// 5) 글 하나를 다른 글들과 견주기
{
  const others = [`${A1} ${A2}`, '학급 임원으로서 회의를 차분하게 이끎.'].map(P.shape);
  const same = P.judge(`${A1} ${A2}`, others, 0.67);
  eq([same.n, same.max, same.shared], [1, 1, 2], '똑같은 글: 닮은 글 1개, 닮은 정도 1, 같은 문장 2개');
  const far = P.judge('여러 자료를 견주어 보며 글쓴이의 생각이 믿을 만한지 따져 봄.', others, 0.67);
  eq([far.n, far.shared, far.near.length], [0, 0, 0], '다른 글: 닮은 글도 같은 문장도 없다');
  const close = P.judge(`${A1} 글의 구조를 고려하며 주제를 파악하고 내용을 요약함.`, others, 0.67);
  eq([close.n, close.shared, close.near[0]], [1, 1, `${A1} ${A2}`], '닮은 글을 가까운 것부터 알려 준다');
}

// 6) 지시문: 겹치는 글 바꿔 쓰기
const CTX = { classLine: '초등학교 6학년 2학기', labels: ['매우 잘함', '잘함', '보통', '노력 요함'], tones: ['top', 'plain', 'partial', 'low'] };
const inputOf = (prompt) => { const lines = prompt.split('\n'); return JSON.parse(lines[lines.indexOf('[입력]') + 1]); };
{
  const g = { sid: 'subj:s1', subject: '국어', basis: `${A1} ${A2}`, labels: ['잘함', '잘함'], facts: '', cells: [{ no: 1 }, { no: 2 }] };
  const vary = P.prompt([{ g, cells: g.cells }], Object.assign({ task: 'vary', near: () => ['닮은 글 하나.'] }, CTX));
  ok(/겹치는 글을 서로 다른 글로 바꿔 쓰기/.test(vary) && /글자가 절반 넘게 겹치지 않게/.test(vary), '바꿔 쓰기 지시문: 글 전체가 닮지 않게 쓰라고 알린다');
  eq(inputOf(vary).g1, { 항목: '국어', 초안: `${A1} ${A2}`, 개수: 2, 수준: ['잘함', '잘함'], '닮은 글': ['닮은 글 하나.'] }, "바꿔 쓰기 입력: 항목·초안·개수·수준·닮은 글");
  ok(/'닮은 글'은 다른 학생의 글입니다/.test(vary), "닮은 글이 있으면 그 글과 다르게 쓰라고 알린다");
  const plain = P.prompt([{ g, cells: g.cells }], CTX);
  ok(!/닮은 글|겹치는 글을 서로 다른 글로/.test(plain) && inputOf(plain).g1.과목 === '국어', '다듬기 지시문은 그대로다');
  const act = { sid: 'act:auto', subject: '자율·자치활동', basis: '학급 회의에서 의견을 분명하게 말함.', labels: [], facts: '', cells: [{ no: 1 }] };
  ok(!/\[단계\]/.test(P.prompt([{ g: act, cells: act.cells }], Object.assign({ task: 'vary' }, CTX))), '수준이 없는 글(창체·행발)에는 단계 설명을 넣지 않는다');
}

// 7) AI로 바꿀 때: 부르는 쪽 기준(check)에 맞을 때까지 다시 받고, 끝까지 안 되면 가장 나은 글만
const fakeChat = (make, log) => async ({ user }) => {
  const input = inputOf(user);
  if (log) log.push(input);
  const out = {};
  for (const id in input) out[id] = Array.from({ length: input[id].개수 }, (_, k) => make(input[id], k, log ? log.length : 0));
  return JSON.stringify(out);
};
{
  const cells = [{ sid: 'c', subject: '국어', no: 2, basis: `${A1} ${A2}`, labels: [] }];
  // 첫 글은 닮았다고 돌려보내고, 다시 받은 글은 받는다
  let log = [];
  let got = [];
  let stat = await P.run({
    cells, ctx: Object.assign({ task: 'vary', near: (part) => part.cells[0].near || [] }, CTX), gap: 0,
    chat: fakeChat((g, k, n) => `${n}번째로 받은 글로 자료를 견주어 읽고 생각을 정리함.`, log),
    check: (cell, t) => { if (/^1번째/.test(t)) { cell.near = ['닮은 글.']; return false; } return true; },
    apply: (c, t) => got.push(t),
  });
  eq([stat.done, stat.calls, got.length, /^2번째/.test(got[0])], [1, 2, 1, true], '기준에 안 맞는 글은 넣지 않고 다시 받는다');
  eq([log[0].g1['닮은 글'], log[1].g1['닮은 글']], [undefined, ['닮은 글.']], "다시 받을 때 '닮은 글'을 알려 준다");

  // 끝까지 안 맞으면: 부르는 쪽이 고른 글을 넣고 weak로 센다
  got = [];
  stat = await P.run({
    cells, ctx: Object.assign({ task: 'vary' }, CTX), gap: 0, rounds: 2,
    chat: fakeChat((g, k, n) => `${n}번째 글은 여전히 닮았음.`),
    check: (cell, t, last) => (last ? { use: '가장 나았던 글.' } : false),
    apply: (c, t) => got.push(t),
  });
  eq([stat.done, stat.weak, stat.kept, got], [1, 1, 0, ['가장 나았던 글.']], '마지막 차례에는 가장 나았던 글을 넣는다');

  // 나아진 글이 없으면: 넣지 않고 그대로 둔다
  got = [];
  stat = await P.run({
    cells, ctx: Object.assign({ task: 'vary' }, CTX), gap: 0, rounds: 2,
    chat: fakeChat((g, k, n) => `${n}번째 글은 여전히 닮았음.`),
    check: (cell, t, last) => (last ? null : false),
    apply: (c, t) => got.push(t),
  });
  eq([stat.done, stat.kept, stat.failed, got.length], [0, 1, 0, 0], '나아진 글이 없으면 지금 글을 그대로 둔다');

  // check가 없으면 예전과 같다
  got = [];
  stat = await P.run({ cells, ctx: CTX, gap: 0, chat: fakeChat(() => '자료를 견주어 읽고 생각을 정리함.'), apply: (c, t) => got.push(t) });
  eq([stat.done, stat.weak, stat.kept, got.length], [1, 0, 0, 1], 'check를 주지 않으면 받은 글을 그대로 넣는다');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
