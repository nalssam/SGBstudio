/* 시작 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const boot = async () => {
    const mount = root.document.getElementById('app');
    S.ai.loadCfg();
    const had = S.store.load();
    if (!had) S.store.loadDemo(); // 처음 연 사람에게는 예시 자료를 보여 준다
    const junk = had ? S.store.dropJunkSubjects() : []; // 평가계획서의 요약 줄이 과목으로 잘못 들어가 있던 것
    S.app.mount(mount);
    if (junk.length) S.ui.toast(`과목이 아닌 줄('${junk[0].slice(0, 12)}…')이 과목으로 들어가 있어 지웠습니다.`);
    // 창을 닫거나 숨길 때 바로 저장
    root.addEventListener('pagehide', () => S.store.saveNow());
    root.document.addEventListener('visibilitychange', () => { if (root.document.hidden) S.store.saveNow(); });
    // 현재 학교급의 성취기준을 미리 불러 둔다
    S.data.load(S.store.state.meta.school).catch(() => {});
    // OpenRouter 연결을 마치고 돌아온 경우
    try {
      const r = await S.ai.openrouterFinish();
      if (r && r.ok) { S.ui.toast('OpenRouter에 연결했습니다.'); S.app.refresh(); S.ui.aiModal(); }
      else if (r && !r.ok) S.ui.toast(r.message, 'bad');
    } catch (e) { /* 연결 마무리 실패는 조용히 넘긴다 */ }
  };
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
