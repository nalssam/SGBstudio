/* 2026 학교생활기록부 기재요령: 학교급별 항목 이름·글자 수·기재 금지 규칙(한곳에 모아 고치기 쉽게) */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});

  // 글자 수 한도(한글 기준). 0 = 한도 없음. 바이트는 한글 3B, 영문·숫자 1B, 줄바꿈 2B로 셉니다.
  const LIMITS = {
    elem: { subj: 0, act: 0, auto: 0, club: 0, career: 0, serve: 50, beh: 0, free: 0 },
    mid: { subj: 500, act: 500, auto: 500, club: 500, career: 500, serve: 50, beh: 300, free: 1000 },
    high: { subj: 500, act: 500, auto: 500, club: 500, career: 500, serve: 50, beh: 300, free: 0 },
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
  };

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

  const R = (S.rules = { LIMITS, LEVELS, ROLES, FORBID_HIGH, CLICHE, YEAR: 2026 });
  R.level = (school) => LEVELS[school] || LEVELS.elem;
  R.limit = (school, kind) => { const L = LIMITS[school] || LIMITS.elem; return L[kind] != null ? L[kind] : L.act; };
  // 담당 역할에 따라 보이는 화면. 평가를 시작하기 전(시작·평가 설정 다음)에 AI 연결을 거친다.
  R.views = (school, role) => {
    // data: 학생 자료(엑셀·CSV·PDF)를 한꺼번에 넣고 모든 초안을 한 번에 만든다
    const all = ['start', 'assess', 'ai', 'data', 'grade', 'subject', 'activity', 'behavior', 'check', 'export'];
    if (school === 'elem' || !role || role === 'both') return all;
    if (role === 'subject') return ['start', 'assess', 'ai', 'data', 'grade', 'subject', 'check', 'export'];
    return ['start', 'ai', 'data', 'activity', 'behavior', 'check', 'export'];
  };
  // 체육·예술 과목(성취도 3단계, 실기·태도 중심)
  R.isArts = (name) => /(체육|음악|미술|예술|운동과 건강|스포츠)/.test(String(name || ''));
})(typeof window !== 'undefined' ? window : globalThis);
