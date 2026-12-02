/* 2026 학교생활기록부 기재요령: 학교급별 항목 이름·글자 수·기재 금지 규칙(한곳에 모아 고치기 쉽게) */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});

  // 글자 수 한도(한글 기준). 0 = 한도 없음. 바이트는 한글 3B, 영문·숫자 1B, 줄바꿈 2B로 셉니다.
  const LIMITS = {
    elem: { subj: 0, act: 0, auto: 0, club: 0, career: 0, serve: 50, beh: 0, free: 0 },
    mid: { subj: 500, act: 500, auto: 500, club: 500, career: 500, serve: 50, beh: 300, free: 1000 },
    high: { subj: 500, act: 500, auto: 500, club: 500, career: 500, serve: 50, beh: 300, free: 0 },
    // 유치원: 유아발달상황 최대 500자(1,500Byte) — 2025 유치원생활기록부 기재요령
    kinder: { subj: 0, act: 0, auto: 0, club: 0, career: 0, serve: 0, beh: 500, free: 0, daily: 0 },
  };

  const LEVELS = {
    elem: {
      id: 'elem', name: '초등학교', short: '초등', tone: 'green', icon: 'sprout',
      tagline: '담임 선생님이 한 반의 모든 항목을',
      flow: ['평가계획서', '평가 입력', '교과 성취수준·특기사항', '창체', '행발'],
      points: ['교과는 성취수준과 특기사항을 함께 문장으로', '자율·자치와 동아리 특기사항은 한 칸에 통합', '글자 수 한도 없음 · 1~2학년은 통합교과로'],
      subjNav: '교과', subjSub: '성취수준 및 특기사항', subjTitle: '교과 성취수준 및 특기사항',
      behNav: '행발', behTitle: '행동특성 및 종합의견',
      scale: 'k4', roles: false,
    },
    mid: {
      id: 'mid', name: '중학교', short: '중등', tone: 'blue', icon: 'compass',
      tagline: '과목 선생님은 세특, 담임 선생님은 창체·행특',
      flow: ['평가 설정', '성취도 입력', '세특 500자', '창체 영역별 500자', '행특 300자'],
      points: ['과목별 세부능력 및 특기사항 500자', '1학년 자유학기: 전 과목 세특 + 자유학기활동 1,000자', '창체 영역별 500자 · 행특 300자'],
      subjNav: '세특', subjSub: '과목별 세부능력 및 특기사항', subjTitle: '과목별 세부능력 및 특기사항',
      behNav: '행특', behTitle: '행동특성 및 종합의견',
      scale: 'ae', roles: true,
    },
    high: {
      id: 'high', name: '고등학교', short: '고등', tone: 'purple', icon: 'cap',
      tagline: '성장이 보이는 세특, 블라인드 원칙까지',
      flow: ['평가 설정', '성취도 A~E', '세특 4단 구조', '창체 영역별 500자', '행특 300자'],
      points: ['세특 500자 · 성취기준 → 과정 → 결과 → 성장의 흐름', '학교명·모의고사·소논문·방과후 등 고교 추가 금지어 점검', '창체 영역별 500자 · 행특 300자 · 봉사 50자'],
      subjNav: '세특', subjSub: '과목별 세부능력 및 특기사항', subjTitle: '과목별 세부능력 및 특기사항',
      behNav: '행특', behTitle: '행동특성 및 종합의견',
      scale: 'ae', roles: true,
    },
    // 유치원: 유아발달상황 하나를 5개 영역 관찰로 쓴다(2025 유치원생활기록부 기재요령 제10조)
    kinder: {
      id: 'kinder', name: '유치원', short: '유아', tone: 'orange', icon: 'star',
      tagline: '누리과정 5개 영역 관찰로 유아발달상황을',
      flow: ['원아 수', '영역별 관찰 키워드', '유아발달상황 5문장', '500자 점검', '나이스'],
      points: ['신체운동·건강·의사소통·사회관계·예술경험·자연탐구를 통합한 문장', '5문장 내외 · 최대 500자(1,500Byte)', '유아 이름을 쓰지 않고, 마침표·쉼표·가운뎃점만'],
      subjNav: '', subjSub: '', subjTitle: '',
      behNav: '발달상황', behTitle: '유아발달상황',
      scale: 'k4', roles: false, kinder: true,
    },
    // 특수교육: 특수학교·특수학급. 개별화교육계획(IEP)의 목표와 평가로 교과·일상생활 활동 문장을 쓴다
    special: {
      id: 'special', name: '특수교육', short: '특수', tone: 'teal', icon: 'users',
      tagline: '개별화교육계획(IEP) 목표와 평가로 생기부까지',
      flow: ['과정·학생 수', '교과·영역별 IEP 목표', '학기말 수행 정도', '생기부 문장·보호자 통보문', '행특·점검'],
      points: ['IEP 목표마다 스스로·도움 받아 한 정도를 문장으로', '기본 교육과정 일상생활 활동 영역별 특기사항', '장애명·진단명·특수교육을 드러내는 표현 점검'],
      subjNav: '개별화교육', subjSub: 'IEP 목표·평가 → 생기부', subjTitle: '교과 및 일상생활 활동',
      behNav: '행발', behTitle: '행동특성 및 종합의견',
      scale: 'k4', roles: false, special: true,
    },
  };
  // 특수교육의 과정(초·중·고)
  const COURSES = [{ id: 'elem', name: '초등학교 과정', grades: [1, 2, 3, 4, 5, 6] }, { id: 'mid', name: '중학교 과정', grades: [1, 2, 3] }, { id: 'high', name: '고등학교 과정', grades: [1, 2, 3] }];

  // 담당 역할(중·고): 과목 담당은 세특, 담임은 창체·행특
  const ROLES = [
    { id: 'both', name: '모두', sub: '세특과 창체·행특' },
    { id: 'subject', name: '과목 담당', sub: '세특만' },
    { id: 'homeroom', name: '담임', sub: '창체·행특만' },
  ];

  // 고등학교에서만 더 점검하는 표현(대입 블라인드·고교 기재 금지)
  const FORBID_HIGH = [
    [/[가-힣]{2,}(고등학교|고교|여고|외고|과학고)/, '고등학교는 학교명을 쓸 수 없습니다(블라인드).'],
    [/(모의고사|모의평가|전국연합학력평가|학력평가)/, '모의고사 등 각종 교외 시험 성적은 쓸 수 없습니다.'],
    [/(소논문|R&E|연구보고서를 학회)/i, '소논문(연구보고서) 관련 내용은 쓸 수 없습니다.'],
    [/(청소년단체|스카우트|아람단|누리단|RCY|청소년연맹)/i, '청소년단체 활동은 단체명만 쓰고 특기사항은 쓸 수 없습니다.'],
    [/[가-힣]{2,}(축제|페스티벌)/, '학교를 짐작하게 하는 행사 이름(축제명 등)은 피합니다.'],
  ];

  // AI 글에서 흔한 상투 표현(문장이 비슷해지는 원인)
  const CLICHE = [
    '인상적임', '인상적이었음', '탁월한 역량', '뛰어난 역량', '두각을 나타냄', '깊이 있는 사고', '깊이 있게 탐구',
    '함양하는 계기', '계기가 됨', '계기가 되었음', '한층 성장함', '눈에 띄게 성장', '역량을 유감없이', '남다른 열정', '매우 우수함', '귀감이 됨',
  ];

  // 유치원생활기록부: 마침표·쉼표·가운뎃점 밖의 문장부호와 문단기호는 쓰지 않는다. 유아 이름도 쓰지 않는다
  const FORBID_KINDER = [
    [/[!?'"‘’“”()\[\]{}<>~:;/…]/, '유치원생활기록부에는 마침표·쉼표·가운뎃점 밖의 문장부호를 쓰지 않습니다.'],
  ];
  // 특수교육: 생활기록부에 장애·진단·특수교육 대상임을 드러내는 표현은 피한다(IEP·통보문에는 쓸 수 있음)
  const FORBID_SPECIAL = [
    [/(지적장애|자폐|ADHD|주의력결핍|뇌병변|발달장애|청각장애|시각장애|지체장애|정서·행동장애|정서행동장애|의사소통장애|학습장애|건강장애|장애)/i, '장애명·진단명은 생활기록부에 쓰지 않습니다(개별화교육계획에만 적습니다).'],
    [/(특수교육대상|특수교육|특수학급|통합교육지원실|개별화교육|IEP)/i, '특수교육 대상임을 드러내는 표현은 쓰지 않습니다(전체 미참여 사유는 "순회교육" 등으로).'],
    [/(치료|약물|복용|진단)/, '치료·약물·진단에 관한 내용은 생활기록부에 쓰지 않습니다.'],
    [/(촉진|프롬프트|과제분석|강화제)/, '전문 용어(촉진·강화제 등)는 "교사의 안내에 따라"처럼 풀어 씁니다.'],
  ];

  const R = (S.rules = { LIMITS, LEVELS, ROLES, COURSES, FORBID_HIGH, FORBID_KINDER, FORBID_SPECIAL, CLICHE, YEAR: 2026 });
  R.level = (school) => LEVELS[school] || LEVELS.elem;
  R.limit = (school, kind) => { const L = LIMITS[school] || LIMITS.elem; return L[kind] != null ? L[kind] : L.act; };
  // 학년 표시: 유치원은 학급연령(만 N세반), 특수교육은 과정과 학년
  R.gradeText = (meta) => {
    const m = meta || {};
    if (m.school === 'kinder') return `만 ${m.grade}세반`;
    if (m.school === 'special') return `${{ elem: '초', mid: '중', high: '고' }[m.course || 'elem']}${m.grade}`;
    return `${m.grade}학년`;
  };
  // 담당 역할에 따라 보이는 화면. 평가를 시작하기 전(시작·평가 설정 다음)에 AI 연결을 거친다.
  R.views = (school, role) => {
    // data: 학생 자료(엑셀·CSV·PDF)를 한꺼번에 넣고 모든 초안을 한 번에 만든다
    const all = ['start', 'assess', 'ai', 'data', 'grade', 'subject', 'activity', 'behavior', 'check', 'export'];
    if (school === 'kinder') return ['kstart', 'ai', 'behavior', 'check', 'export'];
    if (school === 'special') return ['kstart', 'ai', 'iep', 'behavior', 'check', 'export'];
    if (school === 'elem' || !role || role === 'both') return all;
    if (role === 'subject') return ['start', 'assess', 'ai', 'data', 'grade', 'subject', 'check', 'export'];
    return ['start', 'ai', 'data', 'activity', 'behavior', 'check', 'export'];
  };
  // 체육·예술 과목(성취도 3단계, 실기·태도 중심)
  R.isArts = (name) => /(체육|음악|미술|예술|운동과 건강|스포츠)/.test(String(name || ''));
})(typeof window !== 'undefined' ? window : globalThis);
