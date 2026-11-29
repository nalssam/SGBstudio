/* 문서 읽기: HWPX · HWP(5.x) · PDF → 문단/표 블록. 모든 처리는 이 브라우저 안에서만 이뤄진다. */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const P = (S.parse = {});

  const clean = (s) => String(s || '').replace(/\r\n?/g, '\n').replace(/[ \t 　]+/g, ' ').replace(/ *\n */g, '\n').trim();

  // 병합 셀을 펼친 2차원 배열 만들기(병합된 칸에는 같은 글을 채운다)
  function buildGrid(table) {
    let rows = table.rows || 0;
    let cols = table.cols || 0;
    for (const c of table.cells) {
      rows = Math.max(rows, c.r + (c.rs || 1));
      cols = Math.max(cols, c.c + (c.cs || 1));
    }
    const grid = [];
    const origin = [];
    for (let r = 0; r < rows; r += 1) {
      grid.push(new Array(cols).fill(''));
      origin.push(new Array(cols).fill(false));
    }
    for (const c of table.cells) {
      for (let r = c.r; r < c.r + (c.rs || 1) && r < rows; r += 1) {
        for (let k = c.c; k < c.c + (c.cs || 1) && k < cols; k += 1) {
          grid[r][k] = c.text;
          origin[r][k] = r === c.r && k === c.c;
        }
      }
    }
    table.rows = rows;
    table.cols = cols;
    table.grid = grid;
    table.origin = origin;
    return table;
  }
  P.buildGrid = buildGrid;

  // ── HWPX (ZIP + XML) ────────────────────────────────────────────────
  function hwpxText(t) {
    let out = '';
    for (const n of t.childNodes) {
      if (n.nodeType === 3) out += n.nodeValue;
      else if (n.nodeType === 1) {
        const name = n.localName;
        if (name === 'lineBreak') out += '\n';
        else if (name === 'tab') out += '\t';
        else if (name === 'nbSpace' || name === 'fwSpace') out += ' ';
      }
    }
    return out;
  }
  function hwpxParagraph(p, out) {
    let text = '';
    const flush = () => {
      if (text.trim()) out.push({ type: 'p', text: clean(text) });
      text = '';
    };
    const visit = (el) => {
      for (const n of el.children) {
        const name = n.localName;
        if (name === 't') text += hwpxText(n);
        else if (name === 'tbl') {
          flush();
          out.push(hwpxTable(n));
        } else if (name === 'ctrl' || name === 'secPr' || name === 'linesegarray') {
          continue; // 머리말·꼬리말·각주·쪽 설정은 건너뛴다
        } else if (name === 'p') {
          flush();
          hwpxParagraph(n, out);
        } else visit(n);
      }
    };
    visit(p);
    flush();
  }
  function hwpxTable(tbl) {
    const table = { type: 'table', rows: +tbl.getAttribute('rowCnt') || 0, cols: +tbl.getAttribute('colCnt') || 0, cells: [] };
    let autoRow = -1;
    for (const tr of tbl.children) {
      if (tr.localName !== 'tr') continue;
      autoRow += 1;
      let autoCol = 0;
      for (const tc of tr.children) {
        if (tc.localName !== 'tc') continue;
        let r = autoRow;
        let c = autoCol;
        let rs = 1;
        let cs = 1;
        const parts = [];
        for (const n of tc.children) {
          if (n.localName === 'cellAddr') {
            c = +n.getAttribute('colAddr') || 0;
            r = +n.getAttribute('rowAddr') || 0;
          } else if (n.localName === 'cellSpan') {
            cs = +n.getAttribute('colSpan') || 1;
            rs = +n.getAttribute('rowSpan') || 1;
          } else if (n.localName === 'subList') {
            const sub = [];
            for (const p of n.children) if (p.localName === 'p') hwpxParagraph(p, sub);
            for (const b of sub) parts.push(b.type === 'p' ? b.text : tableText(b));
          }
        }
        table.cells.push({ r, c, rs, cs, text: parts.join('\n') });
        autoCol = c + cs;
      }
    }
    return buildGrid(table);
  }
  const tableText = (t) => t.cells.map((c) => c.text).filter(Boolean).join('\n');

  function parseHwpx(u8) {
    const files = root.fflate.unzipSync(u8, { filter: (f) => /^Contents\/section\d+\.xml$/i.test(f.name) });
    const names = Object.keys(files).sort((a, b) => parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10));
    if (!names.length) throw new Error('한글(HWPX) 문서의 본문을 찾지 못했습니다.');
    const blocks = [];
    for (const name of names) {
      const xml = new TextDecoder('utf-8').decode(files[name]);
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error('한글(HWPX) 문서의 내용을 읽지 못했습니다.');
      for (const p of doc.documentElement.children) if (p.localName === 'p') hwpxParagraph(p, blocks);
    }
    return blocks;
  }

  // ── HWP 5.x (복합 파일 + 레코드) ─────────────────────────────────────
  const FREE = 0xfffffffa;
  function readCFB(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const ss = 1 << dv.getUint16(30, true);
    const mss = 1 << dv.getUint16(32, true);
    const dirStart = dv.getUint32(48, true);
    const miniCutoff = dv.getUint32(56, true);
    const miniFatStart = dv.getUint32(60, true);
    const off = (n) => (n + 1) * ss;
    const fatSectors = [];
    for (let i = 0; i < 109; i += 1) {
      const s = dv.getUint32(76 + i * 4, true);
      if (s < FREE) fatSectors.push(s);
    }
    let ds = dv.getUint32(68, true);
    for (let guard = 0; ds < FREE && guard < 4096; guard += 1) {
      const o = off(ds);
      if (o + ss > u8.length) break;
      for (let i = 0; i < ss / 4 - 1; i += 1) {
        const s = dv.getUint32(o + i * 4, true);
        if (s < FREE) fatSectors.push(s);
      }
      ds = dv.getUint32(o + ss - 4, true);
    }
    const per = ss / 4;
    const fat = new Uint32Array(fatSectors.length * per).fill(0xffffffff);
    fatSectors.forEach((s, k) => {
      const o = off(s);
      if (o + ss > u8.length) return;
      for (let i = 0; i < per; i += 1) fat[k * per + i] = dv.getUint32(o + i * 4, true);
    });
    const readChain = (start, size) => {
      const secs = [];
      for (let s = start, g = 0; s < FREE && s < fat.length && g <= fat.length; g += 1) {
        secs.push(s);
        s = fat[s];
      }
      const out = new Uint8Array(secs.length * ss);
      secs.forEach((s, i) => out.set(u8.subarray(off(s), Math.min(off(s) + ss, u8.length)), i * ss));
      return size == null ? out : out.subarray(0, Math.min(size, out.length));
    };
    const dir = readChain(dirStart);
    const ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
    const entries = [];
    for (let o = 0; o + 128 <= dir.length; o += 128) {
      const len = Math.min(64, ddv.getUint16(o + 64, true));
      let name = '';
      for (let i = 0; i + 2 < len; i += 2) name += String.fromCharCode(ddv.getUint16(o + i, true));
      entries.push({
        name, type: dir[o + 66], left: ddv.getUint32(o + 68, true), right: ddv.getUint32(o + 72, true),
        child: ddv.getUint32(o + 76, true), start: ddv.getUint32(o + 116, true), size: ddv.getUint32(o + 120, true),
      });
    }
    if (!entries.length) throw new Error('한글(HWP) 문서 구조를 읽지 못했습니다.');
    const mini = readChain(entries[0].start, entries[0].size);
    const miniFat = miniFatStart < FREE ? readChain(miniFatStart) : new Uint8Array(0);
    const mdv = new DataView(miniFat.buffer, miniFat.byteOffset, miniFat.byteLength);
    const readMini = (start, size) => {
      const out = new Uint8Array(Math.ceil(size / mss) * mss);
      for (let s = start, i = 0, g = 0; s < FREE && i * mss < out.length && g < 1e6; g += 1, i += 1) {
        out.set(mini.subarray(s * mss, s * mss + mss), i * mss);
        if (s * 4 + 4 > miniFat.length) break;
        s = mdv.getUint32(s * 4, true);
      }
      return out.subarray(0, size);
    };
    const files = {};
    const seen = new Set();
    const walk = (id, path) => {
      if (id === 0xffffffff || id >= entries.length || seen.has(id)) return;
      seen.add(id);
      const e = entries[id];
      walk(e.left, path);
      const full = path ? path + '/' + e.name : e.name;
      if (e.type === 2) files[full] = e;
      else if (e.type === 1) walk(e.child, full);
      walk(e.right, path);
    };
    walk(entries[0].child, '');
    return {
      names: Object.keys(files),
      read(name) {
        const e = files[name];
        if (!e) return null;
        return e.size < miniCutoff ? readMini(e.start, e.size) : readChain(e.start, e.size);
      },
    };
  }

  const TAG = { PARA_HEADER: 66, PARA_TEXT: 67, CTRL_HEADER: 71, LIST_HEADER: 72, TABLE: 77 };
  function hwpRecords(d) {
    const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    const top = { level: -1, kids: [] };
    const stack = [top];
    let o = 0;
    while (o + 4 <= d.length) {
      const hdr = dv.getUint32(o, true);
      o += 4;
      let size = hdr >>> 20;
      if (size === 0xfff) {
        if (o + 4 > d.length) break;
        size = dv.getUint32(o, true);
        o += 4;
      }
      const node = { tag: hdr & 0x3ff, level: (hdr >>> 10) & 0x3ff, data: d.subarray(o, Math.min(o + size, d.length)), kids: [] };
      o += size;
      while (stack.length > 1 && stack[stack.length - 1].level >= node.level) stack.pop();
      stack[stack.length - 1].kids.push(node);
      stack.push(node);
    }
    return top;
  }
  function hwpParaText(d) {
    const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    const n = d.length >> 1;
    let out = '';
    for (let i = 0; i < n; i += 1) {
      const c = dv.getUint16(i * 2, true);
      if (c >= 32) out += String.fromCharCode(c);
      else if (c === 10) out += '\n';
      else if (c === 9) { out += '\t'; i += 7; }
      else if (c === 30 || c === 31) out += ' ';
      else if (c === 24) out += '-';
      else if (c === 0 || c === 13 || (c >= 25 && c <= 29)) continue;
      else i += 7; // 확장·인라인 컨트롤(표, 그림, 필드 등)은 8글자 단위
    }
    return out;
  }
  const ctrlId = (d) => (d.length >= 4 ? String.fromCharCode(d[3], d[2], d[1], d[0]) : '');
  const SKIP_CTRL = new Set(['head', 'foot', 'fn  ', 'en  ', 'pgnp', 'pghd', 'atno', 'nwno', 'secd', 'cold']);

  function hwpPara(node, out) {
    let text = '';
    for (const k of node.kids) if (k.tag === TAG.PARA_TEXT) text += hwpParaText(k.data);
    if (text.trim()) out.push({ type: 'p', text: clean(text) });
    for (const k of node.kids) {
      if (k.tag !== TAG.CTRL_HEADER) continue;
      const id = ctrlId(k.data);
      if (id === 'tbl ') hwpTable(k, out);
      else if (!SKIP_CTRL.has(id)) hwpNested(k, out); // 글상자 등 안쪽 문단
    }
  }
  function hwpNested(node, out) {
    for (const k of node.kids) {
      if (k.tag === TAG.PARA_HEADER) hwpPara(k, out);
      else if (k.kids.length) hwpNested(k, out);
    }
  }
  function hwpTable(ctrl, out) {
    const table = { type: 'table', rows: 0, cols: 0, cells: [] };
    let seenTable = false;
    let cur = null;
    const caption = [];
    for (const k of ctrl.kids) {
      if (k.tag === TAG.TABLE && k.data.length >= 8) {
        const dv = new DataView(k.data.buffer, k.data.byteOffset, k.data.byteLength);
        table.rows = dv.getUint16(4, true);
        table.cols = dv.getUint16(6, true);
        seenTable = true;
      } else if (k.tag === TAG.LIST_HEADER) {
        if (!seenTable || k.data.length < 16) { cur = null; continue; } // 표 앞의 목록은 캡션
        const dv = new DataView(k.data.buffer, k.data.byteOffset, k.data.byteLength);
        cur = { c: dv.getUint16(8, true), r: dv.getUint16(10, true), cs: dv.getUint16(12, true) || 1, rs: dv.getUint16(14, true) || 1, parts: [] };
        table.cells.push(cur);
        hwpCellKids(k, cur);
      } else if (k.tag === TAG.PARA_HEADER) {
        const sub = [];
        hwpPara(k, sub);
        const texts = sub.map((b) => (b.type === 'p' ? b.text : tableText(b)));
        if (cur) cur.parts.push(...texts);
        else caption.push(...texts);
      }
    }
    for (const c of table.cells) {
      c.text = c.parts.filter(Boolean).join('\n');
      delete c.parts;
    }
    for (const t of caption) if (t) out.push({ type: 'p', text: t });
    if (table.cells.length) out.push(buildGrid(table));
  }
  // 일부 문서는 셀 문단이 목록 머리 아래에 들어간다
  function hwpCellKids(list, cell) {
    for (const k of list.kids) {
      if (k.tag !== TAG.PARA_HEADER) continue;
      const sub = [];
      hwpPara(k, sub);
      cell.parts.push(...sub.map((b) => (b.type === 'p' ? b.text : tableText(b))));
    }
  }

  function parseHwp5(u8) {
    const cfb = readCFB(u8);
    const fh = cfb.read('FileHeader');
    if (!fh || fh.length < 40) throw new Error('한글(HWP) 문서가 아니거나 손상된 파일입니다.');
    const props = new DataView(fh.buffer, fh.byteOffset, fh.byteLength).getUint32(36, true);
    if (props & 2) throw new Error('암호가 걸린 한글 문서는 읽을 수 없습니다. 암호를 풀고 다시 올려 주세요.');
    if (props & 4) throw new Error('배포용 한글 문서는 읽을 수 없습니다. 일반 문서나 PDF로 저장해 올려 주세요.');
    const compressed = !!(props & 1);
    const names = cfb.names
      .filter((n) => /^BodyText\/Section\d+$/.test(n))
      .sort((a, b) => parseInt(a.replace(/\D/g, ''), 10) - parseInt(b.replace(/\D/g, ''), 10));
    if (!names.length) throw new Error('한글(HWP) 문서의 본문을 찾지 못했습니다.');
    const blocks = [];
    for (const name of names) {
      let data = cfb.read(name);
      if (compressed) data = root.fflate.inflateSync(data);
      const tree = hwpRecords(data);
      for (const k of tree.kids) if (k.tag === TAG.PARA_HEADER) hwpPara(k, blocks);
    }
    return blocks;
  }

  // ── PDF (pdf.js) ────────────────────────────────────────────────────
  // 웹사이트로 열었을 때는 vendor 폴더의 pdf.js를 쓴다. 한 파일로 된 판(Claude 아티팩트·Gemini 캔버스)에는 vendor 폴더가
  // 따라가지 않으므로, 같은 버전·같은 내용인 공개 CDN(cdnjs)의 사본을 불러온다. 무결성(SRI) 값을 붙여, 내용이 다르면 실행하지 않는다.
  const PDFJS_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const PDFJS_SRI = {
    'pdf.min.js': 'sha512-q+4liFwdPC/bNdhUpZx6aXDx/h77yEQtn4I1slHydcbZK34nLaR3cAeYSJshoxIOq3mjEf7xJE8YWIUHMn+oCQ==',
    'pdf.worker.min.js': 'sha512-BbrZ76UNZq5BhH7LL7pn9A4TKQpQeNCHOo65/akfelcIBbcVvYWOFQKPXIrykE3qZxYjmDX573oa4Ywsc7rpTw==',
  };
  const oneFile = () => !!(S.env && (S.env.artifact || S.env.canvas));
  let pdfReady = null;
  function loadScript(src, integrity) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      if (integrity) { el.integrity = integrity; el.crossOrigin = 'anonymous'; }
      el.src = src;
      el.onload = resolve;
      el.onerror = () => { el.remove(); reject(new Error('PDF 읽기 도구를 불러오지 못했습니다.')); };
      document.head.appendChild(el);
    });
  }
  const loadPdfScript = (name) => {
    const local = () => loadScript((S.base || '') + 'vendor/' + name);
    return oneFile() ? loadScript(PDFJS_CDN + name, PDFJS_SRI[name]).catch(local) : local();
  };
  function ensurePdf() {
    if (!pdfReady) {
      // 워커 스크립트를 먼저 올려 두면 pdf.js가 별도 워커 없이 이 창에서 처리한다(file:// 에서도 동작).
      pdfReady = (root.pdfjsWorker ? Promise.resolve() : loadPdfScript('pdf.worker.min.js'))
        .then(() => (root.pdfjsLib ? null : loadPdfScript('pdf.min.js')))
        .catch((e) => {
          pdfReady = null;
          throw oneFile() ? new Error('PDF 읽기 도구를 불러오지 못했습니다. 이 화면에서는 한글(HWPX·HWP) 파일을 올리거나, 웹사이트 주소로 연 화면에서 PDF를 올려 주세요.') : e;
        });
    }
    return pdfReady;
  }

  // 옛 방식 한글 PDF는 글자표(CMap)를 문서에 넣지 않고 이름만 적어 둔다. 필요한 글자표를 파일 하나에 묶어 두고
  // (vendor/cmaps.js) 그런 문서를 만났을 때만 불러온다. 스크립트로 불러오므로 파일을 직접 연 경우에도 된다.
  let cmapsReady = null;
  function ensureCmaps() {
    if (root.SGB_CMAPS) return Promise.resolve();
    if (!cmapsReady) cmapsReady = loadScript((S.base || '') + 'vendor/cmaps.js').catch((e) => { cmapsReady = null; throw e; });
    return cmapsReady;
  }
  function CMapReader() {}
  CMapReader.prototype.fetch = async function fetchCMap({ name }) {
    await ensureCmaps();
    const b64 = root.SGB_CMAPS && root.SGB_CMAPS[name];
    if (!b64) throw new Error('글자표가 없습니다: ' + name);
    const bin = root.atob(b64);
    const data = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) data[i] = bin.charCodeAt(i);
    return { cMapData: data, compressionType: root.pdfjsLib.CMapCompressionType.BINARY };
  };

  function pageSegments(list, OPS) {
    const H = [];
    const V = [];
    let m = [1, 0, 0, 1, 0, 0];
    const stack = [];
    const mul = (a, b) => [
      a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
    ];
    const tp = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    const seg = (a, b) => {
      const dx = Math.abs(a[0] - b[0]);
      const dy = Math.abs(a[1] - b[1]);
      if (dy < 1.2 && dx > 4) H.push({ pos: (a[1] + b[1]) / 2, a: Math.min(a[0], b[0]), b: Math.max(a[0], b[0]) });
      else if (dx < 1.2 && dy > 4) V.push({ pos: (a[0] + b[0]) / 2, a: Math.min(a[1], b[1]), b: Math.max(a[1], b[1]) });
    };
    const box = (pts) => {
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    };
    const thin = (b) => {
      const w = b[2] - b[0];
      const h = b[3] - b[1];
      if (h <= 3 && w > 4) { H.push({ pos: (b[1] + b[3]) / 2, a: b[0], b: b[2] }); return true; }
      if (w <= 3 && h > 4) { V.push({ pos: (b[0] + b[2]) / 2, a: b[1], b: b[3] }); return true; }
      return false;
    };
    let path = null;
    const flush = (stroked) => {
      if (!path) return;
      for (const r of path.rects) {
        const b = box(r);
        if (thin(b)) continue;
        if (stroked) { seg(r[0], r[1]); seg(r[1], r[2]); seg(r[2], r[3]); seg(r[3], r[0]); }
      }
      if (stroked) for (const s of path.segs) seg(s[0], s[1]);
      else if (path.segs.length >= 3 && path.segs.length <= 6) thin(box(path.segs.flat()));
      path = null;
    };
    const n = list.fnArray.length;
    for (let i = 0; i < n; i += 1) {
      const fn = list.fnArray[i];
      const a = list.argsArray[i];
      if (fn === OPS.save) stack.push(m);
      else if (fn === OPS.restore) { if (stack.length) m = stack.pop(); }
      else if (fn === OPS.transform) m = mul(m, a);
      else if (fn === OPS.paintFormXObjectBegin) { stack.push(m); if (a && a[0]) m = mul(m, a[0]); }
      else if (fn === OPS.paintFormXObjectEnd) { if (stack.length) m = stack.pop(); }
      else if (fn === OPS.constructPath) {
        path = path || { segs: [], rects: [] };
        const ops = a[0];
        const v = a[1];
        let k = 0;
        let cur = null;
        let start = null;
        for (const op of ops) {
          if (op === OPS.moveTo) { cur = tp(v[k], v[k + 1]); start = cur; k += 2; }
          else if (op === OPS.lineTo) { const p = tp(v[k], v[k + 1]); k += 2; if (cur) path.segs.push([cur, p]); cur = p; }
          else if (op === OPS.curveTo) { cur = tp(v[k + 4], v[k + 5]); k += 6; }
          else if (op === OPS.curveTo2 || op === OPS.curveTo3) { cur = tp(v[k + 2], v[k + 3]); k += 4; }
          else if (op === OPS.closePath) { if (cur && start) path.segs.push([cur, start]); cur = start; }
          else if (op === OPS.rectangle) {
            const x = v[k], y = v[k + 1], w = v[k + 2], h = v[k + 3];
            k += 4;
            path.rects.push([tp(x, y), tp(x + w, y), tp(x + w, y + h), tp(x, y + h)]);
          }
        }
      } else if (fn === OPS.stroke || fn === OPS.closeStroke || fn === OPS.fillStroke || fn === OPS.eoFillStroke || fn === OPS.closeFillStroke || fn === OPS.closeEOFillStroke) flush(true);
      else if (fn === OPS.fill || fn === OPS.eoFill) flush(false);
      else if (fn === OPS.endPath) path = null;
    }
    return { H, V };
  }

  // 같은 줄 위의 선분을 합치기
  function mergeLines(arr) {
    arr.sort((x, y) => x.pos - y.pos || x.a - y.a);
    const groups = [];
    for (const s of arr) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g.pos - s.pos) <= 1.6) g.items.push(s);
      else groups.push({ pos: s.pos, items: [s] });
    }
    const out = [];
    for (const g of groups) {
      const pos = g.items.reduce((t, s) => t + s.pos, 0) / g.items.length;
      g.items.sort((x, y) => x.a - y.a);
      let cur = null;
      for (const s of g.items) {
        if (cur && s.a <= cur.b + 3) cur.b = Math.max(cur.b, s.b);
        else { cur = { pos, a: s.a, b: s.b }; out.push(cur); }
      }
    }
    return out;
  }

  function buildTables(segs) {
    const H = mergeLines(segs.H);
    const V = mergeLines(segs.V);
    const T = 2.5;
    const all = H.map((s) => ({ s, h: true })).concat(V.map((s) => ({ s, h: false })));
    const parent = all.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < H.length; i += 1) {
      for (let j = 0; j < V.length; j += 1) {
        const h = H[i];
        const v = V[j];
        if (v.pos >= h.a - T && v.pos <= h.b + T && h.pos >= v.a - T && h.pos <= v.b + T) parent[find(i)] = find(H.length + j);
      }
    }
    const comps = new Map();
    all.forEach((x, i) => {
      const r = find(i);
      if (!comps.has(r)) comps.set(r, { H: [], V: [] });
      comps.get(r)[x.h ? 'H' : 'V'].push(x.s);
    });
    const uniq = (list) => {
      const out = [];
      for (const p of list.map((s) => s.pos).sort((a, b) => a - b)) if (!out.length || p - out[out.length - 1] > 2) out.push(p);
      return out;
    };
    const tables = [];
    for (const c of comps.values()) {
      if (c.H.length < 2 || c.V.length < 2) continue;
      const xs = uniq(c.V);
      const ys = uniq(c.H).reverse(); // 위 → 아래
      // 바깥 세로선이 없는 표: 가로선이 뻗은 데까지를 표의 끝으로 본다
      const hMin = Math.min(...c.H.map((s) => s.a));
      const hMax = Math.max(...c.H.map((s) => s.b));
      const open = [];
      if (xs.length && xs[0] - hMin > 12) { xs.unshift(hMin); open.push(hMin); }
      if (xs.length && hMax - xs[xs.length - 1] > 12) { xs.push(hMax); open.push(hMax); }
      if (xs.length < 2 || ys.length < 2) continue;
      const R = ys.length - 1;
      const C = xs.length - 1;
      if (R * C < 2 || R * C > 20000) continue;
      const hasV = (x, lo, hi) => { const mid = (lo + hi) / 2; return open.includes(x) || c.V.some((s) => Math.abs(s.pos - x) <= 2 && s.a - 1 <= mid && mid <= s.b + 1); };
      const hasH = (y, lo, hi) => { const mid = (lo + hi) / 2; return c.H.some((s) => Math.abs(s.pos - y) <= 2 && s.a - 1 <= mid && mid <= s.b + 1); };
      const par = new Array(R * C).fill(0).map((_, i) => i);
      const f = (i) => (par[i] === i ? i : (par[i] = f(par[i])));
      for (let r = 0; r < R; r += 1) {
        for (let k = 0; k < C; k += 1) {
          if (k < C - 1 && !hasV(xs[k + 1], ys[r + 1], ys[r])) par[f(r * C + k)] = f(r * C + k + 1);
          if (r < R - 1 && !hasH(ys[r + 1], xs[k], xs[k + 1])) par[f(r * C + k)] = f((r + 1) * C + k);
        }
      }
      const cellOf = new Map();
      const cells = [];
      for (let r = 0; r < R; r += 1) {
        for (let k = 0; k < C; k += 1) {
          const id = f(r * C + k);
          let cell = cellOf.get(id);
          if (!cell) {
            cell = { r, c: k, r2: r, c2: k, items: [] };
            cellOf.set(id, cell);
            cells.push(cell);
          }
          cell.r2 = Math.max(cell.r2, r);
          cell.c2 = Math.max(cell.c2, k);
          cell.c = Math.min(cell.c, k);
        }
      }
      tables.push({ xs, ys, R, C, cells, cellAt: (r, k) => cellOf.get(f(r * C + k)), x0: xs[0], x1: xs[C], yTop: ys[0], yBottom: ys[R] });
    }
    tables.sort((a, b) => b.yTop - a.yTop);
    return tables;
  }

  // ── 줄 만들기 ───────────────────────────────────────────────────────
  // PDF에는 띄어쓰기가 글자 사이 간격으로만 남는다. 양쪽 정렬로 글자가 벌어진 줄에서는 pdf.js가
  // 글자 사이마다 공백을 끼워 넣기 때문에('분 수 와'), 그 공백이 띄어쓰기인지 벌어진 흔적인지 가려야 한다.
  //  1) 조각 안이 한 글자씩만 떨어져 있으면 벌어진 것으로 보고 붙인다(spreadLine).
  //  2) 줄이 바뀐 자리는 낱말 사전과 조사·어미로 띄어쓰기를 추정한다(needSpace).
  //  3) 남은 흔적('보 고서 로', '곳 을')은 아는 낱말이 될 때만 고친다(mend).
  const tokSingle = (t) => /^[가-힣][.,:;!?)\]]?$/.test(t);
  const MARK_A = '\uE000'; // 벌어진 글자를 붙여 만든 구간의 처음과 끝(문서를 다 읽은 뒤 settle에서 없앤다)
  const MARK_B = '\uE001';
  const unmark = (t) => t.replace(/[\uE000\uE001]/g, '');
  const sizeKey = (h) => Math.round((h || 10) * 2);
  const NO_WIDTHS = new Map();

  // 글자 크기별 한글 한 글자의 너비(공백 없는 한글 조각에서 잰다)
  function glyphWidths(items) {
    const by = new Map();
    for (const it of items) {
      const str = it.str.trim();
      if (!it.w || !/^[가-힣]+$/.test(str)) continue;
      const k = sizeKey(it.h);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(it.w / str.length);
    }
    const out = new Map();
    for (const [k, arr] of by) { arr.sort((x, y) => x - y); out.set(k, arr[arr.length >> 1]); }
    return out;
  }
  // 조각 안의 공백 하나가 차지하는 너비(한글 글자 너비를 알 때만)
  function innerGap(it, widths) {
    const gw = widths.get(sizeKey(it.h));
    const str = it.str.trim();
    const spaces = (str.match(/ +/g) || []).length;
    if (!gw || !it.w || !spaces) return null;
    const hangul = (str.match(/[가-힣]/g) || []).length;
    const rest = str.replace(/[가-힣 ]/g, '').length; // 문장 부호·숫자는 반 글자쯤으로 본다
    return (it.w - hangul * gw - rest * gw * 0.45) / spaces;
  }
  // 조각 안이 한 글자씩만 떨어져 있을 때('나 타 내 고'), 그 공백이 벌어져 생긴 것인지: { fake, sure, gap }
  function innerSpacing(it, widths) {
    const toks = it.str.trim().split(/ +/);
    if (toks.length < 2 || !toks.every(tokSingle)) return null;
    const gap = innerGap(it, widths);
    if (toks.length >= 3) return { fake: true, sure: true, gap };
    if (gap == null) return { fake: false, sure: false, gap }; // 두 글자('크 기', '할 수')는 너비를 모르면 칸 안의 다른 줄을 보고 정한다
    return { fake: gap < it.h * 0.17, sure: true, gap };
  }

  // pdf.js는 줄 끝의 공백을 글 조각에서 떼어 버리고, 조각 사이가 벌어져 있으면 없던 공백을 끼워 넣기도 한다.
  // 그런데 한글이 만든 PDF에는 띄어쓰기가 공백 글자로 그대로 남아 있다: 낱말 경계에서 줄이 바뀌면 줄 끝에 공백 글자가 있고
  // ('협력적␣ / 문제해결력␣ / 평가'), 낱말 중간에서 끊긴 줄('올 / 림')과 균등 분할로 벌어진 글자 사이에는 없다.
  // 연산 목록의 글자 흐름에서 조각마다 공백 글자까지 그대로 읽어, 조각 뒤의 공백 수(tr)와 공백이 정확한 글(exact)을 돌려준다.
  // 조각과 글자 수가 맞지 않으면 null(그 쪽은 이 단서를 쓰지 않고 간격으로 추정한다).
  function glyphFlow(list, OPS, items) {
    const flow = [];
    const take = (glyphs) => {
      for (const g of glyphs || []) {
        if (!g || typeof g !== 'object') continue;
        const u = typeof g.unicode === 'string' ? g.unicode : '';
        if (g.isSpace || (u && !u.trim())) flow.push({ sp: true, n: 0, u: ' ' });
        else flow.push({ sp: false, n: Math.max(1, u.length), u });
      }
    };
    for (let i = 0; i < list.fnArray.length; i += 1) {
      const fn = list.fnArray[i];
      const a = list.argsArray[i];
      if (fn === OPS.showText || fn === OPS.showSpacedText || fn === OPS.nextLineShowText) take(a && a[0]);
      else if (fn === OPS.nextLineSetSpacingShowText) take(a && a[2]);
    }
    if (!flow.length) return null;
    const tr = new Array(items.length).fill(0);
    const exact = new Array(items.length).fill(null);
    let k = 0;
    for (let i = 0; i < items.length; i += 1) {
      const need = items[i].str.replace(/\s/g, '').length;
      if (!need) continue;
      while (k < flow.length && flow[k].sp) k += 1; // 앞의 공백은 지난 조각의 몫이다
      const from = k;
      let got = 0;
      while (k < flow.length && got < need) { if (!flow[k].sp) got += flow[k].n; k += 1; }
      if (got !== need) return null;
      const text = flow.slice(from, k).map((g) => g.u).join('');
      if (text.replace(/\s/g, '') === items[i].str.replace(/\s/g, '')) exact[i] = text.replace(/\s+/g, ' ');
      let sp = 0;
      while (k < flow.length && flow[k].sp) { sp += 1; k += 1; }
      tr[i] = sp;
    }
    return { tr, exact };
  }

  // 한 칸(또는 한 쪽) 안의 글 조각을 줄 단위로 묶어 글로 만든다
  function itemsToLines(items, widths) {
    const gws = widths || NO_WIDTHS;
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const it of items) {
      const ln = lines[lines.length - 1];
      if (ln && Math.abs(ln.y - it.y) <= Math.max(2, it.h * 0.45)) ln.items.push(it);
      else lines.push({ y: it.y, items: [it] });
    }
    for (const ln of lines) {
      ln.items.sort((a, b) => a.x - b.x);
      ln.solid = ln.items.filter((it) => it.str.trim());
      for (const it of ln.solid) it.sp = it.ex ? null : innerSpacing(it, gws);
    }
    const cellFake = lines.some((ln) => ln.solid.some((it) => it.sp && it.sp.fake && it.sp.sure));
    return lines.map((ln) => {
      const solid = ln.solid;
      for (const it of solid) if (it.sp && !it.sp.sure) it.sp.fake = cellFake;
      // exact: 공백까지 글자 흐름에서 그대로 읽은 줄. 조각 사이는 공백 글자가 있을 때(와 탭처럼 아주 크게 벌어졌을 때)만 띄운다.
      const exact = solid.length > 0 && solid.every((it) => it.ex);
      let text = '';
      if (!exact && solid.some((it) => it.sp && it.sp.fake)) text = spreadLine(solid);
      else if (!exact && isSpread(solid)) text = spreadText(solid);
      else {
        let end = null;
        let prev = null;
        for (const it of (exact ? solid : ln.items)) { // 공백 글자는 tr로 알므로 exact 줄에서는 공백만 든 조각(pdf.js가 간격을 보고 끼워 넣은 것)을 버린다
          const gap = end != null ? it.x - end : 0;
          const wide = exact ? gap > it.h * 0.9 : gap > it.h * 0.25;
          if (end != null && (wide || (prev && prev.tr > 0)) && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
          text += it.str;
          end = it.x + it.w;
          prev = it;
        }
      }
      const first = solid[0] || ln.items[0];
      const lastIt = solid[solid.length - 1] || ln.items[ln.items.length - 1];
      // trail: 줄 끝에 공백 글자가 있었는가(PDF에 그 단서가 없으면 undefined)
      return { y: ln.y, x: first.x, x2: lastIt.x + lastIt.w, text: text.replace(/\s+/g, ' ').trim(), h: first.h || 10, trail: lastIt.tr == null ? undefined : lastIt.tr > 0, exact };
    });
  }
  // 글자가 벌어진 줄: 벌어져 생긴 공백은 버리고, 조각 사이는 실제 간격이 띄어쓰기만큼일 때만 띄운다
  function spreadLine(solid) {
    const h = solid[0].h || 10;
    const gaps = solid.filter((it) => it.sp && it.sp.fake && it.sp.gap != null).map((it) => it.sp.gap).sort((x, y) => x - y);
    const delta = gaps.length ? Math.max(0, gaps[gaps.length >> 1]) : h * 0.11;
    const limit = Math.max(h * 0.18, delta * 1.6);
    let text = '';
    let end = null;
    for (const it of solid) {
      let str = it.str.trim();
      if (it.sp && it.sp.fake) {
        str = str.replace(/ +/g, '');
        // 여러 낱말이 한 조각에 들어 있을 수 있다('보 고 재 미 있 거 나'): 나중에 아는 낱말로 나눌 수 있게 표시해 둔다
        const m = /^([가-힣]{4,})([^가-힣]*)$/.exec(str);
        if (m) str = MARK_A + m[1] + MARK_B + m[2];
      }
      if (end != null && it.x - end > limit) text += ' ';
      text += str;
      end = it.x + it.w;
    }
    return text;
  }
  // 한글이 한 글자씩 따로 놓이고 그 사이가 벌어진 줄(균등 분할)인지.
  // 글자마다 조각이 나뉘어 있을 뿐 서로 붙어 있는 줄(브라우저가 만든 PDF 등)은 해당하지 않는다.
  function isSpread(solid) {
    if (solid.length < 5) return false;
    const single = solid.filter((it) => /^[가-힣]$/.test(it.str)).length;
    if (!(single >= 4 && single / solid.length >= 0.6)) return false;
    const h = solid[0].h || 10;
    const gaps = [];
    for (let i = 1; i < solid.length; i += 1) gaps.push(solid[i].x - (solid[i - 1].x + solid[i - 1].w));
    const tight = gaps.filter((g) => g < h * 0.08).length;
    if (tight / gaps.length >= 0.25) return false;
    // 한 글자 낱말만 이어진 보통 줄: 간격이 모두 '띄어쓰기 한 칸'쯤으로 고르다
    const lo = Math.min(...gaps);
    const hi = Math.max(...gaps);
    if (hi - lo < h * 0.12 && lo > h * 0.18 && hi < h * 0.45) return false;
    return true;
  }
  function spreadText(solid) {
    const gaps = [];
    for (let i = 1; i < solid.length; i += 1) gaps.push(solid[i].x - (solid[i - 1].x + solid[i - 1].w));
    const sorted = gaps.slice().sort((a, b) => a - b);
    const base = sorted[Math.floor(sorted.length / 4)]; // 낱말 안 글자 사이 간격
    const h = solid[0].h || 10;
    let text = solid[0].str;
    for (let i = 1; i < solid.length; i += 1) text += (gaps[i - 1] > base + h * 0.22 ? ' ' : '') + solid[i].str;
    return text;
  }

  // ── 낱말 사전으로 띄어쓰기 추정 ───────────────────────────────────────
  // 앞말에 붙여 쓰는 조사·접미사(줄 첫머리에 오면 앞 줄에 붙는다)
  const PARTICLE = new Set(('을 를 은 는 이 가 의 에 와 과 로 도 만 으로 에서 에게 까지 부터 처럼 보다 이다 이며 이고 입니다 ' +
    '들이 들을 들의 적 적인 적으로').split(' '));
  // 낱말로는 쓰이지 않는 조사: 줄이 덜 찼어도(손으로 줄을 바꾼 경우) 앞말에 붙인다
  const SURE_PARTICLE = new Set('을 를 은 는 의 에 와 로 으로 에서 에게 까지 부터'.split(' '));
  // '하다·되다'의 활용형: 앞말이 명사면 붙고('발표 / 하고'), 조사로 끝나면 띄운다('발표를 / 하고')
  const VERBAL = new Set(('하다 하고 하며 하여 하면 하지 하기 하게 하는 하도록 하였다 하였고 하였으며 한다 할 한 함 해 해서 했다 했고 합니다 함을 함으로써 ' +
    '하는지 하기를 하기도 하는데 하거나 하므로 하려는 하려고 하여야 해야 해도 되다 되고 되며 되어 되면 되지 되기 되게 되는 되도록 되었다 된다 된 될 됨 됩니다 ' +
    '시키다 시키고 시키며 시키는 시킨다 시킴').split(' '));
  const WHOLE1 = new Set('할 한 쓴 쓸 본 볼 된 될 준 줄 낸 낼 온 올 간 갈 큰 새 그 이 저 각 및 등 수 것 때 더 또 잘 못 안 중 후 전 약 총 두 세 네 몇 내'.split(' '));
  // 한 글자로 쓰이는 낱말(붙은 글을 낱말로 나눌 때만 쓴다)
  const NOUN1 = new Set('일 글 말 점 곳 힘 뜻 값 합 차 곱 몫 식 답 표 책 시 물 빛 땅 집 길 꽃 끝 앞 뒤 위 밖 속 옆 쪽 번 개 명 십 백 천 만 억 조 데 바 뿐 채 듯 척 탓 겸 측 반 팀 꿈 삶 몸 손 발 눈 달 별 산 강 숲 밤 낮 봄 문 방 옷 밥 색 맛'.split(' '));
  const stripTok = (t) => t.replace(/^[^가-힣A-Za-z0-9]+|[^가-힣A-Za-z0-9]+$/g, '');
  const TAILS = ['을', '를', '은', '는', '이', '가', '의', '에', '와', '과', '로', '도', '만', '으로', '에서', '하고', '하여', '하며', '한다', '하기', '하는', '할', '함', '한'];
  const NOUN_TAIL = /^(.{2,}?)(으로|에서|에게|을|를|은|는|이|가|의|에|와|과|로|도|만)$/;
  const VERB_TAIL = /^(.{2,}?)(하기|하고|하여|하며|한다|하는|했다|함|할|한)$/;
  const inVocab = (w, vocab) => vocab.has(w) || TAILS.some((t) => vocab.has(w + t));
  // 아는 낱말인지: 사전에 그대로 있거나, 조사·어미를 붙이거나 뗀 꼴이 있으면 안다고 본다
  function known(w, vocab) {
    if (w.length < 2) return false;
    if (inVocab(w, vocab)) return true;
    let m = NOUN_TAIL.exec(w);
    if (m && inVocab(m[1], vocab)) return true;
    m = VERB_TAIL.exec(w);
    return !!m && !particled(m[1], vocab) && inVocab(m[1], vocab); // '평가할'은 알지만 '우리가할'은 모른다
  }
  // 조사가 붙은 꼴인지('우리가', '계산을')
  function particled(w, vocab) {
    if (/(을|를|은|는)$/.test(w) || hasSubject(w, vocab)) return true;
    if (w.length >= 3 && /(이|가)$/.test(w) && !isStem(w, vocab)) return true; // '친구가' ('평가', '참가'는 두 글자)
    const m = /^(.{2,})(의|에|와|과|로|도|만)$/.exec(w);
    return !!m && (vocab.has(m[1]) || ['을', '를', '은', '는', '이', '가'].some((f) => vocab.has(m[1] + f)));
  }
  // 띄어 쓴 두 조각을 붙여도 되는지 볼 때는 더 엄격하게: 조사만 떼고 붙여 본다(어미는 떼지 않는다)
  const PTL_RE = /^(.{2,}?)(으로|에서|에게|을|를|은|는|이|가|의|에|와|과|로|도|만)$/;
  const FORMS = ['을', '를', '은', '는', '의', '에', '와', '으로', '에서', '적', '적인', '적으로', '하고', '하여', '하며', '한다', '하기', '하는'];
  function knownStrict(w, vocab) {
    if (w.length < 2) return false;
    if (vocab.has(w) || FORMS.some((f) => vocab.has(w + f))) return true;
    const m = PTL_RE.exec(w);
    return !!m && (vocab.has(m[1]) || FORMS.some((f) => vocab.has(m[1] + f)));
  }
  // 혼자서 낱말이 되는 한 글자('수', '할', '점', '함'). 그 밖의 한 글자는 낱말의 조각으로 본다
  const isWord1 = (ch) => WHOLE1.has(ch) || NOUN1.has(ch) || ch === '함' || ch === '됨';
  const isFrag = (w) => w.length === 1 && /[가-힣]/.test(w) && !isWord1(w);
  const isStem = (a2, vocab) => ['하고', '하여', '한다', '하기', '하는', '할', '함', '하며', '되는', '된다'].some((e) => vocab.has(a2 + e));
  // '분모가', '수가'처럼 명사에 '이/가'가 붙은 꼴인지('평가', '놀이'는 아니다)
  function hasSubject(a2, vocab) {
    if (!/(이|가)$/.test(a2)) return false;
    const stem = a2.slice(0, -1);
    if (stem.length === 1) return WHOLE1.has(stem);
    return vocab.has(stem) || ['을', '를', '의', '은', '는', '에', '와', '과'].some((f) => vocab.has(stem + f));
  }
  // 붙어 버린 한글을 아는 낱말로 나눈다. 다 나뉘지 않으면 null
  function segment(str, vocab, edges) {
    const n = str.length;
    const best = new Array(n + 1).fill(null);
    best[0] = { cost: 0, from: -1 };
    for (let i = 0; i < n; i += 1) {
      if (!best[i]) continue;
      for (let j = i + 1; j <= Math.min(n, i + 9); j += 1) {
        const w = str.slice(i, j);
        let c = null;
        if (j - i === 1) {
          if (WHOLE1.has(w) || (NOUN1.has(w) && (edges || j < n))) c = 1.6;
          else if (edges && (i === 0 || j === n)) c = 2.6; // 줄 끝에서 잘린 낱말의 한 글자('대 / 해')
        }
        else if (vocab.has(w)) c = 1;
        else if (known(w, vocab)) c = 1.15;
        if (c != null && j - i > 1 && /(을|를|은|는|의|에|와|과|로|고|며|여|서|게|해|다|함|기)$/.test(w)) c -= 0.1; // 어절 끝에 흔한 글자
        if (c == null) continue;
        const cost = best[i].cost + c;
        if (!best[j] || cost < best[j].cost) best[j] = { cost, from: i };
      }
    }
    if (!best[n]) return null;
    const parts = [];
    for (let j = n; j > 0; j = best[j].from) parts.unshift(str.slice(best[j].from, j));
    const out = [];
    for (const w of parts) {
      const last = out[out.length - 1];
      const tail = VERBAL.has(w) || /^(했|되었|됐|인지|인가|이다|이며|이고|이라|임을|입니다)/.test(w); // '비교 해야', '반영 되었는지', '사실 인지'
      if (last && last.length >= 2 && tail && !/(을|를|은|는|이|가|에|의|와|과|도|로|게|히)$/.test(last)) out[out.length - 1] = last + w;
      else out.push(w);
    }
    return out;
  }
  // 줄바꿈 자리에 띄어쓰기가 필요한지: PDF에는 낱말 중간에서 끊겼는지가 남아 있지 않아 추정한다
  // trail: 앞 줄 끝에 공백 글자가 있었는가(true·false, 모르면 undefined), trust: 이 문서가 낱말 경계의 줄 끝 공백을 글자로 남기는가
  function needSpace(prevText, nextText, full, vocab, trail, trust) {
    if (trail === true) return true; // 줄 끝에 공백 글자가 있었다: 낱말 경계에서 줄이 바뀐 것
    // 공백을 남기는 문서에서 공백 없이 다 찬 줄은 낱말 중간에서 끊긴 것('올 / 림'). 쉼표 뒤는 늘 낱말 경계라 아래 규칙으로 넘긴다
    if (trail === false && trust && full && !/[,，、]\s*$/.test(prevText)) return false;
    const a = prevText.split(' ').pop();
    const b = nextText.split(' ')[0];
    const a2 = stripTok(a);
    const b2 = stripTok(b);
    if (/[가-힣]$/.test(a)) {
      if (/^다[.,!?)\]]/.test(b) || nextText.trim() === '다') return false; // '…한 / 다.'
      if (SURE_PARTICLE.has(b2) && /^[가-힣]+[.,]?$/.test(b)) return false; // '재료 / 의 표현'
    }
    if (!full) return true; // 줄이 칸 끝까지 차지 않았으면 낱말 경계에서 끊긴 것
    if (!/[가-힣]$/.test(a) || !/^[가-힣]/.test(b)) return true;
    if (/^(몇|두|세|네)$/.test(a2) && known(b2, vocab)) return true; // '몇 / 가지', '두 / 자리'
    if (vocab.has(a2 + b2)) return false;
    if (PARTICLE.has(b2)) return false;
    if (VERBAL.has(b2)) {
      if (isStem(a2, vocab)) return false; // '평가 / 한다'
      return (WHOLE1.has(a2) && prevText.includes(' ')) || (a2.length >= 2 && /(을|를|은|는|에|에서|으로|게|히)$/.test(a2)) || hasSubject(a2, vocab);
    }
    if (WHOLE1.has(a2) && prevText.includes(' ')) return true; // '할', '쓴', '수'처럼 한 글자로 끝나는 낱말
    if (NOUN1.has(a2) && prevText.includes(' ') && known(b2, vocab)) return true; // '시 / 낭송하기'
    if (/^\d+[가-힣]{1,3}$/.test(a2)) return true; // '1가지', '3학년'
    if (vocab.has(a2) && vocab.has(b2)) return true;
    if (a2.length >= 2 && /(을|를|은|는|의|에|로|고|며|게|와|과|여|서|하기|하면|으면)$/.test(a2)) return true;
    if (/(통해|위해|대해|의해|관해|비해|인해)$/.test(a2)) return true;
    if (a2.length >= 3 && /(한|할|된|될|인|운|던)$/.test(a2)) return true; // 활용한 작품, 필요한 내용
    return false;
  }
  // '매 체 를 활 용 할 때'처럼 글자 사이가 벌어진 채 남은 구간을 붙이고, 아는 낱말 단위로 다시 띄운다
  function unspread(text, vocab) {
    return text.replace(/(^|[^가-힣])((?:[가-힣] ){3,}[가-힣])(?![가-힣])/g, (all, lead, run) => {
      const str = run.replace(/ /g, '');
      if (known(str, vocab)) return lead + str;
      const seg = segment(str, vocab, true);
      if (seg) return lead + seg.join(' ');
      // 아는 낱말로 나뉘지 않으면: 낱말로 쓰이지 않는 글자가 대부분이거나 긴 구간은 벌어진 글로 보고 붙인다
      const words = str.split('').filter((ch) => WHOLE1.has(ch) || NOUN1.has(ch)).length;
      return lead + (str.length >= 6 || words <= str.length / 4 ? str : run);
    });
  }
  // 표시해 둔 구간을 아는 낱말로 나눈다(나뉘지 않으면 붙인 채로 둔다)
  function settle(text, vocab) {
    return text.replace(/\uE000([가-힣]+)\uE001/g, (all, w) => {
      if (known(w, vocab)) return w;
      const seg = segment(w, vocab, true);
      return seg ? seg.join(' ') : w;
    });
  }
  const tidyLine = (text, vocab) => unspread(settle(text, vocab), vocab);
  const LONE = SURE_PARTICLE;
  // 한두 글자 조각 셋 이상이 이어져 있고 합치면 아는 낱말이 될 때 합친다('일 상생 활 에 서' → '일상생활에서')
  function gather(toks, vocab) {
    const out = [];
    let i = 0;
    while (i < toks.length) {
      let done = false;
      if (/^[^가-힣A-Za-z0-9]*[가-힣]{1,2}$/.test(toks[i])) { // 첫 조각에는 글머리표가 붙어 있을 수 있다('▪일 상생 활 에 서')
        for (let j = Math.min(toks.length, i + 7); j >= i + 3 && !done; j -= 1) {
          const win = toks.slice(i, j);
          const body = win.slice(1, -1).every((t) => /^[가-힣]{1,2}$/.test(t)) && /^[가-힣]{1,2}[.,]?$/.test(win[win.length - 1]);
          if (!body || win.filter((t) => stripTok(t).length === 1).length < 2) continue;
          const whole = stripTok(win.join(''));
          // 조사를 떼어 보지 않고, 합친 꼴 그대로(또는 조사를 붙인 꼴)가 사전에 있을 때만 합친다
          if (vocab.has(whole) || FORMS.some((f) => vocab.has(whole + f))) { out.push(win.join('')); i = j; done = true; }
        }
      }
      if (!done) { out.push(toks[i]); i += 1; }
    }
    return out;
  }
  // 남은 띄어쓰기 흔적을 고친다. 아는 낱말이 될 때만 붙이거나 나눈다.
  function mend(text, vocab) {
    return text.split('\n').map((line) => {
      const toks = gather(line.split(' '), vocab);
      const out = [];
      for (let i = 0; i < toks.length; i += 1) {
        const t = toks[i];
        const prev = out.length ? out[out.length - 1] : null;
        const t2 = stripTok(t);
        const joinable = prev != null && /[가-힣]$/.test(prev) && /^[가-힣]/.test(t);
        if (joinable) {
          const p2 = stripTok(prev);
          const n2 = i + 1 < toks.length && /[가-힣]$/.test(t) ? stripTok(toks[i + 1]) : '';
          // '의 미와'처럼 뒤와 합쳐야 낱말이 되는 한 글자는 그대로 두었다가 다음 차례에 붙인다
          const forward = t2.length === 1 && n2 && knownStrict(t2 + n2, vocab) && !vocab.has(p2 + t2);
          let glue = false;
          if (forward) glue = false;
          else if (/^[이가도만과로]$/.test(t2) && p2.length >= 2 && /(을|를|은|는|이|가|의|에|도|만|와|과|로)$/.test(p2)) glue = false; // '수를 만'
          else if ((isFrag(t2) || isFrag(p2)) && knownStrict(p2 + t2, vocab)) glue = true; // '모 습을', '읽 고', '효 과'
          else if (p2.length === 1 && t2.length === 1 && (vocab.has(p2 + t2) || ['을', '를', '은', '는', '의', '에'].some((f) => vocab.has(p2 + t2 + f)))) glue = true; // '단 원', '말 할'
          else if (LONE.has(t2) && !/(을|를|은|는)$/.test(p2)) glue = true; // '곳 을', '재료 의'
          else if (/^(적|적인|적으로)$/.test(t2)) glue = true; // '효과 적인'
          else if (t2 === '서' && /에$/.test(p2)) glue = true; // '가정에 서'
          else if (VERBAL.has(t2) && t2.length >= 2 && vocab.has(p2 + t2)) glue = true; // '유창 하게'
          if (glue) { out[out.length - 1] = prev + t; continue; }
          // '차이 를구분함': 조사가 뒷말에 붙어 버린 경우 앞말로 옮긴다
          const m = /^(을|를|은|는|의|와|과|에|로)([가-힣]{2,})$/.exec(t2);
          if (m && !known(t2, vocab) && known(m[2], vocab) && vocab.has(p2 + m[1])) {
            out[out.length - 1] = prev + m[1];
            out.push(t.slice(t.indexOf(m[1]) + m[1].length));
            continue;
          }
        }
        // 길게 붙어 버린 글('우리가할수있는일제안하기')은 아는 낱말로 모두 나뉠 때만 띄운다
        const run = /^([가-힣]{7,})([^가-힣]*)$/.exec(t);
        if (run && !known(run[1], vocab)) {
          const seg = segment(run[1], vocab);
          if (seg && seg.length >= 2) { out.push(seg.join(' ') + run[2]); continue; }
        }
        out.push(t);
      }
      return out.join(' ').replace(/([가-힣]) ([,.])(?= |$)/g, '$1$2'); // '보고 ,' → '보고,'
    }).join('\n');
  }
  // box: 칸의 왼쪽·오른쪽 선과, 그 단에서 글이 선에 가장 가까이 간 거리(칸 안 여백)
  // 줄 끝에서 칸 오른쪽 안 여백까지 남은 폭(글 높이의 몇 배인지)
  function lineRoom(ln, box) {
    if (!box || box.right == null || !(ln.h > 0)) return null;
    const cap = (v) => (v == null ? ln.h * 0.45 : Math.min(Math.max(v, 0), 7));
    const padR = cap(box.padR);
    let free = box.right - padR - ln.x2;
    if (box.left != null) {
      const padL = cap(box.padL == null ? box.padR : box.padL);
      const gapL = ln.x - box.left;
      const gapR = box.right - ln.x2;
      // 가운데 정렬된 줄은 남는 폭이 양쪽으로 나뉜다
      if (gapL > padL + 2 && gapR > padR + 2 && Math.abs(gapL - gapR) < 2.5) free += gapL - padL;
    }
    return free / ln.h;
  }
  function lineFull(ln, box) {
    const room = lineRoom(ln, box);
    return room != null && room < 1.15; // 한 글자도 더 들어갈 자리가 없으면 다 찬 줄
  }
  function joinWrapped(lines, box, vocab, trust) {
    let out = '';
    const allExact = lines.length > 0 && lines.every((ln) => ln.exact);
    const texts = lines.map((ln) => (ln.exact ? ln.text : tidyLine(ln.text, vocab)));
    lines.forEach((ln, i) => {
      const t = texts[i];
      if (i === 0) { out = t; return; }
      const prev = lines[i - 1];
      const prevText = texts[i - 1];
      const bullet = /^\s*[▪•·○◦●■□▶▷\-*–]|^\s*[\[(]?\d+[.)\]]|^\s*\[/.test(t);
      const endsSentence = /[.!?:\]]\s*$/.test(prevText);
      if (bullet || endsSentence) out += '\n' + t;
      else out += (needSpace(prevText, t, lineFull(prev, box), vocab, prev.trail, trust) ? ' ' : '') + t;
    });
    return allExact ? out : mend(unspread(out, vocab), vocab);
  }
  P.text = { needSpace, mend, unspread, segment, known, settle, glyphFlow }; // 시험용
  function addVocab(vocab, text) {
    const toks = unmark(String(text || '')).split(/\s+/);
    for (let i = 1; i < toks.length - 1; i += 1) {
      const t = stripTok(toks[i]);
      if (t.length >= 2 && /[가-힣]/.test(t)) vocab.add(t);
    }
  }
  P.vocabFrom = (texts) => {
    const v = new Set();
    for (const t of texts) for (const w of String(t || '').split(/\s+/)) { const k = stripTok(w); if (k.length >= 2) v.add(k); }
    return v;
  };

  async function parsePdf(u8, opts) {
    await ensurePdf();
    const lib = root.pdfjsLib;
    const doc = await lib.getDocument({
      data: u8, CMapReaderFactory: CMapReader, useWorkerFetch: false, cMapPacked: true,
      isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0,
    }).promise;
    const vocab = new Set((opts && opts.vocab) || []);
    const pages = [];
    let flowEnds = 0;
    let flowSpaced = 0;
    for (let p = 1; p <= doc.numPages; p += 1) {
      const page = await doc.getPage(p);
      const view = page.view || [0, 0, 595, 842];
      const [tc, ops] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
      const items = [];
      for (const it of tc.items) {
        if (typeof it.str !== 'string' || !it.str) continue;
        const t = it.transform;
        const h = it.height || Math.hypot(t[2], t[3]) || 10;
        items.push({ str: it.str, x: t[4], y: t[5], w: it.width || 0, h });
      }
      const fl = glyphFlow(ops, lib.OPS, items);
      if (fl) items.forEach((it, i) => { it.tr = fl.tr[i]; it.exactStr = fl.exact[i]; });
      // 줄 끝(다음 조각이 다른 줄에서 시작하는 자리) 가운데 공백 글자가 있는 곳이 얼마나 되는지 센다
      if (fl) {
        const solid = items.filter((it) => it.str.trim()); // 공백만 든 조각은 건너뛴다(pdf.js는 줄 끝 공백을 따로 떼어 낸다)
        for (let i = 0; i + 1 < solid.length; i += 1) {
          if (Math.abs(solid[i + 1].y - solid[i].y) <= Math.max(2, solid[i].h * 0.45)) continue;
          flowEnds += 1;
          if (solid[i].tr > 0) flowSpaced += 1;
        }
      }
      const allTables = buildTables(pageSegments(ops, lib.OPS));
      // 모아 찍기(한 장에 두 쪽): 가로로 긴 종이의 왼쪽 반과 오른쪽 반에 표가 따로 있으면 두 쪽으로 나누어 왼쪽부터 읽는다
      let parts = [{ tables: allTables, items }];
      const W = view[2] - view[0];
      if (W > (view[3] - view[1]) * 1.15 && allTables.length >= 2) {
        const mid = view[0] + W / 2;
        const left = allTables.filter((t) => t.x1 <= mid + W * 0.03);
        const right = allTables.filter((t) => t.x0 >= mid - W * 0.03 && !left.includes(t));
        if (left.length && right.length && left.length + right.length === allTables.length) {
          const gx = (Math.max(...left.map((t) => t.x1)) + Math.min(...right.map((t) => t.x0))) / 2;
          const side = (it) => it.x + Math.min(it.w, 20) / 2 < gx;
          parts = [{ tables: left, items: items.filter(side) }, { tables: right, items: items.filter((it) => !side(it)) }];
        }
      }
      for (const part of parts) {
        const tables = part.tables;
        const loose = [];
        for (const it of part.items) {
          const px = it.x + Math.min(it.w / 2, 3);
          const py = it.y + it.h * 0.3;
          const tb = tables.find((t) => px >= t.x0 - 1 && px <= t.x1 + 1 && py <= t.yTop + 1 && py >= t.yBottom - 1);
          if (!tb) { if (it.str.trim()) loose.push(it); continue; }
          let r = 0;
          while (r < tb.R - 1 && py < tb.ys[r + 1]) r += 1;
          let c = 0;
          while (c < tb.C - 1 && px > tb.xs[c + 1]) c += 1;
          tb.cellAt(r, c).items.push(it);
        }
        pages.push({ p, tables, loose, items: part.items, view, half: parts.length > 1 ? parts.indexOf(part) + 1 : 0 });
      }
      page.cleanup();
    }
    const pageCount = doc.numPages;
    await doc.destroy();

    // 한글이 만든 PDF처럼 띄어쓰기를 공백 글자로 남기는 문서인지: 줄 끝 가운데 공백 글자가 있는 곳이 어느 정도 있으면 그렇다.
    // 브라우저·워드 등이 만든 PDF는 줄 끝 공백을 버리므로 이 단서를 쓰지 않고 간격과 낱말 사전으로 추정한다.
    const trust = flowSpaced >= 5 && flowSpaced / flowEnds >= 0.15;
    for (const pg of pages) {
      if (trust) for (const it of pg.items) if (it.exactStr != null) { it.str = it.exactStr; it.ex = true; }
      const widths = glyphWidths(pg.items);
      pg.looseLines = itemsToLines(pg.loose, widths).filter((ln) => unmark(ln.text));
      for (const ln of pg.looseLines) addVocab(vocab, ln.text);
      for (const tb of pg.tables) {
        tb.padL = [];
        tb.padR = [];
        for (const cell of tb.cells) {
          cell.lines = itemsToLines(cell.items, widths).filter((ln) => unmark(ln.text));
          const k = cell.c2 + 1;
          for (const ln of cell.lines) {
            addVocab(vocab, ln.text);
            const dr = tb.xs[k] - ln.x2;
            if (dr >= 0 && (tb.padR[k] == null || dr < tb.padR[k])) tb.padR[k] = dr;
            const dl = ln.x - tb.xs[cell.c];
            if (dl >= 0 && (tb.padL[cell.c] == null || dl < tb.padL[cell.c])) tb.padL[cell.c] = dl;
          }
        }
      }
    }

    // 쪽마다 되풀이되는 머리말·바닥글(학교 이름, '3학년 2학기 평가계획', '2 / 7' 따위)을 가려낸다.
    // 이런 글이 표 사이에 끼면 쪽을 넘어 이어지는 표가 끊어져 둘째 쪽부터 읽히지 않는다.
    const lineKey = (t) => unmark(t).replace(/\d+/g, '#').replace(/\s+/g, '');
    const seen = new Map();
    pages.forEach((pg, pi) => {
      const H = pg.view[3] - pg.view[1] || 842;
      for (const ln of pg.looseLines) {
        ln.key = lineKey(ln.text);
        ln.yr = (ln.y - pg.view[1]) / H;
        if (ln.key.length < 2 || !/[가-힣A-Za-z]/.test(ln.key)) continue;
        if (!seen.has(ln.key)) seen.set(ln.key, []);
        seen.get(ln.key).push({ pi, yr: ln.yr });
      }
    });
    pages.forEach((pg, pi) => {
      const H = pg.view[3] - pg.view[1] || 842;
      for (const ln of pg.looseLines) {
        const same = (seen.get(ln.key) || []).filter((e) => e.pi !== pi && Math.abs(e.yr - ln.yr) <= 0.012);
        ln.rep = same.length > 0; // 다른 쪽의 같은 자리에도 있는 글
        ln.dup = same.some((e) => e.pi < pi); // 되풀이된 글(처음 나온 쪽의 것만 남긴다)
      }
    });

    const cellBox = (tb, cell) => ({ left: tb.xs[cell.c], right: tb.xs[cell.c2 + 1], padL: tb.padL[cell.c], padR: tb.padR[cell.c2 + 1] });

    const blocks = [];
    const pageInfo = {};
    let lastTable = null;
    for (const pg of pages) {
      const pageBlocks = [];
      const codes = new Set();
      let chars = 0; // 그 쪽에서 읽은 글자 수(0에 가까우면 스캔한 그림 쪽일 수 있다)
      const noteCodes = (t) => { chars += flatLen(t); for (const m of String(t).matchAll(STD_CODE)) codes.add(m[0].replace(/\s+/g, '').replace(/[–—‐‑−－]/g, '-')); };
      for (const ln of pg.looseLines) {
        const text = clean(ln.exact ? ln.text : mend(tidyLine(ln.text, vocab), vocab));
        noteCodes(text);
        if (ln.dup) continue;
        pageBlocks.push({ y: ln.y, block: { type: 'p', text, page: pg.p, edge: ln.rep } }); // edge: 여러 쪽에 되풀이되는 머리말·바닥글. 한 번만 나오는 글은 구역 제목일 수 있어 표를 끊는다
      }
      let nTables = 0;
      for (const tb of pg.tables) {
        const H = pg.view[3] - pg.view[1] || 842;
        const table = { type: 'table', rows: tb.R, cols: tb.C, cells: [], page: pg.p, xs: tb.xs, top: (pg.view[3] - tb.yTop) / H, bottom: (pg.view[3] - tb.yBottom) / H }; // top·bottom: 쪽 맨 위에서 표의 위·아래 끝까지의 거리(쪽 높이에 대한 비율)
        table.trust = trust; // 공백 글자로 띄어쓰기를 알 수 있는 PDF인가(칸이 쪽을 넘어 나뉠 때 낱말 중간에서 끊겼는지 가리는 데 쓴다)
        for (const cell of tb.cells) {
          let text = clean(joinWrapped(cell.lines, cellBox(tb, cell), vocab, trust));
          // 칸의 마지막 줄이 낱말 경계에서 끝났으면 공백 하나를 남긴다(다음 쪽 첫머리 조각을 이을 때 띄울지 알려 준다)
          const last = cell.lines[cell.lines.length - 1];
          if (trust && text && last && last.trail === true) text += ' ';
          table.cells.push({ r: cell.r, c: cell.c, rs: cell.r2 - cell.r + 1, cs: cell.c2 - cell.c + 1, text });
        }
        for (const c of table.cells) noteCodes(c.text);
        if (table.cells.some((c) => c.text)) {
          buildGrid(table);
          table.rowPage = new Array(table.rows).fill(pg.p);
          pageBlocks.push({ y: tb.yTop, block: table });
          nTables += 1;
        }
      }
      pageInfo[pg.p] = { codes: codes.size, tables: nTables, chars };
      pageBlocks.sort((a, b) => b.y - a.y);
      for (const { block } of pageBlocks) {
        if (block.type === 'p') {
          if (isPageFurniture(block.text)) continue; // 쪽 번호
          blocks.push(block);
          if (!block.edge) lastTable = null; // 본문 글이 끼면 표가 이어지지 않는다
          continue;
        }
        // 쪽을 넘어 이어지는 표는 하나로 합친다
        if (lastTable && sameColumns(lastTable, block)) {
          appendTable(lastTable, block);
          continue;
        }
        blocks.push(block);
        lastTable = block;
      }
    }
    blocks.pageCount = pageCount;
    blocks.pageInfo = pageInfo;
    return blocks;
  }
  const flatLen = (t) => String(t || '').replace(/\s+/g, '').length;
  // 성취기준 코드(쪽마다 몇 개가 적혀 있는지 세는 데 쓴다)
  const STD_CODE = /\[\s*\d{1,2}\s*[가-힣A-Za-zⅠⅡ]{1,6}(?:\s*\([가-힣]{1,4}\))?\s*\d{0,2}\s*[-–—‐‑−－]\s*\d{2}(?:\s*[-–—‐‑−－]\s*\d{2})?\s*\]/g;
  const isPageFurniture = (t) => /^[-–—\s]*\d{1,3}[-–—\s]*$/.test(t) || /^\d{1,3}\s*\/\s*\d{1,3}$/.test(t);
  // 두 표의 세로선 위치가 같은지(너비가 조금 달라도 비율이 같으면 같은 표로 본다)
  function sameColumns(a, b) {
    if (!a.xs || !b.xs || a.cols !== b.cols) return false;
    if (a.xs.every((x, i) => Math.abs(x - b.xs[i]) <= 4)) return true;
    const wa = a.xs[a.cols] - a.xs[0];
    const wb = b.xs[b.cols] - b.xs[0];
    return wa > 0 && wb > 0 && a.xs.every((x, i) => Math.abs((x - a.xs[0]) / wa - (b.xs[i] - b.xs[0]) / wb) <= 0.012);
  }
  function appendTable(a, b) {
    const offset = a.rows;
    for (const c of b.cells) a.cells.push({ r: c.r + offset, c: c.c, rs: c.rs, cs: c.cs, text: c.text, cont: c.r === 0 });
    a.rows += b.rows;
    a.bottom = b.bottom; // 표가 끝나는 자리는 마지막 쪽 기준
    a.rowPage = (a.rowPage || []).concat(b.rowPage || new Array(b.rows).fill(b.page));
    a.breaks = (a.breaks || []).concat([offset]);
    buildGrid(a);
  }

  // ── 진입점 ──────────────────────────────────────────────────────────
  const startsWith = (u8, bytes) => bytes.every((b, i) => u8[i] === b);
  P.sniff = (u8, name) => {
    if (startsWith(u8, [0x25, 0x50, 0x44, 0x46])) return 'pdf';
    if (startsWith(u8, [0xd0, 0xcf, 0x11, 0xe0])) return 'hwp';
    if (startsWith(u8, [0x50, 0x4b, 0x03, 0x04])) return /\.hwpx$/i.test(name || '') ? 'hwpx' : 'zip';
    return 'text';
  };
  P.bytes = async (u8, name, opts) => {
    let kind = P.sniff(u8, name);
    let blocks;
    if (kind === 'pdf') blocks = await parsePdf(u8, opts);
    else if (kind === 'hwp') blocks = parseHwp5(u8);
    else if (kind === 'hwpx' || kind === 'zip') {
      try { blocks = parseHwpx(u8); kind = 'hwpx'; }
      catch (e) { throw new Error(kind === 'zip' ? '지원하지 않는 파일입니다. PDF, HWP, HWPX 파일을 올려 주세요.' : e.message); }
    } else {
      const text = new TextDecoder('utf-8').decode(u8);
      if (/\u0000/.test(text.slice(0, 2000))) throw new Error('지원하지 않는 파일입니다. PDF, HWP, HWPX 파일을 올려 주세요.');
      blocks = text.split(/\n+/).map((t) => t.trim()).filter(Boolean).map((t) => ({ type: 'p', text: t }));
    }
    // PDF는 쪽 수와 쪽마다 적힌 성취기준 코드 수도 돌려준다(빠뜨린 쪽을 알리는 데 쓴다)
    return { kind, blocks, pageCount: blocks.pageCount || 0, pageInfo: blocks.pageInfo || null };
  };
  P.file = async (file, opts) => {
    const u8 = new Uint8Array(await file.arrayBuffer());
    const out = await P.bytes(u8, file.name, opts);
    out.name = file.name;
    return out;
  };

  // AI에 보내거나 사람이 확인할 때 쓰는 글 형태. PDF는 쪽이 바뀔 때마다 '── 3쪽 ──' 줄을 넣는다.
  P.PAGE_MARK = /^── (\d+)쪽 ──$/;
  P.toText = (blocks, limit) => {
    const out = [];
    let page = 0;
    const mark = (p) => { if (p && p !== page) { page = p; out.push(`── ${p}쪽 ──`); } };
    for (const b of blocks) {
      if (b.type === 'p') { mark(b.page); out.push(b.text); }
      else {
        out.push('[표]');
        for (let r = 0; r < b.rows; r += 1) {
          mark(b.rowPage ? b.rowPage[r] : b.page);
          out.push('| ' + b.grid[r].map((t, c) => (b.origin[r][c] ? t.replace(/\n/g, ' / ') : t ? '〃' : '')).join(' | ') + ' |');
        }
        out.push('[표 끝]');
      }
    }
    const text = out.join('\n');
    return limit && text.length > limit ? text.slice(0, limit) : text;
  };
  // 글을 AI에 나눠 보낼 때: 쪽 경계에서 자른다(표 한 줄이 둘로 쪼개지지 않게). 한 쪽이 너무 길면 줄 단위로 자른다.
  P.chunkText = (text, size) => {
    const max = size || 20000;
    const lines = String(text || '').split('\n');
    const chunks = [];
    let cur = [];
    let len = 0;
    const flush = () => { if (cur.length) chunks.push(cur.join('\n')); cur = []; len = 0; };
    for (const ln of lines) {
      const startsPage = P.PAGE_MARK.test(ln);
      if (cur.length && (len + ln.length + 1 > max || (startsPage && len > max * 0.6))) flush();
      cur.push(ln);
      len += ln.length + 1;
    }
    flush();
    return chunks;
  };
})(typeof window !== 'undefined' ? window : globalThis);
