/* 교과: 과목별 '성취수준 및 특기사항' 초안. 단추 한 번으로 전체 학생·전체 과목을 만들고, 학생별·과목별로 살펴본다. */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const E = S.engine;

  // 초안 한 칸: 글 상자 + 글자 수 + 유의 표현. actions: 글 상자 아래에 더 놓을 단추들
  U.draftEditor = ({ kind, key, no, where, limitKind, placeholder, rows, onEdit, actions }) => {
    const d = store.draft(kind, key, no);
    const counter = U.counter(limitKind);
    const lint = U.lintBox(where);
    const ta = U.autoGrow(h('textarea', { class: 'ta', rows: rows || 3, value: (d && d.t) || '', placeholder: placeholder || '', 'aria-label': '초안',
      onInput: () => { store.setDraft(kind, key, no, { t: ta.value, src: 'edit', stale: false }); counter.update(ta.value); lint.update(ta.value); if (onEdit) onEdit(); } }));
    counter.update(ta.value);
    lint.update(ta.value);
    const el = h('div', { class: 'draft' }, ta,
      h('div', { class: 'draft-foot' }, counter, h('span', { class: 'grow' }), actions || null,
        U.btn('문장 정리', { kind: 'plain', small: true, title: '띄어쓰기와 마침표, 문장 끝을 생활기록부 문체로 정리합니다', onClick: () => { if (ta.value.trim()) el.setText(S.ko.nominalText(ta.value), 'edit'); } }),
        U.btn('복사', { kind: 'plain', small: true, icon: 'copy', onClick: async () => { if (!ta.value.trim()) return; U.toast((await S.copy(ta.value)) ? '복사했습니다.' : '복사하지 못했습니다. 글을 직접 선택해 복사해 주세요.'); } })),
      lint);
    el.setText = (t, src, extra) => {
      ta.value = t;
      store.setDraft(kind, key, no, Object.assign({ t, src: src || 'rule', stale: false }, extra));
      counter.update(t);
      lint.update(t);
      ta.fit();
      if (onEdit) onEdit();
    };
    el.text = () => ta.value;
    return el;
  };

  // ── 초안 만들기 ─────────────────────────────────────────────────────
  // 점검에서 다른 학생과 겹치지 않게 규칙으로 바꿔 쓴 글('vary')이 아직 유효한가: 바꾸기 전 글(base)이 지금의 기준 문장과 같으면 그대로 둔다.
  // 평가·분량이 바뀌어 기준 문장이 달라졌으면 손대지 않은 초안처럼 새로 만든다
  const variedOk = (cur, info) => !!(cur && cur.src === 'vary' && cur.t && cur.base === info.t && (cur.fill || 0) === info.assumed);
  const auto = (cur) => !!cur && (cur.src === 'rule' || cur.src === 'vary');

  // 기준 문장으로 초안 만들기. 손본 초안(직접 고침·AI가 다듬음)은 overwrite일 때만 바꾼다.
  function makeDrafts(nos, overwrite) {
    let made = 0;
    let kept = 0;
    for (const s of store.state.subjects) {
      for (const no of nos) {
        const cur = store.draft('subj', s.id, no);
        if (cur && cur.t && !overwrite && !auto(cur)) { kept += 1; continue; }
        const info = E.subjectInfo(s, no);
        if (!info.t) continue;
        if (!overwrite && variedOk(cur, info)) { cur.stale = false; continue; }
        if (cur && cur.t === info.t && cur.src === 'rule' && !cur.stale && (cur.fill || 0) === info.assumed) continue;
        store.setDraft('subj', s.id, no, { t: info.t, src: 'rule', stale: false, fill: info.assumed });
        made += 1;
      }
    }
    return { made, kept };
  }
  S.makeSubjectDrafts = makeDrafts;

  // 손대지 않은 초안은 평가·분량·기본 단계가 바뀌면 바로 따라 바꾼다(다시 만들라고 묻지 않는다)
  function syncRule() {
    for (const s of store.state.subjects) {
      const bag = store.state.drafts.subj[s.id];
      if (!bag) continue;
      for (const no of store.students()) {
        const cur = bag[no];
        if (!cur || !cur.t || !auto(cur)) continue;
        const info = E.subjectInfo(s, no);
        if (variedOk(cur, info)) { cur.stale = false; continue; } // 다르게 바꾼 글: 기준 문장이 그대로면 되돌리지 않는다
        if (cur.src === 'rule' && info.t === cur.t && (cur.fill || 0) === info.assumed && !cur.stale) continue;
        store.setDraft('subj', s.id, no, { t: info.t, src: 'rule', stale: false, fill: info.assumed }); // 쓸 글이 없어지면 초안도 비운다
      }
    }
  }
  S.syncSubjectDrafts = syncRule;

  // 단추 한 번: 전체 학생 × 전체 과목
  function makeAll(overwrite) {
    const st = store.state;
    const r = makeDrafts(store.students(), overwrite);
    const p = store.progress();
    let msg = `전체 ${p.students}명 × ${st.subjects.length}과목, 초안 ${p.subj}개가 준비됐습니다.`;
    if (r.kept) msg += ` 손본 초안 ${r.kept}개는 그대로 두었습니다.`;
    if (!p.subj) msg = "만들 초안이 없습니다. 평가 입력에서 수준을 정하거나 '미평가 항목'을 기본 단계로 쓰도록 바꿔 주세요.";
    U.toast(msg);
    S.app.refresh();
  }
  S.makeAllSubjectDrafts = makeAll;

  // ── AI로 다듬기: 같은 수준인 학생끼리도 문장이 겹치지 않게 ──────────────
  // 끝까지 마쳤으면 true, 멈췄으면 false(이어서 할 일을 멈출지 정하는 데 쓴다)
  async function polish(nos, onlySubjectId) {
    if (!U.needAi()) return false;
    const st = store.state;
    const labels = st.scale.labels;
    const picked = new Set(nos);
    const cells = [];
    const others = {};
    for (const s of st.subjects) {
      if (onlySubjectId && s.id !== onlySubjectId) continue;
      for (const no of store.students()) {
        const d = store.draft('subj', s.id, no);
        if (!picked.has(no)) { if (d && d.t) (others[s.id] = others[s.id] || []).push(d.t); continue; }
        const info = E.subjectInfo(s, no);
        const edited = !!(d && d.t && d.src === 'edit');
        // 직접 고친 글은 그 글을, 나머지는 기준 문장으로 만든 글을 바탕으로 삼는다
        const basis = edited ? d.t : info.t || (d && d.t) || '';
        if (!basis) continue;
        const facts = S.evidence ? S.evidence.facts('s:' + s.id, no, 500) : '';
        cells.push({ sid: s.id, subject: s.name, no, basis, labels: info.levels.map((lv) => labels[lv]), fill: edited ? d.fill || 0 : info.assumed, facts });
      }
    }
    if (!cells.length) { U.toast("다듬을 초안이 없습니다. 먼저 '전체 학생 초안 만들기'를 눌러 주세요."); return true; }
    const pid = S.ai.cfg.provider;
    const ctl = new AbortController();
    const prog = U.progress('학생마다 다른 문장으로 다듬는 중', () => ctl.abort());
    prog.set(0, cells.length, `글 ${cells.length}개를 다듬습니다. 받는 대로 바로 들어갑니다.`);
    const apply = (cell, t) => store.setDraft('subj', cell.sid, cell.no, { t, src: 'ai', stale: false, fill: cell.fill });
    const report = (stat) => {
      let msg = `초안 ${stat.done}개를 학생마다 다른 문장으로 다듬었습니다.`;
      if (stat.dup) msg += ` 같거나 거의 같은 문장이 남은 글 ${stat.dup}개는 한 번 더 다듬어 주세요.`;
      if (stat.failed) msg += ` ${stat.failed}개는 받지 못해 그대로 두었습니다.`;
      return msg;
    };
    try {
      const stat = await S.polish.run({
        cells, others, apply, signal: ctl.signal,
        ctx: {
          classLine: S.ai.classLine(), labels, tones: st.scale.tones, limit: S.ai.limitLine('subj'),
          len: st.opts.length === 'brief' ? '글마다 1~2문장' : '글마다 초안과 비슷한 길이(초안의 0.8~1.2배)',
        },
        workers: pid === 'openai' || pid === 'anthropic' ? 3 : pid === 'claude' ? 2 : 1, budget: (pid === 'claude' || pid === 'anthropic' ? 700 : 500) * Math.max(1, st.opts.batch || 4) * S.ai.batchScale(),
        onProgress: (done, total) => prog.set(done, total, `${total}개 가운데 ${done}개를 다듬었습니다.`),
        onWait: U.waitNote(prog),
      });
      S.app.refresh();
      if (cells.length > 6) prog.done(report(stat), '다듬기를 마쳤습니다'); // 오래 걸린 일은 결과를 창에 남긴다
      else { prog.close(); U.toast(report(stat)); }
      return true;
    } catch (e) {
      prog.close();
      S.app.refresh();
      if (e && e.stat && e.stat.done && !e.hint) U.toast(`${e.stat.done}개까지 다듬고 멈췄습니다.`);
      U.fail(e);
      return false;
    }
  }

  S.polishSubjects = polish;

  // ── 현황 ────────────────────────────────────────────────────────────
  function studentStatus(no) {
    const st = store.state;
    let has = 0;
    for (const s of st.subjects) { const d = store.draft('subj', s.id, no); if (d && d.t) has += 1; }
    return !has ? '' : has === st.subjects.length ? 'done' : 'has';
  }
  // 과목 안에서 같은 글을 쓰는 학생 수(글 → 명)
  function sameMap(subject) {
    const m = new Map();
    for (const no of store.students()) {
      const d = store.draft('subj', subject.id, no);
      if (d && d.t) { const k = S.polish.norm(d.t); m.set(k, (m.get(k) || 0) + 1); }
    }
    return m;
  }
  function overview() {
    const st = store.state;
    const nos = store.students();
    const o = { cells: nos.length * st.subjects.length, have: 0, ai: 0, assumed: 0, same: 0 };
    for (const s of st.subjects) {
      for (const no of nos) {
        const d = store.draft('subj', s.id, no);
        if (!d || !d.t) continue;
        o.have += 1;
        if (d.src === 'ai') o.ai += 1;
        if (E.assumed(s, no)) o.assumed += 1;
      }
      for (const n of sameMap(s).values()) if (n > 1) o.same += n;
    }
    return o;
  }

  // ── 초안 한 줄(학생별 보기에서는 과목 한 줄, 과목별 보기에서는 학생 한 줄) ──
  function draftRow(subject, no, mode, same, repaint) {
    const st = store.state;
    const labels = st.scale.labels;
    const stat = E.subjectStatus(subject, no);
    const fill = store.fillLevel();
    const items = subject.items.filter((i) => i.use !== false);
    const tags = h('div', { class: 'row tight' });
    const paintTags = () => {
      const d = store.draft('subj', subject.id, no);
      S.clear(tags);
      if (!d || !d.t) return;
      if (d.src === 'ai') tags.appendChild(h('span', { class: 'tag accent', title: 'AI가 다듬은 초안입니다. 관찰한 사실과 대조해 고친 뒤 옮기세요.' }, 'AI 초안 · 사실 대조'));
      else if (d.src === 'edit') tags.appendChild(U.tag('직접 고침'));
      else if (d.src === 'vary') tags.appendChild(h('span', { class: 'tag', title: '점검에서 다른 학생과 겹치지 않게 문장 차례·끝맺음·낱말을 바꿔 쓴 글입니다. 뜻과 수준은 기준 문장과 같고, 평가를 바꾸면 새 수준에 맞춰 다시 만들어집니다.' }, '다르게 바꿈'));
      if (E.assumed(subject, no)) tags.appendChild(h('span', { class: 'tag warn', title: '평가를 입력하지 않은 항목은 기본 단계의 기준 문장으로 썼습니다. 평가 입력에서 수준을 정하면 바뀝니다.' }, `미평가 · '${labels[fill == null ? store.defaultFill() : fill]}' 기준`));
      const n = same ? same.get(S.polish.norm(d.t)) || 0 : 0;
      if (n > 1) tags.appendChild(h('span', { class: 'tag', title: 'AI 다듬기를 하면 학생마다 다른 문장으로 바뀝니다.' }, `같은 글 ${n}명`));
    };
    paintTags();
    const dots = h('div', { class: 'lvdots' }, stat.levels.map((lv, i) => h('span', { class: 'lvdot' + (lv == null ? ' none' : ''), title: (items[i] && (items[i].element || (items[i].stds[0] && items[i].stds[0].text))) || '평가 항목' },
      h('i', lv == null ? null : { style: { '--lv': U.levelColor(lv, labels.length) } }), lv == null ? '미평가' : labels[lv])));
    const can = stat.done > 0 || fill != null; // 기준 문장으로 만들 수 있는가
    const remake = () => { const info = E.subjectInfo(subject, no); if (info.t) editor.setText(info.t, 'rule', { fill: info.assumed }); S.clear(staleBox); };
    const editor = U.draftEditor({ kind: 'subj', key: subject.id, no, where: 'subject', limitKind: 'subj',
      onEdit: () => { paintTags(); if (repaint) repaint(); },
      placeholder: can ? "'전체 학생 초안 만들기'를 누르면 기준 문장이 이어집니다." : '평가 입력에서 이 학생의 수준을 정하면 초안이 만들어집니다.',
      actions: [
        U.btn('다시 만들기', { kind: 'plain', small: true, icon: 'refresh', disabled: !can, title: '평가한 수준의 기준 문장으로 다시 만듭니다', onClick: remake }),
        U.btn('AI 다듬기', { kind: 'plain', small: true, icon: 'wand', disabled: !can && !editor0(), title: '이 글만 AI로 다듬습니다', onClick: () => polish([no], subject.id) }),
        S.store.state.meta.school !== 'elem' ? U.btn('구조로 쓰기', { kind: 'plain', small: true, icon: 'layers', title: '성취기준 맥락 → 활동 과정 → 관찰·결과 → 성장의 네 칸으로 세특을 짭니다', onClick: () => U.seteukBuilder({ subject, no, editor }) }) : null,
      ] });
    function editor0() { const d = store.draft('subj', subject.id, no); return !!(d && d.t); }
    const d0 = store.draft('subj', subject.id, no);
    const staleBox = h('div');
    if (d0 && d0.stale && d0.t) staleBox.appendChild(U.notice('info', 'refresh', '평가가 바뀌었습니다. 이 글은 손본 글이라 그대로 두었습니다. ', h('button', { type: 'button', class: 'btn ghost small', onClick: remake }, '바뀐 수준으로 다시 만들기')));
    const side = mode === 'student'
      ? h('div', { class: 'drow-side' }, h('h3', null, subject.name), dots, tags)
      : h('div', { class: 'drow-side' }, h('span', { class: 'no' }, String(no)), dots, tags);
    return h('div', { class: 'drow', dataset: { subject: subject.name, no: String(no) } }, side, h('div', { class: 'drow-main' }, staleBox, editor));
  }

  // 학생별 보기: 학생 한 명의 전체 과목
  function viewStudent(el) {
    const st = store.state;
    const no = st.ui.student;
    const pane = h('div', { class: 'stu-pane' });
    const paintGrid = () => {
      S.clear(pane);
      S.add(pane, h('div', { class: 'label' }, '학생 번호'),
        U.studentGrid({ current: no, status: studentStatus, onPick: (k) => { st.ui.student = k; store.touch(); S.app.refresh(); } }),
        h('div', { class: 'tiny muted' }, '초록 점은 모든 과목의 초안이 있음, 회색 점은 일부만 있음'));
    };
    paintGrid();
    const step = (d) => { const c = st.meta.count; st.ui.student = ((no - 1 + d + c) % c) + 1; store.touch(); S.app.refresh(); };
    const copyAll = async () => {
      const lines = st.subjects.map((s) => { const d = store.draft('subj', s.id, no); return d && d.t ? `${s.name}\t${d.t.replace(/[\t\r\n]+/g, ' ')}` : null; }).filter(Boolean);
      if (!lines.length) { U.toast('복사할 초안이 없습니다.'); return; }
      U.toast((await S.copy(lines.join('\n'))) ? `${no}번의 ${lines.length}과목 글을 복사했습니다.` : '복사하지 못했습니다.');
    };
    const head = h('div', { class: 'row between' },
      h('div', { class: 'row' }, h('h2', { class: 'bigno' }, `${no}번`),
        h('div', { class: 'row tight' }, U.btn('이전 학생', { small: true, onClick: () => step(-1) }), U.btn('다음 학생', { small: true, onClick: () => step(1) }))),
      U.btn('이 학생 글 모두 복사', { small: true, kind: 'plain', icon: 'copy', onClick: copyAll }));
    const rows = h('section', { class: 'card rows' }, st.subjects.map((s) => draftRow(s, no, 'student', null, paintGrid)));
    el.appendChild(h('div', { class: 'split' }, pane, h('div', { class: 'stack' }, head, rows,
      h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, nextBtn()))));
  }

  // 과목별 보기: 한 과목의 전체 학생(교육정보시스템에 과목별로 옮길 때 편하다)
  function viewSubject(el) {
    const st = store.state;
    const subject = store.currentSubject();
    st.ui.subject = subject.id;
    const nos = store.students();
    const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': '과목' }, st.subjects.map((s) => h('button', { type: 'button', class: 'tab', 'aria-pressed': String(s.id === subject.id), onClick: () => { st.ui.subject = s.id; store.touch(); S.app.refresh(); } }, s.name)));
    const same = sameMap(subject);
    const have = nos.filter((no) => { const d = store.draft('subj', subject.id, no); return d && d.t; }).length;
    const copyAll = async () => {
      const lines = nos.map((no) => { const d = store.draft('subj', subject.id, no); return `${no}\t${d && d.t ? d.t.replace(/[\t\r\n]+/g, ' ') : ''}`; });
      if (!have) { U.toast('복사할 초안이 없습니다.'); return; }
      U.toast((await S.copy(lines.join('\n'))) ? `${subject.name} ${have}명의 글을 복사했습니다. 엑셀이나 한셀에 붙여넣으세요.` : '복사하지 못했습니다.');
    };
    const head = h('div', { class: 'row between' },
      h('div', { class: 'row' }, h('h2', { class: 'bigno' }, subject.name), h('span', { class: 'muted small nums' }, `초안 ${have} / ${nos.length}명`)),
      h('div', { class: 'row tight' },
        U.btn('이 과목 AI 다듬기', { small: true, kind: 'soft', icon: 'wand', onClick: () => polish(nos, subject.id) }),
        U.btn('이 과목 모두 복사', { small: true, kind: 'plain', icon: 'copy', onClick: copyAll })));
    const rows = h('section', { class: 'card rows' }, nos.map((no) => draftRow(subject, no, 'subject', same, null)));
    el.appendChild(h('div', { class: 'stack' }, tabs, head, rows,
      h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, nextBtn())));
  }

  const nextBtn = () => {
    const m = store.state.meta;
    const to = S.rules.views(m.school, m.role).includes('activity') ? 'activity' : 'check';
    return U.btn(to === 'activity' ? '다음: 창체' : '다음: 점검', { kind: 'soft', icon: 'chevron', onClick: () => S.app.go(to) });
  };

  S.views.subject = {
    head: () => {
      const st = store.state;
      const L = S.rules.level(st.meta.school);
      const lim = store.limit('subj');
      const eyebrow = `${L.name} · ${L.subjTitle}${lim ? ` · ${lim}자 이내` : ''}`;
      if (!st.subjects.length) return { eyebrow, title: L.subjNav, lead: `${L.subjTitle} 초안을 만듭니다.` };
      const more = U.btn('더 보기', { kind: 'plain', icon: 'menu', iconOnly: true, onClick: () => U.menu(more, [
        { label: '손본 초안까지 모두 새로 만들기', icon: 'refresh', onClick: async () => {
          if (await U.confirm('모든 초안을 새로 만들까요?', '직접 고쳤거나 AI가 다듬은 초안도 기준 문장으로 다시 만듭니다. 고친 내용은 사라집니다.', '모두 새로 만들기', true)) makeAll(true);
        } },
        { label: '교과 초안 모두 지우기', icon: 'trash', danger: true, onClick: async () => {
          if (await U.confirm('교과 초안을 모두 지울까요?', '전체 학생의 교과 초안이 지워집니다. 평가 값과 평가 설정은 그대로 남습니다.', '모두 지우기', true)) { st.drafts.subj = {}; store.touch(); U.toast('교과 초안을 모두 지웠습니다.'); S.app.refresh(); }
        } },
      ]) });
      return {
        eyebrow, title: L.subjNav,
        lead: st.meta.school === 'elem' ? '단추 한 번으로 전체 학생·전체 과목의 성취수준 및 특기사항 초안을 만듭니다.'
          : st.meta.school === 'high' ? '평가 수준으로 초안을 만든 뒤, 학생마다 \'구조로 쓰기\'로 맥락 → 과정 → 결과 → 성장을 채워 개별화하세요.'
            : st.meta.freeSem ? '자유학기에는 전 과목 세특을 씁니다. 평가 수준으로 초안을 만들고 \'구조로 쓰기\'로 학생별 관찰을 더하세요.' : '평가 수준으로 초안을 만들고, \'구조로 쓰기\'로 학생별 관찰 사실을 더해 500자 안에서 개별화하세요.',
        acts: [
          U.btn('전체 학생 초안 만들기', { kind: 'primary', icon: 'bolt', title: '전체 학생의 모든 과목 초안을 한 번에 만듭니다. 손본 초안은 그대로 둡니다.', onClick: () => makeAll(false) }),
          U.btn('전체 AI 다듬기', { kind: 'ai', icon: 'wand', title: '같은 수준인 학생끼리도 문장이 겹치지 않게 다듬습니다', onClick: () => polish(store.students()) }),
          more,
        ],
      };
    },
    render(el) {
      const st = store.state;
      if (!st.subjects.length) {
        el.appendChild(h('section', { class: 'card' }, U.empty('book', 'green', '먼저 평가 설정이 필요합니다', '과목과 평가 항목을 정하고 수준을 입력하면 초안을 만들 수 있습니다.', U.btn('평가 설정으로', { kind: 'primary', onClick: () => S.app.go('assess') }))));
        return;
      }
      syncRule();
      const labels = st.scale.labels;
      const o = overview();
      const fill = store.fillLevel();
      const pct = o.cells ? Math.round((o.have / o.cells) * 100) : 0;
      const fillSel = h('select', { class: 'inp', 'aria-label': '미평가 항목', onChange: () => {
        const v = fillSel.value;
        st.opts.fill = v === 'none' ? 'none' : v === 'auto' ? 'auto' : +v;
        store.touch();
        S.app.refresh();
      } },
        labels.map((l, i) => h('option', { value: i === store.defaultFill() ? 'auto' : String(i), selected: fill === i }, `'${l}' 기준으로 쓰기`)),
        h('option', { value: 'none', selected: fill == null }, '쓰지 않고 비워 두기'));
      const bar = h('section', { class: 'card sumbar' },
        h('div', { class: 'sum-stat' }, h('div', { class: 'n' }, h('b', null, String(o.have)), ` / ${o.cells}칸 초안`), h('div', { class: 'bar' }, h('i', { style: { width: pct + '%' } })),
          h('div', { class: 'tiny muted' }, `${st.meta.count}명 × ${st.subjects.length}과목${o.ai ? ` · AI가 다듬은 글 ${o.ai}` : ''}${o.same ? ` · 같은 글 ${o.same}칸` : ''}`)),
        h('div', { class: 'sum-ctls' },
          h('div', { class: 'sum-ctl' }, h('span', { class: 'label' }, '보기'), U.seg([{ value: 'student', label: '학생별' }, { value: 'subject', label: '과목별' }], st.ui.subjView, (v) => { st.ui.subjView = v; store.touch(); S.app.refresh(); }, '보기')),
          h('div', { class: 'sum-ctl' }, h('span', { class: 'label' }, '분량'), U.seg([{ value: 'all', label: '평가한 항목 모두' }, { value: 'brief', label: '간결하게' }], st.opts.length, (v) => { st.opts.length = v; store.touch(); S.app.refresh(); }, '분량')),
          h('div', { class: 'sum-ctl' }, h('span', { class: 'label' }, '미평가 항목'), fillSel)));
      const notes = [];
      if (!o.have) {
        notes.push(h('section', { class: 'card' }, U.empty('bolt', 'blue', '아직 초안이 없습니다', `단추 한 번이면 ${st.meta.count}명 × ${st.subjects.length}과목 초안이 모두 만들어집니다.`,
          U.btn('전체 학생 초안 만들기', { kind: 'primary', icon: 'bolt', onClick: () => makeAll(false) }))));
      } else if (o.assumed) {
        notes.push(U.notice('warn', 'info', h('b', null, `평가를 입력하지 않은 항목이 든 초안이 ${o.assumed}개 있습니다. `), `그 항목은 '${labels[fill == null ? store.defaultFill() : fill]}' 기준 문장으로 썼고, 초안에 '미평가' 표시를 붙였습니다. 평가 입력에서 수준을 정하면 초안이 바로 바뀝니다. `,
          h('button', { type: 'button', class: 'btn ghost small', onClick: () => S.app.go('grade') }, '평가 입력으로')));
      }
      S.add(el, h('div', { class: 'stack lg' }, bar, notes));
      if (!o.have) return; // 초안이 하나도 없을 때는 만들기 단추만 보인다
      const body = h('div');
      el.firstChild.appendChild(body);
      (st.ui.subjView === 'subject' ? viewSubject : viewStudent)(body);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
