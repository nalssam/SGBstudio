// 점검 화면의 '한 번에 다르게 바꾸기' 점검: node tests/e2e-overlap.cjs [--shots <폴더>]
// 실습 자료(초6)로 초안을 모두 만든 뒤, 한 번 눌러 끝나는지·다른 화면에 다녀와도 되돌아가지 않는지·되돌리기를 본다.
// AI는 가짜 응답으로 흉내 낸다(다시 시키면 잘 바꾸는 AI · 조금만 바꾸는 AI · 도중에 크레딧이 떨어지는 AI).
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { serve } = require('./serve.cjs');

const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const root = path.join(__dirname, '..');
let failed = 0;
const check = (name, ok, extra) => { if (!ok) failed += 1; console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };

// 화면 안에서: 겹침 수 세기
const numbers = () => { const a = SGB.audit(); return { cells: a.cells, same: a.same.reduce((n, g) => n + g.nos.length, 0), shared: a.shared.length, near: a.near, filled: a.filled }; };
// 화면 안에서: 가짜 AI를 붙인다. mode: improve(처음에는 끝말만, '닮은 글'을 알려 주면 크게 바꾼다) · weak(늘 끝말만) · quota(세 번째 요청부터 크레딧 부족)
const fakeAi = (mode) => {
  const A = SGB.ai;
  A.connected = () => true;
  A.label = () => '가짜 AI';
  A.gapNow = () => 0;
  let serial = 0;
  window.__ai = { calls: 0, retries: 0, tasks: new Set() };
  const SYL = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허고노도로모보소오조초코토포호'.split('');
  const token = () => { serial += 1; let n = serial * 7919; let s = ''; for (let i = 0; i < 3; i += 1) { s += SYL[n % SYL.length]; n = Math.floor(n / SYL.length); } return s + '하게'; };
  // 낱말 차례를 돌리고 글마다 다른 말을 끼워 글자 겹침을 낮춘다(뜻은 보지 않는다: 장치만 시험한다)
  const strong = (basis) => SGB.ko.splitSentences(basis).map((sen) => { const w = sen.replace(/\.$/, '').split(' '); const k = serial % Math.max(1, w.length - 1); const body = w.slice(0, -1); const rot = body.slice(k).concat(body.slice(0, k)); return rot.map((x, i) => (i % 2 ? x : x + ' ' + token())).concat(w.slice(-1)).join(' ') + '.'; }).join(' ');
  const weak = (basis) => { serial += 1; return SGB.ko.splitSentences(basis).map((sen, i) => (i ? sen : sen.replace(/\.$/, '') + ' 또 ' + SYL[serial % SYL.length] + SYL[(serial * 3) % SYL.length] + '함.')).join(' '); };
  A.chatRetry = async ({ user }) => {
    window.__ai.calls += 1;
    if (mode === 'quota' && window.__ai.calls > 2) throw A.failure('openai', 429, { code: 'insufficient_quota', type: 'insufficient_quota', message: 'You exceeded your current quota, please check your plan and billing details.' }, {});
    window.__ai.tasks.add(user.split('\n')[0]);
    const input = JSON.parse(user.split('[입력]\n')[1].split('\n[출력]')[0]);
    const out = {};
    for (const k in input) {
      const g = input[k];
      const retry = !!g['닮은 글'];
      if (retry) window.__ai.retries += 1;
      const fn = mode === 'weak' ? weak : mode === 'improve' && !retry ? weak : strong;
      out[k] = Array.from({ length: g.개수 }, () => fn(g.초안));
    }
    return JSON.stringify(out);
  };
};

