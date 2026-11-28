// 아주 작은 PDF 쓰기 도구: 글꼴을 넣지 않고 한글 글꼴 이름과 글자표(KSCms-UHC-H)만 적는다.
// 실습 자료·시험용 파일을 만들 때만 쓴다(앱이 읽는 데는 쓰지 않는다).
const BYTES = new Map();
{
  const dec = new TextDecoder('euc-kr');
  for (let hi = 0x81; hi <= 0xfe; hi += 1) for (let lo = 0x41; lo <= 0xfe; lo += 1) {
    const ch = dec.decode(Uint8Array.of(hi, lo));
    if (ch.length === 1 && ch !== '�' && !BYTES.has(ch)) BYTES.set(ch, [hi, lo]);
  }
}
const hex = (str) => {
  let out = '';
  for (const ch of str) {
    const c = ch.codePointAt(0);
    const b = c < 0x80 ? [c] : BYTES.get(ch);
    if (!b) throw new Error(`CP949로 쓸 수 없는 글자: ${ch}`);
    out += b.map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  return out;
};
const NARROW = new Set([' ', ',', '.', '-', '[', ']', '/', '(', ')', '\'', '"', ':', ';', '!', '?']);
const wEm = (ch) => (/[가-힣ㄱ-ㅎ①-⑳●○■□※·→]/.test(ch) ? 1 : NARROW.has(ch) ? 0.333 : 0.5);
const width = (s, fs) => [...s].reduce((a, ch) => a + wEm(ch), 0) * fs;
// 어절 단위 줄 나눔
function wrap(text, maxW, fs) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let cur = '';
    for (const word of para.split(' ')) {
      const next = cur ? cur + ' ' + word : word;
      if (cur && width(next, fs) > maxW) { out.push(cur); cur = word; } else cur = next;
    }
    out.push(cur);
  }
  return out;
}
// pages: [[{ text, size, gap }]] — 쪽마다 글 덩어리. A4 세로(595×842)
function textPdf(pages) {
  const widths = [];
  for (let c = 0x20; c <= 0x7e; c += 1) widths.push(Math.round(wEm(String.fromCharCode(c)) * 1000));
  const bodies = pages.map((blocks) => {
    const ops = [];
    let y = 790;
    for (const b of blocks) {
      const fs = b.size || 11;
      for (const line of wrap(b.text, 595 - 120, fs)) {
        if (line) ops.push(`BT /F1 ${fs} Tf 1 0 0 1 60 ${y.toFixed(1)} Tm <${hex(line)}> Tj ET`);
        y -= fs * 1.6;
      }
      y -= b.gap == null ? 8 : b.gap;
    }
    return ops.join('\n');
  });
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const catalog = add(null); const pagesObj = add(null); const font = add(null); const cid = add(null);
  const desc = add('<< /Type /FontDescriptor /FontName /HYGoThic-Medium /Flags 6 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>');
  objs[font - 1] = `<< /Type /Font /Subtype /Type0 /BaseFont /HYGoThic-Medium /Encoding /KSCms-UHC-H /DescendantFonts [${cid} 0 R] >>`;
  objs[cid - 1] = `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HYGoThic-Medium /CIDSystemInfo << /Registry (Adobe) /Ordering (Korea1) /Supplement 1 >> /FontDescriptor ${desc} 0 R /DW 1000 /W [1 [${widths.join(' ')}]] >>`;
  const kids = [];
  for (const body of bodies) {
    const content = add(`<< /Length ${Buffer.byteLength(body, 'latin1')} >>\nstream\n${body}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
module.exports = { textPdf, hex };
