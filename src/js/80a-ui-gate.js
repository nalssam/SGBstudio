/* 입장: 초등·중등·고등을 고르면 그 학교급의 작성 순서와 규칙으로 들어간다. 반(작업 공간) 바꾸기 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const RU = S.rules;

  const enter = (school, grade, role, freeSem, course) => {
    store.enter({ school, grade, role, freeSem, course });
    S.app.gateOpen = false;
    if (RU.level(school).kinder) { /* 유치원은 성취기준 자료가 없다 */ } else S.data.load(school === 'special' ? store.state.meta.course : school).catch(() => {});
    const m = store.state.meta;
    S.app.go(m.role === 'homeroom' ? 'activity' : RU.views(school, m.role)[0]);
    U.toast(`${RU.level(school).name} ${RU.gradeText(m)}${school === 'kinder' ? '으로' : '(으)로'} 시작합니다.`);
  };

  function levelCard(L) {
    const m = store.state.meta;
    let role = L.roles ? (m.school === L.id ? m.role : 'both') : 'both';
    let free = m.school === 'mid' ? m.freeSem : true;
    const roleSeg = L.roles ? h('div', { class: 'gate-row' }, h('span', { class: 'label' }, '맡은 일'),
      U.seg(RU.ROLES.map((r) => ({ value: r.id, label: r.name })), role, (v) => { role = v; }, '맡은 일')) : null;
    const freeBox = L.id === 'mid' ? h('label', { class: 'gate-free' }, h('input', { type: 'checkbox', checked: free, onChange: (e) => { free = e.target.checked; } }),
      h('span', null, h('b', null, '1학년 자유학기 '), '전 과목 세특 · 자유학기활동 1,000자')) : null;
    const gbtn = (g, course, unit) => h('button', { type: 'button', class: 'gate-grade', dataset: { school: L.id, grade: String(g), course: course || '' }, onClick: () => enter(L.id, g, role, free, course) }, h('b', null, String(g)), unit);
    const grades = L.special
      ? h('div', { class: 'gate-courses' }, RU.COURSES.map((c) => h('div', { class: 'gate-course' }, h('span', { class: 'tiny muted' }, c.name.replace(' 과정', '')),
        h('div', { class: 'gate-grades', role: 'group', 'aria-label': c.name + ' 학년' }, c.grades.map((g) => gbtn(g, c.id, '학년'))))))
      : h('div', { class: 'gate-grades', role: 'group', 'aria-label': L.name + (L.kinder ? ' 학급연령' : ' 학년') },
        store.GRADES[L.id].map((g) => (L.kinder ? h('button', { type: 'button', class: 'gate-grade', dataset: { school: L.id, grade: String(g) }, onClick: () => enter(L.id, g, role, free) }, '만 ', h('b', null, String(g)), '세') : gbtn(g, null, '학년'))));
    const art = root.SGB_ART && root.SGB_ART[L.id];
    const card = h('section', { class: 'gate-card', dataset: { level: L.id } },
      art ? h('div', { class: 'gate-art', 'aria-hidden': 'true' }, h('img', { src: art, alt: '' })) : null,
      h('div', { class: 'gate-top' }, S.tile(L.icon, L.tone, 52), h('div', null, h('h2', null, L.name), h('p', null, L.tagline))),
      h('ol', { class: 'gate-flow' }, L.flow.map((f) => h('li', null, f))),
      h('ul', { class: 'gate-points' }, L.points.map((p) => h('li', null, S.icon('check', 14), h('span', null, p)))),
      h('div', { class: 'gate-pick' }, roleSeg, freeBox, h('div', { class: 'gate-row' }, h('span', { class: 'label' }, L.kinder ? '학급연령을 골라 시작' : L.special ? '과정과 학년을 골라 시작' : '학년을 골라 시작'), grades)));
    tilt(card);
    return card;
  }
  // 마우스를 따라 살짝 기울고 빛이 따라온다(움직임 줄이기 설정이면 끈다)
  const calm = () => root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function tilt(el) {
    el.addEventListener('pointermove', (e) => {
      if (calm() || e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      el.style.transform = `perspective(900px) rotateX(${((0.5 - y) * 4).toFixed(2)}deg) rotateY(${((x - 0.5) * 5).toFixed(2)}deg) translateY(-3px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  }

  // 사전 준비물: 시작하기 전에 챙기면 한 번에 끝나는 자료들과 실습용 가상 자료
  const PRACTICE = [
    { id: 'elem', file: 'practice-elem6.zip', label: '초6', sub: '10과목' },
    { id: 'mid', file: 'practice-mid3.zip', label: '중3', sub: '8과목' },
    { id: 'high', file: 'practice-high1.zip', label: '고1', sub: '6과목' },
  ];
  U.practiceUrl = (file) => ((S.env.artifact || S.env.canvas) ? 'https://sgbstudio.vercel.app/' : '') + 'practice/' + file;
  function prepPanel() {
    const ITEMS = [
      ['doc', 'indigo', '평가계획서', 'HWP·HWPX·PDF', '교과 성취기준과 단계별 기준(루브릭)을 읽어 평가 항목을 만듭니다.', '교과 필수'],
      ['table', 'teal', '학생별 평가 기록', '엑셀·CSV', '매우 잘함·보통 체크표, 수행평가 점수, 구글 설문 퀴즈 결과', '권장'],
      ['file', 'blue', '학생 답변·산출물', 'PDF·엑셀', '서술형 답안지, 브리스크 등 챗봇 대화 기록, 학생 제출물', '있으면'],
      ['sparkle', 'orange', '창체 계획서·활동 기록', '한글·엑셀', '연간 활동 계획과 동아리·진로 활동 메모', '담임'],
      ['heart', 'pink', '행발 관찰 기록', '엑셀', '교사의 관찰 메모와 특성 체크(배려·책임 등)', '담임 필수'],
      ['wand', 'purple', 'AI 계정', '', '제미나이·클로드·챗GPT. 없어도 기준 문장으로 초안이 나옵니다.', '선택'],
    ];
    return h('aside', { class: 'gate-prep', 'aria-label': '사전 준비물' },
      h('div', { class: 'prep-head' }, h('span', { class: 'prep-badge' }, S.icon('list', 13), '사전 준비물'), h('h2', null, '시작 전에 챙겨 두세요'), h('p', null, '모아서 한꺼번에 올리면 모든 학생의 생기부 초안이 한 번에 끝납니다.')),
      h('ol', { class: 'prep-list' }, ITEMS.map(([icon, tone, name, fmt, desc, need]) => h('li', null, S.tile(icon, tone, 30),
        h('div', { class: 'grow' }, h('div', { class: 'prep-name' }, h('b', null, name), h('span', { class: 'prep-fmt' }, fmt), h('span', { class: 'prep-need' + (/필수/.test(need) ? ' must' : '') }, need)), h('p', null, desc))))),
      h('div', { class: 'prep-try' }, h('b', null, '실습용 가상 자료로 먼저 해 보기'), h('p', null, '가상 학생 20명의 평가계획서·체크표·퀴즈·답안·대화 기록·창체·행발 파일 묶음입니다.'),
        h('div', { class: 'prep-dl' }, PRACTICE.map((x) => h('a', { class: 'btn soft small', href: U.practiceUrl(x.file), download: S.env.artifact || S.env.canvas ? null : x.file, target: '_blank', rel: 'noopener', dataset: { practice: x.id } }, S.icon('download', 14), `${x.label} · ${x.sub}`)))),
      h('p', { class: 'prep-foot' }, S.icon('lock', 13), ' 이름이 든 파일도 괜찮습니다. 번호를 찾는 데만 쓰고 저장하지 않습니다.'));
  }

  S.views.gate = {
    head: () => ({}),
    render(el) {
      const ws = store.workspaces();
      const cur = store.state.meta;
      const resume = ws.length ? h('section', { class: 'gate-resume' }, h('span', { class: 'label' }, '이어서 하기'),
        h('div', { class: 'row tight' }, ws.sort((a, b) => b.updated - a.updated).slice(0, 8).map((w) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(w.id === cur.ws && cur.level), onClick: () => {
          if (w.id === cur.ws) { cur.level = true; S.app.gateOpen = false; store.touch(); S.app.go('start'); return; }
          if (store.switchWs(w.id)) { S.app.gateOpen = false; S.data.load(store.state.meta.school).catch(() => {}); S.app.go('start'); } else U.toast('그 반의 자료를 찾지 못했습니다.', 'bad');
        } }, store.wsLabel(w))))) : null;
      S.add(el, h('div', { class: 'gate' },
        h('div', { class: 'gate-head' },
          h('div', { class: 'gate-brand' }, S.tile('doc', 'blue', 40), h('div', null, h('b', null, '생기부 초안 스튜디오'), h('small', null, `${RU.YEAR} 학교생활기록부 기재요령 반영`))),
          h('h1', null, '어느 학교의 생활기록부를 쓰시나요?'),
          S.svg('<svg class="draw-line" viewBox="0 0 220 14" aria-hidden="true"><path d="M4 9 C 50 2, 90 13, 130 7 S 196 3, 216 8"/></svg>'),
          h('p', null, '학교급마다 항목 이름, 글자 수, 쓰는 순서가 다릅니다. 고르신 학교급에 맞춰 화면과 점검 규칙이 바뀝니다.')),
        h('div', { class: 'gate-main' }, h('div', { class: 'stack' }, h('div', { class: 'gate-grid' }, ['elem', 'mid', 'high'].map((k) => levelCard(RU.level(k)))),
          h('div', { class: 'gate-more' }, ['kinder', 'special'].map((k) => levelCard(RU.level(k))))), prepPanel()),
        resume,
        h('div', { class: 'gate-foot' },
          h('span', null, S.icon('lock', 14), '로그인 없음 · 학생 이름 없이 번호로만 · 자료는 이 브라우저에만'),
          h('span', null, S.icon('shield', 14), '평가는 선생님이, 문장은 초안까지. AI 글은 사실과 대조해 고친 뒤 옮깁니다.'),
          h('span', { class: 'ver', title: '지금 열린 판 번호' }, 'v' + S.version))));
    },
  };

  // 사이드바의 학교급 단추: 반 바꾸기·새 반·학교급 다시 고르기
  U.classMenu = (anchor) => {
    const m = store.state.meta;
    const ws = store.workspaces().filter((w) => w.id !== m.ws).sort((a, b) => b.updated - a.updated).slice(0, 8);
    U.menu(anchor, [
      ...ws.map((w) => ({ label: store.wsLabel(w) + '(으)로 바꾸기', icon: 'swap', onClick: () => {
        if (store.switchWs(w.id)) { S.data.load(store.state.meta.school).catch(() => {}); U.toast(store.classLabel() + '(으)로 바꿨습니다.'); S.app.show(S.app.view); } else U.toast('그 반의 자료를 찾지 못했습니다.', 'bad');
      } })),
      { label: '새 반 만들기', icon: 'plus', onClick: () => U.newClassModal() },
      { label: '학교급·학년 다시 고르기', icon: 'layers', onClick: () => { S.app.gateOpen = true; S.app.go('gate'); } },
    ]);
  };

  U.newClassModal = () => {
    const m = store.state.meta;
    const klass = h('input', { class: 'inp', style: { width: '90px' }, value: '', placeholder: '예: 3', 'aria-label': '반' });
    const tag = h('input', { class: 'inp', value: m.tag || '', placeholder: m.school === 'elem' ? '비워 두어도 됩니다' : '예: 국어, 통합과학', 'aria-label': '꼬리표' });
    const plan = h('input', { type: 'checkbox', checked: store.state.subjects.length > 0 && m.school !== 'elem' });
    const md = U.modal({
      title: '새 반 만들기', icon: 'plus', tone: 'blue',
      lead: '지금 반의 자료는 그대로 보관됩니다. 사이드바의 학교급 단추에서 언제든 오갈 수 있습니다.',
      body: h('div', { class: 'stack' },
        U.field(`${store.SCHOOLS[m.school]} ${m.grade}학년 · 반`, h('div', { class: 'row tight' }, klass, h('span', { class: 'muted' }, '반'))),
        U.field('꼬리표', tag, '과목 선생님은 과목 이름을 적어 두면 반 목록에서 구분하기 쉽습니다.'),
        store.state.subjects.length ? h('label', { class: 'row tight small' }, plan, h('span', null, h('b', null, '평가 설정 그대로 가져가기 '), `(${store.state.subjects.length}과목 · 평가 항목과 단계 기준. 평가 값과 초안은 비움)`)) : null),
      foot: [U.btn('취소', { onClick: () => md.close() }), U.btn('만들기', { kind: 'primary', icon: 'check', onClick: () => {
        store.newWs({ klass: klass.value.trim(), tag: tag.value.trim(), plan: plan.checked });
        md.close();
        U.toast(store.classLabel() + '을(를) 만들었습니다.');
        S.app.go(store.state.subjects.length ? 'grade' : 'start');
      } })],
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
