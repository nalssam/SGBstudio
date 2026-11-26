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
        subjPairs ? U.notice('info', 'wand', h('b', null, `교과 초안에 같거나 비슷한 글이 ${subjPairs}묶음 있습니다. `), '같은 수준의 학생은 기준 문장이 같아 글이 겹칩니다. 학생마다 관찰한 사실을 한 줄씩 더하면 가장 확실하게 달라지고, AI를 연결했다면 전체 AI 다듬기로 문장을 서로 다르게 다시 쓸 수 있습니다.') : null,
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, S.tile('alert', 'orange', 34), h('div', null, h('h2', null, '고칠 곳'), h('p', null, '글자 수 한도, 기재할 수 없는 표현, 흔한 꾸밈말, 평가 없이 쓴 문장을 모았습니다.'))),
          h('div', { style: { 'margin-bottom': '12px', 'overflow-x': 'auto' } }, seg), listEl),
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, S.tile('copy', 'purple', 34), h('div', null, h('h2', null, '학생 사이 비슷한 글'), h('p', null, '같은 칸에서 두 학생의 글이 70% 이상 겹치면 보여 줍니다. 생활기록부는 학생마다 관찰한 모습이 드러나야 합니다.'))),
          pairEl),
        h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, U.btn('다음: 내보내기', { kind: 'soft', icon: 'chevron', onClick: () => S.app.go('export') }))));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
