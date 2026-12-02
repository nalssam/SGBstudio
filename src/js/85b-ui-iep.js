/* 유치원·특수교육 화면
   - kstart: 유치원·특수교육의 시작 화면(반 설정과 이 학교급의 기재 규칙)
   - iep: 특수교육. 개별화교육계획(IEP)의 교과·일상생활 활동 목표와 학기말 수행 정도로
     ① 생활기록부 문장(교과학습발달상황·일상생활 활동상황 특기사항) ② 보호자에게 알리는 평가 결과 글을 만든다.
   근거: 2026 유치원생활기록부 기재요령(유아발달상황)·유아발달상황 작성 현장지원자료, 2026 학교생활기록부 기재요령 제13조의2(일상생활 활동상황)·제15조,
        「장애인 등에 대한 특수교육법」 제22조(개별화교육) */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const E = S.engine;
  const K = S.ko;

  // ── 수행 정도(학기말 평가) ──────────────────────────────────────────
  // 생활기록부에는 도움의 정도를 풀어 쓰고, 보호자 통보문에는 도달 정도를 함께 적는다
  const LEVELS = [
    { id: 0, name: '스스로 함', short: '스스로', notice: '목표에 도달함(스스로 수행)' },
    { id: 1, name: '말·몸짓 안내로 함', short: '안내로', notice: '교사의 말이나 몸짓 안내를 받아 수행함(부분 도달)' },
    { id: 2, name: '교사와 함께 함', short: '함께', notice: '교사의 직접적인 도움을 받아 수행함(부분 도달)' },
    { id: 3, name: '아직 어려움', short: '어려움', notice: '아직 수행하기 어려움(다음 학기에 이어서 지도)' },
  ];
  const IEP = (S.iep = { LEVELS });

  // 교과·영역 묶음(학교 교육과정에 맞게 고쳐 쓴다)
  const SUBJ_PRESET = {
    elem: ['국어', '수학', '사회', '과학', '진로와 직업', '체육', '음악', '미술', '바른 생활', '슬기로운 생활', '즐거운 생활'],
    mid: ['국어', '수학', '사회', '과학', '진로와 직업', '체육', '음악', '미술', '정보통신', '보건'],
    high: ['국어', '수학', '사회', '과학', '진로와 직업', '체육', '음악', '미술', '정보통신', '보건', '직업·생활'],
  };
  // 일상생활 활동 영역: 활동 내용과 평가 기준은 학교가 교육과정에 근거해 정한다(기재요령 제13조의2). 아래는 고쳐 쓰는 예시
  const DAILY_PRESET = ['자기 관리', '건강과 안전', '의사소통', '사회생활', '여가'];

  const st = () => store.state;
  const iep = () => st().iep;
  const areaKey = (a) => 'iep:' + a.id;
  const stuOf = (no) => (iep().stu[no] = iep().stu[no] || {});
  const recOf = (no, a) => { const s = stuOf(no); return (s[a.id] = s[a.id] || { goals: [], now: '', note: '' }); };
  const hasGoals = (no, a) => { const r = (iep().stu[no] || {})[a.id]; return !!r && r.goals.some((g) => g.t && g.t.trim()); };

  // ── 목표 문장 바꾸기 ────────────────────────────────────────────────
  // '10 이내의 수를 세어 말할 수 있다.' → { can: '…말할 수 있음.', adn: '…말하는', act: '…말함.' }
  const setJong = (ch, j) => String.fromCharCode(ch.charCodeAt(0) - K.jong(ch) + j);
  IEP.goalForms = (goal) => {
    let t = String(goal || '').trim().replace(/\s+/g, ' ').replace(/[.。]+$/, '');
    if (!t) return null;
    t = t.replace(/(?:하기|기)$/, (m) => (m === '하기' ? '한다' : '다')); // '수 세기' 같은 이름꼴도 받는다
    const nom = K.nominalSentence(t + (/[다음함임됨]$/.test(t) ? '' : '다')).replace(/\.$/, '');
    let adn = null;
    let act = nom;
    const can = /[가-힣] 수 있음$/.test(nom) ? nom : null;
    if (can) {
      adn = K.adnominal(can + '.');
      act = adn ? adn.replace(/는$/, '') : nom;
      if (adn) act = (/하는$/.test(adn) ? adn.replace(/하는$/, '함') : /[가-힣]는$/.test(adn) ? adn.replace(/는$/, '음') : nom);
    } else if (/함$/.test(nom)) adn = nom.replace(/함$/, '하는');
    else if (/음$/.test(nom) && nom.length > 1 && K.jong(nom.slice(-2, -1)) > 0) adn = nom.slice(0, -1) + '는';
    else if (/[가-힣]$/.test(nom) && K.jong(nom.slice(-1)) === 16) adn = nom.slice(0, -1) + setJong(nom.slice(-1), 0) + '는';
    // '먹음'처럼 받침 다음 '음'을 '먹는'으로, 'ㄹ' 줄기 동사('만듦')는 '만드는'
    if (adn) adn = adn.replace(/듦는$/, '드는').replace(/ㅁ는$/, '는');
    return { can: (can || nom) + '.', adn, act: act.replace(/\.$/, '') + '.' };
  };

  // 목표 하나의 생활기록부 문장
  IEP.goalSentence = (goal, r, no) => {
    const f = IEP.goalForms(goal);
    if (!f) return '';
    if (r > 0) { const g = IEP.goalForms(String(goal).replace(/(^|\s)(?:혼자서?|스스로|독립적으로)\s/g, '$1')); if (g) Object.assign(f, g); } // 도움을 받았으면 '스스로'를 뺀다
    const adn = f.adn;
    const pick = (list) => list[(no || 0) % list.length];
    if (r === 0) return f.can;
    if (r === 1) return adn ? pick([`교사의 말이나 몸짓 안내에 따라 ${adn} 모습을 보임.`, `교사의 안내를 받아 ${adn} 활동에 참여함.`]) : `교사의 안내에 따라 ${f.act}`;
    if (r === 2) return adn ? pick([`교사와 함께 ${adn} 활동에 참여함.`, `교사의 도움을 받아 ${adn} 활동을 함께 해 봄.`]) : `교사와 함께 ${f.act}`;
    if (r === 3) return adn ? pick([`${adn} 활동에 관심을 가지고 꾸준히 참여함.`, `${adn} 활동에 즐겁게 참여하며 경험을 넓혀 감.`]) : '';
    return '';
  };

  // 학생·영역의 생활기록부 초안: 평가한 목표마다 한 문장 + 메모
  E.iepDraft = (no, area) => {
    const r = (iep().stu[no] || {})[area.id];
    if (!r) return '';
    const parts = [];
    for (const g of r.goals) {
      if (!g.t || !g.t.trim() || g.r == null || g.r < 0) continue;
      const s = IEP.goalSentence(g.t, g.r, no);
      if (s) parts.push(s);
      if (g.note && g.note.trim()) parts.push(K.nominalText(K.dropSubject(g.note)));
    }
    if (r.note && r.note.trim()) parts.push(K.nominalText(K.dropSubject(r.note)));
    return K.joinSentences(parts);
  };

  // 보호자 통보용 학기말 평가 결과(생활기록부가 아니다)
  IEP.notice = (no) => {
    const lines = [];
    for (const a of iep().areas) {
      const r = (iep().stu[no] || {})[a.id];
      if (!r || !r.goals.some((g) => g.t && g.t.trim())) continue;
      lines.push(`[${a.name}]`);
      if (r.now && r.now.trim()) lines.push(`현재 수준: ${r.now.trim()}`);
      for (const g of r.goals) {
        if (!g.t || !g.t.trim()) continue;
        const lv = LEVELS[g.r];
        lines.push(`목표: ${g.t.trim().replace(/\.?$/, '.')}`);
        lines.push(`평가: ${lv ? lv.notice : '평가 전'}${g.note && g.note.trim() ? ` · ${g.note.trim()}` : ''}`);
      }
      if (r.note && r.note.trim()) lines.push(`의견: ${r.note.trim()}`);
      lines.push('');
    }
    return lines.join('\n').trim();
  };

  // 목표·평가가 바뀌면: 손대지 않은 초안(rule)과, 바꾸기 전 글이 그대로인 '다르게 바꿈'(vary) 초안만 다시 만든다
  IEP.sync = (nos) => {
    for (const no of nos || store.students()) {
      for (const a of iep().areas) {
        const cur = store.draft('subj', areaKey(a), no);
        if (cur && cur.t && cur.src !== 'rule' && cur.src !== 'vary') continue;
        const t = E.iepDraft(no, a);
        if (cur && cur.src === 'vary' && cur.base === t) continue;
        if (cur && cur.t === t && cur.src === 'rule') continue;
        if (!t && (!cur || !cur.t)) continue;
        store.setDraft('subj', areaKey(a), no, { t, src: 'rule', stale: false });
      }
    }
  };

  IEP.addArea = (name, kind) => {
    const n = String(name || '').trim();
    if (!n || iep().areas.some((a) => a.name === n && a.kind === kind)) return null;
    const a = { id: S.uid('a'), name: n, kind: kind === 'daily' ? 'daily' : 'subj' };
    iep().areas.push(a);
    store.touch();
    return a;
  };

  // AI로 쓰기: 학생·영역마다 목표·수행·메모만 보낸다(이름·장애 정보 없음)
  async function write(nos) {
    if (!U.needAi()) return;
    const input = {};
    for (const no of nos) {
      for (const a of iep().areas) {
        if (!hasGoals(no, a)) continue;
        const r = recOf(no, a);
        const goals = r.goals.filter((g) => g.t && g.t.trim() && g.r != null && g.r >= 0).map((g) => ({ 목표: g.t.trim(), 수행: LEVELS[g.r].name, 메모: g.note || '' }));
        if (!goals.length) continue;
        input[`${no}|${a.name}`] = { 항목: a.kind === 'daily' ? `일상생활 활동(${a.name})` : a.name, 목표: goals, 메모: r.note || '', 기본문장: E.iepDraft(no, a) };
      }
    }
    const keys = Object.keys(input);
    if (!keys.length) { U.toast('평가를 입력한 목표가 없습니다.'); return; }
    const ctl = new AbortController();
    const prog = U.progress('AI로 생활기록부 문장을 쓰는 중', () => ctl.abort());
    let done = 0;
    try {
      const batches = S.ai.chunk(keys, Math.max(2, st().opts.batch || 4) * S.ai.batchScale()).map((part) => {
        const payload = {};
        for (const k of part) payload[k] = input[k];
        return {
          prompt: S.ai.prompts.iep(payload),
          apply: (out) => {
            for (const k of part) {
              let t = out && out[k];
              if (typeof t !== 'string' || !t.trim()) continue;
              t = S.ai.cleanOutput(t);
              const [no, name] = [parseInt(k, 10), k.slice(k.indexOf('|') + 1)];
              const a = iep().areas.find((x) => x.name === name);
              if (!a) continue;
              store.setDraft('subj', areaKey(a), no, { t, src: 'ai' });
              done += 1;
            }
          },
        };
      });
      await S.ai.runBatches(batches, { signal: ctl.signal, onProgress: (i, n) => prog.set(i, n), onWait: U.waitNote(prog) });
      prog.close();
      U.toast(`${done}개의 문장을 썼습니다. 목표와 평가에 맞는지 읽어 보고 고쳐 주세요.`);
    } catch (e) { prog.close(); U.fail(e); }
    S.app.refresh();
  }
  IEP.write = write;

  // 통보문 모아 받기(엑셀: 학생마다 한 줄)
  async function saveNotices() {
    const rows = [['번호', '학기말 평가 결과(보호자 통보용)']];
    for (const no of store.students()) { const t = IEP.notice(no); if (t) rows.push([no, t]); }
    if (rows.length < 2) { U.toast('평가를 입력한 학생이 없습니다.'); return; }
    const m = st().meta;
    const data = S.xlsx.write([{ name: '평가 결과', rows, widths: [6, 110] }]);
    const res = await S.save(`개별화교육_평가결과_${S.rules.gradeText(m)}${m.klass ? m.klass + '반' : ''}_${m.semester}학기.xlsx`, new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    U.toast(res.ok ? `${rows.length - 1}명의 평가 결과를 저장했습니다.` : res.declined ? '저장을 취소했습니다.' : '저장하지 못했습니다.');
  }

  // ── 시작(유치원·특수교육) ───────────────────────────────────────────
  S.views.kstart = {
    head: () => {
      const m = st().meta;
      const L = S.rules.level(m.school);
      return m.school === 'kinder'
        ? { eyebrow: `${L.name} · 2026 유치원생활기록부 기재요령`, title: '우리 반 설정', lead: '원아 수와 학기를 정하면 발달상황 화면에서 유아마다 관찰 키워드를 골라 유아발달상황 초안을 씁니다.' }
        : { eyebrow: `${L.name} · ${S.rules.YEAR} 학교생활기록부 기재요령`, title: '우리 반 설정', lead: '과정과 학생 수를 정하고, 개별화교육 화면에서 교과·일상생활 활동 영역별 목표와 학기말 수행 정도를 입력합니다.' };
    },
    render(el) {
      const m = st().meta;
      const kid = m.school === 'kinder';
      const L = S.rules.level(m.school);
      const num = (val, min, max, on) => h('input', { class: 'inp', type: 'number', min, max, value: val, style: { width: '96px' }, onChange: (e) => { const v = Math.max(min, Math.min(max, parseInt(e.target.value, 10) || min)); e.target.value = v; on(v); store.touch(); S.app.paintNav(); } });
      const klass = h('input', { class: 'inp', value: m.klass || '', style: { width: '120px' }, placeholder: kid ? '예: 해바라기' : '예: 1', onChange: (e) => { m.klass = e.target.value.trim(); store.touch(); S.app.paintNav(); } });
      const sem = U.seg([{ value: 1, label: '1학기' }, { value: 2, label: '2학기' }], m.semester, (v) => { m.semester = v; store.touch(); }, '학기');
      const grade = kid
        ? U.seg([3, 4, 5].map((g) => ({ value: g, label: `만 ${g}세` })), m.grade, (v) => { m.grade = v; store.touch(); S.app.paintNav(); }, '학급연령')
        : h('div', { class: 'row tight' },
          U.seg(S.rules.COURSES.map((c) => ({ value: c.id, label: c.name.replace(' 과정', '') })), m.course || 'elem', (v) => { m.course = v; const c = S.rules.COURSES.find((x) => x.id === v); if (!c.grades.includes(m.grade)) m.grade = 1; store.touch(); S.app.refresh(); S.app.paintNav(); }, '과정'),
          U.seg((S.rules.COURSES.find((c) => c.id === (m.course || 'elem')) || S.rules.COURSES[0]).grades.map((g) => ({ value: g, label: `${g}학년` })), m.grade, (v) => { m.grade = v; store.touch(); S.app.paintNav(); }, '학년'));
      const rules = kid ? [
        '유아발달상황 한 칸에 신체운동·건강, 의사소통, 사회관계, 예술경험, 자연탐구 영역의 관찰을 통합해 씁니다.',
        '놀이·일상생활·다양한 활동에서 나타난 경험과 배움을 평소 관찰한 기록을 바탕으로, 유아 개인의 특성과 발달 변화를 종합해 씁니다. 가장 즐겨하고 잘하는 것, 놀이의 특성, 흥미와 관심, 친구 관계, 자료 활용을 담습니다.',
        '5문장 내외로 간결하게, 띄어쓰기를 포함해 최대 500자(1,500Byte)까지 입력합니다.',
        '유아의 이름(본인·또래)을 쓰지 않고, 명사형 어미(~함, ~임)와 마침표로 끝냅니다.',
        '마침표·쉼표·가운뎃점 밖의 문장부호와 문단 기호는 쓰지 않습니다.',
        '나이스 경로: 교무학사 → 학적 → 기본학적관리 → 유아관리 → 유아발달상황 탭(일괄 입력은 [유아발달상황일괄등록]).',
        '2026 바뀐 점: 학년도 중 전출하는 유아도 전입 유치원에 넘기는 자료에 재학 기간의 발달상황을 씁니다. 전출 유아는 그 기간까지 관찰한 키워드로 초안을 만드세요.',
        '2026 바뀐 점: 건강검진을 보호자에게 3회 이상 안내했는데도 받지 않았으면 특기사항란에 사유·안내 횟수·날짜를 씁니다(이 사이트의 발달상황 칸이 아닌 건강검진 특기사항).',
        '2026 기재요령은 놀이와 일상 모습을 구체적으로 담은 기재 예시를 보완했고, 현장지원자료에 영역별 관찰 질문과 만 3·4·5세 예시안이 있습니다. 문구를 고를 때 함께 보세요.',
      ] : [
        '교과학습발달상황은 교과마다 성취수준의 특성을 문장으로 씁니다. 이 화면에서는 IEP 목표별 수행 정도로 초안을 만듭니다.',
        '특수교육 기본 교육과정의 일상생활 활동상황은 영역별 담당 교사가 관찰한 활동 내용·참여도·진보의 정도를 영역마다 문장으로 씁니다. 이수시간은 쓰지 않습니다.',
        '한 번도 참여하지 못한 영역은 사유를 씁니다. 예: 순회교육으로 특이사항 없음.',
        '장애명·진단명, 치료·약물, 특수교육 대상임을 드러내는 표현은 쓰지 않습니다. 점검 화면에서 찾아 줍니다.',
        m.course === 'elem' ? '초등학교 과정은 글자 수 한도가 없습니다.' : '중·고등학교 과정은 교과 세특 500자, 행동특성 및 종합의견 300자입니다.',
        '개별화교육계획은 학기마다 작성하고 학기말 평가 결과를 보호자에게 알립니다. 개별화교육 화면에서 통보문을 함께 만듭니다.',
      ];
      S.add(el, h('div', { class: 'stack lg' },
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, S.tile(L.icon, L.tone, 38), h('div', { class: 'grow' }, h('h2', null, `${L.name} ${S.rules.gradeText(m)}`), h('p', null, kid ? '학급과 원아 수' : '과정·학년과 학생 수'))),
          h('div', { class: 'grid-2' },
            U.field(kid ? '학급연령' : '과정과 학년', grade),
            U.field('반 이름', klass),
            U.field(kid ? '원아 수' : '학생 수', h('div', { class: 'row tight' }, num(m.count, 1, 40, (v) => { m.count = v; }), h('span', { class: 'muted' }, '명')), '번호로만 다룹니다. 이름은 받지 않습니다.'),
            U.field('학기', sem))),
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, S.tile('list', 'indigo', 34), h('div', null, h('h2', null, '기재 규칙'), h('p', null, kid ? '2026 유치원생활기록부 기재요령 · 유아발달상황 작성 현장지원자료' : `${S.rules.YEAR} 학교생활기록부 기재요령 제13조의2·제15조`))),
          h('ul', { class: 'bullets' }, rules.map((r) => h('li', null, r)))),
        h('div', { class: 'row', style: { 'justify-content': 'flex-end' } },
          U.btn(kid ? '다음: 발달상황 쓰기' : '다음: 개별화교육', { kind: 'primary', icon: 'chevron', onClick: () => S.app.go(kid ? 'behavior' : 'iep') }))));
    },
  };

  // ── 개별화교육(IEP) ────────────────────────────────────────────────
  S.views.iep = {
    head: () => {
      const m = st().meta;
      return {
        eyebrow: `${S.rules.level(m.school).name} · ${S.rules.gradeText(m)} · 개별화교육계획 연계`, title: '개별화교육',
        lead: '교과·일상생활 활동 영역마다 IEP 목표를 적고 학기말 수행 정도를 고르면, 생활기록부 초안과 보호자에게 알리는 평가 결과 글이 함께 만들어집니다.',
        acts: [U.btn('평가 결과 모아 받기', { icon: 'table', onClick: saveNotices }), U.btn('전체 학생 AI로 쓰기', { kind: 'primary', icon: 'wand', onClick: () => write(store.students()) })],
      };
    },
    render(el) {
      const s = st();
      const m = s.meta;
      const areas = iep().areas;

      // 영역 관리
      const nameInp = h('input', { class: 'inp', placeholder: '예: 국어 · 자기 관리', 'aria-label': '교과·영역 이름' });
      let kind = 'subj';
      const kindSeg = U.seg([{ value: 'subj', label: '교과' }, { value: 'daily', label: '일상생활 활동' }], kind, (v) => { kind = v; }, '종류');
      const add = () => { const parts = nameInp.value.split(/[,·\n]/).map((x) => x.trim()).filter(Boolean); let n = 0; for (const p of parts) if (IEP.addArea(p, kind)) n += 1; if (n) { nameInp.value = ''; S.app.refresh(); } };
      nameInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      const presetBtns = h('div', { class: 'row tight' },
        U.btn('교과 넣기', { small: true, kind: 'plain', icon: 'plus', onClick: () => { for (const n of SUBJ_PRESET[m.course || 'elem']) IEP.addArea(n, 'subj'); S.app.refresh(); } }),
        U.btn('일상생활 활동 예시 영역 넣기', { small: true, kind: 'plain', icon: 'plus', onClick: () => { for (const n of DAILY_PRESET) IEP.addArea(n, 'daily'); S.app.refresh(); } }));
      const chips = h('div', { class: 'chips' }, areas.map((a) => h('span', { class: 'chip', 'aria-pressed': 'true' }, h('span', { class: 'tiny muted' }, a.kind === 'daily' ? '일상 ' : ''), a.name,
        h('button', { type: 'button', class: 'btn plain icon', style: { width: '18px', height: '18px' }, 'aria-label': a.name + ' 지우기', onClick: async () => {
          const used = store.students().some((k) => hasGoals(k, a));
          if (used && !(await U.confirm(`'${a.name}'을(를) 지울까요?`, '이 영역에 적은 모든 학생의 목표·평가와 초안이 함께 지워집니다.', '지우기', true))) return;
          remove(a);
        } }, S.icon('x', 12)))));
      const remove = (a) => {
        iep().areas = iep().areas.filter((x) => x !== a);
        for (const no in iep().stu) delete iep().stu[no][a.id];
        delete s.drafts.subj[areaKey(a)];
        store.touch();
        S.app.refresh();
      };
      const areaCard = h('section', { class: 'card' },
        h('div', { class: 'card-head' }, S.tile('layers', 'indigo', 34), h('div', { class: 'grow' }, h('h2', null, '교과·영역'), h('p', null, '우리 반 IEP에 들어 있는 교과와 일상생활 활동 영역입니다. 일상생활 활동 영역은 학교 교육과정에 맞게 고쳐 쓰세요.'))),
        h('div', { class: 'stack' }, chips.childNodes.length ? chips : h('p', { class: 'muted small' }, '아직 없습니다. 아래에서 넣어 주세요.'),
          h('div', { class: 'row', style: { 'flex-wrap': 'wrap', gap: '8px' } }, kindSeg, h('div', { class: 'grow', style: { 'min-width': '200px' } }, nameInp), U.btn('추가', { small: true, icon: 'plus', onClick: add })),
          presetBtns));
      if (!areas.length) { S.add(el, h('div', { class: 'stack lg' }, areaCard)); return; }

      // 학생
      const no = Math.min(s.ui.student || 1, m.count);
      s.ui.student = no;
      const status = (k) => { const any = areas.some((a) => (store.draft('subj', areaKey(a), k) || {}).t); return any ? 'done' : areas.some((a) => hasGoals(k, a)) ? 'has' : ''; };
      const pane = h('div', { class: 'stu-pane' });
      const paintPane = () => { S.clear(pane); S.add(pane, h('div', { class: 'label' }, '학생 번호'), U.studentGrid({ current: no, status, onPick: (k) => { s.ui.student = k; store.touch(); S.app.refresh(); } })); };
      paintPane();

      const noticeBox = h('pre', { class: 'iep-notice' });
      const paintNotice = () => { noticeBox.textContent = IEP.notice(no) || '목표와 평가를 입력하면 여기에 보호자에게 알리는 평가 결과 글이 만들어집니다.'; };

      // 영역은 한 번에 하나씩(탭). 목표를 적은 영역에는 점을 찍는다
      const cur = areas.find((a) => a.id === s.ui.iepArea) || areas[0];
      s.ui.iepArea = cur.id;
      const tabs = h('div', { class: 'tabs iep-tabs', role: 'group', 'aria-label': '교과·영역' }, areas.map((a) => h('button', { type: 'button', class: 'tab', 'aria-pressed': String(a === cur), onClick: () => { s.ui.iepArea = a.id; store.touch(); S.app.refresh(); } },
        a.kind === 'daily' ? h('span', { class: 'tiny muted' }, '일상 ') : null, a.name, (store.draft('subj', areaKey(a), no) || {}).t ? h('i', { class: 'iep-dot done' }) : hasGoals(no, a) ? h('i', { class: 'iep-dot' }) : null)));
      const cards = [cur].map((a) => {
        const r = recOf(no, a);
        const hint = h('div');
        const editor = U.draftEditor({ kind: 'subj', key: areaKey(a), no, where: a.kind === 'daily' ? 'act' : 'subject', limitKind: a.kind === 'daily' ? 'daily' : 'subj', rows: 3, placeholder: '목표와 수행 정도를 고르면 초안이 만들어집니다.', onEdit: paintPane });
        const changed = () => {
          store.touch();
          const d = store.draft('subj', areaKey(a), no);
          S.clear(hint);
          if (!d || !d.t || d.src === 'rule' || d.src === 'vary') editor.setText(E.iepDraft(no, a), 'rule');
          else hint.appendChild(U.notice('info', 'refresh', '목표나 평가를 바꿨습니다. 지금 초안은 손본 글이라 그대로 두었습니다. ',
            h('button', { type: 'button', class: 'btn ghost small', onClick: () => { editor.setText(E.iepDraft(no, a), 'rule'); S.clear(hint); } }, '목표로 다시 만들기')));
          paintPane();
          paintNotice();
        };
        const list = h('div', { class: 'stack iep-goals' });
        const paintGoals = () => {
          S.clear(list);
          r.goals.forEach((g, i) => {
            const ta = U.autoGrow(h('textarea', { class: 'ta', rows: 1, value: g.t || '', placeholder: '예: 10 이내의 수를 세어 말할 수 있다.', 'aria-label': `${a.name} 목표 ${i + 1}`, onInput: (e) => { g.t = e.target.value; }, onChange: changed }));
            const lv = U.seg(LEVELS.map((x) => ({ value: x.id, label: x.name })), g.r == null ? -1 : g.r, (v) => { g.r = v; changed(); }, `${a.name} 목표 ${i + 1} 수행 정도`);
            const note = h('input', { class: 'inp', value: g.note || '', placeholder: '관찰 메모(선택). 예: 급식 시간에 숟가락으로 스스로 먹기 시작함', 'aria-label': '관찰 메모', onInput: (e) => { g.note = e.target.value; }, onChange: changed });
            list.appendChild(h('div', { class: 'iep-goal' },
              h('div', { class: 'row', style: { 'flex-wrap': 'nowrap', 'align-items': 'flex-start' } }, h('span', { class: 'iep-n' }, String(i + 1)), h('div', { class: 'grow' }, ta),
                h('button', { type: 'button', class: 'btn plain icon', 'aria-label': '목표 지우기', onClick: () => { r.goals.splice(i, 1); paintGoals(); changed(); } }, S.icon('trash', 15))),
              h('div', { class: 'iep-lv' }, lv), note));
          });
          list.appendChild(U.btn('목표 추가', { small: true, kind: 'plain', icon: 'plus', onClick: () => { r.goals.push({ t: '', r: null, note: '' }); paintGoals(); const last = list.querySelectorAll('textarea'); if (last.length) last[last.length - 1].focus(); } }));
        };
        if (!r.goals.length) r.goals.push({ t: '', r: null, note: '' });
        paintGoals();
        const now = h('input', { class: 'inp', value: r.now || '', placeholder: '현재 학습수행수준(통보문에만 들어갑니다)', 'aria-label': '현재 학습수행수준', onInput: (e) => { r.now = e.target.value; }, onChange: () => { store.touch(); paintNotice(); } });
        return h('section', { class: 'card iep-card' },
          h('div', { class: 'card-head' }, S.tile(a.kind === 'daily' ? 'sparkle' : 'book', a.kind === 'daily' ? 'orange' : 'green', 32),
            h('div', { class: 'grow' }, h('h2', null, a.name), h('p', null, a.kind === 'daily' ? '일상생활 활동상황 특기사항(영역별)' : '교과학습발달상황'))),
          h('div', { class: 'stack' }, now, list,
            h('div', { class: 'draft-head', style: { margin: '6px 0 4px' } }, h('h3', { style: { 'font-size': '15px' } }, '생활기록부 초안'), h('span', { class: 'grow' }),
              U.btn('목표로 다시 만들기', { small: true, icon: 'refresh', onClick: () => { editor.setText(E.iepDraft(no, a), 'rule'); S.clear(hint); } }),
              U.btn('AI로 쓰기', { small: true, kind: 'soft', icon: 'wand', onClick: () => write([no]) })),
            hint, editor));
      });
      paintNotice();
      const move = (d) => { const c = m.count; s.ui.student = ((no - 1 + d + c) % c) + 1; store.touch(); S.app.refresh(); };
      S.add(el, h('div', { class: 'stack lg' }, areaCard,
        h('div', { class: 'split' }, pane,
          h('div', { class: 'stack' },
            h('div', { class: 'row between' }, h('h2', { style: { 'font-size': '22px' } }, `${no}번`),
              h('div', { class: 'row tight' }, U.btn('이전 학생', { small: true, onClick: () => move(-1) }), U.btn('다음 학생', { small: true, onClick: () => move(1) }))),
            U.notice('info', 'shield', h('b', null, '생활기록부에는 장애명·진단명을 쓰지 않습니다. '), "도움을 받은 정도는 '교사의 안내에 따라', '교사와 함께'처럼 풀어 씁니다. 목표 문장은 IEP에 적은 그대로 넣어도 됩니다."),
            tabs,
            ...cards,
            h('section', { class: 'card' },
              h('div', { class: 'card-head' }, S.tile('doc', 'gray', 32), h('div', { class: 'grow' }, h('h2', null, '보호자 통보용 평가 결과'), h('p', null, '학기말 평가 결과를 알리는 글입니다. 생활기록부가 아니므로 목표와 도달 정도를 그대로 적습니다.')),
                U.btn('복사', { small: true, icon: 'copy', onClick: async () => { const t = IEP.notice(no); if (!t) return; U.toast((await S.copy(t)) ? '복사했습니다.' : '복사하지 못했습니다.'); } })),
              noticeBox),
            h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, U.btn('다음: 행발', { kind: 'soft', icon: 'chevron', onClick: () => S.app.go('behavior') }))))));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
