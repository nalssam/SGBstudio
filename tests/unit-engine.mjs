// 초안 엔진·저장 단위 테스트(미평가 항목의 기본 단계, 잘못 들어간 과목 정리): node tests/unit-engine.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['00-core.js', '10-korean.js', '15-rubric.js', '20-store.js', '50-engine.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const S = globalThis.SGB;
const store = S.store;
const E = S.engine;

let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  if (g === w) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${g}\n    want: ${w}`); }
};

// 과목 하나, 평가 항목 둘(4단계). 기준 문장은 단계가 드러나게 적는다
const LV = (name) => ['매우 잘함', '잘함', '보통', '노력 요함'].map((l) => `${name}을 ${l} 수준으로 해냄.`);
const setup = () => {
  store.reset();
  store.state.meta.count = 5;
  const s = store.addSubject('국어');
  const a = store.addItem(s.id, { element: '듣기', levels: LV('듣기'), auto: false });
  const b = store.addItem(s.id, { element: '쓰기', levels: LV('쓰기'), auto: false });
  return { s, a, b };
};

// 1) 기본 단계: 4단계면 '잘함', 단계 구성마다 '도달' 단계나 가운데 단계
{
  setup();
  eq(store.fillLevel(), 1, "4단계의 기본 단계는 '잘함'");
  const want = { k3a: 1, k3b: 1, sjh: 1, ae: 1 };
  for (const id in want) { const p = S.rubric.preset(id); store.setScale(p.labels, p.id); eq(store.fillLevel(), want[id], `${p.name}의 기본 단계`); }
}

// 2) 평가하지 않은 항목은 기본 단계의 기준 문장으로 쓰고, 그 수를 알려 준다
{
  const { s, a, b } = setup();
  store.setGrade(a.id, 1, 0); // 1번: 듣기만 평가(매우 잘함)
  let info = E.subjectInfo(s, 1);
  eq(info.t, '듣기을 매우 잘함 수준으로 해냄. 쓰기을 잘함 수준으로 해냄.', '평가한 항목은 그 단계, 안 한 항목은 기본 단계');
  eq([info.assumed, info.graded, info.levels], [1, 1, [0, 1]], '기본 단계로 쓴 항목 수를 알린다');
  info = E.subjectInfo(s, 2); // 2번: 평가 없음
  eq([info.t, info.assumed], ['듣기을 잘함 수준으로 해냄. 쓰기을 잘함 수준으로 해냄.', 2], '평가가 하나도 없어도 초안이 나온다');
  eq(E.subjectDraft(s, 2, { fill: 3 }), '듣기을 노력 요함 수준으로 해냄. 쓰기을 노력 요함 수준으로 해냄.', '기본 단계를 바꿔 쓸 수 있다');
  store.state.opts.fill = 'none';
  eq([E.subjectDraft(s, 2), E.subjectDraft(s, 1)], ['', '듣기을 매우 잘함 수준으로 해냄.'], '쓰지 않기로 하면 평가한 항목만 쓴다');
  store.state.opts.fill = 2;
  eq(store.fillLevel(), 2, '고른 단계를 기억한다');
  store.setScale(['상', '중', '하'], 'sjh');
  eq([store.state.opts.fill, store.fillLevel()], ['auto', 1], '단계 수가 바뀌면 기본 단계로 되돌린다');
  void b;
}

// 3) '미평가' 표시: 기본 단계로 쓴 항목이 남아 있는 동안만
{
  const { s, a, b } = setup();
  const info = E.subjectInfo(s, 3);
  store.setDraft('subj', s.id, 3, { t: info.t, src: 'rule', fill: info.assumed });
  eq(E.assumed(s, 3), true, '평가 없이 쓴 초안에는 표시가 붙는다');
  store.setGrade(a.id, 3, 1);
  eq(E.assumed(s, 3), true, '항목 하나만 평가해도 아직 남아 있다');
  store.setGrade(b.id, 3, 2);
  eq(E.assumed(s, 3), false, '모두 평가하면 표시가 사라진다');
  eq(E.assumed(s, 4), false, '초안이 없으면 표시도 없다');
}

// 4) 초안 저장: 글이 비면 지우고, 현황은 교과 칸을 따로 센다
{
  const { s } = setup();
  store.setDraft('subj', s.id, 1, { t: '글임.', src: 'rule' });
  store.setDraft('subj', s.id, 2, { t: '글임.', src: 'ai' });
  store.setDraft('beh', null, 1, { t: '행발 글임.' });
  eq([store.progress().subj, store.progress().subjCells, store.progress().drafts], [2, 5, 3], '교과 초안 칸과 전체 초안 수');
  store.setDraft('subj', s.id, 2, { t: '' });
  eq([store.draft('subj', s.id, 2), store.progress().subj], [null, 1], '글을 비우면 초안이 지워진다');
}

// 5) 과목이 아닌 줄(문항 수 요약)이 과목으로 들어가 있으면 지운다 — 평가 값·초안이 없을 때만
{
  const SUM = '▣ 2학기 문항수: 국어(3), 사회(2), 도덕(2), 수학(3), 과학(5), 실과(3), 체육(3), 음악(2), 미술(2), 영어(2)';
  setup();
  const junk = store.addSubject(SUM);
  store.addItem(junk.id, { element: SUM });
  store.addSubject('바른 생활·슬기로운 생활·즐거운 생활 통합 프로젝트 수업'); // 길지만 '(수)'가 없는 이름
  store.addSubject('영어(2)'); // 짧은 이름
  eq(store.dropJunkSubjects(), [SUM], '요약 줄로 된 과목만 지운다');
  eq(store.state.subjects.map((x) => x.name), ['국어', '바른 생활·슬기로운 생활·즐거운 생활 통합 프로젝트 수업', '영어(2)'], '다른 과목은 그대로 둔다');
  const j2 = store.addSubject(SUM);
  const it = store.addItem(j2.id, { element: SUM });
  store.setGrade(it.id, 1, 0);
  eq(store.dropJunkSubjects(), [], '평가 값이 들어 있으면 지우지 않는다');
  store.setGrade(it.id, 1, null);
  store.setDraft('subj', j2.id, 1, { t: '손으로 쓴 글임.', src: 'edit' });
  eq(store.dropJunkSubjects(), [], '초안이 있으면 지우지 않는다');
}

// 6) 예전 판에서 저장한 자료(확인 표시가 있고 새 설정이 없는 자료)를 그대로 읽는다
{
  const old = { app: 'saenggibu-draft', state: {
    v: 1, meta: { school: 'elem', grade: 3, klass: '5', semester: 2, count: 21, demo: false, started: true },
    scale: { preset: 'k4', labels: ['매우 잘함', '잘함', '보통', '노력 요함'], tones: ['top', 'plain', 'partial', 'low'] },
    subjects: [{ id: 's1', name: '국어', items: [{ id: 'i1', element: '듣기', stds: [], levels: LV('듣기'), auto: false, use: true }] },
      { id: 's2', name: '▣ 2학기 문항수: 국어(3), 사회(2), 도덕(2), 수학(3), 과학(5), 실과(3), 체육(3), 음악(2), 미술(2), 영어(2)', items: [{ id: 'i2', element: '▣ 2학기 문항수', stds: [], levels: ['', '', '', ''], use: true }] }],
    grades: { i1: { 1: 0 } }, notes: {},
    drafts: { subj: { s1: { 1: { t: '듣기을 매우 잘함 수준으로 해냄.', ok: true, src: 'edit' } } }, act: { auto: {}, club: {}, career: {}, serve: {} }, beh: {} },
    beh: {}, custom: { act: { auto: [], club: [], career: [], serve: [] } },
    opts: { length: 'all', prefix: 'colon', semTag: false, batch: 4 }, ui: { subject: 's1', student: 1, gradeMode: 'item', actArea: 'auto' },
  } };
  store.importJson(JSON.stringify(old));
  eq([store.state.opts.fill, store.state.ui.subjView, store.fillLevel()], ['auto', 'student', 1], '새 설정은 기본값으로 채워진다');
  eq(store.dropJunkSubjects().length, 1, '예전에 잘못 들어간 과목을 지운다');
  eq(store.state.subjects.map((x) => x.name), ['국어'], '국어만 남는다');
  eq(store.draft('subj', 's1', 1).t, '듣기을 매우 잘함 수준으로 해냄.', '예전 초안은 그대로 남는다');
  eq(E.subjectDraft(store.state.subjects[0], 2), '듣기을 잘함 수준으로 해냄.', '평가하지 않은 학생도 기본 단계로 초안이 나온다');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
