// AI 연결의 오류 가려내기·다시 보내기·모델 설정 단위 테스트: node tests/unit-ai.mjs
// 실제 서비스 대신 가짜 fetch를 넣어, 크레딧 부족과 요청 한도를 구분하는지, 헛되이 다시 보내지 않는지 확인한다.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mem = () => { const m = new Map(); return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, v), del: (k) => m.delete(k) }; };
globalThis.SGB = { ls: mem(), ss: mem(), env: { artifact: false, canvas: false } };
for (const f of ['10-korean.js', '60-ai.js', '65-polish.js']) (0, eval)(readFileSync(join(root, 'src/js', f), 'utf8'));
const S = globalThis.SGB;
const A = S.ai;
const slept = [];
S.sleep = async (ms) => { slept.push(ms); };

let fail = 0;
let pass = 0;
const eq = (got, want, label) => {
  const g = typeof got === 'string' ? got : JSON.stringify(got);
  const w = typeof want === 'string' ? want : JSON.stringify(want);
  if (g === w) pass += 1;
  else { fail += 1; console.log(`✗ ${label}\n    got : ${g}\n    want: ${w}`); }
};
const ok = (cond, label) => eq(!!cond, true, label);

// ── 1. 오류 가려내기 ─────────────────────────────────────────────────────
const oa = (status, error, o) => A.explain('openai', status, error, o);
{
  const x = oa(429, { message: 'You exceeded your current quota, please check your plan and billing details. For more information on this error, read the docs: https://platform.openai.com/docs/guides/error-codes/api-errors.', type: 'insufficient_quota', param: null, code: 'insufficient_quota' });
  eq(x.kind, 'billing', 'OpenAI insufficient_quota → 요금');
  ok(/크레딧/.test(x.message) && !/요청 한도/.test(x.message), '크레딧이 없다고 말한다(요청 한도라고 하지 않는다)');
  ok(/ChatGPT 구독/.test(x.hint), '구독과 따로라는 점을 알린다');
  ok(x.links.length === 1 && /billing/.test(x.links[0].url), '결제 화면으로 가는 링크');
  eq(x.retryAfter, 0, '기다릴 시간은 없다');
}
eq(oa(429, { message: 'You have no credits remaining. Add credits to continue using the API at https://platform.openai.com/settings/organization/billing/.', type: 'insufficient_quota', param: null, code: 'credit_balance_exhausted' }).kind, 'billing', 'credit_balance_exhausted → 요금');
eq(oa(429, { message: 'You have no credits remaining. Add credits to continue using the API.' }).kind, 'billing', '코드 없이 문구만 와도 요금으로 본다');
{
  const x = oa(429, { message: 'Project spend limit reached.', type: 'insufficient_quota', code: 'project_spend_limit_exceeded' });
  eq(x.kind, 'billing', '지출 한도 → 요금');
  ok(/지출 한도/.test(x.message) && /limits/.test(x.links[0].url), '지출 한도는 한도 화면으로 안내');
}
ok(/한 달/.test(oa(429, { message: 'x', code: 'organization_usage_limit_exceeded' }).message), '월 사용 한도 안내');
{
  const x = oa(429, { message: 'Rate limit reached for gpt-6.1-terra in organization org-AbCdEf123456 on requests per min (RPM): Limit 5000, Used 5000, Requested 1. Please try again in 20s. Visit https://platform.openai.com/account/rate-limits to learn more.', type: 'requests', code: 'rate_limit_exceeded' });
  eq(x.kind, 'rate', '분당 한도 → rate');
  eq(x.retryAfter, 20, '기다릴 시간을 본문에서 읽는다');
  ok(/20초쯤/.test(x.message), '몇 초 뒤인지 알린다');
  ok(!/org-AbCdEf123456/.test(x.detail) && /org-…/.test(x.detail), '조직 번호는 가린다');
  ok(/이 계정으로 이 모델은 1분에 요청 5,000번까지/.test(x.hint), '이 계정의 한도가 얼마인지 알린다');
}
ok(/gpt-x 모델은 1분에 토큰 30,000개까지/.test(oa(429, { message: 'Rate limit reached for gpt-x in organization org-abcdefgh on tokens per min (TPM): Limit 30000, Used 29000, Requested 4000. Please try again in 8s.', code: 'rate_limit_exceeded' }, { model: 'gpt-x' }).hint), '토큰 한도도 알린다');
eq(oa(429, { message: 'Rate limit reached ... on tokens per min (TPM): Limit 30000, Used 29000, Requested 4000. Please try again in 1m26.4s.', code: 'rate_limit_exceeded' }).retryAfter, 86.4, '1m26.4s → 86.4초');
eq(oa(429, { message: 'Please try again in 440ms.', code: 'rate_limit_exceeded' }).retryAfter, 0.44, '440ms → 0.44초');
ok(/약 8분/.test(oa(429, { message: 'Rate limit reached on tokens per min (TPM): Limit 100, Used 100, Requested 5. Please try again in 7m12s.', code: 'rate_limit_exceeded' }).message), '분 단위로 알린다');
eq(oa(429, { message: 'Rate limit reached for gpt-x in organization org-abcdefgh on requests per day (RPD): Limit 200, Used 200, Requested 1. Please try again in 7m12s.', code: 'rate_limit_exceeded' }).kind, 'daily', '하루 한도 → daily');
{
  const x = oa(429, { message: 'Rate limit reached for gpt-6.1-terra in organization org-abcdefgh on requests per min (RPM): Limit 0, Used 0, Requested 1.', code: 'rate_limit_exceeded' }, { model: 'gpt-6.1-terra' });
  eq(x.kind, 'tier', '한도가 0인 모델 → tier');
  ok(/gpt-6\.1-terra 모델을 쓸 수 없습니다/.test(x.message), '어느 모델인지 알린다');
}
{
  const x = oa(429, { message: 'Request too large for gpt-x in organization org-abcdefgh on tokens per min (TPM): Limit 30000, Requested 45000. The input or output tokens must be reduced in order to run successfully.', type: 'tokens', code: 'rate_limit_exceeded' });
  eq(x.kind, 'big', '요청이 한도보다 큼 → big');
  eq(x.code, 'prompt_too_large', '다듬기가 묶음을 줄이도록 표시');
}
eq(oa(429, { message: 'Your request rate increased too quickly.', type: 'rate_limit_error', code: 'slow_down' }).kind, 'rate', 'slow_down → rate');
eq(oa(401, { message: 'Incorrect API key provided: sk-proj-abcdefghijklmnop. You can find your API key at https://platform.openai.com/account/api-keys.', code: 'invalid_api_key' }).kind, 'auth', '401 → auth');
ok(!/abcdefghijklmnop/.test(oa(401, { message: 'Incorrect API key provided: sk-proj-abcdefghijklmnop.' }).detail), '키 조각은 가린다');
eq(oa(404, { message: 'The model `gpt-9` does not exist or you do not have access to it.', code: 'model_not_found' }).kind, 'model', '404 → model');
eq(oa(403, { message: 'Project does not have access to model gpt-6.1-terra', code: 'model_not_found' }).kind, 'model', '403 model_not_found → model');
eq(oa(503, { message: 'The model is overloaded', code: 'server_is_overloaded' }).kind, 'busy', '503 → busy');
eq(oa(400, { message: "Unsupported value: 'temperature' does not support 0.9 with this model.", param: 'temperature', code: 'unsupported_value' }).param, 'temperature', '거절당한 설정 이름을 남긴다');
eq(oa(400, { message: 'bad' }).hint, '', '그 밖의 거절에는 할 일이 없다(잠깐 뜨는 알림으로 충분)');

