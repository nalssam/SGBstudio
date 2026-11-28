// 학생 자료 읽기 단위 테스트: node tests/unit-evidence.mjs
// 표 찾기, 단계·점수·체크·글 구분, 과목·항목 맞추기, 이름으로 번호 찾기, 이름 지우기, 엑셀 표 읽기
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.fflate = require('../vendor/fflate.min.js');
for (const f of ['66-xlsx.js', '76-evidence.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const V = globalThis.SGB.evidence;
const X = globalThis.SGB.xlsx;

let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  if (g === w) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${g}\n    want: ${w}`); }
};

// ── 1. CSV ───────────────────────────────────────────────────────────
eq(V.csv('a,b\n"x, y","줄\n바꿈"\n'), [['a', 'b'], ['x, y', '줄\n바꿈']], 'CSV: 따옴표 안의 쉼표·줄바꿈');
eq(V.csv('번호\t점수\r\n1\t8 / 10\r\n'), [['번호', '점수'], ['1', '8 / 10']], 'CSV: 탭 구분');
eq(V.decode(new Uint8Array([0xb9, 0xf8, 0xc8, 0xa3])), '번호', 'CSV: 엑셀이 저장한 CP949 글자');
eq(V.decode(new TextEncoder().encode('﻿번호')), '번호', 'CSV: UTF-8 BOM');

// ── 2. 단계·점수 ─────────────────────────────────────────────────────
const K4 = ['매우 잘함', '잘함', '보통', '노력 요함'];
const AE = ['A', 'B', 'C', 'D', 'E'];
eq(['매우잘함', '잘함', '보통', '노력요함'].map((v) => V.levelIndex(v, K4)), [0, 1, 2, 3], '단계: 띄어쓰기가 달라도');
eq(['상', '중', '하'].map((v) => V.levelIndex(v, K4)), [0, 2, 3], '단계: 상중하 → 4단계 위치');
eq(['a', 'C', 'e'].map((v) => V.levelIndex(v, AE)), [0, 2, 4], '단계: A~E');
eq(['◎', '○', '△'].map((v) => V.levelIndex(v, AE)), [0, 2, 4], '단계: 기호 ◎○△');
eq(V.levelIndex('잘했어요', K4), null, '단계: 모르는 말은 null');
eq(V.score('7 / 10'), { v: 7, max: 10 }, '점수: 구글 설문 꼴');
eq(V.score('85점'), { v: 85, max: null }, '점수: 85점');
eq([0.95, 0.8, 0.6, 0.3].map((r) => V.ratioLevel(r, 4)), [0, 1, 2, 3], '점수 → 4단계');
eq([0.92, 0.85, 0.72, 0.65, 0.4].map((r) => V.ratioLevel(r, 5)), [0, 1, 2, 3, 4], '점수 → 5단계');

// ── 3. 이름 지우기 ───────────────────────────────────────────────────
const scrub = V.scrubber(['김서준', '이하윤']);
eq(scrub('김서준은 발표를 잘함. 서준이가 질문함. 이름: 이하윤 하윤아 고마워'), '발표를 잘함. 질문함. 고마워', '이름 지우기: 성명과 이름 두 글자');
eq(scrub('새로운 서준비물'), '새로운 서준비물', '이름 지우기: 낱말 속 글자는 두기');

// ── 4. 분석 ──────────────────────────────────────────────────────────
const subjects = [
  { id: 'kor', name: '국어', items: [
    { id: 'k1', element: '주장과 근거의 타당성 평가하며 듣기', area: '듣기·말하기', stds: [{ code: '6국01-02', text: '주장을 파악하고 이유나 근거가 타당한지 평가하며 듣는다.' }] },
    { id: 'k2', element: '글의 구조를 고려하며 내용 요약하기', area: '읽기', stds: [{ code: '6국02-01', text: '글의 구조를 고려하며 주제나 주장을 파악하고 글 내용을 요약한다.' }] }] },
  { id: 'soc', name: '사회', items: [
    { id: 'so1', element: '독도의 중요성 설명하기', area: '우리나라 국토 여행', stds: [{ code: '6사01-02', text: '독도의 지리적 특성과 독도에 대한 역사 기록을 바탕으로 영토로서 독도의 중요성을 이해한다.' }] },
    { id: 'so2', element: '우리나라 계절별 기후 특징 탐구하기', area: '우리나라 지리 탐구', stds: [{ code: '6사02-01', text: '우리나라의 계절별 기후 특징을 자료에서 탐구하고, 기후변화로 인한 자연재해의 심각성을 이해한다.' }] }] },
];
const ctx = { subjects, labels: K4, behKeys: ['배려심', '책임감', '협동심', '감정 조절'], actAreas: ['auto', 'club', 'career'] };
const checklist = { file: '체크표.xlsx', sheet: '국어', rows: [
  ['6학년 2반 국어 평가 기록'],
  ['번호', '이름', '[6국01-02] 근거 평가하며 듣기', '요약하기 평가', '관찰 메모'],
  ['1', '김서준', '매우 잘함', '잘함', '서준이는 토의에서 근거를 들어 말함.'],
  ['2', '이하윤', '보통', '노력요함', ''],
  ['3', '박도윤', '잘함', '보통', '발표 자료를 꼼꼼히 준비함.'],
] };
const quiz = { file: '사회 2단원 퀴즈 - 우리나라의 계절별 기후 (응답).csv', sheet: '', rows: [
  ['타임스탬프', '점수', '번호를 쓰세요.', '이름', '1. 여름 기후는?', '2. 겨울 바람은?'],
  ['2026. 6. 10', '9 / 10', '1', '김서준', '덥고 비가 많다', '북서풍'],
  ['2026. 6. 10', '5 / 10', '2', '이하윤', '덥고 비가 많다', '남동풍'],
  ['2026. 6. 10', '7 / 10', '3', '박도윤', '춥고 건조하다', '북서풍'],
] };
const chat = { file: '국어 토론 챗봇 대화 기록.xlsx', sheet: 'Sheet1', rows: [
  ['학생 이름', '이메일', '보낸 사람', '메시지'],
  ['김서준', 'a@x', '학생', '제 주장은 쉬는 시간을 늘려야 한다는 것이에요. 서준이 생각에는 근거가 두 가지예요.'],
  ['김서준', 'a@x', 'AI', '좋아요. 근거를 더 설명해 볼까요?'],
  ['이하윤', 'b@x', '학생', '근거를 어떻게 찾나요? 자료를 보고 싶어요.'],
  ['박도윤', 'c@x', 'student', '반대 의견에 대한 반박을 써 봤어요.'],
] };
const beh = { file: '행발 관찰기록.xlsx', sheet: '관찰', rows: [
  ['번호', '이름', '배려', '책임감', '협동', '끈기 있음', '관찰 메모'],
  ['1', '김서준', 'O', '', 'O', '', '친구를 잘 도움.'],
  ['2', '이하윤', '', 'O', '', 'O', ''],
  ['3', '박도윤', '', '', '', '', '규칙을 잘 지킴.'],
] };
const act = { file: '창체 활동기록.xlsx', sheet: '기록', rows: [
  ['번호', '이름', '자율·자치활동', '동아리활동', '진로활동 소감'],
  ['1', '김서준', '학급 회의에서 놀이 규칙을 제안함.', '로봇 코딩부에서 작품을 완성함.', '과학자가 되고 싶어졌다.'],
  ['2', '이하윤', '분리배출 안내를 맡음.', '보드게임부에서 규칙을 설명함.', '요리사 이야기가 재미있었다.'],
] };
const res = V.analyze([checklist, quiz, chat, beh, act], ctx);
const by = (pred) => res.sources.filter(pred);
const lv = by((s) => s.kind === 'level');
eq(lv.map((s) => s.target && s.target.iid), ['k1', 'k2'], '체크표: 코드와 차례로 항목 맞추기');
eq(lv[0].values, { 1: 0, 2: 2, 3: 1 }, '체크표: 단계 값');
const memo = by((s) => s.kind === 'text' && s.sub === 'memo' && s.target && s.target.type === 'subj')[0];
eq(memo && memo.values[1], '토의에서 근거를 들어 말함.', '체크표: 관찰 메모(이름 지움)');
const sc = by((s) => s.kind === 'score')[0];
eq(sc && sc.target && sc.target.iid, 'so2', '퀴즈: 파일 이름으로 항목 맞추기');
eq(sc && Object.values(sc.values).map((v) => v.lv), [0, 2, 2], '퀴즈: 점수 → 단계');
eq(by((s) => /여름 기후/.test(s.head)).length, 0, '퀴즈: 객관식 답 칸은 건너뜀');
const ch = by((s) => s.sub === 'chat')[0];
eq(ch && [ch.byName, ch.n, ch.target && ch.target.sid], [true, 3, 'kor'], '챗봇: 이름으로 번호를 찾고 국어로');
eq(ch && /AI|좋아요/.test(ch.values[1]), false, '챗봇: AI가 한 말은 뺀다');
eq(ch && ch.values[1].includes('서준'), false, '챗봇: 글 속 이름을 지운다');
const ck = by((s) => s.kind === 'check')[0];
eq(ck && ck.values, { 1: ['배려심', '협동심'], 2: ['책임감', '끈기 있음'] }, '행발: 체크 → 키워드(없는 말은 그대로)');
eq(by((s) => s.target && s.target.type === 'beh' && s.sub === 'memo')[0].n, 2, '행발: 관찰 메모');
const acts = by((s) => s.target && s.target.type === 'act');
eq(acts.map((s) => `${s.target.area}:${s.sub}`), ['auto:memo', 'club:memo', 'career:answer'], '창체: 영역 맞추기와 소감은 근거로');
eq(res.names, 3, '이름은 세기만 한다');
eq(JSON.stringify(res.sources).includes('이하윤'), false, '자료 어디에도 이름이 남지 않는다');

// 두 줄 머리글: 위 줄의 과목 이름이 합친 칸으로 걸쳐 있다
const two = V.analyze([{ file: '평가.xlsx', sheet: 'Sheet1', rows: [
  ['번호', '국어', '', '사회'],
  ['', '근거 평가하며 듣기', '내용 요약하기', '독도의 중요성'],
  ['1', '상', '중', '하'],
  ['2', '중', '중', '상'],
] }], ctx);
eq(two.sources.map((s) => s.target && s.target.iid), ['k1', 'k2', 'so1'], '두 줄 머리글: 과목과 항목');
// 번호 머리글이 없어도 1, 2, 3…으로 이어지는 칸을 번호로 본다
const bare = V.analyze([{ file: '국어.csv', sheet: '', rows: [['1', '잘함'], ['2', '보통'], ['3', '잘함'], ['4', '보통'], ['5', '매우 잘함']] }], ctx);
eq(bare.sources.length && bare.sources[0].n, 5, '머리글 없는 표');
// 학번(30207 → 7번)
const hak = V.analyze([{ file: '국어.csv', sheet: '', rows: [['학번', '듣기 평가'], ['30201', 'A'], ['30207', 'C']] }], { ...ctx, labels: AE });
eq(hak.sources[0] && Object.keys(hak.sources[0].values), ['1', '7'], '학번의 끝 두 자리');
// '이메일 쓰기' 같은 평가 항목 이름은 건너뛰지 않는다
const mail = V.analyze([{ file: '영어.xlsx', sheet: '영어', rows: [['번호', '이메일', '이메일 쓰기'], ['1', 'a@b', 'A'], ['2', 'c@d', 'B']] }], { subjects: [{ id: 'en', name: '영어', items: [{ id: 'e1', element: '이메일 쓰기', stds: [] }] }], labels: AE });
eq(mail.sources.map((s) => s.head), ['이메일 쓰기'], "'이메일' 칸은 빼고 '이메일 쓰기'는 읽는다");

// ── 5. 쪽 글(PDF) → 학생별 ─────────────────────────────────────────────
const pg = V.pagesToTable([{ text: '과학 서술형 평가\n6학년 2반 7번 이름: 김서준\n문항. 빛의 성질\n답: 빛은 곧게 나아간다.' }, { text: '표지' }, { text: '번호: 3 이름: 박도윤\n답: 거울에서 반사된다.' }], '과학 답안.pdf');
eq(pg.rows.slice(1).map((r) => r[0]), ['7', '3'], 'PDF: 쪽마다 학생 번호');
const pgr = V.analyze([pg], ctx);
eq(pgr.sources[0] && [pgr.sources[0].sub, /김서준|서준/.test(JSON.stringify(pgr.sources))], ['answer', false], 'PDF: 답안은 근거로, 이름은 지운다');

// ── 6. 엑셀 표 읽기(칸 주소를 지킨다) ───────────────────────────────────
{
  const u8 = X.write([{ name: '국어', rows: [['번호', '', '메모'], [1, '', '잘함'], [2, 'x', '']] }, { name: '사회', rows: [['a']] }]);
  const tabs = await X.readTables(u8);
  eq(tabs.map((t) => t.name), ['국어', '사회'], '엑셀: 시트 이름');
  eq(tabs[0].rows, [['번호', '', '메모'], ['1', '', '잘함'], ['2', 'x', '']], '엑셀: 빈칸도 자리를 지킨다');
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
