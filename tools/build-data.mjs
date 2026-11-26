// 성취기준 데이터 빌드: 공개 데이터셋(JSON) → data/std-*.js
// 사용법: node tools/build-data.mjs <k-curriculum-2022/data/standards.json> [korea-learning-map/data/kr/standards.json]
// 원문 출처: 교육부 고시 제2022-33호 「초·중등학교 교육과정」 별책 (NOTICE.md 참고)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [kcPath, klmPath] = process.argv.slice(2);
if (!kcPath) { console.error('standards.json 경로가 필요합니다.'); process.exit(1); }

const kc = JSON.parse(readFileSync(kcPath, 'utf8'));
const klm = klmPath ? JSON.parse(readFileSync(klmPath, 'utf8')).standards : [];

const normCode = (c) => String(c).replace(/[\[\]\s]/g, '');
const cleanText = (t) => String(t || '')
  .replace(/[⋅ㆍ･‧∙・]/g, '·')
  .replace(/[∼～]/g, '~')
  .replace(/\s+/g, ' ')
  .trim();

// 두 데이터의 문장이 띄어쓰기만 다르면 덜 끊긴 쪽을 쓴다(추출 과정의 줄바꿈 흔적 보정).
const klmText = new Map(klm.map((r) => [normCode(r.id), cleanText(r.text)]));
function bestText(code, text) {
  const a = cleanText(text);
  const b = klmText.get(code);
  if (!b || a === b) return a;
  const strip = (s) => s.replace(/[\s.]/g, '');
  if (strip(a) !== strip(b)) return a;
  const spaces = (s) => (s.match(/ /g) || []).length;
  let out = spaces(b) < spaces(a) ? b : a;
  if (!/[.!?]$/.test(out)) out += '.';
  return out;
}

const subjectName = (r) => {
  let s = cleanText(r.subject);
  if (r.school_level === '초등학교' || r.school_level === '중학교') s = s.replace(/\s*\([^)]*\)\s*$/, '');
  return s;
};

const LEVELS = [
  { key: 'elem', label: '초등학교', pick: (r) => r.school_level === '초등학교' },
  { key: 'mid', label: '중학교', pick: (r) => r.school_level === '중학교' },
  { key: 'high', label: '고등학교', pick: (r) => r.school_level === '고등학교' },
  { key: 'voc', label: '고등학교 전문 교과', pick: (r) => !r.school_level },
];

const natural = (a, b) => a.localeCompare(b, 'ko', { numeric: true });
mkdirSync(join(root, 'data'), { recursive: true });
const summary = {};

for (const lv of LEVELS) {
  const rows = kc.filter(lv.pick);
  const groups = new Map();
  for (const r of rows) {
    const subj = subjectName(r);
    const gkey = [r.grade_group, r.subject_group, subj, r.curriculum_category].join('|');
    if (!groups.has(gkey)) {
      groups.set(gkey, {
        band: r.grade_group, group: cleanText(r.subject_group), subject: subj,
        cat: cleanText(r.curriculum_category), areas: new Map(),
      });
    }
    const g = groups.get(gkey);
    const area = cleanText(r.area) || '영역 없음';
    if (!g.areas.has(area)) g.areas.set(area, []);
    const code = normCode(r.code);
    g.areas.get(area).push([code, bestText(code, r.content)]);
  }
  const out = [...groups.values()].map((g) => ({
    band: g.band, group: g.group, subject: g.subject, cat: g.cat,
    areas: [...g.areas.entries()].map(([name, s]) => ({ name, s: s.sort((x, y) => natural(x[0], y[0])) })),
  }));
  const data = {
    key: lv.key, label: lv.label, curriculum: '2022 개정 교육과정',
    source: '교육부 고시 제2022-33호 「초·중등학교 교육과정」 별책',
    count: rows.length, groups: out,
  };
  const js = `/* 성취기준 원문: ${data.source}. 구조화: k-curriculum-2022 (CC BY 4.0). */\n` +
    `(window.SGB_STD = window.SGB_STD || {})[${JSON.stringify(lv.key)}] = ${JSON.stringify(data)};\n`;
  writeFileSync(join(root, 'data', `std-${lv.key}.js`), js);
  summary[lv.key] = { standards: rows.length, subjects: out.length, bytes: Buffer.byteLength(js) };
}
console.log(JSON.stringify(summary, null, 1));
