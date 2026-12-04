// 나이스 4세대 표(eXBuilder6처럼 고른 칸에만 글상자가 생기는 화면)에 '나이스에 바로 넣기' 점검: node tests/e2e-neis4.cjs
// 가짜 화면 tests/fixtures/neis4.html — 2026-12 실제 화면(행동특성및종합의견·학기말종합의견)의 구조를 흉내 냈다.
//  · 줄마다 글상자가 있지 않고, 고른 줄에만 textarea 가 있다(문서 전체 2개).
//  · 보이는 7~8줄만 그린다. 글을 넣고 나오면 칸에 옮겨 적고 '바뀐 줄'로 표시한다.
//  · 글상자가 열리는 방식·표를 내리는 방식을 바꿔 가며 같은 결과가 나오는지 본다.
const path = require('node:path');
const { chromium } = require('playwright');
const { serve } = require('./serve.cjs');

globalThis.window = globalThis;
globalThis.SGB = { version: '9.9.9' };
require('../src/js/68b-neis-direct.js');
const N = globalThis.SGB.neis;

let failed = 0;
const check = (name, ok, extra) => { if (!ok) failed += 1; console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };
const say = (no) => `${no}번 학생은 맡은 일을 끝까지 해내며 친구를 잘 도움.`;
const payload = (title, kind, nos) => N.payload({ col: { id: kind, title }, items: nos.map((no) => ({ no, act: 'p', text: say(no) })) }, { klass: '3학년 5반' });
const ALL = Array.from({ length: 21 }, (_, i) => i + 1);
const one = (s) => s.replace(/\n+/g, ' / ');