// Gemini
const gm = (status, error, o) => A.explain('gemini', status, error, o);
const quota = (id, value, delay) => ({
  code: 429, status: 'RESOURCE_EXHAUSTED',
  message: 'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.',
  details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId: id, quotaDimensions: { model: 'gemini-2.5-flash', location: 'global' }, quotaValue: value }] },
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: delay }],
});
{
  const x = gm(429, quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '250', '1s'));
  eq(x.kind, 'daily', 'Gemini 하루 한도(같은 문구라도 요금 문제로 보지 않는다)');
  eq(x.retryAfter, 0, '하루 한도에서는 서비스가 준 "1초 뒤"를 믿지 않는다');
  ok(/오늘/.test(x.message), '오늘 한도라고 알린다');
  ok(/하루에 요청 250번까지/.test(x.hint), 'Gemini 하루 한도가 몇 번인지 알린다');
}
{
  const x = gm(429, quota('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', '10', '37s'));
  eq(x.kind, 'rate', 'Gemini 분당 한도');
  eq(x.retryAfter, 37, 'retryDelay를 읽는다');
}
eq(gm(429, quota('GenerateRequestsPerDayPerProjectPerModel-FreeTier', '0', '1s')).kind, 'tier', 'Gemini 한도 0 → 무료 한도에 없는 모델');
eq(gm(429, { code: 429, message: 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-2.5-pro' }).kind, 'tier', 'Gemini limit: 0 문구');
eq(gm(400, { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] }).kind, 'auth', 'Gemini 키 오류');

// Claude · OpenRouter · 그 밖
eq(A.explain('anthropic', 400, { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.' }).kind, 'billing', 'Claude 크레딧 부족(400)');
eq(A.explain('anthropic', 429, { type: 'rate_limit_error', message: 'This request would exceed your rate limit.' }, { retryAfter: 12 }).retryAfter, 12, 'Claude retry-after 머리말');
eq(A.explain('anthropic', 529, { type: 'overloaded_error', message: 'Overloaded' }).kind, 'busy', 'Claude 529 → busy');
eq(A.explain('openrouter', 429, { code: 429, message: 'Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day' }).kind, 'daily', 'OpenRouter 무료 하루 한도');
eq(A.explain('openrouter', 429, { code: 429, message: 'Rate limit exceeded: free-models-per-min. ' }).kind, 'rate', 'OpenRouter 분당 한도');
eq(A.explain('openrouter', 402, { code: 402, message: 'Insufficient credits' }).kind, 'billing', 'OpenRouter 402');
eq(A.explain('custom', 402, 'Insufficient Balance').kind, 'billing', '글자로만 온 오류');
eq(A.explain('custom', 500, null).message, 'AI 서비스에 일시적인 문제가 있습니다. 잠시 뒤 다시 해 주세요.', '본문이 없는 5xx');

// ── 2. 실제 흐름: 가짜 fetch ───────────────────────────────────────────────
const res = (status, body, headers) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => (headers && headers[k.toLowerCase()]) || null }, json: async () => body });
const good = (text) => res(200, { choices: [{ message: { content: text } }] });
const setup = (model) => { A.cfg.provider = 'openai'; A.cfg.model = model; A.cfg.keys.openai = 'sk-test'; A.cfg.chain = false; A.resetCooldown(); for (const k of Object.keys(A.health)) delete A.health[k]; slept.length = 0; };
const calls = [];
const serve = (fn) => { calls.length = 0; globalThis.fetch = async (url, init) => { const body = init && init.body ? JSON.parse(init.body) : null; calls.push({ url, body }); return fn(calls.length, body, url); }; };
const QUOTA = { error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', param: null, code: 'insufficient_quota' } };
const RATE = (s) => ({ error: { message: `Rate limit reached for gpt-6.1-terra in organization org-abcdefgh on requests per min (RPM): Limit 3, Used 3, Requested 1. Please try again in ${s}s.`, type: 'requests', param: null, code: 'rate_limit_exceeded' } });

// 크레딧이 없으면 한 번만 보내고 바로 알린다(예전에는 6초·12초를 헛되이 기다렸다)
setup('gpt-6.1-terra');
serve(() => res(429, QUOTA));
{
  const waits = [];
  let err = null;
  try { await A.chatRetry({ system: 's', user: 'u', onWait: (s) => waits.push(s) }); } catch (e) { err = e; }
  eq(calls.length, 1, '크레딧 부족: 다시 보내지 않는다');
  eq(waits.length + slept.length, 0, '크레딧 부족: 기다리지 않는다');
  eq(err && err.kind, 'billing', '크레딧 부족으로 알린다');
  ok(A.trouble() && A.trouble().kind === 'billing', '연결 상태에 문제를 남긴다');
  A.cfg.model = 'gpt-6-luna';
  eq(A.trouble(), null, '모델을 바꾸면 지난 문제 안내는 치운다');
}

// 분당 한도: 서비스가 알려 준 시간만큼 기다렸다가 다시 보내 성공한다
setup('gpt-6.1-terra');
serve((n) => (n === 1 ? res(429, RATE(20)) : good('연결됨')));
{
  const waits = [];
  const out = await A.chatRetry({ system: 's', user: 'u', onWait: (s, e) => waits.push([s, e && e.kind]) });
  eq(out, '연결됨', '분당 한도: 기다린 뒤 성공');
  eq(calls.length, 2, '분당 한도: 한 번 더 보낸다');
  eq(waits, [[21, 'rate']], '기다리는 시간과 까닭을 알린다');
  eq(slept, [20800], '알려 준 20초에 조금 더해 쉰다');
}

// 한참(7분) 뒤에야 풀리는 한도는 기다리지 않고 알린다
setup('gpt-6.1-terra');
serve(() => res(429, { error: { message: 'Rate limit reached on tokens per min (TPM): Limit 10, Used 10, Requested 5. Please try again in 7m12s.', code: 'rate_limit_exceeded' } }));
{
  let err = null;
  try { await A.chatRetry({ system: 's', user: 'u' }); } catch (e) { err = e; }
  eq(calls.length, 1, '오래 걸리는 한도: 다시 보내지 않는다');
  ok(err && /약 8분/.test(err.message), '몇 분 뒤인지 알린다');
}

// 연결 확인(verify): 던지지 않고 결과를 돌려주며 상태에 남긴다
setup('gpt-6.1-terra');
serve(() => res(429, QUOTA));
{
  const r = await A.verify();
  eq(r.ok, false, 'verify: 문제를 결과로 돌려준다');
  eq(A.trouble() && A.trouble().kind, 'billing', 'verify: 상태에 남긴다');
  serve(() => good('연결됨'));
  const r2 = await A.verify();
  eq(r2.ok, true, 'verify: 다시 확인하면 풀린다');
  eq(A.trouble(), null, 'verify: 문제 안내를 치운다');
}

// OpenAI 설정 맞추기: 생각은 가장 낮게. 거절당한 설정만 바꿔 다시 보낸다
setup('gpt-6.1-terra');
serve(() => good('ok'));
await A.chat({ system: 's', user: 'u', temperature: 0.9 });
eq([calls[0].body.reasoning_effort, calls[0].body.temperature], ['none', 0.9], '처음에는 생각 없음 + 온도');
ok(!('max_tokens' in calls[0].body), 'max_tokens는 보내지 않는다(새 모델이 거절한다)');

setup('gpt-5-mini'); // none을 받지 않고 받는 값을 알려 주는 모델
serve((n, body) => (body.reasoning_effort === 'none'
  ? res(400, { error: { message: "Unsupported value: 'reasoning_effort' does not support 'none' with this model. Supported values are: 'minimal', 'low', 'medium', and 'high'.", type: 'invalid_request_error', param: 'reasoning_effort', code: 'unsupported_value' } })
  : 'temperature' in body ? res(400, { error: { message: "Unsupported value: 'temperature' does not support 0.9 with this model. Only the default (1) value is supported.", param: 'temperature', code: 'unsupported_value' } })
    : good('ok')));
eq(await A.chat({ system: 's', user: 'u', temperature: 0.9 }), 'ok', '거절당한 설정을 바꿔 성공');
eq(calls.map((c) => c.body.reasoning_effort), ['none', 'minimal'], '알려 준 값 가운데 가장 낮은 것으로');
ok(!('temperature' in calls[1].body), '생각을 켠 채로는 온도를 보내지 않는다');
await A.chat({ system: 's', user: 'u', temperature: 0.9 });
eq(calls.length, 3, '통한 설정을 기억해 다음에는 한 번에 보낸다');

setup('gpt-6.2-astra'); // none을 받지 않고 값도 알려 주지 않는 모델
serve((n, body) => (body.reasoning_effort === 'none' || body.reasoning_effort === 'minimal' ? res(400, { error: { message: `Invalid value for reasoning_effort: '${body.reasoning_effort}'.`, param: 'reasoning_effort' } }) : good('ok')));
await A.chat({ system: 's', user: 'u' });
eq(calls.map((c) => c.body.reasoning_effort), ['none', 'minimal', 'low'], '한 단계씩 올려 본다');

setup('gpt-4o-mini'); // 생각 설정을 아예 모르는 옛 모델
serve((n, body) => ('reasoning_effort' in body ? res(400, { error: { message: 'Unrecognized request argument supplied: reasoning_effort', type: 'invalid_request_error', param: null, code: null } }) : good('ok')));
await A.chat({ system: 's', user: 'u', temperature: 0.9 });
eq(calls.length, 2, '모르는 설정이면 바로 뺀다');
eq(['reasoning_effort' in calls[1].body, calls[1].body.temperature], [false, 0.9], '설정을 빼고 온도는 보낸다');

setup('gpt-6-luna'); // none에서도 온도를 받지 않는 모델
serve((n, body) => ('temperature' in body ? res(400, { error: { message: "Unsupported parameter: 'temperature' is not supported with this model.", param: 'temperature', code: 'unsupported_parameter' } }) : good('ok')));
await A.chat({ system: 's', user: 'u', temperature: 0.9 });
eq([calls.length, calls[1].body.reasoning_effort, 'temperature' in calls[1].body], [2, 'none', false], '온도만 뺀다');

setup('gpt-6.1-terra'); // 무엇이 거절당했는지 알 수 없는 400: 아무 설정 없이 한 번만 더 보내고, 그래도 안 되면 처음 오류를 알린다
A.tuned['gpt-6.1-terra'] = { effort: 0, temp: true };
serve(() => res(400, { error: { message: 'Invalid schema', param: 'messages' } }));
{
  let err = null;
  try { await A.chat({ system: 's', user: 'u' }); } catch (e) { err = e; }
  eq([calls.length, err && err.status, 'reasoning_effort' in calls[1].body, 'temperature' in calls[1].body], [2, 400, false, false], '알 수 없는 400: 설정 없이 한 번만 더');
  eq(A.tuned['gpt-6.1-terra'], { effort: 0, temp: true }, '그래도 안 되면 기억해 둔 설정은 그대로 둔다');
}
setup('gpt-7-nova'); // 설정 이름을 말해 주지 않고 거절하는 모델: 설정 없이 보내면 된다(예전 방식 그대로)
serve((n, body) => ('reasoning_effort' in body || 'temperature' in body ? res(400, { error: { message: 'Bad request' } }) : good('ok')));
eq(await A.chat({ system: 's', user: 'u' }), 'ok', '알 수 없는 400: 설정 없이 보내 성공');
await A.chat({ system: 's', user: 'u' });
eq(calls.length, 3, '그 뒤로는 설정 없이 한 번에 보낸다');

// 다른 서비스에는 OpenAI용 설정을 보내지 않는다
A.cfg.provider = 'openrouter'; A.cfg.model = 'openrouter/free'; A.cfg.keys.openrouter = 'k';
serve(() => good('ok'));
await A.chat({ system: 's', user: 'u', temperature: 0.7 });
eq(['reasoning_effort' in calls[0].body, calls[0].body.temperature], [false, 0.7], 'OpenRouter는 그대로');
// 답은 왔는데 본문에 오류가 든 경우(OpenRouter)
serve(() => res(200, { error: { code: 429, message: 'Rate limit exceeded: free-models-per-day' } }));
{
  let err = null;
  try { await A.chat({ system: 's', user: 'u' }); } catch (e) { err = e; }
  eq(err && err.kind, 'daily', '본문에 든 오류도 가려낸다');
}

// ── 3. 모델 고르기 ───────────────────────────────────────────────────────
const LIST = ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-5.4-mini', 'gpt-5.4-nano'].map((id) => ({ id, name: id }));
eq(A.pickModel('openai', LIST), 'gpt-6.1-terra', '기본 모델: 글쓰기에 알맞고 요금이 낮은 계열');
eq(A.pickModel('openai', LIST.filter((m) => !/terra/.test(m.id))), 'gpt-5.4-mini', 'terra가 없으면 mini');
eq(A.pickModel('openai', [{ id: 'gpt-6.2-astra' }, { id: 'gpt-6-luna' }]), 'gpt-6-luna', '그다음은 luna');
eq(A.modelNote('openai', 'gpt-6.2-astra'), '최고급 · 요금 매우 높음', '비싼 모델은 표시한다');
eq(A.modelNote('gemini', 'gemini-2.5-flash'), '', '다른 서비스에는 설명을 붙이지 않는다');
// 다시 연결: 직접 고른 모델은 그대로, 자동으로 잡힌 모델은 새 기본으로
setup('gpt-5.4-mini');
serve(() => res(200, { data: LIST.map((m, i) => ({ id: m.id, created: 100 - i })) }));
A.cfg.picks.openai = 'gpt-5.4-mini';
A.cfg.chosen = {};
eq((await A.connectKey('openai', 'sk-test')).model, 'gpt-6.1-terra', '자동으로 잡혔던 모델은 다시 고른다');
A.setModel('openai', 'gpt-6-luna');
eq((await A.connectKey('openai', 'sk-test')).model, 'gpt-6-luna', '직접 고른 모델은 다시 연결해도 그대로');
A.setModel('openai', 'gpt-0-gone');
eq((await A.connectKey('openai', 'sk-test')).model, 'gpt-6.1-terra', '목록에서 사라진 모델이면 새로 고른다');

// ── 4. 다듬기: 한도에 걸려 기다린 뒤로는 한 줄로 보낸다 ─────────────────────
{
  const P = S.polish;
  const BASIS = '중요한 내용과 주제를 파악하며 듣고 그 내용을 요약함. 상황과 상대의 입장을 이해하고 예의를 지키며 대화함.';
  const cells = [];
  for (const sid of ['a', 'b', 'c']) for (let no = 1; no <= 8; no += 1) cells.push({ sid, subject: sid, no, basis: BASIS, labels: ['잘함'] });
  const inputOf = (prompt) => { const lines = prompt.split('\n'); return JSON.parse(lines[lines.indexOf('[입력]') + 1]); };
  let live = 0;
  let peakBefore = 0;
  let peakAfter = 0;
  let n = 0;
  let warned = false;
  const chat = async ({ user, onWait }) => {
    n += 1;
    const mine = n;
    live += 1;
    if (warned) peakAfter = Math.max(peakAfter, live); else peakBefore = Math.max(peakBefore, live);
    await new Promise((r) => setTimeout(r, 3));
    if (mine === 4 && !warned) { warned = true; onWait(20, { kind: 'rate' }); }
    await new Promise((r) => setTimeout(r, 3));
    live -= 1;
    const input = inputOf(user);
    const out = {};
    for (const id in input) out[id] = Array.from({ length: input[id].개수 }, (_, k) => `${input[id].과목} 과목에서 ${mine}번째 요청의 ${k + 1}번째 학생이 스스로 정리한 내용을 발표함.`);
    return JSON.stringify(out);
  };
  const notes = [];
  const stat = await P.run({ cells, others: {}, ctx: { classLine: '초등학교 3학년 2학기', labels: ['잘함'], tones: ['plain'] }, apply: () => {}, chat, gap: 0, workers: 3, budget: 300, onWait: (s) => notes.push(s) });
  eq(stat.done, 24, '다듬기: 모두 받는다');
  ok(peakBefore > 1, `다듬기: 처음에는 여러 과목을 함께 보낸다(${peakBefore})`);
  ok(peakAfter <= 3 && n > 6, '다듬기: 요청이 충분히 이어진다');
  eq(notes, [20], '다듬기: 기다림을 화면에 알린다');
  // 기다림 뒤에 새로 시작한 요청은 한 번에 하나씩만 나간다
  let liveLate = 0; let peakLate = 0; let m = 0; let flagged = false;
  const chat2 = async ({ user, onWait }) => {
    m += 1;
    if (m === 1) { flagged = true; onWait(5, { kind: 'rate' }); }
    liveLate += 1;
    if (flagged && m > 3) peakLate = Math.max(peakLate, liveLate);
    await new Promise((r) => setTimeout(r, 4));
    liveLate -= 1;
    const input = inputOf(user);
    const out = {};
    for (const id in input) out[id] = Array.from({ length: input[id].개수 }, (_, k) => `${input[id].과목} 과목 ${m}번째 묶음 ${k + 1}번째 학생은 맡은 역할을 끝까지 해냄.`);
    return JSON.stringify(out);
  };
  await P.run({ cells, others: {}, ctx: { classLine: '초등학교 3학년 2학기', labels: ['잘함'], tones: ['plain'] }, apply: () => {}, chat: chat2, gap: 0, workers: 3, budget: 300 });
  eq(peakLate, 1, '다듬기: 한도에 걸린 뒤로는 한 줄로 보낸다');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
