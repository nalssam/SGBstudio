// 한국어 글자표(CMap)를 파일 하나로 묶기: node tools/pack-cmaps.mjs <pdfjs-dist/cmaps 폴더>
// PDF 가운데에는 글자표를 문서에 넣지 않고 이름(KSCms-UHC-H 등)만 적어 둔 것이 있다. pdf.js는 이런 글자표를
// 낱개 파일(.bcmap)로 내려받는데, 파일을 직접 열었을 때(file://)나 정해진 형식만 올릴 수 있는 곳에서는 받을 수 없다.
// 그래서 한국어에 필요한 것만 골라 스크립트 하나(vendor/cmaps.js)로 묶어 둔다.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.argv[2];
if (!dir) { console.error('pdfjs-dist의 cmaps 폴더 경로가 필요합니다.'); process.exit(1); }
const pick = (f) => /^(Adobe-Korea1-|KSC|UniKS-).*\.bcmap$/.test(f);
const out = {};
for (const f of readdirSync(dir).filter(pick).sort()) out[f.replace(/\.bcmap$/, '')] = readFileSync(join(dir, f)).toString('base64');
const body = '/* Adobe CMap 자료 가운데 한국어 글자표(pdf.js 3.11.174에 포함된 것)를 한 파일로 묶었다. 라이선스: cmaps-LICENSE.txt (BSD 3-Clause) */\n' +
  'window.SGB_CMAPS = ' + JSON.stringify(out) + ';\n';
writeFileSync(join(root, 'vendor/cmaps.js'), body);
console.log(`vendor/cmaps.js: 글자표 ${Object.keys(out).length}개, ${(body.length / 1024).toFixed(0)}KB`);
