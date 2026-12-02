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
  if (!/\[작업\]/.test(prompt)) return '연결됨'; // 연결할 때 글이 오는지 받아 보는 짧은 요청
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
  // AI 연결 화면에서 서비스 카드를 골라 키를 붙여넣고 연결한다(옛 창 대신 카드 화면)
  const aiCardOf = (page, title) => page.locator('.ai-card').filter({ has: page.locator('h2', { hasText: title }) });
  const openAi = async (page) => { await page.locator('.pill-btn').click(); await page.waitForSelector('.ai-panel .ai-card'); };
  const connectViaUi = async (page, title, key) => {
    await openAi(page);
    const card = aiCardOf(page, title);
    await card.locator('input[type=password]').first().fill(key);
    await card.getByRole('button', { name: /^(다시 )?연결$/ }).click();
  };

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

  // ── 1-1b. 한글이 만든 PDF: 띄어쓰기가 공백 글자로 남고, 표의 칸이 쪽을 넘어 나뉜다 ──
  //  (줄 끝 공백 글자·낱말 중간 줄바꿈·쉼표 뒤 줄바꿈·쪽 끝에서 갈라진 칸을 원문 그대로 읽어야 한다)
  {
    const { EXPECT, LABELS } = require('./hangul-plan.cjs');
    const page = await newPage();
    await gotoApp(page, base);
    await page.waitForSelector('#drop');
    const arr = Array.from(fs.readFileSync(path.join(root, 'tests/fixtures/plan-hangul-split.pdf')));
    const got = await page.evaluate(async (bytes) => {
      const f = new File([new Uint8Array(bytes)], 'plan-hangul-split.pdf');
      const r = await SGB.readPlans([f]);
      const d = r.docs[0] || {};
      return { count: r.count, pageCount: d.pageCount, items: r.subjects.flatMap((s) => s.items.map((it) => Object.assign({ subject: s.name }, it))), cov: d.cov && { total: d.cov.total, read: d.cov.read, missed: d.cov.missed, blank: d.cov.blank } };
    }, arr);
    check('한글식 PDF: 항목 수가 맞다(갈라진 칸이 항목으로 늘지 않는다)', got.count === EXPECT.length && got.items.length === EXPECT.length, `${got.count}개`);
    const wrong = [];
    EXPECT.forEach((want, i) => {
      const it = got.items[i] || {};
      for (const k of ['subject', 'unit', 'stdRaw', 'element', 'method', 'period']) if (it[k] !== want[k]) wrong.push(`${want.subject}.${k}: ${JSON.stringify(it[k])} ≠ ${JSON.stringify(want[k])}`);
      for (const l of LABELS) if ((it.levels || {})[l] !== want.levels[l]) wrong.push(`${want.subject}.${l}: ${JSON.stringify((it.levels || {})[l])} ≠ ${JSON.stringify(want.levels[l])}`);
    });
    check('한글식 PDF: 모든 칸이 원문과 글자 하나 다르지 않게 읽힌다(띄어쓰기 포함)', wrong.length === 0, wrong.slice(0, 3).join(' | '));
    const by = (name) => got.items.find((it) => it.subject === name) || {};
    check('한글식 PDF: 쉼표 뒤에서 줄이 바뀐 평가방법에 공백이 남는다', by('국어').method === '서술형 평가, 협력적 문제해결력 평가', by('국어').method);
    check('한글식 PDF: 쪽 끝에서 낱말 경계로 갈라진 단계 기준을 띄워 잇는다', /제시할 수 있다\.$/.test(by('사회').levels && by('사회').levels['매우 잘함']), JSON.stringify(by('사회').levels));
    check('한글식 PDF: 쪽 끝에서 낱말 중간으로 갈라진 평가 요소·성취기준을 붙여 잇는다', /생동감 있게/.test(by('미술').element || '') && /활용할 수 있다\./.test(by('미술').stdRaw || ''), by('미술').element);
    check('한글식 PDF: 갈라진 칸에 든 성취기준 코드도 읽는다', (by('미술').stds || []).map((x) => x.code).join() === '4미02-01,4미01-02', JSON.stringify(by('미술').stds));
    check('한글식 PDF: 석 장을 모두 읽고 놓친 쪽이 없다', got.pageCount === 3 && !!got.cov && got.cov.read.join() === '1,2,3' && got.cov.missed.length === 0, JSON.stringify([got.pageCount, got.cov]));
    check('한글식 PDF 읽기 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 1-1c. 입장 화면의 사전 준비물과 실습 자료, 학생 자료 한꺼번에 넣기 ─────────────
  {
    const fflate = require('../vendor/fflate.min.js');
    const page = await newPage();
    await gotoApp(page, base);
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.evaluate(() => { SGB.app.gateOpen = true; SGB.app.go('gate'); });
    await page.waitForSelector('.gate-prep');
    const prep = await page.evaluate(() => ({ items: document.querySelectorAll('.prep-list li').length, links: [...document.querySelectorAll('.prep-dl a')].map((a) => a.getAttribute('href')) }));
    check('입장 화면: 사전 준비물 칸(6가지)', prep.items === 6, JSON.stringify(prep));
    check('입장 화면: 실습 자료 3묶음이 사이트에 있다', prep.links.length === 3 && prep.links.every((l) => fs.existsSync(path.join(root, 'dist', l))), prep.links.join(', '));
    const box = await page.evaluate(() => { const a = document.querySelector('.gate-prep').getBoundingClientRect(); const b = document.querySelector('.gate-grid').getBoundingClientRect(); return { side: a.left >= b.right - 1, w: Math.round(a.width) }; });
    check('넓은 화면에서는 준비물 칸이 학교급 카드 옆에 놓인다', box.side, JSON.stringify(box));
    await page.locator('.gate-grade[data-school="elem"][data-grade="6"]').click();
    await page.waitForSelector('#drop');
    await page.waitForTimeout(800);
    const zip = fflate.unzipSync(new Uint8Array(fs.readFileSync(path.join(root, 'dist/practice/practice-elem6.zip'))));
    const names = Object.keys(zip);
    const payload = (n) => ({ name: n, mimeType: 'application/octet-stream', buffer: Buffer.from(zip[n]) });
    await page.setInputFiles('#drop input[type=file]', payload(names.find((n) => /평가계획서/.test(n))));
    await page.waitForSelector('.modal');
    await page.locator('.modal-foot .btn.primary').click();
    await page.waitForSelector('.subject-card');
    check('실습 평가계획서: 10과목 20항목', (await page.evaluate(() => SGB.store.items().length)) === 20);
    await page.click('.nav-item[data-v="data"]');
    await page.waitForSelector('#data-drop');
    await page.setInputFiles('#data-drop input[type=file]', names.filter((n) => /^[2-8]_/.test(n) && !/연간활동계획/.test(n)).map(payload));
    await page.waitForSelector('.modal .data-src', { timeout: 30000 });
    const rows = await page.evaluate(() => [...document.querySelectorAll('.modal .data-src')].map((r) => ({ on: r.querySelector('input[type=checkbox]').checked, sel: r.querySelector('select').value })));
    check('학생 자료: 모든 묶음의 넣을 곳을 찾았다', rows.length >= 30 && rows.every((r) => r.on && r.sel !== 'none'), `${rows.length}묶음, 못 찾음 ${rows.filter((r) => r.sel === 'none').length}`);
    await page.locator('.modal-foot .btn', { hasText: '넣기' }).click();
    await page.waitForFunction(() => !document.querySelector('.modal'));
    const st = await page.evaluate(() => { const s = SGB.store.state; const p = SGB.store.progress(); return { count: s.meta.count, graded: p.graded, cells: p.gradeCells, beh: Object.keys(s.beh).length, act: Object.keys(s.drafts.act.club).length, ev: Object.keys(s.evidence).length, json: JSON.stringify(s) }; });
    check('학생 자료: 학생 수를 자료에 맞춘다(20명)', st.count === 20, String(st.count));
    check('학생 자료: 평가 값이 모든 칸에 들어간다(체크표 + 퀴즈 점수)', st.graded === st.cells && st.cells === 400, `${st.graded}/${st.cells}`);
    check('학생 자료: 행발·창체·AI 근거가 들어간다', st.beh === 20 && st.act === 20 && st.ev === 3, JSON.stringify({ beh: st.beh, act: st.act, ev: st.ev }));
    const people = (() => { const t = require('node:child_process').execFileSync(process.execPath, ['-e', `globalThis.window=globalThis;globalThis.fflate=require(${JSON.stringify(path.join(root, 'vendor/fflate.min.js'))});(0,eval)(require('fs').readFileSync(${JSON.stringify(path.join(root, 'src/js/66-xlsx.js'))},'utf8'));SGB.xlsx.readTables(new Uint8Array(Buffer.from(process.argv[1],'base64'))).then((t)=>console.log(JSON.stringify(t[0].rows.slice(2).map((r)=>r[1]))))`, Buffer.from(zip['8_행발_관찰기록.xlsx']).toString('base64')]).toString(); return JSON.parse(t); })();
    check('학생 자료: 학생 이름은 어디에도 저장하지 않는다', people.length === 20 && people.every((n) => !st.json.includes(n)), people.filter((n) => st.json.includes(n)).join(','));
    await page.locator('.make-all .btn', { hasText: '모든 초안' }).click();
    await page.waitForTimeout(400);
    const made = await page.evaluate(() => { const p = SGB.store.progress(); const s = SGB.store.state; return { subj: p.subj, cells: p.subjCells, beh: Object.values(s.drafts.beh).filter((d) => d && d.t).length }; });
    check('한 번에: 교과 200칸과 행발 20명 초안', made.subj === made.cells && made.cells === 200 && made.beh === 20, JSON.stringify(made));
    check('학생 자료 흐름 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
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
    const probes = [];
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
      if (!/\[작업\]/.test(body.messages[1].content)) { probes.push(body); return json(r, { choices: [{ message: { role: 'assistant', content: '연결됨' } }] }); } // 연결할 때 받아 보는 짧은 요청
      seen.push({ url: req.url(), headers: req.headers(), body });
      if (fail429 > 0) { fail429 -= 1; return json(r, { error: { message: 'Rate limit exceeded' } }, 429, { 'retry-after': '1' }); }
      return json(r, { choices: [{ message: { role: 'assistant', content: mockAnswer(body.messages[1].content) } }] });
    });
    await gotoApp(page, base);
    await page.waitForSelector('.pill-btn');
    await connectViaUi(page, 'OpenRouter', 'sk-or-v1-test');
    await page.waitForFunction(() => SGB.ai.connected());
    const c1 = await page.evaluate(() => ({ model: SGB.ai.cfg.model, label: SGB.ai.label(), stored: !!localStorage.getItem('sgb.ai.v1') }));
    check('OpenRouter 키로 연결하고 무료 모델을 고른다', c1.model === 'openrouter/free', c1.label);
    check('연결 정보는 이 브라우저 저장소에 둔다', c1.stored);
    await page.waitForFunction(() => /47회/.test(document.querySelector('.ai-panel').textContent));
    check('오늘 남은 무료 요청 수를 보여 준다', true);
    await shot(page, '42-ai-connected');
    check('연결할 때 짧은 글을 받아 보고 연결됐다고 알린다', probes.length === 1 && /'연결됨'이라고만/.test(probes[0].messages[1].content), `받아 본 횟수 ${probes.length}`);
    check('연결되면 위에 연결됨을 보이고 다음 단계로 안내한다', /연결됨/.test(await page.locator('.ai-status').textContent()) && (await page.locator('.ai-status .btn', { hasText: '다음: 학생 자료' }).count()) === 1);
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
    const connect = async (title, key) => {
      await connectViaUi(page, title, key);
      await page.waitForFunction((k) => SGB.ai.connected() && Object.values(SGB.ai.cfg.keys).includes(k), key);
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

    await connect('Claude', 'sk-ant-test');
    check('Claude: 쓸 만한 모델을 고른다', (await page.evaluate(() => SGB.ai.cfg.model)) === 'claude-sonnet-5-5');
    d = await polishOne();
    const ah = cap.anthropic && cap.anthropic.headers;
    check('Claude: 요청 모양', ah && ah['x-api-key'] === 'sk-ant-test' && ah['anthropic-version'] === '2023-06-01' && ah['anthropic-dangerous-direct-browser-access'] === 'true' && cap.anthropic.body.max_tokens > 0 && typeof cap.anthropic.body.system === 'string' && /다듬은 문장임/.test(d.t));

    await connect('ChatGPT', 'sk-openai-test');
    check('OpenAI: 쓸 만한 모델을 고른다', (await page.evaluate(() => SGB.ai.cfg.model)) === 'gpt-6-mini');
    d = await polishOne();
    check('OpenAI: 요청 모양(생각은 가장 낮게, max_tokens 없이)', cap.openai && cap.openai.headers.authorization === 'Bearer sk-openai-test' && cap.openai.body.reasoning_effort === 'none' && cap.openai.body.temperature === 0.9 && !('max_tokens' in cap.openai.body) && /다듬은 문장임/.test(d.t), cap.openai && JSON.stringify({ e: cap.openai.body.reasoning_effort, t: cap.openai.body.temperature }));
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
    await openAi(page);
    await aiCardOf(page, 'OpenRouter').getByRole('button', { name: '브라우저로 연결' }).click();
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
    await openAi(page);
    check('아티팩트: Claude 카드와 붙여넣기 카드만 보인다(키·OpenCode 입력은 없다)', (await aiCardOf(page, 'Claude').count()) === 1 && (await page.locator('.ai-card').count()) === 2 && (await page.locator('.ai-panel input[type=password]').count()) === 0);
    await page.getByRole('button', { name: '이 계정의 Claude 쓰기' }).click();
    await page.waitForFunction(() => SGB.ai.connected());
    check('아티팩트: 연결됨 표시', /연결됨/.test(await page.locator('.ai-status').textContent()));
    await shot(page, '44-artifact-ai');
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

  // ── 6. 평가를 시작하기 전에 AI 연결을 한 번 거친다 ───────────────────
  {
    const page = await newPage();
    await gotoApp(page, base);
    await page.waitForSelector('#drop');
    await page.setInputFiles('#drop input[type=file]', path.join(root, 'tests/fixtures/plan-table.pdf'));
    await page.waitForSelector('.modal .check', { timeout: 30000 });
    await page.locator('.modal-foot .btn.primary').click();
    await page.waitForSelector('.subject-card');
    check('평가계획서를 적용하면 평가 시작 전에 AI 연결을 권한다', (await page.locator('.notice.next .btn', { hasText: 'AI 연결' }).count()) === 1);
    check('평가 설정 아래의 다음 단추가 AI 연결로 간다', (await page.locator('.btn', { hasText: '다음: AI 연결' }).count()) === 1);
    await page.locator('.notice.next .btn', { hasText: 'AI 연결' }).click();
    await page.waitForSelector('.ai-panel');
    check('AI 연결 화면: 건너뛸 수 있다고 알린다', /AI는 선택입니다/.test(await page.locator('.ai-status').textContent()));
    check('길잡이 순서: 평가 설정 → AI 연결 → 학생 자료 → 평가 입력', await page.evaluate(() => { const ids = [...document.querySelectorAll('.nav-item')].map((b) => b.dataset.v); return ids.indexOf('ai') === ids.indexOf('assess') + 1 && ids.indexOf('data') === ids.indexOf('ai') + 1 && ids.indexOf('grade') === ids.indexOf('data') + 1; }));
    check('연결 전에는 AI를 쓰는 단추가 연결 창을 연다', await page.evaluate(() => SGB.ui.needAi() === false));
    await page.waitForSelector('.modal .ai-panel');
    check('연결 창에도 같은 카드가 있다', (await page.locator('.modal .ai-card').count()) >= 5 && /문장을 다듬으려면/.test(await page.locator('.modal .ai-status').textContent()));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.modal'));
    await page.locator('.ai-status .btn', { hasText: 'AI 없이 다음: 학생 자료' }).click();
    await page.waitForFunction(() => SGB.app.view === 'data');
    check('건너뛰면 다시 권하지 않는다', (await page.evaluate(() => SGB.store.state.meta.aiAsked)) === true);
    await page.click('.nav-item[data-v="start"]');
    check('시작 화면도 다시 AI 연결로 보내지 않는다', (await page.locator('.btn', { hasText: '다음: AI 연결' }).count()) === 0);
    check('AI 단계 흐름 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 7. 내 ChatGPT 창에 붙여넣기(복사·붙여넣기 연결) ───────────────────
  {
    const page = await newPage({ permissions: ['clipboard-read', 'clipboard-write'] });
    await gotoApp(page, base);
    await openAi(page);
    const gpt = aiCardOf(page, 'ChatGPT');
    check('ChatGPT 카드: ChatGPT 열기 링크', (await gpt.locator('a[href="https://chatgpt.com/"]').count()) === 1);
    await gpt.getByRole('button', { name: '이 방식으로 쓰기' }).click();
    check('붙여넣기 방식이 연결로 잡힌다', await page.evaluate(() => SGB.ai.cfg.provider === 'relay' && SGB.ai.cfg.relayTo === 'chatgpt' && SGB.ai.connected()));
    check('붙여넣기는 한 번에 보내는 묶음을 키운다', (await page.evaluate(() => SGB.ai.batchScale())) === 3);
    await page.click('.nav-item[data-v="subject"]');
    await page.locator('.card .btn', { hasText: 'AI 다듬기' }).first().click();
    await page.waitForSelector('.modal .relay-step');
    check('붙여넣기 창: 세 단계와 ChatGPT 열기 링크', (await page.locator('.modal .relay-step').count()) === 3 && (await page.locator('.modal .relay-step a[href="https://chatgpt.com/"]').count()) === 1);
    const prompt = await page.locator('.modal textarea[aria-label="보낼 글"]').inputValue();
    await page.locator('.modal .btn', { hasText: '글 복사' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('.modal .tag.good')].some((t) => !t.hidden));
    check('글 복사: 클립보드에 보낼 글이 들어간다', (await page.evaluate(() => navigator.clipboard.readText())) === prompt, `${prompt.length}자`);
    const sentInput = (() => { const l = prompt.split('\n'); return JSON.parse(l[l.indexOf('[입력]') + 1]); })();
    check('보낼 글에는 학생 번호·이름 없이 묶음만 들어 있다', Object.keys(sentInput).every((k) => /^g\d+$/.test(k)) && !/\b2반\b/.test(prompt));
    await shot(page, '45-relay');
    const box = page.locator('.modal textarea[aria-label="ChatGPT에서 받은 답"]');
    await box.fill('죄송하지만 도와드릴 수 없습니다.');
    await page.getByRole('button', { name: '답을 붙여넣었습니다' }).click();
    check('JSON이 아닌 답이면 이유를 알리고 창을 그대로 둔다', (await page.locator('.modal .relay-step .notice.warn').count()) === 1 && (await page.locator('.modal textarea[aria-label="ChatGPT에서 받은 답"]').count()) === 1);
    await box.fill('좋아요. 결과입니다.\n' + mockAnswer(prompt));
    await page.getByRole('button', { name: '답을 붙여넣었습니다' }).click();
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 30000 });
    const dr = await page.evaluate(() => { const s = SGB.store.state.subjects[0]; return SGB.store.draft('subj', s.id, SGB.store.state.ui.student); });
    check('붙여넣은 답으로 초안이 다듬어진다', dr && /다듬은 문장임/.test(dr.t) && dr.src === 'ai', dr && dr.t);
    // 멈추기: 아무것도 바뀌지 않는다
    const before = await page.evaluate(() => JSON.stringify(SGB.store.state.drafts));
    await page.locator('.card .btn', { hasText: 'AI 다듬기' }).first().click();
    await page.waitForSelector('.modal .relay-step');
    await page.getByRole('dialog', { name: /붙여넣기/ }).getByRole('button', { name: '멈추기' }).click();
    await page.waitForFunction(() => !document.querySelector('.modal .relay-step'), null, { timeout: 10000 });
    await page.waitForTimeout(300);
    check('멈추면 초안이 그대로다', (await page.evaluate(() => JSON.stringify(SGB.store.state.drafts))) === before);
    check('붙여넣기 흐름 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 8. OpenCode(내 컴퓨터에서 켠 무료 모델) ───────────────────────────
  const ocCors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  // 가짜 OpenCode 서버: mode 'ok'(답함) · 'limit'(무료 한도) · 'tool'(도구를 쓰려 함)
  const mockOpenCode = async (page, oc) => page.route('http://127.0.0.1:4096/**', async (r) => {
    const req = r.request();
    const u = new URL(req.url());
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: ocCors });
    const ok = (body) => r.fulfill({ status: 200, contentType: 'application/json', headers: ocCors, body: JSON.stringify(body) });
    if (u.pathname === '/global/health') return ok({ healthy: true, version: '1.2.3' });
    if (u.pathname === '/config/providers') return ok({ providers: [{ id: 'opencode', name: 'OpenCode Zen', models: { 'paid-model': { name: 'Paid Model', cost: { input: 1, output: 2 } }, 'big-pickle': { name: 'Big Pickle', cost: { input: 0, output: 0 } } } }], default: { opencode: 'big-pickle' } });
    if (u.pathname === '/experimental/tool/ids') return ok(['bash', 'read', 'my_custom_tool']);
    if (u.pathname === '/session' && req.method() === 'POST') { oc.sessions += 1; return ok({ id: 'ses_' + oc.sessions }); }
    if (/^\/session\/[^/]+\/message$/.test(u.pathname)) {
      const body = JSON.parse(req.postData());
      oc.posts.push(body);
      if (oc.mode === 'limit') return ok({ info: { error: { name: 'APIError', data: { message: 'Free usage limit reached', statusCode: 429 } } }, parts: [] });
      if (oc.mode === 'tool') return ok({ info: {}, parts: [{ type: 'tool', tool: 'bash' }] });
      return ok({ info: {}, parts: [{ type: 'text', text: mockAnswer(body.parts[0].text) }] });
    }
    if (req.method() === 'DELETE') { oc.deleted.push(u.pathname); return ok(true); }
    return ok(true);
  });
  const polishCell = async (page) => {
    await page.click('.nav-item[data-v="subject"]');
    await page.locator('.card .btn', { hasText: 'AI 다듬기' }).first().click();
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 30000 });
    return page.evaluate(() => { const s = SGB.store.state.subjects[0]; return SGB.store.draft('subj', s.id, SGB.store.state.ui.student); });
  };
  {
    const page = await newPage();
    const oc = { sessions: 0, posts: [], deleted: [], mode: 'ok' };
    await mockOpenCode(page, oc);
    await gotoApp(page, base);
    await openAi(page);
    const card = aiCardOf(page, 'OpenCode');
    check('OpenCode 카드: 실행 명령에 이 사이트 주소가 들어간다', (await card.locator('.cmd code').textContent()).includes('--cors ' + new URL(base).origin));
    await card.getByRole('button', { name: '연결 확인' }).click();
    await page.waitForFunction(() => SGB.ai.connected() && SGB.ai.cfg.provider === 'opencode');
    const o1 = await page.evaluate(() => ({ model: SGB.ai.cfg.model, n: SGB.ai.cfg.models.opencode.length, first: SGB.ai.cfg.models.opencode[0] }));
    check('OpenCode: 무료 모델을 먼저 골라 연결한다', o1.model === 'opencode/big-pickle' && o1.first.free === true && o1.n === 2, JSON.stringify(o1));
    check('OpenCode: 무료 모델이라고 알린다', (await card.getByText('무료 모델', { exact: true }).count()) >= 1);
    await shot(page, '46-opencode');
    await page.evaluate(() => { for (const p of SGB.ai.PROVIDERS) p.gap = 0; });
    const d = await polishCell(page);
    const post = oc.posts[0];
    check('OpenCode로 다듬은 초안', d && /다듬은 문장임/.test(d.t) && d.src === 'ai', d && d.t);
    check('OpenCode: 도구를 모두 끄고 글만 보낸다', !!post && post.model.providerID === 'opencode' && post.model.modelID === 'big-pickle' && Object.keys(post.tools).length >= 14 && Object.values(post.tools).every((v) => v === false) && ['bash', 'read', 'write', 'edit', 'webfetch', 'my_custom_tool'].every((t) => post.tools[t] === false) && post.parts.length === 1 && post.parts[0].type === 'text' && typeof post.system === 'string', post && JSON.stringify(Object.keys(post.tools)));
    check('OpenCode: 쓴 대화는 지운다', oc.deleted.length === 1 && oc.sessions === 1);
    // 도구를 쓰려 하면 안전을 위해 연결을 멈춘다
    oc.mode = 'tool';
    await page.click('.nav-item[data-v="subject"]');
    await page.locator('.card .btn', { hasText: 'AI 다듬기' }).first().click();
    await page.waitForFunction(() => /안전을 위해/.test(document.body.textContent), null, { timeout: 30000 });
    check('OpenCode: 도구를 쓰려 하면 안전을 위해 멈춘다', true);
    const sessionsAfter = oc.sessions;
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 10000 });
    oc.mode = 'ok';
    await page.locator('.card .btn', { hasText: 'AI 다듬기' }).first().click();
    await page.waitForFunction(() => /안전을 위해/.test(document.body.textContent), null, { timeout: 30000 });
    check('멈춘 뒤에는 새 요청을 보내지 않는다', oc.sessions === sessionsAfter);
    check('OpenCode 흐름 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 9. 한도에 걸리면 이어 쓰기: 내가 연결한 것만 차례로 ────────────────
  {
    const page = await newPage();
    const oc = { sessions: 0, posts: [], deleted: [], mode: 'limit' };
    const hits = { or: 0, gem: 0 };
    await mockOpenCode(page, oc);
    await page.route('https://openrouter.ai/api/v1/models', (r) => json(r, { data: [{ id: 'openrouter/free', name: 'Free Models Router', created: 10, pricing: { prompt: '0', completion: '0' }, architecture: { modality: 'text->text' } }] }));
    await page.route('https://openrouter.ai/api/v1/key', (r) => json(r, { data: {} }));
    await page.route('https://openrouter.ai/api/v1/chat/completions', (r) => {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      if (!/\[작업\]/.test(JSON.parse(r.request().postData()).messages[1].content)) return json(r, { choices: [{ message: { role: 'assistant', content: '연결됨' } }] }); // 연결할 때 받아 보는 짧은 요청
      hits.or += 1;
      return json(r, { error: { message: 'Rate limit exceeded' } }, 429, { 'retry-after': '1' });
    });
    await page.route('https://generativelanguage.googleapis.com/**', (r) => {
      const req = r.request();
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      if (/\/models\?/.test(req.url())) return json(r, { models: [{ name: 'models/gemini-3.5-flash', displayName: 'Gemini 3.5 Flash', supportedGenerationMethods: ['generateContent'] }] });
      hits.gem += 1;
      return json(r, { candidates: [{ content: { parts: [{ text: mockAnswer(JSON.parse(req.postData()).contents[0].parts[0].text) }] } }] });
    });
    await gotoApp(page, base);
    await connectViaUi(page, 'Google Gemini', 'AIza-test');
    await page.waitForFunction(() => SGB.ai.connected());
    await connectViaUi(page, 'OpenRouter', 'sk-or-v1-test');
    await page.waitForFunction(() => SGB.ai.cfg.provider === 'openrouter' && SGB.ai.connected());
    await aiCardOf(page, 'OpenCode').getByRole('button', { name: '연결 확인' }).click();
    await page.waitForFunction(() => SGB.ai.cfg.provider === 'opencode' && SGB.ai.connected());
    await page.evaluate(() => { for (const p of SGB.ai.PROVIDERS) p.gap = 0; SGB.sleep = () => Promise.resolve(); window.__sw = []; const old = SGB.ai.onSwitch; SGB.ai.onSwitch = (e) => { window.__sw.push(e); if (old) old(e); }; });
    check('이어 쓰기는 처음에 꺼져 있다', (await page.getByRole('switch', { name: '한도에 걸리면 이어 쓰기' }).getAttribute('aria-checked')) === 'false');
    await page.getByRole('switch', { name: '한도에 걸리면 이어 쓰기' }).click();
    check('이어 쓰는 순서: 지금 연결 → 무료 → 키', /쓰는 순서: OpenCode → OpenRouter → Google Gemini/.test(await page.locator('.chain-order').textContent()), await page.locator('.chain-order').textContent());
    check('요금이 나가는 연결(Claude·ChatGPT)은 직접 체크하기 전에는 들어가지 않는다', await page.evaluate(() => !SGB.ai.chainRoutes().includes('anthropic') && !SGB.ai.chainRoutes().includes('openai')));
    await shot(page, '47-chain');
    const d = await polishCell(page);
    const sw = await page.evaluate(() => window.__sw.map((e) => e.from + '>' + e.to));
    check('무료 한도에 걸리면 다음 연결로 이어서 한다', sw.join(' ') === 'opencode>openrouter openrouter>gemini' && hits.or === 1 && hits.gem >= 1 && oc.posts.length === 1, sw.join(' ') + ` / or ${hits.or}, gem ${hits.gem}, oc ${oc.posts.length}`);
    check('이어서 쓴 연결이 다듬은 초안', d && /다듬은 문장임/.test(d.t) && d.src === 'ai' && (await page.evaluate(() => SGB.ai.lastRoute)) === 'gemini', d && d.t);
    // 한도에 걸린 연결은 한동안 쉰다: 다음 묶음은 바로 쓸 수 있는 연결부터
    const hitsBefore = { oc: oc.posts.length, or: hits.or, gem: hits.gem };
    await polishCell(page);
    check('한도에 걸린 연결은 쉬게 하고 바로 쓸 수 있는 연결부터 쓴다', oc.posts.length === hitsBefore.oc && hits.or === hitsBefore.or && hits.gem > hitsBefore.gem && (await page.evaluate(() => SGB.ai.cooling('opencode') > 0 && SGB.ai.cooling('openrouter') > 0)));
    check('이어 쓰기 흐름 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 10. 제미나이 캔버스용 한 파일 ─────────────────────────────────────
  {
    const page = await newPage();
    const gem = [];
    const reqs = [];
    page.on('request', (r) => reqs.push(r.url()));
    await page.route('https://generativelanguage.googleapis.com/**', (r) => {
      const req = r.request();
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const body = JSON.parse(req.postData());
      gem.push({ url: req.url(), headers: req.headers(), body });
      if (gem.length === 1) return json(r, { error: { message: 'model not found' } }, 404); // 첫 모델 이름이 막혀 있다고 치고
      return json(r, { candidates: [{ content: { parts: [{ text: mockAnswer(body.contents[0].parts[0].text) }] } }] });
    });
    await gotoApp(page, url + '/gemini-canvas-elem.html');
    check('캔버스 파일: 캔버스 환경으로 알아본다', (await page.evaluate(() => SGB.env.canvas)) === true);
    check('캔버스 파일: 표준 자료를 파일 안에 담았다(따로 받지 않는다)', !reqs.some((u) => /\/data\/std-/.test(u)) && (await page.evaluate(() => !!SGB.data.get('elem'))));
    await openAi(page);
    check('캔버스: 제미나이·붙여넣기 카드만 있고 키 입력은 없다', (await page.locator('.ai-card').count()) === 2 && (await page.locator('.ai-panel input[type=password]').count()) === 0 && /캔버스 안에서 실행 중/.test(await aiCardOf(page, 'Google Gemini').textContent()));
    check('캔버스: 처음부터 제미나이가 연결되어 있다', await page.evaluate(() => SGB.ai.connected() && SGB.ai.cfg.provider === 'gemini'));
    await shot(page, '48-canvas-ai');
    await page.evaluate(() => { for (const p of SGB.ai.PROVIDERS) p.gap = 0; });
    const d = await polishCell(page);
    check('캔버스: 키 없이 부르고 막힌 모델 이름은 다음 것으로 넘어간다', gem.length === 2 && /models\/gemini-2\.5-flash:generateContent\?key=$/.test(gem[0].url) && !gem[0].headers['x-goog-api-key'] && gem[1].url !== gem[0].url && /다듬은 문장임/.test((d && d.t) || ''), gem.map((g) => g.url).join(' | '));
    check('캔버스: 되는 모델 이름을 기억한다', (await page.evaluate(() => SGB.ai.cfg.model)) === 'gemini-2.5-flash-preview-09-2025');
    check('캔버스 파일 콘솔 오류 없음', page.errors.length === 0, page.errors.join(' | '));
    await page.context().close();
  }

  // ── 11. 한 파일 판에서 PDF 읽기: 같은 내용의 공개 CDN 사본(무결성 확인) ─────
  {
    const cdnHits = [];
    const vend = [];
    const page = await newPage();
    page.on('request', (r) => { if (/\/vendor\/pdf/.test(r.url())) vend.push(r.url()); });
    // vendor 폴더가 없는 곳에서 열린 것처럼(아티팩트·캔버스)
    await page.route('**/vendor/**', (r) => r.fulfill({ status: 404, body: 'nope' }));
    await page.route('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/*', (r) => {
      const name = new URL(r.request().url()).pathname.split('/').pop();
      cdnHits.push(name);
      return r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(root, 'dist/vendor', name)) });
    });
    await gotoApp(page, url + '/gemini-canvas-elem.html');
    await page.setInputFiles('#drop input[type=file]', path.join(root, 'tests/fixtures/plan-table.pdf'));
    await page.waitForSelector('.modal .check', { timeout: 30000 });
    check('한 파일 판: PDF를 공개 CDN 사본으로 읽는다', (await page.locator('.modal .check').count()) >= 6 && cdnHits.includes('pdf.min.js') && cdnHits.includes('pdf.worker.min.js'), cdnHits.join(','));
    check('한 파일 판: 없는 vendor 폴더를 먼저 찾지 않는다', vend.length === 0, vend.join(','));
    check('CDN 사본에는 무결성(SRI) 값이 붙는다', await page.evaluate(() => { const l = [...document.querySelectorAll('script[src*="cdnjs"]')]; return l.length === 2 && l.every((x) => /^sha512-/.test(x.integrity) && x.crossOrigin === 'anonymous'); }));
    await page.context().close();

    // 내용이 다른 사본은 실행하지 않고, 대신 쓸 방법을 알려 준다
    const bad = await newPage();
    await bad.route('**/vendor/**', (r) => r.fulfill({ status: 404, body: 'nope' }));
    await bad.route('https://cdnjs.cloudflare.com/**', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: 'window.__pwned = true; window.pdfjsWorker = {};' }));
    await gotoApp(bad, url + '/gemini-canvas-elem.html');
    await bad.setInputFiles('#drop input[type=file]', path.join(root, 'tests/fixtures/plan-table.pdf'));
    await bad.waitForFunction(() => /HWPX/.test(document.querySelector('#drop').textContent), null, { timeout: 20000 });
    check('내용이 다른 사본은 실행하지 않는다', (await bad.evaluate(() => window.__pwned)) === undefined);
    check('PDF를 못 읽을 때 한글(HWPX) 파일이나 웹사이트를 안내한다', /웹사이트 주소/.test(await bad.locator('#drop').textContent()));
    await bad.context().close();
  }

  await browser.close();
  server.close();
  console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
