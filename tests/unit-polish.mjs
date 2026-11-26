// AI 다듬기(학생마다 다른 문장) 단위 테스트: node tests/unit-polish.mjs
// 실제 AI 대신 가짜 응답 함수를 넣어, 묶기·나누기·겹침 검사·다시 받기를 확인한다.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['10-korean.js', '60-ai.js', '65-polish.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const S = globalThis.SGB;
const P = S.polish;
S.sleep = async () => {};

let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  if (g === w) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${g}\n    want: ${w}`); }
};

const BASIS_A = '중요한 내용과 주제를 파악하며 듣고 그 내용을 요약함. 상황과 상대의 입장을 이해하고 예의를 지키며 대화함.';
const BASIS_B = '중요한 내용과 주제를 파악하며 듣고 그 내용을 요약함. 도움을 받아 상황에 맞게 대화하려고 노력함.';
const cellsOf = (sid, subject, basis, nos, labels) => nos.map((no) => ({ sid, subject, no, basis, labels }));
const CTX = { classLine: '초등학교 3학년 2학기', labels: ['매우 잘함', '잘함', '보통', '노력 요함'], tones: ['top', 'plain', 'partial', 'low'] };

// 지시문에서 [입력] JSON 꺼내기
const inputOf = (prompt) => { const lines = prompt.split('\n'); return JSON.parse(lines[lines.indexOf('[입력]') + 1]); };
// 가짜 AI: make(묶음, 몇 번째 글, 몇 번째 요청) → 글
const fakeChat = (make, log) => async ({ user }) => {
  const input = inputOf(user);
  if (log) log.push({ prompt: user, input });
  const out = {};
  for (const id in input) out[id] = Array.from({ length: input[id].개수 }, (_, k) => make(input[id], k, log ? log.length : 0));
  return JSON.stringify(out);
};
const sharesSentence = (texts) => {
  const seen = new Set();
  for (const t of texts) { for (const x of new Set(P.sentencesOf(t))) { if (seen.has(x)) return true; seen.add(x); } }
  return false;
};
let serial = 0;
// 낱말이 서로 겹치지 않는 글(번호만 다른 글은 '거의 같은 문장'으로 걸러지므로)
const word = (n, k) => Array.from({ length: 6 }, (_, i) => String.fromCharCode(0xac00 + ((n * 7919 + k * 613 + i * 104729) % 11172))).join('');
const distinct = (row) => { serial += 1; return `${row.과목} ${word(serial, 1)} ${word(serial, 2)} 첫 문장임. ${row.과목} ${word(serial, 3)} ${word(serial, 4)} 둘째 문장임.`; };

// 1) 묶기: 같은 과목·같은 초안인 학생은 한 묶음
{
  const cells = [...cellsOf('s1', '국어', BASIS_A, [1, 2, 3]), ...cellsOf('s1', '국어', BASIS_B, [4]), ...cellsOf('s2', '사회', BASIS_A, [1, 2])];
  const g = P.groups(cells);
  eq(g.map((x) => `${x.subject}:${x.cells.length}`), ['국어:3', '국어:1', '사회:2'], '같은 과목·같은 초안끼리 묶는다');
}

// 2) 나누기: 한 번에 받을 양을 넘지 않고, 빠지거나 겹치는 학생이 없다
{
  const cells = cellsOf('s1', '국어', BASIS_A, Array.from({ length: 21 }, (_, i) => i + 1));
  const reqs = P.pack(P.groups(cells), 600);
  const per = reqs.map((parts) => parts.reduce((n, p) => n + p.cells.length, 0));
  eq(per.every((n) => n * (BASIS_A.length + 16) <= 600 + BASIS_A.length), true, '요청마다 받을 글의 양이 한도 안이다');
  eq(reqs.flatMap((parts) => parts.flatMap((p) => p.cells.map((c) => c.no))).sort((a, b) => a - b), cells.map((c) => c.no), '모든 학생이 꼭 한 번씩 들어간다');
  eq(reqs.length > 1, true, '큰 묶음은 여러 요청으로 나뉜다');
  eq(P.pack(P.groups(cellsOf('s1', '국어', '가'.repeat(5000), [1, 2])), 600).length, 2, '글 하나가 한도보다 길어도 하나씩은 보낸다');
}

// 3) 지시문: 학생 번호를 보내지 않고, 개수·수준·단계별 표현·피할 문장을 담는다
{
  const parts = P.pack(P.groups(cellsOf('s1', '국어', BASIS_A, [7, 12, 19], ['매우 잘함', '잘함'])), 2000)[0];
  const prompt = P.prompt(parts, Object.assign({}, CTX, { avoid: () => ['이미 쓴 문장임.'] }));
  const input = inputOf(prompt);
  eq(Object.keys(input), ['g1'], '묶음 이름만 열쇠로 쓴다(학생 번호 없음)');
  eq(input.g1, { 과목: '국어', 초안: BASIS_A, 개수: 3, 수준: ['매우 잘함', '잘함'], '피할 문장': ['이미 쓴 문장임.'] }, '묶음 내용');
  eq(/\b(7|12|19)번/.test(prompt), false, '지시문에 학생 번호가 없다');
  eq(CTX.labels.every((l) => prompt.includes(`· ${l}: `)), true, '단계마다 쓸 표현을 알려 준다');
  eq(/똑같은 문장이 있으면 안 됩니다/.test(prompt) && /다른 단계처럼 읽히게 쓰지 않습니다/.test(prompt), true, '같은 문장 금지·수준 유지 지시가 있다');
}

// 4) 받은 글이 서로 다르면 그대로 넣는다
{
  const cells = [...cellsOf('s1', '국어', BASIS_A, [1, 2, 3, 4, 5]), ...cellsOf('s2', '사회', BASIS_A, [1, 2])];
  const got = {};
  const log = [];
  const stat = await P.run({ cells, ctx: CTX, gap: 0, chat: fakeChat(distinct, log), apply: (c, t) => { got[c.sid + ':' + c.no] = t; } });
  eq([stat.done, stat.failed, stat.dup], [7, 0, 0], '일곱 글을 모두 넣는다');
  eq(sharesSentence(['1', '2', '3', '4', '5'].map((n) => got['s1:' + n])), false, '같은 과목 학생끼리 같은 문장이 없다');
  eq(log.every((q) => !Object.keys(q.input).some((k) => /^\d+$/.test(k))), true, '요청에 학생 번호를 쓰지 않는다');
}

// 5) 같은 글을 돌려주면 겹치는 학생만 다시 받는다
{
  const cells = cellsOf('s1', '국어', BASIS_A, [1, 2, 3, 4]);
  const got = {};
  const log = [];
  // 첫 요청: 네 글이 모두 같다 → 한 명만 받아들이고 세 명은 다시. 둘째 요청부터는 서로 다른 글
  const make = (row, k, call) => (call === 1 ? '모두에게 똑같이 돌려준 문장임. 둘째 문장도 똑같음.' : distinct(row));
  const stat = await P.run({ cells, ctx: CTX, gap: 0, chat: fakeChat(make, log), apply: (c, t) => { got[c.no] = t; } });
  eq([stat.done, stat.failed, stat.dup, log.length], [4, 0, 0, 2], '두 번의 요청으로 네 글을 모두 받는다');
  eq(log[1].input.g1.개수, 3, '겹친 세 명만 다시 요청한다');
  eq(log[1].input.g1['피할 문장'] || [], [], '초안과 닮지 않은 문장은 피할 문장에 넣지 않는다');
  eq(sharesSentence([1, 2, 3, 4].map((n) => got[n])), false, '끝난 뒤에는 같은 문장이 없다');
}

// 6) 피할 문장: 초안과 닮은, 이미 쓴 문장을 다음 요청에 알려 준다
{
  const cells = cellsOf('s1', '국어', BASIS_A, [1, 2, 3]);
  const log = [];
  const same = '중요한 내용과 주제를 잘 파악하며 듣고 그 내용을 간추림. 상대의 입장을 헤아려 예의 바르게 대화함.';
  const make = (row, k, call) => (call === 1 ? same : `중요한 내용과 주제를 파악하며 듣는 모습이 ${call}-${k}번째로 돋보임. 예의를 지켜 대화하는 태도가 ${call}-${k}번째로 바름.`);
  await P.run({ cells, ctx: CTX, gap: 0, chat: fakeChat(make, log), apply: () => {} });
  eq((log[1].input.g1['피할 문장'] || []).includes('중요한 내용과 주제를 잘 파악하며 듣고 그 내용을 간추림.'), true, '앞서 쓴 닮은 문장을 피하라고 알려 준다');
}

// 6-2) 거의 같은 문장(낱말 한두 개만 다른 문장)도 겹친 것으로 본다. 말의 차례를 바꾼 문장은 다른 문장이다
{
  const A = '이야기를 읽고 자신의 경험과 등장인물의 경험을 비교하며 감상하고, 등장인물에게 하고 싶은 말을 이야기의 내용과 관련지어 까닭과 함께 구체적으로 제시할 수 있음.';
  const END = A.replace('제시할 수 있음.', '제시함.');
  const ADV = A.replace('비교하며 감상하고', '비교하며 깊이 있게 감상하고');
  const SWAP = '등장인물에게 하고 싶은 말을 이야기의 내용과 관련지어 까닭과 함께 구체적으로 제시하며, 이야기를 읽고 자신의 경험과 등장인물의 경험을 비교하며 감상함.';
  const FAR = '이야기 속 인물의 경험을 자신의 경험에 비추어 감상하는 능력이 뛰어나며, 인물에게 건네고 싶은 말을 내용에 근거해 이유를 밝혀 조리 있게 전함.';
  eq([P.tooClose(A, END), P.tooClose(A, ADV), P.tooClose(A, SWAP), P.tooClose(A, FAR)], [true, true, false, false], '끝만 바꾸거나 낱말 하나 넣은 문장은 거의 같은 문장');
  const cells = cellsOf('s1', '국어', A, [1, 2, 3]);
  const got = {};
  const log = [];
  const first = [A, END, ADV]; // 첫 요청: 거의 같은 세 글
  const make = (row, k, call) => (call === 1 ? first[k] : [SWAP, FAR][k]);
  const stat = await P.run({ cells, ctx: CTX, gap: 0, chat: fakeChat(make, log), apply: (c, t) => { got[c.no] = t; } });
  eq([stat.done, stat.dup, log.length, log[1].input.g1.개수], [3, 0, 2, 2], '거의 같은 두 글은 다시 받는다');
  eq([got[1], got[2], got[3]], [A, SWAP, FAR], '다시 받은 글이 들어간다');
}

// 7) 끝까지 같은 글만 돌려주면: 넣기는 하되 겹친 수를 센다
{
  const cells = cellsOf('s1', '국어', BASIS_A, [1, 2, 3]);
  const got = {};
  const stat = await P.run({ cells, ctx: CTX, gap: 0, rounds: 3, chat: fakeChat(() => '언제나 똑같은 문장임. 바뀌지 않는 문장임.'), apply: (c, t) => { got[c.no] = t; } });
  eq([stat.done, stat.failed, stat.dup], [3, 0, 2], '세 글을 넣고, 겹친 두 글을 알린다');
  eq(Object.keys(got).length, 3, '빈 칸으로 남기지 않는다');
}

// 8) 다듬지 않는 다른 학생의 글과도 겹치지 않게 한다
{
  const cells = cellsOf('s1', '국어', BASIS_A, [5]);
  const got = {};
  const log = [];
  const taken = '다른 학생이 이미 쓰고 있는 문장임. 이 문장도 이미 있음.';
  const make = (row, k, call) => (call === 1 ? taken : distinct(row));
  const stat = await P.run({ cells, others: { s1: [taken] }, ctx: CTX, gap: 0, chat: fakeChat(make, log), apply: (c, t) => { got[c.no] = t; } });
  eq([stat.done, log.length, got[5] === taken], [1, 2, false], '다른 학생과 같은 글은 받지 않고 다시 요청한다');
}

// 9) 답이 잘렸거나 JSON이 아니면 더 잘게 나눠 다시 받는다
{
  const cells = cellsOf('s1', '국어', BASIS_A, [1, 2, 3, 4, 5, 6]);
  const sizes = [];
  let n = 0;
  const chat = async ({ user }) => {
    const input = inputOf(user);
    sizes.push(Object.values(input).reduce((a, r) => a + r.개수, 0));
    n += 1;
    if (n === 1) return '{"g1":["잘린 글임'; // 중간에 끊긴 답
    const out = {};
    for (const id in input) out[id] = Array.from({ length: input[id].개수 }, () => distinct(input[id]));
    return JSON.stringify(out);
  };
  const stat = await P.run({ cells, ctx: CTX, gap: 0, budget: 2000, chat, apply: () => {} });
  eq([stat.done, stat.failed], [6, 0], '잘린 답 뒤에도 여섯 글을 모두 받는다');
  eq(sizes[0] === 6 && sizes.slice(1).every((x) => x < 6), true, '다시 받을 때는 한 번에 받는 글 수를 줄인다');
}

// 10) 모자라게 돌려준 글은 다음 차례에 다시 받고, 끝내 못 받으면 실패로 센다
{
  const cells = cellsOf('s1', '국어', BASIS_A, [1, 2, 3]);
  const chat = async ({ user }) => { const input = inputOf(user); const out = {}; for (const id in input) out[id] = [distinct(input[id])]; return JSON.stringify(out); }; // 늘 하나만 준다
  const stat = await P.run({ cells, ctx: CTX, gap: 0, rounds: 2, chat, apply: () => {} });
  eq([stat.done, stat.failed], [2, 1], '두 차례 동안 받은 두 글만 넣고 하나는 실패로 센다');
}

// 11) 멈추기와 오류: 멈추면 '멈춤'으로, 연결 오류는 그대로 올린다(그때까지 받은 글은 남는다)
{
  const ctl = new AbortController();
  ctl.abort();
  let err = null;
  try { await P.run({ cells: cellsOf('s1', '국어', BASIS_A, [1]), ctx: CTX, gap: 0, signal: ctl.signal, chat: fakeChat(distinct), apply: () => {} }); } catch (e) { err = e; }
  eq(!!(err && err.aborted), true, '멈춤 신호가 있으면 요청하지 않고 멈춘다');

  const cells = [...cellsOf('s1', '국어', BASIS_A, [1, 2]), ...cellsOf('s2', '사회', BASIS_B, [1, 2])];
  let calls = 0;
  const applied = [];
  const chat = async (args) => { calls += 1; if (calls === 2) throw new S.ai.AiError('키가 올바르지 않습니다.', { status: 401 }); return fakeChat(distinct)(args); };
  err = null;
  try { await P.run({ cells, ctx: CTX, gap: 0, chat, apply: (c) => applied.push(c.sid + ':' + c.no) }); } catch (e) { err = e; }
  eq([!!err, err && err.status, applied.length, err && err.stat && err.stat.done], [true, 401, 2, 2], '오류가 나면 멈추고, 먼저 받은 과목의 글은 남는다');
}

// 12) 과목 여럿을 함께 돌려도 과목 안에서는 겹치지 않는다
{
  const cells = ['국어', '사회', '수학', '과학'].flatMap((name, i) => cellsOf('s' + i, name, BASIS_A, [1, 2, 3, 4, 5, 6]));
  const got = {};
  const stat = await P.run({ cells, ctx: CTX, gap: 0, workers: 3, budget: 500, chat: fakeChat(distinct), apply: (c, t) => { (got[c.sid] = got[c.sid] || []).push(t); } });
  eq(stat.done, 24, '네 과목 스물네 글을 모두 받는다');
  eq(Object.values(got).every((list) => list.length === 6 && !sharesSentence(list)), true, '과목마다 여섯 글이 서로 다르다');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
