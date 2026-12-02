/* 점검: 옮기기 전에 글자 수 한도, 기재 금지 표현, 상투 표현, 학생 사이 비슷한 글(70% 이상)을 한 번에 찾는다 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const K = S.ko;
  const SIM = 0.7;

  // 표 전체를 훑어 문제를 모은다(화면 없이도 쓸 수 있게 따로 둔다)
  S.audit = () => {
    const t = S.buildExportTable();
    const where = { subj: 'subject', act: 'act', serve: 'act', beh: 'beh', free: 'act' };
    const issues = [];
    const pairs = [];
    const same = [];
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
      if (col.kind === 'serve') return; // 봉사 실적은 같은 활동이면 같은 글이 맞다
      // 글자까지 같은 글은 한 묶음으로, 나머지는 70% 이상 비슷한 두 학생씩
      const byText = new Map();
      for (const x of texts) { const k = S.polish.norm(x.t); if (!byText.has(k)) byText.set(k, []); byText.get(k).push(x); }
      const uniq = [];
      for (const list of byText.values()) {
        if (list.length > 1) same.push({ col, nos: list.map((x) => x.no), text: list[0].t });
        uniq.push(list[0]);
      }
      for (let i = 0; i < uniq.length; i += 1) {
        for (let j = i + 1; j < uniq.length; j += 1) {
          const sim = S.polish.alike(uniq[i].t, uniq[j].t);
          if (sim >= SIM) pairs.push({ col, a: uniq[i].no, b: uniq[j].no, sim, ta: uniq[i].t, tb: uniq[j].t });
        }
      }
    });
    pairs.sort((x, y) => y.sim - x.sim);
    same.sort((x, y) => y.nos.length - x.nos.length);
    return { t, issues, pairs, same, filled };
  };

  // ── 겹치는 글 한 번에 다르게 쓰기 ─────────────────────────────────────
  // 고쳐 넣을 수 있는 칸인가(통합 칸은 여러 글을 합친 것이라 제외)
  const target = (col) => {
    const m = /^(subj|act):(.+)$/.exec(col.id);
    if (col.id === 'beh') return { type: 'beh', key: null };
    if (!m || m[2] === 'integ' || m[2] === 'merged' || m[2] === 'serve') return null;
    return { type: m[1], key: m[2] };
  };
  const draftOf = (col, no) => { const g = target(col); return g ? store.draft(g.type, g.key, no) : null; };
  const write = (col, no, t, src) => { const g = target(col); const d = store.draft(g.type, g.key, no) || {}; store.setDraft(g.type, g.key, no, Object.assign({}, d, { t, src, stale: false })); };
  // 바꿀 글 고르기: 똑같은 글 묶음에서는 한 명만 남기고, 비슷한 쌍에서는 한쪽만(선생님이 손본 글은 되도록 남긴다)
  S.overlapPlan = (a) => {
    const picked = new Map(); // 'colId|no' → { col, no, text }
    const keepFirst = (col, list) => {
      const sorted = list.slice().sort((x, y) => { const ex = (draftOf(col, x.no) || {}).src === 'edit' ? 0 : 1; const ey = (draftOf(col, y.no) || {}).src === 'edit' ? 0 : 1; return ex - ey || x.no - y.no; });
      return sorted.slice(1);
    };
    for (const g of a.same) { if (!target(g.col)) continue; for (const x of keepFirst(g.col, g.nos.map((no) => ({ no, t: g.text })))) picked.set(g.col.id + '|' + x.no, { col: g.col, no: x.no, text: x.t }); }
    for (const p of a.pairs) {
      if (!target(p.col)) continue;
      if (picked.has(p.col.id + '|' + p.a) || picked.has(p.col.id + '|' + p.b)) continue;
      const x = keepFirst(p.col, [{ no: p.a, t: p.ta }, { no: p.b, t: p.tb }])[0];
      picked.set(p.col.id + '|' + x.no, { col: p.col, no: x.no, text: x.t });
    }
    return [...picked.values()];
  };
  // 규칙으로 바꾸기: 칸마다 이미 있는 글들과 가장 덜 닮은 글로
  S.varyLocal = (list, a) => {
    let n = 0;
    const byCol = new Map();
    a.t.cols.forEach((col, ci) => byCol.set(col.id, a.t.rows.map((r) => ({ no: r.no, t: r.cells[ci].text })).filter((x) => x.t)));
    for (const x of list) {
      const all = byCol.get(x.col.id) || [];
      const cur = (all.find((y) => y.no === x.no) || {}).t || x.text;
      const v = S.polish.localVary(cur, all.filter((y) => y.no !== x.no).map((y) => y.t));
      if (!v) continue;
      write(x.col, x.no, v, 'rule');
      const me = all.find((y) => y.no === x.no);
      if (me) me.t = v;
      n += 1;
    }
    store.touch();
    return n;
  };
  async function fixOverlap() {
    const before = S.audit();
    const list = S.overlapPlan(before);
    if (!list.length) { U.toast('바꿀 수 있는 겹치는 글이 없습니다.'); return; }
    let aiDone = 0;
    let aiErr = null; // AI가 멈춘 까닭(크레딧·한도 등 할 일이 있는 문제)은 끝난 뒤 창으로 알린다
    if (S.ai.connected()) {
      const st = store.state;
      const ctl = new AbortController();
      const prog = U.progress('겹치는 글을 서로 다른 문장으로 바꾸는 중', () => ctl.abort());
      prog.set(0, list.length, `글 ${list.length}개를 ${S.ai.label()}로 다시 씁니다.`);
      const chosen = new Set(list.map((x) => x.col.id + '|' + x.no));
      const others = {};
      before.t.cols.forEach((col, ci) => { others[col.id] = before.t.rows.filter((r) => r.cells[ci].text && !chosen.has(col.id + '|' + r.no)).map((r) => r.cells[ci].text); });
      const cells = list.map((x) => ({ sid: x.col.id, subject: x.col.title, no: x.no, basis: x.text, labels: [], col: x.col, facts: S.evidence && x.col.kind === 'subj' ? S.evidence.facts('s:' + target(x.col).key, x.no, 400) : '' }));
      const pid = S.ai.cfg.provider;
      try {
        const stat = await S.polish.run({
          cells, others, signal: ctl.signal,
          apply: (cell, t) => write(cell.col, cell.no, t, 'ai'),
          ctx: { classLine: S.ai.classLine(), labels: st.scale.labels, tones: st.scale.tones, limit: '', len: '글마다 초안과 비슷한 길이(초안의 0.8~1.2배)' },
          workers: pid === 'openai' || pid === 'anthropic' ? 3 : pid === 'claude' ? 2 : 1, budget: (pid === 'claude' || pid === 'anthropic' ? 700 : 500) * Math.max(1, st.opts.batch || 4) * S.ai.batchScale(),
          onProgress: (done, total) => prog.set(done, total, `${total}개 가운데 ${done}개를 바꿨습니다.`),
          onWait: U.waitNote(prog),
        });
        aiDone = stat.done;
        prog.close();
      } catch (e) {
        prog.close();
        if (e && e.stat) aiDone = e.stat.done || 0;
        if (e && e.hint) aiErr = e;
        else if (!(e && e.aborted)) U.toast('AI 연결에 문제가 있어 남은 글은 규칙으로 바꿉니다.', 'bad');
      }
    }
    // AI가 못 바꾼 글과 AI가 없을 때: 규칙으로 바꾼다
    const mid = S.audit();
    const rest = S.overlapPlan({ t: mid.t, same: mid.same, pairs: [] }); // 규칙으로는 '똑같은 글'만 푼다(비슷한 정도는 AI여야 낮아진다)
    const ruleDone = rest.length ? S.varyLocal(rest, mid) : 0;
    const after = S.audit();
    const sameN = (x) => x.same.reduce((n, g) => n + g.nos.length - 1, 0);
    S.app.refresh();
    if (!aiDone && !ruleDone) {
      if (aiErr) U.aiTrouble(aiErr);
      else U.toast(S.ai.connected() ? '바꾸지 못했습니다. AI 연결을 확인해 주세요.' : '똑같은 글은 없습니다. 비슷한 쌍은 AI를 연결하면 서로 다른 문장으로 바꿀 수 있습니다.');
      return;
    }
    let msg = `글 ${aiDone + ruleDone}개를 다른 문장으로 바꿨습니다${aiDone ? ` (AI ${aiDone}개${ruleDone ? ` · 규칙 ${ruleDone}개` : ''})` : ''}. 똑같은 글 ${sameN(before)}개 → ${sameN(after)}개`;
    msg += aiDone ? ` · 비슷한 쌍 ${before.pairs.length} → ${after.pairs.length}.` : '. 뜻과 수준은 그대로 두고 문장 차례·끝맺음·낱말을 바꿨습니다. 비슷한 쌍까지 줄이려면 AI를 연결한 뒤 다시 눌러 주세요.';
    U.toast(msg);
    if (aiErr) U.aiTrouble(aiErr);
  }
  S.fixOverlap = fixOverlap;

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
      const a = S.audit();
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

      const pairEl = h('div', { class: 'issue-list' });
      for (const g of a.same.slice(0, 30)) {
        pairEl.appendChild(h('div', { class: 'pair' },
          h('div', { class: 'pair-head' }, h('b', null, g.col.title), h('span', { class: 'tag bad' }, `똑같은 글 ${g.nos.length}명`), h('span', { class: 'grow' }),
            h('div', { class: 'row tight' }, g.nos.slice(0, 14).map((no) => h('button', { type: 'button', class: 'chip', title: `${no}번 고치기`, onClick: () => jump(g.col, no) }, `${no}번`)), g.nos.length > 14 ? h('span', { class: 'tiny muted' }, `외 ${g.nos.length - 14}명`) : null)),
          h('p', { class: 'small muted' }, g.text)));
      }
      if (!a.pairs.length && !a.same.length) pairEl.appendChild(h('p', { class: 'muted small', style: { padding: '10px 2px' } }, `학생 사이에 ${Math.round(SIM * 100)}% 이상 비슷한 글이 없습니다.`));
      for (const p of a.pairs.slice(0, 40)) {
        pairEl.appendChild(h('div', { class: 'pair' },
          h('div', { class: 'pair-head' }, h('b', null, p.col.title), h('span', { class: 'tag ' + (p.sim >= 0.9 ? 'bad' : 'warn') }, `${Math.round(p.sim * 100)}% 비슷`), h('span', { class: 'grow' }),
            U.btn(`${p.a}번 고치기`, { small: true, kind: 'plain', onClick: () => jump(p.col, p.a) }), U.btn(`${p.b}번 고치기`, { small: true, kind: 'plain', onClick: () => jump(p.col, p.b) })),
          h('div', { class: 'pair-body' }, h('p', null, h('span', { class: 'no' }, String(p.a)), p.ta), h('p', null, h('span', { class: 'no' }, String(p.b)), p.tb))));
      }
      const subjPairs = a.pairs.filter((p) => p.col.kind === 'subj').length + a.same.filter((g) => g.col.kind === 'subj').length;

      S.add(el, h('div', { class: 'stack lg' },
        h('div', { class: 'grid-4' },
          stat(a.filled, '점검한 칸'),
          stat(count('over'), '글자 수 초과', 'bad'),
          stat(count('rule'), '기재 유의 표현', 'bad'),
          stat(a.same.reduce((n, g) => n + g.nos.length, 0) + a.pairs.length, `똑같은 글(명) · 비슷한 쌍`, 'warn')),
        subjPairs ? U.notice('info', 'wand', h('b', null, `교과 초안에 같거나 비슷한 글이 ${subjPairs}묶음 있습니다. `), `같은 수준의 학생은 기준 문장이 같아 글이 겹칩니다. 아래 '한 번에 다르게 바꾸기'를 누르면 겹치는 글만 뜻과 수준은 그대로 두고 서로 다른 문장으로 바꿉니다(${S.ai.connected() ? S.ai.label() + ' 사용' : 'AI 없이 문장 차례·끝맺음·낱말을 바꿈. AI를 연결하면 더 자연스럽게 다름'}). 학생마다 관찰한 사실을 한 줄씩 더하면 가장 확실하게 달라집니다.`) : null,
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, S.tile('alert', 'orange', 34), h('div', null, h('h2', null, '고칠 곳'), h('p', null, '글자 수 한도, 기재할 수 없는 표현, 흔한 꾸밈말, 평가 없이 쓴 문장을 모았습니다.'))),
          h('div', { style: { 'margin-bottom': '12px', 'overflow-x': 'auto' } }, seg), listEl),
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, S.tile('copy', 'purple', 34), h('div', { class: 'grow' }, h('h2', null, '학생 사이 비슷한 글'), h('p', null, '같은 칸에서 두 학생의 글이 70% 이상 겹치면 보여 줍니다. 생활기록부는 학생마다 관찰한 모습이 드러나야 합니다.')), a.same.length || a.pairs.length ? U.btn('한 번에 다르게 바꾸기', { kind: 'primary', icon: 'wand', onClick: fixOverlap }) : null),
          pairEl),
        h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, U.btn('다음: 내보내기', { kind: 'soft', icon: 'chevron', onClick: () => S.app.go('export') }))));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
