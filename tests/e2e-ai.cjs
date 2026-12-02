// AI 연결 화면 점검: node tests/e2e-ai.cjs [--shots <폴더>]
// OpenAI를 흉내 내는 가짜 응답으로, 크레딧 부족·요청 한도·정상 응답일 때 화면이 무엇을 보이는지 확인한다.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { serve } = require('./serve.cjs');

const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const root = path.join(__dirname, '..');
let failed = 0;
const check = (name, ok, extra) => { if (!ok) failed += 1; console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };

const MODELS = ['gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna', 'gpt-5.4-mini', 'gpt-5.4-nano', 'gpt-6.1-terra-realtime'];
const QUOTA = { error: { message: 'You exceeded your current quota, please check your plan and billing details. For more information on this error, read the docs: https://platform.openai.com/docs/guides/error-codes/api-errors.', type: 'insufficient_quota', param: null, code: 'insufficient_quota' } };
const RATE = { error: { message: 'Rate limit reached for gpt-6.1-terra in organization org-AbCdEf123456 on requests per min (RPM): Limit 3, Used 3, Requested 1. Please try again in 2s. Visit https://platform.openai.com/account/rate-limits to learn more.', type: 'requests', param: null, code: 'rate_limit_exceeded' } };
// 지시문의 [입력]을 읽어 학생마다 다른 글을 돌려준다
const answer = (user, n) => {
  const lines = String(user).split('\n');
  const at = lines.indexOf('[입력]');
  if (at < 0) return '연결됨';
  let input = null;
  try { input = JSON.parse(lines[at + 1]); } catch (e) { return '{}'; }
  const out = {};
  for (const id of Object.keys(input)) {
    const v = input[id];
    if (v && typeof v === 'object' && typeof v.개수 === 'number') out[id] = Array.from({ length: v.개수 }, (_, k) => `${n}번째 요청에서 ${k + 1}번째로 받은 글로, 자료를 스스로 정리하고 친구에게 차분히 설명함.`);
    else out[id] = `${id}번 학생은 ${n}번째 요청에서 맡은 일을 끝까지 해내고 친구를 도우려 애씀.`;
  }
  return JSON.stringify(out);
};

