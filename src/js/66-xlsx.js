/* 엑셀(.xlsx) 쓰기·읽기: 외부 라이브러리 없이 fflate로 최소 구성의 통합 문서를 만든다 */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const X = (S.xlsx = {});
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const colName = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  X.colName = colName;

  // sheets: [{ name, rows: [[셀, …], …], widths: [글자 폭, …] }] → Uint8Array
  X.write = (sheets) => {
    const enc = (s) => root.fflate.strToU8(s);
    const files = {};
    files['[Content_Types].xml'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>');
    files['_rels/.rels'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    files['xl/workbook.xml'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      + sheets.map((s, i) => `<sheet name="${esc(String(s.name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>');
    files['xl/_rels/workbook.xml.rels'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
    // 0: 기본, 1: 머리줄(굵게·회색), 2: 줄바꿈·위 맞춤
    files['xl/styles.xml'] = enc('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFEFF4"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>');
    sheets.forEach((s, i) => {
      const cols = (s.widths || []).map((w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>`).join('');
      const rows = s.rows.map((r, ri) => `<row r="${ri + 1}">` + r.map((v, ci) => {
        const ref = colName(ci) + (ri + 1);
        const st = ri === 0 ? 1 : 2;
        if (typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${st}"><v>${v}</v></c>`;
        return `<c r="${ref}" t="inlineStr" s="${st}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      }).join('') + '</row>').join('');
      files[`xl/worksheets/sheet${i + 1}.xml`] = enc(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData></worksheet>`);
    });
    return root.fflate.zipSync(files, { level: 6 });
  };

  // 첫 시트의 칸 글을 줄마다 탭으로 이어 돌려준다(활동 목록·문장 모음 읽기용)
  X.readText = async (file) => {
    const u8 = new Uint8Array(await file.arrayBuffer());
    const files = root.fflate.unzipSync(u8, { filter: (f) => /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(f.name) });
    const dec = (b) => root.fflate.strFromU8(b);
    const unx = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    const shared = [];
    if (files['xl/sharedStrings.xml']) {
      for (const si of dec(files['xl/sharedStrings.xml']).split('<si>').slice(1)) shared.push(unx((si.match(/<t[^>]*>([^<]*)<\/t>/g) || []).map((x) => x.replace(/<[^>]+>/g, '')).join('')));
    }
    const names = Object.keys(files).filter((n) => /sheet\d+\.xml$/.test(n)).sort();
    const out = [];
    for (const n of names) {
      for (const row of dec(files[n]).split(/<row[ >]/).slice(1)) {
        const cells = [];
        for (const c of row.split('<c ').slice(1)) {
          const t = (/\bt="(\w+)"/.exec(c) || [])[1];
          const v = (/<v>([^<]*)<\/v>/.exec(c) || [])[1];
          const is = (c.match(/<t[^>]*>([^<]*)<\/t>/g) || []).map((x) => x.replace(/<[^>]+>/g, '')).join('');
          cells.push(t === 's' ? shared[+v] || '' : t === 'inlineStr' ? unx(is) : v != null ? unx(v) : '');
        }
        if (cells.some((x) => x.trim())) out.push(cells.join('\t'));
      }
    }
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
