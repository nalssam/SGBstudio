// 학교급 규칙·점검·문장고·엑셀·세특 구조 도우미 단위 테스트: node tests/unit-levels.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.window = globalThis;
(0, eval)(readFileSync(join(root, 'vendor/fflate.min.js'), 'utf8'));
(0, eval)(readFileSync(join(root, 'data/bank.js'), 'utf8'));
(0, eval)(readFileSync(join(root, 'data/bank2.js'), 'utf8'));
for (const f of ['00-core.js', '10-korean.js', '12-rules.js', '15-rubric.js', '20-store.js', '50-engine.js', '65-polish.js', '66-xlsx.js', '67-library.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const S = globalThis.SGB;
const store = S.store;
const K = S.ko;
let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  if (g === w) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${g}\n    want: ${w}`); }
};
const ok = (v, label) => eq(!!v, true, label);

// ── 학교급 규칙 ──
eq(S.rules.limit('elem', 'subj'), 0, '초등 교과 한도 없음');
eq(S.rules.limit('mid', 'subj'), 500, '중 세특 500');
eq(S.rules.limit('mid', 'free'), 1000, '중 자유학기 1000');
eq(S.rules.limit('high', 'beh'), 300, '고 행특 300');
eq(S.rules.limit('high', 'serve'), 50, '봉사 50');
eq(S.rules.views('mid', 'subject'), ['start', 'assess', 'ai', 'data', 'grade', 'subject', 'check', 'export'], '과목 담당 화면');
eq(S.rules.views('high', 'homeroom'), ['start', 'ai', 'data', 'activity', 'behavior', 'check', 'export'], '담임 화면');
eq(S.rules.views('elem', 'subject').length, 10, '초등은 역할과 관계없이 전체');
eq(S.rules.views('elem', 'both').indexOf('ai') === S.rules.views('elem', 'both').indexOf('assess') + 1, true, 'AI 연결은 평가 설정 바로 다음');
ok(S.rules.isArts('체육') && S.rules.isArts('음악') && !S.rules.isArts('국어'), '체육·예술 판별');

// ── 입장(학교급 고르기) ──
store.reset();
store.enter({ school: 'high', grade: 2, role: 'subject' });
eq([store.state.meta.school, store.state.meta.grade, store.state.meta.level, store.state.meta.role], ['high', 2, true, 'subject'], '고2 과목 담당으로 입장');
eq(store.state.scale.labels, ['A', 'B', 'C', 'D', 'E'], '고등은 A~E 척도');
eq(store.limit('subj'), 500, 'store.limit은 규칙을 따른다');
eq(store.actAreas(), ['auto', 'club', 'career', 'serve'], '고등 창체 영역');
store.enter({ school: 'mid', grade: 1, role: 'both', freeSem: true });
ok(store.state.meta.freeSem, '중1 자유학기');
eq(store.actAreas().includes('free'), true, '자유학기활동 영역');
store.enter({ school: 'mid', grade: 2, role: 'both', freeSem: true });
eq(store.state.meta.freeSem, false, '중2는 자유학기 아님');
store.enter({ school: 'elem', grade: 4 });
eq([store.state.meta.role, store.state.scale.labels.length], ['both', 4], '초등은 담임·4단계');

// ── 작업 공간(반) ──
for (const k of Object.keys(globalThis.localStorage ? {} : {})) void k;
store.reset();
S.ls.del('sgb.ws.v1');
store.enter({ school: 'high', grade: 1, role: 'subject' });
store.state.meta.klass = '1';
store.state.meta.tag = '통합과학';
const s1 = store.addSubject('통합과학');
const it = store.addItem(s1.id, { element: '탐구' });
store.setGrade(it.id, 1, 0);
store.saveNow();
const firstWs = store.state.meta.ws;
store.newWs({ klass: '2', plan: true });
eq([store.state.meta.klass, store.state.subjects.length, Object.keys(store.state.grades).length], ['2', 1, 0], '새 반은 평가 설정만 가져옴');
eq(store.workspaces().length, 2, '반 두 개');
ok(store.switchWs(firstWs), '처음 반으로 바꾸기');
eq([store.state.meta.klass, store.levelOf(it.id, 1)], ['1', 0], '처음 반 자료 그대로');
eq(store.wsLabel(store.workspaces()[0]).startsWith('고등 1-'), true, '반 이름표');

// ── 기재 점검 ──
store.state.meta.school = 'high';
const hl = K.lint('한빛고등학교 축제에서 모의고사 성적이 오름.', 'subject').map((w) => w.word);
ok(hl.includes('한빛고등학교') && hl.includes('모의고사'), '고등 금지어: 학교명·모의고사');
store.state.meta.school = 'mid';
ok(!K.lint('한빛고등학교 축제에서 활동함.', 'act').some((w) => w.word === '한빛고등학교'), '중학교는 고교 블라인드 규칙 미적용');
ok(K.lint('토론에서 리더십이 인상적임.', 'act').some((w) => w.kind === 'cliche'), '상투 표현');
ok(K.lint('① 실험을 설계함.', 'act').some((w) => /특수문자/.test(w.msg)), '특수문자');
eq(K.josa('탐구', '을/를') + K.josa('실험', '이/가') + K.josa('관찰', '으로/로'), '탐구를실험이관찰로', '조사');

// ── 세특 구조 도우미 ──
(0, eval)(readFileSync(join(root, 'src/js/84a-ui-builder.js'), 'utf8').replace(/U\.seteukBuilder[\s\S]*$/, '})(globalThis);').replace("const U = S.ui;", 'const U = {};'));
const t = S.composeSeteuk({ ctx: '생태계와 환경', procs: ['모둠 탐구', '발표'], act: '지역 하천의 수질 자료 비교', fact: '측정값이 예상과 다르자 조건을 다시 확인해 오차 원인을 찾았다', comp: '자료를 해석하고 의미를 찾는 능력', tone: 'top', growth: '피드백을 반영해 결과물을 고쳐 쓰며 완성도를 높임.' });
eq(t.split('. ')[0], '생태계와 환경을 주제로 한 수업에서 모둠 탐구와 발표를 통해 지역 하천의 수질 자료 비교를 수행함', '세특 첫 문장');
ok(/찾았음|찾음/.test(t) && /정확하고 안정적으로 드러남\./.test(t) && t.endsWith('높임.'), '세특 네 칸 이어짐: ' + t);
ok(!K.lint(t, 'subject').some((w) => w.kind === 'rule' || w.kind === 'style'), '세특 문장 문체 통과');

// ── 창체 활동 목록 뽑기 ──
(0, eval)(`(function(root){const S=root.SGB;${readFileSync(join(root, 'src/js/85-ui-activity.js'), 'utf8').match(/S\.activityLines = [\s\S]*?\n  };\n/)[0]}})(globalThis);`);
const acts = S.activityLines('3월 동아리 조직 및 계획 세우기\n4월 | 기초 코딩 실습 | 2시간\n활동 내용\n5월 2일\n학교 축제 부스 운영\n본 계획은 학교 교육과정에 따라 운영합니다.');
eq(acts, ['3월 동아리 조직 및 계획 세우기', '4월', '기초 코딩 실습', '2시간', '학교 축제 부스 운영'].filter((x) => !['4월', '2시간'].includes(x)), '연간 계획서 활동 뽑기');

// ── 엑셀 쓰고 읽기 ──
const u8 = S.xlsx.write([{ name: '표', rows: [['번호', '국어'], [1, '발표를 잘함 & <정확>함.']], widths: [6, 40] }]);
const files = globalThis.fflate.unzipSync(u8);
ok(files['xl/worksheets/sheet1.xml'] && files['[Content_Types].xml'], 'xlsx 구성');
const fakeFile = { arrayBuffer: async () => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) };
const back = await S.xlsx.readText(fakeFile);
eq(back, ['번호\t국어', '1\t발표를 잘함 & <정확>함.'], 'xlsx 되읽기');

// ── 문장고(.dat) ──
const cell = (col, row, text) => {
  const enc = new TextEncoder(); // 시험용: ASCII·숫자만 euc-kr과 같으므로 한글은 미리 만든 바이트로
  const body = typeof text === 'string' ? enc.encode(text) : text;
  const b = new Uint8Array(14 + body.length + 1);
  const dv = new DataView(b.buffer);
  b[0] = 0x38; b[1] = 0; dv.setUint32(2, b.length, true); dv.setUint32(6, col, true); dv.setUint32(10, row, true);
  b.set(body, 14);
  return b;
};
// '가나다라마바사 함' 의 euc-kr 바이트
const KR = new Uint8Array([0xb0, 0xa1, 0xb3, 0xaa, 0xb4, 0xd9, 0xb6, 0xf3, 0xb8, 0xb6, 0xb9, 0xd9, 0xbb, 0xe7, 0x20, 0xc7, 0xd4]);
const CAT = new Uint8Array([0xc1, 0xf8, 0xb7, 0xce]); // '진로'
const NAME = new Uint8Array([0xc8, 0xab, 0xb1, 0xe6, 0xb5, 0xbf]); // '홍길동'
const parts = [new Uint8Array([1, 2, 3]), cell(2, 1, CAT), cell(3, 1, KR), cell(7, 1, NAME), new Uint8Array([9, 9])];
const dat = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
let off = 0; for (const p of parts) { dat.set(p, off); off += p.length; }
eq(S.library.cells(dat).length, 3, '.dat 칸 읽기');
const lib = S.library.fromDat(dat, 5, '창체예시문.dat');
eq(lib.map((x) => [x.k, x.cat, x.s]), [['act', '진로', '가나다라마바사 함.']], '.dat 문장·분류(이름 칸은 읽지 않음)');
eq(S.library.fromLines(['진로\t관심 직업을 조사해 보고서로 정리함', '짧음'], 'act').length, 1, '글 파일 줄 읽기');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
