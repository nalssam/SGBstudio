/* 나이스에 바로 넣기(즐겨찾기 단추).
   - 생기부 사이트에서 '나이스용 복사'를 누르면 넣을 글(번호와 글만, 이름 없음)이 클립보드에 담긴다.
   - 나이스 입력 화면에서 즐겨찾기 막대의 단추를 누르면 작은 창이 뜨고, 붙여넣으면(Ctrl+V)
     나이스 화면의 줄마다 번호를 읽어 그 번호의 입력 칸에 글을 넣는다. 키보드를 흉내 내지 않는다.
   - 저장은 선생님이 나이스의 [저장]을 직접 누른다. 인터넷으로 아무것도 보내지 않는다.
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
      var desc = Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype, 'value');
      desc.set.call(t, text);
      var fire = function (type, K) { try { t.dispatchEvent(K ? new w.KeyboardEvent(type, { bubbles: true, key: 'End', code: 'End' }) : new w.Event(type, { bubbles: true })); } catch (e) { /* 무시 */ } };
      fire('keydown', 1); fire('input'); fire('keyup', 1); fire('change');
      try { t.blur(); } catch (e) { /* 무시 */ }
      fire('blur');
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
      box.innerHTML = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px"><b style="font-size:15px;flex:1">생기부 초안 → 나이스</b><button data-a="close" style="border:0;background:none;font-size:20px;cursor:pointer;color:#86868b" aria-label="닫기">×</button></div>' + html;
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

    var plan = null;
    var orderMode = false;
    function check() {
      doneNos = {};
      overAll = false;
      var rs = rows();
      var by = {};
      rs.forEach(function (r) { if (r.no != null && !by[r.no]) by[r.no] = r; });
      var items = data.items || [];
      var found = items.filter(function (it) { return by[it.no]; });
      var miss = items.filter(function (it) { return !by[it.no]; }).map(function (it) { return it.no; });
      var filled = found.filter(function (it) { return (by[it.no].box.value || '').trim(); }).length;
      plan = { by: by };
      var scr = screenName();
      var sel = chosen();
      var subj = String(data.title || '');
      var selOk = sel.some(function (s) { return s && subj.indexOf(s) >= 0 || s && s.indexOf(subj) >= 0; });
      var warn = [];
      if (!rs.length) warn.push('이 화면에서 글을 넣을 칸을 찾지 못했습니다. 나이스에서 입력 화면을 열고 <b>[조회]</b>를 눌러 학생 목록이 보이게 한 뒤 다시 눌러 주세요.');
      else if (!found.length && !orderMode) warn.push('입력 칸은 ' + rs.length + '개 있지만 화면에서 학생 번호를 읽지 못했습니다(번호가 그림으로 그려진 화면일 수 있습니다). <b>[위에서부터 차례대로 넣기]</b>를 누르면 첫 칸을 가장 앞 번호 학생으로 보고 차례대로 넣습니다. 전출 학생이 있으면 줄이 밀리니 사이트의 번호 표에서 먼저 표시하세요.');
      if (orderMode) warn.push('<span style="color:#1d1d1f">차례대로 넣기: 칸 ' + rs.length + '개 · 나이스 목록 학생 ' + (data.order || items).length + '명' + (rs.length !== (data.order || items).length ? ' <b style="color:#b3261e">(수가 다릅니다. 앞 3명을 넣어 보고 줄이 맞는지 꼭 확인하세요)</b>' : '') + '</span>');
      if (/학생부자료기록/.test(scr)) warn.push('학생부자료기록 화면은 한 학생에게 칸이 여럿이라 맞지 않습니다. 영역별 화면(자율·자치활동관리, 진로활동관리 등)에서 넣어 주세요.');
      var head = '<div style="background:#f5f5f7;border-radius:10px;padding:10px 12px;margin-bottom:10px">' +
        '<div><b>보낸 항목</b> ' + esc(subj) + (data.klass ? ' · ' + esc(data.klass) : '') + ' · ' + items.length + '명</div>' +
        (scr ? '<div><b>나이스 화면</b> ' + esc(scr) + (sel.length ? ' · ' + esc(sel.filter(Boolean).slice(-3).join(' · ')) : '') + '</div>' : '') +
        '<div><b>찾은 줄</b> ' + found.length + '명' + (miss.length ? ' · <span style="color:#b3261e">못 찾은 번호 ' + miss.slice(0, 12).join(', ') + (miss.length > 12 ? ' …' : '') + '</span>' : '') + '</div></div>';
      var note = '<p style="margin:0 0 8px;font-size:13px;color:#515154">' + (sel.length && !selOk && !/행동|자율|동아리|진로/.test(subj) ? '<b style="color:#b3261e">나이스에서 고른 교과가 \'' + esc(subj) + '\'인지 확인하세요.</b> ' : '') +
        (orderMode ? '위에서부터 칸 차례대로 넣습니다(첫 칸 = ' + (data.order || [])[0] + '번). ' : '번호로 줄을 맞춰 넣습니다. ') + (filled ? '이미 글이 있는 ' + filled + '명은 아래를 켜야 바꿉니다. ' : '') + '넣은 뒤 내용을 읽어 보고 나이스의 <b>[저장]</b>을 직접 누르세요.</p>';
      var opt = filled ? '<label style="display:flex;gap:6px;align-items:center;font-size:13px;margin-bottom:8px"><input type="checkbox" data-over> 이미 글이 있는 칸도 바꾸기</label>' : '';
      var acts = found.length ? '<button data-a="test" style="' + SOFT + '">앞 3명만 넣어 보기</button><button data-a="all" style="' + MAIN + '">모두 넣기</button>' : rs.length ? '<button data-a="order" style="' + MAIN + '">위에서부터 차례대로 넣기</button>' : '';
      paint(head + warn.map(function (w) { return '<p style="margin:0 0 8px;color:#b3261e;font-size:13px">' + w + '</p>'; }).join('') + (found.length ? note + opt : '') + acts +
        '<div><button data-a="again" style="' + SOFT + 'font-weight:500;font-size:12.5px">다시 붙여넣기</button><button data-a="diag" style="' + SOFT + 'font-weight:500;font-size:12.5px">화면 구조 복사</button></div>');
    }

    var busy = false;
    var overAll = false;
    var doneNos = {};
    function go(limit) {
      if (busy) return;
      busy = true;
      var cb = box.querySelector('[data-over]');
      if (cb) overAll = cb.checked; // 시험 뒤 '나머지 넣기'에도 같은 선택을 쓴다
      var over = overAll;
      var items = (data.items || []).filter(function (it) { return !doneNos[it.no]; });
      var res = { put: [], kept: [], miss: [], quiet: [] };
      var want = {};
      items.forEach(function (it) { want[it.no] = it.text; });
      (async function () {
        var tries = 0;
        var lastTop = -1;
        while (Object.keys(want).length && tries < 40) {
          var rs = rows();
          var any = false;
          for (var i = 0; i < rs.length; i += 1) {
            var r = rs[i];
            if (r.no == null || !(r.no in want)) continue;
            var text = want[r.no];
            delete want[r.no];
            any = true;
            if ((r.box.value || '').trim() && !over) { res.kept.push(r.no); doneNos[r.no] = 1; continue; }
            var before = bytesOf(r.row);
            put(r.box, text);
            await wait(60);
            var after = bytesOf(r.row);
            if (r.box.value !== text) res.quiet.push(r.no);
            else if (before != null && after === before && text) res.quiet.push(r.no);
            res.put.push(r.no);
            doneNos[r.no] = 1;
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
        res.miss = Object.keys(want).map(Number);
        busy = false;
        report(res, !!limit);
      })();
    }
    function report(res, test) {
      var left = (data.items || []).filter(function (it) { return !doneNos[it.no]; }).length;
      var lines = ['<p style="margin:0 0 6px"><b style="color:#1a7f37">' + res.put.length + '명에게 넣었습니다.</b>' + (test && left ? ' 줄이 맞게 들어갔는지 확인한 뒤 이어서 넣으세요.' : '') + '</p>'];
      if (res.kept.length) lines.push('<p style="margin:0 0 6px;font-size:13px">이미 글이 있어 그대로 둔 번호: ' + res.kept.join(', ') + '</p>');
      if (res.miss.length) lines.push('<p style="margin:0 0 6px;font-size:13px;color:#b3261e">줄을 찾지 못한 번호: ' + res.miss.join(', ') + ' (전출·목록 순서를 확인하세요)</p>');
      if (res.quiet.length) lines.push('<p style="margin:0 0 6px;font-size:13px;color:#b3261e">글자 수(Byte) 표시가 바뀌지 않은 번호: ' + res.quiet.join(', ') + '. 나이스가 입력을 알아차리지 못했을 수 있습니다. 그 칸을 한 번 눌렀다 나오거나 끝에 띄어쓰기를 한 번 넣고 지운 뒤 저장해 보세요.</p>');
      lines.push('<p style="margin:8px 0;font-size:13px;color:#515154">내용을 읽어 본 뒤 나이스의 <b>[저장]</b>을 누르세요. 저장하지 않으면 들어가지 않습니다.</p>');
      var acts = (test && left ? '<button data-a="all" style="' + MAIN + '">나머지 ' + left + '명 넣기</button>' : '') + '<button data-a="again" style="' + SOFT + '">다른 항목 붙여넣기</button><button data-a="close" style="' + SOFT + '">닫기</button>';
      paint(lines.join('') + acts);
    }
    // 문제 알리기용: 화면 구조(이름은 가린다)
    function diag() {
      var mask = function (s) { return String(s || '').replace(/[가-힣]{2,5}/g, function (w) { return /^(?:번호|성명|삭제|저장|조회|학년|학기|반|순번|Byte|특기사항|종합의견|행동특성|교과|참고자료|가져오기)$/.test(w) ? w : '○○'; }).slice(0, 160); };
      var ds = docs();
      var rs = rows();
      var info = {
        url: W.location.host + W.location.pathname,
        frames: ds.length,
        textareas: ds.map(function (d) { return d.querySelectorAll('textarea').length; }),
        inputs: ds.map(function (d) { return d.querySelectorAll('input[type=text],input:not([type])').length; }),
        editable: ds.map(function (d) { return d.querySelectorAll('[contenteditable=""],[contenteditable=true]').length; }),
        screen: screenName(),
        rows: rs.slice(0, 4).map(function (r) {
          return { attrs: mask(attrTokens(r.row, r.box).join(' ')), imgs: r.row.querySelectorAll('img,canvas,svg').length, html: mask(r.row.outerHTML.replace(/<textarea[\s\S]*?<\/textarea>/g, '<textarea/>').slice(0, 300)), no: r.no, tag: r.row.tagName + '.' + String(r.row.className || '').slice(0, 40), text: mask(tokensIn(r.row).join(' ')), beside: mask(besideTokens(r.box, r.row).join(' ')), box: r.box.tagName + '.' + String(r.box.className || '').slice(0, 40) + ' #' + String(r.box.id || '').slice(0, 30) };
        }),
      };
      var text = 'SGB-NEIS-DIAG ' + JSON.stringify(info);
      var ok = function () { paint('<p style="margin:0 0 8px">화면 구조를 복사했습니다(학생 이름은 ○○로 가렸습니다). Claude에게 붙여넣어 보내 주세요.</p><button data-a="again" style="' + SOFT + '">돌아가기</button>'); };
      try { W.navigator.clipboard.writeText(text).then(ok, function () { paint('<textarea style="width:100%;height:160px">' + esc(text) + '</textarea><p style="font-size:13px">위 글을 모두 선택해 복사해 보내 주세요.</p>'); }); } catch (e) { paint('<textarea style="width:100%;height:160px">' + esc(text) + '</textarea>'); }
      return info;
    }
    start();
    return { rows: rows, diag: diag, box: box };
  }
  N.directRun = run;
  // 즐겨찾기 단추에 넣을 주소
  N.bookmarklet = () => 'javascript:' + encodeURIComponent('(' + run.toString() + ')();void 0');
})(typeof window !== 'undefined' ? window : globalThis);
