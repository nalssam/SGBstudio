// 문서 읽기 점검: node tests/parse-probe.cjs <파일...> [--dump] [--rec] [--sum] [--full]
const path = require('node:path');
const { chromium } = require('playwright');
const { serve } = require('./serve.cjs');

(async () => {
  const args = process.argv.slice(2);
  const dump = args.includes('--dump');
  const rec = args.includes('--rec');
  const full = args.includes('--full'); // 자르지 않고 모두 출력(고치기 전후 비교용)
  const files = args.filter((a, i) => !a.startsWith('--') && !['--school', '--grade'].includes(args[i - 1]));
  const { server, url } = await serve(path.join(__dirname, '..'));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log('  [console]', m.text()); });
  page.on('pageerror', (e) => console.log('  [pageerror]', e.message));
  await page.goto(url + '/tests/harness.html');
  // 앱과 같은 조건으로: 성취기준 낱말 모음과 코드 찾기를 함께 쓴다(--school elem|mid|high, --grade n)
  const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
  const school = opt('--school', 'elem');
  const grade = Number(opt('--grade', 3));
  await page.evaluate((k) => SGB.data.load(k).catch(() => null), school);
  for (const f of files) {
    const abs = path.resolve(f);
    const out = await page.evaluate(async ({ abs, dump, rec, full, school, grade }) => {
      const t0 = performance.now();
      try {
        const u8 = new Uint8Array(await (await fetch('/abs' + encodeURI(abs))).arrayBuffer());
        const res = await SGB.parse.bytes(u8, abs, { vocab: SGB.data.vocab() });
        const tables = res.blocks.filter((b) => b.type === 'table');
        const o = {
          ok: true, kind: res.kind, ms: Math.round(performance.now() - t0), blocks: res.blocks.length,
          paragraphs: res.blocks.filter((b) => b.type === 'p').length,
          tables: tables.map((t) => `${t.rows}x${t.cols}(${t.cells.length})`),
        };
        if (dump) o.text = SGB.parse.toText(res.blocks, full ? 1e9 : 6000);
        if (rec && SGB.parse.recognize) {
          const names = SGB.data.subjectNames(school, grade);
          o.rec = SGB.parse.recognize(res.blocks, { lookup: SGB.data.lookup, subjectNames: names.concat(SGB.parse.DEFAULT_SUBJECTS.filter((n) => !names.includes(n))) });
        }
        return o;
      } catch (e) {
        return { ok: false, error: String(e && e.message || e), stack: String(e && e.stack || '').split('\n').slice(0, 4).join(' | ') };
      }
    }, { abs, dump, rec, full, school, grade });
    console.log('■', path.basename(f));
    if (!out.ok) { console.log('   ERROR:', out.error, out.stack); continue; }
    console.log(`   ${out.kind} · ${out.ms}ms · 블록 ${out.blocks} (문단 ${out.paragraphs}, 표 ${out.tables.length}) ${out.tables.slice(0, 12).join(' ')}`);
    if (out.text) console.log(out.text.split('\n').map((l) => '   ' + (full ? l : l.slice(0, 260))).join('\n'));
    if (out.rec && args.includes('--sum')) {
      const r = out.rec;
      console.log(`   인식: 항목 ${r.count} · 단계 [${r.labels.join(', ')}] · 단서 ${JSON.stringify(r.hints)}`);
      for (const s of r.subjects) {
        const lv = s.items.filter((i) => Object.keys(i.levels).length >= 2).length;
        const coded = s.items.filter((i) => i.stds.some((x) => x.code)).length;
        console.log(`     - ${s.name}: ${s.items.length}개 (단계 있음 ${lv}, 코드 있음 ${coded})  예) ${(s.items[0].element || s.items[0].stdRaw || '').slice(0, 50)}`);
      }
    } else if (out.rec) console.log(full ? JSON.stringify(out.rec, null, 1) : JSON.stringify(out.rec, null, 1).slice(0, 9000));
  }
  await browser.close();
  server.close();
})();
