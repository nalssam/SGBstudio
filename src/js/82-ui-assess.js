/* 평가 설정: 평가 단계, 과목, 평가 항목(성취기준·평가 요소·단계별 기준) */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const R = S.rubric;
  const open = new Set(); // 펼쳐 둔 평가 항목

  const METHODS = ['서술·논술', '구술·발표', '토의·토론', '프로젝트', '실험·실습', '포트폴리오', '실기', '관찰', '자기·동료 평가'];

  function scaleCard() {
    const st = store.state;
    const custom = h('div', { class: 'row tight' });
    const paintCustom = () => {
      S.clear(custom);
      st.scale.labels.forEach((l, i) => {
        custom.appendChild(h('input', { class: 'inp', style: { width: '108px' }, value: l, 'aria-label': `${i + 1}번째 단계 이름`, onChange: (e) => {
          const labels = st.scale.labels.slice();
          labels[i] = e.target.value.trim() || l;
          store.setScale(labels);
          S.app.refresh();
        } }));
      });
      if (st.scale.labels.length < 6) custom.appendChild(U.btn('단계 추가', { kind: 'plain', small: true, icon: 'plus', onClick: () => change(st.scale.labels.concat(['새 단계'])) }));
      if (st.scale.labels.length > 2) custom.appendChild(U.btn('마지막 단계 빼기', { kind: 'plain', small: true, icon: 'x', onClick: () => change(st.scale.labels.slice(0, -1)) }));
    };
    const change = async (labels, presetId) => {
      const graded = Object.values(st.grades).some((g) => Object.keys(g).length);
      if (graded && labels.length !== st.scale.labels.length) {
        const ok = await U.confirm('평가 단계 수를 바꿀까요?', '이미 입력한 평가 값은 새 단계에 가장 가까운 자리로 옮겨집니다. 옮긴 뒤 평가 입력 화면에서 한 번 확인해 주세요.', '바꾸기');
        if (!ok) return;
      }
      store.setScale(labels, presetId);
      S.app.refresh();
    };
    paintCustom();
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile('sliders', 'indigo', 38), h('div', null, h('h2', null, '평가 단계'), h('p', null, '학교의 평가 계획에 맞는 단계를 고르세요. 이름은 바꿀 수 있습니다.'))),
      h('div', { class: 'scale-opts' }, R.PRESETS.map((p) => h('button', { type: 'button', class: 'scale-opt', 'aria-pressed': String(st.scale.labels.join('|') === p.labels.join('|')), onClick: () => change(p.labels, p.id) },
        h('b', null, p.name), U.levelDots(p.labels)))),
      h('div', { style: { 'margin-top': '16px' } }, h('div', { class: 'label', style: { 'margin-bottom': '8px' } }, '단계 이름'), custom));
  }

  // ── 과목 추가 ───────────────────────────────────────────────────────
  async function addSubjectDialog() {
    const m0 = store.state.meta;
    const box = h('div', { class: 'col' }, h('div', { class: 'row' }, h('span', { class: 'spin' }), h('span', { class: 'muted' }, '과목 목록을 불러오고 있습니다.')));
    const name = h('input', { class: 'inp', placeholder: '과목 이름을 직접 입력', 'aria-label': '과목 이름' });
    const add = (n) => { const t = String(n || '').trim(); if (!t) return; store.addSubject(t); m.close(); S.app.refresh(); };
    const m = U.modal({
      title: '과목 추가', icon: 'book', tone: 'green', lead: `${store.SCHOOLS[m0.school]} ${m0.grade}학년 · 2022 개정 교육과정`,
      body: [box, h('div', { class: 'row' }, h('div', { class: 'grow' }, name), U.btn('추가', { kind: 'primary', onClick: () => add(name.value) }))],
    });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(name.value); });
    try {
      await S.data.load(m0.school);
      S.clear(box);
      const have = new Set(store.state.subjects.map((s) => s.name));
      const groups = S.data.groups(m0.school, m0.grade);
      if (m0.school === 'high') {
        const fams = [...new Set(groups.map((g) => g.group))];
        const listEl = h('div', { class: 'chips' });
        const pick = (fam) => {
          S.clear(listEl);
          for (const g of groups.filter((x) => x.group === fam)) {
            for (const n of g.subject.split(',').map((x) => x.trim())) listEl.appendChild(h('button', { type: 'button', class: 'chip', disabled: have.has(n), onClick: () => add(n) }, n, U.tag(g.cat)));
          }
        };
        const sel = h('select', { class: 'inp', 'aria-label': '교과', onChange: () => pick(sel.value) }, fams.map((f) => h('option', { value: f }, f)));
        S.add(box, U.field('교과', sel), listEl);
        pick(fams[0]);
      } else {
        S.add(box, h('div', { class: 'chips' }, S.data.subjectNames(m0.school, m0.grade).map((n) => h('button', { type: 'button', class: 'chip', disabled: have.has(n), onClick: () => add(n) }, n))));
      }
    } catch (e) {
      S.clear(box);
      box.appendChild(U.notice('warn', 'alert', '성취기준 자료를 불러오지 못했습니다. 과목 이름을 직접 입력해 주세요.'));
    }
  }

  // ── 성취기준에서 평가 항목 만들기 ───────────────────────────────────
  async function pickStandards(subject) {
    const m0 = store.state.meta;
    let group = null;
    try { await S.data.load(m0.school); group = S.data.findGroup(m0.school, m0.grade, subject.name); } catch (e) { group = null; }
    if (!group) {
      // 과목 이름이 교육과정과 다르면 과목을 고르게 한다
      const names = S.data.get(m0.school) ? S.data.subjectNames(m0.school, m0.grade) : [];
      if (!names.length) { U.toast('성취기준 자료를 불러오지 못했습니다.', 'bad'); return; }
      const m = U.modal({ title: '어느 과목의 성취기준인가요?', lead: `'${subject.name}'과(와) 이름이 같은 과목이 없습니다.`,
        body: h('div', { class: 'chips' }, names.map((n) => h('button', { type: 'button', class: 'chip', onClick: () => { m.close(); openPicker(subject, S.data.findGroup(m0.school, m0.grade, n)); } }, n))) });
      return;
    }
    openPicker(subject, group);
  }
  function openPicker(subject, group) {
    const used = new Set(subject.items.flatMap((i) => i.stds.map((s) => s.code)));
    const picked = new Map();
    let area = group.areas[0];
    let mode = 'each';
    let query = '';
    const areasEl = h('div', { class: 'pick-areas' });
    const listEl = h('div', { class: 'pick-list' });
    const countEl = h('span', { class: 'small muted' }, '0개 선택');
    const paintAreas = () => {
      S.clear(areasEl);
      for (const a of group.areas) {
        const n = a.s.filter((s) => picked.has(s[0])).length;
        areasEl.appendChild(h('button', { type: 'button', 'aria-pressed': String(a === area && !query), onClick: () => { area = a; query = ''; search.value = ''; paintAreas(); paintList(); } }, h('span', null, a.name), h('span', { class: 'muted nums' }, n ? `${n}/${a.s.length}` : String(a.s.length))));
      }
    };
    const paintList = () => {
      S.clear(listEl);
      const q = query.replace(/\s+/g, '');
      const rows = q ? group.areas.flatMap((a) => a.s.filter((s) => s[0].includes(q) || s[1].replace(/\s+/g, '').includes(q)).map((s) => ({ a, s }))) : area.s.map((s) => ({ a: area, s }));
      if (!rows.length) listEl.appendChild(h('p', { class: 'muted small', style: { padding: '10px' } }, '찾는 성취기준이 없습니다.'));
      for (const { a, s } of rows) {
        const cb = h('input', { type: 'checkbox', checked: picked.has(s[0]), onChange: (e) => { if (e.target.checked) picked.set(s[0], { code: s[0], text: s[1], area: a.name }); else picked.delete(s[0]); countEl.textContent = `${picked.size}개 선택`; paintAreas(); } });
        listEl.appendChild(h('label', { class: 'check' }, cb, h('span', { class: 'grow' }, h('span', { class: 'row tight' }, U.tag(s[0], 'code'), used.has(s[0]) ? U.tag('이미 사용', 'accent') : null), h('span', { style: { display: 'block', 'margin-top': '3px' } }, s[1]))));
      }
    };
    const search = h('input', { class: 'inp', placeholder: '성취기준 찾기(낱말이나 코드)', 'aria-label': '성취기준 찾기', onInput: (e) => { query = e.target.value; paintAreas(); paintList(); } });
    paintAreas();
    paintList();
    const m = U.modal({
      title: `${subject.name} 성취기준`, wide: true, icon: 'list', tone: 'green', lead: `${group.band} · ${group.subject} · 2022 개정 교육과정`,
      body: [search, h('div', { class: 'pick' }, areasEl, listEl)],
      foot: [countEl, h('span', { class: 'grow' }), U.seg([{ value: 'each', label: '성취기준마다 항목 하나' }, { value: 'one', label: '한 항목으로 묶기' }], mode, (v) => { mode = v; }, '만드는 방식'),
        U.btn('평가 항목 만들기', { kind: 'primary', icon: 'plus', onClick: () => {
          const list = [...picked.values()];
          if (!list.length) { U.toast('성취기준을 골라 주세요.'); return; }
          if (mode === 'one') {
            const it = store.addItem(subject.id, { area: list[0].area, stds: list.map((s) => ({ code: s.code, text: s.text })), element: '' });
            open.add(it.id);
          } else for (const s of list) store.addItem(subject.id, { area: s.area, stds: [{ code: s.code, text: s.text }], element: '' });
          m.close();
          S.app.refresh();
          U.toast(`평가 항목 ${mode === 'one' ? 1 : list.length}개를 만들었습니다.`);
        } })],
    });
  }

  // AI로 단계별 기준 문장 쓰기(과목 단위)
  async function aiRubric(subject) {
    if (!U.needAi()) return;
    const items = subject.items.filter((i) => i.stds.length || i.element);
    if (!items.length) { U.toast('평가 항목이 없습니다.'); return; }
    const ok = await U.confirm('AI로 단계별 기준 문장을 쓸까요?', `${subject.name}의 평가 항목 ${items.length}개에 대해 단계별 기준 문장을 새로 씁니다. 지금 있는 기준 문장은 바뀝니다.`, '쓰기');
    if (!ok) return;
    const ctl = new AbortController();
    const prog = U.progress('단계별 기준 문장을 쓰는 중', () => ctl.abort());
    const labels = store.state.scale.labels;
    try {
      const batches = S.ai.chunk(items, 6).map((part) => ({
        prompt: S.ai.prompts.rubric(subject.name, part.map((i) => ({ id: i.id, 성취기준: i.stds.map((s) => s.text).join(' '), 평가요소: i.element || '' })), labels),
        apply: (out) => {
          for (const it of part) {
            const arr = out && out[it.id];
            if (Array.isArray(arr) && arr.length === labels.length) { it.levels = arr.map((t) => S.ko.nominalText(S.ai.cleanOutput(t))); it.auto = false; }
          }
          store.touch();
        },
      }));
      await S.ai.runBatches(batches, { signal: ctl.signal, onProgress: (i, n) => prog.set(i, n), onWait: (s) => prog.note(`요청 한도에 걸려 ${s}초 기다립니다.`) });
      prog.close();
      U.toast('기준 문장을 새로 썼습니다. 내용을 확인해 주세요.');
      S.app.refresh();
    } catch (e) { prog.close(); U.fail(e); S.app.refresh(); }
  }

  function itemRow(subject, item) {
    const st = store.state;
    const n = st.scale.labels.length;
    const isOpen = open.has(item.id);
    const title = item.element || (item.stds[0] && item.stds[0].text) || '새 평가 항목';
    const row = h('div', { class: 'item' + (isOpen ? ' open' : '') });
    const sum = h('button', { type: 'button', class: 'item-sum', 'aria-expanded': String(isOpen), onClick: () => { if (open.has(item.id)) open.delete(item.id); else open.add(item.id); S.app.refresh(); } },
      h('span', { class: 'chev' }, S.icon('chevron', 16)),
      h('span', { class: 'grow' }, h('span', { class: 'ttl' }, title),
        h('span', { class: 'meta' }, item.area ? U.tag(item.area) : null, item.stds.filter((s) => s.code).map((s) => U.tag(s.code, 'code')), item.method ? U.tag(item.method) : null, item.period ? U.tag(item.period) : null,
          item.auto ? U.tag('기준 문장 자동', 'accent') : null)),
      U.switch(item.use !== false, (v) => { item.use = v; store.touch(); }, '생활기록부 초안에 반영'));
    row.appendChild(sum);
    if (!isOpen) return row;

    const upd = (key) => (e) => { item[key] = e.target.value; store.touch(); };
    const body = h('div', { class: 'item-body' },
      h('div', { class: 'grid-2' },
        U.field('평가 요소', h('input', { class: 'inp', value: item.element, placeholder: '예: 세 자리 수의 덧셈과 뺄셈 계산하기', onInput: upd('element'), onChange: () => S.app.refresh() })),
        U.field('영역 또는 단원', h('input', { class: 'inp', value: item.area, placeholder: '예: 수와 연산', onInput: upd('area') }))),
      h('div', { class: 'grid-2' },
        U.field('평가 방법', (() => {
          const id = S.uid('dl');
          return h('div', null, h('input', { class: 'inp', value: item.method, placeholder: '고르거나 직접 입력', list: id, onInput: upd('method') }), h('datalist', { id }, METHODS.map((x) => h('option', { value: x }))));
        })()),
        U.field('평가 시기', h('input', { class: 'inp', value: item.period, placeholder: '예: 4월', onInput: upd('period') }))),
      item.stds.length ? h('div', { class: 'col', style: { gap: '6px' } }, h('div', { class: 'label' }, '성취기준'), item.stds.map((s) => h('div', { class: 'std-line' }, s.code ? U.tag(s.code, 'code') : null, h('span', null, s.text)))) : null,
      h('div', { class: 'col', style: { gap: '8px' } },
        h('div', { class: 'row between' }, h('div', { class: 'label' }, '단계별 기준 문장 · 이 문장이 초안이 됩니다'),
          U.btn('기본 문장으로 되돌리기', { kind: 'plain', small: true, icon: 'undo', onClick: () => { item.levels = R.forItem(item, st.scale); item.auto = true; store.touch(); S.app.refresh(); } })),
        st.scale.labels.map((label, i) => h('div', { class: 'lv-row' },
          h('span', { class: 'lv-name' }, h('i', { style: { '--lv': U.levelColor(i, n) } }), label),
          U.autoGrow(h('textarea', { class: 'ta', rows: 1, value: item.levels[i] || '', 'aria-label': label + ' 기준 문장', onInput: (e) => { item.levels[i] = e.target.value; item.auto = false; store.touch(); } }))))),
      h('div', { class: 'row between' }, h('span', { class: 'tiny muted' }, '기준 문장은 생활기록부 문체(~함, ~음)로 써 두면 그대로 이어집니다.'),
        U.btn('항목 삭제', { kind: 'plain', small: true, icon: 'trash', onClick: async () => {
          if (await U.confirm('평가 항목을 지울까요?', '이 항목에 입력한 평가 값도 함께 지워집니다.', '지우기', true)) { store.removeItem(subject.id, item.id); S.app.refresh(); }
        } })));
    row.appendChild(body);
    return row;
  }

  function subjectCard(subject) {
    const head = h('div', { class: 'subject-head' },
      S.tile('book', 'green', 34),
      h('div', { class: 'grow' }, h('h2', null, subject.name), h('div', { class: 'small muted' }, `평가 항목 ${subject.items.length}개`)),
      U.btn('성취기준에서 추가', { kind: 'soft', small: true, icon: 'list', onClick: () => pickStandards(subject) }),
      U.btn('직접 추가', { small: true, icon: 'plus', onClick: () => { const it = store.addItem(subject.id, {}); open.add(it.id); S.app.refresh(); } }));
    const more = U.btn('더 보기', { kind: 'plain', icon: 'menu', iconOnly: true, onClick: () => U.menu(more, [
      { label: 'AI로 기준 문장 쓰기', icon: 'wand', onClick: () => aiRubric(subject) },
      { label: '과목 이름 바꾸기', icon: 'edit', onClick: () => rename(subject) },
      { label: '과목 삭제', icon: 'trash', danger: true, onClick: async () => {
        if (await U.confirm(`${subject.name} 과목을 지울까요?`, '평가 항목과 입력한 평가 값, 초안이 모두 지워집니다.', '지우기', true)) { store.removeSubject(subject.id); S.app.refresh(); }
      } },
    ]) });
    head.appendChild(more);
    const card = h('section', { class: 'card subject-card' }, head);
    if (!subject.items.length) card.appendChild(h('div', { class: 'item' }, h('p', { class: 'muted small', style: { padding: '14px 18px' } }, '성취기준을 골라 평가 항목을 만들거나 직접 추가하세요.')));
    for (const it of subject.items) card.appendChild(itemRow(subject, it));
    return card;
  }
  function rename(subject) {
    const inp = h('input', { class: 'inp', value: subject.name, 'aria-label': '과목 이름' });
    const save = () => { const t = inp.value.trim(); if (t) { subject.name = t; store.touch(); } m.close(); S.app.refresh(); };
    const m = U.modal({ title: '과목 이름 바꾸기', body: inp, foot: [U.btn('저장', { kind: 'primary', onClick: save })] });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  }

  S.views.assess = {
    head: () => ({ eyebrow: `${S.rules.level(store.state.meta.school).name} · ${store.is2015() ? '2015' : '2022'} 개정 교육과정`, title: '평가 설정', lead: store.state.meta.school === 'elem' ? '과목마다 성취기준에 따른 평가 항목과 단계별 기준 문장을 정합니다.' : '맡은 과목의 성취기준별 평가 항목과 성취도(A~E 등) 단계 기준을 정합니다. 여러 반을 맡으셨다면 한 번만 정하고 새 반에 그대로 가져가세요.', acts: [U.btn('과목 추가', { kind: 'primary', icon: 'plus', onClick: addSubjectDialog })] }),
    render(el) {
      const st = store.state;
      const stack = h('div', { class: 'stack lg' });
      if (S.app.flash && st.subjects.length) {
        // 평가계획서를 막 적용했다: 다음 할 일 두 가지
        const f = S.app.flash;
        S.app.flash = null;
        const askAi = !st.meta.aiAsked && !S.ai.connected();
        stack.appendChild(h('div', { class: 'notice info next' }, S.icon('check', 17),
          h('div', { class: 'grow' }, h('b', null, `평가 항목 ${f.items}개를 채웠습니다. `), askAi ? '평가를 시작하기 전에 AI를 연결할 수 있습니다. 건너뛰어도 기준 문장으로 초안이 만들어집니다.' : '수준을 입력한 뒤 초안을 만들거나, 지금 바로 전체 학생 초안을 만들어 볼 수 있습니다.'),
          h('div', { class: 'row tight' },
            askAi ? U.btn('AI 연결', { small: true, kind: 'primary', icon: 'wand', onClick: () => S.app.go('ai') }) : null,
            U.btn('평가 입력', { small: true, icon: 'chart', onClick: () => S.app.go('grade') }),
            U.btn('전체 학생 초안 바로 만들기', { small: true, kind: askAi ? '' : 'primary', icon: 'bolt', onClick: () => { S.app.go('subject'); S.makeAllSubjectDrafts(false); } }))));
      }
      stack.appendChild(scaleCard());
      if (!st.subjects.length) {
        stack.appendChild(h('section', { class: 'card' }, U.empty('book', 'green', '과목을 추가해 시작하세요', '성취기준을 골라 평가 항목을 만들거나, 시작 화면에서 평가계획서를 올려 한 번에 채울 수 있습니다.',
          h('div', { class: 'row', style: { 'justify-content': 'center' } }, U.btn('과목 추가', { kind: 'primary', icon: 'plus', onClick: addSubjectDialog }), U.btn('평가계획서 올리기', { icon: 'upload', onClick: () => S.app.go('start') })))));
      }
      for (const s of st.subjects) stack.appendChild(subjectCard(s));
      if (st.subjects.length) {
        // 다음 단계는 AI 연결(평가를 시작하기 전). 이미 거쳤거나 연결했다면 바로 평가 입력
        const toAi = S.rules.views(st.meta.school, st.meta.role).includes('ai');
        stack.appendChild(h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, U.btn(toAi ? '다음: AI 연결' : st.meta.school === 'elem' ? '다음: 평가 입력' : '다음: 성취도 입력', { kind: 'soft', icon: 'chevron', onClick: () => S.app.go(toAi ? 'ai' : 'grade') })));
      }
      el.appendChild(stack);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
