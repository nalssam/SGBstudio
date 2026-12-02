/* 창체: 예시 문장을 눌러 이어 붙이는 창의적 체험활동 특기사항 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const K = S.ko;
  let sel = null; // 선택한 학생 번호들

  const areaName = (a) => ({ auto: store.is2015() ? '자율활동' : '자율·자치활동', club: '동아리활동', career: '진로활동', serve: '봉사활동', free: '자유학기활동' })[a];
  // 학교급에 맞는 예시 문장 묶음: 초등은 기본 은행, 중·고는 중등 은행(봉사는 공통)
  const bankFor = (area) => {
    const B = root.SGB_BANK;
    if (store.state.meta.school === 'elem' || area === 'serve' || !B.sec) return B.act[area] || B.sec.act[area];
    return B.sec.act[area];
  };
  S.bankFor = bankFor;
  const limitKindOf = (area) => (area === 'serve' ? 'serve' : area === 'free' ? 'free' : area);
  S.areaName = areaName;
  const textOf = (area, no) => { const d = store.draft('act', area, no); return (d && d.t) || ''; };
  // 예시 문장이 글에 들어 있는가. 점검에서 다른 학생과 겹치지 않게 바꿔 쓴 꼴(끝맺음·낱말을 바꾼 문장, 앞에 붙은 이음말)도 같은 문장으로 알아본다
  const LINKED = /^(?:또한|아울러|이와 함께|더불어) /;
  const formKeys = new Map();
  const keysOf = (sentence) => {
    if (!formKeys.has(sentence)) {
      const P = S.polish;
      formKeys.set(sentence, new Set(P ? [sentence].concat(P.forms(sentence, { max: 80 })).map(P.norm) : []));
    }
    return formKeys.get(sentence);
  };
  const isSame = (x, sentence) => { const P = S.polish; return !!P && keysOf(sentence).has(P.norm(x.replace(LINKED, ''))); };
  const hasSentence = (text, sentence) => K.hasSentence(text, sentence) || K.splitSentences(text).some((x) => isSame(x, sentence));
  const removeSentence = (text, sentence) => (K.hasSentence(text, sentence) ? K.removeSentence(text, sentence) : K.joinSentences(K.splitSentences(text).filter((x) => !isSame(x, sentence))));

  async function polish(area, nos) {
    if (!U.needAi()) return;
    const input = {};
    for (const no of nos) { const t = textOf(area, no); if (t) input[no] = { [areaName(area)]: t }; }
    const list = Object.keys(input);
    if (!list.length) { U.toast('다듬을 글이 없습니다. 예시 문장을 먼저 골라 주세요.'); return; }
    const ctl = new AbortController();
    const prog = U.progress('AI로 문장을 다듬는 중', () => ctl.abort());
    let done = 0;
    try {
      const batches = S.ai.chunk(list, Math.max(2, (store.state.opts.batch || 4) * 2) * S.ai.batchScale()).map((part) => {
        const payload = {};
        for (const no of part) payload[no] = input[no];
        return {
          prompt: S.ai.prompts.polish(`창의적 체험활동 ${areaName(area)} 특기사항`, payload, 'act'),
          apply: (out) => {
            for (const no of part) {
              const t = out && out[no] && out[no][areaName(area)];
              if (typeof t === 'string' && t.trim()) { store.setDraft('act', area, +no, { t: S.ai.cleanOutput(t), src: 'ai' }); done += 1; }
            }
          },
        };
      });
      await S.ai.runBatches(batches, { signal: ctl.signal, onProgress: (i, n) => prog.set(i, n), onWait: U.waitNote(prog) });
      prog.close();
      U.toast(`${done}명의 글을 다듬었습니다. 읽어 보고 학생에 맞게 고쳐 주세요.`);
    } catch (e) { prog.close(); U.fail(e); }
    S.app.refresh();
  }

  const limitOf = (a) => S.rules.limit(store.state.meta.school, limitKindOf(a));

  // 활동 이름 한꺼번에 넣기: 학생마다 다른 틀(템플릿)을 돌려 써서 같은 문장이 되풀이되지 않게 한다
  const TPL_ELEM = {
    auto: ['{k}에 참여하여 맡은 역할을 성실히 수행함.', '{k}에서 자신의 생각을 발표하고 친구의 의견을 귀 기울여 들음.', '{k} 활동 후 배운 점을 정리하고 생활 속에서 실천하려고 노력함.', '{k}에 즐겁게 참여하며 친구들과 협력함.'],
    club: ['{k} 활동에 꾸준히 참여하며 맡은 일을 끝까지 해냄.', '{k} 활동에서 친구들과 함께 결과물을 완성함.', '{k} 활동을 통해 새로운 것을 배우는 즐거움을 느낌.', '{k} 활동에서 자신이 만든 작품을 소개하고 느낀 점을 발표함.'],
    career: ['{k}에 참여하여 다양한 직업에 관심을 가짐.', '{k} 후 자신이 잘하는 것과 좋아하는 것을 생각해 봄.', '{k}에서 궁금한 점을 질문하며 꿈에 대해 이야기함.', '{k}을(를) 통해 미래의 모습을 그려 보고 발표함.'],
  };
  const tplFor = (area) => {
    const B = root.SGB_BANK;
    if (store.state.meta.school !== 'elem' && B.sec && B.sec.tpl[area]) return B.sec.tpl[area];
    return TPL_ELEM[area] || (B.sec && B.sec.tpl[area]) || TPL_ELEM.auto;
  };
  const fillTpl = (tpl, k) => S.ko.tidy(tpl.replace('{k}을(를)', S.ko.josa(k, '을/를')).replace('{k}에서', k + '에서').replace(/\{k\}/g, k));
  S.actKeywordSentence = (area, k, i) => { const t = tplFor(area); return fillTpl(t[i % t.length], k); };

  function keywordCard(area, nos, paint) {
    const inp = h('textarea', { class: 'ta', rows: 2, placeholder: '활동 이름을 쉼표나 줄바꿈으로 적으세요. 예: 학교폭력 예방 교육, 학급 자치회의, 독도 교육', 'aria-label': '활동 이름' });
    const apply = () => {
      const keys = inp.value.split(/[,\n·]/).map((x) => x.trim()).filter(Boolean);
      const list = nos();
      if (!keys.length) { U.toast('활동 이름을 적어 주세요.'); return; }
      if (!list.length) { U.toast('먼저 학생 번호를 골라 주세요.'); return; }
      keys.forEach((k, ki) => {
        for (const no of list) {
          const cur = textOf(area, no);
          const sen = S.actKeywordSentence(area, k, no + ki * 3); // 학생·활동마다 틀을 돌린다
          if (!cur.includes(k)) store.setDraft('act', area, no, { t: S.ko.addSentence(cur, sen), src: 'rule' });
        }
      });
      U.toast(`${list.length}명에게 활동 ${keys.length}개를 넣었습니다. 학생마다 문장 틀을 달리했습니다.`);
      inp.value = '';
      paint();
    };
    const file = h('input', { type: 'file', class: 'offscreen', accept: '.pdf,.hwp,.hwpx,.txt,.csv,.xlsx', 'aria-label': '연간 계획서 고르기', onChange: async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      try {
        const acts = await S.extractActivities(f);
        if (!acts.length) { U.toast('계획서에서 활동 이름을 찾지 못했습니다.', 'bad'); return; }
        pickActivities(acts, (picked) => { inp.value = picked.join(', '); inp.focus(); });
      } catch (e) { U.toast(e.message || '파일을 읽지 못했습니다.', 'bad'); }
    } });
    return h('section', { class: 'card' },
      h('div', { class: 'card-head' }, S.tile('list', 'blue', 34), h('div', { class: 'grow' }, h('h2', null, '활동 이름으로 한꺼번에 넣기'), h('p', null, '선택한 학생 모두에게 넣되, 학생마다 다른 문장 틀로 씁니다.')),
        U.btn(area === 'club' ? '동아리 연간 계획서에서 뽑기' : '연간 계획서에서 뽑기', { small: true, kind: 'plain', icon: 'upload', onClick: () => file.click() }), file),
      h('div', { class: 'row', style: { 'flex-wrap': 'nowrap', 'align-items': 'flex-start' } }, h('div', { class: 'grow' }, inp), U.btn('선택한 학생에 넣기', { kind: 'soft', icon: 'plus', onClick: apply })));
  }

  function pickActivities(acts, done) {
    const picked = new Set(acts.slice(0, 12));
    const list = h('div', { class: 'chips' }, acts.map((a) => {
      const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(picked.has(a)), onClick: () => { if (picked.has(a)) picked.delete(a); else picked.add(a); b.setAttribute('aria-pressed', String(picked.has(a))); } }, a);
      return b;
    }));
    const md = U.modal({ title: '계획서에서 찾은 활동', icon: 'list', tone: 'blue', wide: true, lead: `${acts.length}개를 찾았습니다. 실제로 한 활동만 고르세요.`, body: list,
      foot: [U.btn('취소', { onClick: () => md.close() }), U.btn('고른 활동 쓰기', { kind: 'primary', icon: 'check', onClick: () => { md.close(); done([...picked]); } })] });
  }

  // 계획서(PDF·한글·엑셀·글)에서 활동 이름처럼 보이는 짧은 줄을 뽑는다
  S.extractActivities = async (f) => {
    let text = '';
    if (/\.(txt|csv)$/i.test(f.name)) text = await f.text();
    else if (/\.xlsx$/i.test(f.name)) text = (await S.xlsx.readText(f)).join('\n');
    else { const doc = await S.parse.file(f, {}); text = S.parse.toText(doc.blocks); }
    return S.activityLines(text);
  };
  S.activityLines = (text) => {
    const seen = new Set();
    const out = [];
    const SKIP = /^(월|일|요일|차시|시간|장소|비고|준비물|활동\s?내용|활동명|주제|날짜|기간|담당|대상|계|합계|학년도|학기|연간|계획|운영|목적|방침|예산)$/;
    for (let line of String(text).split(/[\n|\t]+/)) {
      line = line.replace(/^[\s①-⑳○●▪■□◆◇\-–·*]+/, '').replace(/^\(?\d{1,2}[.)]\s*/, '').replace(/\s+/g, ' ').replace(/[,.;:]+$/, '').trim();
      if (line.length < 3 || line.length > 28) continue;
      if (!/[가-힣]{2}/.test(line) || SKIP.test(line)) continue;
      if (/^[\d\s./~:()월일시분-]+$/.test(line) || /\d{1,2}\s?월\s?\d{1,2}\s?일/.test(line) && line.length < 9) continue;
      if (/(합니다|입니다|한다|이다|있다|바랍니다)$/.test(line)) continue; // 설명 문장
      if (/^[\d\s~.-]+\s?(시간|차시|회|명|분|월|일|주|쪽|학년|반)$/.test(line)) continue;
      if (seen.has(line)) continue;
      seen.add(line);
      out.push(line);
    }
    return out.slice(0, 60);
  };

  S.views.activity = {
    head: () => {
      const m = store.state.meta;
      return { eyebrow: `${S.rules.level(m.school).name} · 창의적 체험활동 특기사항`, title: '창체',
        lead: m.school === 'elem' ? '예시 문장을 누르거나 활동 이름을 적으면 선택한 학생의 글에 이어집니다. 자율·자치와 동아리는 한 칸으로 합쳐 옮깁니다.' : '영역별 500자 이내. 활동 이름을 한꺼번에 넣으면 학생마다 다른 문장 틀로 이어지고, 연간 계획서에서 활동 목록을 뽑을 수도 있습니다.' };
    },
    render(el) {
      const st = store.state;
      const areas = store.actAreas();
      if (!areas.includes(st.ui.actArea)) st.ui.actArea = 'auto';
      const area = st.ui.actArea;
      const bank = bankFor(area);
      if (!sel) sel = new Set([st.ui.student]);
      for (const no of [...sel]) if (no > st.meta.count) sel.delete(no);
      const nos = () => [...sel].sort((a, b) => a - b);

      const pane = h('div', { class: 'stu-pane' });
      const bankEl = h('div', { class: 'stack' });
      const rowsEl = h('div');
      const status = (no) => { const d = store.draft('act', area, no); return d && d.t ? 'done' : ''; };

      const paintPane = () => {
        S.clear(pane);
        S.add(pane, h('div', { class: 'row between' }, h('div', { class: 'label' }, `학생 ${sel.size}명 선택`)),
          U.studentGrid({ selected: sel, status, onPick: (no) => { if (sel.has(no)) sel.delete(no); else sel.add(no); paint(); } }),
          h('div', { class: 'row tight' }, U.btn('전체', { small: true, onClick: () => { sel = new Set(store.students()); paint(); } }), U.btn('해제', { small: true, onClick: () => { sel = new Set(); paint(); } })),
          h('div', { class: 'tiny muted' }, '번호를 눌러 여러 명을 함께 고를 수 있습니다. 초록 점은 글이 있는 학생입니다.'));
      };
      const toggle = (sentence) => {
        const list = nos();
        if (!list.length) { U.toast('먼저 학생 번호를 골라 주세요.'); return; }
        const all = list.every((no) => hasSentence(textOf(area, no), sentence));
        for (const no of list) {
          const cur = textOf(area, no);
          const has = hasSentence(cur, sentence);
          if (all) store.setDraft('act', area, no, { t: removeSentence(cur, sentence), src: 'rule' });
          else if (!has) store.setDraft('act', area, no, { t: K.addSentence(cur, sentence), src: 'rule' });
        }
        paint();
      };
      const sentBtn = (s, removable) => {
        const list = nos();
        const have = list.filter((no) => hasSentence(textOf(area, no), s)).length;
        const on = list.length > 0 && have === list.length;
        const b = h('button', { type: 'button', class: 'sent' + (have > 0 && !on ? ' mixed' : ''), 'aria-pressed': String(on), onClick: () => toggle(s) }, h('span', { class: 'box' }, S.icon('check', 13)), h('span', { class: 'grow' }, s));
        if (!removable) return b;
        return h('div', { class: 'row tight', style: { 'flex-wrap': 'nowrap' } }, h('div', { class: 'grow' }, b), U.btn('내 문장에서 빼기', { kind: 'plain', icon: 'x', iconOnly: true, small: true, onClick: () => { st.custom.act[area] = st.custom.act[area].filter((x) => x !== s); store.touch(); paint(); } }));
      };
      const paintBank = () => {
        S.clear(bankEl);
        for (const g of bank.groups) bankEl.appendChild(h('div', { class: 'group' }, h('h4', null, g.name), g.s.map((s) => sentBtn(s))));
        const mine = st.custom.act[area] || [];
        const inp = h('input', { class: 'inp', placeholder: '자주 쓰는 문장을 더해 두세요', 'aria-label': '내 문장 추가' });
        const add = () => {
          const t = area === 'serve' ? inp.value.trim() : K.nominalText(inp.value);
          if (!t) return;
          if (!mine.includes(t)) st.custom.act[area] = mine.concat([t]);
          store.touch();
          paint();
        };
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
        bankEl.appendChild(h('div', { class: 'group' }, h('h4', null, '내 문장'), mine.map((s) => sentBtn(s, true)),
          h('div', { class: 'row', style: { 'flex-wrap': 'nowrap' } }, h('div', { class: 'grow' }, inp), U.btn('추가', { small: true, icon: 'plus', onClick: add }))));
      };
      const paintRows = () => {
        S.clear(rowsEl);
        const list = nos();
        if (!list.length) { rowsEl.appendChild(h('p', { class: 'muted small', style: { padding: '8px 0' } }, '왼쪽에서 학생 번호를 고르면 글이 여기에 보입니다.')); return; }
        for (const no of list) {
          rowsEl.appendChild(h('div', { class: 'rowedit' }, h('span', { class: 'no' }, String(no)),
            U.draftEditor({ kind: 'act', key: area, no, where: 'act', limitKind: limitKindOf(area), rows: 2, placeholder: '예시 문장을 누르거나 직접 써 넣으세요.', onEdit: () => { paintPane(); } })));
        }
      };
      const paint = () => { paintPane(); paintBank(); paintRows(); };
      paint();

      const tabs = h('div', { class: 'tabs', role: 'group', 'aria-label': '영역' }, areas.map((a) => h('button', { type: 'button', class: 'tab', 'aria-pressed': String(a === area), onClick: () => { st.ui.actArea = a; store.touch(); S.app.refresh(); } }, areaName(a), st.meta.school === 'elem' && (a === 'auto' || a === 'club') ? h('span', { class: 'tab-badge' }, '한 칸') : null, limitOf(a) ? h('span', { class: 'tab-lim' }, limitOf(a) + '자') : null)));
      let note = null;
      const L = S.rules.level(st.meta.school);
      if (area === 'serve') note = U.notice('', 'info', '봉사활동은 실적(일자, 장소, 활동 내용, 시간)으로 입력합니다. 활동 내용은 50자 이내입니다. 교사가 관찰한 모습은 필요하면 행동특성 및 종합의견에 쓸 수 있습니다.');
      else if (st.meta.school === 'elem' && (area === 'auto' || area === 'club')) note = U.notice('', 'info', '초등학교는 자율·자치활동과 동아리활동 특기사항을 한 칸에 통합해 입력합니다. 내보내기에서 두 글을 이어 한 칸으로 만들어 드립니다.');
      else if (area === 'free') note = U.notice('', 'info', '자유학기활동은 주제선택·진로탐색 등 운영한 활동의 특기사항을 1,000자 이내로 씁니다. 자유학기에는 전 과목 세특도 함께 씁니다.');
      else if (st.meta.school !== 'elem') note = U.notice('', 'info', `${areaName(area)} 특기사항은 500자 이내입니다. 활동 이름만 나열하지 말고 학생이 맡은 역할과 관찰한 변화를 함께 쓰세요.`);

      el.appendChild(h('div', { class: 'split' }, pane,
        h('div', { class: 'stack' },
          h('div', { class: 'row between' }, tabs, area === 'serve' ? null : U.btn('선택한 학생 AI 다듬기', { kind: 'soft', small: true, icon: 'wand', onClick: () => polish(area, nos()) })),
          note,
          area === 'serve' ? null : keywordCard(area, nos, paint),
          h('section', { class: 'card' }, h('div', { class: 'card-head' }, S.tile('sparkle', 'orange', 34), h('div', { class: 'grow' }, h('h2', null, `${areaName(area)} 예시 문장`), h('p', null, '누르면 넣고, 다시 누르면 뺍니다.')),
            S.library && S.library.count() ? U.btn('내 문장고', { small: true, kind: 'plain', icon: 'layers', onClick: () => S.library.open({ area, onPick: (t) => toggle(t) }) }) : null), bankEl),
          h('section', { class: 'card' }, h('div', { class: 'card-head' }, S.tile('edit', 'gray', 34), h('div', null, h('h2', null, '선택한 학생의 글'), h('p', null, '문장 사이는 한 칸, 문장 끝은 마침표로 이어집니다.'))), rowsEl),
          h('div', { class: 'row', style: { 'justify-content': 'flex-end' } }, U.btn(`다음: ${L.behNav}`, { kind: 'soft', icon: 'chevron', onClick: () => S.app.go('behavior') })))));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