(async () => {
  const { server, url } = await serve(path.join(root, 'dist'));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 835, height: 1100 }, deviceScaleFactor: 1, locale: 'ko-KR' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/429|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const shot = async (name, opts) => { if (shotsDir) { fs.mkdirSync(shotsDir, { recursive: true }); await page.screenshot(Object.assign({ path: path.join(shotsDir, name + '.png') }, opts)); } };

  // 가짜 OpenAI: mode에 따라 답한다
  const sent = [];
  let mode = 'quota';
  let chats = 0;
  await page.route('https://api.openai.com/**', async (route) => {
    const req = route.request();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (req.method() === 'OPTIONS') { await route.fulfill({ status: 204, headers: cors }); return; }
    const json = (status, body) => route.fulfill({ status, headers: Object.assign({ 'content-type': 'application/json' }, cors), body: JSON.stringify(body) });
    if (/\/v1\/models$/.test(req.url())) { await json(200, { data: MODELS.map((id, i) => ({ id, created: 1000 - i })) }); return; }
    const body = JSON.parse(req.postData() || '{}');
    chats += 1;
    sent.push(body);
    const user = (body.messages || []).map((m) => m.content).join('\n');
    if (mode === 'quota') { await json(429, QUOTA); return; }
    if (mode === 'rate-once' && chats === 2) { await json(429, RATE); return; }
    if (mode === 'quota-late' && chats >= 3) { await json(429, QUOTA); return; }
    await json(200, { choices: [{ message: { role: 'assistant', content: answer(user, chats) } }] });
  });

  await page.goto(url + '/index.html');
  await page.waitForSelector('.gate-card');
  await page.locator('.gate-grade[data-school="elem"][data-grade="3"]').click();
  await page.waitForSelector('.nav-item');
  await page.click('.nav-item[data-v="ai"]');
  await page.waitForSelector('.ai-panel .ai-card');
  const card = page.locator('.ai-card').filter({ has: page.locator('h2', { hasText: 'ChatGPT' }) });
  const keyRoute = card.locator('.route[data-pid="openai"]');

  // ── 1. 키는 맞는데 크레딧이 없는 계정 ─────────────────────────────────────
  await keyRoute.locator('input[type="password"]').fill('sk-test-0000');
  await keyRoute.getByRole('button', { name: '연결', exact: true }).click();
  await page.waitForSelector('.ai-status.warn .trouble');
  const bar = page.locator('.ai-status');
  check('크레딧 부족: 위쪽에 까닭을 남긴다', /OpenAI API 크레딧이 없어/.test(await bar.textContent()), (await bar.locator('.trouble-msg').textContent()));
  check('크레딧 부족: "요청 한도"라고 하지 않는다', !/요청 한도에 걸렸습니다/.test(await bar.textContent()));
  check('크레딧 부족: ChatGPT 구독과 따로임을 알린다', /ChatGPT 구독/.test(await bar.textContent()));
  check('크레딧 부족: 결제 화면 링크', (await bar.locator('a[href*="platform.openai.com/settings/organization/billing"]').count()) === 1);
  check('크레딧 부족: 서비스가 보낸 설명을 펼쳐 볼 수 있다', /insufficient_quota/.test(await bar.locator('.trouble-raw').textContent()));
  check('크레딧 부족: ChatGPT 카드에도 같은 안내', (await keyRoute.locator('.trouble').count()) === 1 && (await keyRoute.locator('.tag.warn').count()) === 1 && (await card.locator('.card-head .tag.warn').count()) === 1 && (await card.locator('.tag.good').count()) === 0);
  check('크레딧 부족: "연결했습니다" 알림을 띄우지 않는다', !(await page.locator('.toast', { hasText: '에 연결했습니다' }).count()));
  check('크레딧 부족: 위 단추에 주의 표시', await page.locator('.pill-btn.warn').count() === 1);
  check('기본 모델은 글쓰기에 알맞은 계열', (await page.evaluate(() => SGB.ai.model())) === 'gpt-6.1-terra', await page.evaluate(() => SGB.ai.model()));
  const opts = await keyRoute.locator('select option').allTextContents();
  check('모델 목록: 권장·요금 설명', opts.some((t) => /gpt-6\.1-terra · 자연스러운 글 · 요금 낮음 · 권장/.test(t)) && opts.some((t) => /gpt-6\.2-astra · 최고급/.test(t)), opts.slice(0, 4).join(' | '));
  check('모델 목록: 글쓰기용이 아닌 모델은 뺀다', !opts.some((t) => /realtime/.test(t)));
  check('생각(추론)은 가장 낮게 보낸다', sent.length === 1 && sent[0].reasoning_effort === 'none', JSON.stringify(sent.map((b) => b.reasoning_effort)));
  await page.waitForTimeout(700);
  await shot('ai-02-quota-card');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(700);
  await shot('ai-01-quota-top');

  // 다시 확인해도 그대로면 안내가 남는다
  await page.evaluate(() => window.scrollTo(0, 0));
  await bar.getByRole('button', { name: '다시 확인' }).click();
  for (let i = 0; i < 100 && chats < 2; i += 1) await page.waitForTimeout(50);
  await page.waitForFunction(() => !document.querySelector('.ai-status button[disabled]'));
  check('다시 확인: 여전히 크레딧 안내', /크레딧이 없어/.test(await page.locator('.ai-status').textContent()));

  // 모델을 바꾸면 지난 안내는 치우고, 확인하면 다시 알려 준다
  await keyRoute.locator('select').selectOption('gpt-6-luna');
  await page.waitForSelector('.ai-status.info');
  check('모델을 바꾸면 지난 안내를 치운다', (await page.locator('.ai-status .trouble').count()) === 0 && /gpt-6-luna/.test(await page.locator('.ai-status').textContent()));

  // ── 2. 충전한 뒤: 정상 ───────────────────────────────────────────────────
  mode = 'ok';
  await page.locator('.ai-status').getByRole('button', { name: '연결 확인' }).click();
  // 앞에서 띄운 알림이 아직 남아 있을 수 있어, 기다리는 알림이 뜰 때까지 본다
  const okToast = await page.waitForSelector('.toast:has-text("잘 연결되었습니다")', { timeout: 8000 }).catch(() => null);
  check('정상: 잘 연결되었다고 알린다', !!okToast, okToast ? '' : (await page.locator('.toast').allTextContents()).join(' | '));
  check('정상: 주의 표시가 사라진다', await page.locator('.pill-btn.warn').count() === 0 && await page.locator('.pill-btn.on').count() === 1);
  // 다시 연결: 직접 고른 모델은 그대로
  const again = page.locator('.ai-card').filter({ has: page.locator('h2', { hasText: 'ChatGPT' }) }).locator('.route[data-pid="openai"]');
  await again.getByRole('button', { name: '다시 연결' }).click();
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some((t) => /ChatGPT에 연결했습니다\. 응답까지/.test(t.textContent)));
  check('다시 연결: 글을 받아 본 뒤에 연결했다고 알린다', true);
  check('다시 연결: 직접 고른 모델은 그대로', (await page.evaluate(() => SGB.ai.model())) === 'gpt-6-luna');
  await shot('ai-03-ok');

  // ── 3. 초안 다듬기 도중 분당 한도: 기다렸다가 이어서 끝낸다 ───────────────────
  await page.evaluate(() => { const sleep = SGB.sleep; SGB.sleep = (ms) => sleep(Math.min(ms, 350)); SGB.ai.resetCooldown(); });
  await page.click('.nav-item[data-v="subject"]');
  await page.waitForTimeout(200);
  await page.evaluate(() => SGB.makeAllSubjectDrafts(false));
  await page.waitForTimeout(300);
  mode = 'rate-once';
  chats = 0;
  sent.length = 0;
  const notes = [];
  await page.exposeFunction('sgbNote', (t) => { notes.push(t); });
  await page.evaluate(() => {
    const seen = new Set();
    new MutationObserver(() => { const el = document.querySelector('.modal .row .small'); const t = el && el.textContent; if (t && !seen.has(t)) { seen.add(t); window.sgbNote(t); } }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const polished = page.evaluate(() => SGB.polishSubjects(SGB.store.students()));
  check('분당 한도: 끝까지 마친다', (await polished) === true);
  check('분당 한도: 기다린다고 알린다', notes.some((t) => /요청 한도에 걸려 \d+초 기다립니다/.test(t)), notes.filter((t) => /한도|바빠/.test(t)).join(' / '));
  const aiDrafts = await page.evaluate(() => { const st = SGB.store.state; let n = 0; let all = 0; for (const s of st.subjects) for (const no of SGB.store.students()) { const d = SGB.store.draft('subj', s.id, no); if (d && d.t) { all += 1; if (d.src === 'ai') n += 1; } } return [n, all]; });
  check('분당 한도: 받은 글이 모두 들어간다', aiDrafts[0] > 0 && aiDrafts[0] === aiDrafts[1], aiDrafts.join('/'));
  if (await page.locator('.modal').count()) { await shot('ai-04-rate-done'); await page.locator('.modal-foot .btn.primary').click(); await page.waitForTimeout(150); }

  // ── 4. 다듬는 도중 크레딧이 떨어짐: 한 번만 알리고 받은 글은 남긴다 ───────────
  await page.evaluate(() => { SGB.ai.resetCooldown(); });
  mode = 'quota-late';
  chats = 0;
  sent.length = 0;
  const stopped = await page.evaluate(() => SGB.polishSubjects(SGB.store.students()));
  check('도중 크레딧 부족: 멈췄다고 돌려준다', stopped === false);
  await page.waitForSelector('.modal .trouble');
  const modal = page.locator('.modal').last();
  check('도중 크레딧 부족: 창으로 까닭과 할 일을 보인다', /AI가 멈췄습니다/.test(await modal.locator('h2').textContent()) && /크레딧이 없어/.test(await modal.textContent()));
  check('도중 크레딧 부족: 받은 글은 남았다고 알린다', /그때까지 받은 글 \d+개는 그대로/.test(await modal.textContent()), (await modal.locator('.notice').allTextContents()).join(' '));
  check('도중 크레딧 부족: 창은 하나만', await page.locator('.modal').count() === 1);
  check('도중 크레딧 부족: 헛되이 다시 보내지 않는다', chats <= 5, String(chats));
  check('도중 크레딧 부족: 위 단추에 주의 표시', await page.locator('.pill-btn.warn').count() === 1);
  await shot('ai-05-quota-modal');
  await modal.getByRole('button', { name: 'AI 연결 열기' }).click();
  await page.waitForSelector('.ai-status.warn .trouble');
  check('도중 크레딧 부족: AI 연결 화면에도 안내가 남아 있다', /크레딧이 없어/.test(await page.locator('.ai-status').textContent()));

  // ── 5. 모든 초안 한 번에: 교과에서 멈추면 행발은 시작하지 않는다 ──────────────
  await page.evaluate(() => { SGB.ai.resetCooldown(); });
  mode = 'quota';
  chats = 0;
  await page.evaluate(() => SGB.makeEverything({ ai: true }));
  await page.waitForTimeout(300);
  check('한 번에 만들기: 안내 창은 하나만', await page.locator('.modal').count() === 1, String(await page.locator('.modal').count()));
  check('한 번에 만들기: 요청은 한 번만', chats === 1, String(chats));

  check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  server.close();
  console.log(failed ? `\n${failed}개 실패` : '\nAI 연결 화면 점검 통과');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
