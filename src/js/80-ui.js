/* 화면 공통: 틀, 길잡이, 창, 알림, 자주 쓰는 부품 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = (S.ui = {});
  const doc = root.document;

  // 학교급·담당 역할에 따라 길잡이 순서와 이름이 달라진다
  const BASE = {
    start: { name: '시작', sub: '학급과 평가계획서', icon: 'home', tone: 'blue' },
    assess: { name: '평가 설정', sub: '성취기준과 단계별 기준', icon: 'sliders', tone: 'indigo' },
    ai: { name: 'AI 연결', sub: '선택 · 제미나이·클로드·챗GPT', icon: 'wand', tone: 'purple' },
    data: { name: '학생 자료', sub: '엑셀·CSV·PDF 한꺼번에', icon: 'table', tone: 'teal' },
    grade: { name: '평가 입력', sub: '그래프로 수준 정하기', icon: 'chart', tone: 'teal' },
    subject: { name: '교과', sub: '성취수준 및 특기사항', icon: 'book', tone: 'green' },
    activity: { name: '창체', sub: '자율·동아리·진로·봉사', icon: 'sparkle', tone: 'orange' },
    behavior: { name: '행발', sub: '행동특성 및 종합의견', icon: 'heart', tone: 'pink' },
    check: { name: '점검', sub: '글자 수·금지어·유사도', icon: 'shield', tone: 'teal' },
    export: { name: '내보내기', sub: '표·엑셀·나이스 옮기기', icon: 'share', tone: 'gray' },
    kstart: { name: '시작', sub: '우리 반 설정', icon: 'home', tone: 'blue' },
    iep: { name: '개별화교육', sub: 'IEP 목표·평가 → 생기부', icon: 'list', tone: 'indigo' },
  };
  U.views = () => {
    const m = S.store.state.meta;
    const L = S.rules.level(m.school);
    const ids = S.rules.views(m.school, m.role);
    return ids.map((id) => {
      const v = Object.assign({ id }, BASE[id]);
      if (id === 'start') v.sub = m.school === 'elem' ? '학급과 평가계획서' : m.role === 'homeroom' ? '우리 반 설정' : '반·과목과 평가계획서';
      if (id === 'ai') v.sub = S.ai.connected() ? S.ai.label() : '선택 · 건너뛰어도 됩니다';
      if (id === 'grade' && m.school !== 'elem') { v.name = '성취도 입력'; v.sub = '평가 결과로 수준 정하기'; }
      if (id === 'subject') { v.name = L.subjNav; v.sub = L.subjSub; }
      if (id === 'activity') v.sub = m.school === 'elem' ? '자율·자치·동아리(통합)·진로' : m.freeSem ? '영역별 500자 · 자유학기' : '자율·자치·동아리·진로 500자';
      if (id === 'behavior') { v.name = L.behNav; v.sub = m.school === 'kinder' ? '유아발달상황 500자' : m.school === 'elem' || (m.school === 'special' && m.course === 'elem') ? '행동특성 및 종합의견' : '행동특성 및 종합의견 300자'; }
      if (id === 'kstart') v.sub = m.school === 'kinder' ? '원아 수·학급연령' : '과정·학생 수';
      return v;
    });
  };
  Object.defineProperty(U, 'VIEWS', { get: () => U.views() });
  S.views = {};

  // ── 단추·부품 ───────────────────────────────────────────────────────
  U.btn = (label, opts) => {
    const o = opts || {};
    const cls = ['btn', o.kind || '', o.small ? 'small' : '', o.iconOnly ? 'icon' : ''].filter(Boolean).join(' ');
    return h('button', { type: 'button', class: cls, onClick: o.onClick, disabled: o.disabled, title: o.title, 'aria-label': o.iconOnly ? label : null },
      o.icon ? S.icon(o.icon, o.small ? 15 : 17) : null, o.iconOnly ? null : label);
  };
  U.seg = (options, value, onChange, label) => {
    const el = h('div', { class: 'seg', role: 'group', 'aria-label': label });
    const paint = (v) => { for (const b of el.children) b.setAttribute('aria-pressed', String(b.dataset.v === String(v))); };
    for (const o of options) {
      el.appendChild(h('button', { type: 'button', dataset: { v: String(o.value) }, onClick: () => { paint(o.value); onChange(o.value); } }, o.label));
    }
    paint(value);
    el.set = paint;
    return el;
  };
  U.field = (label, control, hint) => h('div', { class: 'field' }, h('label', null, label), control, hint ? h('div', { class: 'tiny muted' }, hint) : null);
  U.tag = (text, kind) => h('span', { class: 'tag ' + (kind || '') }, text);
  U.notice = (kind, icon, ...kids) => h('div', { class: 'notice ' + (kind || '') }, S.icon(icon || 'info', 17), h('div', { class: 'grow' }, kids));
  U.empty = (icon, tone, title, desc, action) => h('div', { class: 'empty' }, S.tile(icon, tone, 52), h('h3', null, title), desc ? h('p', null, desc) : null, action || null);
  U.switch = (on, onChange, label) => {
    const el = h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(!!on), 'aria-label': label, onClick: (e) => {
      e.stopPropagation();
      const next = el.getAttribute('aria-checked') !== 'true';
      el.setAttribute('aria-checked', String(next));
      onChange(next);
    } });
    return el;
  };

  // 단계 색: 단계 수에 맞춰 파랑→주황 띠에서 고른다
  const PAL = { 1: [1], 2: [1, 5], 3: [1, 3, 5], 4: [1, 2, 3, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 3, 4, 5] };
  U.levelColor = (i, n) => {
    const p = PAL[Math.min(6, Math.max(1, n))];
    return `var(--lv${p[Math.min(p.length - 1, i)]})`;
  };
  U.levelDots = (labels) => h('div', { class: 'lvdots' }, labels.map((l, i) => h('span', { class: 'lvdot' }, h('i', { style: { '--lv': U.levelColor(i, labels.length) } }), l)));

  // 글자 수 표시: 한글 기준 글자 수와 NEIS 바이트
  U.counter = (kind) => {
    const el = h('span', { class: 'count' });
    el.update = (text) => {
      const chars = S.ko.chars(text);
      const bytes = S.ko.bytes(text);
      const limit = S.store.limit(kind);
      el.textContent = limit ? `${bytes} / ${limit * 3}바이트 · ${chars}자` : `${bytes}바이트 · ${chars}자`;
      el.classList.toggle('over', !!limit && bytes > limit * 3);
    };
    return el;
  };
  U.lintBox = (where) => {
    const el = h('div', { class: 'lint' });
    el.update = (text) => {
      S.clear(el);
      for (const w of S.ko.lint(text, where).slice(0, 4)) el.appendChild(h('div', null, S.icon('alert', 13), h('span', null, (w.word ? `'${w.word}' · ` : '') + w.msg)));
    };
    return el;
  };
  U.autoGrow = (ta) => {
    const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(520, ta.scrollHeight + 2) + 'px'; };
    ta.addEventListener('input', fit);
    root.requestAnimationFrame(fit);
    ta.fit = fit;
    return ta;
  };

  // ── 알림 ────────────────────────────────────────────────────────────
  let toastBox = null;
  U.toast = (msg, kind) => {
    if (!toastBox) { toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' }); doc.body.appendChild(toastBox); }
    const t = h('div', { class: 'toast ' + (kind || '') }, msg);
    toastBox.appendChild(t);
    setTimeout(() => t.remove(), kind === 'bad' ? 5200 : 2400);
  };
  U.fail = (e) => {
    if (e && e.aborted) { U.toast('작업을 멈췄습니다.'); return; }
    if (e && e.detail && root.console) root.console.warn('[AI]', e.status || '', e.detail);
    // 할 일이 따로 있는 문제(크레딧, 한도, 키)는 잠깐 뜨는 알림 대신 읽고 누를 수 있는 창으로 보인다
    if (e && e.hint) { U.aiTrouble(e); return; }
    U.toast((e && e.message) || '문제가 생겼습니다.', 'bad');
  };
  // AI 오류를 이유, 할 일, 바로 가기와 함께 보인다
  U.trouble = (e) => h('div', { class: 'trouble' },
    h('b', { class: 'trouble-msg' }, e.message),
    e.hint ? h('p', null, e.hint) : null,
    e.links && e.links.length ? h('div', { class: 'acts' }, e.links.map((l) => U.link(l.label, l.url, { small: true }))) : null,
    e.detail ? h('details', { class: 'tiny' }, h('summary', null, '서비스가 보낸 설명 보기'), h('code', { class: 'trouble-raw' }, [e.status, e.code, e.detail].filter(Boolean).join(' · '))) : null);
  U.aiTrouble = (e) => {
    const m = U.modal({
      title: 'AI가 멈췄습니다', icon: 'alert', tone: 'orange', lead: S.ai.label() || '',
      body: [U.trouble(e), e.stat && e.stat.done ? U.notice('', 'info', `그때까지 받은 글 ${e.stat.done}개는 그대로 들어가 있습니다.`) : null],
      foot: [S.app.view === 'ai' ? null : U.btn('AI 연결 열기', { icon: 'wand', onClick: () => { m.close(); S.app.go('ai'); } }), h('span', { class: 'grow' }), U.btn('닫기', { kind: 'primary', onClick: () => m.close() })],
    });
    return m;
  };
  // 진행 창에 기다리는 까닭을 알린다
  U.waitNote = (prog) => (sec, e) => prog.note(e && e.kind === 'busy' ? `AI 서비스가 바빠 ${sec}초 뒤에 다시 보냅니다.` : `요청 한도에 걸려 ${sec}초 기다립니다. 창을 닫지 말고 기다려 주세요.`);

  // ── 창 ─────────────────────────────────────────────────────────────
  U.modal = ({ title, lead, body, foot, wide, icon, tone, onClose }) => {
    const back = h('div', { class: 'modal-back' });
    const close = () => { back.remove(); doc.removeEventListener('keydown', onKey); if (onClose) onClose(); };
    // 창이 겹쳐 있을 때는 맨 위 창만 Esc로 닫는다
    const onKey = (e) => { if (e.key === 'Escape' && back === Array.from(doc.querySelectorAll('.modal-back')).pop()) { e.stopImmediatePropagation(); close(); } };
    const box = h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal-head' }, icon ? S.tile(icon, tone, 38) : null, h('div', { class: 'grow' }, h('h2', null, title), lead ? h('p', null, lead) : null),
        U.btn('닫기', { kind: 'plain', icon: 'x', iconOnly: true, onClick: close })),
      h('div', { class: 'modal-body' }, body),
      foot ? h('div', { class: 'modal-foot' }, foot) : null);
    back.appendChild(box);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    doc.addEventListener('keydown', onKey);
    doc.body.appendChild(back);
    const first = box.querySelector('input, textarea, select, .modal-body button');
    if (first) setTimeout(() => first.focus(), 30);
    return { close, box, body: box.querySelector('.modal-body'), foot: box.querySelector('.modal-foot') };
  };
  // 확인 창(브라우저 기본 창은 일부 환경에서 뜨지 않아 직접 만든다)
  U.confirm = (title, message, okLabel, danger) => new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const m = U.modal({
      title, body: h('p', { class: 'muted' }, message), onClose: () => finish(false),
      foot: [U.btn('취소', { onClick: () => { m.close(); } }), U.btn(okLabel || '확인', { kind: danger ? 'danger' : 'primary', onClick: () => { finish(true); m.close(); } })],
    });
  });
  // 진행 창: AI 작업처럼 시간이 걸리는 일
  U.progress = (title, onCancel) => {
    const bar = h('i', { style: { width: '0%' } });
    const label = h('div', { class: 'small muted' }, '준비하고 있습니다.');
    const m = U.modal({
      title, icon: 'wand', tone: 'purple',
      body: [h('div', { class: 'row' }, h('div', { class: 'spin' }), label), h('div', { class: 'bar' }, bar)],
      foot: [U.btn('멈추기', { icon: 'stop', onClick: () => { if (onCancel) onCancel(); } })],
      onClose: () => { if (onCancel) onCancel(); },
    });
    return {
      set(done, total, text) { bar.style.width = (total ? Math.round((done / total) * 100) : 0) + '%'; label.textContent = text || `${total}묶음 가운데 ${Math.min(done + 1, total)}번째를 처리하고 있습니다.`; },
      // 창을 닫지 않고 끝난 결과를 보여 준다(오래 걸린 일은 결과를 읽을 시간을 준다)
      done(text, title) { bar.style.width = '100%'; label.textContent = text; if (title) m.box.querySelector('.modal-head h2').textContent = title; const sp = m.box.querySelector('.spin'); if (sp) sp.remove(); S.clear(m.foot); m.foot.appendChild(U.btn('닫기', { kind: 'primary', onClick: () => m.close() })); },
      note(text) { label.textContent = text; },
      close: m.close,
    };
  };
  U.menu = (anchor, items) => {
    const old = doc.querySelector('.menu');
    if (old) old.remove();
    const r = anchor.getBoundingClientRect();
    const el = h('div', { class: 'menu', role: 'menu' });
    const close = () => { el.remove(); doc.removeEventListener('mousedown', away, true); };
    const away = (e) => { if (!el.contains(e.target)) close(); };
    for (const it of items) {
      if (!it) continue;
      el.appendChild(h('button', { type: 'button', role: 'menuitem', class: it.danger ? 'danger' : '', onClick: () => { close(); it.onClick(); } }, it.icon ? S.icon(it.icon, 16) : null, it.label));
    }
    doc.body.appendChild(el);
    const top = r.bottom + root.scrollY + 6;
    const left = Math.max(8, Math.min(r.right + root.scrollX - el.offsetWidth, root.innerWidth + root.scrollX - el.offsetWidth - 8));
    el.style.top = top + 'px';
    el.style.left = left + 'px';
    setTimeout(() => doc.addEventListener('mousedown', away, true), 0);
  };

  // 학생 번호 목록(왼쪽)
  U.studentGrid = ({ current, selected, status, onPick }) => {
    const grid = h('div', { class: 'stu-grid', role: 'group', 'aria-label': '학생 번호' });
    for (const no of S.store.students()) {
      const st = status ? status(no) : '';
      const on = selected ? selected.has(no) : no === current;
      grid.appendChild(h('button', { type: 'button', class: 'stu ' + (st || ''), 'aria-pressed': String(on), 'aria-label': no + '번', dataset: { no: String(no) }, onClick: (e) => onPick(no, e) }, String(no), h('i', { class: 'st' })));
    }
    return grid;
  };

  // ── 틀 ─────────────────────────────────────────────────────────────
  const app = (S.app = { view: 'start' });
  let navEl, bodyEl, headEl, aiBtn, saveNote;

  let appEl, levelBtn;
  const paintNav = () => {
    S.clear(navEl);
    for (const v of U.views()) {
      navEl.appendChild(h('button', { type: 'button', class: 'nav-item', dataset: { v: v.id }, onClick: () => app.go(v.id) },
        S.tile(v.icon, v.tone, 32), h('span', { class: 'grow' }, h('span', { class: 'nm' }, v.name), h('span', { class: 'sb' }, v.sub))));
    }
    const m = S.store.state.meta;
    const L = S.rules.level(m.school);
    appEl.dataset.level = m.school;
    doc.body.dataset.level = m.school;
    S.clear(levelBtn);
    S.add(levelBtn, S.tile(L.icon, L.tone, 30), h('span', { class: 'grow' }, h('b', null, `${L.name} ${S.rules.gradeText(m)}${m.klass ? ' ' + m.klass + '반' : ''}`),
      h('small', null, (m.tag ? m.tag + ' · ' : '') + (L.roles ? S.rules.ROLES.find((r) => r.id === m.role).name : '담임') + (m.freeSem ? ' · 자유학기' : ''))), S.icon('swap', 16));
  };
  app.paintNav = paintNav;
  app.mount = (rootEl) => {
    navEl = h('nav', { class: 'nav', 'aria-label': '작업 단계' });
    levelBtn = h('button', { type: 'button', class: 'level-btn', title: '학교급·반 바꾸기', onClick: () => U.classMenu(levelBtn) });
    aiBtn = h('button', { type: 'button', class: 'pill-btn', onClick: () => app.go('ai') }, h('i', { class: 'dot' }), h('span', { class: 't grow' }, 'AI 연결'));
    saveNote = h('div', { class: 'save-note' }, S.icon('lock', 13), h('span', null, '이 브라우저에만 저장'));
    headEl = h('header', { class: 'view-head' });
    bodyEl = h('div', { class: 'view-body' });
    appEl = h('div', { class: 'app' },
      h('aside', { class: 'side' },
        h('div', { class: 'brand' }, S.tile('doc', 'blue', 36), h('div', null, h('b', null, '생기부 초안'), h('small', null, '스튜디오 · 2026 기재요령'))),
        levelBtn,
        navEl,
        h('div', { class: 'side-foot' }, aiBtn, saveNote)),
      h('main', { class: 'main' }, h('div', { class: 'wrap' }, headEl, bodyEl)));
    S.add(rootEl, appEl);
    paintNav();
    root.addEventListener('hashchange', () => app.show(routeId()));
    S.ai.onChange(app.paintAi);
    S.store.onSave(() => { saveNote.lastChild.textContent = S.store.persistent ? '이 브라우저에만 저장' : '저장소가 막혀 있어 창을 닫으면 사라집니다'; });
    app.paintAi();
    app.show(routeId());
  };
  const routeId = () => {
    const id = (root.location.hash || '').replace(/^#/, '');
    return S.views[id] ? id : 'start';
  };
  const markCurrent = () => {
    for (const b of navEl.children) { if (b.dataset.v === app.view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  };
  app.go = (id) => {
    if (routeId() === id) { app.show(id); return; }
    try { root.location.hash = id; } catch (e) { app.show(id); }
    if (routeId() !== id) app.show(id);
  };
  app.show = (id) => {
    // 학교급을 고르기 전에는 입장 화면만 보인다
    if (!S.store.state.meta.level) id = 'gate';
    else {
      const list = S.rules.views(S.store.state.meta.school, S.store.state.meta.role);
      if (id === 'gate') { if (!app.gateOpen) id = list[0]; } else if (!list.includes(id)) id = list[0]; // 그 학교급에 없는 화면이면 첫 화면으로
    }
    app.view = id;
    appEl.classList.toggle('gated', id === 'gate');
    paintNav();
    markCurrent();
    const cur = navEl.querySelector('[aria-current="page"]');
    if (cur && cur.scrollIntoView && root.innerWidth <= 900) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
    app.render();
    root.scrollTo(0, 0);
  };
  app.render = () => {
    const v = S.views[app.view];
    S.clear(headEl);
    S.clear(bodyEl);
    const meta = v.head ? v.head() : {};
    if (meta.title) S.add(headEl, h('div', { class: 'grow' }, meta.eyebrow ? h('div', { class: 'eyebrow' }, meta.eyebrow) : null, h('h1', null, meta.title), meta.lead ? h('p', null, meta.lead) : null), meta.acts ? h('div', { class: 'acts' }, meta.acts) : null);
    headEl.hidden = !meta.title;
    v.render(bodyEl);
  };
  // 화면을 다시 그리되 보던 위치는 지킨다
  app.refresh = () => { const y = root.scrollY; app.render(); root.scrollTo(0, y); };
  app.paintAi = () => {
    if (!aiBtn) return;
    const on = S.ai.connected();
    const bad = on ? S.ai.trouble() : null;
    aiBtn.classList.toggle('on', on);
    aiBtn.classList.toggle('warn', !!bad);
    aiBtn.querySelector('.t').textContent = on ? S.ai.label() : 'AI 연결';
    aiBtn.title = bad ? 'AI 연결에 문제가 있습니다: ' + bad.message : on ? 'AI 연결됨: ' + S.ai.label() : 'AI를 연결하면 문장을 다듬을 수 있습니다';
    if (navEl && S.store.state.meta.level) { paintNav(); markCurrent(); } // 길잡이의 'AI 연결' 줄에 지금 연결을 보인다
  };

  // AI가 필요한 일을 하기 전에 연결을 확인
  U.needAi = () => {
    if (S.ai.connected()) return true;
    U.aiModal('문장을 다듬으려면 먼저 AI를 연결해 주세요.');
    return false;
  };
  // 한도에 걸려 다른 연결로 넘어갈 때 알린다
  S.ai.onSwitch = (e) => {
    const name = (id) => { const p = S.ai.provider(id); return p ? p.name.replace(/ \(.*\)$/, '') : id; };
    const why = e.kind === 'billing' ? '크레딧이 없어' : e.kind === 'auth' || e.kind === 'model' || e.kind === 'tier' ? '쓸 수 없어' : e.kind === 'busy' ? '응답하지 않아' : '한도에 걸려';
    U.toast(`${name(e.from)}이(가) ${why} ${name(e.to)}(으)로 이어서 합니다.`);
  };
})(typeof window !== 'undefined' ? window : globalThis);