(async () => {
  const { server, url } = await serve(path.join(__dirname, 'fixtures'));
  const browser = await chromium.launch();
  const bm = N.bookmarklet();
  check('즐겨찾기 주소: 짧고(6만 자 아래) 주소에 쓸 수 없는 글자가 없다', bm.startsWith('javascript:') && bm.length < 60000 && !/[^\x20-\x7e]/.test(bm) && !/[#\n]/.test(bm), `${bm.length}자`);
  const code = decodeURIComponent(bm.slice('javascript:'.length));
  const errors = [];
  const open = async (q) => {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    page.on('pageerror', (e) => errors.push(q + ': ' + e.message));
    await page.goto(url + '/neis4.html?' + q);
    await page.evaluate((c) => { (0, eval)(c); }, code); // 즐겨찾기 단추를 누른 것과 같다
    return page;
  };
  const panel = (page) => page.locator('#sgb-neis-panel').innerText();
  const paste = async (page, text) => {
    await page.locator('#sgb-neis-panel [data-paste]').fill(text);
    await page.waitForFunction(() => /찾은 줄|찾지 못했/.test(document.getElementById('sgb-neis-panel').innerText), null, { timeout: 20000 });
  };
  const press = async (page, act) => {
    await page.locator(`#sgb-neis-panel [data-a="${act}"]`).click();
    await page.waitForFunction(() => /넣었습니다|넣지 못했습니다/.test(document.getElementById('sgb-neis-panel').innerText), null, { timeout: 60000 });
  };
  const model = (page) => page.evaluate(() => window.__neis.model.map((r) => ({ no: r.no, text: r.text, dirty: r.dirty })));
  const wrong = (m, skip) => m.filter((r) => !(skip || []).includes(r.no) && r.text !== say(r.no)).map((r) => r.no);

  // ── 1) 행동특성및종합의견: 줄은 번호로 맞추고, 앞 3명 → 나머지 ──
  {
    const page = await open('screen=beh');
    check('단추를 누르면 창에 판 번호가 보인다', /v9\.9\.9/.test(await panel(page)));
    check('실제 화면처럼: 문서 전체 글상자 2개(고른 줄 1 + 숨은 1)', (await page.evaluate(() => document.querySelectorAll('textarea').length)) === 3, '단추 창의 붙여넣기 칸 포함 3');
    await paste(page, payload('행동특성 및 종합의견', 'beh', ALL));
    const p1 = await panel(page);
    check('표 방식으로 읽는다: 넣을 칸 이름과 21명을 찾는다', /넣을 칸 행동특성 및 종합의견/.test(p1) && /찾은 줄 21명/.test(p1) && !/못 찾은/.test(p1), one(p1).slice(0, 160));
    check('보이지 않는 아래 줄까지 훑은 뒤 표를 맨 위로 돌려 둔다', (await page.evaluate(() => document.getElementById('detail').scrollTop)) === 0);
    await press(page, 'test');
    let m = await model(page);
    check('앞 3명만: 1·2·3번 줄에만 자기 글', !wrong(m.slice(0, 3)).length && m.slice(3).every((r) => !r.text), JSON.stringify(m.slice(0, 4).map((r) => r.text.slice(0, 4))));
    check('시험 뒤 나머지 18명 넣기 단추', /나머지 18명 넣기/.test(await panel(page)));
    await press(page, 'all');
    m = await model(page);
    check('모두 넣기: 21명 모두 자기 번호의 글(표를 내려 가며)', !wrong(m).length, JSON.stringify(wrong(m)));
    check('나이스가 바뀐 줄로 알아차렸다(저장 대상 21줄)', (await page.evaluate(() => window.__neis.dirty())) === 21);
    const bytes = await page.evaluate(() => Array.from(document.querySelectorAll('.cl-grid-row[data-i] [data-byte]')).map((e) => e.textContent));
    check('글자수 칸이 바뀐다(0 Byte가 아니다)', bytes.length > 3 && bytes.every((b) => b !== '0 Byte'), bytes.slice(0, 3).join(','));
    check('끝나면 저장 안내만 하고 저장은 누르지 않는다', /\[저장\]을 누르세요/.test(await panel(page)) && (await page.evaluate(() => document.getElementById('toast').style.display)) !== 'block');
    await page.locator('[data-b="저장"]').click();
    check('선생님이 [저장]을 누르면 21건이 저장된다', /21건/.test(await page.locator('#toast').innerText()));
    await page.close();
  }

  // ── 2) 학기말종합의견: 교과 글, 머리 칸 '반/번호 ▲'(정렬 표시), 맞지 않는 항목 알림 ──
  {
    const page = await open('screen=sem');
    await paste(page, payload('국어', 'subj:국어', ALL));
    const p1 = await panel(page);
    check('학기말종합의견: 반/번호(정렬 표시가 붙은 머리 칸)로 21명을 찾는다', /넣을 칸 학기말 종합의견/.test(p1) && /찾은 줄 21명/.test(p1), one(p1).slice(0, 160));
    check('교과(목) 콤보가 국어면 교과 경고가 없다', !/고른 교과가/.test(p1) && !/맞는 화면을/.test(p1));
    await press(page, 'all');
    const m = await model(page);
    check('학기말 종합의견 21명 모두 제자리', !wrong(m).length, JSON.stringify(wrong(m)));
    await page.close();

    const p2 = await open('screen=sem&subj=수학');
    await paste(p2, payload('국어', 'subj:국어', ALL));
    check('나이스에서 고른 교과(수학)가 보낸 교과(국어)와 다르면 알린다', /나이스에서 고른 교과가 '국어'인지 확인하세요/.test(await panel(p2)));
    await p2.close();

    const p3 = await open('screen=sem');
    await paste(p3, payload('행동특성 및 종합의견', 'beh', ALL));
    check('행발 글을 학기말 종합의견 칸에 넣으려 하면 알린다', /보낸 항목은 행동특성 및 종합의견인데 나이스 표의 글 칸은 학기말 종합의견/.test(await panel(p3)));
    await p3.close();
  }

  // ── 3) 전출(목록에 없는 번호)·이미 글이 있는 칸 ──
  {
    const page = await open('screen=beh&gone=3&prefill=5');
    await paste(page, payload('행동특성 및 종합의견', 'beh', ALL));
    const p1 = await panel(page);
    check('목록에 줄이 없는 3번은 못 찾은 번호로, 글이 있는 5번은 바꿀지 묻는다', /찾은 줄 20명/.test(p1) && /못 찾은 번호 3/.test(p1) && /이미 글이 있는 1명/.test(p1) && (await page.locator('#sgb-neis-panel [data-over]').count()) === 1);
    await press(page, 'all');
    let m = await model(page);
    check('5번은 그대로 두고 나머지 19명은 제자리', m.find((r) => r.no === 5).text === '이미 쓴 글' && !wrong(m, [5]).length, JSON.stringify(wrong(m, [5])));
    const done = await panel(page);
    check('끝나면 그대로 둔 번호와 못 찾은 번호를 알린다', /그대로 둔 번호: 5/.test(done) && /줄을 찾지 못한 번호: 3/.test(done));
    await page.close();

    const p2 = await open('screen=beh&prefill=5');
    await paste(p2, payload('행동특성 및 종합의견', 'beh', ALL));
    await p2.locator('#sgb-neis-panel [data-over]').check();
    await press(p2, 'all');
    m = await model(p2);
    check('\'이미 글이 있는 칸도 바꾸기\'를 켜면 5번도 바꾼다', !wrong(m).length);
    await p2.close();
  }

  // ── 4) 글상자가 열리는 방식·표를 내리는 방식이 달라도 ──
  for (const q of ['act=focus', 'act=dbl', 'act=pointer', 'scroll=wheel', 'scroll=bar', 'screen=sem&act=dbl&scroll=wheel', 'start=none&scroll=bar&act=pointer']) {
    const page = await open('screen=beh&' + q);
    await paste(page, payload('행동특성 및 종합의견', 'beh', ALL));
    await press(page, 'all');
    const m = await model(page);
    const d = await page.evaluate(() => window.__neis.dirty());
    check(`${q}: 21명 모두 제자리·바뀐 줄 21`, !wrong(m).length && d === 21, `틀린 번호 ${JSON.stringify(wrong(m))} · 바뀐 줄 ${d}`);
    await page.close();
  }

  // ── 5) 칸을 눌러도 글상자가 안 열리는 화면: 넣지 않고 알리며, 화면 구조를 복사할 수 있다 ──
  {
    const page = await open('screen=beh&act=none&start=none');
    await paste(page, payload('행동특성 및 종합의견', 'beh', ALL));
    await press(page, 'all');
    const p1 = await panel(page);
    check('첫 줄부터 안 열리면 멈추고 넣지 않았다고 알린다', /넣지 못했습니다/.test(p1) && (await page.evaluate(() => window.__neis.dirty())) === 0, one(p1).slice(0, 120));
    const info = await page.evaluate(() => {
      let got = '';
      navigator.clipboard.writeText = (t) => { got = t; return Promise.resolve(); };
      document.querySelector('#sgb-neis-panel [data-a="diag"]').click();
      return JSON.parse(got.replace(/^SGB-NEIS-DIAG /, ''));
    });
    check('화면 구조 복사: 판 번호·표 머리·시도한 방법이 담긴다', info.ver === '9.9.9' && info.grid && /행동특성/.test(info.grid.tx) && info.grid.rows > 3 && info.tries.length >= 4 && info.tries.every((t) => !t.ed), JSON.stringify({ tx: info.grid && info.grid.tx, rows: info.grid && info.grid.rows, tries: info.tries.map((t) => t.way) }));
    check('화면 구조 복사: 학생 이름이 들어가지 않는다', !/김(가온|나래|다온|라온)/.test(JSON.stringify(info)));
    await page.close();

    const p2 = await open('screen=beh&act=none');
    await paste(p2, payload('행동특성 및 종합의견', 'beh', ALL));
    await press(p2, 'all');
    const p3 = await panel(p2);
    check('처음 한 줄만 되고 두 줄 내리 안 열리면 멈추고 남은 번호를 알린다', /1명에게 넣었습니다/.test(p3) && /칸을 열지 못해 넣지 못한 번호: 2, 3/.test(p3) && /남은 번호: 4/.test(p3), one(p3).slice(0, 200));
    await p2.close();
  }

  // ── 6) 전출로 나이스 번호가 중간에 빈 반 ──
  // 4학년 1반처럼: 나이스 줄 1~10·12~22(Total 21), 11번은 전학
  const textOf = (m, no) => (m.find((r) => r.no === no) || {}).text || '';
  {
    // 6-1) 사이트는 1~21번(학생 수 21): 번호대로인지 차례대로인지 물어야 한다
    const page = await open('screen=sem&n=22&gone=11');
    await paste(page, payload('국어', 'subj:국어', ALL));
    const p1 = await panel(page);
    check('빈 번호: 나이스 번호와 엇갈림을 알리고 묻는다', /나이스에 빈 번호가 있습니다/.test(p1) && /나이스에 11번이 없습니다/.test(p1) && /나이스 번호 1~10, 12~22 \(21명\)/.test(p1), one(p1).slice(0, 260));
    check('빈 번호: 고르기 전에는 넣는 단추가 없다', (await page.locator('#sgb-neis-panel [data-a="all"]').count()) === 0 && (await page.locator('#sgb-neis-panel [data-a="al-shift"]').count()) === 1);
    check('빈 번호: 나이스 12번(이름) 칸에 들어갈 글을 두 방식으로 보여 준다', /나이스 12번 김\S+ 칸에 들어갈 글/.test(p1) && /번호대로: 「12번 학생/.test(p1) && /차례대로: 「11번 학생/.test(p1), one(p1).match(/나이스 12번[^/]*/)?.[0]);
    await page.locator('#sgb-neis-panel [data-a="al-shift"]').click();
    const p2 = await panel(page);
    check('차례대로 고르면: 바뀌는 곳(10·12·13번) 3명 넣어 보기 단추', /바뀌는 곳 3명 넣어 보기\(나이스 10·12·13번\)/.test(p2) && /찾은 줄 21명/.test(p2), one(p2).slice(0, 200));
    await press(page, 'test');
    let m = await model(page);
    check('넣어 보기: 나이스 10번 ← 10번 글, 12번 ← 11번 글, 13번 ← 12번 글만', textOf(m, 10) === say(10) && textOf(m, 12) === say(11) && textOf(m, 13) === say(12) && m.filter((r) => r.text).length === 3, JSON.stringify(m.filter((r) => r.text).map((r) => r.no + '←' + r.text.slice(0, 3))));
    await press(page, 'all');
    m = await model(page);
    const nos = m.map((r) => r.no); // 나이스 줄 번호 차례
    const bad = nos.filter((no, i) => textOf(m, no) !== say(i + 1));
    check('차례대로 모두: 나이스 k번째 줄 ← 사이트 k번 글(나이스 22번 ← 21번 글)', !bad.length && textOf(m, 22) === say(21) && (await page.evaluate(() => window.__neis.dirty())) === 21, JSON.stringify(bad));
    check('끝나면 당겨 넣었다고 알린다', /차례대로 당겨 넣었습니다: 사이트 11번 글 → 나이스 12번부터/.test(await panel(page)));
    await page.close();
  }
  {
    // 6-2) 같은 반에서 '번호대로'를 고르면: 11번 글은 넣지 않고 나이스 22번은 비운다
    const page = await open('screen=sem&n=22&gone=11');
    await paste(page, payload('국어', 'subj:국어', ALL));
    await page.locator('#sgb-neis-panel [data-a="al-num"]').click();
    const p1 = await panel(page);
    check('번호대로 고르면: 못 찾은 번호 11 · 나이스 22번은 비워 둠', /못 찾은 번호 11/.test(p1) && /앞 3명만 넣어 보기/.test(p1), one(p1).slice(0, 200));
    await press(page, 'all');
    const m = await model(page);
    check('번호대로 모두: 12번 ← 12번 글, 22번은 비어 있다', textOf(m, 12) === say(12) && textOf(m, 21) === say(21) && textOf(m, 22) === '' && /줄을 찾지 못한 번호: 11/.test(await panel(page)));
    await page.close();
  }
  {
    // 6-3) 사이트가 1~22번(11번 초안도 있음): 엇갈림이 한쪽뿐이면 묻지 않고 번호대로
    const page = await open('screen=beh&n=22&gone=11');
    await paste(page, payload('행동특성 및 종합의견', 'beh', Array.from({ length: 22 }, (_, i) => i + 1)));
    const p1 = await panel(page);
    check('사이트 번호가 나이스보다 하나 많을 뿐이면 묻지 않는다(11번은 넣지 않음)', !/빈 번호가 있습니다/.test(p1) && /못 찾은 번호 11/.test(p1) && /전출 등\)이라 넣지 않습니다/.test(p1), one(p1).slice(0, 200));
    await press(page, 'all');
    const m = await model(page);
    check('1~10·12~22번 모두 제 번호 글', m.every((r) => r.text === say(r.no)));
    await page.close();
  }
  {
    // 6-4) 사이트 번호 표에서 11번을 '목록에 줄 없음'으로 표시해 보낸 경우: 묻지 않는다
    const page = await open('screen=beh&n=22&gone=11');
    const items = Array.from({ length: 22 }, (_, i) => i + 1).map((no) => (no === 11 ? { no, act: 'g', why: 'gone' } : { no, act: 'p', text: say(no) }));
    await paste(page, N.payload({ col: { id: 'beh', title: '행동특성 및 종합의견' }, items }, { klass: '4학년 1반' }));
    const p1 = await panel(page);
    check('사이트에서 11번을 목록에 줄 없음으로 표시했으면 그대로 맞는다', !/빈 번호/.test(p1) && !/못 찾은 번호/.test(p1) && /찾은 줄 21명/.test(p1), one(p1).slice(0, 200));
    await page.close();
  }
  {
    // 6-5) 세 명이 빠진 반: 나이스 1~6·8~14·16~19·21~23(20명), 사이트 1~20번
    const page = await open('screen=beh&n=23&gone=7,15,20');
    const sites = Array.from({ length: 20 }, (_, i) => i + 1);
    await paste(page, payload('행동특성 및 종합의견', 'beh', sites));
    const p1 = await panel(page);
    check('세 명이 빠져도 묻는다(나이스에 7, 15, 20번이 없음)', /나이스에 7, 15, 20번이 없습니다/.test(p1), one(p1).slice(0, 220));
    await page.locator('#sgb-neis-panel [data-a="al-shift"]').click();
    await press(page, 'all');
    const m = await model(page);
    const want = { 6: 6, 8: 7, 14: 13, 16: 14, 19: 17, 21: 18, 23: 20 };
    const bad = Object.keys(want).filter((no) => textOf(m, +no) !== say(want[no]));
    check('차례대로: 6←6, 8←7, 16←14, 21←18, 23←20번 글', !bad.length && m.every((r) => r.text), JSON.stringify(bad));
    await page.close();
  }
  {
    // 6-6) 표를 끝까지 못 내린 화면: 다 읽지 못했다고 알리고, 빈 번호를 따지지 않는다
    const page = await open('screen=sem&n=22&gone=11&scroll=dead');
    await paste(page, payload('국어', 'subj:국어', ALL));
    const p1 = await panel(page);
    check('Total보다 적게 읽으면 알리고(21명 중 몇 명만), 빈 번호를 묻지 않는다', /나이스 표는 21명인데 \d+명/.test(p1) && !/빈 번호가 있습니다/.test(p1), one(p1).slice(0, 260));
    const info = await page.evaluate(() => {
      let got = '';
      navigator.clipboard.writeText = (t) => { got = t; return Promise.resolve(); };
      document.querySelector('#sgb-neis-panel [data-a="diag"]').click();
      return JSON.parse(got.replace(/^SGB-NEIS-DIAG /, ''));
    });
    check('화면 구조 복사: 읽은 번호·Total·내린 방법이 담긴다', info.ne && info.ne.total === 21 && info.ne.n < 21 && info.moved === 'none' && info.sent && info.sent.n === 21, JSON.stringify({ ne: info.ne, moved: info.moved, sent: info.sent }));
    await page.close();
  }

  check('페이지 오류 없음', !errors.length, errors.slice(0, 3).join(' | '));
  await browser.close();
  server.close();
  console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
