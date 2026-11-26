// 파일 읽기·AI 연결 점검(실제 AI 서비스 대신 가짜 응답을 돌려준다): node tests/e2e-io.cjs [--shots <폴더>]
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { serve } = require('./serve.cjs');

const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const root = path.join(__dirname, '..');
let failed = 0;
const check = (name, ok, extra) => { if (!ok) failed += 1; console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + String(extra).slice(0, 160) : ''}`); };
const json = (route, body, status, headers) => route.fulfill({ status: status || 200, contentType: 'application/json', headers: Object.assign({ 'access-control-allow-origin': '*' }, headers || {}), body: JSON.stringify(body) });

// 지시문을 읽고 그럴듯한 답을 만든다
function mockAnswer(prompt) {
  const task = (/\[작업\] (.+)/.exec(prompt) || [])[1] || '';
  const lines = prompt.split('\n');
  const inputLine = lines.find((l) => /^(\{|\[\{)/.test(l.trim()));
  if (/평가계획서/.test(task)) {
    return JSON.stringify({ labels: ['잘함', '보통', '노력 요함'], items: [
      { subject: '음악', unit: '1. 노래로 인사해요', area: '연주', codes: ['4음01-01'], standard: '', element: '바른 자세로 노래 부르기', method: '실기', period: '3월', levels: { 잘함: '바른 자세와 정확한 음정으로 노래를 부른다.', 보통: '바른 자세로 노래를 부른다.', 노력요함: '도움을 받아 노래를 부른다.' } },
    ] });
  }
  if (/단계 기준 문장/.test(task)) {
    const n = ((/\[단계\] (.+?) \(/.exec(prompt) || [])[1] || '').split(' > ').length;
    const out = {};
    for (const it of JSON.parse(inputLine)) out[it.id] = Array.from({ length: n }, (_, i) => `AI가 쓴 ${i + 1}단계 기준 문장임.`);
    return JSON.stringify(out);
  }
  const input = JSON.parse(inputLine);
  const out = {};
  if (/학생마다 다른 문장으로 다듬기/.test(task)) {
    // 묶음마다 '개수'만큼 서로 다른 글
    // (번호만 다른 글은 '거의 같은 문장'으로 걸러지므로 낱말도 다르게 만든다)
    const word = (n, k) => Array.from({ length: 7 }, (_, i) => String.fromCharCode(0xac00 + ((n * 7919 + k * 613 + i * 104729) % 11172))).join('');
    for (const id in input) out[id] = Array.from({ length: input[id].개수 }, () => { const n = (globalThis.__n = (globalThis.__n || 0) + 1); return `${word(n, 1)} ${n}번째로 다듬은 문장임. ${input[id].과목} 글을 ${word(n, 2)} 표현으로 고쳐 씀.`; });
    return JSON.stringify(out);
  }
  if (/행동특성/.test(task)) { for (const no in input) out[no] = `친구를 배려하는 마음이 깊음. ${input[no].기본문장}`; return JSON.stringify(out); }
  for (const no in input) { out[no] = {}; for (const k in input[no]) out[no][k] = '다듬은 문장임. ' + input[no][k]; }
  return '```json\n' + JSON.stringify(out) + '\n```';
}

(async () => {
  const { server, url } = await serve(path.join(root, 'dist'));
  const base = url + '/index.html';
  const browser = await chromium.launch();
  const newPage = async (opts) => {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 1320, height: 900 }, locale: 'ko-KR' }, opts));
    const page = await ctx.newPage();
    page.errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
    page.on('pageerror', (e) => page.errors.push('pageerror: ' + e.message));
    return page;
  };
  // 처음 열면 입장 화면이 뜬다: 초등 3학년(예시 자료)으로 들어간다
  const gotoApp = async (page, where) => {
    await page.goto(where);
    await page.waitForFunction(() => window.SGB && SGB.app && SGB.app.view);
    if (await page.evaluate(() => SGB.app.view === 'gate')) { await page.locator('.gate-grade[data-school="elem"][data-grade="3"]').click(); await page.waitForSelector('.nav-item'); }
  };
  const shot = async (page, name) => { if (shotsDir) { fs.mkdirSync(shotsDir, { recursive: true }); await page.waitForTimeout(350); await page.screenshot({ path: path.join(shotsDir, name + '.png') }); } };

  // ── 1. 평가계획서 올리기 ────────────────────────────────────────────
  {
    const page = await newPage();
    await gotoApp(page, base);
    await page.waitForSelector('#drop');
    await page.setInputFiles('#drop input[type=file]', path.join(root, 'tests/fixtures/plan-table.pdf'));
    await page.waitForSelector('.modal .check', { timeout: 30000 });
    check('PDF 평가계획서를 읽어 확인 창이 뜬다', (await page.locator('.modal .check').count()) >= 6);
    await shot(page, '40-import-review');
    await page.locator('.modal-foot .btn.primary').click();
    await page.waitForSelector('.subject-card');
    const s1 = await page.evaluate(() => ({ subjects: SGB.store.state.subjects.map((s) => s.name), n: SGB.store.items().length, demo: SGB.store.state.meta.demo, labels: SGB.store.state.scale.labels, first: SGB.store.state.subjects[0].items[0], all: SGB.store.items() }));
    check('과목과 평가 항목이 채워진다', s1.subjects.join(',') === '국어,수학,사회,과학' && s1.n === 6, `${s1.subjects.join(',')} / ${s1.n}개`);
    check('예시 자료는 지워진다', s1.demo === false);
    check('4단계 기준이 그대로 들어온다', s1.labels.length === 4 && s1.all.every((it) => it.levels.length === 4 && it.levels.every(Boolean)), s1.first.levels[0]);
    // 명사형 종결: 마지막 글자의 받침이 ㅁ(또는 ㄻ)
    const nominal = (t) => { const m = /([가-힣])[.]$/.exec(t); return !!m && [16, 10].includes((m[1].charCodeAt(0) - 0xac00) % 28); };
    const notNominal = s1.all.flatMap((it) => it.levels).filter((t) => !nominal(t));
    check('기준 문장이 명사형으로 바뀐다', notNominal.length === 0, notNominal[0] || s1.first.levels[0]);
    check('성취기준 코드가 붙는다', s1.first.stds[0].code === '4국05-04' && s1.all.every((it) => it.stds.length === 1));
    // 두 쪽에 걸친 표, 줄이 바뀐 자리의 띄어쓰기
    const math = s1.all.find((it) => it.stds[0].code === '4수01-04');
    const soc = s1.all.find((it) => it.stds[0].code === '4사01-02');
    check('줄이 바뀐 자리의 띄어쓰기를 바로잡는다', math.element === '곱셈의 계산 원리를 이해하고 계산하기' && soc.element === '우리가 사는 곳을 더 살기 좋게 만드는 방안 제안하기' && math.levels[0] === '곱셈의 계산 원리를 설명하고 여러 가지 방법으로 정확하게 계산함.', `${math.element} / ${soc.element} / ${math.levels[0]}`);
    await shot(page, '41-import-applied');
    // 적용한 바로 그 자리에서 전체 학생 초안을 한 번에(평가 입력 전이므로 기본 단계로 쓰고 표시한다)
    check('적용한 뒤 다음 할 일을 보여 준다', (await page.locator('.notice.next .btn', { hasText: '전체 학생 초안 바로 만들기' }).count()) === 1);
    await page.locator('.notice.next .btn', { hasText: '전체 학생 초안 바로 만들기' }).click();
    await page.waitForSelector('.drow');
    const one = await page.evaluate(() => {
      const st = SGB.store.state;
      const nos = SGB.store.students();
      let have = 0;
      let assumed = 0;
      for (const sub of st.subjects) for (const no of nos) { const d = SGB.store.draft('subj', sub.id, no); if (d && d.t) have += 1; if (SGB.engine.assumed(sub, no)) assumed += 1; }
      return { have, assumed, cells: nos.length * st.subjects.length, view: SGB.app.view };
    });
    check('평가계획서만 올리고도 단추 한 번으로 전체 학생·전체 과목 초안이 나온다', one.view === 'subject' && one.have === one.cells && one.cells >= 80, `${one.have}/${one.cells}`);
    check("평가 입력 전의 초안에는 모두 '미평가' 표시가 붙는다", one.assumed === one.cells && (await page.locator('.drow .tag.warn', { hasText: '미평가' }).count()) === 4, `${one.assumed}/${one.cells}`);

    // 실제 학교 평가계획서(저장소에는 넣지 않는다. samples/ 폴더에 있을 때만 확인)
    const real = path.join(root, 'samples/real-boksa-3-1.pdf');
    if (fs.existsSync(real)) {
      await page.click('.nav-item[data-v="start"]');
      await page.setInputFiles('#drop input[type=file]', real);
      await page.waitForSelector('.modal .check', { timeout: 30000 });
      check('(선택) 실제 계획서 PDF도 읽는다', (await page.locator('.modal .check').count()) > 20);
      await page.keyboard.press('Escape');
    }

    // 한글(HWPX) 가로형 표 + 상중하
    await page.click('.nav-item[data-v="start"]');
    await page.setInputFiles('#drop input[type=file]', path.join(root, 'tests/fixtures/plan-horizontal.hwpx'));
    await page.waitForSelector('.modal .check');
    await page.locator('.modal-foot .btn.primary').click();
    await page.waitForSelector('.subject-card');
    const s2 = await page.evaluate(() => ({ labels: SGB.store.state.scale.labels.join(''), math: SGB.store.state.subjects.find((s) => s.name === '수학').items.length, meta: SGB.store.state.meta, ok: SGB.store.items().every((i) => i.levels.length === 3) }));
    check('한글(HWPX) 가로형 표를 읽어 덧붙인다', s2.math === 4, `수학 ${s2.math}개`);
    check('문서의 단계(상·중·하)에 맞춘다', s2.labels === '상중하' && s2.ok);
    check('학급 설정을 문서에 맞춘다', s2.meta.grade === 4 && s2.meta.semester === 2);

    // 한 칸 안에 단계가 적힌 표 두 개를 한꺼번에
    await page.click('.nav-item[data-v="start"]');
    await page.setInputFiles('#drop input[type=file]', [path.join(root, 'tests/fixtures/plan-inline.hwpx')]);
    await page.waitForSelector('.modal .check');
    check('한 칸에 적힌 단계 기준을 읽는다', (await page.locator('.modal .tag.good').count()) === 3);
    await page.keyboard.press('Escape');

    // 평가 항목이 없는 한글(HWP) 문서
    await page.setInputFiles('#drop input[type=file]', path.join(root, 'tests/fixtures/table.hwp'));
    await page.waitForSelector('.modal .empty');
    check('한글(HWP) 문서를 읽고, 항목이 없으면 알려 준다', true);
    await page.keyboard.press('Escape');
    check('파일 읽기 중 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 1-1. 여러 쪽에 걸친 평가계획서: 첫 쪽만이 아니라 모든 쪽을 읽는다 ──────
  {
    const page = await newPage();
    await gotoApp(page, base);
    await page.waitForSelector('#drop');
    const open = async (name) => {
      await page.setInputFiles('#drop input[type=file]', path.join(root, 'tests/fixtures', name));
      await page.waitForSelector('.modal .check', { timeout: 30000 });
    };
    // a: 머리글이 첫 쪽에만 / c: 칸이 쪽 경계에서 나뉨 / d: 과목마다 쪽을 바꿈 — 모두 6쪽, 항목 12개(국어 4·사회 2·수학 4·과학 2)
    for (const name of ['plan-multipage-a.pdf', 'plan-multipage-c.pdf', 'plan-multipage-d.pdf']) {
      await open(name);
      const n = await page.locator('.modal .check .tag.good').count(); // 단계 기준 2개 이상을 읽은 항목
      const lead = await page.locator('.modal-head p').first().textContent();
      check(`여러 쪽 계획서의 모든 쪽을 읽는다(${name})`, n === 12 && /12개 · 6쪽 중 6쪽에서 읽음/.test(lead), `${n}개 / ${lead}`);
      check(`놓친 쪽 경고가 없다(${name})`, (await page.locator('.modal .notice.warn').count()) === 0);
      if (name === 'plan-multipage-a.pdf') {
        await shot(page, '45-import-multipage');
        await page.locator('.modal-foot .btn.primary').click();
        await page.waitForSelector('.subject-card');
        const st = await page.evaluate(() => ({ subs: SGB.store.state.subjects.map((s) => `${s.name}:${s.items.length}`).join(' '), all: SGB.store.items() }));
        check('쪽을 넘어 읽은 항목이 과목별로 들어간다', st.subs === '국어:4 사회:2 수학:4 과학:2', st.subs);
        check('마지막 쪽 항목까지 단계 기준 4개와 성취기준 코드가 있다', st.all.length === 12 && st.all.every((it) => it.levels.length === 4 && it.levels.every(Boolean) && it.stds.length >= 1 && it.stds[0].code), `${st.all.length}개`);
        await page.click('.nav-item[data-v="start"]');
      } else {
        await page.keyboard.press('Escape');
      }
    }

    // 표가 아닌 글로 적힌 성취기준 쪽(3쪽)과 글자가 없는 쪽(4쪽)은 읽지 못했다고 알린다
    await open('plan-multipage-gap.pdf');
    const lead2 = await page.locator('.modal-head p').first().textContent();
    const warn = await page.locator('.modal .notice.warn').allTextContents();
    const info = await page.locator('.modal .notice', { hasText: '읽을 글자가 없었습니다' }).allTextContents();
    check('읽은 쪽 수를 알린다', /4개 · 4쪽 중 2쪽에서 읽음/.test(lead2), lead2);
    check('항목으로 읽지 못한 쪽(3쪽)을 알린다', warn.length === 1 && /3쪽에 성취기준이 적혀 있는데/.test(warn[0]) && /AI로 다시 읽기/.test(warn[0]), warn.join(' | '));
    check('글자가 없는 쪽(4쪽)을 알린다', info.length === 1 && /4쪽에서는 읽을 글자가 없었습니다/.test(info[0]), info.join(' | '));
    await shot(page, '46-import-gap');
    await page.keyboard.press('Escape');
    check('여러 쪽 읽기 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 1-2. 파일을 직접 연 경우(file://)의 PDF 읽기 ─────────────────────
  {
    const page = await newPage();
    await gotoApp(page, 'file://' + path.join(root, 'dist/index.html'));
    await page.waitForSelector('#drop');
    await page.waitForFunction(() => !!(window.SGB_STD && window.SGB_STD.elem));
    const read = (rel) => page.evaluate(async (arr) => {
      const res = await SGB.parse.bytes(new Uint8Array(arr), 'x.pdf', { vocab: SGB.data.vocab() });
      return SGB.parse.toText(res.blocks, 600);
    }, Array.from(fs.readFileSync(path.join(root, rel))));
    const t1 = await read('tests/fixtures/legacy-cmap.pdf');
    check('글자표를 넣지 않은 옛 방식 PDF를 읽는다(file://)', /성취기준 평가 계획/.test(t1), t1);
    const t2 = await read('tests/fixtures/plan-table.pdf');
    check('파일을 직접 열어도 PDF 표를 읽는다(file://)', /감각적 표현을 살려 시 낭송하기/.test(t2), t2.replace(/\s+/g, ' ').slice(0, 80));
    check('file:// 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 2. AI 연결(가짜 응답) ───────────────────────────────────────────
  {
    const page = await newPage();
    const seen = [];
    let fail429 = 1;
    await page.route('https://openrouter.ai/api/v1/models', (r) => json(r, { data: [
      { id: 'paid/model-x', name: 'Paid X', created: 30, pricing: { prompt: '0.000002', completion: '0.000004' }, architecture: { modality: 'text->text' } },
      { id: 'google/gemma-4-31b-it:free', name: 'Gemma 4 31B (free)', created: 20, pricing: { prompt: '0', completion: '0' }, architecture: { modality: 'text+image->text' } },
      { id: 'openrouter/free', name: 'Free Models Router', created: 10, pricing: { prompt: '0', completion: '0' }, architecture: { modality: 'text->text' } },
    ] }));
    await page.route('https://openrouter.ai/api/v1/key', (r) => json(r, { data: { is_free_tier: true, free_model_daily_requests: { used: 3, limit: 50, remaining: 47 } } }));
    await page.route('**/chat/completions', async (r) => {
      const req = r.request();
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = JSON.parse(req.postData());
      seen.push({ url: req.url(), headers: req.headers(), body });
      if (fail429 > 0) { fail429 -= 1; return json(r, { error: { message: 'Rate limit exceeded' } }, 429, { 'retry-after': '1' }); }
      return json(r, { choices: [{ message: { role: 'assistant', content: mockAnswer(body.messages[1].content) } }] });
    });
    await gotoApp(page, base);
    await page.waitForSelector('.pill-btn');
    await page.locator('.pill-btn').click();
    await page.locator('.modal .prov', { hasText: 'OpenRouter' }).click();
    await page.locator('.modal input[type=password]').fill('sk-or-v1-test');
    await page.locator('.modal .btn.primary', { hasText: '연결' }).last().click();
    await page.waitForFunction(() => SGB.ai.connected());
    const c1 = await page.evaluate(() => ({ model: SGB.ai.cfg.model, label: SGB.ai.label(), stored: !!localStorage.getItem('sgb.ai.v1') }));
    check('OpenRouter 키로 연결하고 무료 모델을 고른다', c1.model === 'openrouter/free', c1.label);
    check('연결 정보는 이 브라우저 저장소에 둔다', c1.stored);
    await page.waitForFunction(() => /47회/.test(document.querySelector('.modal').textContent));
    check('오늘 남은 무료 요청 수를 보여 준다', true);
    await shot(page, '42-ai-connected');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { for (const p of SGB.ai.PROVIDERS) p.gap = 0; SGB.sleep = () => Promise.resolve(); });

    // 교과: 전체 AI 다듬기 (첫 요청은 429 → 다시 시도)
    await page.click('.nav-item[data-v="subject"]');
    await page.getByText('전체 AI 다듬기').click();
    await page.waitForSelector('.modal-foot .btn.primary', { timeout: 60000 }); // 끝나면 결과와 함께 '닫기'가 뜬다
    const doneText = await page.locator('.modal-body').textContent();
    await page.locator('.modal-foot .btn.primary').click();
    const d1 = await page.evaluate(() => { const s = SGB.store.state.subjects[0]; const d = SGB.store.draft('subj', s.id, 5); return d; });
    check('AI가 다듬은 초안이 들어온다', d1 && /\d+번째로 다듬은 문장임\. /.test(d1.t) && d1.src === 'ai', d1 && d1.t);
    check('한도 오류(429) 뒤 다시 시도한다', fail429 === 0 && seen.length >= 3, `요청 ${seen.length}번`);
    // 전체 학생 × 전체 과목(평가하지 않은 24번 과학 포함)을 다듬고, 같은 과목에서 같은 문장이 없어야 한다
    const pol = await page.evaluate(() => {
      const st = SGB.store.state;
      let ai = 0;
      let shared = 0;
      for (const s of st.subjects) {
        const seenS = new Set();
        for (const no of SGB.store.students()) {
          const d = SGB.store.draft('subj', s.id, no);
          if (d && d.src === 'ai') ai += 1;
          for (const x of new Set(SGB.polish.sentencesOf((d && d.t) || ''))) { if (seenS.has(x)) shared += 1; seenS.add(x); }
        }
      }
      return { ai, shared, cells: SGB.store.students().length * st.subjects.length };
    });
    check('전체 학생·전체 과목을 한 번에 다듬는다', pol.ai === pol.cells && pol.cells === 96 && /96개를 학생마다 다른 문장으로/.test(doneText), `${pol.ai}/${pol.cells} · ${doneText}`);
    check('같은 과목 학생끼리 같은 문장이 없다', pol.shared === 0, `겹친 문장 ${pol.shared}개`);
    const inputs = seen.map((q) => { const l = q.body.messages[1].content.split('\n'); return JSON.parse(l[l.indexOf('[입력]') + 1]); });
    check('학생 번호는 보내지 않는다(묶음과 개수만)', inputs.every((inp) => Object.keys(inp).every((k) => /^g\d+$/.test(k)) && Object.values(inp).every((r) => r.개수 >= 1 && typeof r.초안 === 'string')));
    check('수준별 표현과 겹침 금지 지시를 보낸다', /· 매우 잘함: /.test(seen[1].body.messages[1].content) && /똑같은 문장이 있으면 안 됩니다/.test(seen[1].body.messages[1].content) && seen[1].body.temperature === 0.9);
    const first = seen[1];
    check('요청 모양(OpenAI 호환)', first.url === 'https://openrouter.ai/api/v1/chat/completions' && first.headers.authorization === 'Bearer sk-or-v1-test' && first.body.model === 'openrouter/free' && first.body.messages[0].role === 'system');
    const sent = first.body.messages[1].content;
    check('학급 정보는 학년·학기만 보낸다', /초등학교 3학년 1학기/.test(sent) && !/2반/.test(sent));
    await shot(page, '43-ai-polished');

    // 행발: AI로 쓰기
    await page.click('.nav-item[data-v="behavior"]');
    await page.locator('.stu[data-no="1"]').click();
    await page.getByText('AI로 쓰기', { exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 30000 });
    const b1 = await page.evaluate(() => SGB.store.draft('beh', null, 1));
    check('행발 AI 초안', b1 && /^친구를 배려하는 마음이 깊음\./.test(b1.t) && b1.src === 'ai', b1 && b1.t);

    // 평가 설정: AI로 기준 문장 쓰기
    await page.click('.nav-item[data-v="assess"]');
    await page.locator('.subject-card').first().locator('.btn.icon').click();
    await page.locator('.menu button', { hasText: 'AI로 기준 문장 쓰기' }).click();
    await page.locator('.modal-foot .btn.primary').click();
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 30000 });
    const r1 = await page.evaluate(() => SGB.store.state.subjects[0].items[0]);
    check('AI가 쓴 단계별 기준 문장', r1.levels[0] === 'AI가 쓴 1단계 기준 문장임.' && r1.auto === false, r1.levels[0]);

    // 평가계획서: AI로 다시 읽기
    await page.click('.nav-item[data-v="start"]');
    await page.setInputFiles('#drop input[type=file]', path.join(root, 'tests/fixtures/plan-inline.hwpx'));
    await page.waitForSelector('.modal .check');
    await page.locator('.modal-foot .btn', { hasText: 'AI로 다시 읽기' }).click();
    await page.waitForSelector('.modal-foot .btn', { hasText: '보내고 다시 읽기' });
    const sentBefore = seen.length;
    check('문서를 AI로 보내기 전에 묻는다', (await page.locator('.modal-back').count()) === 2 && seen.length === sentBefore);
    await page.keyboard.press('Escape');
    check('Esc는 맨 위 창만 닫는다', (await page.locator('.modal-back').count()) === 1 && (await page.locator('.modal .check').count()) > 0);
    await page.locator('.modal-foot .btn', { hasText: 'AI로 다시 읽기' }).click();
    await page.locator('.modal-foot .btn', { hasText: '보내고 다시 읽기' }).click();
    await page.waitForFunction(() => /음악/.test((document.querySelector('.modal') || {}).textContent || ''), null, { timeout: 30000 });
    check('AI로 평가계획서를 다시 읽는다', true);
    await page.keyboard.press('Escape');

    // 여러 쪽 문서는 모든 쪽을 쪽 표시와 함께 AI로 보낸다(첫 쪽만 보내지 않는다)
    await page.click('.nav-item[data-v="start"]');
    await page.setInputFiles('#drop input[type=file]', path.join(root, 'tests/fixtures/plan-multipage-a.pdf'));
    await page.waitForSelector('.modal .check', { timeout: 30000 });
    const sentMp = seen.length;
    await page.locator('.modal-foot .btn', { hasText: 'AI로 다시 읽기' }).click();
    await page.locator('.modal-foot .btn', { hasText: '보내고 다시 읽기' }).click();
    await page.waitForFunction(() => /음악/.test((document.querySelector('.modal') || {}).textContent || ''), null, { timeout: 30000 });
    const prompts = seen.slice(sentMp).map((q) => q.body.messages[1].content).join('\n');
    check('여러 쪽 문서를 AI로 읽을 때 모든 쪽을 보낸다', /── 1쪽 ──/.test(prompts) && /── 6쪽 ──/.test(prompts) && /수학|과학/.test(prompts), `${seen.length - sentMp}번 요청, ${prompts.length}자`);
    await page.keyboard.press('Escape');
    check('AI 흐름 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 3. 서비스별 요청 모양 ───────────────────────────────────────────
  {
    const page = await newPage();
    const cap = {};
    await page.route('https://generativelanguage.googleapis.com/**', async (r) => {
      const req = r.request();
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      if (/\/models\?/.test(req.url())) return json(r, { models: [
        { name: 'models/gemini-embedding-001', displayName: 'Embedding', supportedGenerationMethods: ['embedContent'] },
        { name: 'models/gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash Lite', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-3.5-flash', displayName: 'Gemini 3.5 Flash', supportedGenerationMethods: ['generateContent'] },
      ] });
      cap.gemini = { url: req.url(), headers: req.headers(), body: JSON.parse(req.postData()) };
      return json(r, { candidates: [{ content: { parts: [{ text: mockAnswer(cap.gemini.body.contents[0].parts[0].text) }] } }] });
    });
    await page.route('https://api.anthropic.com/**', async (r) => {
      const req = r.request();
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      if (/\/models/.test(req.url())) return json(r, { data: [{ id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' }, { id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' }] });
      cap.anthropic = { url: req.url(), headers: req.headers(), body: JSON.parse(req.postData()) };
      return json(r, { content: [{ type: 'text', text: mockAnswer(cap.anthropic.body.messages[0].content) }], stop_reason: 'end_turn' });
    });
    await page.route('https://api.openai.com/**', async (r) => {
      const req = r.request();
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      if (/\/models/.test(req.url())) return json(r, { data: [{ id: 'text-embedding-3-large', created: 5 }, { id: 'gpt-6-sol', created: 4 }, { id: 'gpt-6-mini', created: 3 }] });
      cap.openai = { url: req.url(), headers: req.headers(), body: JSON.parse(req.postData()) };
      return json(r, { choices: [{ message: { content: mockAnswer(cap.openai.body.messages[1].content) } }] });
    });
    await gotoApp(page, base);
    await page.waitForSelector('.pill-btn');
    const connect = async (name, key) => {
      await page.locator('.pill-btn').click();
      await page.locator('.modal .prov', { hasText: name }).click();
      await page.locator('.modal input[type=password]').fill(key);
      await page.locator('.modal .btn.primary', { hasText: '연결' }).last().click();
      await page.waitForFunction((k) => SGB.ai.connected() && Object.values(SGB.ai.cfg.keys).includes(k), key);
      await page.keyboard.press('Escape');
      await page.evaluate(() => { for (const p of SGB.ai.PROVIDERS) p.gap = 0; });
    };
    const polishOne = async () => {
      await page.click('.nav-item[data-v="subject"]');
      await page.locator('.card .btn', { hasText: 'AI 다듬기' }).first().click();
      await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 30000 });
      return page.evaluate(() => { const s = SGB.store.state.subjects[0]; return SGB.store.draft('subj', s.id, SGB.store.state.ui.student); });
    };

    await connect('Google Gemini', 'AIza-test');
    check('Gemini: 쓸 만한 모델을 고른다', (await page.evaluate(() => SGB.ai.cfg.model)) === 'gemini-3.5-flash');
    let d = await polishOne();
    check('Gemini: 요청 모양', cap.gemini && /models\/gemini-3\.5-flash:generateContent$/.test(cap.gemini.url) && cap.gemini.headers['x-goog-api-key'] === 'AIza-test' && !!cap.gemini.body.systemInstruction && /다듬은 문장임/.test(d.t), cap.gemini && cap.gemini.url);

    await connect('Claude (Anthropic)', 'sk-ant-test');
    check('Claude: 쓸 만한 모델을 고른다', (await page.evaluate(() => SGB.ai.cfg.model)) === 'claude-sonnet-5-5');
    d = await polishOne();
    const ah = cap.anthropic && cap.anthropic.headers;
    check('Claude: 요청 모양', ah && ah['x-api-key'] === 'sk-ant-test' && ah['anthropic-version'] === '2023-06-01' && ah['anthropic-dangerous-direct-browser-access'] === 'true' && cap.anthropic.body.max_tokens > 0 && typeof cap.anthropic.body.system === 'string' && /다듬은 문장임/.test(d.t));

    await connect('ChatGPT (OpenAI)', 'sk-openai-test');
    check('OpenAI: 쓸 만한 모델을 고른다', (await page.evaluate(() => SGB.ai.cfg.model)) === 'gpt-6-mini');
    d = await polishOne();
    check('OpenAI: 요청 모양', cap.openai && cap.openai.headers.authorization === 'Bearer sk-openai-test' && !('temperature' in cap.openai.body) && /다듬은 문장임/.test(d.t));
    check('서비스별 연결 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 4. OpenRouter 브라우저로 연결(OAuth PKCE) ──────────────────────
  {
    const page = await newPage();
    let authUrl = null;
    let exchange = null;
    await page.route('https://openrouter.ai/auth?**', (r) => { authUrl = new URL(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/html', body: '<title>mock auth</title>ok' }); });
    await page.route('https://openrouter.ai/api/v1/models', (r) => json(r, { data: [{ id: 'openrouter/free', name: 'Free Models Router', pricing: { prompt: '0', completion: '0' } }] }));
    await page.route('https://openrouter.ai/api/v1/key', (r) => json(r, { data: {} }));
    await page.route('https://openrouter.ai/api/v1/auth/keys', (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      exchange = JSON.parse(r.request().postData());
      return json(r, { key: 'sk-or-v1-from-oauth' });
    });
    await gotoApp(page, base);
    await page.waitForSelector('.pill-btn');
    await page.locator('.pill-btn').click();
    await page.locator('.modal .prov', { hasText: 'OpenRouter' }).click();
    await page.locator('.modal .btn.primary', { hasText: '브라우저로 연결' }).click();
    await page.waitForURL(/openrouter\.ai\/auth/);
    const q = authUrl.searchParams;
    check('연결 화면으로 이동한다', q.get('code_challenge_method') === 'S256' && q.get('code_challenge').length >= 43 && q.get('callback_url') === base && !!q.get('state'), authUrl.search.slice(0, 120));
    await page.goto(base + '?code=test-code&state=' + q.get('state'));
    await page.waitForFunction(() => window.SGB && SGB.ai.connected(), null, { timeout: 15000 });
    const o = await page.evaluate(() => ({ key: SGB.ai.cfg.keys.openrouter, model: SGB.ai.cfg.model, search: location.search }));
    check('돌아와서 키로 바꾼다', o.key === 'sk-or-v1-from-oauth' && o.model === 'openrouter/free' && exchange.code === 'test-code' && exchange.code_verifier.length >= 43 && exchange.code_challenge_method === 'S256');
    check('주소에서 code를 지운다', o.search === '');
    await page.context().close();
  }

  // ── 5. Claude 아티팩트 환경 흉내 ───────────────────────────────────
  {
    const art = fs.readFileSync(path.join(root, 'dist/artifact.html'), 'utf8');
    const fake = `<script>window.__saved=[];window.claude={use:async(n)=>n==='sample'?(async(input)=>({text:window.__mock(input),truncated:false})):n==='downloads'?{save:async(r)=>{window.__saved.push(r.filename);return{status:'saved'}}}:null};</script>`;
    fs.writeFileSync(path.join(root, 'dist/_artifact-test.html'), `<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>${fake}${art}</body></html>`);
    const page = await newPage();
    await page.addInitScript(`window.__mock = ${mockAnswer.toString()}`);
    await gotoApp(page, url + '/_artifact-test.html');
    await page.waitForSelector('.pill-btn');
    check('아티팩트: 화면이 뜬다', await page.evaluate(() => SGB.env.artifact) === true);
    await page.locator('.pill-btn').click();
    check('아티팩트: Claude(이 페이지)가 보인다', (await page.locator('.modal .prov', { hasText: 'Claude (이 페이지)' }).count()) === 1);
    await page.locator('.modal .btn.primary', { hasText: '이 계정의 Claude 쓰기' }).click();
    await page.waitForFunction(() => SGB.ai.connected());
    await shot(page, '44-artifact-ai');
    await page.keyboard.press('Escape');
    await page.click('.nav-item[data-v="subject"]');
    await page.locator('.card .btn', { hasText: 'AI 다듬기' }).first().click();
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 30000 });
    const d = await page.evaluate(() => { const s = SGB.store.state.subjects[0]; return SGB.store.draft('subj', s.id, SGB.store.state.ui.student); });
    check('아티팩트: Claude로 다듬는다', d && /다듬은 문장임/.test(d.t), d && d.t);
    await page.click('.nav-item[data-v="export"]');
    await page.locator('.btn', { hasText: '엑셀 저장' }).click();
    await page.waitForFunction(() => window.__saved.length === 1);
    check('아티팩트: 저장 기능으로 엑셀 파일을 넘긴다', /\.xlsx$/.test(await page.evaluate(() => window.__saved[0])));
    check('아티팩트: 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
    fs.unlinkSync(path.join(root, 'dist/_artifact-test.html'));
  }

  await browser.close();
  server.close();
  console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
