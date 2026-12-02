/* 상태와 저장: 모든 자료는 이 브라우저의 저장소에만 둔다(서버 전송 없음) */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const R = S.rubric;
  const KEY = 'sgb.state.v1';

  const SCHOOLS = { elem: '초등학교', mid: '중학교', high: '고등학교', kinder: '유치원', special: '특수교육' };
  // 유치원은 학급연령(만 3·4·5세), 특수교육은 과정마다 학년(meta.course)
  const GRADES = { elem: [1, 2, 3, 4, 5, 6], mid: [1, 2, 3], high: [1, 2, 3], kinder: [3, 4, 5], special: [1, 2, 3, 4, 5, 6] };
  const ACT_AREAS = ['auto', 'club', 'career', 'serve', 'free']; // free: 중학교 1학년 자유학기활동
  const WS_KEY = 'sgb.ws.v1'; // 반(작업 공간) 목록

  function blank() {
    const p = R.preset('k4');
    return {
      v: 1,
      // level: 입장 화면에서 학교급을 골랐는가 · role: 중·고 담당 역할 · freeSem: 중1 자유학기 · ws: 작업 공간 번호 · tag: 반 이름 옆 꼬리표(예: 국어)
      // aiAsked: AI 연결 단계를 한 번 보았는가(건너뛰어도 다시 묻지 않는다)
      // course: 특수교육의 과정(elem·mid·high)
      meta: { school: 'elem', grade: 3, klass: '1', semester: 1, count: 25, demo: false, started: false, level: false, role: 'both', freeSem: false, ws: S.uid('w'), tag: '', aiAsked: false, course: 'elem' },
      scale: { preset: p.id, labels: p.labels.slice(), tones: p.tones.slice() },
      subjects: [],
      grades: {},
      notes: {},
      drafts: { subj: {}, act: { auto: {}, club: {}, career: {}, serve: {}, free: {} }, beh: {} },
      beh: {},
      custom: { act: { auto: [], club: [], career: [], serve: [], free: [] } },
      subjNotes: {}, // 세특 관찰 메모: {과목id: {번호: 글}}
      evidence: {}, // 학생 자료에서 가져온 근거 글(AI가 참고): {'s:과목id'|'beh'|'act:영역': {번호: [{ from, t }]}}
      // 개별화교육계획(특수교육): areas 교과·일상생활 활동 영역 · stu {번호: {영역id: { goals: [{ t 목표, r 수행 정도, note }], note }}}
      iep: { areas: [], stu: {} },
      // fill: 평가하지 않은 항목을 어떤 단계로 쓸지('auto' 기본 단계 · 'none' 쓰지 않음 · 단계 번호)
      opts: { length: 'all', prefix: 'colon', semTag: false, batch: 4, fill: 'auto' },
      ui: { subject: null, student: 1, gradeMode: 'item', actArea: 'auto', subjView: 'student' },
      // 나이스 자동 입력(키보드 매크로) 설정. 화면을 읽지 않고 키만 보내므로 학생 이름은 다루지 않는다.
      // skip: 나이스에 줄은 있으나 입력하지 않는 번호(전출 등) · gone: 나이스 목록에 줄이 없는 번호
      // next: 다음 학생 칸으로 가는 키 · edit: 칸에 들어가기 위해 먼저 누르는 키 · save: 끝난 뒤(ask 직접 · click 저장 버튼 위치 클릭 · keys 저장 키)
      neis: { skip: [], gone: [], next: 'tab', nextCount: 1, nextKeys: '', edit: '', delay: 400, replace: false, skipFlag: true, skipOver: true, save: 'ask', saveKeys: '', confirmSave: true, col: '', from: 1 },
    };
  }

  const store = (S.store = { SCHOOLS, GRADES, ACT_AREAS, state: blank(), listeners: [], savedAt: null, persistent: true });

  // 저장된 자료에 빠진 칸이 있어도 깨지지 않게 기본값을 채운다
  function normalize(raw) {
    const base = blank();
    const st = Object.assign(base, raw || {});
    st.meta = Object.assign(blank().meta, raw && raw.meta);
    st.scale = Object.assign(blank().scale, raw && raw.scale);
    st.opts = Object.assign(blank().opts, raw && raw.opts);
    st.ui = Object.assign(blank().ui, raw && raw.ui);
    st.neis = Object.assign(blank().neis, raw && raw.neis);
    for (const k of ['skip', 'gone']) st.neis[k] = Array.isArray(st.neis[k]) ? st.neis[k].map((n) => parseInt(n, 10)).filter((n) => n > 0) : [];
    st.drafts = Object.assign({ subj: {}, act: {}, beh: {} }, raw && raw.drafts);
    st.drafts.act = st.drafts.act || {};
    st.custom = Object.assign({ act: {} }, raw && raw.custom);
    st.custom.act = st.custom.act || {};
    for (const a of ACT_AREAS) {
      st.drafts.act[a] = st.drafts.act[a] || {};
      st.custom.act[a] = st.custom.act[a] || [];
    }
    for (const k of ['grades', 'notes', 'beh', 'evidence', 'subjNotes']) st[k] = st[k] && typeof st[k] === 'object' ? st[k] : {};
    st.iep = Object.assign({ areas: [], stu: {} }, raw && raw.iep);
    if (!Array.isArray(st.iep.areas)) st.iep.areas = [];
    if (!st.iep.stu || typeof st.iep.stu !== 'object') st.iep.stu = {};
    st.drafts.subj = st.drafts.subj || {};
    st.drafts.beh = st.drafts.beh || {};
    st.subjects = Array.isArray(st.subjects) ? st.subjects : [];
    st.meta.count = S.clamp(parseInt(st.meta.count, 10) || 25, 1, 45);
    return st;
  }

  store.load = () => {
    const raw = S.ls.get(KEY);
    if (!raw) return false;
    try {
      store.state = normalize(JSON.parse(raw));
      return true;
    } catch (e) {
      return false;
    }
  };
  const write = () => {
    store.persistent = S.ls.set(KEY, JSON.stringify(store.state));
    store.savedAt = Date.now();
    touchIndex();
    for (const fn of store.listeners) fn();
  };

  // ── 작업 공간(반) ───────────────────────────────────────────────────
  // 중·고 과목 선생님은 여러 반의 세특을 씁니다. 지금 반은 KEY에, 다른 반은 'sgb.ws.<번호>'에 둡니다.
  const readIndex = () => { try { const v = JSON.parse(S.ls.get(WS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const entryOf = (st) => ({ id: st.meta.ws, school: st.meta.school, grade: st.meta.grade, klass: st.meta.klass, semester: st.meta.semester, tag: st.meta.tag || '', count: st.meta.count, course: st.meta.course, updated: Date.now() });
  function touchIndex() {
    const st = store.state;
    if (!st.meta.level || st.meta.demo) return;
    const list = readIndex();
    const i = list.findIndex((x) => x.id === st.meta.ws);
    const e = entryOf(st);
    if (i >= 0) list[i] = e; else list.push(e);
    S.ls.set(WS_KEY, JSON.stringify(list));
  }
  store.wsLabel = (e) => (e.school === 'kinder' || e.school === 'special'
    ? `${SCHOOLS[e.school]} ${S.rules.gradeText(e)} ${e.klass || '?'}반${e.tag ? ' ' + e.tag : ''}`
    : `${(SCHOOLS[e.school] || '').replace('학교', '')} ${e.grade}-${e.klass || '?'}${e.tag ? ' ' + e.tag : ''}`);
  // 자료가 남아 있는 반만(지금 반 또는 보관된 반)
  store.workspaces = () => readIndex().filter((e) => e.id === store.state.meta.ws || S.ls.get('sgb.ws.' + e.id));
  const stash = () => {
    store.saveNow();
    const st = store.state;
    if (!st.meta.level || st.meta.demo) return;
    S.ls.set('sgb.ws.' + st.meta.ws, JSON.stringify(st));
  };
  store.switchWs = (id) => {
    if (id === store.state.meta.ws) return true;
    const raw = S.ls.get('sgb.ws.' + id);
    if (!raw) return false;
    stash();
    store.state = normalize(JSON.parse(raw));
    S.ls.del('sgb.ws.' + id); // 지금 반은 KEY에만 둔다
    write();
    return true;
  };
  // 새 반: plan이면 과목·평가 설정(척도, 평가 항목)을 그대로 가져간다(평가 값과 초안은 비움)
  store.newWs = ({ klass, tag, plan }) => {
    stash();
    const old = store.state;
    const st = blank();
    st.meta = Object.assign(st.meta, { school: old.meta.school, grade: old.meta.grade, semester: old.meta.semester, role: old.meta.role, freeSem: old.meta.freeSem, level: true, started: true, klass: String(klass || ''), tag: tag == null ? old.meta.tag : tag, count: old.meta.count });
    st.opts = JSON.parse(JSON.stringify(old.opts));
    st.meta.aiAsked = old.meta.aiAsked;
    st.neis = Object.assign(JSON.parse(JSON.stringify(old.neis)), { skip: [], gone: [] }); // 이동 방식은 이어 쓰고, 전출 번호는 반마다 다르다
    if (plan) {
      st.scale = JSON.parse(JSON.stringify(old.scale));
      st.subjects = JSON.parse(JSON.stringify(old.subjects));
      st.ui.subject = st.subjects[0] ? st.subjects[0].id : null;
    }
    store.state = st;
    write();
  };
  store.removeWs = (id) => {
    if (id === store.state.meta.ws) return false;
    S.ls.del('sgb.ws.' + id);
    S.ls.set(WS_KEY, JSON.stringify(readIndex().filter((x) => x.id !== id)));
    return true;
  };
  store.saveSoon = S.debounce(write, 400);
  store.saveNow = () => store.saveSoon.flush();
  store.touch = () => store.saveSoon();
  store.onSave = (fn) => store.listeners.push(fn);
  store.reset = () => {
    const keep = store.state.meta;
    store.state = blank();
    // 학교급 선택과 작업 공간 번호는 남긴다(다시 입장 화면으로 보내지 않음)
    Object.assign(store.state.meta, { school: keep.school, grade: keep.grade, level: keep.level && !keep.demo, role: keep.role, freeSem: keep.freeSem, ws: keep.ws, tag: keep.tag, aiAsked: keep.aiAsked });
    write();
  };
  // 입장 화면에서 학교급·학년을 골랐을 때
  store.enter = ({ school, grade, role, freeSem, course }) => {
    const old = store.state;
    const keepDemo = old.meta.demo && school === 'elem' && +grade === 3;
    if (old.meta.demo && !keepDemo) store.state = blank();
    else if (!old.meta.demo && old.meta.level && old.meta.school !== school && (old.subjects.length || store.progress().drafts)) {
      stash(); // 다른 학교급으로 바꾸면 지금 반은 보관하고 새 반을 연다
      store.state = blank();
    } else if (!old.meta.demo && old.meta.school !== school) {
      S.ls.set(WS_KEY, JSON.stringify(readIndex().filter((x) => x.id !== old.meta.ws))); // 빈 반은 목록에서 뺀다
      store.state = blank();
    }
    const m = store.state.meta;
    Object.assign(m, { school, grade: +grade, level: true, started: true });
    if (school === 'special') m.course = course || m.course || 'elem';
    m.role = S.rules.level(school).roles ? role || m.role || 'both' : 'both';
    m.freeSem = school === 'mid' && +grade === 1 ? (freeSem == null ? !!m.freeSem : !!freeSem) : false;
    if (!store.state.subjects.length) { // 새로 시작하는 반은 학교급에 맞는 척도로
      const p = R.preset(S.rules.level(school).scale);
      store.state.scale = { preset: p.id, labels: p.labels.slice(), tones: p.tones.slice() };
    }
    write();
  };
  store.level = () => S.rules.level(store.state.meta.school);
  // 행발 키워드 은행의 낱말들
  store.behKeys = () => (S.behBank ? S.behBank().groups.flatMap((g) => g.keys.map((k) => k.k)) : []);
  // 이 반에서 쓰는 창체 영역
  store.actAreas = () => {
    const m = store.state.meta;
    const list = ['auto', 'club', 'career', 'serve'];
    if (m.school === 'mid' && m.freeSem) list.push('free');
    return list;
  };
  store.exportJson = () => JSON.stringify({ app: 'saenggibu-draft', exportedAt: new Date().toISOString(), state: store.state }, null, 1);
  store.importJson = (text) => {
    const data = JSON.parse(text);
    const st = data && data.state ? data.state : data;
    if (!st || typeof st !== 'object' || !st.meta || !Array.isArray(st.subjects)) throw new Error('이 앱의 백업 파일이 아닙니다.');
    store.state = normalize(st);
    write();
  };

  // ── 조회 ────────────────────────────────────────────────────────────
  store.students = () => Array.from({ length: store.state.meta.count }, (_, i) => i + 1);
  store.subject = (id) => store.state.subjects.find((s) => s.id === id) || null;
  store.currentSubject = () => store.subject(store.state.ui.subject) || store.state.subjects[0] || null;
  store.items = () => store.state.subjects.flatMap((s) => s.items);
  store.schoolLabel = () => SCHOOLS[store.state.meta.school];
  store.classLabel = () => {
    const m = store.state.meta;
    return `${SCHOOLS[m.school]} ${S.rules.gradeText(m)} ${m.klass ? m.klass + '반' : ''}${m.tag ? ' ' + m.tag : ''} · ${m.semester}학기`.replace(/\s+/g, ' ');
  };
  store.levelOf = (itemId, no) => {
    const g = store.state.grades[itemId];
    const v = g ? g[no] : null;
    return v == null ? null : v;
  };
  // 평가하지 않은 항목을 쓸 단계. 기본은 '도달' 단계(4단계라면 잘함), 없으면 가운데 단계. 쓰지 않기로 했으면 null.
  store.defaultFill = () => {
    const sc = store.state.scale;
    const i = (sc.tones || []).indexOf('plain');
    return i >= 0 && i < sc.labels.length ? i : Math.floor((sc.labels.length - 1) / 2);
  };
  store.fillLevel = () => {
    const f = store.state.opts.fill;
    if (f === 'none') return null;
    if (typeof f === 'number' && f >= 0 && f < store.state.scale.labels.length) return f;
    return store.defaultFill();
  };
  // 2022 개정 교육과정 적용 학년(2026학년도 기준: 중3·고3은 2015 개정)
  store.is2015 = () => {
    const m = store.state.meta;
    return (m.school === 'mid' || m.school === 'high') && +m.grade === 3;
  };
  // 영역별 글자 수 한도(2026 학교생활기록부 기재요령). 초등은 한도 없음.
  store.limit = (kind) => {
    const m = store.state.meta;
    if (m.school === 'special') return kind === 'daily' ? 0 : S.rules.limit(m.course || 'elem', kind === 'iep' ? 'subj' : kind); // 과정의 글자 수 한도를 따른다
    return S.rules.limit(m.school, kind);
  };
  store.gradeText = () => S.rules.gradeText(store.state.meta);

  // ── 변경 ────────────────────────────────────────────────────────────
  store.addSubject = (name) => {
    const st = store.state;
    let s = st.subjects.find((x) => x.name === name);
    if (!s) {
      s = { id: S.uid('s'), name, items: [] };
      st.subjects.push(s);
    }
    st.ui.subject = s.id;
    store.touch();
    return s;
  };
  store.removeSubject = (id) => {
    const st = store.state;
    const s = store.subject(id);
    if (!s) return;
    for (const it of s.items) delete st.grades[it.id];
    delete st.notes[id];
    delete st.drafts.subj[id];
    if (st.evidence) delete st.evidence['s:' + id];
    st.subjects = st.subjects.filter((x) => x.id !== id);
    if (st.ui.subject === id) st.ui.subject = st.subjects[0] ? st.subjects[0].id : null;
    store.touch();
  };
  store.newItem = (data) => {
    const scale = store.state.scale;
    const item = Object.assign({ id: S.uid('i'), area: '', unit: '', stds: [], element: '', method: '', period: '', levels: [], auto: true, use: true }, data);
    if (!item.levels || item.levels.length !== scale.labels.length || item.levels.every((x) => !x)) {
      item.levels = R.forItem(item, scale);
      item.auto = true;
    }
    return item;
  };
  store.addItem = (subjectId, data) => {
    const s = store.subject(subjectId);
    if (!s) return null;
    const item = store.newItem(data);
    s.items.push(item);
    store.touch();
    return item;
  };
  store.removeItem = (subjectId, itemId) => {
    const s = store.subject(subjectId);
    if (!s) return;
    s.items = s.items.filter((i) => i.id !== itemId);
    delete store.state.grades[itemId];
    store.touch();
  };
  store.setGrade = (itemId, no, level) => {
    const g = (store.state.grades[itemId] = store.state.grades[itemId] || {});
    if (level == null) delete g[no];
    else g[no] = level;
    store.touch();
  };
  // 평가 값이 바뀌면 그 과목 초안은 '다시 만들기 필요'로 표시
  store.markStale = (subjectId, no) => {
    const d = store.state.drafts.subj[subjectId];
    if (d && d[no] && d[no].t) d[no].stale = true;
  };

  // 척도 바꾸기: 기준 문장과 평가 값을 새 단계 수에 맞춰 옮긴다
  store.setScale = (labels, presetId) => {
    const st = store.state;
    const from = st.scale.labels.length;
    const to = labels.length;
    const preset = presetId ? R.preset(presetId) : R.matchPreset(labels);
    st.scale = { preset: preset ? preset.id : 'custom', labels: labels.slice(), tones: preset ? preset.tones.slice() : R.tonesFor(to) };
    if (from !== to && typeof st.opts.fill === 'number') st.opts.fill = 'auto'; // 단계 수가 바뀌면 기본 단계로 되돌린다
    for (const s of st.subjects) {
      for (const it of s.items) {
        if (it.auto) it.levels = R.forItem(it, st.scale);
        else if (it.levels.length !== to) it.levels = R.remapLevels(it.levels, to);
      }
    }
    if (from !== to) {
      for (const id in st.grades) for (const no in st.grades[id]) st.grades[id][no] = R.remapIndex(st.grades[id][no], from, to);
    }
    store.touch();
  };

  store.setCount = (n) => {
    const st = store.state;
    st.meta.count = S.clamp(parseInt(n, 10) || 1, 1, 45);
    if (st.ui.student > st.meta.count) st.ui.student = 1;
    store.touch();
  };

  store.draft = (kind, key, no) => {
    const d = store.state.drafts;
    const bag = kind === 'beh' ? d.beh : kind === 'act' ? d.act[key] : (d.subj[key] = d.subj[key] || {});
    return (bag && bag[no]) || null;
  };
  store.setDraft = (kind, key, no, patch) => {
    const d = store.state.drafts;
    const bag = kind === 'beh' ? d.beh : kind === 'act' ? (d.act[key] = d.act[key] || {}) : (d.subj[key] = d.subj[key] || {});
    const cur = bag[no] || { t: '', src: 'rule' };
    bag[no] = Object.assign(cur, patch);
    if (!bag[no].t) delete bag[no];
    store.touch();
    return bag[no];
  };
  // 초안을 통째로 바꿔 놓는다(되돌리기에 쓴다). prev가 없으면 지운다
  store.putDraft = (kind, key, no, prev) => {
    const d = store.state.drafts;
    const bag = kind === 'beh' ? d.beh : kind === 'act' ? (d.act[key] = d.act[key] || {}) : (d.subj[key] = d.subj[key] || {});
    if (prev && prev.t) bag[no] = Object.assign({}, prev);
    else delete bag[no];
    store.touch();
  };

  // 작성 현황
  store.progress = () => {
    const st = store.state;
    const nos = store.students();
    const items = store.items().filter((i) => i.use !== false);
    let graded = 0;
    for (const it of items) for (const no of nos) if (store.levelOf(it.id, no) != null) graded += 1;
    let drafts = 0;
    const count = (bag) => {
      let n = 0;
      for (const no of nos) { const d = bag && bag[no]; if (d && d.t) n += 1; }
      drafts += n;
      return n;
    };
    let subj = 0;
    for (const s of st.subjects) subj += count(st.drafts.subj[s.id]);
    for (const a of ACT_AREAS) count(st.drafts.act[a]);
    count(st.drafts.beh);
    // subj: 교과 초안이 있는 칸, subjCells: 학생 수 × 과목 수
    return { students: nos.length, items: items.length, gradeCells: items.length * nos.length, graded, drafts, subj, subjCells: nos.length * st.subjects.length };
  };

  // 평가계획서의 요약 줄('▣ 2학기 문항수: 국어(3), 사회(2)…')이 과목으로 잘못 들어간 것을 지운다.
  // 이름에 '(수)'가 둘 이상 든 긴 글이고, 평가 값도 초안도 없을 때만 지운다.
  store.dropJunkSubjects = () => {
    const st = store.state;
    const junk = st.subjects.filter((s) => {
      const name = String(s.name || '');
      if (!(name.length > 20 && /[(（]\s*\d+\s*[)）][^()（）]*[(（]\s*\d+\s*[)）]/.test(name))) return false;
      const graded = s.items.some((it) => st.grades[it.id] && Object.keys(st.grades[it.id]).length);
      const drafted = Object.values(st.drafts.subj[s.id] || {}).some((d) => d && d.t);
      return !graded && !drafted;
    });
    for (const s of junk) store.removeSubject(s.id);
    return junk.map((s) => s.name);
  };

  // ── 예시 자료 ───────────────────────────────────────────────────────
  const DEMO = [
    ['국어', [
      ['듣기·말하기', '4국01-04', '상황과 상대의 입장을 이해하고 예의를 지키며 대화한다.', '상대의 입장을 생각하며 예의 바르게 대화하기', '구술·관찰', '4월'],
      ['쓰기', '4국03-01', '중심 문장과 뒷받침 문장을 갖추어 문단을 쓰고, 문장과 문단을 중심으로 고쳐 쓴다.', '중심 문장과 뒷받침 문장을 갖추어 문단 쓰기', '서술·논술', '5월'],
      ['문학', '4국05-04', '감각적 표현에 유의하여 작품을 감상하고, 감각적 표현을 활용하여 자신의 생각이나 감정을 표현한다.', '감각적 표현을 살려 시를 낭송하고 생각 표현하기', '발표', '6월'],
    ]],
    ['수학', [
      ['수와 연산', '4수01-03', '세 자리 수의 덧셈과 뺄셈의 계산 원리를 이해하고 그 계산을 할 수 있다.', '세 자리 수의 덧셈과 뺄셈 계산하기', '서술·논술', '4월'],
      ['도형과 측정', '4수03-02', '각과 직각을 이해하고, 직각과 비교하는 활동을 통하여 예각과 둔각을 구별할 수 있다.', '예각과 둔각 구별하기', '실기', '5월'],
      ['자료와 가능성', '4수04-01', '자료를 수집하여 그림그래프나 막대그래프로 나타내고 해석할 수 있다.', '자료를 막대그래프로 나타내고 해석하기', '프로젝트', '6월'],
    ]],
    ['사회', [
      ['우리가 사는 곳', '4사01-02', '주변의 여러 장소를 살펴보고, 우리가 사는 곳을 더 살기 좋은 곳으로 만드는 방안을 탐색한다.', '우리가 사는 곳을 더 살기 좋게 만드는 방안 제안하기', '프로젝트', '4월'],
      ['지도로 만나는 우리 지역', '4사05-02', '지도에서 우리 지역의 위치를 파악하고, 우리 지역의 지리 정보를 탐색한다.', '지도에서 우리 지역의 위치와 정보 찾기', '실기', '6월'],
    ]],
    ['과학', [
      ['힘과 우리 생활', '4과01-03', '무게를 정확히 비교하기 위해서는 저울이 필요함을 알고, 저울을 사용해 무게를 비교할 수 있다.', '저울로 물체의 무게 비교하기', '실험·실습', '4월'],
      ['동물의 생활', '4과02-01', '여러 가지 동물을 관찰하여 특징에 따라 동물을 분류할 수 있다.', '동물을 특징에 따라 분류하기', '관찰', '5월'],
    ]],
  ];
  // 같은 결과가 나오는 간단한 난수
  const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

  store.loadDemo = () => {
    const st = blank();
    Object.assign(st.meta, { school: 'elem', grade: 3, klass: '2', semester: 1, count: 24, demo: true, started: true });
    store.state = st;
    for (const [name, items] of DEMO) {
      const s = store.addSubject(name);
      for (const [area, code, text, element, method, period] of items) store.addItem(s.id, { area, stds: [{ code, text }], element, method, period });
    }
    const rand = rng(20260301);
    const n = st.scale.labels.length;
    const ability = store.students().map(() => rand());
    for (const s of st.subjects) {
      for (const it of s.items) {
        for (const no of store.students()) {
          if (no === 24 && s.name === '과학') continue; // 아직 평가하지 않은 칸도 보이게
          const v = ability[no - 1] * 0.7 + rand() * 0.45;
          const lv = v > 0.78 ? 0 : v > 0.48 ? 1 : v > 0.22 ? 2 : 3;
          store.setGrade(it.id, no, Math.min(n - 1, lv));
        }
      }
    }
    const E = S.engine;
    if (E) {
      for (const no of [1, 2, 3, 4, 5, 6]) {
        for (const s of st.subjects) {
          const t = E.subjectDraft(s, no);
          if (t) store.setDraft('subj', s.id, no, { t, src: 'rule' });
        }
      }
      const bank = root.SGB_BANK;
      if (bank) {
        const a = bank.act.auto.groups;
        for (const no of store.students()) {
          store.setDraft('act', 'auto', no, { t: S.ko.joinSentences([a[0].s[(no + 1) % 6], a[3].s[no % 8]]), src: 'rule' });
        }
        const c = bank.act.career.groups;
        for (const no of [1, 2, 3, 4, 5, 6, 7, 8]) store.setDraft('act', 'career', no, { t: S.ko.joinSentences([c[0].s[no % 4], c[1].s[no % 6]]), src: 'rule' });
        const picks = [['배려심', '성실함', '친화력'], ['책임감', '발표력', '규칙 준수', '창의성'], ['명랑함', '협동심', '집중 시간 늘리기']];
        picks.forEach((keys, i) => {
          st.beh[i + 1] = { keys, extra: [], note: '' };
          store.setDraft('beh', null, i + 1, { t: E.behaviorDraft(i + 1), src: 'rule' });
        });
      }
    }
    st.ui.subject = st.subjects[0].id;
    write();
  };
})(typeof window !== 'undefined' ? window : globalThis);
