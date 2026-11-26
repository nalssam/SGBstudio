// 문장 엔진 단위 테스트: node tests/unit-korean.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['10-korean.js', '15-rubric.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const { ko: K, rubric: R } = globalThis.SGB;

let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  if (got === want) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${got}\n    want: ${want}`); }
};

const words = {
  한다: '함', 이해한다: '이해함', 쓴다: '씀', 나눈다: '나눔', 기른다: '기름', 가진다: '가짐', 지닌다: '지님',
  읽는다: '읽음', 찾는다: '찾음', 갖는다: '가짐', 듣는다: '들음', 묻는다: '물음', 걷는다: '걸음', 깨닫는다: '깨달음',
  받는다: '받음', 믿는다: '믿음', 돕는다: '도움', 잡는다: '잡음', 짓는다: '지음', 웃는다: '웃음', 않는다: '않음',
  만든다: '만듦', 안다: '앎', 든다: '듦', 푼다: '풂', 이끈다: '이끎', 있다: '있음', 없다: '없음', 같다: '같음',
  많다: '많음', 좋다: '좋음', 높다: '높음', 쉽다: '쉬움', 어렵다: '어려움', 아름답다: '아름다움', 새롭다: '새로움',
  자연스럽다: '자연스러움', 좁다: '좁음', 필요하다: '필요함', 우수하다: '우수함', 뛰어나다: '뛰어남', 크다: '큼',
  다르다: '다름', 편이다: '편임', 아니다: '아님', 태도다: '태도임', 했다: '했음', 하였다: '하였음', 보였다: '보였음',
  합니다: '함', 입니다: '임', 있습니다: '있음', 했습니다: '했음', 만듭니다: '만듦', 어렵습니다: '어려움', 잡습니다: '잡음',
  된다: '됨', 배운다: '배움', 나타낸다: '나타냄', 즐긴다: '즐김', 느낀다: '느낌', 그린다: '그림', 부른다: '부름',
  해요: '함', 잘해요: '잘함', 했어요: '했음', 친구예요: '친구임', 있어요: '있음', 좋아요: '좋음', 읽어요: '읽음', 만들어요: '만듦',
  힘들다: '힘듦', 길다: '긺', 함: '함', 있음: '있음', 것: '것', 모른다: '모름', 따른다: '따름', 보인다: '보임',
};
for (const [a, b] of Object.entries(words)) eq(K.nominalWord(a), b, `nominalWord(${a})`);

eq(K.nominalSentence('분모가 같은 분수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 할 수 있다.'), '분모가 같은 분수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 할 수 있음.', 'sentence 1');
eq(K.nominalSentence('대화의 즐거움을 알고 대화를 나눈다'), '대화의 즐거움을 알고 대화를 나눔.', 'sentence 2');
eq(K.nominalSentence('  시를 낭송하며 재미와 감동을 느낀다. '), '시를 낭송하며 재미와 감동을 느낌.', 'sentence 3');
eq(K.nominalText('발표를 잘한다. 친구를 돕는다.\n글을 쓴다'), '발표를 잘함. 친구를 도움. 글을 씀.', 'text');
eq(K.joinSentences(['이해함', ' 설명할 수 있음. ', '', '참여함..']), '이해함. 설명할 수 있음. 참여함.', 'join');
eq(K.tidy('이해함.설명함 .  참여함 ,노력함'), '이해함. 설명함. 참여함, 노력함', 'tidy');
eq(K.tidy('길이는 3.5cm임.그리고'), '길이는 3.5cm임. 그리고', 'tidy decimal');
eq(JSON.stringify(K.splitSentences('3.5cm를 잰다. 그리고 쓴다.')), JSON.stringify(['3.5cm를 잰다.', '그리고 쓴다.']), 'split');
eq(K.addSentence('학급 회의에 참여함.', '의견을 제시함'), '학급 회의에 참여함. 의견을 제시함.', 'addSentence');
eq(K.hasSentence('학급 회의에 참여함. 의견을 제시함.', '의견을 제시함'), true, 'hasSentence');
eq(K.removeSentence('학급 회의에 참여함. 의견을 제시함.', '학급 회의에 참여함.'), '의견을 제시함.', 'removeSentence');

eq(K.adnominal('세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 할 수 있다.'), '세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 하는', 'adn 1');
eq(K.adnominal('바람직한 읽기 습관을 형성하고 읽기에 대한 자신감을 기른다.'), '바람직한 읽기 습관을 형성하고 읽기에 대한 자신감을 기르는', 'adn 2');
eq(K.adnominal('낱말을 바르게 읽는다.'), '낱말을 바르게 읽는', 'adn 3');
eq(K.adnominal('모양을 만들 수 있다'), '모양을 만드는', 'adn 4');
eq(K.adnominal('글을 읽을 수 있다'), '글을 읽는', 'adn 5');
eq(K.adnominal('의견을 듣고 물을 수 있다'), '의견을 듣고 묻는', 'adn 6');

eq(K.bytes('가나다 abc 12\n'), 9 + 1 + 3 + 1 + 2 + 2, 'bytes(줄바꿈 2바이트)');
eq(K.chars('가나다 abc'), 7, 'chars');

const tones4 = R.preset('k4').tones;
const show = (text) => console.log('  ·', R.fromStandard(text, tones4).join('\n    '));
console.log('\n[기본 루브릭 예시]');
[
  '세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 할 수 있다.',
  '바람직한 읽기 습관을 형성하고 읽기에 대한 자신감을 기른다.',
  '감각적 표현에 유의하여 작품을 감상하고, 감각적 표현을 활용하여 자신의 생각이나 감정을 표현한다.',
  '상황과 상대의 입장을 이해하고 예의를 지키며 대화한다.',
  '소리와 표기가 다를 수 있음을 알고 낱말을 바르게 읽고 쓴다.',
  '지도에서 우리 지역의 위치를 파악하고, 우리 지역의 지리 정보를 탐색한다.',
  '길이 단위 1cm와 1m를 알고, 이를 이용하여 주변 사물의 길이를 측정할 수 있다.',
  '학교 생활 습관과 학습 습관을 형성하여 안전하고 건강하게 생활한다.',
].forEach(show);

const r = R.fromStandard('세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 할 수 있다.', tones4);
eq(r[0], '세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 능숙하게 할 수 있음.', 'rubric top');
eq(r[1], '세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 할 수 있음.', 'rubric plain');
eq(r[2], '세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 대체로 할 수 있음.', 'rubric partial');
eq(r[3], '교사의 도움을 받아 세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 할 수 있음.', 'rubric low');
const r2 = R.fromStandard('중심 문장과 뒷받침 문장을 갖추어 문단을 쓰고, 문장과 문단을 중심으로 고쳐 쓴다.', tones4);
eq(r2[0], '중심 문장과 뒷받침 문장을 갖추어 문단을 쓰고, 문장과 문단을 중심으로 정확하게 고쳐 씀.', 'rubric serial verb top');
eq(r2[2], '중심 문장과 뒷받침 문장을 갖추어 문단을 쓰고, 문장과 문단을 중심으로 대체로 고쳐 씀.', 'rubric serial verb partial');
eq(R.levelLabel('매우 잘함'), '매우 잘함', 'label 1');
eq(R.levelLabel('노력\n요함'), '노력 요함', 'label 2');
eq(R.levelLabel('b'), 'B', 'label 3');
eq(R.levelLabel('성취기준'), null, 'label 4');
eq(JSON.stringify(R.remapLevels(['a', 'b', 'c', 'd'], 3)), JSON.stringify(['a', 'c', 'd']), 'remapLevels');
eq(R.remapIndex(3, 4, 3), 2, 'remapIndex');
eq(K.lint('수학 경시 대회에서 금상을 받음.').length > 0, true, 'lint rule');
eq(K.lint('분수의 덧셈을 능숙하게 할 수 있음.').length, 0, 'lint clean');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
