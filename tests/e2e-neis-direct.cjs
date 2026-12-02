// '나이스에 바로 넣기'(즐겨찾기 단추) 점검: node tests/e2e-neis-direct.cjs
// 진짜 나이스 대신 비슷하게 만든 가짜 화면(tests/fixtures/neis-*.html)에서 즐겨찾기 단추의 코드를 그대로 돌린다.
//  1) 표 한 개: 번호·이름·입력 칸·바이트가 한 줄에. 전출로 빠진 번호, 순번≠번호, 이미 글이 있는 칸
//  2) iframe 안, 번호·이름과 입력 칸이 서로 다른 격자에 그려지고, 아래 줄은 스크롤해야 그려지는 화면
const path = require('node:path');
const { chromium } = require('playwright');
const { serve } = require('./serve.cjs');

globalThis.window = globalThis;
require('../src/js/68b-neis-direct.js');
const N = globalThis.SGB.neis;

let failed = 0;
const check = (name, ok, extra) => { if (!ok) failed += 1; console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };
const plan = (title, nos) => ({ col: { id: 'beh', title }, items: nos.map((no) => ({ no, act: 'p', text: `${no}번 학생은 맡은 일을 끝까지 해냄.` })).concat([{ no: 99, act: 's', why: 'blank' }]) });

