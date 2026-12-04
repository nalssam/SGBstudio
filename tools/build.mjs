// 빌드: src → dist (설치할 것 없음. node tools/build.mjs)
//  dist/index.html + app.css + app.js + data/ + vendor/  … 어느 정적 호스팅에나 그대로 올릴 수 있다
//  dist/artifact.html                                   … Claude 아티팩트용(스타일·스크립트·성취기준 내장)
//  dist/gemini-canvas-{elem,mid,high}.html              … Gemini 캔버스에 붙여넣는 한 파일 판(학교급별, 성취기준 내장)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const TITLE = '생기부 초안 스튜디오';
const DESC = '초·중·고 학교급에 맞춰 생활기록부 초안을 쓰는 교사용 도구. 로그인 없이 쓰고, 자료는 내 브라우저에만 저장됩니다.';
// 공개 주소(공유 미리보기 그림의 주소에 필요): SITE_URL, 없으면 Vercel이 알려 주는 운영 주소
const SITE = (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '')).replace(/\/$/, '');
const css = read('src/styles.css');
// 학교급 그림(Higgsfield로 만든 SVG): 스크립트·이벤트 속성을 걷어 낸 뒤 data URI로 넣는다
function artJs() {
  const out = {};
  for (const k of ['elem', 'mid', 'high']) {
    let svg = read(`assets/${k}.svg`);
    svg = svg.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/<title>[\s\S]*?<\/title>/gi, '').replace(/(xlink:)?href\s*=\s*"(?!#)[^"]*"/gi, '');
    out[k] = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
  }
  return 'window.SGB_ART = ' + JSON.stringify(out) + ';';
}
const VERSION = JSON.parse(read('package.json')).version; // 화면 아래에 보이는 판 번호
const jsFiles = readdirSync(join(root, 'src/js')).filter((f) => f.endsWith('.js')).sort();
const js = [
  '/* fflate (MIT) — https://github.com/101arrowz/fflate */\n' + read('vendor/fflate.min.js'),
  read('data/bank.js'),
  read('data/bank2.js'),
  read('data/bank3.js'),
  artJs(),
  ...jsFiles.map((f) => `/* ── ${f} ── */\n` + read('src/js/' + f).replace(/S\.version = '[^']*';/, `S.version = '${VERSION}';`)),
].join('\n;\n');

const FONT = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700&display=swap">';
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data: blob:",
  "connect-src 'self' https://openrouter.ai https://generativelanguage.googleapis.com https://api.openai.com https://api.anthropic.com http://localhost:* http://127.0.0.1:*",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

// 링크를 공유할 때(카카오톡 등) 보이는 미리보기. 그림 주소는 절대 주소여야 해서 공개 주소를 알 때만 넣는다.
const SHARE = [
  '<meta property="og:type" content="website">',
  '<meta property="og:locale" content="ko_KR">',
  `<meta property="og:site_name" content="${TITLE}">`,
  `<meta property="og:title" content="${TITLE}">`,
  `<meta property="og:description" content="${DESC}">`,
  ...(SITE && existsSync(join(root, 'assets', 'og.png'))
    ? [`<meta property="og:url" content="${SITE}/">`, `<meta property="og:image" content="${SITE}/og.png">`, '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">', `<meta property="og:image:alt" content="${TITLE}: 초등·중등·고등 선택 화면">`, '<meta name="twitter:card" content="summary_large_image">']
    : []),
].join('\n');

const NOSCRIPT = '<noscript><p style="padding:24px">이 도구는 자바스크립트가 켜져 있어야 동작합니다.</p></noscript>';

writeFileSync(join(dist, 'app.css'), css);
// 문법이 틀린 채로 올라가 사이트가 통째로 멈추지 않게(따옴표 하나로도 생긴다)
try { new Script(js, { filename: 'app.js' }); } catch (e) { console.error('app.js 문법 오류: ' + e.message + '\n' + String(e.stack).split('\n').slice(0, 4).join('\n')); process.exit(1); }
writeFileSync(join(dist, 'app.js'), js);
writeFileSync(join(dist, 'index.html'), `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="no-referrer">
<meta name="description" content="${DESC}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f5f5f7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<title>${TITLE}</title>
<link rel="icon" href="favicon.svg" type="image/svg+xml">
${SHARE}
${FONT}
<link rel="stylesheet" href="app.css">
</head>
<body>
<div id="app"></div>
${NOSCRIPT}
<script src="app.js"></script>
</body>
</html>
`);

// 한 파일 판(아티팩트·캔버스): 성취기준 데이터를 글 속에 미리 넣어 두면 따로 불러올 파일이 없다
const esc = (text) => text.replace(/<\/script/gi, '<\\/script');
const stdJs = (k) => esc(read(`data/std-${k}.js`));

// 아티팩트용: 머리·몸통 태그 없이 내용만(게시할 때 틀이 씌워진다)
writeFileSync(join(dist, 'artifact.html'), `<title>${TITLE}</title>
<meta name="claude:viewport-fit-sides" content="cover">
${FONT}
<style>
${css}
</style>
<div id="app"></div>
${NOSCRIPT}
<script>
${['elem', 'mid', 'high'].map(stdJs).join('\n')}
</script>
<script>
${esc(js)}
</script>
`);

// Gemini 캔버스용: 선생님이 복사해 캔버스에 붙여넣는 완결된 HTML(학교급 하나의 성취기준만 담는다)
const CANVAS = {};
for (const k of ['elem', 'mid', 'high']) {
  const file = `gemini-canvas-${k}.html`;
  CANVAS[k] = file;
  writeFileSync(join(dist, file), `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${TITLE}</title>
${FONT}
<style>
${css}
</style>
</head>
<body>
<div id="app"></div>
${NOSCRIPT}
<script>window.SGB_CANVAS = true;</script>
<script>
${stdJs(k)}
</script>
<script>
${esc(js)}
</script>
</body>
</html>
`);
}

// Gemini 캔버스용 가벼운 판(약 1KB): 코드가 길면 Gemini가 다시 쓰다가 멈추므로, 본체는 사이트에서 불러오는 짧은 틀만 붙여넣는다
const HOME = (SITE || 'https://sgbstudio.vercel.app') + '/';
for (const k of ['elem', 'mid', 'high']) {
  writeFileSync(join(dist, `gemini-canvas-lite-${k}.html`), `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${TITLE}</title>
${FONT}
<link rel="stylesheet" href="${HOME}app.css">
</head>
<body>
<div id="app"><p id="sgb-wait" style="padding:32px;font:16px sans-serif">${TITLE}를 불러오는 중입니다…</p></div>
<script>
window.SGB_CANVAS = true;
window.SGB = { base: "${HOME}" };
setTimeout(function () { var w = document.getElementById("sgb-wait"); if (w) w.textContent = "불러오지 못했습니다. 인터넷 연결을 확인하거나 ${HOME} 에서 '파일로 받기'를 이용해 주세요."; }, 12000);
</script>
<script src="${HOME}data/std-${k}.js"></script>
<script src="${HOME}app.js"></script>
</body>
</html>
`);
}

cpSync(join(root, 'data'), join(dist, 'data'), { recursive: true, filter: (p) => !/bank[23]?\.js$/.test(p) });
mkdirSync(join(dist, 'vendor'), { recursive: true });
for (const f of ['pdf.min.js', 'pdf.worker.min.js', 'cmaps.js', 'pdfjs-LICENSE.txt', 'cmaps-LICENSE.txt', 'fflate-LICENSE.txt']) cpSync(join(root, 'vendor', f), join(dist, 'vendor', f));

for (const f of ['favicon.svg', 'og.png']) if (existsSync(join(root, 'assets', f))) cpSync(join(root, 'assets', f), join(dist, f));

const kb = (s) => (Buffer.byteLength(s) / 1024).toFixed(0) + 'KB';
console.log(`dist/app.js ${kb(js)} · app.css ${kb(css)} · artifact.html ${kb(readFileSync(join(dist, 'artifact.html'), 'utf8'))} · canvas ${Object.values(CANVAS).map((f) => kb(readFileSync(join(dist, f), 'utf8'))).join('/')}`);
// 호스팅(Vercel)에는 아티팩트용 조각을 올리지 않는다
// 실습용 가상 자료(초6·중3·고1, 가상 학생 20명): dist/practice/*.zip
{
  const { createRequire } = await import('node:module');
  const practice = createRequire(import.meta.url)('./practice.cjs');
  const made = practice.writeAll(join(dist, 'practice'));
  console.log('dist/practice ' + made.map((m) => `${m.name} ${Math.round(m.bytes / 1024)}KB`).join(' · '));
}
if (process.env.VERCEL) rmSync(join(dist, 'artifact.html'));
