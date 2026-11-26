/* 평가 입력: 막대를 끌어 수준을 정하는 그래프 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;

  // columns: [{ key, label, title }] · get(key) → 단계 번호(0이 가장 높음) 또는 null · set(key, 단계|null)
  U.levelChart = ({ columns, labels, get, set, onDone, width }) => {
    const n = labels.length;
    const AX = 78;
    const TOP = 10;
    const BAND = n >= 5 ? 34 : 42;
    const ZONE = 24;
    const NUM = 24;
    const cols = columns.length;
    const colW = S.clamp(Math.floor(((width || 720) - AX - 12) / Math.max(1, cols)), 28, 64);
    const W = AX + cols * colW + 12;
    const H = TOP + n * BAND + ZONE + NUM;
    const base = TOP + n * BAND;
    const yOf = (lv) => TOP + lv * BAND + BAND / 2;
    const xOf = (i) => AX + i * colW + colW / 2;
    const bw = Math.min(20, Math.max(10, colW * 0.46));

    const svg = h('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'group', 'aria-label': '수준 그래프' });
    for (let i = 0; i < n; i += 1) {
      svg.appendChild(h('rect', { class: 'band' + (i % 2 ? ' alt' : ''), x: AX, y: TOP + i * BAND, width: cols * colW, height: BAND }));
      svg.appendChild(h('text', { class: 'axis', x: AX - 10, y: yOf(i) + 4, 'text-anchor': 'end' }, labels[i]));
    }
    svg.appendChild(h('line', { class: 'grid', x1: AX, y1: base, x2: AX + cols * colW, y2: base }));
    svg.appendChild(h('text', { class: 'zone', x: AX - 10, y: base + 15, 'text-anchor': 'end' }, '미평가'));
    const trace = h('path', { class: 'trace', d: '' });
    svg.appendChild(trace);

    const parts = columns.map((c, i) => {
      const x = xOf(i);
      const bar = h('rect', { class: 'stem', x: x - bw / 2, width: bw, rx: Math.min(6, bw / 2), y: base, height: 0 });
      const dot = h('circle', { class: 'dot', cx: x, cy: base + 11, r: 5.5 });
      const tip = h('title', null, '');
      const g = h('g', { class: 'col', tabindex: 0, role: 'slider', 'aria-label': c.title || c.label, 'aria-valuemin': 1, 'aria-valuemax': n },
        tip, h('rect', { class: 'focus', x: x - colW / 2 + 2, y: TOP + 1, width: colW - 4, height: n * BAND + ZONE - 4, rx: 8 }), bar, dot,
        h('text', { class: 'num', x, y: H - 7, 'text-anchor': 'middle' }, c.label));
      g.addEventListener('keydown', (e) => onKey(e, i));
      svg.appendChild(g);
      return { g, bar, dot, tip };
    });

    const paint = (i) => {
      const lv = get(columns[i].key);
      const p = parts[i];
      if (lv == null) {
        p.bar.setAttribute('y', base);
        p.bar.setAttribute('height', 0);
        p.dot.setAttribute('cy', base + 11);
        p.dot.setAttribute('class', 'dot none');
        p.dot.removeAttribute('style');
        p.tip.textContent = `${columns[i].title || columns[i].label}: 미평가`;
        p.g.setAttribute('aria-valuetext', '미평가');
      } else {
        const color = U.levelColor(lv, n);
        const y = yOf(lv);
        p.bar.setAttribute('y', y);
        p.bar.setAttribute('height', base - y);
        p.bar.style.fill = color;
        p.bar.style.opacity = '.32';
        p.dot.setAttribute('cy', y);
        p.dot.setAttribute('class', 'dot');
        p.dot.style.fill = color;
        p.tip.textContent = `${columns[i].title || columns[i].label}: ${labels[lv]}`;
        p.g.setAttribute('aria-valuetext', labels[lv]);
        p.g.setAttribute('aria-valuenow', lv + 1);
      }
    };
    const paintTrace = () => {
      let d = '';
      let pen = false;
      columns.forEach((c, i) => {
        const lv = get(c.key);
        if (lv == null) { pen = false; return; }
        d += `${pen ? 'L' : 'M'}${xOf(i)} ${yOf(lv)}`;
        pen = true;
      });
      trace.setAttribute('d', d);
    };
    const apply = (i, lv) => {
      if (i < 0 || i >= cols) return;
      if (get(columns[i].key) === lv) return;
      set(columns[i].key, lv);
      paint(i);
    };
    const paintAll = () => { for (let i = 0; i < cols; i += 1) paint(i); paintTrace(); };

    // 끌기: 세로 위치 → 단계, 가로로 쓸면 지나간 칸을 이어서 채운다
    let drag = null;
    const where = (e) => {
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) * W) / r.width;
      const y = ((e.clientY - r.top) * H) / r.height;
      return { col: Math.floor((x - AX) / colW), y };
    };
    const lvAt = (y) => (y > base + 4 ? null : S.clamp(Math.floor((y - TOP) / BAND), 0, n - 1));
    const stroke = (e) => {
      const p = where(e);
      const col = S.clamp(p.col, 0, cols - 1);
      if (drag.col != null && Math.abs(col - drag.col) > 1) {
        const step = col > drag.col ? 1 : -1;
        for (let c = drag.col + step; c !== col; c += step) {
          const t = (c - drag.col) / (col - drag.col);
          apply(c, lvAt(drag.y + (p.y - drag.y) * t));
        }
      }
      apply(col, lvAt(p.y));
      drag.col = col;
      drag.y = p.y;
      paintTrace();
    };
    svg.addEventListener('pointerdown', (e) => {
      const p = where(e);
      if (p.col < 0 || p.col >= cols) return;
      e.preventDefault();
      drag = { col: null, y: p.y };
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* 일부 브라우저 */ }
      parts[p.col].g.focus({ preventScroll: true });
      stroke(e);
    });
    svg.addEventListener('pointermove', (e) => { if (drag) stroke(e); });
    const end = () => { if (drag) { drag = null; if (onDone) onDone(); } };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);

    function onKey(e, i) {
      const lv = get(columns[i].key);
      let next;
      if (e.key === 'ArrowUp') next = lv == null ? n - 1 : Math.max(0, lv - 1);
      else if (e.key === 'ArrowDown') next = lv == null ? null : lv + 1 > n - 1 ? null : lv + 1;
      else if (e.key === 'Delete' || e.key === 'Backspace') next = null;
      else if (/^[1-9]$/.test(e.key) && +e.key <= n) next = +e.key - 1;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const j = i + (e.key === 'ArrowRight' ? 1 : -1);
        if (parts[j]) parts[j].g.focus();
        e.preventDefault();
        return;
      } else return;
      e.preventDefault();
      apply(i, next);
      paintTrace();
      if (onDone) onDone();
    }

    paintAll();
    const el = h('div', { class: 'chart' }, svg);
    el.repaint = paintAll;
    return el;
  };

  // 단계별 인원
  const distribution = (keys, get, labels) => {
    const el = h('div', { class: 'dist' });
    el.update = () => {
      S.clear(el);
      const counts = labels.map(() => 0);
      let none = 0;
      for (const k of keys) { const v = get(k); if (v == null) none += 1; else counts[v] += 1; }
      labels.forEach((l, i) => el.appendChild(h('span', { class: 'lvdot' }, h('i', { style: { '--lv': U.levelColor(i, labels.length) } }), `${l} ${counts[i]}`)));
      if (none) el.appendChild(h('span', { class: 'lvdot' }, h('i', null), `미평가 ${none}`));
    };
    el.update();
    return el;
  };

  function byItem(subject, width) {
    const st = store.state;
    const labels = st.scale.labels;
    const nos = store.students();
    const stack = h('div', { class: 'stack' });
    const items = subject.items.filter((i) => i.use !== false);
    for (const item of items) {
      const get = (no) => store.levelOf(item.id, no);
      const dist = distribution(nos, get, labels);
      const chart = U.levelChart({
        columns: nos.map((no) => ({ key: no, label: String(no), title: no + '번' })), labels, get, width,
        set: (no, lv) => { store.setGrade(item.id, no, lv); store.markStale(subject.id, no); },
        onDone: () => dist.update(),
      });
      // 빈칸 채우기: 대부분의 학생에게 해당하는 수준을 한 번에 넣고, 다른 학생만 막대를 끌어 고친다
      const fillBlank = (lv) => {
        let n = 0;
        for (const no of nos) if (get(no) == null) { store.setGrade(item.id, no, lv); store.markStale(subject.id, no); n += 1; }
        chart.repaint();
        dist.update();
        U.toast(n ? `빈칸 ${n}명을 '${labels[lv]}'으로 채웠습니다.` : '채울 빈칸이 없습니다.');
      };
      const fill = h('div', { class: 'quick' }, h('span', { class: 'label' }, '빈칸 채우기'),
        labels.map((l, i) => h('button', { type: 'button', class: 'qbtn', title: `아직 평가하지 않은 학생을 모두 '${l}'으로 채웁니다`, onClick: () => fillBlank(i) }, h('i', { style: { '--lv': U.levelColor(i, labels.length) } }), l)),
        U.btn('지우기', { kind: 'plain', small: true, icon: 'x', title: '이 항목의 평가 값을 모두 지웁니다', onClick: async () => {
          if (!(await U.confirm('이 항목의 평가 값을 모두 지울까요?', '전체 학생의 수준이 지워져 미평가로 돌아갑니다.', '지우기', true))) return;
          for (const no of nos) { store.setGrade(item.id, no, null); store.markStale(subject.id, no); }
          chart.repaint();
          dist.update();
        } }));
      stack.appendChild(h('section', { class: 'card item-card' },
        h('div', { class: 'row between', style: { 'margin-bottom': '12px' } },
          h('div', { class: 'grow' }, h('h3', null, item.element || (item.stds[0] && item.stds[0].text) || '평가 항목'),
            h('div', { class: 'row tight', style: { 'margin-top': '5px' } }, item.area ? U.tag(item.area) : null, item.stds.filter((s) => s.code).map((s) => U.tag(s.code, 'code')), item.method ? U.tag(item.method) : null)),
          fill),
        chart, h('div', { style: { 'margin-top': '10px' } }, dist)));
    }
    if (!items.length) stack.appendChild(h('section', { class: 'card' }, U.empty('sliders', 'indigo', '평가 항목이 없습니다', '평가 설정에서 이 과목의 평가 항목을 만들어 주세요.', U.btn('평가 설정으로', { kind: 'primary', onClick: () => S.app.go('assess') }))));
    return stack;
  }

  function byStudent(subject, width) {
    const st = store.state;
    const labels = st.scale.labels;
    const no = st.ui.student;
    const items = subject.items.filter((i) => i.use !== false);
    const status = (k) => {
      const s = S.engine.subjectStatus(subject, k);
      return s.done === 0 ? '' : s.done >= s.total ? 'done' : 'has';
    };
    const legend = h('ol', { class: 'legend-list' });
    const paintLegend = () => {
      S.clear(legend);
      items.forEach((it, i) => {
        const lv = store.levelOf(it.id, no);
        legend.appendChild(h('li', null, h('span', { class: 'n' }, String(i + 1)), h('span', { class: 'grow' }, it.element || (it.stds[0] && it.stds[0].text) || '평가 항목'),
          lv == null ? U.tag('미평가') : h('span', { class: 'lvdot' }, h('i', { style: { '--lv': U.levelColor(lv, labels.length) } }), labels[lv])));
      });
    };
    paintLegend();
    const chart = U.levelChart({
      columns: items.map((it, i) => ({ key: it.id, label: String(i + 1), title: it.element || '평가 항목 ' + (i + 1) })), labels, width: Math.min(width - 232, 620),
      get: (id) => store.levelOf(id, no),
      set: (id, lv) => { store.setGrade(id, no, lv); store.markStale(subject.id, no); },
      onDone: () => { paintLegend(); const b = pane.querySelector(`.stu[data-no="${no}"]`); if (b) b.className = 'stu ' + status(no); },
    });
    const notes = (st.notes[subject.id] = st.notes[subject.id] || {});
    const memo = U.autoGrow(h('textarea', { class: 'ta', rows: 2, value: notes[no] || '', placeholder: '수업에서 관찰한 특기할 만한 점이 있으면 적어 두세요. 초안 끝에 이어집니다. (이름은 쓰지 않습니다)', 'aria-label': '교사 메모',
      onInput: (e) => { notes[no] = e.target.value; store.markStale(subject.id, no); store.touch(); } }));
    const pane = h('div', { class: 'stu-pane' }, h('div', { class: 'label' }, '학생 번호'),
      U.studentGrid({ current: no, status, onPick: (k) => { st.ui.student = k; store.touch(); S.app.refresh(); } }));
    return h('div', { class: 'split' }, pane,
      h('section', { class: 'card' },
        h('div', { class: 'row between', style: { 'margin-bottom': '12px' } }, h('h3', { style: { 'font-size': '18px' } }, `${no}번 · ${subject.name}`),
          h('div', { class: 'row tight' }, U.btn('이전', { small: true, onClick: () => move(-1) }), U.btn('다음', { small: true, onClick: () => move(1) }))),
        items.length ? chart : U.empty('sliders', 'indigo', '평가 항목이 없습니다', '평가 설정에서 평가 항목을 만들어 주세요.'),
        h('div', { style: { margin: '14px 0' } }, legend),
        U.field('교사 메모(선택)', memo)));
    function move(d) {
      const c = st.meta.count;
      st.ui.student = ((no - 1 + d + c) % c) + 1;
      store.touch();
      S.app.refresh();
    }
  }

  // 여러 항목·여러 과목의 빈칸을 한 번에 채우는 창
  function bulkFill() {
    const st = store.state;
    const labels = st.scale.labels;
    const subject = store.currentSubject();
    let scope = 'subject';
    let lv = store.defaultFill();
    const cells = () => {
      const out = [];
      for (const s of scope === 'all' ? st.subjects : [subject]) for (const it of s.items) {
        if (it.use === false) continue;
        for (const no of store.students()) if (store.levelOf(it.id, no) == null) out.push([s.id, it.id, no]);
      }
      return out;
    };
    const info = h('p', { class: 'small muted' });
    const paint = () => { const n = cells().length; info.textContent = n ? `아직 평가하지 않은 ${n}칸을 '${labels[lv]}'으로 채웁니다. 이미 입력한 값은 바뀌지 않습니다.` : '채울 빈칸이 없습니다.'; };
    const m = U.modal({
      title: '빈칸 한꺼번에 채우기', icon: 'chart', tone: 'teal', lead: '대부분의 학생에게 해당하는 수준으로 먼저 채우고, 다른 학생만 막대를 끌어 고치면 빠릅니다.',
      body: [
        U.field('범위', U.seg([{ value: 'subject', label: `${subject.name}만` }, { value: 'all', label: '모든 과목' }], scope, (v) => { scope = v; paint(); }, '범위')),
        U.field('채울 수준', U.seg(labels.map((l, i) => ({ value: i, label: l })), lv, (v) => { lv = +v; paint(); }, '채울 수준')),
        info,
      ],
      foot: [U.btn('취소', { onClick: () => m.close() }), U.btn('채우기', { kind: 'primary', icon: 'check', onClick: () => {
        const list = cells();
        for (const [sid, id, no] of list) { store.setGrade(id, no, lv); store.markStale(sid, no); }
        m.close();
        U.toast(list.length ? `빈칸 ${list.length}칸을 '${labels[lv]}'으로 채웠습니다.` : '채울 빈칸이 없습니다.');
        S.app.refresh();
      } })],
    });
    paint();
  }

  S.views.grade = {
    head: () => ({ eyebrow: store.state.meta.school === 'elem' ? '' : `${S.rules.level(store.state.meta.school).name} · 성취도 ${store.state.scale.labels.join('·')}`, title: store.state.meta.school === 'elem' ? '평가 입력' : '성취도 입력', lead: '막대를 위아래로 끌어 수준을 정합니다. 옆으로 쓸면 여러 칸을 이어서 정할 수 있고, 맨 아래로 내리면 지워집니다.',
      acts: store.state.subjects.length ? [U.btn('빈칸 한꺼번에 채우기', { icon: 'grid', onClick: bulkFill })] : null }),
    render(el) {
      const st = store.state;
      if (!st.subjects.length) {
        el.appendChild(h('section', { class: 'card' }, U.empty('chart', 'teal', '먼저 평가 설정이 필요합니다', '과목과 평가 항목을 정하면 여기에서 학생별 수준을 입력할 수 있습니다.', U.btn('평가 설정으로', { kind: 'primary', onClick: () => S.app.go('assess') }))));
        return;
      }
      const subject = store.currentSubject();
      st.ui.subject = subject.id;
      const width = el.clientWidth || 900;
      const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': '과목' }, st.subjects.map((s) => h('button', { type: 'button', class: 'tab', 'aria-pressed': String(s.id === subject.id), onClick: () => { st.ui.subject = s.id; store.touch(); S.app.refresh(); } }, s.name)));
      const mode = U.seg([{ value: 'item', label: '항목별(학급 전체)' }, { value: 'student', label: '학생별' }], st.ui.gradeMode, (v) => { st.ui.gradeMode = v; store.touch(); S.app.refresh(); }, '보는 방식');
      S.add(el, h('div', { class: 'stack lg' },
        h('div', { class: 'row between' }, tabs, mode),
        st.ui.gradeMode === 'student' ? byStudent(subject, width) : byItem(subject, width - 44),
        h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, U.btn(`다음: ${S.rules.level(store.state.meta.school).subjNav} 초안`, { kind: 'soft', icon: 'chevron', onClick: () => S.app.go('subject') }))));
    },
  };

  let timer = null;
  root.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { if (S.app.view === 'grade') S.app.refresh(); }, 200); });
})(typeof window !== 'undefined' ? window : globalThis);
