// PDF 글 보정(띄어쓰기 추정) 단위 테스트: node tests/unit-parse.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
for (const f of ['10-korean.js', '70-parse.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const P = globalThis.SGB.parse;
const T = P.text;

let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  if (g === w) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${g}\n    want: ${w}`); }
};

// 낱말 모음: 실제로는 성취기준 원문과 문서 본문에서 모은다
const V = P.vocabFrom([
  '중심 문장과 뒷받침 문장을 갖추어 문단을 쓰고, 문장과 문단을 중심으로 고쳐 쓴다.',
  '감각적 표현에 유의하여 작품을 감상하고, 감각적 표현을 활용하여 자신의 생각이나 감정을 표현한다.',
  '곱하는 수가 한 자리 수 또는 두 자리 수인 곱셈의 계산 원리를 이해하고 그 계산을 할 수 있다.',
  '일상생활에서 겪은 문제를 효과적으로 해결하는 방법을 선택하여 설명한다.',
  '주변의 여러 장소를 살펴보고, 우리가 사는 곳을 더 살기 좋은 곳으로 만드는 방안을 제안한다.',
  '오래된 물건이나 자료를 조사하여 생활 모습을 보고서로 정리하고 발표한다.',
  '분모가 같은 분수끼리, 단위분수끼리 크기를 비교하고 그 방법을 설명할 수 있다.',
  '흥미를 갖고 스스로 유창하게 글을 읽고 평가하기 위해 이야기한다.',
  '각과 직각의 의미와 차이를 구분한다. 느낀 점을 말한다.',
  '한 점의 이동에 대해 위치와 방향을 설명한다. 매체를 활용할 때 주의한다.',
  '서로 도울 수 있는 방법을 찾아 실천한다.',
]);

// 1) 줄이 바뀐 자리: needSpace(앞 줄, 다음 줄, 줄이 다 찼는지, 낱말 모음)
const wraps = [
  ['감정을 표현한', '다.', false, false, "문장 끝 '다.'만 넘어간 줄은 덜 찼어도 붙인다"],
  ['다양한 재료', '의 표현', false, false, '조사로 시작하는 줄은 앞말에 붙인다'],
  ['이를 활용하여 수', '의 범위를', true, false, "'수' 뒤의 조사"],
  ['한 자리 수 또', '는 두 자리 수인', true, false, "'또는'"],
  ['계산 원리를 이', '해하고 그 계산을', true, false, '낱말 중간에서 끊긴 줄'],
  ['스스로 평가', '하기 위해', true, false, "명사 + '하기'"],
  ['문단을 쓰고', '문장과 문단을', false, true, '덜 찬 줄은 띄운다'],
  ['그 계산을 할', '수 있다.', true, true, "'할 / 수'"],
  ['조사한 내용의 발표를', '하고 정리한다', true, true, "조사 뒤의 '하고'"],
  ['아래 표의 내용 중 1가지', '미만으로 한 경우', true, true, '숫자와 단위 뒤'],
  ['용어를 사용하여, 몇', '가지 일을', true, true, "'몇 / 가지'"],
  ['보고서로 정리 해서', '발표함.', true, true, "'~해서' 뒤"],
  ['방법을 선택하여', '설명한다', true, true, "'~하여' 뒤"],
  ['느낀 점', '을 말한다', true, false, '한 글자 명사 + 조사'],
  ['감각적 표현을 살려 글', '을 읽고 평가하기', true, false, "'글 / 을'"],
  ['자료를 조사하여 생활 글', '정리하고 발표한다', true, true, '한 글자 명사 뒤에 아는 낱말'],
];
for (const [a, b, full, want, label] of wraps) eq(T.needSpace(a, b, full, V), want, `needSpace: ${label}`);

// 2) 글자가 벌어진 채 남은 구간
eq(T.unspread('보 고 , 한 점 의 이 동 에 대 해', V), '보 고 , 한 점의 이동에 대해', 'unspread: 낱말로 나눈다');
eq(T.unspread('매 체 를 활 용 할 때 주의함.', V), '매체를 활용할 때 주의함.', 'unspread: 조사는 앞말에');
eq(T.unspread('이 를 활용하여 큰 수 를 세어', V), '이 를 활용하여 큰 수 를 세어', 'unspread: 짧은 구간은 건드리지 않는다');

// 3) 남은 흔적 고치기
const mends = [
  ['느낀 점 을이야기하고, 다양한 방법', '느낀 점을 이야기하고, 다양한 방법', '뒷말에 붙은 조사를 앞말로'],
  ['각과 직각 의 의 미와 차이 를구분함.', '각과 직각의 의미와 차이를 구분함.', '떨어진 조사와 낱말 조각'],
  ['실감 나게 읽 고 스 스로 유창 하게 글 을 읽음.', '실감 나게 읽고 스스로 유창하게 글을 읽음.', '낱말 조각 붙이기'],
  ['생활 모 습을 보 고서 로 정리함.', '생활 모습을 보고서로 정리함.', '조각 + 조사'],
  ['일 상생 활 에 서 겪은 문제', '일상생활에서 겪은 문제', '여러 조각으로 흩어진 낱말'],
  ['▪일 상생 활 에 서 겪은 문제', '▪일상생활에서 겪은 문제', '글머리표가 붙은 조각'],
  ['효 과 적으로 해결함.', '효과적으로 해결함.', "'~적으로'"],
  ['보고 , 한 점의 이동', '보고, 한 점의 이동', '쉼표 앞 공백'],
  ['가정에 서 실천한 내용', '가정에서 실천한 내용', "'에 서'"],
  ['우리가할수있는일제안하기', '우리가 할 수 있는 일 제안하기', '붙어 버린 글 나누기'],
  ['문장으로 표현하는 데 개선이 필요함.', '문장으로 표현하는 데 개선이 필요함.', "의존 명사 '데'는 그대로"],
  ['그 계산을 할 수 있다.', '그 계산을 할 수 있다.', "'할 수'는 그대로"],
  ['두 자리 수와 한 자리 수의 곱셈', '두 자리 수와 한 자리 수의 곱셈', '한 글자 낱말은 그대로'],
  ['우리 반 친구들이 발표를 함.', '우리 반 친구들이 발표를 함.', '바른 글은 그대로'],
];
for (const [a, want, label] of mends) eq(T.mend(a, V), want, `mend: ${label}`);

// 4) 붙은 글을 아는 낱말로 나누기
eq(T.segment('방법을선택하여설명한다', V), ['방법을', '선택하여', '설명한다'], 'segment: 모두 아는 낱말');
eq(T.segment('가나다라마바사', V), null, 'segment: 모르는 글은 나누지 않는다');

// 5) 한글이 만든 PDF: 줄 끝에 공백 글자가 남아 있으면 낱말 경계, 없이 다 찬 줄은 낱말 중간에서 끊긴 곳이다
//    needSpace(앞 줄, 다음 줄, 줄이 다 찼는지, 낱말 모음, 줄 끝 공백 글자 유무, 공백을 남기는 문서인가)
const trusted = [
  ['계산 원리를 이', '해하고 그 계산을', true, true, true, true, '줄 끝에 공백 글자가 있으면 낱말 경계'],
  ['일의 자리나 십의 자리', '에서 올림이 있는', true, false, false, true, '공백 없이 다 찬 줄은 낱말 중간(사전에 없어도)'],
  ['협력적 문제해', '결력 평가', true, false, false, true, '낱말 중간에서 끊긴 줄'],
  ['서술형 평가,', '협력적 문제해결력', true, true, false, true, '쉼표 뒤에서 줄이 바뀌면 공백 글자가 남지 않아도 낱말 경계'],
  ['활동 보고서', '협력적', false, true, false, true, '덜 찬 줄은 낱말 경계'],
  ['일의 자리나 십의 자리', '에서 올림이 있는', true, false, undefined, false, '공백을 남기지 않는 문서는 낱말 사전으로 추정(기존 방식)'],
];
for (const [a, b, full, want, trail, trust, label] of trusted) eq(T.needSpace(a, b, full, V, trail, trust), want, `needSpace(공백 글자): ${label}`);

// 6) 연산 목록의 글자 흐름에서 줄 끝 공백과 글 그대로의 띄어쓰기를 읽는다(pdf.js 글 조각은 줄 끝 공백을 버린다)
{
  const OPS = { showText: 44, showSpacedText: 45, nextLineShowText: 46, nextLineSetSpacingShowText: 47 };
  const g = (str) => [...str].map((ch) => ({ unicode: ch, isSpace: false }));
  const list = {
    fnArray: [OPS.showText, OPS.showSpacedText, OPS.showText, OPS.showText],
    argsArray: [[g('협력적 ')], [[...g('누가'), -14.9, ...g(' 무엇'), ...g(' ')]], [g('평가')], [g('끝')]],
  };
  const items = [{ str: '협력적' }, { str: ' ' }, { str: '누가 무엇' }, { str: '평가' }, { str: '끝' }];
  const fl = T.glyphFlow(list, OPS, items);
  eq(fl && fl.tr, [1, 0, 1, 0, 0], 'glyphFlow: 줄 끝 공백 글자 수');
  eq(fl && fl.exact, ['협력적', null, '누가 무엇', '평가', '끝'], 'glyphFlow: 글 조각마다 공백 글자까지 넣은 글');
  eq(T.glyphFlow({ fnArray: [OPS.showText], argsArray: [[g('가나')]] }, OPS, [{ str: '가나다' }]), null, 'glyphFlow: 글자 수가 어긋나면 쓰지 않는다');
  eq(T.glyphFlow({ fnArray: [], argsArray: [] }, OPS, [{ str: '가' }]), null, 'glyphFlow: 글자 흐름이 없으면 쓰지 않는다');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
