/* 학생 자료: 엑셀·CSV·PDF를 몇 개든 한꺼번에 올려 학생별 평가 기록을 넣고, 모든 초안을 한 번에 만든다 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const V = S.evidence;
  const E = S.engine;

  const KIND = { level: ['평가 단계', 'accent'], score: ['점수 → 단계', 'accent'], check: ['체크', 'good'], memo: ['교사 메모', 'good'], answer: ['학생 답변', ''], chat: ['챗봇 대화', ''] };
  const kindOf = (src) => (src.kind === 'text' ? src.sub || 'answer' : src.kind);
  const ext = (name) => (/\.([a-z0-9]+)$/i.exec(name || '') || [])[1] ? /\.([a-z0-9]+)$/i.exec(name)[1].toLowerCase() : '';

  // ── 파일 읽기 ───────────────────────────────────────────────────────
  // 쪽 글(PDF) 또는 학생 표시('7번')로 나눈 글(한글 문서)
  async function docPages(f) {
    const doc = await S.parse.file(f, {});
    const pages = [];
    let blank = 0;
    if (doc.kind === 'pdf' && doc.pageCount) {
      for (let p = 1; p <= doc.pageCount; p += 1) {
        const text = S.parse.toText(doc.blocks.filter((b) => b.page === p));
        if (text.replace(/\s/g, '').length < 5) blank += 1;
        pages.push({ page: p, text });
      }
    } else {
      const text = S.parse.toText(doc.blocks);
      for (const part of text.split(/\n(?=[^\n]{0,30}(?:번호\s*[:：]?\s*\d{1,2}|\d{1,2}\s*번(?![호지째])))/)) pages.push({ text: part });
    }
    return { pages, blank };
  }
  S.readStudentFiles = async (files) => {
    const tables = [];
    const notes = [];
    for (const f of files) {
      const e = ext(f.name);
      try {
        if (e === 'xlsx' || e === 'xlsm') {
          for (const sh of await S.xlsx.readTables(f)) tables.push({ file: f.name, sheet: sh.name, rows: sh.rows });
        } else if (e === 'csv' || e === 'tsv' || e === 'txt') {
          tables.push({ file: f.name, sheet: '', rows: V.csv(V.decode(new Uint8Array(await f.arrayBuffer()))) });
        } else if (e === 'pdf' || e === 'hwp' || e === 'hwpx') {
          const { pages, blank } = await docPages(f);
          const tb = V.pagesToTable(pages, f.name);
          if (tb.rows.length > 1) tables.push(tb);
          else notes.push(`${f.name}: 쪽마다 '7번'이나 '번호: 7'처럼 학생 번호가 적혀 있어야 학생별로 나눌 수 있습니다.`);
          if (blank) notes.push(`${f.name}: 글자가 없는 쪽(사진·스캔) ${blank}쪽은 읽지 못했습니다. 사진으로 찍은 기록물은 아직 글로 바꾸지 못합니다.`);
        } else if (e === 'xls') {
          notes.push(`${f.name}: 예전 엑셀 형식(.xls)입니다. 엑셀에서 '다른 이름으로 저장 → Excel 통합 문서(.xlsx)'로 저장해 올려 주세요.`);
        } else notes.push(`${f.name}: 읽을 수 없는 형식입니다.`);
      } catch (err) { notes.push(`${f.name}: ${err.message || '읽지 못했습니다.'}`); }
    }
    const st = store.state;
    const res = V.analyze(tables, { subjects: st.subjects, labels: st.scale.labels, behKeys: store.behKeys(), actAreas: store.actAreas() });
    res.notes = notes.concat(res.notes);
    res.files = files.length;
    return res;
  };

  // ── 넣을 곳 고르기 ───────────────────────────────────────────────────
  function targetOptions(src) {
    const st = store.state;
    const opts = [{ value: 'none', label: '넣지 않음' }];
    if (src.kind === 'level' || src.kind === 'score') {
      for (const s of st.subjects) for (const it of s.items) if (it.use !== false) opts.push({ value: `item:${s.id}:${it.id}`, label: `${s.name} · ${it.element || (it.stds[0] && it.stds[0].code) || '평가 항목'}`.slice(0, 60) });
    } else if (src.kind === 'check') {
      opts.push({ value: 'beh', label: '행발(키워드)' });
    } else {
      for (const s of st.subjects) opts.push({ value: `subj:${s.id}`, label: `${s.name}${src.sub === 'memo' ? ' 관찰 메모(초안에 들어감)' : ' 근거(AI가 참고)'}` });
      opts.push({ value: 'beh', label: src.sub === 'memo' ? '행발 관찰 메모' : '행발 근거(AI가 참고)' });
      for (const a of store.actAreas()) opts.push({ value: `act:${a}`, label: `창체 ${S.areaName(a)}${src.sub === 'memo' ? '(초안에 들어감)' : ' 근거'}` });
    }
    return opts;
  }
  const targetValue = (tg) => (!tg ? 'none' : tg.type === 'item' ? `item:${tg.sid}:${tg.iid}` : tg.type === 'subj' ? `subj:${tg.sid}` : tg.type === 'beh' ? 'beh' : `act:${tg.area}`);
  const parseTarget = (v) => {
    if (!v || v === 'none') return null;
    const [t, a, b] = v.split(':');
    if (t === 'item') return { type: 'item', sid: a, iid: b };
    if (t === 'subj') return { type: 'subj', sid: a };
    if (t === 'act') return { type: 'act', area: a };
    return { type: 'beh' };
  };

  function review(res, after) {
    const list = res.sources;
    for (const s of list) if (!s.target) s.use = false;
    const overwrite = h('input', { type: 'checkbox' });
    let lastWhere = '';
    const rows = list.map((src) => {
      const [kname, ktone] = KIND[kindOf(src)] || ['자료', ''];
      const sel = h('select', { class: 'inp', 'aria-label': '넣을 곳' }, targetOptions(src).map((o) => h('option', { value: o.value, selected: o.value === targetValue(src.target) }, o.label)));
      const box = h('input', { type: 'checkbox', checked: !!src.use, 'aria-label': '이 자료 넣기' });
      const warn = h('span', { class: 'tag warn' }, '넣을 곳을 골라 주세요');
      const paint = () => { warn.style.display = src.target || !src.use ? 'none' : ''; };
      sel.addEventListener('change', () => { src.target = parseTarget(sel.value); if (src.target) { src.use = true; box.checked = true; } paint(); });
      box.addEventListener('change', () => { src.use = box.checked; paint(); });
      paint();
      const row = h('div', { class: 'data-src' }, box,
        h('div', { class: 'data-info' },
          h('div', { class: 'row tight' }, U.tag(kname, ktone), h('b', { class: 'small' }, src.head.slice(0, 70)), h('span', { class: 'tiny muted' }, `${src.n}명`), src.byName ? U.tag('이름으로 번호 찾음') : null, src.sure || !src.target ? null : U.tag('추정', 'warn'), warn),
          src.sample ? h('div', { class: 'tiny muted data-sample' }, '예: ' + src.sample) : null),
        sel);
      const where = [src.file, src.sheet].filter(Boolean).join(' › ');
      if (where !== lastWhere) { lastWhere = where; return [h('div', { class: 'data-file' }, S.icon('file', 14), where), row]; }
      return row;
    });
    const md = U.modal({
      title: '학생 자료 확인', icon: 'table', tone: 'teal', wide: true,
      lead: `파일 ${res.files}개에서 자료 ${list.length}묶음을 찾았습니다${res.names ? ` · 이름 ${res.names}개는 번호를 찾는 데만 쓰고 저장하지 않습니다` : ''}. 넣을 곳이 맞는지 보고 '넣기'를 누르세요.`,
      body: h('div', { class: 'stack' },
        res.notes.length ? U.notice('warn', 'alert', h('div', { class: 'stack', style: { gap: '4px' } }, res.notes.map((n) => h('div', { class: 'small' }, n)))) : null,
        list.length ? h('div', { class: 'data-list' }, rows.flat()) : U.empty('table', 'gray', '넣을 자료를 찾지 못했습니다', "표의 머리글에 '번호'(또는 이름) 칸이 있어야 학생을 알아볼 수 있습니다."),
        list.some((s) => s.kind === 'level' || s.kind === 'score') ? h('label', { class: 'row tight small' }, overwrite, h('span', null, h('b', null, '이미 입력한 평가 값도 바꾸기 '), '(끄면 빈칸만 채웁니다)')) : null),
      foot: [U.btn('취소', { onClick: () => md.close() }), U.btn('넣기', { kind: 'primary', icon: 'check', disabled: !list.length, onClick: () => {
        const r = V.apply(list, { overwrite: overwrite.checked });
        md.close();
        const parts = [];
        if (r.grades) parts.push(`평가 값 ${r.grades}칸`);
        if (r.notes) parts.push(`관찰 메모 ${r.notes}개`);
        if (r.beh) parts.push(`행발 ${r.beh}개`);
        if (r.act) parts.push(`창체 문장 ${r.act}개`);
        if (r.evidence) parts.push(`AI 근거 ${r.evidence}개`);
        if (r.count) parts.unshift(`학생 수를 ${r.count}명으로 맞추고`);
        U.toast(parts.length ? parts.join(' · ').replace('맞추고 · ', '맞추고 ') + '를 넣었습니다.' + (r.keptGrades ? ` 이미 있던 평가 값 ${r.keptGrades}칸은 그대로 두었습니다.` : '') : '넣은 자료가 없습니다.');
        if (after) after(r);
        S.app.refresh();
      } })],
    });
  }

  // ── 모든 초안 한 번에 ────────────────────────────────────────────────
  S.makeEverything = async ({ ai } = {}) => {
    const st = store.state;
    const nos = store.students();
    const views = S.rules.views(st.meta.school, st.meta.role);
    let subj = { made: 0, kept: 0 };
    if (views.includes('subject') && st.subjects.length) subj = S.makeSubjectDrafts(nos, false);
    let beh = 0;
    if (views.includes('behavior')) {
      for (const no of nos) {
        const cur = store.draft('beh', null, no);
        if (cur && cur.t && cur.src !== 'rule' && cur.src !== 'vary') continue;
        const t = E.behaviorDraft(no);
        if (cur && cur.src === 'vary' && cur.base === t) continue; // 점검에서 다르게 바꾼 글: 키워드가 그대로면 되돌리지 않는다
        if (t && (!cur || cur.t !== t)) { store.setDraft('beh', null, no, { t, src: 'rule' }); beh += 1; }
      }
    }
    const p = store.progress();
    let act = 0;
    for (const a of store.actAreas()) for (const no of nos) { const d = store.draft('act', a, no); if (d && d.t) act += 1; }
    const msg = `교과 ${p.subj}칸 · 창체 ${act}칸 · 행발 ${nos.filter((no) => { const d = store.draft('beh', null, no); return d && d.t; }).length}명의 초안이 준비됐습니다.` + (subj.kept ? ` 손본 교과 초안 ${subj.kept}개는 그대로 두었습니다.` : '');
    U.toast(msg);
    S.app.refresh();
    if (ai && S.ai.connected()) {
      // 교과에서 AI가 멈췄으면(크레딧·한도 등) 같은 까닭으로 또 멈출 행발은 시작하지 않는다
      const went = views.includes('subject') && S.polishSubjects && p.subj ? await S.polishSubjects(nos) : true;
      if (went !== false && views.includes('behavior') && S.writeBehavior) await S.writeBehavior(nos, { quiet: true });
    }
    return { subj, beh, act };
  };

  // ── 화면 ────────────────────────────────────────────────────────────
  function uploadCard() {
    const status = h('div', { class: 'small muted' }, '엑셀(.xlsx)·CSV·PDF·한글 파일을 몇 개든 함께 올릴 수 있습니다.');
    const input = h('input', { type: 'file', class: 'offscreen', multiple: true, accept: '.xlsx,.xlsm,.xls,.csv,.tsv,.txt,.pdf,.hwp,.hwpx', 'aria-label': '학생 자료 파일 고르기', onChange: () => { handle(Array.from(input.files)); input.value = ''; } });
    const drop = h('div', { class: 'drop', id: 'data-drop' }, S.tile('table', 'teal', 44), h('b', null, '학생 평가 자료를 모두 여기에 끌어다 놓으세요'), status,
      h('div', { class: 'row', style: { 'justify-content': 'center', 'margin-top': '4px' } }, U.btn('파일 고르기', { kind: 'soft', small: true, icon: 'file', onClick: () => input.click() })), input);
    const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
    drop.addEventListener('dragover', (e) => { stop(e); drop.classList.add('over'); });
    drop.addEventListener('dragleave', (e) => { stop(e); drop.classList.remove('over'); });
    drop.addEventListener('drop', (e) => { stop(e); drop.classList.remove('over'); handle(Array.from(e.dataTransfer.files || [])); });
    async function handle(files) {
      if (!files.length) return;
      S.clear(status);
      S.add(status, h('span', { class: 'row tight', style: { 'justify-content': 'center' } }, h('span', { class: 'spin' }), `${files.length}개 파일을 읽고 있습니다.`));
      try {
        const res = await S.readStudentFiles(files);
        status.textContent = `${files.length}개 파일에서 자료 ${res.sources.length}묶음을 찾았습니다.`;
        review(res);
      } catch (e) { status.textContent = e.message || '파일을 읽지 못했습니다.'; U.toast(status.textContent, 'bad'); }
    }
    const kinds = ['교과 체크표(매우 잘함·잘함…)', '수행평가 점수표', '구글 설문 퀴즈 결과(CSV)', '서술형 답안·제출물 PDF', '브리스크 등 챗봇 대화 기록', '교사 관찰 메모', '행발 특성 체크(O)', '창체 활동 기록'];
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile('table', 'teal', 38), h('div', { class: 'grow' }, h('h2', null, '학생 자료 올리기'), h('p', null, '번호(또는 이름)가 든 표라면 무엇이든 읽어 학생별로 나눕니다. 파일은 이 브라우저 안에서만 읽습니다.'))),
      drop,
      h('div', { class: 'chips', style: { 'margin-top': '14px' } }, kinds.map((k) => h('span', { class: 'chip' }, k))),
      h('div', { style: { 'margin-top': '12px' } }, U.notice('', 'lock', h('span', null, h('b', null, '이름은 저장하지 않습니다. '), '이름 칸은 번호를 찾는 데만 쓰고, 답변·대화 글 속 이름도 지운 뒤 넣습니다. 번호 없이 이름만 든 파일(챗봇 기록 등)은 번호와 이름이 함께 든 파일과 같이 올려 주세요.'))));
  }

  function summaryCard() {
    const st = store.state;
    const nos = store.students();
    const p = store.progress();
    const ev = st.evidence || {};
    const evN = (key) => Object.values(ev[key] || {}).filter((l) => l && l.length).length;
    const noteN = (sid) => Object.values(st.notes[sid] || {}).filter((t) => t && t.trim()).length;
    const behN = nos.filter((no) => { const b = st.beh[no]; return b && ((b.keys && b.keys.length) || (b.extra && b.extra.length) || (b.note && b.note.trim())); }).length;
    const views = S.rules.views(st.meta.school, st.meta.role);
    const rows = [];
    if (views.includes('subject')) for (const s of st.subjects) {
      const items = s.items.filter((i) => i.use !== false);
      let g = 0;
      for (const it of items) for (const no of nos) if (store.levelOf(it.id, no) != null) g += 1;
      rows.push([s.name, `평가 ${g}/${items.length * nos.length}칸`, `메모 ${noteN(s.id)}명`, `근거 ${evN('s:' + s.id)}명`]);
    }
    if (views.includes('activity')) for (const a of store.actAreas()) {
      const n = nos.filter((no) => { const d = store.draft('act', a, no); return d && d.t; }).length;
      rows.push([`창체 ${S.areaName(a)}`, `초안 ${n}명`, '', `근거 ${evN('act:' + a)}명`]);
    }
    if (views.includes('behavior')) rows.push(['행발', `키워드·메모 ${behN}명`, '', `근거 ${evN('beh')}명`]);
    const any = p.graded || behN || Object.keys(ev).length;
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile('chart', 'blue', 38), h('div', { class: 'grow' }, h('h2', null, '넣은 자료'), h('p', null, any ? '영역마다 들어간 자료입니다. 근거는 AI로 다듬을 때 학생의 실제 활동을 살려 쓰는 데 씁니다.' : '아직 넣은 자료가 없습니다.')),
        Object.keys(ev).length ? U.btn('근거 자료 지우기', { kind: 'plain', small: true, icon: 'trash', onClick: async () => { if (await U.confirm('근거 자료를 지울까요?', '학생 답변·대화·점수 근거만 지웁니다. 평가 값·메모·초안은 그대로 둡니다.', '지우기', true)) { V.clear(); S.app.refresh(); } } }) : null),
      rows.length ? h('table', { class: 'rule-tbl' }, h('tbody', null, rows.map((r) => h('tr', null, h('th', null, r[0]), ...r.slice(1).map((c) => h('td', null, c)))))) : null);
  }

  function actPlanCard() {
    let area = 'auto';
    const areas = store.actAreas().filter((a) => a !== 'serve');
    const seg = U.seg(areas.map((a) => ({ value: a, label: S.areaName(a) })), area, (v) => { area = v; }, '영역');
    const file = h('input', { type: 'file', class: 'offscreen', accept: '.pdf,.hwp,.hwpx,.txt,.csv,.xlsx', 'aria-label': '창체 계획서 고르기', onChange: async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      try {
        const acts = await S.extractActivities(f);
        if (!acts.length) { U.toast('계획서에서 활동 이름을 찾지 못했습니다.', 'bad'); return; }
        pick(acts);
      } catch (e) { U.toast(e.message || '파일을 읽지 못했습니다.', 'bad'); }
    } });
    function pick(acts) {
      const picked = new Set();
      const chips = h('div', { class: 'chips' }, acts.map((a) => { const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onClick: () => { if (picked.has(a)) picked.delete(a); else picked.add(a); b.setAttribute('aria-pressed', String(picked.has(a))); } }, a); return b; }));
      const md = U.modal({ title: `${S.areaName(area)}에 넣을 활동`, icon: 'list', tone: 'orange', wide: true, lead: `계획서에서 ${acts.length}개를 찾았습니다. 반 전체가 함께 한 ${S.areaName(area)}만 고르세요. 학생마다 다른 문장 틀로 들어갑니다.`, body: chips,
        foot: [U.btn('취소', { onClick: () => md.close() }), U.btn('전체 학생에게 넣기', { kind: 'primary', icon: 'check', onClick: () => {
          const keys = [...picked];
          if (!keys.length) { U.toast('활동을 골라 주세요.'); return; }
          keys.forEach((k, ki) => { for (const no of store.students()) { const d = store.draft('act', area, no); const cur = (d && d.t) || ''; if (!cur.includes(k)) store.setDraft('act', area, no, { t: S.ko.addSentence(cur, S.actKeywordSentence(area, k, no + ki * 3)), src: d && d.src === 'edit' ? 'edit' : 'rule' }); } });
          md.close();
          U.toast(`전체 학생의 ${S.areaName(area)}에 활동 ${keys.length}개를 넣었습니다.`);
          S.app.refresh();
        } })] });
    }
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile('sparkle', 'orange', 38), h('div', { class: 'grow' }, h('h2', null, '창체 활동 계획서 올리기'), h('p', null, '연간 계획서(한글·PDF·엑셀)에서 반 전체가 한 활동을 뽑아 영역별로 넣습니다.'))),
      h('div', { class: 'row' }, seg, h('span', { class: 'grow' }), U.btn('계획서 고르기', { kind: 'soft', icon: 'upload', onClick: () => file.click() }), file));
  }

  function makeCard() {
    const on = S.ai.connected();
    return h('section', { class: 'card make-all' },
      h('div', { class: 'card-head' }, S.tile('bolt', 'green', 42), h('div', { class: 'grow' }, h('h2', null, '모든 초안 한 번에 만들기'), h('p', null, on ? `교과·창체·행발 초안을 만들고, ${S.ai.label()}로 넣은 자료를 근거 삼아 학생마다 다른 문장으로 다듬습니다.` : '교과·창체·행발 초안을 기준 문장과 넣은 메모로 한 번에 만듭니다. AI를 연결하면 학생 답변·대화를 근거로 다듬기까지 이어집니다.'))),
      h('div', { class: 'row' },
        U.btn(on ? '초안 만들고 AI로 다듬기' : '모든 초안 한 번에 만들기', { kind: 'primary', icon: on ? 'wand' : 'bolt', onClick: () => S.makeEverything({ ai: on }) }),
        on ? U.btn('AI 없이 기준 문장만', { kind: 'soft', icon: 'bolt', onClick: () => S.makeEverything({ ai: false }) }) : U.btn('AI 연결', { kind: 'soft', icon: 'wand', onClick: () => S.app.go('ai') }),
        h('span', { class: 'grow' }),
        ...['subject', 'activity', 'behavior', 'check'].filter((v) => S.rules.views(store.state.meta.school, store.state.meta.role).includes(v)).map((v) => U.btn(U.views().find((x) => x.id === v).name + ' 보기', { kind: 'plain', small: true, onClick: () => S.app.go(v) }))));
  }

  S.views.data = {
    head: () => {
      const m = store.state.meta;
      return { eyebrow: `${S.rules.level(m.school).name} · 학생별 평가 기록`, title: '학생 자료',
        lead: '체크표·점수표·구글 설문 결과·답안 PDF·챗봇 대화 기록·관찰 메모를 한꺼번에 끌어다 놓으면 번호에 맞춰 교과·창체·행발에 나누어 넣습니다.' };
    },
    render(el) {
      const st = store.state;
      const views = S.rules.views(st.meta.school, st.meta.role);
      const stack = h('div', { class: 'stack lg' });
      if (views.includes('subject') && !st.subjects.length) {
        stack.appendChild(U.notice('info', 'info', h('span', null, h('b', null, '평가계획서를 먼저 올려 주세요. '), '평가 항목이 있어야 체크표·점수를 항목에 맞춰 넣을 수 있습니다. 창체·행발 자료는 지금 넣어도 됩니다.'), h('div', { style: { 'margin-top': '8px' } }, U.btn('평가계획서 올리러 가기', { small: true, kind: 'soft', icon: 'upload', onClick: () => S.app.go('start') }))));
      }
      stack.appendChild(uploadCard());
      if (views.includes('activity')) stack.appendChild(actPlanCard());
      stack.appendChild(summaryCard());
      stack.appendChild(makeCard());
      el.appendChild(stack);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
