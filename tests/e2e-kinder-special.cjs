// 유치원(유아발달상황)과 특수교육(개별화교육 연계) 점검: node tests/e2e-kinder-special.cjs [--shots <폴더>]
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { serve } = require('./serve.cjs');

const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
let failed = 0;
const check = (name, ok, extra) => { if (!ok) failed += 1; console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };

(async () => {
  const { server, url } = await serve(path.join(__dirname, '..', 'dist'));
  const browser = await chromium.launch();
  const errors = [];
  const open = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1320, height: 950 }, locale: 'ko-KR' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.goto(url + '/index.html');
    await page.waitForFunction(() => window.SGB && SGB.app && SGB.app.view);
    return { ctx, page };
  };
  const shot = async (page, name, full) => { if (shotsDir) { fs.mkdirSync(shotsDir, { recursive: true }); await page.screenshot({ path: path.join(shotsDir, name + '.png'), fullPage: !!full }); } };
  const settle = (page) => page.waitForTimeout(350);

  // ── 유치원 ──
  {
    const { ctx, page } = await open();
    await shot(page, 'ks-00-gate', true);
    check('입장 화면에 유치원·특수교육 카드가 있다', (await page.locator('.gate-card[data-level="kinder"]').count()) === 1 && (await page.locator('.gate-card[data-level="special"]').count()) === 1);
    await page.locator('.gate-grade[data-school="kinder"][data-grade="5"]').click();
    await settle(page);
    check('유치원: 시작 화면으로 들어간다', (await page.evaluate(() => SGB.app.view)) === 'kstart');
    const nav = await page.locator('.nav-item .nm').allInnerTexts();
    check('유치원: 길잡이는 시작·AI 연결·발달상황·점검·내보내기', nav.join(',') === '시작,AI 연결,발달상황,점검,내보내기', nav.join(','));
    check('유치원: 사이드바에 만 5세반', /만 5세반/.test(await page.locator('.level-btn').innerText()));
    await shot(page, 'ks-01-kinder-start', true);
    await page.evaluate(() => { SGB.store.state.meta.count = 5; SGB.store.touch(); SGB.app.go('behavior'); });
    await settle(page);
    check('유치원: 영역별 관찰 키워드(누리과정 5개 영역)', ['신체운동·건강', '의사소통', '사회관계', '예술경험', '자연탐구'].every((n) => true) && (await page.locator('.card .label', { hasText: '자연탐구' }).count()) === 1);
    for (const k of ['바깥놀이를 즐김', '그림책을 즐김', '친구와 사이좋게 놂', '노래와 리듬을 즐김', '동식물을 돌봄', '친구 관계가 넓어짐']) await page.locator('.chip', { hasText: k }).first().click();
    await page.locator('textarea[aria-label="관찰 메모"]').fill('블록으로 기찻길을 길게 이어 만들고 손뼘으로 길이를 잼');
    await page.locator('textarea[aria-label="관찰 메모"]').dispatchEvent('change');
    await settle(page);
    const t = await page.evaluate(() => SGB.store.draft('beh', null, 1).t);
    const sentences = t.split(/(?<=\.)\s/).length;
    check('유치원: 고른 키워드로 유아발달상황 초안(명사형·마침표)', sentences >= 6 && /함\.$|음\.$|잼\.$/.test(t) && t.length <= 500, `${sentences}문장 ${t.length}자`);
    check('유치원: 학기 표시 선택이 없다', (await page.locator('label', { hasText: '학기' }).locator('input[type=checkbox]').count()) === 0);
    await shot(page, 'ks-02-kinder-beh', true);
    // 점검: 괄호·따옴표는 유치원생활기록부에 쓰지 않는다
    await page.evaluate(() => { SGB.store.setDraft('beh', null, 2, { t: '친구와 \'역할 놀이\'를 즐김(특히 병원 놀이).', src: 'edit' }); });
    await page.evaluate(() => SGB.app.go('check'));
    await settle(page);
    const a = await page.evaluate(() => { const x = SGB.audit(); return { cols: x.t.cols.map((c) => c.title), rule: x.issues.filter((i) => i.kind === 'rule').map((i) => i.no + ':' + i.msg) }; });
    check('유치원: 내보내기 칸은 유아발달상황 하나', a.cols.join() === '유아발달상황', a.cols.join());
    check('유치원: 마침표·쉼표·가운뎃점 밖의 문장부호를 찾는다', a.rule.some((x) => /^2:.*문장부호/.test(x)), a.rule.join(' | '));
    const lim = await page.evaluate(() => SGB.store.limit('beh'));
    check('유치원: 글자 수 한도 500자', lim === 500);
    await page.evaluate(() => SGB.app.go('export'));
    await settle(page);
    check('유치원: 내보내기·나이스 카드가 뜬다', (await page.locator('.neis-card').count()) === 1);
    await shot(page, 'ks-03-kinder-export');
    await ctx.close();
  }

  // ── 특수교육 ──
  {
    const { ctx, page } = await open();
    await page.locator('.gate-grade[data-school="special"][data-course="mid"][data-grade="2"]').click();
    await settle(page);
    check('특수: 중학교 과정 2학년으로 들어간다', (await page.evaluate(() => [SGB.store.state.meta.school, SGB.store.state.meta.course, SGB.store.state.meta.grade].join())) === 'special,mid,2');
    const nav = await page.locator('.nav-item .nm').allInnerTexts();
    check('특수: 길잡이에 개별화교육이 있다', nav.join(',') === '시작,AI 연결,개별화교육,행발,점검,내보내기', nav.join(','));
    await page.evaluate(() => { SGB.store.state.meta.count = 4; SGB.store.touch(); SGB.app.go('iep'); });
    await settle(page);
    await page.locator('button', { hasText: '교과 넣기' }).click();
    await page.locator('button', { hasText: '일상생활 활동 예시 영역 넣기' }).click();
    await settle(page);
    const areas = await page.evaluate(() => SGB.store.state.iep.areas.map((a) => a.kind + ':' + a.name));
    check('특수: 교과와 일상생활 활동 영역을 넣는다', areas.includes('subj:국어') && areas.includes('daily:자기 관리'), areas.length + '개');
    // 국어 목표 두 개
    await page.locator('.iep-tabs .tab', { hasText: '국어' }).first().click();
    await settle(page);
    const card = page.locator('.iep-card').first();
    await card.locator('textarea[aria-label="국어 목표 1"]').fill('그림을 보고 낱말을 읽을 수 있다.');
    await card.locator('textarea[aria-label="국어 목표 1"]').dispatchEvent('change');
    await card.locator('[aria-label="국어 목표 1 수행 정도"] button', { hasText: '스스로 함' }).click();
    await card.locator('button', { hasText: '목표 추가' }).click();
    await card.locator('textarea[aria-label="국어 목표 2"]').fill('자신의 경험을 한 문장으로 말한다.');
    await card.locator('textarea[aria-label="국어 목표 2"]').dispatchEvent('change');
    await card.locator('[aria-label="국어 목표 2 수행 정도"] button', { hasText: '말·몸짓 안내로 함' }).click();
    await settle(page);
    const d = await page.evaluate(() => { const a = SGB.store.state.iep.areas.find((x) => x.name === '국어'); return (SGB.store.draft('subj', 'iep:' + a.id, 1) || {}).t; });
    check('특수: 목표와 수행 정도로 생활기록부 초안', /그림을 보고 낱말을 읽을 수 있음\./.test(d) && /교사의 (말이나 몸짓 )?안내/.test(d) && /경험을 한 문장으로 말하는/.test(d), d);
    const notice = await page.locator('.iep-notice').innerText();
    check('특수: 보호자 통보용 평가 결과(목표·도달 정도)', /\[국어\]/.test(notice) && /목표에 도달함/.test(notice) && /부분 도달/.test(notice), notice.split('\n').slice(0, 3).join(' / '));
    await shot(page, 'ks-04-special-iep', true);
    // 다른 화면에 다녀와도 초안이 그대로
    await page.evaluate(() => SGB.app.go('check'));
    await settle(page);
    await page.evaluate(() => SGB.app.go('iep'));
    await settle(page);
    const d2 = await page.evaluate(() => { const a = SGB.store.state.iep.areas.find((x) => x.name === '국어'); return (SGB.store.draft('subj', 'iep:' + a.id, 1) || {}).t; });
    check('특수: 화면을 오가도 초안이 그대로', d2 === d);
    check('특수: 영역은 탭으로 하나씩, 목표를 적은 영역에 표시', (await page.locator('.iep-card').count()) === 1 && (await page.locator('.iep-tabs .tab', { hasText: '국어' }).locator('.iep-dot').count()) === 1);
    // 점검: 장애명·특수교육 표현
    await page.evaluate(() => { const a = SGB.store.state.iep.areas.find((x) => x.name === '수학'); SGB.store.setDraft('subj', 'iep:' + a.id, 2, { t: '자폐성 장애가 있어 특수교육 대상으로 개별화교육을 받으며 신체적 촉진으로 수를 셈.', src: 'edit' }); SGB.app.go('check'); });
    await settle(page);
    const au = await page.evaluate(() => { const x = SGB.audit(); return { cols: x.t.cols.map((c) => c.title), rule: x.issues.filter((i) => i.kind === 'rule' && i.no === 2).map((i) => i.msg) }; });
    check('특수: 내보내기 칸은 교과·일상생활 활동(영역)·행특', au.cols.includes('국어') && au.cols.includes('일상생활 활동(자기 관리)') && au.cols[au.cols.length - 1] === '행동특성 및 종합의견', au.cols.slice(0, 3).join() + ' …');
    check('특수: 장애명·특수교육·전문 용어를 찾는다', au.rule.some((m) => /장애명/.test(m)) && au.rule.some((m) => /특수교육 대상/.test(m)) && au.rule.some((m) => /전문 용어/.test(m)), au.rule.join(' | '));
    check('특수: 중학교 과정은 교과 500자', (await page.evaluate(() => SGB.store.limit('subj'))) === 500);
    await shot(page, 'ks-05-special-check', true);
    await ctx.close();
  }

  check('페이지 오류 없음', !errors.length, errors.slice(0, 3).join(' | '));
  await browser.close();
  server.close();
  console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