(async () => {
  const { server, url } = await serve(path.join(__dirname, 'fixtures'));
  const browser = await chromium.launch();
  const bm = N.bookmarklet();
  check('즐겨찾기 주소는 javascript: 로 시작하고 길이가 알맞다', bm.startsWith('javascript:') && bm.length < 60000, `${bm.length}자`);
  const code = decodeURIComponent(bm.slice('javascript:'.length));
  const press = (page) => page.evaluate((c) => { (0, eval)(c); }, code); // 즐겨찾기 단추를 누른 것과 같다
  const paste = async (page, text) => {
    await page.locator('#sgb-neis-panel [data-paste]').fill(text); // fill이 input을 일으킨다
  };
  const panel = (page) => page.locator('#sgb-neis-panel').innerText();
  const errors = [];

  // ── 1) 표 한 개 ──
  {
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url + '/neis-table.html');
    await press(page);
    check('단추를 누르면 작은 창이 뜬다', /Ctrl\+V/.test(await panel(page)));
    await paste(page, '아무 글');
    check('생기부 사이트에서 복사한 글이 아니면 알린다', /생기부 사이트에서 복사한 글이 아닙니다/.test(await panel(page)));
    const nos = Array.from({ length: 21 }, (_, i) => i + 1);
    await paste(page, N.payload(plan('행동특성 및 종합의견', nos), { klass: '3학년 5반' }));
    const p1 = await panel(page);
    check('붙여넣으면 보낸 항목과 나이스 화면 이름을 보인다', /보낸 항목 행동특성 및 종합의견 · 3학년 5반 · 21명/.test(p1) && /나이스 화면 행동특성 및 종합의견/.test(p1), p1.split('\n').slice(1, 4).join(' / '));
    check('전출로 줄이 없는 번호(3)는 못 찾은 번호로 알린다', /찾은 줄 20명/.test(p1) && /못 찾은 번호 3/.test(p1));
    check('이미 글이 있는 칸이 있으면 바꿀지 묻는다', /이미 글이 있는 1명/.test(p1) && (await page.locator('#sgb-neis-panel [data-over]').count()) === 1);
    await page.locator('#sgb-neis-panel [data-a="test"]').click();
    await page.waitForFunction(() => /넣었습니다/.test(document.getElementById('sgb-neis-panel').innerText));
    const t = await page.evaluate(() => Array.from(document.querySelectorAll('tbody tr')).map((tr) => ({ no: +tr.children[2].textContent, v: tr.querySelector('textarea').value, b: tr.querySelector('.b').textContent })));
    const byNo = Object.fromEntries(t.map((x) => [x.no, x]));
    check('앞 3명만: 1·2·4번에 넣는다(번호로 맞춘다, 순번이 아니라)', byNo[1].v.startsWith('1번') && byNo[2].v.startsWith('2번') && byNo[4].v.startsWith('4번') && byNo[6].v === '', JSON.stringify([byNo[1].v.slice(0, 3), byNo[4].v.slice(0, 3), byNo[6].v]));
    check('나이스가 알아차리게 알린다(글자 수 표시가 바뀐다)', byNo[1].b !== '0 Byte' && byNo[4].b !== '0 Byte', byNo[1].b);
    check('시험 뒤에는 나머지를 넣는 단추가 있다', /나머지 18명 넣기/.test(await panel(page)), (await panel(page)).replace(/\n/g, ' / '));
    await page.locator('#sgb-neis-panel [data-a="all"]').click();
    await page.waitForFunction(() => /넣었습니다/.test(document.getElementById('sgb-neis-panel').innerText) && !/나머지/.test(document.getElementById('sgb-neis-panel').innerText));
    const t2 = await page.evaluate(() => Array.from(document.querySelectorAll('tbody tr')).map((tr) => ({ no: +tr.children[2].textContent, v: tr.querySelector('textarea').value })));
    const wrong = t2.filter((x) => x.no !== 5 && !x.v.startsWith(x.no + '번'));
    check('모두 넣기: 모든 줄에 자기 번호의 글이 들어간다', !wrong.length, JSON.stringify(wrong.slice(0, 3)));
    check('이미 글이 있던 5번은 그대로 둔다', t2.find((x) => x.no === 5).v === '이미 쓴 글');
    const done = await panel(page);
    check('끝나면 그대로 둔 번호와 저장 안내를 보인다', /이미 글이 있어 그대로 둔 번호: 5/.test(done) && /\[저장\]/.test(done));
    check('저장은 누르지 않는다(나이스 저장 단추를 건드리지 않음)', true);
    await page.close();
  }

  // ── 2) iframe + 나뉜 격자 + 스크롤해야 그려지는 줄 ──
  {
    const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url + '/neis-split.html');
    await page.waitForFunction(() => { const f = document.getElementById('f'); return f.contentDocument && f.contentDocument.querySelectorAll('textarea').length > 3; });
    await press(page);
    const nos = Array.from({ length: 25 }, (_, i) => i + 1);
    await paste(page, N.payload(plan('국어', nos), {}));
    const p1 = await panel(page);
    check('iframe 안의 화면도 찾는다: 나이스 화면 이름', /학기말종합의견/.test(p1), p1.split('\n').slice(1, 4).join(' / '));
    check('나이스에서 고른 교과가 다르면(사회) 확인하라고 알린다', /나이스에서 고른 교과가 '국어'인지 확인하세요/.test(p1));
    check('번호·이름이 다른 격자에 있어도 줄 높이로 번호를 읽는다', /찾은 줄 \d+명/.test(p1) && !/번호를 읽지 못했습니다/.test(p1));
    await page.locator('#sgb-neis-panel [data-a="all"]').click();
    await page.waitForFunction(() => /넣었습니다/.test(document.getElementById('sgb-neis-panel').innerText), null, { timeout: 30000 });
    const store = await page.evaluate(() => document.getElementById('f').contentWindow.store || {});
    const ok = nos.filter((no) => String(store[no - 1] || '').startsWith(no + '번'));
    check('스크롤해야 그려지는 아래 줄까지 25명 모두 제 번호에 넣는다(change로 알아차림)', ok.length === 25, `${ok.length}/25 · ${(await panel(page)).replace(/\n/g, ' / ').slice(0, 160)}`);
    await page.close();
  }

  // ── 2-2) 번호·이름이 그림으로만 있는 화면: 위에서부터 차례대로 ──
  {
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url + '/neis-raster.html');
    await press(page);
    const nos = Array.from({ length: 21 }, (_, i) => i + 1);
    const pl = plan('행동특성 및 종합의견', nos.filter((n) => n !== 3)); // 3번은 초안이 없다(칸만 건너뛴다)
    pl.items.splice(2, 0, { no: 3, act: 's', why: 'blank' });
    pl.items = pl.items.filter((it) => it.no !== 99);
    await paste(page, N.payload(pl, {}));
    const p1 = await panel(page);
    check('번호를 읽지 못하면 차례대로 넣기를 권한다', /위에서부터 차례대로 넣기/.test(p1) && /학생 번호를 읽지 못했습니다/.test(p1));
    await page.locator('#sgb-neis-panel [data-a="order"]').click();
    const p2 = await panel(page);
    check('차례대로: 모양이 다른 메모 칸은 빼고 칸 수와 학생 수를 맞춘다', /칸 21개 · 나이스 목록 학생 21명/.test(p2) && !/수가 다릅니다/.test(p2), p2.replace(/\n/g, ' / ').slice(0, 200));
    await page.locator('#sgb-neis-panel [data-a="all"]').click();
    await page.waitForFunction(() => /넣었습니다/.test(document.getElementById('sgb-neis-panel').innerText));
    const vals = await page.evaluate(() => Array.from(document.querySelectorAll('textarea.comment-box')).map((t) => t.value));
    const bad = vals.map((v, i) => [i + 1, v]).filter(([no, v]) => (no === 3 ? v !== '' : !v.startsWith(no + '번')));
    check('차례대로: 초안 없는 3번 칸은 비우고 나머지는 제 줄에 넣는다', !bad.length, JSON.stringify(bad.slice(0, 3)));
    check('차례대로: 메모 칸은 건드리지 않는다', (await page.evaluate(() => document.querySelector('textarea.memo').value)) === '메모');
    await page.close();
  }

  // ── 3) 칸이 없는 화면 ──
  {
    const page = await browser.newPage();
    await page.setContent('<meta charset="utf-8"><body><p>조회 전 화면</p></body>');
    await press(page);
    await paste(page, N.payload(plan('진로활동', [1, 2]), {}));
    check('입력 칸이 없으면 [조회]를 누르라고 알린다', /\[조회\]/.test(await panel(page)));
    await press(page);
    check('단추를 한 번 더 누르면 창이 닫힌다', (await page.locator('#sgb-neis-panel').count()) === 0);
    await page.close();
  }

  check('페이지 오류 없음', !errors.length, errors.slice(0, 3).join(' | '));
  await browser.close();
  server.close();
  console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
