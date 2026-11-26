/* 세특 구조 도우미(중·고): 성취기준 맥락 → 활동 과정 → 관찰·결과 → 성장의 네 칸을 채워 한 학생의 세특을 짠다 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const K = S.ko;

  // 단계(어조)별 역량 서술
  const COMP = {
    top: (c) => `${K.josa(c, '이/가')} 정확하고 안정적으로 드러남.`,
    plain: (c) => `${K.josa(c, '이/가')} 잘 드러남.`,
    partial: (c) => `${K.josa(c, '이/가')} 기본 수준에서 드러나며 점차 나아지고 있음.`,
    weak: (c) => `${K.josa(c, '을/를')} 키워 가는 과정에 있음.`,
    low: (c) => `${K.josa(c, '을/를')} 기르기 위해 도움을 받으며 꾸준히 노력함.`,
  };
  const ctxOf = (it) => {
    if (!it) return '';
    const raw = it.area || it.unit || it.element || (it.stds[0] && it.stds[0].text) || '';
    return String(raw).replace(/^\s*\d+[.)]\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  };
  const joinWa = (list) => list.reduce((acc, w, i) => (i === 0 ? w : K.josa(acc, '과/와') + ' ' + w), '');

  // 네 칸 → 문장
  S.composeSeteuk = ({ ctx, procs, act, fact, comp, tone, growth }) => {
    const out = [];
    const c = String(ctx || '').trim();
    const p = (procs || []).filter(Boolean);
    if (c || p.length || act) {
      const head = c ? `${K.josa(c, '을/를')} 주제로 한 수업에서 ` : '';
      if (act && p.length) out.push(`${head}${K.josa(joinWa(p), '을/를')} 통해 ${K.josa(act, '을/를')} 수행함.`);
      else if (act) out.push(`${head}${K.josa(act, '을/를')} 수행함.`);
      else if (p.length) out.push(`${head}${joinWa(p)} 활동에 참여함.`);
    }
    if (fact && fact.trim()) out.push(...K.splitSentences(K.nominalText(fact)));
    if (comp) out.push((COMP[tone] || COMP.plain)(comp));
    if (growth) out.push(growth);
    return K.joinSentences(out.map((x) => K.ensurePeriod(K.tidy(x))));
  };

  U.seteukBuilder = ({ subject, no, editor }) => {
    const st = store.state;
    const arts = S.rules.isArts(subject.name);
    const W = root.SGB_BANK.sec.build[arts ? 'arts' : 'general'];
    const items = subject.items.filter((i) => i.use !== false);
    const graded = items.findIndex((it) => store.levelOf(it.id, no) != null);
    let itIdx = Math.max(0, graded);
    const notes = (st.subjNotes[subject.id] = st.subjNotes[subject.id] || {});
    const saved = notes[no] && typeof notes[no] === 'object' ? notes[no] : {};
    const v = Object.assign({ ctx: ctxOf(items[itIdx]), procs: [], act: '', fact: '', comp: '', growth: '' }, saved);
    const levelOf = () => { const it = items[itIdx]; const lv = it ? store.levelOf(it.id, no) : null; return lv; };

    const preview = h('div', { class: 'build-out' });
    const counter = U.counter('subj');
    const lint = U.lintBox('subject');
    const lvTag = h('span', { class: 'tag' });
    const paint = () => {
      const lv = levelOf();
      const tone = lv == null ? 'plain' : st.scale.tones[lv];
      lvTag.textContent = lv == null ? '수준 미입력 · 기본 어조' : `평가 수준: ${st.scale.labels[lv]}`;
      const t = S.composeSeteuk(Object.assign({}, v, { tone }));
      preview.textContent = t || '네 칸을 채우면 여기에 문장이 만들어집니다.';
      preview.classList.toggle('empty', !t);
      counter.update(t);
      lint.update(t);
      notes[no] = Object.assign({}, v);
      store.touch();
      return t;
    };
    const chips = (list, key, multi) => h('div', { class: 'chips' }, list.map((w) => {
      const on = () => (multi ? v[key].includes(w) : v[key] === w);
      const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on()), onClick: () => {
        if (multi) v[key] = on() ? v[key].filter((x) => x !== w) : v[key].concat([w]).slice(-3);
        else v[key] = on() ? '' : w;
        for (const x of b.parentNode.children) x.setAttribute('aria-pressed', String(multi ? v[key].includes(x.textContent) : v[key] === x.textContent));
        paint();
      } }, w);
      return b;
    }));
    const inp = (key, ph, multi) => {
      const el = h(multi ? 'textarea' : 'input', { class: multi ? 'ta' : 'inp', rows: multi ? 3 : null, value: v[key] || '', placeholder: ph, 'aria-label': ph, onInput: () => { v[key] = el.value; paint(); } });
      return el;
    };
    const ctxInp = inp('ctx', '예: 생태계와 환경 변화');
    const itemSel = items.length > 1 ? h('select', { class: 'inp', 'aria-label': '평가 항목', onChange: () => { itIdx = +itemSel.value; v.ctx = ctxOf(items[itIdx]); ctxInp.value = v.ctx; paint(); } },
      items.map((it, i) => h('option', { value: String(i), selected: i === itIdx }, (it.element || ctxOf(it) || `항목 ${i + 1}`).slice(0, 40)))) : null;
    const step = (n, title, sub, ...kids) => h('div', { class: 'build-step' }, h('div', { class: 'build-n' }, String(n)), h('div', { class: 'grow' }, h('h4', null, title), sub ? h('p', { class: 'tiny muted' }, sub) : null, ...kids));
    const growthInp = h('input', { class: 'inp', placeholder: '직접 쓰기: 관찰한 변화', 'aria-label': '성장 직접 쓰기', onInput: () => { v.growth = K.ensurePeriod(K.nominalText(growthInp.value)); paint(); } });

    const md = U.modal({
      title: `${no}번 · ${subject.name} 세특 짜기`, icon: 'layers', tone: 'purple', wide: true,
      lead: arts ? '체육·예술 과목: 실기 능력과 참여 태도 중심으로 씁니다.' : '성취기준 맥락 → 활동 과정 → 관찰·결과 → 성장. 관찰한 사실 칸이 학생마다 다른 세특을 만듭니다.',
      body: h('div', { class: 'build' },
        h('div', { class: 'build-steps' },
          step(1, '성취기준·수업 맥락', '어떤 내용을 배운 수업인가요?', itemSel, ctxInp),
          step(2, arts ? '실기·활동' : '활동 과정', '무엇을 하며 배웠나요? (최대 3개)', chips(W.process, 'procs', true), inp('act', arts ? '구체적 활동(예: 리듬 줄넘기 2중 뛰기 연습)' : '구체적 과제(예: 지역 하천의 수질 자료 비교 분석)')),
          step(3, arts ? '기능·태도' : '관찰·결과', '선생님이 직접 본 사실을 적어 주세요. 이 칸이 가장 중요합니다.', inp('fact', '예: 측정값이 예상과 다르자 실험 조건을 다시 확인해 오차 원인을 찾아 보고서에 적음', true), h('div', { class: 'row tight' }, h('span', { class: 'label' }, '드러난 역량'), lvTag), chips(W.competence, 'comp', false)),
          step(4, '성장·변화', '학기 동안 달라진 점', chips(W.growth, 'growth', false), growthInp)),
        h('div', { class: 'build-side' }, h('div', { class: 'label' }, '미리 보기'), preview, h('div', { class: 'row between' }, counter, U.tag('초안 · 사실 대조 필요', 'warn')), lint,
          U.notice('', 'info', '대회·수상, 교외 기관명, 부모 정보, 어학시험은 쓰지 않습니다.' + (st.meta.school === 'high' ? ' 고등학교는 학교명·모의고사·소논문도 쓰지 않습니다.' : '')))),
      foot: [
        U.btn('초안 뒤에 붙이기', { icon: 'plus', onClick: () => { const t = paint(); if (!t) return; editor.setText(K.joinSentences([editor.text(), t].filter(Boolean)), 'edit'); md.close(); } }),
        U.btn('초안을 이것으로 바꾸기', { kind: 'primary', icon: 'check', onClick: () => { const t = paint(); if (!t) return; editor.setText(t, 'edit'); md.close(); } }),
      ],
    });
    paint();
  };
})(typeof window !== 'undefined' ? window : globalThis);
