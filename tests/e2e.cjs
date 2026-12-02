// 화면 점검: node tests/e2e.cjs [--shots <폴더>] [--file]
// 실제 브라우저로 dist/를 열어 주요 흐름을 따라가며 오류를 모은다.
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');
const { serve } = require('./serve.cjs');

const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : null;
const useFile = args.includes('--file');
const root = path.join(__dirname, '..');
let failed = 0;
const check = (name, ok, extra) => { if (!ok) failed += 1; console.log(`${ok ? '✓' : '✗'} ${name}${extra ? ' — ' + extra : ''}`); };

(async () => {
  const { server, url } = await serve(path.join(root, 'dist'));
  const base = useFile ? 'file://' + path.join(root, 'dist', 'index.html') : url + '/index.html';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1320, height: 900 }, deviceScaleFactor: 1, locale: 'ko-KR' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const shot = async (name, opts) => { if (shotsDir) { fs.mkdirSync(shotsDir, { recursive: true }); await page.screenshot(Object.assign({ path: path.join(shotsDir, name + '.png') }, opts)); } };
  const go = async (id) => { await page.click(`.nav-item[data-v="${id}"]`); await page.waitForTimeout(150); };

  await page.goto(base);
  await page.waitForSelector('.gate-card');
  check('입장 화면: 초·중·고 세 갈래와 유치원·특수교육', await page.locator('.gate-grid .gate-card').count() === 3 && await page.locator('.gate-more .gate-card').count() === 2);
  check('입장 화면에는 길잡이가 없다', !(await page.locator('.side').isVisible()));
  await shot('00-gate');
  await page.locator('.gate-grade[data-school="elem"][data-grade="3"]').click();
  await page.waitForSelector('.nav-item');
  check('시작 화면이 뜬다', await page.locator('.hero h1').count() === 1);
  check('초등 길잡이: 교과·창체·행발·점검', (await page.locator('.nav-item .nm').allTextContents()).join(',') === '시작,평가 설정,AI 연결,학생 자료,평가 입력,교과,창체,행발,점검,내보내기');
  check('예시 자료가 채워진다', await page.evaluate(() => SGB.store.state.subjects.length) === 4);
  await shot('01-start');

  // 평가 설정
  await go('assess');
  check('과목 카드 4개', await page.locator('.subject-card').count() === 4);
  await page.locator('.item-sum').first().click();
  await page.waitForTimeout(100);
  check('단계별 기준 문장 4칸', await page.locator('.item.open .lv-row').count() === 4);
  await shot('02-assess');
  // 성취기준 고르기
  await page.locator('.subject-card').first().getByText('성취기준에서 추가').click();
  await page.waitForSelector('.pick-list .check');
  check('성취기준 목록을 불러온다', await page.locator('.pick-list .check').count() > 3);
  await shot('03-pick');
  await page.locator('.pick-list .check input').nth(1).check();
  await page.getByText('평가 항목 만들기').click();
  await page.waitForTimeout(150);
  check('평가 항목이 추가된다', await page.evaluate(() => SGB.store.state.subjects[0].items.length) === 4);
  // 척도 바꾸기 → 상중하
  await page.locator('.scale-opt').nth(3).click();
  await page.waitForTimeout(100);
  if (await page.locator('.modal').count()) { await page.locator('.modal-foot .btn.primary').click(); await page.waitForTimeout(150); }
  check('척도가 상·중·하로 바뀐다', await page.evaluate(() => SGB.store.state.scale.labels.join('')) === '상중하');
  check('기준 문장도 3칸으로', await page.evaluate(() => SGB.store.state.subjects[0].items.every((i) => i.levels.length === 3)));
  await page.locator('.scale-opt').nth(0).click();
  await page.waitForTimeout(100);
  if (await page.locator('.modal').count()) { await page.locator('.modal-foot .btn.primary').click(); await page.waitForTimeout(150); }
  check('4단계로 되돌린다', await page.evaluate(() => SGB.store.state.scale.labels.length) === 4);

  // 평가 입력: 끌어서 수준 정하기
  await go('grade');
  await page.waitForSelector('.chart svg');
  await shot('04-grade');
  const itemId = await page.evaluate(() => SGB.store.state.subjects[0].items[0].id);
  const box = await page.locator('.chart svg').first().boundingBox();
  const geo = await page.evaluate(() => {
    const svg = document.querySelector('.chart svg');
    const cols = svg.querySelectorAll('.col');
    const r0 = cols[0].querySelector('.focus').getBoundingClientRect();
    const r1 = cols[1].querySelector('.focus').getBoundingClientRect();
    return { x0: r0.left + r0.width / 2, colW: r1.left - r0.left, top: r0.top, h: r0.height };
  });
  // 1번 학생: 맨 위(가장 높은 단계)에서 눌러 아래로 끌어 가장 낮은 단계까지
  await page.mouse.move(geo.x0, geo.top + 8);
  await page.mouse.down();
  await page.mouse.move(geo.x0, geo.top + geo.h - 40, { steps: 6 });
  await page.mouse.up();
  check('끌어서 가장 낮은 단계로', await page.evaluate((id) => SGB.store.levelOf(id, 1), itemId) === 3);
  // 옆으로 쓸기: 2번~8번을 가장 높은 단계로
  await page.mouse.move(geo.x0 + geo.colW, geo.top + 10);
  await page.mouse.down();
  await page.mouse.move(geo.x0 + geo.colW * 7, geo.top + 12, { steps: 3 });
  await page.mouse.up();
  check('옆으로 쓸어 여러 학생을 한 번에', await page.evaluate((id) => [2, 3, 4, 5, 6, 7, 8].every((n) => SGB.store.levelOf(id, n) === 0), itemId));
  // 맨 아래로 내려 지우기
  await page.mouse.move(geo.x0 + geo.colW * 2, geo.top + 10);
  await page.mouse.down();
  await page.mouse.move(geo.x0 + geo.colW * 2, geo.top + geo.h - 4, { steps: 4 });
  await page.mouse.up();
  check('맨 아래로 내리면 지워진다', await page.evaluate((id) => SGB.store.levelOf(id, 3), itemId) === null);
  // 글쇠
  await page.locator('.chart svg').first().locator('.col').nth(2).focus();
  await page.keyboard.press('2');
  check('숫자 글쇠로 단계 정하기', await page.evaluate((id) => SGB.store.levelOf(id, 3), itemId) === 1);
  await shot('05-grade-drag');
  await page.locator('.seg button', { hasText: '학생별' }).click();
  await page.waitForSelector('.split .chart svg');
  await shot('06-grade-student');
  await page.locator('.seg button', { hasText: '항목별' }).click();
  await page.waitForSelector('.chart svg');
  void box;
  // 빈칸 채우기: 아직 평가하지 않은 학생만 한 번에
  await page.evaluate((id) => { SGB.store.setGrade(id, 5, null); SGB.store.setGrade(id, 6, null); SGB.app.refresh(); }, itemId);
  await page.locator('.item-card').first().locator('.qbtn', { hasText: '보통' }).click();
  check('빈칸 채우기 단추로 미평가 학생만 채운다', await page.evaluate((id) => [SGB.store.levelOf(id, 5), SGB.store.levelOf(id, 6), SGB.store.levelOf(id, 1)].join(','), itemId) === '2,2,3');

  // 교과 초안: 단추 한 번으로 전체 학생 × 전체 과목
  await go('subject');
  await page.locator('.view-head .btn', { hasText: '전체 학생 초안 만들기' }).click();
  await page.waitForTimeout(200);
  check('묻는 창 없이 바로 만든다', (await page.locator('.modal').count()) === 0);
  const all = await page.evaluate(() => ({ p: SGB.store.progress(), n: SGB.store.students().length, s: SGB.store.state.subjects.length }));
  check('전체 학생 × 전체 과목 초안이 한 번에 만들어진다', all.p.subj === all.n * all.s && all.p.subj === 96, `${all.p.subj}/${all.p.subjCells}`);
  const draft = await page.evaluate(() => { const s = SGB.store.state.subjects[0]; return (SGB.store.draft('subj', s.id, 7) || {}).t || ''; });
  check('교과 초안이 만들어진다', draft.length > 20, draft.slice(0, 60));
  check('초안이 명사형으로 끝난다', /[함음임됨][.]$/.test(draft));
  check('문장 사이는 한 칸', !/ {2}/.test(draft) && !/[.][가-힣]/.test(draft));
  // 평가하지 않은 과목(24번 과학)은 기본 단계로 쓰고 표시한다
  const sci = await page.evaluate(() => { const s = SGB.store.state.subjects.find((x) => x.name === '과학'); const d = SGB.store.draft('subj', s.id, 24); return { t: (d && d.t) || '', fill: d && d.fill, base: SGB.engine.subjectDraft(s, 24, { fill: 1 }) }; });
  check("평가하지 않은 항목은 기본 단계('잘함') 기준으로 쓴다", sci.t.length > 20 && sci.fill === 2 && sci.t === sci.base, sci.t.slice(0, 50));
  const assumedN = await page.evaluate(() => { let n = 0; for (const s of SGB.store.state.subjects) for (const no of SGB.store.students()) if (SGB.engine.assumed(s, no)) n += 1; return n; });
  check('미평가 초안이 몇 개인지 알려 준다', assumedN >= 1 && (await page.locator('.notice.warn', { hasText: `평가를 입력하지 않은 항목이 든 초안이 ${assumedN}개` }).count()) === 1, `${assumedN}개`);
  await page.locator('.stu[data-no="24"]').click();
  await page.waitForTimeout(100);
  check("미평가 초안에 표시가 붙는다", (await page.locator('.drow[data-subject="과학"] .tag.warn', { hasText: "미평가 · '잘함' 기준" }).count()) === 1);
  await page.locator('.stu[data-no="7"]').click();
  await page.waitForTimeout(100);
  await shot('07-subject');
  check('확인 단추가 없다', (await page.locator('.okbtn').count()) === 0 && (await page.getByText('확인 전').count()) === 0 && (await page.getByText('이 학생 모두 확인').count()) === 0);
  // 미평가 항목을 쓰지 않기로 하면 그 초안은 비워진다
  await page.locator('select[aria-label="미평가 항목"]').selectOption('none');
  await page.waitForTimeout(150);
  check('미평가 항목을 쓰지 않으면 그 칸은 비운다', await page.evaluate(() => SGB.store.progress().subj) === 95);
  await page.locator('select[aria-label="미평가 항목"]').selectOption('auto');
  await page.waitForTimeout(150);
  await page.locator('.view-head .btn', { hasText: '전체 학생 초안 만들기' }).click();
  await page.waitForTimeout(150);
  check('다시 기본 단계로 바꾸면 한 번에 채워진다', await page.evaluate(() => SGB.store.progress().subj) === 96);
  // 손본 초안은 그대로 둔다
  await page.locator('.drow[data-subject="국어"] textarea').fill('직접 고쳐 쓴 글임.');
  await page.locator('.view-head .btn', { hasText: '전체 학생 초안 만들기' }).click();
  await page.waitForTimeout(150);
  check('손본 초안은 다시 만들어도 그대로 둔다', await page.evaluate(() => { const s = SGB.store.state.subjects[0]; return SGB.store.draft('subj', s.id, 7).t; }) === '직접 고쳐 쓴 글임.');
  // 평가가 바뀌면 손대지 않은 초안은 바로 따라 바뀐다
  const follow = await page.evaluate(() => {
    const s = SGB.store.state.subjects[1];
    const before = SGB.store.draft('subj', s.id, 7).t;
    SGB.store.setGrade(s.items[0].id, 7, 0); SGB.store.markStale(s.id, 7);
    SGB.app.refresh();
    return { before, after: SGB.store.draft('subj', s.id, 7).t, want: SGB.engine.subjectDraft(s, 7) };
  });
  check('평가를 바꾸면 손대지 않은 초안이 따라 바뀐다', follow.after === follow.want && follow.after !== follow.before);
  // 과목별 보기
  await page.locator('.sumbar .seg button', { hasText: '과목별' }).click();
  await page.waitForTimeout(150);
  check('과목별 보기: 한 과목의 전체 학생이 보인다', (await page.locator('.drow').count()) === 24 && (await page.locator('.tabs .tab').count()) === 4);
  check('과목별 보기: 같은 글을 쓰는 학생 수를 알려 준다', (await page.locator('.drow .tag', { hasText: /같은 글 \d+명/ }).count()) > 2);
  await shot('07b-subject-by-subject');
  await page.locator('.sumbar .seg button', { hasText: '학생별' }).click();
  await page.waitForTimeout(100);
  // 평가 입력: 모든 과목의 빈칸을 한꺼번에
  await go('grade');
  await page.locator('.view-head .btn', { hasText: '빈칸 한꺼번에 채우기' }).click();
  await page.locator('.modal .seg button', { hasText: '모든 과목' }).click();
  await page.locator('.modal-foot .btn.primary').click();
  await page.waitForTimeout(150);
  const pg = await page.evaluate(() => SGB.store.progress());
  check('모든 과목의 빈칸을 한꺼번에 채운다', pg.graded === pg.gradeCells, `${pg.graded}/${pg.gradeCells}`);
  await go('subject');
  check('평가를 채우면 미평가 표시가 사라진다', (await page.locator('.notice.warn', { hasText: '평가를 입력하지 않은' }).count()) === 0 && await page.evaluate(() => { const s = SGB.store.state.subjects.find((x) => x.name === '과학'); return !SGB.store.draft('subj', s.id, 24).fill; }));

  // 창체
  await go('activity');
  await page.locator('.stu-pane .btn', { hasText: '전체' }).click();
  await page.locator('.sent').nth(1).click();
  await page.waitForTimeout(100);
  const act = await page.evaluate(() => (SGB.store.draft('act', 'auto', 12) || {}).t || '');
  check('예시 문장이 선택한 학생 모두에게 이어진다', /학급 규칙을 정하는 과정/.test(act), act.slice(0, 70));
  check('이어 붙인 문장 띄어쓰기', /함\. [가-힣]/.test(act) && !/ {2}/.test(act));
  await page.locator('.sent').nth(1).click();
  await page.waitForTimeout(100);
  check('다시 누르면 빠진다', !/학급 규칙을 정하는 과정/.test(await page.evaluate(() => (SGB.store.draft('act', 'auto', 12) || {}).t || '')));
  await page.locator('.stu-pane .btn', { hasText: '해제' }).click();
  await page.locator('.stu[data-no="2"]').click();
  await shot('08-activity');

  // 행발
  await go('behavior');
  await page.locator('.stu[data-no="9"]').click();
  await page.waitForTimeout(100);
  await page.locator('.chip', { hasText: '배려심' }).click();
  await page.locator('.chip', { hasText: '끈기' }).click();
  await page.locator('input[aria-label="추가 키워드"]').fill('리더십');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  const beh = await page.evaluate(() => (SGB.store.draft('beh', null, 9) || {}).t || '');
  check('키워드로 행발 초안이 바로 만들어진다', beh.length > 30 && /리더십이 꾸준히 드러남/.test(beh), beh.slice(0, 80));
  await shot('09-behavior');

  // 점검
  await go('check');
  check('점검 화면: 요약 네 칸', await page.locator('.grid-4 .stat').count() === 4);
  const audit = await page.evaluate(() => { const a = SGB.audit(); return { pairs: a.pairs.length, filled: a.filled }; });
  check('점검: 비슷한 글 쌍을 찾는다(예시 자료는 같은 기준 문장이 많다)', audit.pairs > 0, JSON.stringify(audit));
  await shot('09b-check');
  await page.locator('.issue, .pair .chip').first().click();
  await page.waitForTimeout(150);
  check('점검 항목을 누르면 고칠 화면으로 간다', ['subject', 'activity', 'behavior'].includes(await page.evaluate(() => SGB.app.view)));

  // 내보내기
  await go('export');
  check('내보내기 표가 보인다', await page.locator('.tbl tbody tr').count() === 24);
  check('초등은 자율·동아리 통합 칸', await page.locator('.tbl th', { hasText: '통합' }).count() >= 1);
  await shot('10-export');
  const tsv = await page.evaluate(() => { const t = SGB.buildExportTable(); return t.cols.length; });
  check('표 열 구성', tsv >= 7, String(tsv));

  check('엑셀 만들기', await page.evaluate(() => { const t = SGB.buildExportTable(); const u8 = SGB.xlsx.write([{ name: 'a', rows: [['번호'], [1]] }]); return u8.length > 500 && t.rows.length === 24; }));
  check('나이스 옮기기 안내', await page.locator('section.card', { hasText: '나이스로 옮기는 순서' }).first().locator('ol.steps li').count() === 4);

  // 나이스 자동 입력 카드: 번호 표로 줄 맞추기, 스크립트 만들기
  check('나이스 자동 입력 카드가 있다', await page.locator('.neis-card').count() === 1);
  const chipCls = () => page.locator('.neis-card .nchips .nchip').evaluateAll((els) => els.slice(0, 6).map((e) => e.className.replace('nchip ', '')).join(','));
  const before = await chipCls();
  await page.locator('.neis-card .nchips .nchip').nth(2).click();
  await page.locator('.neis-card .nchips .nchip').nth(4).click();
  await page.locator('.neis-card .nchips .nchip').nth(4).click();
  const after = await chipCls();
  check('번호를 누르면 전출 등·목록에 줄 없음으로 바뀐다', before !== after && after.split(',')[2] === 'm' && after.split(',')[4] === 'g', before + ' → ' + after);
  const ahk = await page.evaluate(() => { const n = SGB.store.state.neis; const t = SGB.buildExportTable(); const ci = Math.max(0, t.cols.findIndex((c) => c.id === n.col)); const plan = SGB.neis.plan(t, ci, n, { limit: () => 0, bytes: SGB.ko.bytes }); return SGB.neis.script(plan, n, { klass: SGB.store.classLabel() }); });
  check('스크립트: BOM·v2 선언·건너뜀 줄', ahk.charCodeAt(0) === 0xfeff && /#Requires AutoHotkey v2\.0/.test(ahk) && /SgbRow\(3, "s"\)/.test(ahk) && /SgbRow\(5, "g"\)/.test(ahk));
  // 바로 넣기(즐겨찾기 단추): 끌어다 놓을 단추와 나이스용 복사
  check('바로 넣기: 즐겨찾기 단추(javascript:)와 나이스용 복사 단추가 있다', (await page.locator('.neis-card a.neis-mark').getAttribute('href')).startsWith('javascript:') && await page.getByRole('button', { name: '나이스용 복사' }).count() === 1);
  const pay = await page.evaluate(async () => { const t = SGB.buildExportTable(); const n = SGB.store.state.neis; const ci = Math.max(0, t.cols.findIndex((c) => c.id === n.col)); return SGB.neis.payload(SGB.neis.plan(t, ci, n, {}), {}); });
  check('나이스용 복사: 번호와 글만 담는다(이름 없음)', pay.startsWith('SGBNEIS1') && JSON.parse(pay.slice(8)).items.every((x) => Object.keys(x).join() === 'no,text'));
  await shot('10b-neis');
  await page.locator('.neis-card details.neis-ahk > summary').click();
  await page.locator('.neis-card .seg button', { hasText: '↓' }).click();
  check('이동 키를 ↓로 바꾸면 스크립트에 반영된다', await page.evaluate(() => SGB.neis.nextKeys(SGB.store.state.neis)) === '{Down}');
  // 스크립트 내려받기: UTF-8(BOM)·CRLF 파일로 저장된다
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '스크립트 받기 (.ahk)' }).click()]);
  const saved = fs.readFileSync(await dl.path());
  const text = saved.toString('utf8');
  check('스크립트 파일: UTF-8 BOM·AutoHotkey v2·CRLF', saved[0] === 0xef && saved[1] === 0xbb && saved[2] === 0xbf && /^\uFEFF#Requires AutoHotkey v2\.0\r\n/.test(text) && !/[^\r]\n/.test(text));
  check('스크립트 파일: 이동 키·건너뜀·목록에 없는 줄이 들어 있다', /NEXT_KEYS := "\{Down\}"/.test(text) && /SgbRow\(3, "s"\)/.test(text) && /SgbRow\(5, "g"\)/.test(text) && /F7::SgbStart\(TEST_COUNT\)/.test(text));
  const rowNos = (text.match(/^SgbRow\((\d+),/gm) || []).map((x) => +/\d+/.exec(x)[0]);
  check('스크립트 파일: 학생은 번호로만 적힌다(1~24번 차례대로)', rowNos.length === 24 && rowNos.every((n, k) => n === k + 1), rowNos.join(','));

  // AI 연결 화면(길잡이의 AI 단추)
  const aiCard = (title) => page.locator('.ai-card').filter({ has: page.locator('h2', { hasText: title }) });
  await page.locator('.pill-btn').click();
  await page.waitForSelector('.ai-panel .ai-card');
  check('AI 연결: 길잡이에서 현재 화면으로 표시된다', (await page.locator('.nav-item[aria-current="page"]').getAttribute('data-v')) === 'ai');
  check('AI 연결 화면: 제미나이·클로드·ChatGPT·OpenCode·OpenRouter 카드', await page.locator('.ai-card').count() >= 5);
  check('제미나이: 캔버스용 코드 복사 단추와 API 키 받기 링크', await aiCard('Google Gemini').locator('button', { hasText: '캔버스용 코드 복사' }).count() === 1 && (await aiCard('Google Gemini').locator('a[href^="https://aistudio.google.com"]').count()) >= 1);
  check('클로드: 로그인·아티팩트 열기·키 받기 링크', (await aiCard('Claude').locator('a[href^="https://claude.ai/artifact"]').count()) === 1 && (await aiCard('Claude').locator('a[href^="https://claude.ai/login"]').count()) >= 1 && (await aiCard('Claude').locator('a[href^="https://platform.claude.com"]').count()) >= 1);
  check('ChatGPT: 열기와 키 받기 링크', (await aiCard('ChatGPT').locator('a[href^="https://chatgpt.com"]').count()) >= 1 && (await aiCard('ChatGPT').locator('a[href^="https://platform.openai.com"]').count()) >= 1);
  check('OpenCode: 실행 명령을 보여 준다', /opencode serve .*--cors/.test(await page.locator('.ai-card .cmd code').first().textContent()));
  check('바깥 링크는 새 창에서 안전하게 열린다', await page.locator('.ai-card a[href^="http"]').evaluateAll((as) => as.length > 8 && as.every((a) => a.target === '_blank' && /noopener/.test(a.rel))));
  await shot('11-ai');

  // 중학교 1학년(자유학기) 과목 담당 → 새 반
  await page.locator('.level-btn').click();
  await page.locator('.menu button', { hasText: '학교급·학년 다시 고르기' }).click();
  await page.waitForSelector('.gate-card');
  await page.locator('.gate-card[data-level="mid"] .seg button', { hasText: '모두' }).click();
  await page.locator('.gate-grade[data-school="mid"][data-grade="1"]').click();
  await page.waitForSelector('.nav-item');
  const mid = await page.evaluate(() => ({ m: SGB.store.state.meta, scale: SGB.store.state.scale.labels.join(''), nav: [...document.querySelectorAll('.nav-item .nm')].map((x) => x.textContent).join(',') }));
  check('중1 입장: 예시 자료는 비우고 A~E 척도', mid.m.school === 'mid' && mid.m.freeSem && mid.scale === 'ABCDE' && !mid.m.demo, JSON.stringify(mid.m));
  check('중학교 길잡이: 세특·행특', mid.nav === '시작,평가 설정,AI 연결,학생 자료,성취도 입력,세특,창체,행특,점검,내보내기', mid.nav);
  await shot('40-mid-start');
  await page.evaluate(() => { const s = SGB.store.addSubject('과학'); SGB.store.addItem(s.id, { area: '물질의 구성', element: '원소와 원자 모형 탐구', stds: [{ code: '9과05-01', text: '물질을 구성하는 기본 성분을 원소로 설명할 수 있다.' }] }); SGB.store.state.meta.count = 6; SGB.store.touch(); });
  await go('activity');
  check('자유학기활동 탭(1,000자)', await page.locator('.tab', { hasText: '자유학기활동' }).count() === 1);
  await page.locator('.stu-pane .btn', { hasText: '전체' }).click();
  await page.locator('textarea[aria-label="활동 이름"]').fill('학교폭력 예방 교육, 학급 자치회의');
  await page.locator('.btn', { hasText: '선택한 학생에 넣기' }).click();
  await page.waitForTimeout(100);
  const kw = await page.evaluate(() => [1, 2, 3].map((n) => (SGB.store.draft('act', 'auto', n) || {}).t || ''));
  check('활동 이름 넣기: 학생마다 다른 문장 틀', kw.every((t) => /학교폭력 예방 교육/.test(t)) && new Set(kw).size === 3, kw[0].slice(0, 60));
  await shot('41-mid-activity');
  await go('subject');
  await page.locator('.btn', { hasText: '전체 학생 초안 만들기' }).first().click();
  await page.waitForTimeout(150);
  check('세특 화면 이름', (await page.locator('.view-head h1').textContent()) === '세특');
  await page.locator('.drow .btn', { hasText: '구조로 쓰기' }).first().click();
  await page.waitForSelector('.build');
  await page.locator('.build .chip', { hasText: '모둠 탐구' }).click();
  await page.locator('.build textarea').fill('원자 모형을 비교하며 모형의 한계를 스스로 찾아 설명했다');
  await page.locator('.build .chip', { hasText: '개념을 정확히 이해하고 설명하는 능력' }).click();
  await shot('42-mid-builder');
  await page.locator('.modal-foot .btn', { hasText: '초안을 이것으로 바꾸기' }).click();
  await page.waitForTimeout(100);
  const se = await page.evaluate(() => { const s = SGB.store.state.subjects[0]; return (SGB.store.draft('subj', s.id, 1) || {}).t || ''; });
  check('구조로 쓰기: 네 칸이 세특이 된다', /주제로 한 수업에서 모둠 탐구/.test(se) && /한계를 스스로 찾아 설명했음|설명함/.test(se), se.slice(0, 90));
  // 같은 평가 설정으로 새 반
  await page.locator('.level-btn').click();
  await page.locator('.menu button', { hasText: '새 반 만들기' }).click();
  await page.locator('.modal input[aria-label="반"]').fill('5');
  await page.locator('.modal-foot .btn.primary').click();
  await page.waitForTimeout(150);
  const ws = await page.evaluate(() => ({ n: SGB.store.workspaces().length, klass: SGB.store.state.meta.klass, subj: SGB.store.state.subjects.length, drafts: SGB.store.progress().drafts }));
  check('새 반: 평가 설정은 가져오고 초안은 비운다', ws.n >= 2 && ws.klass === '5' && ws.subj === 1 && ws.drafts === 0, JSON.stringify(ws));

  // 고등학교 2학년 과목 담당: 세특만, 고교 금지어 점검
  await page.locator('.level-btn').click();
  await page.locator('.menu button', { hasText: '학교급·학년 다시 고르기' }).click();
  await page.waitForSelector('.gate-card');
  await shot('43-gate-again');
  await page.locator('.gate-card[data-level="high"] .seg button', { hasText: '과목 담당' }).click();
  await page.locator('.gate-grade[data-school="high"][data-grade="2"]').click();
  await page.waitForSelector('.nav-item');
  const high = await page.evaluate(() => [...document.querySelectorAll('.nav-item .nm')].map((x) => x.textContent).join(','));
  check('고등 과목 담당 길잡이: 창체·행특 없음', high === '시작,평가 설정,AI 연결,학생 자료,성취도 입력,세특,점검,내보내기', high);
  await shot('50-high-start');
  await page.evaluate(() => { const s = SGB.store.addSubject('통합과학'); SGB.store.addItem(s.id, { element: '탐구' }); SGB.store.state.meta.count = 4; SGB.store.setDraft('subj', s.id, 1, { t: '한빛고등학교 축제에서 실험을 발표하고 모의고사 성적이 오름.', src: 'edit' }); SGB.store.touch(); });
  await go('check');
  const hi = await page.evaluate(() => SGB.audit().issues.filter((x) => x.kind === 'rule').map((x) => x.word));
  check('고등 점검: 학교명·모의고사', hi.includes('한빛고등학교') && hi.includes('모의고사'), hi.join(','));
  await shot('51-high-check');

  // 다시 열어도 자료가 남는다

  await page.evaluate(() => SGB.store.saveNow());
  await page.reload();
  await page.waitForSelector('.nav-item');
  check('새로 고쳐도 자료가 남는다(입장 화면 없이 바로)', await page.evaluate(() => { const s = SGB.store.state.subjects[0]; return SGB.app.view !== 'gate' && /모의고사/.test((SGB.store.draft('subj', s.id, 1) || {}).t || ''); }));
  // 보관된 중학교 반으로 돌아가기
  const back = await page.evaluate(() => { const w = SGB.store.workspaces().find((x) => x.school === 'mid' && x.klass === '1'); const ok = SGB.store.switchWs(w.id); SGB.app.show('start'); return ok && SGB.store.state.meta.school === 'mid' && SGB.store.progress().drafts > 0; });
  check('보관된 반으로 돌아가면 자료가 그대로', back);

  // 좁은 화면
  await page.setViewportSize({ width: 400, height: 820 });
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('휴대전화 너비에서 옆으로 넘치지 않는다(시작)', overflow <= 1, String(overflow));
  await shot('20-mobile-start', { fullPage: true });
  for (const id of ['assess', 'grade', 'subject', 'activity', 'behavior', 'check', 'export']) {
    await page.click(`.nav-item[data-v="${id}"]`);
    await page.waitForTimeout(200);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`휴대전화 너비에서 옆으로 넘치지 않는다(${id})`, o <= 1, String(o));
    if (id === 'grade' || id === 'subject') await shot('21-mobile-' + id);
  }

  // 어두운 화면
  await page.setViewportSize({ width: 1320, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.click('.nav-item[data-v="start"]');
  await page.waitForTimeout(200);
  await shot('30-dark-start');
  await page.click('.nav-item[data-v="grade"]');
  await page.waitForTimeout(200);
  await shot('31-dark-grade');

  check('콘솔 오류 없음', errors.length === 0, errors.slice(0, 5).join(' | '));
  await browser.close();
  server.close();
  console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