(async () => {
  const { server, url } = await serve(path.join(root, 'dist'));
  const browser = await chromium.launch();
  const errors = [];
  const watch = (page) => {
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  };
  const shot = async (page, name, full) => { if (shotsDir) { fs.mkdirSync(shotsDir, { recursive: true }); await page.screenshot({ path: path.join(shotsDir, name + '.png'), fullPage: !!full }); } };
  const go = async (page, view) => { await page.evaluate((v) => SGB.app.go(v), view); await page.waitForFunction((v) => SGB.app.view === v, view); await page.waitForTimeout(350); };
  const fixBtn = (page) => page.locator('#overlap-card .card-head .btn');
  const pressFix = async (page) => {
    await fixBtn(page).click();
    await page.waitForSelector('.modal .ov-rows', { timeout: 60000 });
    const info = { title: await page.locator('.modal h2').last().innerText(), text: await page.locator('.modal').last().innerText() };
    return info;
  };
  const closeModal = async (page) => { await page.locator('.modal .btn', { hasText: '확인' }).last().click(); await page.waitForFunction(() => !document.querySelector('.modal')); };

  // ── 준비: 초등 6학년 실습 자료를 넣고 초안을 모두 만든다 ──────────────────
  const ctx0 = await browser.newContext({ viewport: { width: 1320, height: 950 }, locale: 'ko-KR' });
  const page0 = await ctx0.newPage();
  watch(page0);
  await page0.goto(url + '/index.html');
  await page0.waitForFunction(() => window.SGB && SGB.app && SGB.app.view);
  await page0.locator('.gate-grade[data-school="elem"][data-grade="6"]').click();
  await page0.waitForSelector('#drop');
  await page0.waitForTimeout(600);
  const fflate = require('../vendor/fflate.min.js');
  const zip = fflate.unzipSync(new Uint8Array(fs.readFileSync(path.join(root, 'dist/practice/practice-elem6.zip'))));
  const names = Object.keys(zip);
  const payload = (n) => ({ name: n, mimeType: 'application/octet-stream', buffer: Buffer.from(zip[n]) });
  await page0.setInputFiles('#drop input[type=file]', payload(names.find((n) => /평가계획서/.test(n))));
  await page0.waitForSelector('.modal');
  await page0.locator('.modal-foot .btn.primary').click();
  await page0.waitForSelector('.subject-card');
  await page0.click('.nav-item[data-v="data"]');
  await page0.waitForSelector('#data-drop');
  await page0.setInputFiles('#data-drop input[type=file]', names.filter((n) => /^[2-8]_/.test(n) && !/연간활동계획/.test(n)).map(payload));
  await page0.waitForSelector('.modal .data-src', { timeout: 30000 });
  await page0.locator('.modal-foot .btn', { hasText: '넣기' }).click();
  await page0.waitForFunction(() => !document.querySelector('.modal'));
  await page0.locator('.make-all .btn', { hasText: '모든 초안' }).click();
  await page0.waitForTimeout(600);
  const state = await page0.evaluate(() => { SGB.store.save && SGB.store.save(); return localStorage.getItem('sgb.state.v1'); });
  await ctx0.close();
  check('준비: 실습 자료로 초안을 만들었다', !!state && state.length > 50000, state ? `${state.length}자` : '');
  // 떠 둔 상태로 새 화면을 연다
  const open = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1320, height: 950 }, locale: 'ko-KR' });
    await ctx.addInitScript((s) => { try { if (!localStorage.getItem('sgb.e2e')) { localStorage.setItem('sgb.state.v1', s); localStorage.setItem('sgb.e2e', '1'); } } catch (e) { /* 저장을 못 쓰는 환경 */ } }, state);
    const page = await ctx.newPage();
    watch(page);
    await page.goto(url + '/index.html');
    await page.waitForFunction(() => window.SGB && SGB.app && SGB.app.view);
    await go(page, 'check');
    return { ctx, page };
  };

  // ── 1) AI 없이: 한 번 누르면 끝난다 ────────────────────────────────────
  {
    const { ctx, page } = await open();
    const before = await page.evaluate(numbers);
    check('처음: 학생끼리 겹치는 글이 많다(같은 수준은 기준 문장이 같다)', before.cells > 100 && before.same > 30, JSON.stringify(before));
    check("처음: '한 번에 다르게 바꾸기' 단추가 있다", (await fixBtn(page).allInnerTexts()).join('') === '한 번에 다르게 바꾸기');
    check('요약 칸은 겹치는 글의 칸 수를 보인다', (await page.locator('.grid-4 .stat b').nth(3).innerText()) === String(before.cells));
    await shot(page, 'overlap-01-before');
    const t0 = Date.now();
    const said = await pressFix(page);
    const took = Date.now() - t0;
    await shot(page, 'overlap-02-result');
    check('한 번 눌러 결과 창이 뜬다(AI 없이 바로)', /겹치는 글을 (모두 )?바꿨습니다/.test(said.title) && took < 5000, `${said.title} · ${took}ms`);
    check('결과 창: 전과 후의 수를 보인다', said.text.includes(`${before.cells}칸`) && said.text.includes(`${before.same}명`) && /0명/.test(said.text));
    check('결과 창: 낱말이 겹치는 글이 남은 까닭을 알린다', /70% 이상 겹치는 두 학생이 \d+쌍 남았습니다/.test(said.text) && /AI를 연결/.test(said.text));
    await closeModal(page);
    const after = await page.evaluate(numbers);
    check('글 전체가 똑같은 학생이 남지 않는다', after.same === 0, JSON.stringify(after));
    check('똑같은 문장이 든 칸은 거의 남지 않는다(바꿔 쓸 말이 없는 문장만)', after.cells <= 4, JSON.stringify(after));
    check('닮은 두 학생의 수는 늘지 않는다', after.near <= before.near, `${before.near} → ${after.near}`);
    check('더 바꿀 것이 없다(다시 눌러도 되풀이되지 않는다)', (await page.evaluate(() => SGB.overlapDry().changes.length)) === 0);
    const label = (await fixBtn(page).allInnerTexts()).join('');
    check("단추가 '한 번에 다르게 바꾸기'로 남아 있지 않다", label !== '한 번에 다르게 바꾸기' && /AI 연결/.test(label), label);
    check('화면: 다 바꿨다는 안내가 보인다', /규칙으로 바꿀 수 있는 글은 모두 바꿨습니다|똑같은 문장은 모두 서로 다르게 바꿨습니다/.test(await page.locator('.ov-state').innerText()));
    await shot(page, 'overlap-03-after', true);

    // 다른 화면에 다녀와도 되돌아가지 않는다(교과 화면은 손대지 않은 초안을 기준 문장에 다시 맞춘다)
    for (const v of ['subject', 'activity', 'behavior', 'export', 'check']) await go(page, v);
    const back = await page.evaluate(numbers);
    check('교과·창체·행발·내보내기 화면에 다녀와도 그대로다', back.cells === after.cells && back.same === 0 && back.near === after.near, JSON.stringify(back));
    await page.evaluate(() => SGB.makeEverything({}));
    await page.waitForTimeout(300);
    await go(page, 'check');
    const again = await page.evaluate(numbers);
    check("'모든 초안 한 번에 만들기'를 다시 눌러도 그대로다", again.cells === after.cells && again.same === 0, JSON.stringify(again));
    const kinds = await page.evaluate(() => { const c = {}; const d = SGB.store.state.drafts; const walk = (bag) => { for (const no in bag || {}) { const x = bag[no]; if (x && x.t) c[x.src] = (c[x.src] || 0) + 1; } }; for (const k in d.subj) walk(d.subj[k]); for (const k in d.act) walk(d.act[k]); walk(d.beh); return c; });
    check("바꾼 글은 '다르게 바꿈'으로 적힌다", kinds.vary > 100 && !kinds.ai, JSON.stringify(kinds));
    await page.evaluate(() => {
      const st = SGB.store.state;
      for (const s of st.subjects) for (const no of SGB.store.students()) { const d = SGB.store.draft('subj', s.id, no); if (d && d.src === 'vary') { st.ui.student = no; st.ui.subjView = 'student'; return; } }
    });
    await go(page, 'subject');
    check("교과 화면: '다르게 바꿈' 표시가 붙는다", (await page.locator('.drow .tag', { hasText: '다르게 바꿈' }).count()) > 0);
    await shot(page, 'overlap-04-subject');

    // 평가를 바꾸면 그 학생의 글만 새 수준으로 다시 만든다
    const regen = await page.evaluate(() => {
      const st = SGB.store.state;
      for (const s of st.subjects) for (const no of SGB.store.students()) {
        const d = SGB.store.draft('subj', s.id, no);
        if (!d || d.src !== 'vary') continue;
        const item = s.items.find((i) => i.use !== false);
        const lv = SGB.store.levelOf(item.id, no);
        const next = lv === 0 ? 1 : 0;
        const was = d.t;
        SGB.store.setGrade(item.id, no, next);
        SGB.store.markStale(s.id, no);
        SGB.syncSubjectDrafts();
        const now = SGB.store.draft('subj', s.id, no);
        return { src: now.src, same: now.t === SGB.engine.subjectInfo(s, no).t, changed: now.t !== was };
      }
      return null;
    });
    check('평가를 바꾸면 그 글은 새 수준의 기준 문장으로 다시 만든다', !!regen && regen.src === 'rule' && regen.same && regen.changed, JSON.stringify(regen));
    await ctx.close();
  }

  // ── 2) 되돌리기 ────────────────────────────────────────────────────────
  {
    const { ctx, page } = await open();
    const before = await page.evaluate(numbers);
    const texts0 = await page.evaluate(() => JSON.stringify(SGB.store.state.drafts));
    await pressFix(page);
    await page.locator('.modal .btn', { hasText: '되돌리기' }).click();
    await page.waitForFunction(() => !document.querySelector('.modal'));
    await page.waitForTimeout(300);
    const undone = await page.evaluate(numbers);
    const texts1 = await page.evaluate(() => JSON.stringify(SGB.store.state.drafts));
    check('결과 창의 되돌리기: 바꾸기 전과 똑같아진다', undone.cells === before.cells && undone.same === before.same && texts0 === texts1, JSON.stringify(undone));
    await pressFix(page);
    await closeModal(page);
    check("화면에도 '방금 바꾼 글 되돌리기'가 있다", (await page.locator('.ov-sum .btn', { hasText: '되돌리기' }).count()) === 1);
    // 그 뒤에 직접 고친 글은 되돌리지 않는다
    const edited = await page.evaluate(() => {
      const st = SGB.store.state;
      for (const s of st.subjects) for (const no of SGB.store.students()) {
        const d = SGB.store.draft('subj', s.id, no);
        if (d && d.src === 'vary') { SGB.store.setDraft('subj', s.id, no, { t: d.t + ' 발표에서 자신의 경험을 예로 들어 설명함.', src: 'edit' }); return { sid: s.id, no }; }
      }
      return null;
    });
    const n = await page.evaluate(() => SGB.undoOverlap());
    const kept = await page.evaluate((e) => SGB.store.draft('subj', e.sid, e.no), edited);
    check('되돌릴 때 그 뒤에 직접 고친 글은 건드리지 않는다', n > 100 && kept.src === 'edit' && /자신의 경험을 예로 들어/.test(kept.t), `${n}개 되돌림`);
    await ctx.close();
  }

  // ── 3) 선생님이 손본 글은 남기고 다른 글을 바꾼다 ───────────────────────
  {
    const { ctx, page } = await open();
    const r = await page.evaluate(async () => {
      const a = SGB.audit();
      const g = a.same.find((x) => x.col.kind === 'subj' && x.nos.length >= 3);
      const key = g.col.id.split(':')[1];
      const keepNo = g.nos[g.nos.length - 1]; // 번호가 가장 뒤인 학생의 글을 '직접 고침'으로
      const d = SGB.store.draft('subj', key, keepNo);
      SGB.store.setDraft('subj', key, keepNo, { t: d.t, src: 'edit' });
      const text = d.t;
      await SGB.fixOverlap();
      const now = SGB.store.draft('subj', key, keepNo);
      const others = g.nos.filter((no) => no !== keepNo).map((no) => SGB.store.draft('subj', key, no));
      return { kept: now.t === text && now.src === 'edit', others: others.map((x) => x.src), same: others.filter((x) => x.t === text).length };
    });
    check('직접 고친 글은 그대로 두고 같은 글을 쓰던 다른 학생의 글을 바꾼다', r.kept && r.same === 0 && r.others.every((x) => x === 'vary'), JSON.stringify(r));
    await ctx.close();
  }

  // ── 3-2) 창체: 바꿔 쓴 예시 문장도 그 문장으로 알아본다(단추가 꺼져 보이지 않고, 누르면 빠진다) ──
  {
    const { ctx, page } = await open();
    const made = await page.evaluate(async () => {
      const store = SGB.store;
      const sen = SGB.bankFor('auto').groups[0].s[0];
      for (const no of [1, 2, 3, 4]) store.setDraft('act', 'auto', no, { t: sen, src: 'rule' });
      await SGB.fixOverlap();
      const texts = [1, 2, 3, 4].map((no) => store.draft('act', 'auto', no).t);
      store.state.ui.student = 3;
      store.state.ui.actArea = 'auto';
      return { sen, texts };
    });
    await closeModal(page);
    check('창체: 같은 예시 문장을 받은 네 명의 글이 서로 달라진다', new Set(made.texts).size === 4 && made.texts[0] === made.sen, made.texts.join(' / '));
    await go(page, 'activity');
    const on = await page.locator('.sent[aria-pressed="true"]').allInnerTexts();
    check('창체: 바꿔 쓴 문장이어도 그 예시 문장의 단추가 켜져 있다', on.some((x) => x.includes(made.sen)), `3번 글: ${made.texts[2]}`);
    await page.locator('.sent', { hasText: made.sen }).first().click();
    await page.waitForTimeout(200);
    const left = await page.evaluate(() => (SGB.store.draft('act', 'auto', 3) || { t: '' }).t);
    check('창체: 단추를 누르면 바꿔 쓴 문장이 빠진다', left === '', left);
    await ctx.close();
  }

  // ── 4) AI(가짜): 덜 달라진 글은 다시 받아, 한 번에 끝낸다 ─────────────────
  {
    const { ctx, page } = await open();
    await page.evaluate(fakeAi, 'improve');
    await go(page, 'check');
    const before = await page.evaluate(numbers);
    const said = await pressFix(page);
    await shot(page, 'overlap-05-ai-result');
    const ai = await page.evaluate(() => ({ calls: window.__ai.calls, retries: window.__ai.retries, tasks: [...window.__ai.tasks] }));
    check('AI에는 겹치는 글 바꿔 쓰기 지시문을 보낸다', ai.tasks.length === 1 && /겹치는 글을 서로 다른 글로 바꿔 쓰기/.test(ai.tasks[0]), ai.tasks.join(' | '));
    check("처음 받은 글이 덜 달라졌으면 '닮은 글'을 알려 주고 다시 받는다", ai.retries > 10, JSON.stringify({ calls: ai.calls, retries: ai.retries }));
    await closeModal(page);
    const after = await page.evaluate(numbers);
    check('AI로 한 번에: 똑같은 글·같은 문장이 남지 않는다', after.cells === 0 && after.same === 0, JSON.stringify(after));
    check('AI로 한 번에: 70% 이상 닮은 두 학생도 거의 남지 않는다', after.near <= before.near * 0.05, `${before.near} → ${after.near}`);
    check('결과 창: 모두 바꿨다고 알린다', /모두 바꿨습니다/.test(said.title) && /AI \d+개/.test(said.text), said.title);
    check('남은 것이 없으면 단추도 없다', (await fixBtn(page).count()) === 0);
    const over = await page.evaluate(() => SGB.audit().issues.filter((x) => x.kind === 'over').length);
    check('AI가 쓴 글이 글자 수 한도를 넘기지 않는다', over === 0, String(over));
    for (const v of ['subject', 'check']) await go(page, v);
    const back = await page.evaluate(numbers);
    check('AI로 바꾼 뒤 교과 화면에 다녀와도 그대로다', back.cells === 0 && back.near === after.near, JSON.stringify(back));
    await ctx.close();
  }

  // ── 5) AI(가짜)가 조금만 바꿀 때: 나아진 만큼만 넣고, 끝난 상태를 알린다 ─────
  {
    const { ctx, page } = await open();
    await page.evaluate(fakeAi, 'weak');
    await go(page, 'check');
    const before = await page.evaluate(numbers);
    const said = await pressFix(page);
    await closeModal(page);
    const after = await page.evaluate(numbers);
    check('조금만 바꾸는 AI: 그래도 글 전체가 똑같은 학생은 남지 않는다', after.same === 0 && after.cells <= 6, JSON.stringify(after));
    check('조금만 바꾸는 AI: 닮은 두 학생의 수가 늘지 않는다', after.near <= before.near, `${before.near} → ${after.near}`);
    check('결과 창: AI가 다시 써도 달라지지 않은 글이 남았다고 알린다', /AI가 다시 써도 더 달라지지 않은 글은 그대로 두었습니다/.test(said.text));
    const label = (await fixBtn(page).allInnerTexts()).join('');
    check("단추는 '한 번 더 바꿔 보기'로 바뀐다(같은 일을 되풀이하게 하지 않는다)", label === '한 번 더 바꿔 보기', label);
    check('화면: 더 달라지지 않을 수 있다고 알린다', /AI로 다시 썼지만 닮은 글이 남았습니다/.test(await page.locator('.ov-state').innerText()));
    await ctx.close();
  }

  // ── 6) AI(가짜)가 도중에 멈출 때: 받은 글은 두고 나머지는 규칙으로 ────────
  {
    const { ctx, page } = await open();
    await page.evaluate(fakeAi, 'quota');
    await go(page, 'check');
    const said = await pressFix(page);
    await shot(page, 'overlap-06-ai-stopped');
    check('AI가 멈추면: 까닭(크레딧)과 할 일을 결과 창에 보인다', /크레딧이 없어/.test(said.text) && /AI가 멈췄습니다/.test(said.text), said.text.slice(0, 80));
    check('AI가 멈추면: 남은 글은 규칙으로 바꾼다', /AI \d+개 · 규칙 \d+개/.test(said.text));
    await closeModal(page);
    const after = await page.evaluate(numbers);
    check('AI가 멈춰도 글 전체가 똑같은 학생은 남지 않는다', after.same === 0 && after.cells <= 4, JSON.stringify(after));
    const label = (await fixBtn(page).allInnerTexts()).join('');
    check("단추는 'AI로 다시 바꾸기'로 바뀐다", label === 'AI로 다시 바꾸기', label);
    await ctx.close();
  }

  check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  server.close();
  console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
