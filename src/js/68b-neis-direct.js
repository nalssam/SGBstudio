/* 나이스에 바로 넣기(즐겨찾기 단추).
   - 생기부 사이트에서 '나이스용 복사'를 누르면 넣을 글(번호와 글만, 이름 없음)이 클립보드에 담긴다.
   - 나이스 입력 화면에서 즐겨찾기 막대의 단추를 누르면 작은 창이 뜨고, 붙여넣으면(Ctrl+V)
     나이스 화면의 줄마다 번호를 읽어 그 번호의 입력 칸에 글을 넣는다. 키보드로 칸을 옮겨 다니지 않는다.
   - 저장은 선생님이 나이스의 [저장]을 직접 누른다. 인터넷으로 아무것도 보내지 않는다.
   - 화면 두 갈래:
     · 줄마다 글상자가 있는 화면: 글상자마다 같은 줄의 번호를 읽는다.
     · 나이스 4세대 표(eXBuilder6): 고른 칸에만 글상자가 생기고 나머지 줄은 같은 모양의 그림(div)이다.
       머리줄에서 '번호'와 글 칸의 가로 위치를 읽고, 줄마다 그 칸을 눌러 글상자를 연 뒤 넣고 나와서 확인한다.
       화면에 보이는 줄만 그려지므로 표를 내려 가며 넣는다.
   단추 안에 들어가는 코드(run)는 바깥 것을 쓰지 않는 한 덩어리여야 한다(나이스 화면에서 그대로 돈다). */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const N = (S.neis = S.neis || {});
  const MARK = 'SGBNEIS1';

  // 클립보드에 담을 글: 표시 + JSON. items: [{ no, text }]
  N.payload = (plan, meta) => MARK + JSON.stringify({
    v: 1,
    title: plan.col.title,
    kind: plan.col.id || '',
    klass: (meta && meta.klass) || '',
    items: plan.items.filter((it) => it.act === 'p').map((it) => ({ no: it.no, text: it.text })),
    skipped: plan.items.filter((it) => it.act !== 'p').map((it) => it.no),
    // 나이스 목록에 줄이 있는 번호 차례(목록에 줄 없음으로 표시한 번호는 뺀다): 번호를 못 읽는 화면에서 칸 차례에 쓴다
    order: plan.items.filter((it) => it.why !== 'gone').map((it) => it.no),
  });

  // ── 나이스 화면에서 도는 코드 ─────────────────────────────────────────
  // 이 함수는 문자열로 바뀌어 즐겨찾기 단추에 들어간다. 바깥 변수를 쓰지 말 것.
  function run(opts) {
    var O = opts || {};
    var W = O.win || window;
    var VER = O.ver || '';
    var PANEL = 'sgb-neis-panel';
    var MARK = 'SGBNEIS1';
    var D = W.document;
    var old = D.getElementById(PANEL);
    if (old) { old.remove(); if (!O.keep) return; }
    var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

    // 모든 화면 조각(같은 주소의 iframe 포함)
    function docs() {
      var out = [];
      (function walk(w) {
        try { if (w.document && w.document.body) out.push(w.document); } catch (e) { return; }
        for (var i = 0; i < w.frames.length; i += 1) walk(w.frames[i]);
      })(W);
      return out;
    }
    function shown(el) {
      if (!el.getClientRects().length) return false;
      var r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 12) return false;
      var cs = el.ownerDocument.defaultView.getComputedStyle(el);
      return cs.visibility !== 'hidden' && cs.display !== 'none';
    }
    // 입력 칸: 보이는 여러 줄 입력 칸
    function boxes() {
      var out = [];
      docs().forEach(function (d) {
        var list = d.querySelectorAll('textarea');
        for (var i = 0; i < list.length; i += 1) {
          var t = list[i];
          if (t.closest('#' + PANEL) || t.disabled || t.readOnly || !shown(t)) continue;
          out.push(t);
        }
      });
      return out;
    }
    // 줄: 이 칸만 품고 다른 칸은 품지 않는 가장 큰 바깥 요소
    function rowOf(t, set) {
      var el = t;
      var up = t.parentElement;
      while (up && up !== up.ownerDocument.body) {
        var n = 0;
        for (var i = 0; i < set.length && n < 2; i += 1) if (set[i] !== t && up.contains(set[i])) n += 1;
        if (n) break;
        el = up;
        up = up.parentElement;
      }
      return el;
    }
    var SKIPTAG = { TEXTAREA: 1, SELECT: 1, OPTION: 1, SCRIPT: 1, STYLE: 1, BUTTON: 1 };
    function tokensIn(el) {
      var out = [];
      var w = el.ownerDocument.createTreeWalker(el, 4, null);
      var n;
      while ((n = w.nextNode())) {
        var p = n.parentElement;
        if (!p || SKIPTAG[p.tagName] || p.closest('textarea,select,button')) continue;
        var s = n.nodeValue.replace(/\s+/g, ' ').trim();
        if (s) s.split(' ').forEach(function (x) { out.push(x); });
      }
      return out;
    }
    // 글자 없이 그림·속성으로만 번호를 둔 화면: aria-label·title·alt·data-* 값에서 읽는다
    function attrTokens(row, t) {
      var out = [];
      var els = [row].concat(Array.prototype.slice.call(row.querySelectorAll('*')));
      els.forEach(function (el) {
        if (el.closest && el.closest('select,button')) return;
        for (var i = 0; i < el.attributes.length; i += 1) {
          var a = el.attributes[i];
          if (!/^(?:aria-label|title|alt|data-[\w-]+|placeholder)$/.test(a.name)) continue;
          var v = String(a.value || '').replace(/(\d+)\s*번/g, '$1 ').replace(/\s+/g, ' ').trim();
          if (/^data-/.test(a.name) && /^\d{1,2}$/.test(v) && !/(?:no|num|번호|seq|idx|stu)/i.test(a.name)) continue;
          if (v && v.length < 40) v.split(' ').forEach(function (x) { out.push(x); });
        }
      });
      return out;
    }
    var NAME = /^[가-힣]{2,5}$/;
    var NOT_NAME = /^(?:삭제|저장|조회|번호|성명|이름|학년|학기|순번|반|전출|전입|Byte|바이트|확인|취소|자료|입력|보기|가져오기|참고자료)$/;
    // 번호: 이름 바로 앞의 숫자(순번·번호가 함께 있으면 이름에 가까운 쪽)
    function pick(tokens) {
      var lastNo = null;
      for (var i = 0; i < tokens.length; i += 1) {
        var x = tokens[i];
        if (/^\d{1,2}$/.test(x)) { lastNo = +x; continue; }
        if (lastNo != null && NAME.test(x) && !NOT_NAME.test(x)) return { no: lastNo, name: x };
      }
      return lastNo != null ? { no: lastNo, name: '' } : null;
    }
    // 같은 줄 높이에 있는 칸들(번호·이름이 다른 표에 따로 그려진 화면)
    function besideTokens(t, row) {
      var d = t.ownerDocument;
      var r = row.getBoundingClientRect();
      var tr = t.getBoundingClientRect();
      var top = Math.max(r.top, tr.top - 4);
      var bottom = Math.min(r.bottom, tr.bottom + 4);
      if (bottom - top < 6) { top = tr.top; bottom = tr.bottom; }
      var cells = [];
      var all = d.body.querySelectorAll('td,th,div,span,a,p,label');
      for (var i = 0; i < all.length; i += 1) {
        var el = all[i];
        if (el.children.length || el.closest('#' + PANEL)) continue;
        var s = (el.textContent || '').trim();
        if (!s || s.length > 8 || !(/^\d{1,2}$/.test(s) || NAME.test(s))) continue;
        var b = el.getBoundingClientRect();
        var cy = (b.top + b.bottom) / 2;
        if (!b.width || cy < top || cy > bottom || b.left >= tr.left) continue;
        cells.push({ x: b.left, s: s });
      }
      cells.sort(function (a, b) { return a.x - b.x; });
      return cells.map(function (c) { return c.s; });
    }
    function bytesOf(row) {
      var m = /([\d,]+)\s*(?:Byte|byte|바이트)/.exec(row.textContent || '');
      return m ? +m[1].replace(/,/g, '') : null;
    }
    function rows() {
      var set = boxes();
      var out = [];
      set.forEach(function (t) {
        var row = rowOf(t, set);
        var who = pick(tokensIn(row)) || pick(attrTokens(row, t)) || pick(besideTokens(t, row));
        out.push({ box: t, row: row, no: who ? who.no : null, name: who ? who.name : '' });
      });
      if (orderMode) {
        // 번호를 읽을 수 없는 화면: 가장 많은 모양의 칸만 골라 위에서부터 차례대로 번호를 붙인다
        var cnt = {};
        out.forEach(function (r) { var k = r.box.className + '|' + Math.round(r.box.getBoundingClientRect().width / 20); cnt[k] = (cnt[k] || 0) + 1; });
        var best = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0];
        out = out.filter(function (r) { return r.box.className + '|' + Math.round(r.box.getBoundingClientRect().width / 20) === best; });
        out.sort(function (a, b) { return a.box.getBoundingClientRect().top - b.box.getBoundingClientRect().top; });
        var its = (data && data.items) || [];
        var nos = (data && data.order) || its.map(function (it) { return it.no; });
        out.forEach(function (r, i) { r.no = i < nos.length ? nos[i] : null; r.name = ''; });
      }
      return out;
    }
    function screenName() {
      var KNOWN = ['학기말종합의견', '행동특성 및 종합의견', '행동특성및종합의견', '자율·자치활동', '자율활동', '동아리활동', '진로활동', '교과학습발달상황', '세부능력', '봉사활동', '학생부자료기록'];
      var hit = '';
      docs().forEach(function (d) {
        var hs = d.querySelectorAll('h1,h2,h3,h4,.title,[class*="title"],[class*="Title"]');
        for (var i = 0; i < hs.length && !hit; i += 1) {
          if (!shown(hs[i])) continue;
          var s = (hs[i].textContent || '').replace(/\s+/g, ' ').trim();
          for (var k = 0; k < KNOWN.length; k += 1) if (s.indexOf(KNOWN[k]) >= 0 && s.length < 40) { hit = s; break; }
        }
      });
      return hit;
    }
    function chosen() {
      var out = [];
      docs().forEach(function (d) {
        var ss = d.querySelectorAll('select');
        for (var i = 0; i < ss.length; i += 1) if (shown(ss[i]) && ss[i].selectedIndex >= 0 && !ss[i].closest('#' + PANEL)) out.push((ss[i].options[ss[i].selectedIndex].text || '').trim());
        var cb = d.querySelectorAll('[role=combobox]');
        for (var k = 0; k < cb.length; k += 1) {
          var c = cb[k];
          if (c.closest('#' + PANEL) || !shown(c)) continue;
          var al = c.getAttribute('aria-label') || '';
          var v = al.indexOf(',') >= 0 ? al.slice(al.lastIndexOf(',') + 1) : (c.value != null ? c.value : c.textContent);
          v = String(v || '').replace(/\s+/g, ' ').trim();
          if (v && v.length < 30) out.push(v);
        }
      });
      return out;
    }
    function scroller(el) {
      var p = el.parentElement;
      while (p) {
        var cs = p.ownerDocument.defaultView.getComputedStyle(p);
        if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight + 8) return p;
        p = p.parentElement;
      }
      return null;
    }
    // 칸에 글을 넣고 나이스가 알아차리게 알린다
    function put(t, text) {
      var w = t.ownerDocument.defaultView;
      try { t.focus({ preventScroll: true }); } catch (e) { /* 무시 */ } // 칸으로 화면이 튀지 않게
      if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT') {
        var desc = Object.getOwnPropertyDescriptor((t.tagName === 'INPUT' ? w.HTMLInputElement : w.HTMLTextAreaElement).prototype, 'value');
        desc.set.call(t, text);
      } else t.textContent = text; // contenteditable
      var fire = function (type, K) {
        try { t.dispatchEvent(K ? new w.KeyboardEvent(type, { bubbles: true, key: 'End', code: 'End' }) : type === 'input' ? new w.InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }) : new w.Event(type, { bubbles: true })); } catch (e) {
          try { t.dispatchEvent(new w.Event(type, { bubbles: true })); } catch (e2) { /* 무시 */ }
        }
      };
      fire('keydown', 1); fire('input'); fire('keyup', 1); fire('change');
      try { t.blur(); } catch (e) { /* 무시 */ }
      fire('blur');
    }

    // ── 나이스 4세대 표: 고른 칸에만 글상자가 생기는 화면 ─────────────────
    var ROWSEL = '.cl-grid-row,[role=row],tr';
    var HEADNO = /^반?번호$/;
    var NOTTX = /^(?:반?번호|순번|성명|이름|학생명|글자수|바이트|byte|위탁|참고자료|선택|비고|상태|구분|학년|반)$/i;
    var WANTTX = /(종합의견|특기사항|세부능력|발달상황|활동상황|의견)/;
    var clean = function (s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); };
    var squash = function (s) { return String(s == null ? '' : s).replace(/[\s·ㆍ.\/()]/g, ''); };
    // 머리 칸 이름: 한글·영문·숫자만(정렬 표시 ▲▼, 필수 표시 * 등을 뺀다)
    var hkey = function (s) { return String(s == null ? '' : s).replace(/[^가-힣a-zA-Z0-9]/g, ''); };
    var textOf = function (el) { return clean(el.innerText != null ? el.innerText : el.textContent); };
    var rectOf = function (el) { return el.getBoundingClientRect(); };
    // 줄의 칸들(보이는 것만). 칸을 한 겹 더 싼 줄도 있다
    function kids(row) {
      var cs = Array.prototype.slice.call(row.children);
      while (cs.length === 1 && cs[0].children.length > 1) cs = Array.prototype.slice.call(cs[0].children);
      return cs.filter(function (c) { var r = rectOf(c); return r.width > 0 && r.height > 0; });
    }
    // 칸의 글: 글상자가 열려 있으면 그 값, 아니면 보이는 글
    function cellText(c) {
      var t = c.querySelector('textarea,input[type=text],input:not([type])');
      return t ? (t.value || '') : textOf(c);
    }
    function numOf(s) {
      s = clean(s);
      var m = /^(\d{1,2})\s*번?$/.exec(s) || /^\d{1,2}\s*[-.]\s*(\d{1,2})$/.exec(s) || /^\d{1,2}\s*[-.]\s*\d{1,2}\s*[-.]\s*(\d{1,2})$/.exec(s);
      return m ? +m[1] : null;
    }
    function headScore(t, w) {
      var title = hkey(data && data.title);
      return (WANTTX.test(t) ? 2 : 0) + (title.length > 1 && t.indexOf(title) >= 0 ? 4 : 0) + (w > 240 ? 1 : 0);
    }
    // 머리줄: '번호' 칸과 글 칸이 함께 있는 줄
    function heads() {
      var out = [];
      docs().forEach(function (d) {
        var cand = Array.prototype.slice.call(d.querySelectorAll(ROWSEL));
        var leaves = d.querySelectorAll('div,span,th,td,a,label');
        for (var i = 0; i < leaves.length; i += 1) {
          var e = leaves[i];
          if (e.children.length > 1 || !HEADNO.test(hkey(e.textContent))) continue;
          var r = e.closest(ROWSEL) || (e.parentElement && e.parentElement.parentElement);
          if (r && cand.indexOf(r) < 0) cand.push(r);
        }
        cand.forEach(function (r) {
          if (r.closest('#' + PANEL) || !r.getClientRects().length) return;
          var cs = kids(r);
          if (cs.length < 2 || cs.length > 40) return;
          var no = null, tx = null, nm = null, best = 0;
          cs.forEach(function (c) {
            var t = hkey(textOf(c));
            if (!t || t.length > 30) return;
            if (HEADNO.test(t)) { if (!no) no = c; return; }
            if (/^(?:성명|이름|학생명)$/.test(t)) { if (!nm) nm = c; return; }
            if (NOTTX.test(t)) return;
            var sc = headScore(t, rectOf(c).width);
            if (sc > best) { best = sc; tx = c; }
          });
          if (no && tx) out.push({ doc: d, row: r, no: no, tx: tx, nm: nm, score: best });
        });
      });
      out.sort(function (a, b) { return b.score - a.score || rectOf(b.tx).width - rectOf(a.tx).width; });
      return out;
    }
    // 머리 칸과 가로로 가장 많이 겹치는 줄의 칸
    function overX(row, b) {
      var cs = kids(row), best = null, bw = 0;
      for (var i = 0; i < cs.length; i += 1) {
        var r = rectOf(cs[i]);
        var w = Math.min(r.right, b.right) - Math.max(r.left, b.left);
        if (w > bw) { bw = w; best = cs[i]; }
      }
      return bw >= Math.min(10, (b.right - b.left) / 3) ? best : null;
    }
    // 표 읽기: 줄마다 { no, cell(글 칸), vis(화면에 보여 누를 수 있음) }
    var headMemo = null;
    function grid() {
      var H = headMemo;
      if (!H || !H.row.isConnected || !H.no.isConnected || !H.tx.isConnected) H = headMemo = heads()[0] || null;
      if (!H) return null;
      var d = H.doc, w = d.defaultView;
      var nb = rectOf(H.no), tb = rectOf(H.tx), hb = rectOf(H.row), mb = H.nm && H.nm.isConnected ? rectOf(H.nm) : null;
      var host = H.row.closest('.cl-grid,[role=grid],[role=treegrid],table');
      if (!host) { host = H.row.parentElement; for (var up = 0; up < 6 && host.parentElement && host.querySelectorAll(ROWSEL).length < 3; up += 1) host = host.parentElement; }
      var nums = [], cells = [];
      var rs = host.querySelectorAll(ROWSEL);
      for (var i = 0; i < rs.length; i += 1) {
        var r = rs[i];
        if (r === H.row || r.contains(H.row) || H.row.contains(r) || r.querySelector(ROWSEL) || r.closest('#' + PANEL)) continue;
        var rb = rectOf(r);
        if (!rb.height || rb.top < hb.bottom - 2) continue;
        var cy = (rb.top + rb.bottom) / 2;
        var nc = overX(r, nb), tc = overX(r, tb);
        if (nc) {
          var no = numOf(textOf(nc));
          var mc = mb ? overX(r, mb) : null;
          if (no != null) nums.push({ no: no, cy: cy, h: rb.height, name: mc ? textOf(mc).slice(0, 12) : '' });
        }
        if (tc) cells.push({ cell: tc, row: r, cy: cy, h: rb.height });
      }
      // 번호와 글 칸을 같은 높이끼리 잇는다(같은 줄이거나, 앞 열이 따로 그려진 표)
      var out = [];
      nums.forEach(function (n) {
        var best = null, bd = 1e9;
        cells.forEach(function (c) { var dd = Math.abs(c.cy - n.cy); if (dd < bd) { bd = dd; best = c; } });
        if (best && bd < Math.max(6, Math.min(n.h, best.h) / 2)) out.push({ no: n.no, name: n.name, cell: best.cell, row: best.row, cy: best.cy });
      });
      out.sort(function (a, b) { return a.cy - b.cy; });
      var sc = out.length ? scroller(out[0].cell) : null;
      var sc2 = null; // 줄의 조상이 아닌, 표 안에 따로 있는 스크롤 막대
      if (!sc) {
        var ds = host.querySelectorAll('div');
        for (var j = 0; j < ds.length && !sc2; j += 1) {
          var e2 = ds[j];
          if (e2.scrollHeight > e2.clientHeight + 8 && /(auto|scroll)/.test(w.getComputedStyle(e2).overflowY)) sc2 = e2;
        }
      }
      var top = Math.max(hb.bottom, 0), bottom = w.innerHeight;
      if (sc) { var sr = rectOf(sc); top = Math.max(top, sr.top); bottom = Math.min(bottom, sr.bottom); } else bottom = Math.min(bottom, rectOf(host).bottom);
      var by = {};
      out.forEach(function (o) {
        var cr = rectOf(o.cell);
        var y = cr.top + Math.min(18, cr.height / 2);
        o.vis = cr.height > 4 && y > top + 1 && y < bottom - 1;
        if (!(o.no in by)) by[o.no] = o;
      });
      return { head: H, host: host, rows: out, by: by, sc: sc, sc2: sc2, top: top, bottom: bottom };
    }
    var visSig = function () { var g = grid(); return g ? g.rows.filter(function (r) { return r.vis; }).map(function (r) { return r.no; }).join(',') : ''; };
    // 표 내리기: 브라우저 스크롤이 있으면 그것을, 없으면 휠 이벤트를 보낸다(스스로 내리는 표)
    function wheel(g, dy, type) {
      var vs = g.rows.filter(function (r) { return r.vis; });
      var tgt = vs.length ? vs[Math.floor(vs.length / 2)].cell : g.host;
      var r = rectOf(tgt), w = tgt.ownerDocument.defaultView;
      var x = r.left + Math.min(40, r.width / 3), y = r.top + Math.min(18, r.height / 2);
      var el = tgt.ownerDocument.elementFromPoint(x, y);
      if (!el || !(el === tgt || tgt.contains(el))) el = tgt;
      try { el.dispatchEvent(new w.WheelEvent(type, { deltaY: dy, deltaMode: 0, bubbles: true, cancelable: true, clientX: x, clientY: y, view: w })); } catch (e) { /* 무시 */ }
    }
    var moved = ''; // 표가 내려간 방법(화면 구조 복사에 남긴다): sc · sc2 · wheel · mousewheel · none
    async function down() {
      var g = grid();
      if (!g) return false;
      var before = visSig();
      var bars = [g.sc, g.sc2];
      for (var b = 0; b < bars.length; b += 1) {
        var sc = bars[b];
        if (!sc) continue;
        var t0 = sc.scrollTop;
        sc.scrollTop = t0 + Math.max(60, (g.bottom - g.top) * 0.75);
        if (sc.scrollTop !== t0) { await wait(300); if (visSig() !== before) { moved = b ? 'sc2' : 'sc'; return true; } }
      }
      var types = ['wheel', 'mousewheel'];
      for (var i = 0; i < types.length; i += 1) {
        g = grid();
        if (!g) return false;
        wheel(g, Math.max(160, (g.bottom - g.top) * 0.75), types[i]);
        await wait(300);
        if (visSig() !== before) { moved = types[i]; return true; }
      }
      if (!moved) moved = 'none';
      return false;
    }
    async function toTop() {
      var g = grid();
      if (!g) return;
      if (g.sc && g.sc.scrollTop > 0) { g.sc.scrollTop = 0; await wait(300); }
      if (g.sc2 && g.sc2.scrollTop > 0) { g.sc2.scrollTop = 0; await wait(300); }
      // 휠 한 번에 조금씩만 올라가는 표도 있어 멈출 때까지 올린다
      for (var k = 0; k < 30; k += 1) {
        g = grid();
        if (!g) return;
        var before = visSig();
        wheel(g, -100000, moved === 'mousewheel' ? 'mousewheel' : 'wheel');
        await wait(250);
        if (visSig() === before) return;
      }
    }
    // 표 전체를 한 번 훑는다: 번호마다 이미 글이 있는지, 이름
    async function survey() {
      var seen = {};
      await toTop();
      for (var k = 0; k < 60; k += 1) {
        var g = grid();
        if (!g) break;
        g.rows.forEach(function (r) { if (!(r.no in seen)) seen[r.no] = { f: cellText(r.cell).trim() ? 1 : 0, name: r.name || '' }; });
        if (!(await down())) break;
      }
      await toTop();
      return seen;
    }
    // 표 위의 'Total 21' 같은 전체 학생 수(다 읽었는지 맞춰 본다)
    function totalOf() {
      var n = null;
      docs().forEach(function (d) {
        var es = d.querySelectorAll('div,span,label,b,strong,p');
        for (var i = 0; i < es.length && n == null; i += 1) {
          var e = es[i];
          if (e.children.length > 2 || e.closest('#' + PANEL) || !e.getClientRects().length) continue;
          var m = /^(?:Total|전체|총)\s*:?\s*(\d{1,3})\s*(?:명|건)?$/i.exec(clean(e.textContent));
          if (m) n = +m[1];
        }
      });
      return n;
    }
    // 번호 묶어 쓰기: [1,2,3,5,6] → '1~3, 5~6'
    function ranges(a) {
      var s = a.slice().sort(function (x, y) { return x - y; }), out = [];
      for (var i = 0; i < s.length; i += 1) {
        var j = i;
        while (j + 1 < s.length && s[j + 1] === s[j] + 1) j += 1;
        out.push(j > i ? s[i] + '~' + s[j] : String(s[i]));
        i = j;
      }
      return out.join(', ');
    }

    // 칸을 눌러 글상자 열기: 칸에 포커스 → 누르기 → 두 번 누르기 → Enter·F2. 처음 된 방법을 기억한다
    var WAYS = ['focus', 'click', 'dbl', 'key'];
    var how = null;
    var tries = [];
    function focusIn(cell) {
      if (cell.hasAttribute('tabindex') && cell.tabIndex >= 0) return cell;
      return cell.querySelector('[tabindex]:not([tabindex="-1"]),a[href],button,textarea,input,select,[contenteditable=""],[contenteditable=true]');
    }
    function mouse(el, type, x, y, n) {
      var w = el.ownerDocument.defaultView;
      var o = { bubbles: true, cancelable: true, composed: true, view: w, clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: /down/.test(type) ? 1 : 0, detail: n || 1 };
      var e;
      try { e = /^pointer/.test(type) ? new w.PointerEvent(type, Object.assign({ pointerId: 1, pointerType: 'mouse', isPrimary: true }, o)) : new w.MouseEvent(type, o); } catch (x1) { e = new w.MouseEvent(type, o); }
      el.dispatchEvent(e);
    }
    function hitIn(cell) {
      var r = rectOf(cell), d = cell.ownerDocument;
      var pts = [[r.left + Math.min(40, r.width / 3), r.top + Math.min(18, r.height / 2)], [r.left + r.width / 3, r.top + r.height / 2], [r.left + 6, r.top + 6]];
      for (var i = 0; i < pts.length; i += 1) {
        var e = d.elementFromPoint(pts[i][0], pts[i][1]);
        if (e && (e === cell || cell.contains(e))) return { el: e, x: pts[i][0], y: pts[i][1] };
      }
      return { el: cell.querySelector('.cl-text') || cell, x: pts[0][0], y: pts[0][1] };
    }
    function key(t, k, code) {
      var w = t.ownerDocument.defaultView;
      try {
        var e = new w.KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'keyCode', { get: function () { return code; } });
        Object.defineProperty(e, 'which', { get: function () { return code; } });
        t.dispatchEvent(e);
      } catch (x1) { /* 무시 */ }
    }
    var cellNo = function (no) { var g = grid(), r = g && g.by[no]; return r ? r.cell : null; };
    function tap(no, way) {
      var cell = cellNo(no);
      if (!cell) return false;
      if (way === 'focus') {
        var f = focusIn(cell);
        if (!f) return false;
        try { f.focus({ preventScroll: true }); } catch (x1) { return false; }
        return true;
      }
      var p = hitIn(cell), d = cell.ownerDocument;
      // 진짜 마우스처럼 사건마다 그 자리에 있는 요소에 보낸다(누르면 줄을 새로 그리는 표가 많다)
      var at = function () {
        var e = d.elementFromPoint(p.x, p.y);
        if (e && !(e.closest && e.closest('#' + PANEL))) return e;
        var c = cellNo(no);
        return c ? (c.querySelector('.cl-text') || c) : p.el;
      };
      var seq = function (n) { ['pointerover', 'mouseover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (t) { mouse(at(), t, p.x, p.y, n); }); };
      if (way === 'click') { seq(1); return true; }
      if (way === 'dbl') { seq(1); seq(2); mouse(at(), 'dblclick', p.x, p.y, 2); return true; }
      var t = focusIn(cellNo(no) || cell) || at();
      try { t.focus({ preventScroll: true }); } catch (x2) { /* 무시 */ }
      key(t, 'Enter', 13); key(t, 'F2', 113);
      return true;
    }
    // 이 칸 위에 열린 글상자(칸 안에 있거나, 칸 위에 겹쳐 뜬 것)
    function editorAt(cell) {
      var d = cell.ownerDocument, cr = rectOf(cell);
      var ok = function (e) {
        if (!e || e === d.body || !e.tagName || (e.closest && e.closest('#' + PANEL)) || e.disabled || e.readOnly) return false;
        if (!(e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && /^(?:text|search|)$/i.test(e.getAttribute('type') || '')) || e.isContentEditable)) return false;
        var r = rectOf(e);
        if (r.width < 20 || r.height < 10) return false;
        return Math.min(r.right, cr.right) - Math.max(r.left, cr.left) > 10 && Math.min(r.bottom, cr.bottom) - Math.max(r.top, cr.top) > 6;
      };
      if (ok(d.activeElement)) return d.activeElement;
      var list = d.querySelectorAll('textarea,input,[contenteditable=""],[contenteditable=true]');
      for (var i = 0; i < list.length; i += 1) if (ok(list[i])) return list[i];
      return null;
    }
    async function openAt(no) {
      var ways = how ? [how].concat(WAYS.filter(function (x) { return x !== how; })) : WAYS;
      for (var i = 0; i < ways.length; i += 1) {
        var g = grid(), r = g && g.by[no];
        if (!r || !r.vis) return { why: 'hidden' };
        var ed = editorAt(r.cell);
        if (ed) return { ed: ed };
        var log = { way: ways[i], ok: tap(no, ways[i]), ed: false };
        if (log.ok) {
          for (var k = 0; k < 10; k += 1) {
            await wait(40);
            g = grid(); r = g && g.by[no];
            if (!r) break;
            ed = editorAt(r.cell);
            if (ed) { log.ed = true; tries.push(log); how = ways[i]; return { ed: ed }; }
          }
          var a = (r ? r.cell.ownerDocument : D).activeElement;
          log.active = a ? a.tagName + '.' + String(a.className || '').slice(0, 30) : '';
        }
        tries.push(log);
      }
      return { why: 'noedit' };
    }
    var same = function (a, b) {
      a = String(a || '').replace(/\s+/g, ''); b = String(b || '').replace(/\s+/g, '');
      var k = Math.min(b.length, 24);
      return !b ? !a : a.slice(0, k) === b.slice(0, k);
    };
    // 한 줄에 넣기: 글상자를 열어 넣고 나온 뒤(나이스가 칸에 옮겨 적는다) 칸의 글을 다시 읽어 맞는지 본다
    async function writeRow(no, text) {
      var o = await openAt(no);
      if (!o.ed) return o.why;
      put(o.ed, text);
      for (var k = 0; k < 4; k += 1) {
        await wait(k ? 150 : 70);
        var g = grid(), r = g && g.by[no];
        if (r && same(cellText(r.cell), text)) return 'ok';
      }
      return 'quiet';
    }
    // 머리 칸의 이름과 보낸 항목이 맞는지(행발 글을 학기말 종합의견 칸에 넣는 일 막기)
    function fitsHead(h) {
      var t = hkey(data.title), k = String(data.kind || ''), hh = hkey(h);
      if (t && hh.indexOf(t) >= 0) return true;
      if (/유아발달|발달상황/.test(t)) return /발달상황/.test(hh);
      if (/^beh/.test(k) || /행동특성/.test(t)) return /행동특성/.test(hh);
      return !/행동특성/.test(hh);
    }

    // ── 작은 창 ──
    var box = D.createElement('div');
    box.id = PANEL;
    box.setAttribute('style', 'position:fixed;top:16px;right:16px;z-index:2147483647;width:380px;max-height:86vh;overflow:auto;background:#fff;color:#1d1d1f;border:1px solid #d2d2d7;border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.22);font:14px/1.55 "Noto Sans KR","Malgun Gothic",sans-serif;padding:16px 16px 14px;text-align:left');
    D.body.appendChild(box);
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var BTN = 'border:0;border-radius:9px;padding:8px 13px;font:inherit;font-weight:600;cursor:pointer;margin:0 6px 6px 0;';
    var MAIN = BTN + 'background:#0071e3;color:#fff;';
    var SOFT = BTN + 'background:#f0f0f3;color:#1d1d1f;';
    function paint(html) {
      box.innerHTML = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px"><b style="font-size:15px;flex:1">생기부 초안 → 나이스' + (VER ? ' <span style="font-weight:400;font-size:12px;color:#86868b">v' + esc(VER) + '</span>' : '') + '</b><button data-a="close" style="border:0;background:none;font-size:20px;cursor:pointer;color:#86868b" aria-label="닫기">×</button></div>' + html;
    }
    box.addEventListener('click', function (e) {
      var a = e.target.closest('[data-a]');
      if (!a) return;
      var act = a.getAttribute('data-a');
      if (act === 'close') box.remove();
      else if (act === 'test') go(3);
      else if (act === 'all') go(0);
      else if (act === 'again') start();
      else if (act === 'diag') diag();
      else if (act === 'order') { orderMode = true; check(); }
      else if (act === 'al-num' || act === 'al-shift') { align = act === 'al-num' ? 'num' : 'shift'; summary(); }
    });

    var data = null;
    function start() {
      data = null;
      orderMode = false;
      paint('<p style="margin:0 0 8px">생기부 초안 스튜디오의 <b>내보내기 → 나이스용 복사</b>를 누른 뒤, 아래 칸을 누르고 <b>Ctrl+V</b>로 붙여 넣으세요.</p>' +
        '<textarea data-paste rows="3" style="width:100%;box-sizing:border-box;border:1px solid #d2d2d7;border-radius:9px;padding:8px;font:inherit;resize:vertical" placeholder="여기에 붙여넣기(Ctrl+V)"></textarea>' +
        '<div data-msg style="color:#b3261e;font-size:13px;margin-top:6px"></div>' +
        '<div style="margin-top:8px"><button data-a="diag" style="' + SOFT + 'font-weight:500;font-size:12.5px">잘 안 될 때: 화면 구조 복사</button></div>');
      var ta = box.querySelector('[data-paste]');
      var take = function (text) {
        var s = String(text || '').trim();
        var i = s.indexOf(MARK);
        if (i < 0) { if (s) box.querySelector('[data-msg]').textContent = '생기부 사이트에서 복사한 글이 아닙니다. 사이트에서 [나이스용 복사]를 다시 눌러 주세요.'; return; }
        try { data = JSON.parse(s.slice(i + MARK.length)); } catch (e) { box.querySelector('[data-msg]').textContent = '복사한 글이 잘렸습니다. 다시 복사해 주세요.'; return; }
        check();
      };
      ta.addEventListener('paste', function (e) { var t = e.clipboardData && e.clipboardData.getData('text'); if (t) { e.preventDefault(); take(t); } });
      ta.addEventListener('input', function () { take(ta.value); });
      ta.focus();
      if (O.text) take(O.text);
    }

    var orderMode = false;
    var mode = 'box'; // 'box': 줄마다 글상자 · 'grid': 나이스 4세대 표(고른 칸에만 글상자)
    // 나이스 화면에서 읽은 학생 줄: info {번호: { f: 글 있음 1/0, name }}, nums 번호 차례, total 'Total 21', head 글 칸 이름
    var NE = null;
    // 나이스에 빈 번호(전출 등)가 있어 사이트 번호와 엇갈릴 때 줄 맞추는 법: 'num' 번호대로 · 'shift' 차례대로 당겨 넣기
    var align = null;
    var SEL_SKIP = /행동|자율|동아리|진로|발달|일상생활|봉사|자유학기/;

    // 화면을 읽는다(표는 끝까지 내려 훑는다). 그다음 요약을 그린다
    async function check() {
      doneNos = {};
      overAll = false;
      headMemo = null;
      align = null;
      mode = 'box';
      NE = { info: {}, nums: [], total: null, head: '', boxes: 0 };
      var rs = rows();
      NE.boxes = rs.length;
      var numbered = rs.filter(function (r) { return r.no != null; }).length;
      // 줄마다 글상자가 없고(번호 읽힌 글상자가 2개 미만) 머리줄이 있는 표면 표 방식
      if (!orderMode && numbered < 2) {
        var g = grid();
        if (g && g.rows.length) {
          mode = 'grid';
          paint('<p style="margin:0">나이스 표를 읽는 중입니다…</p>');
          NE.info = await survey();
          NE.head = textOf(g.head.tx);
          NE.total = totalOf();
        }
      }
      if (mode === 'box') rs.forEach(function (r) { if (r.no != null && !(r.no in NE.info)) NE.info[r.no] = { f: (r.box.value || '').trim() ? 1 : 0, name: r.name || '' }; });
      NE.nums = Object.keys(NE.info).map(Number).sort(function (a, b) { return a - b; });
      summary();
    }

    // 사이트의 번호 차례(목록에 줄 없음으로 표시한 번호는 빠져 있다)
    function siteOrder() {
      var o = data.order && data.order.length ? data.order : (data.items || []).map(function (it) { return it.no; });
      return o.slice().sort(function (a, b) { return a - b; });
    }
    // 엇갈림: lost 사이트에는 있는데 나이스 목록에 없는 번호 · extra 나이스에는 있는데 사이트에 없는 번호
    function gaps() {
      var order = siteOrder();
      return {
        order: order,
        lost: order.filter(function (n) { return !(n in NE.info); }),
        extra: NE.nums.filter(function (n) { return order.indexOf(n) < 0; }),
      };
    }
    // 다 읽었는지: 표 위 'Total 21'보다 적게 읽었으면 빈 번호를 따지지 않는다(못 읽은 줄일 수 있다)
    var partial = function () { return mode === 'grid' && NE.total != null && NE.nums.length < NE.total; };
    // 번호대로 넣을지 물어야 하는 경우: 사이트 번호가 나이스에 없고, 나이스에도 사이트에 없는 번호가 있다
    // 줄마다 글상자가 있는 화면은 아래 줄이 넣으면서 그려지므로, 표 방식(끝까지 훑음)에서만 묻는다
    var mustAsk = function (gp) { return mode === 'grid' && !orderMode && !partial() && gp.lost.length > 0 && gp.extra.length > 0; };
    // 차례대로 당기면 바뀌는 짝 [사이트 번호, 나이스 번호]
    function shifts() {
      var ns = NE.nums, out = [];
      siteOrder().forEach(function (sno, i) { if (i < ns.length && ns[i] !== sno) out.push([sno, ns[i]]); });
      return out;
    }
    // 사이트 번호 → 나이스 번호. 줄마다 글상자가 있는 화면은 아직 안 그려진 줄도 있어 모든 번호를 그대로 둔다
    function mapping() {
      var m = {};
      if (align === 'shift') siteOrder().forEach(function (sno, i) { if (i < NE.nums.length) m[sno] = NE.nums[i]; });
      else (data.items || []).forEach(function (it) { if (mode !== 'grid' || it.no in NE.info) m[it.no] = it.no; });
      return m;
    }
    var textAt = function (sno) { var it = (data.items || []).filter(function (x) { return x.no === sno; })[0]; return it ? it.text : ''; };
    var snip = function (t) { t = String(t || ''); return t ? '「' + esc(t.length > 30 ? t.slice(0, 30) + '…' : t) + '」' : '(초안 없음)'; };
    var who = function (n) { var x = NE.info[n]; return n + '번' + (x && x.name ? ' ' + esc(x.name) : ''); };
    // 시험으로 넣을 학생: 차례대로 당길 때는 바뀌는 곳 앞 한 명과 뒤 두 명(줄이 맞는지 바로 보이게)
    function testSites() {
      if (align !== 'shift') return null;
      var sp = shifts();
      if (!sp.length) return null;
      var order = siteOrder(), i0 = order.indexOf(sp[0][0]), has = {}, pick = [];
      (data.items || []).forEach(function (it) { has[it.no] = 1; });
      for (var i = Math.max(0, i0 - 1); i < order.length && pick.length < 3; i += 1) if (has[order[i]] && !doneNos[order[i]]) pick.push(order[i]);
      return pick;
    }
    // 넣을 일: { sno 사이트 번호, nno 나이스 번호(없으면 null), text }
    function jobs(limit) {
      var m = mapping(), only = limit ? testSites() : null, out = [];
      (data.items || []).forEach(function (it) {
        if (doneNos[it.no] || (only && only.indexOf(it.no) < 0)) return;
        out.push({ sno: it.no, nno: m[it.no] == null ? null : m[it.no], text: it.text });
      });
      return out;
    }

    function summary() {
      var items = data.items || [];
      var gp = gaps();
      var ask = mustAsk(gp);
      var m = mapping();
      // 찾은 줄: 표 방식은 맞춘 번호, 줄마다 글상자 화면은 지금 화면에서 읽힌 번호
      var known = function (it) { return mode === 'grid' ? m[it.no] != null : it.no in NE.info; };
      var found = items.filter(known);
      var miss = items.filter(function (it) { return !known(it); }).map(function (it) { return it.no; });
      var filled = found.filter(function (it) { var x = NE.info[m[it.no]]; return x && x.f; }).length;
      var scr = screenName();
      var sel = chosen();
      var subj = String(data.title || '');
      var selOk = sel.some(function (s) { return s && subj.indexOf(s) >= 0 || s && s.indexOf(subj) >= 0; });
      var warn = [];
      if (mode === 'grid') {
        if (!NE.nums.length) warn.push('나이스 표에서 학생 번호를 읽지 못했습니다. 학년·반을 고르고 <b>[조회]</b>를 다시 누른 뒤 단추를 눌러 주세요.');
        else if (!found.length) warn.push('나이스 표에서 보낸 번호의 학생을 찾지 못했습니다. 학년·반을 확인하고 <b>[조회]</b>를 다시 눌러 주세요.');
        if (partial()) warn.push('나이스 표는 ' + NE.total + '명인데 ' + NE.nums.length + '명(' + ranges(NE.nums) + '번)만 읽었습니다. 표를 끝까지 내리지 못했을 수 있습니다. 읽은 줄에만 넣습니다. 나머지는 <b>[화면 구조 복사]</b>로 보내 주세요.');
        if (!fitsHead(NE.head)) warn.push('보낸 항목은 <b>' + esc(subj) + '</b>인데 나이스 표의 글 칸은 <b>' + esc(NE.head) + '</b>입니다. 맞는 화면을 열었는지 확인하세요.');
      } else if (!NE.boxes) warn.push('이 화면에서 글을 넣을 칸을 찾지 못했습니다. 나이스에서 입력 화면을 열고 <b>[조회]</b>를 눌러 학생 목록이 보이게 한 뒤 다시 눌러 주세요.');
      else if (!found.length && !orderMode) warn.push('입력 칸은 ' + NE.boxes + '개 있지만 화면에서 학생 번호를 읽지 못했습니다(번호가 그림으로 그려진 화면일 수 있습니다). <b>[위에서부터 차례대로 넣기]</b>를 누르면 첫 칸을 가장 앞 번호 학생으로 보고 차례대로 넣습니다. 전출 학생이 있으면 줄이 밀리니 사이트의 번호 표에서 먼저 표시하세요.');
      if (orderMode) warn.push('<span style="color:#1d1d1f">차례대로 넣기: 칸 ' + NE.boxes + '개 · 나이스 목록 학생 ' + (data.order || items).length + '명' + (NE.boxes !== (data.order || items).length ? ' <b style="color:#b3261e">(수가 다릅니다. 앞 3명을 넣어 보고 줄이 맞는지 꼭 확인하세요)</b>' : '') + '</span>');
      if (/학생부자료기록/.test(scr)) warn.push('학생부자료기록 화면은 한 학생에게 칸이 여럿이라 맞지 않습니다. 영역별 화면(자율·자치활동관리, 진로활동관리 등)에서 넣어 주세요.');
      var head = '<div style="background:#f5f5f7;border-radius:10px;padding:10px 12px;margin-bottom:10px">' +
        '<div><b>보낸 항목</b> ' + esc(subj) + (data.klass ? ' · ' + esc(data.klass) : '') + ' · ' + items.length + '명</div>' +
        (scr ? '<div><b>나이스 화면</b> ' + esc(scr) + (sel.length ? ' · ' + esc(sel.filter(Boolean).slice(-3).join(' · ')) : '') + '</div>' : '') +
        (mode === 'grid' ? '<div><b>넣을 칸</b> ' + esc(NE.head) + '</div>' : '') +
        (NE.nums.length && !orderMode ? '<div><b>나이스 번호</b> ' + ranges(NE.nums) + ' (' + NE.nums.length + '명)</div>' : '') +
        '<div><b>찾은 줄</b> ' + found.length + '명' + (miss.length && (!ask || align) ? ' · <span style="color:#b3261e">못 찾은 번호 ' + miss.slice(0, 12).join(', ') + (miss.length > 12 ? ' …' : '') + '</span>' : '') + '</div>' +
        (miss.length && (!ask || align) && !partial() && mode === 'grid' ? '<div style="font-size:12.5px;color:#515154">못 찾은 번호는 나이스 목록에 줄이 없는 학생(전출 등)이라 넣지 않습니다.</div>' : '') +
        (gp.extra.length && (!ask || align === 'num') && !orderMode && align !== 'shift' ? '<div style="font-size:12.5px;color:#515154">나이스 ' + gp.extra.join(', ') + '번은 보낸 초안이 없어 비워 둡니다.</div>' : '') +
        '</div>';
      // 빈 번호가 있어 엇갈릴 때: 어느 쪽인지 고르게 한다(고르기 전에는 넣지 않는다)
      var choose = '';
      if (ask) {
        var sp = shifts(), f = sp[0];
        choose = '<div style="border:2px solid #f5a623;background:#fff8ec;border-radius:10px;padding:10px 12px;margin-bottom:10px">' +
          '<b>나이스에 빈 번호가 있습니다</b>' +
          '<div style="font-size:13px;margin:4px 0 8px">나이스에 <b>' + gp.lost.join(', ') + '번</b>이 없습니다(전출 등). 보낸 초안은 ' + ranges(gp.order) + '번 ' + gp.order.length + '명, 나이스 줄은 ' + ranges(NE.nums) + '번 ' + NE.nums.length + '명입니다. 사이트에서 번호를 어떻게 썼는지 골라 주세요.</div>' +
          (f ? '<div style="font-size:12.5px;background:#fff;border-radius:8px;padding:6px 8px;margin-bottom:8px">나이스 <b>' + who(f[1]) + '</b> 칸에 들어갈 글<br>· 번호대로: ' + snip(textAt(f[1])) + '<br>· 차례대로: ' + snip(textAt(f[0])) + '</div>' : '') +
          '<button data-a="al-num" style="' + (align === 'num' ? MAIN : SOFT) + '">번호대로</button><button data-a="al-shift" style="' + (align === 'shift' ? MAIN : SOFT) + '">차례대로 당겨 넣기</button>' +
          '<div style="font-size:12.5px;color:#515154">번호대로: 사이트 번호 = 나이스 번호. ' + gp.lost.join(', ') + '번 초안은 넣지 않고 나이스 ' + gp.extra.join(', ') + '번은 비워 둡니다.<br>' +
          '차례대로: 사이트에 빈 번호 없이 차례대로 썼을 때. ' + sp.slice(0, 2).map(function (p) { return '사이트 ' + p[0] + '번 → 나이스 ' + p[1] + '번'; }).join(', ') + (sp.length > 2 ? ' … 사이트 ' + sp[sp.length - 1][0] + '번 → 나이스 ' + sp[sp.length - 1][1] + '번' : '') + '으로 한 칸씩 당겨 넣습니다.</div>' +
          '</div>';
      }
      var ready = found.length && (!ask || align);
      var tests = align === 'shift' ? testSites() : null;
      var note = '<p style="margin:0 0 8px;font-size:13px;color:#515154">' + (sel.length && !selOk && !SEL_SKIP.test(subj) ? '<b style="color:#b3261e">나이스에서 고른 교과가 \'' + esc(subj) + '\'인지 확인하세요.</b> ' : '') +
        (orderMode ? '위에서부터 칸 차례대로 넣습니다(첫 칸 = ' + (data.order || [])[0] + '번). ' : align === 'shift' ? '사이트 번호를 나이스 줄 차례대로 당겨 넣습니다. ' : '번호로 줄을 맞춰 넣습니다. ') + (mode === 'grid' ? '줄마다 칸을 눌러 넣으므로 넣는 동안 나이스 화면을 건드리지 마세요. ' : '') + (filled ? '이미 글이 있는 ' + filled + '명은 아래를 켜야 바꿉니다. ' : '') + '넣은 뒤 내용을 읽어 보고 나이스의 <b>[저장]</b>을 직접 누르세요.</p>';
      var opt = filled ? '<label style="display:flex;gap:6px;align-items:center;font-size:13px;margin-bottom:8px"><input type="checkbox" data-over> 이미 글이 있는 칸도 바꾸기</label>' : '';
      var acts = ready ? '<button data-a="test" style="' + SOFT + '">' + (tests && tests.length ? '바뀌는 곳 ' + tests.length + '명 넣어 보기(나이스 ' + tests.map(function (n) { return m[n]; }).join('·') + '번)' : '앞 3명만 넣어 보기') + '</button><button data-a="all" style="' + MAIN + '">모두 넣기</button>' : !found.length && NE.boxes && mode === 'box' ? '<button data-a="order" style="' + MAIN + '">위에서부터 차례대로 넣기</button>' : '';
      paint(head + warn.map(function (w) { return '<p style="margin:0 0 8px;color:#b3261e;font-size:13px">' + w + '</p>'; }).join('') + choose + (ready ? note + opt : '') + acts +
        '<div><button data-a="again" style="' + SOFT + 'font-weight:500;font-size:12.5px">다시 붙여넣기</button><button data-a="diag" style="' + SOFT + 'font-weight:500;font-size:12.5px">화면 구조 복사</button></div>');
    }

    var busy = false;
    var overAll = false;
    var doneNos = {}; // 넣거나 그대로 둔 사이트 번호
    function go(limit) {
      if (busy) return;
      busy = true;
      var cb = box.querySelector('[data-over]');
      if (cb) overAll = cb.checked; // 시험 뒤 '나머지 넣기'에도 같은 선택을 쓴다
      if (mode === 'grid') { goGrid(limit); return; }
      var over = overAll;
      var res = { put: [], kept: [], miss: [], quiet: [], fail: [] };
      var want = {}; // 나이스 번호 → 일
      jobs(limit).forEach(function (j) { if (j.nno == null) res.miss.push(j.sno); else want[j.nno] = j; });
      (async function () {
        var tries = 0;
        var lastTop = -1;
        while (Object.keys(want).length && tries < 40) {
          var rs = rows();
          var any = false;
          for (var i = 0; i < rs.length; i += 1) {
            var r = rs[i];
            if (r.no == null || !(r.no in want)) continue;
            var j = want[r.no];
            delete want[r.no];
            any = true;
            if ((r.box.value || '').trim() && !over) { res.kept.push(r.no); doneNos[j.sno] = 1; continue; }
            var before = bytesOf(r.row);
            put(r.box, j.text);
            await wait(60);
            var after = bytesOf(r.row);
            if (r.box.value !== j.text) res.quiet.push(r.no);
            else if (before != null && after === before && j.text) res.quiet.push(r.no);
            res.put.push(r.no);
            doneNos[j.sno] = 1;
            if (limit && res.put.length >= limit) break; // 시험: 찾은 줄 앞에서부터 몇 명만
          }
          if (limit && res.put.length >= limit) { want = {}; break; }
          if (!Object.keys(want).length || orderMode) break;
          // 아래쪽 줄이 아직 그려지지 않았으면 목록을 내려 본다
          var first = rs[rs.length - 1];
          var sc = first && scroller(first.row);
          if (!sc || sc.scrollTop === lastTop) { if (!any) break; }
          if (sc) { lastTop = sc.scrollTop; sc.scrollTop += Math.max(80, sc.clientHeight * 0.8); await wait(350); }
          tries += 1;
        }
        Object.keys(want).forEach(function (k) { res.miss.push(want[k].sno); });
        busy = false;
        report(res, !!limit);
      })();
    }
    // 표 방식: 위에서부터 보이는 줄을 차례로 넣고, 다 넣으면 표를 내려 이어 간다
    async function goGrid(limit) {
      var over = overAll;
      var res = { put: [], kept: [], miss: [], quiet: [], fail: [], stuck: false };
      var want = {}; // 나이스 번호 → 일
      jobs(limit).forEach(function (j) { if (j.nno == null) res.miss.push(j.sno); else want[j.nno] = j; });
      var total = Object.keys(want).length;
      paint('<p style="margin:0">나이스 표에 넣는 중입니다… <b data-n>0</b>/' + (limit ? Math.min(limit, total) : total) + '명</p><p style="margin:6px 0 0;font-size:13px;color:#515154">끝날 때까지 나이스 화면을 건드리지 마세요.</p>');
      box.style.pointerEvents = 'none'; // 창이 칸을 가려 누르기가 빗나가지 않게
      box.style.opacity = '0.92';
      try {
        await toTop();
        var stale = 0, fails = 0;
        for (var step = 0; step < 80 && Object.keys(want).length && !res.halt; step += 1) {
          var g = grid();
          if (!g) break;
          var list = g.rows.filter(function (r) { return r.vis && r.no in want; }).map(function (r) { return r.no; });
          for (var i = 0; i < list.length; i += 1) {
            var no = list[i];
            var gg = grid(), rr = gg && gg.by[no];
            if (!rr || !rr.vis) continue; // 다음 차례에
            var j = want[no];
            if (cellText(rr.cell).trim() && !over) { res.kept.push(no); doneNos[j.sno] = 1; delete want[no]; continue; }
            var out = await writeRow(no, j.text);
            if (out === 'hidden') continue;
            delete want[no];
            if (out === 'noedit') { res.fail.push(no); fails += 1; if (!res.put.length || fails >= 2) { res.stuck = !res.put.length; res.halt = true; break; } continue; }
            fails = 0;
            res.put.push(no);
            doneNos[j.sno] = 1;
            if (out === 'quiet') res.quiet.push(no);
            var nEl = box.querySelector('[data-n]');
            if (nEl) nEl.textContent = res.put.length;
            if (limit && res.put.length >= limit) break;
          }
          if ((limit && res.put.length >= limit) || res.halt || !Object.keys(want).length) break;
          if (await down()) stale = 0; else { stale += 1; if (stale >= 2) break; }
        }
        var rest = Object.keys(want).map(function (k) { return want[k].sno; });
        if (res.halt && !res.stuck) res.left = Object.keys(want).map(Number);
        else if (!(limit && res.put.length >= limit) && !res.halt) res.miss = res.miss.concat(rest);
        await toTop();
      } catch (e) {
        res.error = String(e && e.message || e);
      } finally {
        box.style.pointerEvents = '';
        box.style.opacity = '';
        busy = false;
      }
      report(res, !!limit);
    }
    function report(res, test) {
      var left = (data.items || []).filter(function (it) { return !doneNos[it.no]; }).length;
      var lines = [];
      if (res.stuck) {
        lines.push('<p style="margin:0 0 6px"><b style="color:#b3261e">나이스 표의 칸을 눌러도 글을 쓸 수 있는 상태가 되지 않아 넣지 못했습니다.</b></p>');
        lines.push('<p style="margin:0 0 6px;font-size:13px">아래 <b>[화면 구조 복사]</b>를 눌러 보내 주시면 고치겠습니다. 그동안은 사이트의 \'다른 방법(키보드 매크로)\'을 쓸 수 있습니다.</p>');
      } else lines.push('<p style="margin:0 0 6px"><b style="color:#1a7f37">' + res.put.length + '명에게 넣었습니다.</b>' + (test && left ? ' 줄이 맞게 들어갔는지 확인한 뒤 이어서 넣으세요.' : '') + '</p>');
      if (align === 'shift' && res.put.length) { var sp = shifts(); if (sp.length) lines.push('<p style="margin:0 0 6px;font-size:13px">차례대로 당겨 넣었습니다: 사이트 ' + sp[0][0] + '번 글 → 나이스 ' + sp[0][1] + '번부터 한 칸씩.</p>'); }
      if (res.kept.length) lines.push('<p style="margin:0 0 6px;font-size:13px">이미 글이 있어 그대로 둔 번호: ' + res.kept.join(', ') + '</p>');
      if (res.miss.length) lines.push('<p style="margin:0 0 6px;font-size:13px;color:#b3261e">줄을 찾지 못한 번호: ' + res.miss.join(', ') + ' (나이스 목록에 없는 학생이면 괜찮습니다. 아니면 전출·목록 순서를 확인하세요)</p>');
      if (res.fail && res.fail.length && !res.stuck) lines.push('<p style="margin:0 0 6px;font-size:13px;color:#b3261e">칸을 열지 못해 넣지 못한 번호: ' + res.fail.join(', ') + (res.left && res.left.length ? ' · 그래서 멈춘 뒤 남은 번호: ' + res.left.join(', ') : '') + '. [화면 구조 복사]를 눌러 보내 주시고, 그 칸은 직접 넣어 주세요.</p>');
      if (res.quiet.length) lines.push('<p style="margin:0 0 6px;font-size:13px;color:#b3261e">' + (mode === 'grid' ? '넣은 뒤 칸에 글이 보이지 않은 번호: ' : '글자 수(Byte) 표시가 바뀌지 않은 번호: ') + res.quiet.join(', ') + '. 나이스가 입력을 알아차리지 못했을 수 있습니다. 그 칸을 한 번 눌렀다 나오거나 끝에 띄어쓰기를 한 번 넣고 지운 뒤 저장해 보세요.</p>');
      if (res.error) lines.push('<p style="margin:0 0 6px;font-size:13px;color:#b3261e">도중에 멈췄습니다: ' + esc(res.error) + '</p>');
      if (!res.stuck) lines.push('<p style="margin:8px 0;font-size:13px;color:#515154">내용을 읽어 본 뒤 나이스의 <b>[저장]</b>을 누르세요. 저장하지 않으면 들어가지 않습니다.</p>');
      var acts = (test && left && !res.stuck ? '<button data-a="all" style="' + MAIN + '">나머지 ' + left + '명 넣기</button>' : '') +
        (res.stuck || res.error || (res.fail && res.fail.length) ? '<button data-a="diag" style="' + MAIN + '">화면 구조 복사</button>' : '') +
        '<button data-a="again" style="' + SOFT + '">다른 항목 붙여넣기</button><button data-a="close" style="' + SOFT + '">닫기</button>';
      paint(lines.join('') + acts);
    }
    // 문제 알리기용: 화면 구조(이름은 가린다)
    function sig(el, depth) {
      if (!el || !el.tagName) return '';
      var r = rectOf(el);
      var cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
      var s = el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (el.getAttribute('role') ? '[' + el.getAttribute('role') + ']' : '') + (el.hasAttribute('tabindex') ? '{t' + el.getAttribute('tabindex') + '}' : '') + (el.isContentEditable ? '{ce}' : '') + ' ' + Math.round(r.width) + 'x' + Math.round(r.height);
      if (depth > 0 && el.children.length) s += ' > (' + Array.prototype.slice.call(el.children, 0, 4).map(function (c) { return sig(c, depth - 1); }).join(' | ') + ')';
      return s;
    }
    function diag() {
      var mask = function (s) { return String(s || '').replace(/[가-힣]{2,5}/g, function (w) { return /^(?:번호|성명|삭제|저장|조회|학년|학기|반|순번|Byte|특기사항|종합의견|행동특성|학기말|교과|참고자료|가져오기|글자수|위탁|세부능력|발달상황|활동상황)$/.test(w) ? w : '○○'; }).slice(0, 160); };
      var ds = docs();
      var rs = rows();
      var g = null;
      try { headMemo = null; g = grid(); } catch (e) { g = null; }
      var a = D.activeElement;
      var info = {
        ver: VER,
        mode: mode,
        url: W.location.host + W.location.pathname,
        frames: ds.length,
        textareas: ds.map(function (d) { return d.querySelectorAll('textarea').length; }),
        inputs: ds.map(function (d) { return d.querySelectorAll('input[type=text],input:not([type])').length; }),
        editable: ds.map(function (d) { return d.querySelectorAll('[contenteditable=""],[contenteditable=true]').length; }),
        gridRows: ds.map(function (d) { return d.querySelectorAll('.cl-grid-row').length + '/' + d.querySelectorAll('[role=row]').length + '/' + d.querySelectorAll('tr').length; }),
        screen: screenName(),
        grid: g ? {
          head: kids(g.head.row).map(function (c) { return mask(textOf(c)).slice(0, 16); }),
          no: mask(textOf(g.head.no)), tx: mask(textOf(g.head.tx)),
          rows: g.rows.length, vis: g.rows.filter(function (r) { return r.vis; }).length, nos: g.rows.slice(0, 10).map(function (r) { return r.no; }),
          sc: g.sc ? sig(g.sc, 0) + ' ' + Math.round(g.sc.scrollTop) + '/' + g.sc.scrollHeight : null,
          host: sig(g.host, 0),
          cell: g.rows[0] ? sig(g.rows[0].cell, 3) : null,
          kids: g.rows[0] ? kids(g.rows[0].row).map(function (c) { return sig(c, 0); }) : null,
        } : null,
        how: how,
        tries: tries.slice(-8),
        ne: NE ? { nums: ranges(NE.nums), n: NE.nums.length, total: NE.total, head: mask(NE.head) } : null,
        sent: data ? { n: (data.items || []).length, order: ranges(siteOrder()) } : null,
        align: align,
        moved: moved,
        active: a ? sig(a, 0) : '',
        cpr: W.cpr ? Object.keys(W.cpr).slice(0, 16) : typeof W.cpr,
        rows: rs.slice(0, 3).map(function (r) {
          return { attrs: mask(attrTokens(r.row, r.box).join(' ')), imgs: r.row.querySelectorAll('img,canvas,svg').length, html: mask(r.row.outerHTML.replace(/<textarea[\s\S]*?<\/textarea>/g, '<textarea/>').slice(0, 300)), no: r.no, tag: r.row.tagName + '.' + String(r.row.className || '').slice(0, 40), text: mask(tokensIn(r.row).join(' ')), beside: mask(besideTokens(r.box, r.row).join(' ')), box: r.box.tagName + '.' + String(r.box.className || '').slice(0, 40) + ' #' + String(r.box.id || '').slice(0, 30) };
        }),
      };
      var text = 'SGB-NEIS-DIAG ' + JSON.stringify(info);
      var ok = function () { paint('<p style="margin:0 0 8px">화면 구조를 복사했습니다(학생 이름은 ○○로 가렸습니다). Claude에게 붙여넣어 보내 주세요.</p><button data-a="again" style="' + SOFT + '">돌아가기</button>'); };
      try { W.navigator.clipboard.writeText(text).then(ok, function () { paint('<textarea style="width:100%;height:160px">' + esc(text) + '</textarea><p style="font-size:13px">위 글을 모두 선택해 복사해 보내 주세요.</p>'); }); } catch (e) { paint('<textarea style="width:100%;height:160px">' + esc(text) + '</textarea>'); }
      return info;
    }
    start();
    return { rows: rows, grid: grid, diag: diag, box: box };
  }
  N.directRun = run;
  // 즐겨찾기 단추에 넣을 주소
  // 즐겨찾기 주소를 짧게: 주석·들여쓰기를 빼고, 한글은 \uXXXX로(주소에서 %XX 세 벌보다 짧다).
  // 주소에 그대로 둘 수 없는 것(% # 줄바꿈)만 %로 바꾼다. 줄바꿈은 지키므로 세미콜론 없는 줄도 그대로 돈다.
  const pack = (src) => src.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//')).map((l) => {
    l = l.replace(/\/\* [^*]* \*\//g, '');
    const i = l.indexOf(' // ');
    if (i < 0) return l;
    const code = l.slice(0, i);
    const even = (q) => (code.split(q).length - 1) % 2 === 0;
    return code.indexOf('\\') < 0 && even("'") && even('"') ? code.trimEnd() : l;
  }).join('\n').replace(/[^\x00-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const enc = (s) => s.replace(/[%#\n\r\t]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
  N.packed = () => pack(run.toString());
  // 판 번호를 함께 넣어, 나이스 창 머리에 어느 판의 단추인지 보이게 한다(고친 판이 나오면 단추를 다시 끌어다 놓는다)
  N.bookmarklet = () => 'javascript:' + enc('(' + N.packed() + ')(' + JSON.stringify({ ver: S.version || '' }) + ');void 0');
})(typeof window !== 'undefined' ? window : globalThis);
