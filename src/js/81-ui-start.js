/* 시작: 학급 설정, 평가계획서 올리기, AI 연결 상태, 진행 상황 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;

  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  function classCard() {
    const m = store.state.meta;
    const L = S.rules.level(m.school);
    const range = h('span', { class: 'small muted nums' });
    const paintRange = () => { range.textContent = `1번 ~ ${store.state.meta.count}번`; };
    const countInput = h('input', { id: 'count', type: 'text', inputMode: 'numeric', value: String(m.count), 'aria-label': '학생 수',
      onChange: () => { store.setCount(countInput.value); countInput.value = String(store.state.meta.count); paintRange(); } });
    const step = (d) => { store.setCount(store.state.meta.count + d); countInput.value = String(store.state.meta.count); paintRange(); };
    const started = () => { store.state.meta.started = true; store.touch(); S.app.paintNav(); };
    paintRange();
    const freeRow = m.school === 'mid' && +m.grade === 1
      ? [h('span', { class: 'label' }, '자유학기'), h('label', { class: 'row tight small' }, h('input', { type: 'checkbox', checked: m.freeSem, onChange: (e) => { store.state.meta.freeSem = e.target.checked; started(); } }), h('span', null, '이번 학기는 자유학기(전 과목 세특 · 자유학기활동 1,000자)'))]
      : [];
    const roleRow = L.roles ? [h('span', { class: 'label' }, '맡은 일'),
      U.seg(S.rules.ROLES.map((r) => ({ value: r.id, label: `${r.name} · ${r.sub}` })), m.role, (v) => { store.state.meta.role = v; started(); }, '맡은 일')] : [];
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile(L.icon, L.tone, 38), h('div', { class: 'grow' }, h('h2', null, m.school === 'elem' ? '우리 반' : '반과 맡은 일'), h('p', null, `${L.name} · 학년에 맞는 성취기준과 ${S.rules.YEAR} 기재요령 규칙을 씁니다.`)),
        U.btn('학교급 바꾸기', { small: true, kind: 'plain', icon: 'layers', onClick: () => { S.app.gateOpen = true; S.app.go('gate'); } })),
      h('div', { class: 'formline' },
        h('span', { class: 'label' }, '학년'),
        U.seg(store.GRADES[m.school].map((g) => ({ value: g, label: g + '학년' })), m.grade, (v) => { store.state.meta.grade = +v; if (+v !== 1) store.state.meta.freeSem = false; started(); S.app.refresh(); }, '학년'),
        h('span', { class: 'label' }, '반'),
        h('div', { class: 'row tight' }, h('input', { id: 'klass', class: 'inp', style: { width: '84px' }, value: m.klass, maxLength: 6, 'aria-label': '반', onInput: (e) => { store.state.meta.klass = e.target.value.trim(); started(); } }), h('span', { class: 'muted' }, '반'),
          L.roles ? h('input', { class: 'inp', style: { width: '150px' }, value: m.tag || '', maxLength: 16, placeholder: '꼬리표(예: 국어)', 'aria-label': '꼬리표', onInput: (e) => { store.state.meta.tag = e.target.value.trim(); started(); } }) : null),
        h('span', { class: 'label' }, '학기'),
        U.seg([{ value: 1, label: '1학기' }, { value: 2, label: '2학기' }], m.semester, (v) => { store.state.meta.semester = +v; started(); }, '학기'),
        ...roleRow, ...freeRow,
        h('span', { class: 'label' }, '학생 수'),
        h('div', { class: 'row' },
          h('div', { class: 'stepper' }, h('button', { type: 'button', 'aria-label': '한 명 줄이기', onClick: () => step(-1) }, '−'), countInput, h('button', { type: 'button', 'aria-label': '한 명 늘리기', onClick: () => step(1) }, '+')),
          range)),
      h('div', { style: { 'margin-top': '16px' } }, U.notice('', 'lock', h('b', null, '이름은 입력하지 않습니다. '), '학생은 번호로만 다루고, 입력한 자료는 이 브라우저에만 저장됩니다.',
        L.roles ? ' 여러 반을 맡으셨다면 사이드바의 학교급 단추에서 반을 더 만들 수 있습니다.' : '')));
  }

  // 이 학교급의 기재 규칙 한눈에 보기
  function rulesCard() {
    const m = store.state.meta;
    const L = S.rules.level(m.school);
    const lim = (k) => { const n = S.rules.limit(m.school, k); return n ? `${n.toLocaleString()}자` : '한도 없음'; };
    const rows = [[L.subjTitle, lim('subj')]];
    if (m.school === 'elem') rows.push(['자율·자치활동 + 동아리활동(한 칸)', lim('auto')], ['진로활동', lim('career')]);
    else rows.push([store.is2015() ? '자율활동' : '자율·자치활동', lim('auto')], ['동아리활동', lim('club')], ['진로활동', lim('career')]);
    if (m.school === 'mid' && m.freeSem) rows.push(['자유학기활동', lim('free')]);
    rows.push(['봉사활동 실적(활동 내용)', lim('serve')], [L.behTitle, lim('beh')]);
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile('shield', 'teal', 38), h('div', null, h('h2', null, `${L.name} 기재 기준`), h('p', null, `${S.rules.YEAR} 학교생활기록부 기재요령 · 한글 1자는 3바이트로 셉니다.`))),
      h('table', { class: 'rule-tbl' }, h('tbody', null, rows.map(([a, b]) => h('tr', null, h('th', null, a), h('td', null, b))))),
      h('ul', { class: 'rule-list' }, L.points.map((p) => h('li', null, p)),
        m.school === 'high' ? h('li', null, '학교명·축제명·모의고사·소논문·방과후·K-MOOC는 점검 화면에서 따로 찾아 드립니다.') : null,
        store.is2015() ? h('li', null, `${m.grade}학년은 2015 개정 교육과정 적용 학년이라 '자율활동'으로 표기합니다.`) : null));
  }

  // ── 평가계획서 올리기 ───────────────────────────────────────────────
  function uploadCard() {
    const status = h('div', { class: 'small muted' }, 'PDF, 한글(HWP·HWPX) 파일을 여러 개 함께 올릴 수 있습니다.');
    const fileInput = h('input', { type: 'file', class: 'offscreen', multiple: true, accept: '.pdf,.hwp,.hwpx,application/pdf', 'aria-label': '평가계획서 파일 고르기', onChange: () => { handle(Array.from(fileInput.files)); fileInput.value = ''; } });
    const drop = h('div', { class: 'drop', id: 'drop' }, S.tile('upload', 'indigo', 44), h('b', null, '평가계획서와 평가지를 여기에 끌어다 놓으세요'), status,
      h('div', { class: 'row', style: { 'justify-content': 'center', 'margin-top': '4px' } }, U.btn('파일 고르기', { kind: 'soft', small: true, icon: 'file', onClick: () => fileInput.click() })), fileInput);
    const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
    drop.addEventListener('dragover', (e) => { stop(e); drop.classList.add('over'); });
    drop.addEventListener('dragleave', (e) => { stop(e); drop.classList.remove('over'); });
    drop.addEventListener('drop', (e) => { stop(e); drop.classList.remove('over'); handle(Array.from(e.dataTransfer.files || [])); });

    async function handle(files) {
      if (!files.length) return;
      S.clear(status);
      S.add(status, h('span', { class: 'row tight', style: { 'justify-content': 'center' } }, h('span', { class: 'spin' }), '문서를 읽고 있습니다.'));
      try {
        const res = await readPlans(files);
        const pages = res.docs.reduce((n, d) => n + (d.pageCount || 0), 0);
        status.textContent = `${files.length}개 파일${pages ? `(${pages}쪽)` : ''}에서 평가 항목 ${res.count}개를 찾았습니다.`;
        reviewPlan(res);
      } catch (e) {
        status.textContent = e.message || '파일을 읽지 못했습니다.';
        U.toast(status.textContent, 'bad');
      }
    }
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile('doc', 'indigo', 38), h('div', null, h('h2', null, '평가계획서 올리기'), h('p', null, '성취기준과 단계별 기준을 읽어 평가 설정을 채웁니다. 파일은 이 브라우저 안에서만 읽습니다.'))),
      drop);
  }

  // [1,2,3,5] → '1~3, 5쪽'
  const pageList = (pages) => {
    const out = [];
    for (let i = 0; i < pages.length;) {
      let j = i;
      while (j + 1 < pages.length && pages[j + 1] === pages[j] + 1) j += 1;
      out.push(j > i + 1 ? `${pages[i]}~${pages[j]}` : pages.slice(i, j + 1).join(', '));
      i = j + 1;
    }
    return out.join(', ') + '쪽';
  };
  // 여러 파일을 읽어 하나의 인식 결과로 합친다
  async function readPlans(files) {
    const school = store.state.meta.school;
    try { await S.data.load(school); } catch (e) { /* 자료 없이도 읽기는 가능 */ }
    const ctx = { lookup: S.data.lookup, subjectNames: knownSubjects() };
    const merged = { subjects: [], labels: [], hints: {}, count: 0, docs: [] };
    const labelVotes = new Map();
    for (const f of files) {
      const doc = await S.parse.file(f, { vocab: S.data.vocab() });
      const rec = S.parse.recognize(doc.blocks, ctx);
      const cov = S.parse.coverage(doc.pageCount, doc.pageInfo, rec); // PDF만: 평가 항목을 읽은 쪽과 빠뜨린 쪽
      merged.docs.push({ name: f.name, kind: doc.kind, blocks: doc.blocks, count: rec.count, pageCount: doc.pageCount || 0, cov });
      mergePlan(merged, rec, labelVotes);
    }
    return merged;
  }
  function mergePlan(merged, rec, votes) {
    for (const s of rec.subjects) {
      let t = merged.subjects.find((x) => x.name === s.name);
      if (!t) { t = { name: s.name, items: [] }; merged.subjects.push(t); }
      t.items.push(...s.items);
    }
    merged.count += rec.count;
    Object.assign(merged.hints, rec.hints);
    if (rec.labels.length >= 2) {
      const k = rec.labels.join('|');
      const n = (votes ? votes.get(k) || 0 : 0) + rec.count;
      if (votes) votes.set(k, n);
      if (!merged.labels.length || (votes && n >= Math.max(...votes.values()))) merged.labels = rec.labels;
    }
  }
  const knownSubjects = () => {
    const m = store.state.meta;
    const names = S.data.subjectNames(m.school, m.grade);
    return names.concat(S.parse.DEFAULT_SUBJECTS.filter((n) => !names.includes(n)));
  };
  const bandOfCode = (code) => { const m = /^(\d{1,2})/.exec(code || ''); return m ? +m[1] : null; };
  const classBand = () => { const m = store.state.meta; return m.school === 'elem' ? (m.grade <= 2 ? 2 : m.grade <= 4 ? 4 : 6) : m.school === 'mid' ? 9 : null; };

  const MAX_CHUNKS = 12; // AI로 다시 읽을 때 한 번에 보내는 글 조각 수의 한도
  // 인식 결과를 확인하고 적용하는 창
  function reviewPlan(res) {
    const st = store.state;
    const band = classBand();
    const rows = [];
    const picked = new Set();
    res.subjects.forEach((s, si) => s.items.forEach((it, ii) => {
      const key = si + ':' + ii;
      const codes = it.stds.map((x) => x.code).filter(Boolean);
      const off = band && codes.length && codes.every((c) => bandOfCode(c) !== band && bandOfCode(c) < 10);
      rows.push({ key, s, it, off });
      if (!off) picked.add(key);
    }));
    const sameScale = res.labels.join('|') === st.scale.labels.join('|');
    let useScale = res.labels.length >= 2;
    let replace = st.meta.demo || !st.subjects.length;
    const hints = res.hints || {};
    const hintText = hints.grade || hints.semester ? `${hints.grade ? hints.grade + '학년 ' : ''}${hints.semester ? hints.semester + '학기' : ''}`.trim() : '';
    let useHints = !!hintText && ((hints.grade && hints.grade !== st.meta.grade && store.GRADES[st.meta.school].includes(hints.grade)) || (hints.semester && hints.semester !== st.meta.semester));

    const list = h('div');
    const countEl = h('span', { class: 'small muted' });
    const paintCount = () => { countEl.textContent = `${picked.size}개 선택`; };
    const paint = () => {
      S.clear(list);
      if (!rows.length) {
        list.appendChild(U.empty('search', 'gray', '평가 항목을 찾지 못했습니다', '표의 머리글에 성취기준·평가 요소·평가 기준 같은 말이 있어야 읽을 수 있습니다. AI를 연결하면 양식이 달라도 읽어 볼 수 있습니다.'));
      }
      for (const s of res.subjects) {
        const mine = rows.filter((r) => r.s === s);
        if (!mine.length) continue;
        const all = h('input', { type: 'checkbox', checked: mine.every((r) => picked.has(r.key)), 'aria-label': s.name + ' 전체 선택', onChange: (e) => { for (const r of mine) { if (e.target.checked) picked.add(r.key); else picked.delete(r.key); } paint(); paintCount(); } });
        list.appendChild(h('div', { class: 'row', style: { margin: '14px 0 2px' } }, h('label', { class: 'row tight' }, all, h('b', null, s.name)), h('span', { class: 'small muted' }, mine.length + '개')));
        for (const r of mine) {
          const nLv = Object.keys(r.it.levels).length;
          const cb = h('input', { type: 'checkbox', checked: picked.has(r.key), onChange: (e) => { if (e.target.checked) picked.add(r.key); else picked.delete(r.key); paintCount(); } });
          list.appendChild(h('label', { class: 'check' }, cb, h('span', { class: 'grow' },
            h('span', { style: { display: 'block', 'font-weight': '600' } }, r.it.element || (r.it.stds[0] && r.it.stds[0].text) || '평가 항목'),
            h('span', { class: 'row tight', style: { 'margin-top': '4px' } },
              r.it.stds.filter((x) => x.code).map((x) => U.tag(x.code, 'code')),
              r.it.unit ? U.tag(r.it.unit) : r.it.area ? U.tag(r.it.area) : null,
              nLv >= 2 ? U.tag(`단계 기준 ${nLv}개`, 'good') : U.tag('단계 기준 없음 · 자동으로 채움', 'warn'),
              r.off ? U.tag('다른 학년군', 'warn') : null))));
        }
      }
    };
    paint();
    paintCount();

    // 쪽마다 읽었는지: 성취기준이 적혀 있는데 항목으로 읽지 못한 쪽, 글자가 없는 쪽(스캔한 그림)을 알린다
    const gaps = [];
    if (!res.fromAi) {
      for (const d of res.docs || []) {
        if (!d.cov) continue;
        if (d.cov.missed.length) gaps.push(U.notice('warn', 'alert', h('b', null, `${d.name}의 ${pageList(d.cov.missed)}에 성취기준이 적혀 있는데 평가 항목으로 읽지 못했습니다. `), "표 모양이 달라서일 수 있습니다. 아래 'AI로 다시 읽기'를 눌러 보세요."));
        if (d.cov.blank.length) gaps.push(U.notice('', 'info', `${d.name}의 ${pageList(d.cov.blank)}에서는 읽을 글자가 없었습니다. 스캔한 그림으로 된 쪽은 읽을 수 없으니, 글자가 들어 있는 PDF를 올려 주세요.`));
      }
    }

    const opts = h('div', { class: 'col', style: { gap: '8px' } });
    if (res.labels.length >= 2) {
      opts.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: useScale, onChange: (e) => { useScale = e.target.checked; } }),
        h('span', null, h('b', null, '평가 단계를 문서에 맞추기: '), res.labels.join(' · '), sameScale ? ' (지금 설정과 같음)' : '')));
    }
    if (hintText && useHints) {
      opts.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: useHints, onChange: (e) => { useHints = e.target.checked; } }),
        h('span', null, h('b', null, '학급 설정을 문서에 맞추기: '), hintText)));
    }
    if (st.subjects.length) {
      opts.appendChild(h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: replace, onChange: (e) => { replace = e.target.checked; } }),
        h('span', null, h('b', null, '지금 있는 평가 설정을 지우고 새로 채우기'), st.meta.demo ? ' (예시 자료가 지워집니다)' : ' (입력한 평가 값과 초안도 함께 지워집니다)')));
    }

    const aiBtn = U.btn('AI로 다시 읽기', { icon: 'wand', onClick: async () => {
      if (!U.needAi()) return;
      // 이때만 문서의 글이 밖으로 나가므로 먼저 묻는다
      if (!(await U.confirm('문서의 글을 AI 서비스로 보낼까요?', `올린 문서에서 뽑은 글을 연결한 AI 서비스(${S.ai.label()})로 보내 다시 읽습니다. 문서에 학교 이름 같은 내용이 적혀 있으면 함께 전송됩니다.`, '보내고 다시 읽기'))) return;
      const ctl = new AbortController();
      const prog = U.progress('문서를 AI로 읽는 중', () => ctl.abort());
      try {
        const merged = { subjects: [], labels: [], hints: res.hints, count: 0, docs: res.docs, fromAi: true };
        const chunks = [];
        for (const d of res.docs) chunks.push(...S.parse.chunkText(S.parse.toText(d.blocks))); // 쪽이 바뀌는 자리에서 나눈다
        if (chunks.length > MAX_CHUNKS) U.toast(`문서가 길어 앞쪽 ${MAX_CHUNKS}조각까지만 읽습니다.`);
        const batches = chunks.slice(0, MAX_CHUNKS).map((t) => ({ prompt: S.ai.prompts.plan(t), maxTokens: 8000 }));
        const outs = await S.ai.runBatches(batches, { signal: ctl.signal, onProgress: (i, n) => prog.set(i, n), onWait: U.waitNote(prog) });
        for (const o of outs) mergePlan(merged, S.ai.planFromJson(o, S.data.lookup), null);
        prog.close();
        m.close();
        reviewPlan(merged);
      } catch (e) { prog.close(); U.fail(e); }
    } });

    const m = U.modal({
      title: '읽은 내용 확인', wide: true, icon: 'doc', tone: 'indigo',
      lead: res.fromAi ? `AI로 다시 읽음 · ${res.count}개` : res.docs.map((d) => `${d.name} · ${d.count}개${d.cov ? ` · ${d.pageCount}쪽 중 ${d.cov.read.length}쪽에서 읽음` : ''}`).join(' / '),
      body: [...gaps, opts, list],
      foot: [countEl, h('span', { class: 'grow' }), aiBtn, U.btn('적용', { kind: 'primary', icon: 'check', onClick: () => {
        applyPlan(res, rows.filter((r) => picked.has(r.key)), { useScale, replace, useHints });
        m.close();
      } })],
    });
  }

  function applyPlan(res, rows, o) {
    if (!rows.length) { U.toast('선택한 항목이 없습니다.'); return; }
    if (o.replace) {
      const keep = { meta: store.state.meta, scale: store.state.scale, opts: store.state.opts, custom: store.state.custom };
      store.reset();
      Object.assign(store.state, keep);
      store.state.meta.demo = false;
    }
    const st = store.state;
    st.meta.started = true;
    if (o.useHints) {
      if (res.hints.grade && store.GRADES[st.meta.school].includes(res.hints.grade)) st.meta.grade = res.hints.grade;
      if (res.hints.semester) st.meta.semester = res.hints.semester;
    }
    if (o.useScale && res.labels.length >= 2 && res.labels.join('|') !== st.scale.labels.join('|')) store.setScale(res.labels);
    const labels = st.scale.labels;
    for (const r of rows) {
      const subj = store.addSubject(r.s.name);
      const given = labels.map((l) => r.it.levels[l] || '');
      const have = given.filter(Boolean).length;
      const base = { area: r.it.unit || r.it.area || '', unit: r.it.unit || '', stds: r.it.stds.length ? r.it.stds : [], element: r.it.element, method: r.it.method.length > 60 ? shortMethod(r.it.method) : r.it.method, period: r.it.period };
      if (have >= 2) {
        const fallback = S.rubric.forItem(base, st.scale);
        store.addItem(subj.id, Object.assign(base, { levels: given.map((t, i) => (t ? S.ko.nominalText(t) : fallback[i])), auto: false }));
      } else store.addItem(subj.id, base);
    }
    st.ui.subject = st.subjects[0] ? st.subjects[0].id : null;
    store.saveNow();
    S.app.flash = { items: rows.length }; // 평가 설정 화면 위에 결과와 다음 할 일을 한 번 보여 준다
    S.app.go('assess');
  }
  // '[반응 중심 수업] … [발표]' 같은 긴 칸에서 평가 방법만 뽑기
  const shortMethod = (text) => {
    const tags = text.match(/\[[^\]]{1,14}\]/g) || [];
    const pick = tags.filter((t) => !/수업/.test(t)).map((t) => t.slice(1, -1));
    return pick.length ? pick.join(', ') : text.slice(0, 40);
  };
  S.reviewPlan = reviewPlan;
  S.readPlans = readPlans;

  function aiCard() {
    const on = S.ai.connected();
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile('wand', 'purple', 38), h('div', { class: 'grow' }, h('h2', null, 'AI 연결'), h('p', null, on ? S.ai.label() : '연결하지 않아도 기준 문장을 이어 초안을 만들 수 있습니다.')),
        on ? U.tag('연결됨', 'good') : null),
      h('p', { class: 'small muted', style: { 'margin-bottom': '14px' } }, 'AI는 만들어진 초안을 학생마다 다른 문장으로 다듬는 데만 씁니다. Gemini·Claude·ChatGPT는 내 계정으로 쓰거나 API 키로, OpenCode는 무료 모델로 연결할 수 있습니다. 학년·학기와 초안 글만 전송되고, 연결 정보는 이 브라우저에 둡니다.'),
      U.btn(on ? '연결 바꾸기' : 'AI 연결하기', { kind: on ? '' : 'primary', icon: 'link', onClick: () => S.app.go('ai') }));
  }

  function progressCard() {
    const p = store.progress();
    const m = store.state.meta;
    const ids = S.rules.views(m.school, m.role);
    let nextId = m.role === 'homeroom' ? (p.drafts ? 'behavior' : 'activity') : !store.state.subjects.length ? 'assess' : p.graded < p.gradeCells ? 'grade' : p.subj === 0 ? 'subject' : 'check';
    // 평가를 시작하기 전에 AI 연결을 한 번 거친다(건너뛰어도 되고, 한 번 보면 다시 묻지 않는다)
    if ((nextId === 'grade' || nextId === 'activity') && !m.aiAsked && !S.ai.connected() && !p.drafts && ids.includes('ai')) nextId = 'ai';
    if (!ids.includes(nextId)) nextId = ids[1] || 'export';
    const next = U.views().find((v) => v.id === nextId);
    const L = S.rules.level(m.school);
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile('flag', 'teal', 38), h('div', null, h('h2', null, '진행 상황'), h('p', null, store.classLabel()))),
      h('div', { class: 'grid-3', style: { 'margin-bottom': '16px' } },
        h('div', { class: 'stat' }, h('b', null, pct(p.graded, p.gradeCells) + '%'), h('span', null, `평가 입력 ${p.graded}/${p.gradeCells}`), h('div', { class: 'bar', style: { 'margin-top': '6px' } }, h('i', { style: { width: pct(p.graded, p.gradeCells) + '%' } }))),
        h('div', { class: 'stat' }, h('b', null, String(p.subj)), h('span', null, `${L.subjNav} 초안 / ${p.subjCells}칸`)),
        h('div', { class: 'stat' }, h('b', null, String(p.drafts - p.subj)), h('span', null, `창체·${L.behNav} 초안`))),
      h('div', { class: 'row' },
        store.state.subjects.length && ids.includes('subject') ? U.btn('전체 학생 초안 한 번에 만들기', { kind: 'primary', icon: 'bolt', title: '전체 학생의 모든 과목 초안을 만들고 교과 화면으로 갑니다', onClick: () => { S.app.go('subject'); S.makeAllSubjectDrafts(false); } }) : null,
        next ? U.btn(`다음: ${next.name}`, { kind: 'soft', icon: 'chevron', onClick: () => S.app.go(next.id) }) : null));
  }

  S.views.start = {
    head: () => ({}),
    render(el) {
      const st = store.state;
      const demo = st.meta.demo
        ? U.notice('info', 'info', h('b', null, '지금 보이는 자료는 예시입니다. '), '3학년 2반 24명의 평가 값을 미리 넣어 두었습니다. ',
          h('button', { type: 'button', class: 'btn ghost small', style: { 'margin-left': '4px' }, onClick: async () => {
            if (await U.confirm('예시 자료를 지울까요?', '예시로 넣어 둔 평가 설정, 평가 값, 초안이 모두 지워집니다.', '지우고 새로 시작')) { store.reset(); store.state.meta.started = true; store.touch(); S.app.refresh(); }
          } }, '예시 지우고 새로 시작'))
        : null;
      const m = st.meta;
      const L = S.rules.level(m.school);
      const HERO = {
        elem: ['평가는 선생님이, 문장은 초안부터.', '평가계획서를 올리고 수준을 정하면 교과 성취수준 및 특기사항, 창체(자율·자치·동아리 통합), 행발 초안이 학급 전체에 한 번에 이어집니다.'],
        mid: ['과목 세특과 담임 기록을 따로, 그러나 빠르게.', m.freeSem ? '자유학기에는 전 과목 세특과 자유학기활동(1,000자)을 씁니다. 반마다 작업 공간을 나누어 같은 평가 설정으로 여러 반을 이어서 쓰세요.' : '성취도와 평가 결과로 과목별 세특 500자 초안을 만들고, 반마다 작업 공간을 나누어 여러 반을 이어서 쓰세요.'],
        high: ['성장이 보이는 세특, 블라인드 원칙까지.', '성취기준 → 활동 과정 → 관찰·결과 → 성장의 4단 구조로 세특을 짜고, 학교명·모의고사·소논문 같은 고교 기재 금지 표현을 자동으로 점검합니다.'],
      }[m.school];
      const homeroom = m.role === 'homeroom';
      S.add(el, h('div', { class: 'stack lg' },
        h('div', { class: 'hero', dataset: { level: m.school } }, root.SGB_ART && root.SGB_ART[m.school] ? h('div', { class: 'hero-art', 'aria-hidden': 'true' }, h('img', { src: root.SGB_ART[m.school], alt: '' })) : null, h('div', { class: 'eyebrow' }, `${L.name} · ${S.rules.YEAR} 기재요령`), h('h1', null, HERO[0]), h('p', null, HERO[1])),
        demo,
        h('div', { class: 'grid-2' }, classCard(), homeroom ? rulesCard() : uploadCard()),
        h('div', { class: 'grid-2' }, homeroom ? aiCard() : rulesCard(), progressCard()),
        homeroom ? null : aiCard(),
        U.notice('warn', 'shield', h('b', null, '2026 학교생활기록부 기재요령 '), 'AI로 만든 글을 서술형 항목에 그대로 입력하면 안 됩니다. 윤문에 AI의 도움을 받았다면 입력하기 전에 학생의 실제 수행과 맞는지, 기재 유의사항을 지켰는지 반드시 확인해야 합니다.'),
        h('p', { class: 'tiny muted', style: { 'text-align': 'center' } },
          '교육부·나이스(NEIS)와 관계없는 비공식 도구이며, 소스는 MIT 라이선스입니다. 성취기준은 교육부 고시 제2022-33호 「초·중등학교 교육과정」의 원문이며, 구조화 자료는 k-curriculum-2022(CC BY 4.0)를 썼습니다. 기본 기준 문장은 성취기준을 바탕으로 자동으로 만든 것으로 공식 성취수준 자료가 아닙니다.', h('span', { class: 'ver' }, ' · v' + S.version))));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
