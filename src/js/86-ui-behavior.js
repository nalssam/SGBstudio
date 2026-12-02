/* 행발: 키워드와 관찰 메모로 만드는 '행동특성 및 종합의견' 초안 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const E = S.engine;

  const behOf = (no) => (store.state.beh[no] = store.state.beh[no] || { keys: [], extra: [], note: '' });
  const hasInput = (no) => { const b = store.state.beh[no]; return !!b && ((b.keys && b.keys.length) || (b.extra && b.extra.length) || (b.note && b.note.trim())); };
  const growKeys = () => { const g = S.behBank().groups.find((x) => x.id === 'grow'); return new Set(g ? g.keys.map((k) => k.k) : []); };

  async function write(nos) {
    if (!U.needAi()) return;
    const grow = growKeys();
    const input = {};
    for (const no of nos) {
      if (!hasInput(no)) continue;
      const b = behOf(no);
      input[no] = { 키워드: b.keys.filter((k) => !grow.has(k)), 성장지원: b.keys.filter((k) => grow.has(k)), 추가: b.extra, 메모: b.note || '', 기본문장: E.behaviorDraft(no).replace(/^\(\d학기\)\s*/, '') };
      const facts = S.evidence ? S.evidence.facts('beh', no, 400) : '';
      if (facts) input[no].자료 = facts;
    }
    const list = Object.keys(input);
    if (!list.length) { U.toast('키워드를 고른 학생이 없습니다.'); return; }
    const ctl = new AbortController();
    const prog = U.progress(store.state.meta.school === 'kinder' ? 'AI로 유아발달상황 초안을 쓰는 중' : 'AI로 행동특성 초안을 쓰는 중', () => ctl.abort());
    let done = 0;
    try {
      const batches = S.ai.chunk(list, Math.max(2, store.state.opts.batch || 4) * S.ai.batchScale()).map((part) => {
        const payload = {};
        for (const no of part) payload[no] = input[no];
        return {
          prompt: S.ai.prompts.behavior(payload),
          apply: (out) => {
            for (const no of part) {
              let t = out && out[no];
              if (typeof t !== 'string' || !t.trim()) continue;
              t = S.ai.cleanOutput(t);
              if (store.state.opts.semTag && store.state.meta.school !== 'kinder') t = `(${store.state.meta.semester}학기) ` + t.replace(/^\(\d학기\)\s*/, '');
              store.setDraft('beh', null, +no, { t, src: 'ai' });
              done += 1;
            }
          },
        };
      });
      await S.ai.runBatches(batches, { signal: ctl.signal, onProgress: (i, n) => prog.set(i, n), onWait: U.waitNote(prog) });
      prog.close();
      U.toast(`${done}명의 초안을 썼습니다. 읽어 보고 학생에 맞게 고쳐 주세요.`);
    } catch (e) { prog.close(); U.fail(e); }
    S.app.refresh();
  }

  S.writeBehavior = write;

  S.views.behavior = {
    head: () => {
      const m = store.state.meta;
      const L = S.rules.level(m.school);
      return { eyebrow: `${L.name} · ${L.behTitle}${store.limit('beh') ? ` · ${store.limit('beh')}자 이내` : ''}`, title: L.behNav,
        lead: m.school === 'kinder' ? '누리과정 5개 영역에서 관찰한 모습을 키워드로 고르고 놀이 장면을 메모하면 유아발달상황 초안이 만들어집니다. 5문장 내외, 유아의 이름은 쓰지 않습니다.' : m.school === 'elem' ? '학생의 특성을 키워드로 고르고 관찰한 내용을 적으면 행동특성 및 종합의견 초안이 만들어집니다.' : '300자 이내. 학년 초부터 꾸준히 관찰한 인성·학습 태도·관계의 변화를 키워드와 메모로 남기면 초안이 이어집니다.',
        acts: [S.library && S.library.count() ? U.btn('내 문장고', { icon: 'layers', onClick: () => S.library.open({ kind: 'beh' }) }) : null, U.btn('전체 학생 AI로 쓰기', { kind: 'primary', icon: 'wand', onClick: () => write(store.students()) })] };
    },
    render(el) {
      const st = store.state;
      const no = st.ui.student;
      const b = behOf(no);
      const kid = st.meta.school === 'kinder'; // 유치원: 유아발달상황
      const status = (k) => { const d = store.draft('beh', null, k); return d && d.t ? 'done' : hasInput(k) ? 'has' : ''; };
      const pane = h('div', { class: 'stu-pane' });
      const paintPane = () => {
        S.clear(pane);
        S.add(pane, h('div', { class: 'label' }, kid ? '유아 번호' : '학생 번호'), U.studentGrid({ current: no, status, onPick: (k) => { st.ui.student = k; store.touch(); S.app.refresh(); } }));
      };
      paintPane();

      const hint = h('div');
      const editor = U.draftEditor({ kind: 'beh', key: null, no, where: 'beh', limitKind: 'beh', rows: 4, placeholder: '키워드를 고르면 초안이 바로 만들어집니다.', onEdit: paintPane });
      // 키워드가 바뀌면: 손대지 않은 초안은 바로 다시 만들고, 손본 초안은 알려만 준다
      const changed = () => {
        store.touch();
        const d = store.draft('beh', null, no);
        S.clear(hint);
        if (!d || !d.t || d.src === 'rule' || d.src === 'vary') editor.setText(E.behaviorDraft(no), 'rule');
        else hint.appendChild(U.notice('info', 'refresh', '키워드나 메모를 바꿨습니다. 지금 초안은 손본 글이라 그대로 두었습니다. ',
          h('button', { type: 'button', class: 'btn ghost small', onClick: () => { editor.setText(E.behaviorDraft(no), 'rule'); S.clear(hint); } }, '키워드로 다시 만들기')));
        paintPane();
      };

      const groups = h('div', { class: 'stack' }, S.behBank().groups.map((g) => h('div', null, h('div', { class: 'label', style: { 'margin-bottom': '8px' } }, g.name),
        h('div', { class: 'chips' }, g.keys.map((key) => {
          const chip = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(b.keys.includes(key.k)), title: key.s[0], onClick: () => {
            const on = b.keys.includes(key.k);
            b.keys = on ? b.keys.filter((x) => x !== key.k) : b.keys.concat([key.k]);
            chip.setAttribute('aria-pressed', String(!on));
            changed();
          } }, key.k);
          return chip;
        })))));

      const extraBox = h('div', { class: 'chips' });
      const paintExtra = () => {
        S.clear(extraBox);
        b.extra.forEach((x, i) => extraBox.appendChild(h('span', { class: 'chip', 'aria-pressed': 'true' }, x, h('button', { type: 'button', class: 'btn plain icon', style: { width: '18px', height: '18px' }, 'aria-label': x + ' 지우기', onClick: () => { b.extra.splice(i, 1); paintExtra(); changed(); } }, S.icon('x', 12)))));
      };
      const extraInp = h('input', { class: 'inp', placeholder: '예: 리더십 · 독서를 즐김 · 친구를 잘 도와줌', 'aria-label': '추가 키워드' });
      const addExtra = () => {
        const parts = extraInp.value.split(/[,·\n]/).map((x) => x.trim()).filter(Boolean);
        if (!parts.length) return;
        for (const p of parts) if (!b.extra.includes(p)) b.extra.push(p);
        extraInp.value = '';
        paintExtra();
        changed();
      };
      extraInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addExtra(); } });
      paintExtra();
      const note = U.autoGrow(h('textarea', { class: 'ta', rows: 2, value: b.note || '', placeholder: kid ? '놀이 장면을 짧게 적어 두세요. 예: 블록으로 기찻길을 길게 이어 만들고 손뼘으로 길이를 잼. 이름은 쓰지 않습니다' : '관찰한 모습을 짧게 적어 두세요. 예: 쉬는 시간에 친구들과 보드게임을 자주 함. (이름은 쓰지 않습니다)', 'aria-label': '관찰 메모',
        onInput: () => { b.note = note.value; }, onChange: changed }));

      const move = (d) => { const c = st.meta.count; st.ui.student = ((no - 1 + d + c) % c) + 1; store.touch(); S.app.refresh(); };
      el.appendChild(h('div', { class: 'split' }, pane,
        h('div', { class: 'stack' },
          h('div', { class: 'row between' }, h('h2', { style: { 'font-size': '22px' } }, `${no}번`),
            h('div', { class: 'row tight' }, U.btn(kid ? '이전 유아' : '이전 학생', { small: true, onClick: () => move(-1) }), U.btn(kid ? '다음 유아' : '다음 학생', { small: true, onClick: () => move(1) }))),
          h('section', { class: 'card' }, h('div', { class: 'card-head' }, S.tile('heart', 'pink', 34), h('div', null, h('h2', null, kid ? '영역별 관찰 키워드' : '키워드'), h('p', null, kid ? '놀이·일상생활·활동에서 꾸준히 관찰한 모습만 고르세요. 영역마다 한두 개면 5문장 내외가 됩니다.' : '이 학생에게서 지속적으로 관찰한 모습만 고르세요.'))),
            groups,
            h('div', { class: 'stack', style: { 'margin-top': '18px' } },
              U.field('추가 키워드', h('div', { class: 'col', style: { gap: '8px' } }, extraBox, h('div', { class: 'row', style: { 'flex-wrap': 'nowrap' } }, h('div', { class: 'grow' }, extraInp), U.btn('추가', { small: true, icon: 'plus', onClick: addExtra })))),
              U.field('관찰 메모', note))),
          h('section', { class: 'card' },
            h('div', { class: 'draft-head', style: { 'margin-bottom': '10px' } }, S.tile('edit', 'gray', 34), h('h3', null, '초안'), h('span', { class: 'grow' }),
              kid ? null : h('label', { class: 'row tight small muted' }, h('input', { type: 'checkbox', checked: st.opts.semTag, onChange: (e) => { st.opts.semTag = e.target.checked; store.touch(); const d = store.draft('beh', null, no); if (!d || !d.t || d.src === 'rule' || d.src === 'vary') editor.setText(E.behaviorDraft(no), 'rule'); } }), `(${st.meta.semester}학기) 표기`),
              U.btn('키워드로 다시 만들기', { small: true, icon: 'refresh', onClick: () => { editor.setText(E.behaviorDraft(no), 'rule'); S.clear(hint); } }),
              U.btn('AI로 쓰기', { small: true, kind: 'soft', icon: 'wand', onClick: () => write([no]) })),
            hint, editor),
          h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, U.btn('다음: 점검', { kind: 'soft', icon: 'chevron', onClick: () => S.app.go('check') })))));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
