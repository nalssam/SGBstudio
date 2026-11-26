// 공유 미리보기 그림(assets/og.png, 1200×630)을 입장 화면에서 만든다.
//  node tools/build.mjs && node tools/make-og.cjs   (Playwright 필요)  → 다시 node tools/build.mjs 로 dist에 넣는다
const path = require('node:path');
const { chromium } = require('playwright');
const { serve } = require('../tests/serve.cjs');

(async () => {
  const root = path.join(__dirname, '..');
  const { server, url } = await serve(path.join(root, 'dist'));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, locale: 'ko-KR', colorScheme: 'light', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(url + '/index.html');
  await page.waitForSelector('.gate-card');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(root, 'assets', 'og.png') });
  await browser.close();
  server.close();
  console.log('assets/og.png 만듦');
})();
