/* 초안 조합 엔진(AI 없이 동작): 평가 값 + 기준 문장 → 문장 잇기 */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const K = S.ko;
  const E = (S.engine = {});

  const hash = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

  // 평가 항목 하나에서 이 학생에게 해당하는 기준 문장(lv를 주면 그 단계의 문장)
  E.itemSentence = (item, no, lv) => {
    const v = lv == null ? S.store.levelOf(item.id, no) : lv;
    if (v == null) return '';
    const raw = (item.levels && item.levels[v]) || '';
    return raw ? K.nominalText(K.dropSubject(raw)) : '';
  };

  // 과목별 '성취수준 및 특기사항' 초안과 그 근거
  //  opts.fill: 평가하지 않은 항목을 쓸 단계 번호(없으면 설정값, null이면 그 항목은 쓰지 않는다)
  //  → { t: 글, levels: 쓴 항목의 단계 번호들, assumed: 평가 없이 기본 단계로 쓴 항목 수, graded: 평가한 항목 수 }
  E.subjectInfo = (subject, no, opts) => {
    const st = S.store.state;
    const o = Object.assign({ length: st.opts.length }, opts);
    const fill = o.fill === undefined ? S.store.fillLevel() : o.fill;
    const picked = [];
    let graded = 0;
    for (const item of subject.items) {
      if (item.use === false) continue;
      let lv = S.store.levelOf(item.id, no);
      const assumed = lv == null;
      if (assumed) { if (fill == null) continue; lv = fill; } else graded += 1;
      const t = E.itemSentence(item, no, lv);
      if (t && !picked.some((p) => p.t === t)) picked.push({ t, lv, assumed, order: picked.length });
    }
    let list = picked;
    if (o.length === 'brief' && picked.length > 2) {
      // 간결하게: 가장 잘한 두 항목만, 원래 순서로
      list = picked.slice().sort((a, b) => a.lv - b.lv || a.order - b.order).slice(0, 2).sort((a, b) => a.order - b.order);
    }
    const parts = list.map((p) => p.t);
    const note = (st.notes[subject.id] || {})[no];
    if (note && note.trim()) parts.push(K.nominalText(K.dropSubject(note)));
    return { t: K.joinSentences(parts), levels: list.map((p) => p.lv), assumed: list.filter((p) => p.assumed).length, graded };
  };
  E.subjectDraft = (subject, no, opts) => E.subjectInfo(subject, no, opts).t;

  // 과목에서 이 학생의 평가 현황
  E.subjectStatus = (subject, no) => {
    const items = subject.items.filter((i) => i.use !== false);
    const levels = items.map((i) => S.store.levelOf(i.id, no));
    return { total: items.length, done: levels.filter((v) => v != null).length, levels };
  };

  // 이 초안에 '평가 없이 기본 단계로 쓴 항목'이 아직 남아 있는가(평가를 모두 입력하면 표시가 사라진다)
  E.assumed = (subject, no) => {
    const d = S.store.draft('subj', subject.id, no);
    if (!d || !d.t || !d.fill) return false;
    const s = E.subjectStatus(subject, no);
    return s.done < s.total;
  };

  // 행동특성 및 종합의견 초안: 고른 키워드의 문장 + 추가 키워드 + 관찰 메모
  // 행발 키워드 은행: 유치원은 누리과정 5개 영역 관찰 키워드(유아발달상황)
  S.behBank = () => {
    const B = root.SGB_BANK || {};
    const school = S.store && S.store.state ? S.store.state.meta.school : 'elem';
    return (school === 'kinder' && B.kinder) || B.beh || { groups: [] };
  };
  E.behaviorDraft = (no) => {
    const st = S.store.state;
    const b = st.beh[no];
    if (!b) return '';
    const bank = S.behBank().groups;
    const parts = [];
    for (const g of bank) {
      for (const key of g.keys) {
        if (!(b.keys || []).includes(key.k)) continue;
        parts.push(key.s[(no + hash(key.k)) % key.s.length]);
      }
    }
    for (const x of b.extra || []) {
      const t = String(x || '').trim();
      if (!t) continue;
      if (/(함|음|임|됨|다|요)\.?$/.test(t) || /\s/.test(t)) parts.push(K.nominalText(t));
      else parts.push(K.josa(t, '이/가') + ' 꾸준히 드러남.');
    }
    if (b.note && b.note.trim()) parts.push(K.nominalText(K.dropSubject(b.note)));
    let text = K.joinSentences(parts);
    if (text && st.opts.semTag) text = `(${st.meta.semester}학기) ` + text;
    return text;
  };

  // 창체: 예시 문장을 눌러 본문에 넣거나 빼기
  E.toggleSentence = (text, sentence) => (K.hasSentence(text, sentence) ? K.removeSentence(text, sentence) : K.addSentence(text, sentence));

  // 내보내기용: 학생 한 명의 영역별 글
  E.record = (no) => {
    const st = S.store.state;
    const get = (bag) => (bag && bag[no] && bag[no].t) || '';
    const subj = {};
    for (const s of st.subjects) subj[s.id] = get(st.drafts.subj[s.id]);
    return {
      no, subj,
      auto: get(st.drafts.act.auto), club: get(st.drafts.act.club), career: get(st.drafts.act.career), serve: get(st.drafts.act.serve),
      beh: get(st.drafts.beh),
    };
  };
  // 초등: 자율·자치와 동아리 특기사항은 통합해 입력한다(2026 기재요령)
  E.mergedAct = (rec) => K.joinSentences([rec.auto, rec.club].filter(Boolean));
  // 1·2학년 바른 생활·슬기로운 생활·즐거운 생활은 통합해 입력한다
  E.integratedSubjects = () => {
    const st = S.store.state;
    if (st.meta.school !== 'elem' || st.meta.grade > 2) return [];
    return st.subjects.filter((s) => /^(바른 ?생활|슬기로운 ?생활|즐거운 ?생활)$/.test(s.name));
  };
  E.subjectLine = (subject, text) => {
    const p = S.store.state.opts.prefix;
    if (!text) return '';
    if (p === 'paren') return `(${subject.name}) ${text}`;
    if (p === 'colon') return `${subject.name}: ${text}`;
    return text;
  };
})(typeof window !== 'undefined' ? window : globalThis);
