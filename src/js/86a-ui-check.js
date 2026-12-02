/* 점검: 옮기기 전에 글자 수 한도, 기재 금지 표현, 상투 표현, 학생끼리 겹치는 글을 한 번에 찾는다.
   겹치는 글은 '한 번에 다르게 바꾸기' 한 번으로 끝까지 바꾼다(AI를 연결했으면 AI로 먼저, 남은 것은 규칙으로). */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const K = S.ko;
  const E = S.engine;
  const P = S.polish;
  const SIM = 0.7; // 두 글의 글자가 이만큼 겹치면 '닮은 글'
  const PASS = SIM - 0.03; // AI가 새로 쓴 글은 이보다 덜 닮아야 받는다(턱걸이로 다시 걸리지 않게)

  // 표 전체를 훑어 문제를 모은다(화면 없이도 쓸 수 있게 따로 둔다)
  //  same: 글 전체가 똑같은 학생들 · shared: 서로 다른 글에 든 똑같은 문장 · pairs: 글자가 70% 이상 겹치는 두 글
  //  cells: 똑같은 글이거나 같은 문장이 든 칸 수 · near: 70% 이상 닮은 두 학생의 수(똑같은 글끼리도 센다)
  S.audit = () => {
    const t = S.buildExportTable();
    const where = { subj: 'subject', act: 'act', serve: 'act', beh: 'beh', free: 'act', daily: 'act' };
    const issues = [];
    const cols = [];
    let filled = 0;
    t.cols.forEach((col, ci) => {
      const limit = store.limit(col.lim || col.kind);
      const texts = [];
      for (const r of t.rows) {
        const c = r.cells[ci];
        if (!c.text) continue;
        filled += 1;
        texts.push({ no: r.no, t: c.text });
        const bytes = K.bytes(c.text);
        if (limit && bytes > limit * 3) issues.push({ kind: 'over', no: r.no, col, text: c.text, msg: `${bytes}바이트(${K.chars(c.text)}자) · 한도 ${limit * 3}바이트(${limit}자)를 넘음` });
        for (const w of K.lint(c.text, where[col.kind])) {
          if (w.kind === 'rule') issues.push({ kind: 'rule', no: r.no, col, text: c.text, word: w.word, msg: w.msg });
          else if (w.kind === 'cliche') issues.push({ kind: 'cliche', no: r.no, col, text: c.text, word: w.word, msg: w.msg });
        }
        if (c.fill) issues.push({ kind: 'fill', no: r.no, col, text: c.text, msg: '평가하지 않은 항목을 기본 단계 문장으로 씀' });
      }
      if (col.kind !== 'serve') cols.push(Object.assign({}, col, { texts })); // 봉사 실적은 같은 활동이면 같은 글이 맞다
    });
    const o = P.overlap(cols, SIM);
    return { t, issues, filled, same: o.same, shared: o.shared, pairs: o.pairs, cells: o.cells, near: o.near };
  };
  const sameN = (a) => a.same.reduce((n, g) => n + g.nos.length, 0);

  // ── 겹치는 글 한 번에 다르게 쓰기 ─────────────────────────────────────
  // 표의 칸 → 초안이 실제로 들어 있는 자리들. 여러 글을 합쳐 한 칸에 넣는 경우(초등 자율·동아리, 1~2학년 통합교과)는 자리가 여럿이다
  //  limit: 그 칸에 들어갈 수 있는 바이트 수(없으면 0). 합쳐 넣는 칸은 합친 글이 이 한도 안이어야 한다
  const slotsOf = (col) => {
    const limit = (store.limit(col.lim || col.kind) || 0) * 3;
    if (col.id === 'beh') return [{ type: 'beh', key: null, title: col.title, limit }];
    const m = /^(subj|act):(.+)$/.exec(col.id);
    if (!m || col.kind === 'serve') return [];
    if (m[1] === 'subj' && m[2] === 'integ') return E.integratedSubjects().map((s) => ({ type: 'subj', key: s.id, title: s.name, limit }));
    if (m[1] === 'act' && m[2] === 'merged') return ['auto', 'club'].map((a) => ({ type: 'act', key: a, title: S.areaName ? S.areaName(a) : col.title, limit }));
    return [{ type: m[1], key: m[2], title: col.title, limit }];
  };
  // 이 학생의 이 자리 글이 쓸 수 있는 바이트 수(합쳐 넣는 칸이면 다른 부분의 글을 뺀 나머지)
  //  now(slot, no): 그 자리의 지금 글(같은 차례에 바꿔 둔 글이 있으면 그 글). 없으면 저장된 글로 센다
  const roomOf = (group, slot, no, now) => {
    if (!slot.limit) return 0;
    let rest = slot.limit;
    for (const other of group) {
      if (other === slot) continue;
      const d = store.draft(other.type, other.key, no);
      const t = (now && now(other, no)) || (d && d.t) || '';
      if (t) rest -= K.bytes(t) + 1;
    }
    return Math.max(1, rest);
  };
  const groupsOf = (t) => t.cols.map(slotsOf).filter((g) => g.length);
  const sidOf = (slot) => slot.type + ':' + (slot.key || '');
  const textsOf = (slot) => {
    const out = [];
    for (const no of store.students()) { const d = store.draft(slot.type, slot.key, no); if (d && d.t) out.push({ no, t: d.t, src: d.src || 'rule' }); }
    return out;
  };
  const subjectOf = (slot) => (slot.type === 'subj' ? store.state.subjects.find((x) => x.id === slot.key) : null);
  // 바꾸면 안 되는 이름: 평가 항목(요소) 이름
  const keepOf = (slot) => { const s = subjectOf(slot); return s ? s.items.map((i) => i.element).filter((x) => x && x.length >= 4) : []; };

  // 글을 넣는다. log에는 처음 모습을 남겨 되돌릴 수 있게 한다.
  //  규칙으로 바꾼 글은 'vary'로 적고 바꾸기 전 글(base)을 함께 둔다: 기준 문장이 그대로인 동안에는 다시 만들지 않는다
  const putter = (log) => (slot, no, t, how) => {
    const d = store.draft(slot.type, slot.key, no) || {};
    const key = sidOf(slot) + '|' + no;
    if (!log.has(key)) log.set(key, { slot, no, prev: d.t ? Object.assign({}, d) : null, by: how });
    const next = Object.assign({}, d, { t, stale: false });
    if (how === 'ai') next.src = 'ai';
    else if (!d.src || d.src === 'rule' || d.src === 'vary') { next.base = d.src === 'vary' && d.base ? d.base : d.t || ''; next.src = 'vary'; }
    store.setDraft(slot.type, slot.key, no, next);
    const e = log.get(key);
    e.now = t;
    if (how === 'ai') e.by = 'ai';
  };

  // 규칙으로 바꾸기: 자리마다 학생끼리 똑같은 문장이 남지 않게. put이 없으면 넣지 않고 세기만 한다
  const rulePass = (groups, put) => {
    const changes = [];
    const fresh = new Map(); // 이번 차례에 바꾼 글(합쳐 넣는 칸에서 다른 부분의 길이를 셀 때 쓴다)
    const now = (slot, no) => fresh.get(sidOf(slot) + '|' + no);
    let left = 0;
    for (const g of groups) {
      const lists = g.map(textsOf);
      const share = {};
      if (g.length > 1) { // 합쳐 넣는 칸: 부분끼리도 같은 문장이 나오지 않게 임자 표를 함께 쓴다
        share.owner = new Map();
        share.all = new Set();
        for (const list of lists) for (const x of list) for (const sen of K.splitSentences(x.t)) { const k = P.norm(sen); if (k.length >= 6) share.all.add(k); }
      }
      g.forEach((slot, i) => {
        const r = P.unshare(lists[i].map((x) => ({ no: x.no, t: x.t, lock: x.src === 'edit', free: x.src === 'rule' || x.src === 'vary' })),
          Object.assign({
            keep: keepOf(slot), limitOf: (no) => roomOf(g, slot, no, now),
            // 합쳐 넣는 칸: 그 학생의 다른 부분 글(이어 놓았을 때 같은 끝맺음이 줄줄이 나오지 않게)
            mates: g.length > 1 ? (no) => g.filter((x) => x !== slot).map((x) => now(x, no) || ((store.draft(x.type, x.key, no) || {}).t || '')).filter(Boolean) : null,
          }, share));
        left += r.left;
        for (const [no, t] of r.out) { changes.push({ slot, no, t }); fresh.set(sidOf(slot) + '|' + no, t); }
      });
    }
    if (put) for (const c of changes) put(c.slot, c.no, c.t, 'rule');
    return { changes, left };
  };
  S.overlapDry = () => rulePass(groupsOf(S.buildExportTable()), null);

  // AI로 바꿀 글 고르기(자리 기준). 똑같은 글·같은 문장 묶음에서는 한 명만 남기고, 닮은 쌍은 여러 쌍에 걸린 글부터 한쪽씩 고른다.
  //  선생님이 손본 글은 되도록 남긴다. avoid: 앞 차례에 이미 다시 쓴 글(이번에는 되도록 짝이 되는 글을 고른다)
  const pickTargets = (cols, avoid) => {
    const o = P.overlap(cols, SIM);
    const src = new Map();
    for (const c of cols) for (const x of c.texts) src.set(c.id + '|' + x.no, x.src);
    const weight = (c, no) => (src.get(c.id + '|' + no) === 'edit' ? 2 : avoid && avoid.has(c.id + '|' + no) ? 1 : 0); // 클수록 남긴다
    const picked = new Map();
    const has = (c, no) => picked.has(c.id + '|' + no);
    const add = (c, no) => picked.set(c.id + '|' + no, { col: c, no });
    const cover = (c, nos) => {
      const free = nos.filter((no) => !has(c, no));
      if (free.length < 2) return;
      const keep = free.slice().sort((a, b) => weight(c, b) - weight(c, a) || a - b)[0];
      for (const no of free) if (no !== keep) add(c, no);
    };
    for (const g of o.same) cover(g.col, g.nos);
    for (const g of o.shared) cover(g.col, g.nos);
    let rest = [];
    for (const p of o.pairs) {
      const a = p.na.find((no) => !has(p.col, no));
      const b = p.nb.find((no) => !has(p.col, no));
      if (a != null && b != null) rest.push({ col: p.col, a, b });
    }
    while (rest.length) {
      const deg = new Map();
      for (const p of rest) for (const no of [p.a, p.b]) { const k = p.col.id + '|' + no; deg.set(k, (deg.get(k) || 0) + 1); }
      let best = null;
      for (const p of rest) for (const no of [p.a, p.b]) {
        const score = deg.get(p.col.id + '|' + no) - weight(p.col, no) * 1000;
        if (!best || score > best.score || (score === best.score && no > best.no)) best = { col: p.col, no, score };
      }
      add(best.col, best.no);
      rest = rest.filter((p) => !(p.col === best.col && (p.a === best.no || p.b === best.no)));
    }
    return Array.from(picked.values());
  };
  const slotCols = (groups) => [].concat(...groups).map((slot) => ({ id: sidOf(slot), slot, texts: textsOf(slot) }));

  // AI로 한 차례 다시 쓴다. 받은 글은 그 자리의 다른 학생 글 모두와 견주어(글 전체가 PASS보다 덜 닮고 같은 문장이 없어야) 받는다.
  //  끝까지 그만큼 달라지지 않으면 받은 글 가운데 가장 나은 것을 지금 글과 견주어 나아졌을 때만 넣는다.
  async function aiPass({ groups, put, avoid, rounds, signal, prog, base }) {
    const st = store.state;
    const cols = slotCols(groups);
    const list = pickTargets(cols, avoid);
    if (!list.length) return { list, stat: { done: 0, failed: 0, weak: 0, kept: 0 } };
    const chosen = new Set(list.map((x) => x.col.id + '|' + x.no));
    const live = new Map(cols.map((c) => [c.id, new Map(c.texts.map((x) => [x.no, P.shape(x.t)]))]));
    const others = {};
    for (const c of cols) others[c.id] = c.texts.filter((x) => !chosen.has(c.id + '|' + x.no)).map((x) => x.t);
    const groupOf = new Map();
    for (const g of groups) for (const slot of g) groupOf.set(slot, g);
    const cells = list.map(({ col, no }) => {
      const s = subjectOf(col.slot);
      const room = roomOf(groupOf.get(col.slot), col.slot, no);
      return {
        sid: col.id, subject: col.slot.title, no, slot: col.slot, basis: live.get(col.id).get(no).t,
        room: room ? Math.max(room, K.bytes(live.get(col.id).get(no).t)) : 0, // 본디 한도 안이던 글은 한도 안에, 이미 넘은 글은 더 길어지지 않게
        labels: s ? E.subjectInfo(s, no).levels.map((lv) => st.scale.labels[lv]).filter(Boolean) : [],
        facts: s && S.evidence ? S.evidence.facts('s:' + s.id, no, 400) : '',
      };
    });
    const judge = (cell, text) => { const out = []; for (const [no, sh] of live.get(cell.sid)) if (no !== cell.no) out.push(sh); return P.judge(text, out, PASS); };
    // 나아졌는가: 같은 문장이 줄었거나, 닮은 글 수가 줄었거나, 가장 닮은 정도가 눈에 띄게(0.05) 낮아졌다
    const better = (a, b) => (a.shared !== b.shared ? a.shared < b.shared : a.n !== b.n ? a.n < b.n : a.max < b.max - 0.05);
    const check = (cell, t, last) => {
      const long = !!cell.room && K.bytes(t) > cell.room; // 글자 수 한도를 넘는 글은 쓰지 않는다
      const v = judge(cell, t);
      if (!long && !v.n && !v.shared) return true;
      if (!long) { (cell.tries = cell.tries || []).push(t); cell.near = v.near; }
      if (!last) return false;
      let best = null;
      for (const x of cell.tries || []) { const j = judge(cell, x); if (!best || better(j, best)) best = Object.assign({ t: x }, j); }
      return best && better(best, judge(cell, live.get(cell.sid).get(cell.no).t)) ? { use: best.t } : null;
    };
    const near = (part) => { const out = []; for (const c of part.cells) for (const x of c.near || []) if (!out.includes(x) && out.length < 3) out.push(x); return out; };
    const pid = S.ai.cfg.provider;
    const total = base.total + list.length;
    const stat = await P.run({
      cells, others, signal, check, rounds,
      apply: (cell, t) => { put(cell.slot, cell.no, t, 'ai'); live.get(cell.sid).set(cell.no, P.shape(t)); },
      ctx: { task: 'vary', classLine: S.ai.classLine(), labels: st.scale.labels, tones: st.scale.tones, limit: '', len: '글마다 초안과 비슷한 길이(초안의 0.8~1.2배)', near },
      workers: pid === 'openai' || pid === 'anthropic' ? 3 : pid === 'claude' ? 2 : 1,
      budget: (pid === 'claude' || pid === 'anthropic' ? 700 : 500) * Math.max(1, st.opts.batch || 4) * S.ai.batchScale(),
      onProgress: (done) => prog.set(base.done + done, total, `${total}개 가운데 ${base.done + done}개를 살폈습니다. 덜 달라진 글은 다시 받습니다.`),
      onWait: U.waitNote(prog),
    });
    return { list, stat };
  }

  let busy = false;
  let last = null; // 방금 한 일(쪽을 다시 열기 전까지만 기억한다): { log 바꾸기 전 글, usedAi, sig 그때의 겹침 수, res 결과 }
  const sigOf = (a) => `${a.cells}|${a.near}|${a.filled}`;

  // 한 번 눌러 끝까지: (AI를 연결했으면) AI로 두 차례까지 → 규칙으로 더 바꿀 것이 없을 때까지
  async function fixOverlap() {
    if (busy) return null;
    busy = true;
    try {
      if (S.syncSubjectDrafts) S.syncSubjectDrafts(); // 평가가 바뀐 초안을 먼저 맞춘다(바꾼 뒤에 다시 겹치지 않게)
      const before = S.audit();
      const groups = groupsOf(before.t);
      const log = new Map();
      const put = putter(log);
      const res = { before, usedAi: false, ai: 0, rule: 0, err: null, stopped: false, left: 0 };
      if (S.ai.connected() && (before.cells || before.near)) {
        res.usedAi = true;
        const ctl = new AbortController();
        const prog = U.progress('겹치는 글을 서로 다른 글로 바꾸는 중', () => ctl.abort());
        prog.note(`${S.ai.label()}로 다시 씁니다. 받는 대로 바로 들어갑니다.`);
        const base = { done: 0, total: 0 };
        try {
          const one = await aiPass({ groups, put, signal: ctl.signal, prog, base });
          // 아직 닮은 글이 남았으면 한 번 더: 이번에는 되도록 짝이 되는 글을 다시 쓴다
          const avoid = new Set(one.list.map((x) => x.col.id + '|' + x.no));
          const more = pickTargets(slotCols(groups), avoid);
          if (more.length && one.stat.done && more.length <= Math.max(8, one.list.length * 0.6)) {
            base.done = one.list.length;
            base.total = one.list.length;
            await aiPass({ groups, put, avoid, rounds: 2, signal: ctl.signal, prog, base });
          }
        } catch (e) {
          if (e && e.aborted) res.stopped = true;
          else res.err = e || new Error('AI 연결에 문제가 생겼습니다.');
          if (e && e.detail && root.console) root.console.warn('[AI]', e.status || '', e.detail);
        }
        prog.close();
      }
      // 규칙으로: 더 바꿀 것이 없을 때까지(보통 한 번에 끝난다)
      for (let i = 0; i < 4; i += 1) {
        const r = rulePass(groups, put);
        res.left = r.left;
        if (!r.changes.length) break;
      }
      for (const e of log.values()) { if (e.by === 'ai') res.ai += 1; else res.rule += 1; }
      store.touch();
      const after = S.audit();
      res.after = after;
      res.changed = log.size;
      last = { log, usedAi: res.usedAi, sig: sigOf(after), res };
      S.app.refresh();
      report(res);
      return res;
    } catch (e) {
      // 뜻밖의 문제: 그때까지 바꾼 글은 들어가 있다. 화면을 다시 그려 지금 상태를 보인다
      if (root.console) root.console.error(e);
      S.app.refresh();
      U.toast('바꾸는 중에 문제가 생겨 멈췄습니다. 다시 눌러 주세요.', 'bad');
      return null;
    } finally {
      busy = false;
    }
  }
  S.fixOverlap = fixOverlap;

  // 방금 바꾼 글을 되돌린다(그 뒤에 손본 글은 건드리지 않는다)
  function undoLast() {
    if (!last || !last.log) return 0;
    let n = 0;
    for (const e of last.log.values()) {
      const cur = store.draft(e.slot.type, e.slot.key, e.no);
      if (!cur || cur.t !== e.now) continue;
      store.putDraft(e.slot.type, e.slot.key, e.no, e.prev);
      n += 1;
    }
    last = null;
    S.app.refresh();
    U.toast(n ? `글 ${n}개를 바꾸기 전으로 되돌렸습니다.` : '되돌릴 글이 없습니다.');
    return n;
  }
  S.undoOverlap = undoLast;

  // 결과 창: 무엇이 얼마나 바뀌었고, 무엇이 왜 남았는지
  function report(res) {
    const { before, after } = res;
    const row = (label, a, b, good) => h('div', { class: 'ov-row' }, h('span', null, label), h('span', { class: 'ov-from' }, a), S.icon('chevron', 14), h('b', { class: good ? 'ok' : '' }, b));
    const notes = [];
    if (res.err) notes.push(U.trouble(res.err.hint ? res.err : Object.assign({}, res.err, { message: (res.err && res.err.message) || 'AI 연결에 문제가 생겼습니다.' })));
    const broke = !!(res.err || res.stopped);
    if (broke) notes.push(U.notice('', 'info', res.stopped ? 'AI로 바꾸는 일을 멈췄습니다. ' : 'AI가 멈췄습니다. ', res.changed ? '그때까지 받은 글은 들어가 있고, 똑같은 문장이 남은 글은 규칙으로 바꿨습니다.' : 'AI 연결을 확인한 뒤 다시 눌러 주세요.'));
    if (after.cells) {
      notes.push(U.notice('warn', 'alert', h('b', null, `${after.cells}칸은 똑같은 문장이 남았습니다. `),
        res.usedAi && !broke ? 'AI로도 규칙으로도 다르게 쓰지 못했습니다. ' : '규칙으로 바꿔 쓸 말이 더 없는 문장입니다. ',
        '아래 목록에서 번호를 눌러 직접 고쳐 주세요.', !res.usedAi ? ' AI를 연결하면 이런 글도 다시 쓸 수 있습니다.' : ''));
    }
    if (after.near) {
      notes.push(U.notice('', 'info', h('b', null, `글자가 70% 이상 겹치는 두 학생이 ${after.near}쌍 남았습니다. `),
        res.usedAi && !broke
          ? 'AI가 다시 써도 더 달라지지 않은 글은 그대로 두었습니다. 같은 성취기준·같은 수준이면 쓸 수 있는 말이 비슷하기 때문입니다. 학생마다 관찰한 사실을 한 줄 더하면 확실히 달라집니다.'
          : res.usedAi
            ? '문장은 서로 다르지만 낱말이 많이 겹칩니다. AI가 끝까지 다시 쓰지 못해 남았습니다. AI 연결을 확인한 뒤 다시 누르면 줄어듭니다.'
            : '문장은 서로 다르지만 낱말이 많이 겹칩니다. 같은 성취기준·같은 수준이면 기준 문장이 같기 때문이며, 규칙으로는 뜻을 바꾸지 않고 더 줄일 수 없습니다. AI를 연결해 다시 누르거나 학생마다 관찰한 사실을 한 줄 더하면 줄어듭니다.'));
    }
    if (!res.changed) notes.unshift(U.notice('', 'info', '바꾼 글이 없습니다.'));
    const m = U.modal({
      title: res.changed ? (after.cells ? '겹치는 글을 바꿨습니다' : '겹치는 글을 모두 바꿨습니다') : '더 바꿀 글이 없습니다',
      icon: res.changed && !after.cells ? 'check' : 'wand', tone: res.changed && !after.cells ? 'green' : 'purple',
      lead: res.changed ? `글 ${res.changed}개를 바꿨습니다${res.ai ? ` (AI ${res.ai}개${res.rule ? ` · 규칙 ${res.rule}개` : ''})` : ''}. 뜻과 수준은 그대로입니다.` : '',
      body: [
        h('div', { class: 'ov-rows' },
          row('학생끼리 겹치는 글(똑같은 글·같은 문장)', `${before.cells}칸`, `${after.cells}칸`, !after.cells),
          row('그 가운데 글 전체가 똑같은 글', `${sameN(before)}명`, `${sameN(after)}명`, !sameN(after)),
          row('글자가 70% 이상 닮은 두 학생', `${before.near}쌍`, `${after.near}쌍`, after.near < before.near)),
        notes,
        res.changed ? h('p', { class: 'small muted' }, res.ai ? "AI가 쓴 글은 'AI 초안'으로 표시됩니다. 관찰한 사실과 맞는지 읽어 보고 옮겨 주세요. " : '문장 차례, 끝맺음, 몇몇 낱말만 바꿨습니다. ',
          res.rule ? "규칙으로 바꾼 교과 글은 '다르게 바꿈'으로 표시되고, 평가를 바꾸면 새 수준에 맞춰 다시 만들어집니다." : '') : null,
      ],
      foot: [res.changed ? U.btn('되돌리기', { icon: 'undo', onClick: () => { m.close(); undoLast(); } }) : null, h('span', { class: 'grow' }), U.btn('확인', { kind: 'primary', onClick: () => m.close() })],
    });
    return m;
  }

  const jump = (col, no) => {
    const st = store.state;
    st.ui.student = no;
    if (col.kind === 'subj') { st.ui.subjView = 'student'; store.touch(); S.app.go('subject'); return; }
    if (col.kind === 'beh') { store.touch(); S.app.go('behavior'); return; }
    st.ui.actArea = col.area || 'auto';
    store.touch();
    S.app.go('activity');
  };
  const KIND = { over: ['글자 수 초과', 'bad'], rule: ['기재 유의', 'bad'], cliche: ['상투 표현', 'warn'], fill: ['미평가 포함', 'warn'] };

  S.views.check = {
    head: () => ({ eyebrow: `${S.rules.level(store.state.meta.school).name} · ${S.rules.YEAR} 기재요령 기준`, title: '점검', lead: '옮기기 전에 한 번에 살핍니다. 항목을 누르면 고칠 화면으로 갑니다.' }),
    render(el) {
      if (S.syncSubjectDrafts) S.syncSubjectDrafts(); // 평가가 바뀐 초안을 맞춘 뒤에 살핀다
      const a = S.audit();
      if (last && last.sig !== sigOf(a)) last = null; // 그 뒤로 글이 바뀌었다: 방금 한 일은 잊는다
      const count = (k) => a.issues.filter((x) => x.kind === k).length;
      const stat = (n, label, kind) => h('section', { class: 'card' }, h('div', { class: 'stat' }, h('b', { style: n && kind ? { color: `var(--${kind})` } : null }, String(n)), h('span', null, label)));
      let filter = 'all';
      const listEl = h('div', { class: 'issue-list' });
      const paint = () => {
        S.clear(listEl);
        const rows = a.issues.filter((x) => filter === 'all' || x.kind === filter);
        if (!rows.length) { listEl.appendChild(h('p', { class: 'muted small', style: { padding: '10px 2px' } }, a.filled ? '고칠 곳이 없습니다.' : '아직 만든 초안이 없습니다.')); return; }
        for (const x of rows.slice(0, 200)) {
          const [label, tone] = KIND[x.kind];
          listEl.appendChild(h('button', { type: 'button', class: 'issue', onClick: () => jump(x.col, x.no) },
            h('span', { class: 'no' }, String(x.no)),
            h('span', { class: 'grow' }, h('span', { class: 'issue-top' }, h('b', null, x.col.title), h('span', { class: 'tag ' + tone }, label + (x.word ? ` · ${x.word}` : ''))),
              h('span', { class: 'issue-msg' }, x.msg)),
            S.icon('chevron', 16)));
        }
      };
      paint();
      const seg = U.seg([{ value: 'all', label: `전체 ${a.issues.length}` }, { value: 'over', label: `글자 수 ${count('over')}` }, { value: 'rule', label: `기재 유의 ${count('rule')}` }, { value: 'cliche', label: `상투 표현 ${count('cliche')}` }, { value: 'fill', label: `미평가 ${count('fill')}` }], 'all', (v) => { filter = v; paint(); }, '문제 종류');

      // 학생끼리 겹치는 글: 똑같은 글 → 같은 문장 → (접어 둔) 글자가 많이 겹치는 두 글
      const nosRow = (col, nos) => h('div', { class: 'row tight' }, nos.slice(0, 14).map((no) => h('button', { type: 'button', class: 'chip', title: `${no}번 고치기`, onClick: () => jump(col, no) }, `${no}번`)), nos.length > 14 ? h('span', { class: 'tiny muted' }, `외 ${nos.length - 14}명`) : null);
      const hardEl = h('div', { class: 'issue-list' });
      for (const g of a.same.slice(0, 30)) {
        hardEl.appendChild(h('div', { class: 'pair' },
          h('div', { class: 'pair-head' }, h('b', null, g.col.title), h('span', { class: 'tag bad' }, `똑같은 글 ${g.nos.length}명`), h('span', { class: 'grow' }), nosRow(g.col, g.nos)),
          h('p', { class: 'small muted' }, g.text)));
      }
      for (const g of a.shared.slice(0, 30)) {
        hardEl.appendChild(h('div', { class: 'pair' },
          h('div', { class: 'pair-head' }, h('b', null, g.col.title), h('span', { class: 'tag warn' }, `같은 문장 ${g.nos.length}명`), h('span', { class: 'grow' }), nosRow(g.col, g.nos)),
          h('p', { class: 'small muted' }, g.sentence)));
      }
      const hidden = Math.max(0, a.same.length - 30) + Math.max(0, a.shared.length - 30);
      if (hidden) hardEl.appendChild(h('p', { class: 'tiny muted' }, `이 밖에 ${hidden}묶음이 더 있습니다.`));
      if (!a.cells) hardEl.appendChild(h('p', { class: 'ov-clear' }, S.icon('check', 16), a.filled ? '학생끼리 똑같은 글이나 똑같은 문장이 없습니다.' : '아직 만든 초안이 없습니다.'));
      const nearEl = a.pairs.length ? h('details', { class: 'ov-near' },
        h('summary', null, h('b', null, `글자가 ${Math.round(SIM * 100)}% 이상 겹치는 두 학생 ${a.near}쌍`), h('span', { class: 'tiny muted' }, '눌러서 보기')),
        h('p', { class: 'small muted' }, '문장은 달라도 낱말이 많이 겹치는 글입니다. 같은 성취기준·같은 수준이면 기준 문장이 같아 이렇게 됩니다. AI로 다시 쓰거나 학생마다 관찰한 사실을 한 줄 더하면 줄어듭니다.'),
        h('div', { class: 'issue-list' }, a.pairs.slice(0, 40).map((p) => h('div', { class: 'pair' },
          h('div', { class: 'pair-head' }, h('b', null, p.col.title), h('span', { class: 'tag ' + (p.sim >= 0.9 ? 'bad' : 'warn') }, `${Math.round(p.sim * 100)}% 비슷`), h('span', { class: 'grow' }),
            U.btn(`${p.a}번 고치기`, { small: true, kind: 'plain', onClick: () => jump(p.col, p.a) }), U.btn(`${p.b}번 고치기`, { small: true, kind: 'plain', onClick: () => jump(p.col, p.b) })),
          h('div', { class: 'pair-body' }, h('p', null, h('span', { class: 'no' }, String(p.a)), p.ta), h('p', null, h('span', { class: 'no' }, String(p.b)), p.tb)))),
        a.pairs.length > 40 ? h('p', { class: 'tiny muted' }, `가장 많이 닮은 40쌍만 보였습니다.`) : null)) : null;

      // 단추: 더 바꿀 수 있을 때만 '한 번에 다르게 바꾸기'. 규칙으로 바꿀 것을 다 바꿨고 AI가 없으면 그 사실을 알린다
      const ai = S.ai.connected();
      const canRule = (a.cells || a.near) ? S.overlapDry().changes.length > 0 : false;
      const tried = !!(last && last.usedAi && !canRule); // 방금 AI로 다시 썼는데도 남았다
      const broke = tried && !!(last.res.err || last.res.stopped); // AI가 도중에 멈췄다
      let action = null;
      let state = null;
      if (canRule || (ai && (a.cells || a.near))) {
        action = U.btn(broke ? 'AI로 다시 바꾸기' : tried ? '한 번 더 바꿔 보기' : '한 번에 다르게 바꾸기', { kind: tried ? 'soft' : 'primary', icon: 'wand', onClick: fixOverlap });
        if (broke) state = 'AI가 도중에 멈춰 닮은 글이 남았습니다. 똑같은 문장은 규칙으로 바꿨습니다. AI 연결을 확인한 뒤 다시 누르면 남은 글을 다시 씁니다.';
        else if (tried) state = 'AI로 다시 썼지만 닮은 글이 남았습니다. 한 번 더 바꿔 볼 수 있지만, 같은 기준 문장이라 더 달라지지 않을 수 있습니다.';
      } else if (a.cells || a.near) {
        action = U.btn('AI 연결하고 더 다르게', { kind: 'soft', icon: 'wand', onClick: () => U.needAi() });
        state = a.cells ? '규칙으로 바꿀 수 있는 글은 모두 바꿨습니다. 남은 글은 번호를 눌러 직접 고치거나, AI를 연결해 다시 쓸 수 있습니다.' : '똑같은 문장은 모두 서로 다르게 바꿨습니다. 낱말까지 덜 겹치게 하려면 AI를 연결하거나 관찰한 사실을 더해 주세요.';
      }
      const sum = h('div', { class: 'row tight ov-sum' },
        h('span', { class: 'tag ' + (sameN(a) ? 'bad' : 'good') }, `똑같은 글 ${sameN(a)}명`),
        h('span', { class: 'tag ' + (a.shared.length ? 'warn' : 'good') }, `같은 문장 ${a.shared.length}곳`),
        h('span', { class: 'tag' }, `70% 이상 닮은 두 학생 ${a.near}쌍`),
        last && last.log && last.log.size ? U.btn('방금 바꾼 글 되돌리기', { small: true, kind: 'plain', icon: 'undo', onClick: undoLast }) : null);

      S.add(el, h('div', { class: 'stack lg' },
        h('div', { class: 'grid-4' },
          stat(a.filled, '점검한 칸'),
          stat(count('over'), '글자 수 초과', 'bad'),
          stat(count('rule'), '기재 유의 표현', 'bad'),
          stat(a.cells, '학생끼리 겹치는 글', 'warn')),
        a.cells && (canRule || ai) && !tried ? U.notice('info', 'wand', h('b', null, `다른 학생과 똑같은 글이나 똑같은 문장이 든 글이 ${a.cells}칸 있습니다. `), `같은 수준의 학생은 기준 문장이 같아 글이 겹칩니다. 아래 '한 번에 다르게 바꾸기'를 한 번 누르면 뜻과 수준은 그대로 두고 서로 다른 문장으로 바꿉니다(${ai ? S.ai.label() + ' 사용, 남은 글은 규칙으로' : 'AI 없이 문장 차례·끝맺음·낱말을 바꿈'}). 학생마다 관찰한 사실을 한 줄씩 더하면 가장 확실하게 달라집니다.`) : null,
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, S.tile('alert', 'orange', 34), h('div', null, h('h2', null, '고칠 곳'), h('p', null, '글자 수 한도, 기재할 수 없는 표현, 흔한 꾸밈말, 평가 없이 쓴 문장을 모았습니다.'))),
          h('div', { style: { 'margin-bottom': '12px', 'overflow-x': 'auto' } }, seg), listEl),
        h('section', { class: 'card', id: 'overlap-card' },
          h('div', { class: 'card-head ov-head' }, S.tile('copy', 'purple', 34), h('div', { class: 'grow' }, h('h2', null, '학생끼리 겹치는 글'), h('p', null, '같은 칸에서 학생끼리 똑같은 글이나 똑같은 문장이 있는지 살핍니다. 생활기록부는 학생마다 관찰한 모습이 드러나야 합니다.')), action),
          h('div', { class: 'stack' }, sum, state ? h('p', { class: 'small muted ov-state' }, state) : null, hardEl, nearEl)),
        h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, U.btn('다음: 내보내기', { kind: 'soft', icon: 'chevron', onClick: () => S.app.go('export') }))));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
