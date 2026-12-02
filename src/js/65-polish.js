/* 학생마다 다른 문장으로.
   AI 다듬기: 같은 초안(같은 수준)을 받은 학생들을 한 묶음으로 보내 '학생 수만큼 서로 다른 글'을 받는다. 학생 번호는 보내지 않는다.
   받은 글에 다른 학생과 같거나 거의 같은 문장이 있으면 그 글만 다시 받는다.
   겹침 찾기(P.overlap)와 AI 없이 바꿔 쓰기(P.forms, P.unshare)도 여기에 둔다. */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const P = (S.polish = {});
  const K = S.ko;

  // 문장 비교용: 띄어쓰기와 문장부호를 뺀 글
  const norm = (s) => String(s || '').replace(/[\s.,·!?'"“”‘’()[\]~\-]/g, '');
  P.norm = norm;
  // 글 → 견줄 문장들(너무 짧은 조각은 뺀다)
  const sentencesOf = (text) => K.splitSentences(text).map(norm).filter((x) => x.length >= 6);
  P.sentencesOf = sentencesOf;
  // 두 글자씩 끊어 본 닮은 정도(0~1)
  const gramsOf = (n) => { const g = new Set(); for (let i = 0; i < n.length - 1; i += 1) g.add(n.slice(i, i + 2)); return g; };
  const dice = (x, y) => {
    if (!x.size || !y.size) return 0;
    let n = 0;
    for (const k of x) if (y.has(k)) n += 1;
    return (2 * n) / (x.size + y.size);
  };
  const alike = (a, b) => dice(gramsOf(norm(a)), gramsOf(norm(b)));
  P.alike = alike;
  // 거의 같은 문장: 낱말 한두 개만 다르고 첫머리나 끝이 같다(말의 차례를 바꾼 문장은 다른 문장으로 본다)
  const EDGE = 8;
  const closeTo = (n, g, x) => (n.slice(0, EDGE) === x.n.slice(0, EDGE) || n.slice(-EDGE) === x.n.slice(-EDGE)) && dice(g, x.g) >= 0.9;
  P.tooClose = (a, b) => { const n = norm(a); const m = norm(b); return n === m || closeTo(n, gramsOf(n), { n: m, g: gramsOf(m) }); };

  // 단계 어조별 표현. 같은 단계 안에서 골고루 바꿔 쓰게 한다(뜻이 다른 단계로 넘어가지 않는 말만).
  const PALETTE = {
    top: '스스로, 능숙하게, 정확하게, 막힘없이, 깊이 있게 / ~하는 능력이 뛰어남, ~이 돋보임, ~을 잘 해냄',
    plain: '바르게, 알맞게, 충실하게, 잘 / ~할 수 있음, ~을 잘함, ~을 해냄',
    partial: '대체로, 어느 정도, 기본적인 내용을, 큰 어려움 없이 / ~을 대체로 해냄, ~하는 편임',
    weak: '부분적으로, 일부, 조금씩 / ~하려고 노력함, ~을 익혀 가는 중임',
    low: '도움을 받아, 안내에 따라, 차근차근 / ~하려고 노력함, ~하는 데 도움이 필요함, ~을 익혀 가는 중임',
  };
  P.PALETTE = PALETTE;

  // cells: [{ sid, subject, no, basis, labels }] → 같은 과목·같은 초안끼리 묶는다
  P.groups = (cells) => {
    const map = new Map();
    for (const c of cells) {
      const key = c.sid + '\u0001' + c.basis + '\u0001' + (c.facts || '');
      let g = map.get(key);
      if (!g) { g = { sid: c.sid, subject: c.subject, basis: c.basis, labels: c.labels || [], facts: c.facts || '', cells: [] }; map.set(key, g); }
      g.cells.push(c);
    }
    return Array.from(map.values());
  };

  // 한 번에 받을 글의 양(글자 수)을 넘지 않게 요청 단위로 나눈다. 큰 묶음은 여러 요청에 걸친다.
  P.pack = (groups, budget) => {
    const max = budget || 2000;
    const reqs = [];
    let cur = [];
    let size = 0;
    const flush = () => { if (cur.length) reqs.push(cur); cur = []; size = 0; };
    for (const g of groups) {
      const one = g.basis.length + 16 + (g.facts ? Math.round(g.facts.length * 0.6) : 0);
      let rest = g.cells;
      while (rest.length) {
        const room = Math.floor((max - size) / one);
        if (room < 1 && cur.length) { flush(); continue; }
        const n = Math.max(1, Math.min(rest.length, room));
        cur.push({ g, cells: rest.slice(0, n) });
        size += n * one;
        rest = rest.slice(n);
        if (size + 40 >= max) flush();
      }
    }
    flush();
    return reqs;
  };

  // 지시문. ctx: { classLine, labels, tones, len, limit, avoid(part) → [피할 문장], task, near(part) → [닮은 글] }
  //  task 'vary': 점검에서 겹친 글을 서로 다른 글로 바꿔 쓴다(교과만이 아니라 창체·행발도 온다. 글 전체가 닮지 않아야 한다)
  P.prompt = (parts, ctx) => {
    const vary = ctx.task === 'vary';
    const input = {};
    let anyNear = false;
    parts.forEach((p, i) => {
      const row = vary ? { 항목: p.g.subject, 초안: p.g.basis, 개수: p.cells.length } : { 과목: p.g.subject, 초안: p.g.basis, 개수: p.cells.length };
      if (p.g.labels && p.g.labels.length) row.수준 = p.g.labels;
      if (p.g.facts) row.근거 = p.g.facts;
      const avoid = ctx.avoid ? ctx.avoid(p) : [];
      if (avoid.length) row['피할 문장'] = avoid;
      const near = ctx.near ? ctx.near(p) : [];
      if (near.length) { row['닮은 글'] = near; anyNear = true; }
      input['g' + (i + 1)] = row;
    });
    const palette = (ctx.labels || []).map((label, i) => (PALETTE[(ctx.tones || [])[i]] ? `  · ${label}: ${PALETTE[ctx.tones[i]]}` : null)).filter(Boolean);
    const hasLevels = parts.some((p) => p.g.labels && p.g.labels.length);
    return [
      vary ? '[작업] 학교생활기록부 초안 가운데 학생끼리 겹치는 글을 서로 다른 글로 바꿔 쓰기' : "[작업] 과목별 '성취수준 및 특기사항' 초안을 학생마다 다른 문장으로 다듬기",
      `[학급] ${ctx.classLine}`,
      ctx.labels && ctx.labels.length && (!vary || hasLevels) ? `[단계] ${ctx.labels.join(' > ')} (왼쪽이 가장 높은 단계)` : null,
      `[분량] ${ctx.len || '글마다 초안과 비슷한 길이'}${ctx.limit ? ', ' + ctx.limit : ''}. 초안보다 길어지지 않게 합니다.`,
      '[방법]',
      "- 묶음마다 '초안'을 바탕으로 '개수'만큼의 글을 씁니다. 글 하나가 학생 한 명의 것입니다.",
      '- 모든 글은 초안과 뜻이 같고 드러나는 수준도 같아야 합니다. 초안에 없는 활동이나 사실을 더하지 않습니다(아래 근거는 예외).',
      "- '근거'가 있는 묶음은 그 학생의 실제 답변·대화·점수·관찰 기록입니다. 그 가운데 학생의 생각이나 과정이 드러나는 구체적인 사실을 한두 가지 골라 초안에 자연스럽게 녹여 씁니다. 근거에 없는 사실은 지어내지 않고, 점수·이름·대화 상대(AI 챗봇)는 쓰지 않으며, 이때는 초안보다 한 문장쯤 길어져도 됩니다.",
      vary ? '- 초안도 다른 학생의 글로 그대로 남습니다. 초안의 문장을 그대로 두고 끝말만 바꾸면 안 됩니다. 글마다 말의 차례, 문장을 잇거나 나누는 방식, 서술어, 꾸미는 말을 크게 달리해서 초안과도, 서로도 글자가 절반 넘게 겹치지 않게 씁니다.' : null,
      '- 어느 두 글에도 똑같은 문장이 있으면 안 됩니다(다른 묶음의 글과도 마찬가지). 글마다 문장을 잇거나 나누는 방식, 말의 차례, 서술어, 꾸미는 말을 달리합니다.',
      vary ? '- 활동·평가 항목의 이름과 교과에서 쓰는 낱말(배운 내용의 이름)은 바꾸지 않습니다. 문체는 초안처럼 명사형(~함, ~음, ~임)으로 끝냅니다.' : null,
      !vary || hasLevels ? "- '수준'은 평가 항목별 단계입니다. 그 단계에 어울리는 표현을 아래에서 고루 골라 쓰고, 다른 단계처럼 읽히게 쓰지 않습니다." : null,
      ...(!vary || hasLevels ? palette : []),
      "- '피할 문장'에 적힌 문장은 그대로 다시 쓰지 않습니다.",
      anyNear ? "- '닮은 글'은 다른 학생의 글입니다. 앞서 쓴 글이 이 글과 너무 닮아 다시 씁니다. 그 글과 문장 짜임, 말의 차례, 서술어가 겹치지 않게 더 크게 바꿔 씁니다." : null,
      '[입력]',
      JSON.stringify(input),
      "[출력] {\"g1\":[\"글\",\"글\"],\"g2\":[\"글\"]} 형태의 JSON만 출력합니다. 묶음마다 배열의 길이는 '개수'와 같아야 합니다.",
    ].filter((x) => x != null).join('\n');
  };

  // ── 겹침 찾기 ────────────────────────────────────────────────────────
  // 학기 표시('(1학기) ')는 글머리 표지라 문장을 견줄 때는 뗀다
  const HEAD = /^\(\s*\d\s*학기\s*\)\s*/;
  const bodyOf = (text) => String(text || '').replace(HEAD, '');
  // 같은 칸에서 학생끼리 겹치는 글을 세 갈래로 찾는다.
  //  same: 글 전체가 똑같다 · shared: 서로 다른 글에 똑같은 문장이 들어 있다 · pairs: 글자가 sim(70%) 이상 겹친다
  //  cols: [{ id, texts: [{ no, t }] }]
  //  → { same, shared, pairs, cells(똑같은 글·같은 문장이 든 칸 수), near(닮은 두 학생의 수: 똑같은 글끼리도 한 쌍으로 센다) }
  P.overlap = (cols, sim) => {
    const limit = sim || 0.7;
    const same = [];
    const shared = [];
    const pairs = [];
    let cells = 0;
    let near = 0;
    for (const col of cols) {
      const byText = new Map();
      for (const x of col.texts) { if (!x.t) continue; const k = norm(x.t); if (!byText.has(k)) byText.set(k, []); byText.get(k).push(x); }
      const uniq = [];
      const hit = new Set(); // 똑같은 글이거나 같은 문장이 든 학생
      for (const list of byText.values()) {
        if (list.length > 1) { same.push({ col, nos: list.map((x) => x.no), text: list[0].t }); for (const x of list) hit.add(x.no); near += (list.length * (list.length - 1)) / 2; }
        uniq.push({ no: list[0].no, t: list[0].t, nos: list.map((x) => x.no), g: gramsOf(norm(list[0].t)) });
      }
      const bySen = new Map();
      uniq.forEach((u, ui) => {
        const mine = new Set();
        for (const sen of K.splitSentences(bodyOf(u.t))) {
          const k = norm(sen);
          if (k.length < 6 || mine.has(k)) continue;
          mine.add(k);
          if (!bySen.has(k)) bySen.set(k, { sentence: sen, us: [] });
          bySen.get(k).us.push(ui);
        }
      });
      for (const v of bySen.values()) {
        if (v.us.length < 2) continue;
        const nos = [].concat(...v.us.map((ui) => uniq[ui].nos)).sort((a, b) => a - b);
        shared.push({ col, sentence: v.sentence, nos });
        for (const no of nos) hit.add(no);
      }
      for (let a = 0; a < uniq.length; a += 1) {
        for (let b = a + 1; b < uniq.length; b += 1) {
          const v = dice(uniq[a].g, uniq[b].g);
          if (v < limit) continue;
          pairs.push({ col, a: uniq[a].no, b: uniq[b].no, sim: v, ta: uniq[a].t, tb: uniq[b].t, na: uniq[a].nos, nb: uniq[b].nos });
          near += uniq[a].nos.length * uniq[b].nos.length;
        }
      }
      cells += hit.size;
    }
    same.sort((x, y) => y.nos.length - x.nos.length);
    shared.sort((x, y) => y.nos.length - x.nos.length);
    pairs.sort((x, y) => y.sim - x.sim);
    return { same, shared, pairs, cells, near };
  };
  // 글 하나를 다른 글들과 견준다. others: [{ g: 두 글자 조각, keys: 문장(견줄 꼴) 집합, t }]
  //  → { n: sim 이상 닮은 글 수, max: 가장 닮은 정도, shared: 다른 글에도 있는 문장 수, near: 가장 닮은 글 두 개 }
  P.shape = (text) => ({ t: text, g: gramsOf(norm(text)), keys: new Set(K.splitSentences(bodyOf(text)).map(norm).filter((k) => k.length >= 6)) });
  P.judge = (text, others, sim) => {
    const limit = sim || 0.7;
    const me = P.shape(text);
    const hits = [];
    let max = 0;
    let shared = 0;
    const seen = new Set();
    for (const o of others) {
      const v = norm(o.t) === norm(text) ? 1 : dice(me.g, o.g);
      if (v > max) max = v;
      if (v >= limit) hits.push({ v, t: o.t });
      for (const k of me.keys) if (o.keys.has(k) && !seen.has(k)) { seen.add(k); shared += 1; }
    }
    hits.sort((x, y) => y.v - x.v);
    return { n: hits.length, max, shared, near: hits.slice(0, 2).map((x) => x.t) };
  };

  // ── AI 없이 바꿔 쓰기 ────────────────────────────────────────────────
  // 뜻과 수준은 그대로 두고, 틀림없이 바꿔도 되는 자리(끝맺음·이음말·몇몇 낱말)만 바꾼다.
  // '하다'가 붙어 동작을 나타내는 말(끝맺음을 '~하는 모습을 보임'으로 바꿔도 되는 말)
  const VERB = '참여|설명|표현|발표|해결|완성|정리|이해|파악|실천|노력|제시|활용|수행|탐구|조사|관찰|계획|협력|분류|요약|평가|비교|계산|작성|제작|낭독|연주|감상|질문|기록|소개|전달|적용|구별|구분|분석|추론|실행|제안|탐색|실습|연습|도전|생활|제출|준비|발견|선택|결정|판단|예측|측정|실험|토의|토론|대화|경청|공감|배려|존중|칭찬|격려|양보|봉사|안내|점검|확인|검토|수정|보완|개선|구성|설계|구상|창작|묘사|서술|논의|주장|반박|설득|증명|복습|독서|낭송|수집|검색|정돈|관리|사용|이용|응용|해석|성찰|반성|다짐|도출|모색|재구성|구조화|정의|고려|참고|연결|측정|진행|운영|담당|시도|집중|몰두|기여|공유|합의|조율|중재|생각|상상|구현|개발|보관|정비|청소|형성|유지|놀이|활동|운동|체험|경험|반복|학습|공부|인식|이야기|말|노래|인사|소통|교류|관람|견학|조작|구성|배열|정렬|나열|변환|입력|저장|공연|합주|합창|전시|출품|완주|실시|시행|착용|섭취|복용|절약|분리배출|재활용';
  // '하다'가 붙지만 상태를 나타내는 말(동작처럼 바꾸면 틀린 말이 된다)
  const STATE = '필요|중요|가능|다양|유용|위험|부족|충분|적절|정확|분명|확실|성실|건강|행복|편안|불편|유리|불리|복잡|단순|간단|특별|비슷|동일|적합|미흡|우수|탁월|능숙|익숙|미숙|원활|원만|활발|조용|차분|침착|신중|솔직|정직|친절|다정|따뜻|훌륭|대단|심각|곤란|당연|마땅|타당|정당|공정|공평|평등|안전|청결|깨끗|꾸준|꼼꼼|부지런|씩씩|의젓|튼튼|명확|뚜렷|풍부|자유로';
  // 해낸 일을 말하는 낱말('~해 냄'으로 바꿔도 어색하지 않다)
  const ACHIEVE = '설명|표현|발표|해결|완성|정리|파악|제시|수행|탐구|조사|분류|요약|비교|계산|작성|제작|연주|기록|소개|전달|적용|구별|구분|분석|추론|실행|발견|판단|예측|측정|점검|확인|검토|수정|보완|개선|구성|설계|구상|창작|묘사|서술|반박|설득|증명|수집|정돈|관리|응용|해석|도출|재구성|구조화|정의|구현|개발|조율|중재|진행|운영';
  const achieved = new RegExp(`(?:${ACHIEVE})$`);
  // 낮은 단계나 도움·노력을 나타내는 문장: 더 잘한 것처럼 읽히는 끝맺음은 쓰지 않는다
  const LOW = /도움|안내|부분적|기본적|기초적|노력|조금씩|대체로|어느 정도|익혀|서툴|어려움|필요|미흡|아직|점차|차츰/;
  const setJong = (ch, j) => String.fromCharCode(ch.charCodeAt(0) - K.jong(ch) + j);
  // 이름씨로 끝난 문장(서술어가 아니다)
  const NOUN_END = /(?:마음|처음|다음|모음|걸음|웃음|울음|얼음|기쁨|슬픔|아픔|관심|중심|양심|욕심|진심|결심|사람|바람|보람|이름|여름|구름|게임|모임|책임|움직임|느낌|도움|배움|가르침|어려움|즐거움|꿈|힘|셈|숨|잠|팀|밤|삶|땀)\.?$/;
  // 서술어를 꾸미는 말(목적어와 서술어 사이에 올 수 있다)
  const ADVERB = /(?:게|히|으로|껏|도록|없이|같이|많이|깊이|높이|틈틈이|곰곰이|깨끗이|일일이|낱낱이|가까이|멀리|빨리|널리|고루|두루)$|^(?:잘|더|늘|다시|먼저|함께|자주|항상|언제나|스스로|끝까지|마지막까지|서로|모두|직접|바로|곧|꼭|더욱|가장|매우|아주|조금씩|차츰|점차|미리)$/;
  const ADN_WORD = { 만듦: '만드는', 이끎: '이끄는', 도움: '돕는', 주움: '줍는', 구움: '굽는', 누움: '눕는', 들음: '듣는', 물음: '묻는', 걸음: '걷는', 깨달음: '깨닫는', 지음: '짓는', 이음: '잇는' };
  // 끝 서술어의 주어가 따로 있는가(학생이 아닌 다른 주어). w: 낱말들(끝이 서술어)
  //  목적어가 있으면 그 뒤에, 없으면 끝에서 세 낱말 안에 '~이/가'가 있을 때만 그렇게 본다(앞쪽의 '~이/가'는 안긴 문장의 주어다)
  const SUBJ = /[가-힣](?:이|가|께서)$/;
  const GOES = /(?:가가|아가|어가|라가|려가|져가|나가|러가|워가|여가)$/; // '다가가, 찾아가, 나가'처럼 '가'로 끝나는 움직씨(주어가 아니다)
  const isSubject = (x) => SUBJ.test(x) && !ADVERB.test(x) && !GOES.test(x);
  const otherSubject = (w) => {
    const n = w.length;
    let obj = -1;
    for (let i = n - 2; i >= 0; i -= 1) if (/[가-힣][을를]$/.test(w[i])) { obj = i; break; }
    for (let i = obj >= 0 ? obj + 1 : Math.max(0, n - 4); i < n - 1; i += 1) if (isSubject(w[i])) return true;
    return false;
  };
  const wordsOf = (s) => s.replace(/\.$/, '').split(' ');
  // '~하는' 뒤에 붙여 학생이 한 일로 적는 끝맺음들(뜻과 수준은 같다)
  const shows = (adn) => [`${adn} 모습을 보임.`, `${adn} 모습을 보여 줌.`, `${adn} 모습이 관찰됨.`];
  const SHOWN = /모습[을이] (?:보임|보여 줌|관찰됨|돋보임|두드러짐)\.$/; // 이미 그런 끝맺음이다
  // 학생이 한 일을 말하는 문장(끝 서술어에 목적어가 있고 다른 주어가 없다)의 끝을 '~는'으로 바꾼 꼴. 아니면 null
  const BETWEEN = /(?:아|어|여|해|며|고|서|과|와|에게|에|에서|로|께|한테|마다|까지|부터|도|만)$/; // 목적어와 서술어 사이에 올 수 있는 말(이음꼴·부사어)
  const showForm = (s) => {
    const t = s.replace(/\.$/, '');
    if (SHOWN.test(s) || /필요로/.test(t)) return null;
    const w = t.split(' ');
    const n = w.length;
    const last = w[n - 1];
    if (n < 3 || /(?:보임|지님|갖춤|가짐|있음|없음|됨|앎|같음|다름|모름|맡음|얻음|받음)$/.test(last)) return null;
    let p = -1;
    for (let i = n - 2; i >= Math.max(0, n - 7); i -= 1) {
      if (/[가-힣][을를]$/.test(w[i])) { p = i; break; }
      if (!ADVERB.test(w[i]) && !BETWEEN.test(w[i])) return null;
    }
    if (p < 0) return null;
    for (let i = Math.max(0, n - 7); i < n - 1; i += 1) if (isSubject(w[i])) return null; // 다른 주어가 있을 수 있다
    let adn = '';
    for (const k in ADN_WORD) if (last.endsWith(k)) adn = last.slice(0, -k.length) + ADN_WORD[k];
    const ch = last.slice(-1);
    if (adn) { /* 불규칙 */ } else if (ch === '함') adn = last.slice(0, -1) + '하는';
    else if (ch === '음' && last.length > 1 && K.jong(last.slice(-2, -1)) > 0) adn = last.slice(0, -1) + '는';
    else if (K.jong(ch) === 16 && ch !== '음') adn = last.slice(0, -1) + setJong(ch, 0) + '는';
    else return null;
    return w.slice(0, n - 1).concat(adn).join(' ');
  };
  // 'X이 강함' → '강한 X을 지님'으로 바꿀 수 있는 그림씨
  const ADJ = { 강함: '강한', 좋음: '좋은', 깊음: '깊은', 바름: '바른', 따뜻함: '따뜻한', 뛰어남: '뛰어난', 풍부함: '풍부한', 남다름: '남다른', 뚜렷함: '뚜렷한', 섬세함: '섬세한', 훌륭함: '훌륭한', 우수함: '우수한' };
  // '~고 있음'을 '~는 중임'으로 바꿔도 되는 말: 해 나가는 일을 말하는 움직씨만(알고 있음·이해하고 있음처럼 상태를 말하는 말은 안 된다)
  const GOING = '가|나가|자라|쌓|넓히|키우|기르|익히|배우|늘리|찾|바꾸|고치|다듬';
  const DOING = '노력|연습|준비|도전|시도|탐색|탐구|연구|공부|학습|훈련|실천|진행|성장|발전|개선|보완|수정';
  const goingStem = (s, tail) => new RegExp(`^(.*(?:${DOING})하)${tail}\\.$`).exec(s) || new RegExp(`^(.*[을를] 하)${tail}\\.$`).exec(s) || new RegExp(`^(.*(?:^| )(?:${GOING}))${tail}\\.$`).exec(s);
  // 끝맺음을 바꾼 문장들. s는 마침표로 끝난다. → { main: 먼저 쓸 꼴, late: 다른 꼴을 다 쓴 뒤에 쓸 꼴(지난 일로 적는 '~하였음') }
  const endings = (s) => {
    const low = LOW.test(s);
    const R = (main, late) => ({ main: main || [], late: late || [] });
    const other = otherSubject(wordsOf(s.replace(/ 수 있음\.$/, '.'))); // 학생이 아닌 주어가 있으면 '학생이 ~하는 모습'으로 바꾸지 않는다
    let m = /^(.*[가-힣])할 수 있음\.$/.exec(s);
    if (m) {
      if (other || new RegExp(`(?:${STATE})$`).test(m[1])) return R();
      const sh = shows(m[1] + '하는');
      return R([m[1] + '함.', sh[0]].concat(low ? [] : [m[1] + '할 줄 앎.', m[1] + '하는 능력을 갖춤.'], sh.slice(1)), [m[1] + '하였음.']);
    }
    if (/[가-힣] 수 있음\.$/.test(s)) {
      // '~일 수 있음', '~울 수 있음'은 상태를 말하는 일이 많아 틀림없는 낱말만, 그 밖의 꾸밈말(다를, 클 …)은 건너뛴다
      if (/[일울] 수 있음\.$/.test(s) && !/(?:보일|붙일|줄일|높일|기울일|움직일|들일|배울|세울|키울|외울|채울|치울|지울|피울|태울|깨울|도울|주울) 수 있음\.$/.test(s)) return R();
      if (/(?:다를|클|멀|빠를|느릴|바쁠|나쁠|기쁠|슬플|아플|힘들|드물|같을|좋을|작을|많을|적을|높을|낮을|짧을|깊을|넓을|좁을|밝을|없을|있을) 수 있음\.$/.test(s)) return R();
      const adn = K.adnominal(s);
      if (other || !adn || !/는$/.test(adn)) return R();
      const sh = shows(adn);
      return R([sh[0]].concat(low ? [] : [s.replace(/ 수 있음\.$/, ' 줄 앎.'), adn + ' 능력을 갖춤.'], sh.slice(1)));
    }
    if (/[가-힣] 줄 앎\.$/.test(s)) return R([s.replace(/ 줄 앎\.$/, ' 수 있음.')]);
    if (/(?:려고|고자|도록) 노력함\.$/.test(s)) return R([s.replace(/노력함\.$/, '애씀.')].concat(shows(s.replace(/노력함\.$/, '노력하는'))));
    m = new RegExp(`^(.*(?:${VERB}))함\\.$`).exec(s);
    if (m) { const sh = shows(m[1] + '하는'); return R(other ? [] : [sh[0]].concat(low || !achieved.test(m[1]) || /해 [가-힣]+$/.test(m[1]) ? [] : [m[1] + '해 냄.'], sh.slice(1)), [m[1] + '하였음.']); }
    m = /^(.*(?:발달|성장|발전|향상|변화))함\.$/.exec(s);
    if (m) return R([], [m[1] + '하였음.']);
    m = /^(.*(?:향상|발달|성장|개선|신장|발전))됨\.$/.exec(s);
    if (m) return R([], [m[1] + '되었음.']);
    if (/[가-힣](?:해|아|어|워)짐\.$/.test(s)) return R([], [s.replace(/짐\.$/, '졌음.')]);
    const show1 = (adn) => (other ? [] : shows(adn));
    if (/(?:와|워|려|겨|쳐|혀|여|해|아|어)\s?줌\.$/.test(s)) return R(show1(s.replace(/줌\.$/, '주는')), [s.replace(/줌\.$/, '주었음.')]);
    if (/해\s?냄\.$/.test(s)) return R(show1(s.replace(/냄\.$/, '내는')), [s.replace(/냄\.$/, '냈음.')]);
    if (/(?:해|아|어|워|여) 나감\.$/.test(s)) return R(show1(s.replace(/나감\.$/, '나가는')), [s.replace(/나감\.$/, '나갔음.')]);
    if (/(?:쳐|아|어|여|해) 씀\.$/.test(s)) return R(show1(s.replace(/씀\.$/, '쓰는')), [s.replace(/씀\.$/, '썼음.')]);
    if (/더 찾아봄\.$/.test(s)) return R([s.replace(/찾아봄\.$/, '알아봄.')], [s.replace(/찾아봄\.$/, '찾아보았음.')]);
    if (/(?:해|아|어|여) 봄\.$/.test(s)) return R([], [s.replace(/ 봄\.$/, ' 보았음.')]);
    if (/[에를을] 붙임\.$/.test(s)) return R([], [s.replace(/붙임\.$/, '붙였음.')]);
    m = /^(.*[가-힣](?:력|감|심|창의성|성실성|적극성|자주성|사회성|협동성|주도성|독창성|융통성))이 있음\.$/.exec(s);
    if (m) return R([m[1] + '을 지님.']);
    m = /^(.*(?:끈기|의지|열정|재능|소질))[이가] 있음\.$/.exec(s);
    if (m) return R([K.josa(m[1], '을/를') + ' 지님.']);
    // '~는 책임감이 강함' → '~는 강한 책임감을 지님'
    m = /^(.*(?:는|은|던) )([가-힣]+)[이가] ([가-힣]+)\.$/.exec(s);
    if (m && ADJ[m[3]]) return R([`${m[1]}${ADJ[m[3]]} ${K.josa(m[2], '을/를')} 지님.`]);
    if (/[이가] 돋보임\.$/.test(s)) return R([s.replace(/돋보임\.$/, '두드러짐.'), s.replace(/돋보임\.$/, '눈에 띔.')]);
    if (/[이가] 두드러짐\.$/.test(s)) return R([s.replace(/두드러짐\.$/, '돋보임.'), s.replace(/두드러짐\.$/, '눈에 띔.')]);
    if (/(?:태도|자세|능력|의지|역량|소양|습관)[을를] 지님\.$/.test(s)) return R([s.replace(/지님\.$/, '보임.'), s.replace(/지님\.$/, '갖춤.')]);
    if (/(?:마음|마음씨|생각|꿈)[을를] 지님\.$/.test(s)) return R([s.replace(/지님\.$/, '가짐.')]);
    if (/[가-힣][을를] 보임\.$/.test(s)) return R([s.replace(/보임\.$/, '보여 줌.')]);
    if (/[가-힣][을를] 앎\.$/.test(s)) return R([s.replace(/앎\.$/, '알고 있음.')]);
    if (/(?:본보기|모범|귀감|도움|힘|자극|위로|활력)[이가] 됨\.$/.test(s)) return R([s.replace(/됨\.$/, '되고 있음.')]);
    if (/할 것으로 기대됨\.$/.test(s)) return R([s.replace(/할 것으로 기대됨\.$/, '하리라 기대됨.')]);
    // '익혀 가고 있음'처럼 앞말에 이어진 '가다'만(어디로 가고 있다는 말은 건드리지 않는다)
    if (/[아어여해워와려혀쳐겨켜져러라내세매래펴] 가고 있음\.$/.test(s)) return R([s.replace(/ 가고 있음\.$/, ' 가는 중임.'), s.replace(/ 가고 있음\.$/, ' 나가고 있음.')]);
    if (/[아어여해워와려혀쳐겨켜져러라내세매래펴] 가는 중임\.$/.test(s)) return R([s.replace(/ 가는 중임\.$/, ' 가고 있음.'), s.replace(/ 가는 중임\.$/, ' 나가고 있음.')]);
    m = goingStem(s, '고 있음');
    if (m) return R([m[1] + '는 중임.']);
    m = goingStem(s, '는 중임');
    if (m) return R([m[1] + '고 있음.']);
    const adn = showForm(s);
    return adn ? R(shows(adn)) : R();
  };
  // 문장 안에서 바꿔 쓸 자리: [찾는 꼴, 바꿀 말, 쓸 수 있는가(문장)]. 한 문장에서 처음 나온 한 곳만 바꾼다
  // '~하고 싶은, ~하고 있음, ~하고 나서'처럼 뒤에 도움 풀이씨가 오는 '고'는 '며'로 바꾸면 틀린 말이 된다
  const AUX = '(?!싶|있|나서|난 |나면|나니|말|보니|보면|계시)';
  const hadaGo = new RegExp(`(${VERB})하고 ${AUX}`);
  const hadaMyeo = new RegExp(`(${VERB})하며 `);
  const STEMS = '챙기|살피|지키|나누|가꾸|꾸미|익히|다루|즐기|기르|세우|배우|키우|이루|바꾸|고치|느끼|견디|그리|나타내|드러내|해내|찾아내|밝히|넓히|높이|줄이|붙이|기다리|도와주|모으|맡';
  const JOSA = { 을: '를', 과: '와', 이: '가', 은: '는' };
  const SITES = [
    [hadaGo, '$1하며 ', (s) => !/며,? /.test(s)], [hadaMyeo, '$1하고 ', (s) => !hadaGo.test(s)], [hadaMyeo, '$1하면서 '],
    [new RegExp(`(${VERB})하여 `), '$1해 '], [new RegExp(`(${VERB})해 (?!냄|봄|줌|둠|내|보|주|낸|본|준|볼|낼|줄|나[가감갔]|가|갔|감|간|오|와|왔|온|놓|두|버|드)`), '$1하여 '],
    [/할 수 있으며, /, '할 수 있고, '], [/할 수 있고, /, '할 수 있으며, '],
    [new RegExp(`(${STEMS.replace(/\|모으\|맡$/, '')})고 ${AUX}`), '$1며 ', (s) => !/며,? /.test(s)],
    [new RegExp(`(${STEMS.replace(/\|모으\|맡$/, '')})며 `), '$1면서 '],
    [/근거를 들어 /, '근거를 제시하며 ', (s) => !/하며 /.test(s)], [/까닭([을과이은])/, (x, j) => '이유' + JOSA[j]],
    [/([을를]) 바탕으로 /, '$1 토대로 '], [/([을를]) 토대로 /, '$1 바탕으로 '],
    [/에 대해 /, '에 대하여 '], [/에 관해 /, '에 관하여 '], [/([을를]) 통해 /, '$1 통하여 '],
    [/활동에서 /, '활동 중에 '], [/활동 중 (생긴|느낀|알게 된|배운|겪은|떠오른|발견한)/, '활동을 하다가 $1'],
    [new RegExp(`(${VERB})할 때 `), '$1하는 과정에서 '],
    [/(교육|활동|수업|실험|토의|토론|발표|관찰|조사|체험|학습|평가|연습|경기|감상|독서|견학) 후 /, '$1 뒤 '],
    [/모둠 친구들과 /, '모둠원들과 '], [/의견을 나누며 /, '의견을 주고받으며 '],
    [/도움을 받아 /, '도움으로 '], [/안내를 받아 /, '안내에 따라 '],
    [/궁금한 점([을이은])/, '궁금증$1'], [/관심을 보이며 /, '관심을 가지고 '], [/망설였으나 /, '주저했으나 '],
    [/([을를]) 정해 /, '$1 정하여 '], [/친구 사이에서 /, '친구끼리 '],
    [/(^| )(차분|꼼꼼|성실|꾸준|정확|분명|충실|조용|솔직|신중|적절|확실|철저|명확|원만|당당|자세)히 /, '$1$2하게 '],
    [/(^| )(차분|꼼꼼|성실|꾸준|정확|분명|충실|조용|솔직|신중|적절|확실|철저|명확|원만|당당|자세)하게 /, '$1$2히 '],
    [/(^| )스스로 /, '$1자기 힘으로 '], [/(^| )끝까지 /, '$1마지막까지 '], [/(^| )다시 (살펴|확인|읽|점검|검토|생각|고쳐|정리|연습|풀)/, '$1한 번 더 $2'],
    [/(들과|친구와|짝과) 함께 /, '$1 같이 '], [/(^| )다양한 /, '$1여러 가지 '], [/(^| )여러 가지 /, '$1다양한 '],
    [/(^| )알맞은 /, '$1적절한 '], [/(^| )알맞게 /, '$1적절하게 '], [/(^| )자신의 /, '$1자기 '],
    [/(^| )적극적으로 /, '$1능동적으로 '], [/(^| )빠짐없이 /, '$1빠뜨리지 않고 '], [/학기 내내 /, '한 학기 동안 '],
    [/(^| )조금씩 /, '$1차츰 '], [/(^| )차근차근 /, '$1하나하나 '], [/기본적인 수준에서 /, '기초적인 수준에서 '],
    [/(^| )(찾아|모아|다가가|만들어|나누어|바꾸어|살펴|골라|세워) /, '$1$2서 '],
  ];
  // 나란히 놓인 그림씨는 차례를 바꿔도 뜻이 같다: '안전하고 건강하게' → '건강하고 안전하게'
  const ADJS = '안전|건강|정확|꼼꼼|성실|차분|신중|깨끗|단정|공손|친절|다정|솔직|분명|명확|조용|능숙|정직|부지런|활발|침착|씩씩|공정|공평|원만|당당|철저|충실|확실|적절|자세|편안|겸손|진지|유연|간단|간결|정교|세심|섬세|신속|원활';
  SITES.push([new RegExp(`(^| )(${ADJS})하고 (${ADJS})(하게|한) `), '$1$3하고 $2$4 ']);
  // 바꾸면 안 되는 곳(평가 항목·활동 이름, 따옴표·괄호 안)은 표로 가려 두었다가 되돌린다
  const NAMED = /[가-힣]기(?= (?:활동|결과물|결과|과제|평가|수업|시간|단원|학습|놀이|프로젝트|발표|연습))/g;
  const mask = (s, keep) => {
    const held = [];
    const hold = (x) => { held.push(x); return `\u0001${held.length - 1}\u0002`; };
    let t = s;
    for (const k of (keep || []).slice().sort((a, b) => b.length - a.length)) if (k && k.length >= 4 && t.includes(k)) t = t.split(k).join(hold(k));
    t = t.replace(/'[^']*'|"[^"]*"|‘[^’]*’|“[^”]*”|\([^)]*\)|「[^」]*」/g, hold);
    // '○○하기 활동에서'처럼 이름으로 쓰인 구절: 그 앞의 쉼표(없으면 문장 머리)부터 '기'까지
    let m;
    let cut = -1;
    NAMED.lastIndex = 0;
    while ((m = NAMED.exec(t))) cut = m.index + 1;
    if (cut > 0) { const from = Math.max(t.lastIndexOf(', ', cut) + 2, 0); t = t.slice(0, from) + hold(t.slice(from, cut)) + t.slice(cut); }
    return { t, back: (x) => x.replace(/\u0001(\d+)\u0002/g, (y, n) => held[+n]) };
  };
  // 한 문장을 바꿔 쓴 꼴들(적게 바꾼 것부터). 본디 문장은 넣지 않는다. opt.keep: 바꾸면 안 되는 이름들
  P.forms = (sentence, opt) => {
    const o = opt || {};
    const base = K.ensurePeriod(String(sentence || '').trim());
    if (!/[가-힣]\.$/.test(base)) return [];
    const { t, back } = mask(base, o.keep);
    const E = endings(t);
    const sites = SITES.filter(([re, , ok]) => re.test(t) && (!ok || ok(t))).slice(0, 6);
    const masks = [];
    for (let m = 0; m < (1 << sites.length); m += 1) masks.push(m);
    const bits = (m) => { let n = 0; for (let x = m; x; x >>= 1) n += x & 1; return n; };
    masks.sort((a, b) => bits(a) - bits(b) || a - b);
    const out = [];
    const seen = new Set([norm(base)]);
    const max = o.max || 40;
    for (const ends of [[t].concat(E.main), E.late]) {
      for (const m of masks) {
        for (const e of ends) {
          let v = e;
          sites.forEach(([re, to], i) => { if (m & (1 << i)) v = v.replace(re, to); });
          v = K.tidy(back(v));
          const k = norm(v);
          if (seen.has(k)) continue;
          seen.add(k);
          out.push(v);
          if (out.length >= max) return out;
        }
      }
    }
    return out;
  };
  // 명사형으로 끝난 문장을 '~며,'로 이어 붙일 수 있는 꼴로. 끝이 서술어인지 알 수 없으면 null
  const toMyeo = (sentence) => {
    const t = String(sentence || '').trim().replace(/\.$/, '');
    const ch = t.slice(-1);
    if (!K.isHangul(ch) || NOUN_END.test(t) || /[며고],\s/.test(t)) return null;
    if (ch === '음') return t.slice(0, -1) + '으며,';
    const j = K.jong(ch);
    if (j === 16) return t.slice(0, -1) + setJong(ch, 0) + '며,';
    if (j === 10) return t.slice(0, -1) + setJong(ch, 8) + '며,';
    return null;
  };
  P.toMyeo = toMyeo;
  const LINKS = ['또한', '아울러', '이와 함께', '더불어'];
  // 앞 문장에 기대는 문장(차례를 바꾸거나 이음말을 붙이면 안 된다)
  const LEAN = /^(?:또한|아울러|더불어|그리고|특히|한편|이와|이를|이에|이후|이때|이로|이처럼|이렇게|이러한|그러나|하지만|따라서|그래서|그리하여|나아가|더 나아가|그 결과|그 과정|그 후|그 뒤|그때|이 과정|이 활동|이 경험|이 점)[\s,]/;
  const ORDERS = { 2: [[0, 1], [1, 0]], 3: [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [1, 0, 2], [2, 1, 0]] };
  const orderOf = (n, k) => (ORDERS[n] ? ORDERS[n][k % ORDERS[n].length] : Array.from({ length: n }, (_, i) => (i + k) % n));
  // 한 칸(같은 항목의 학생별 글)에서 학생끼리 똑같은 문장이 남지 않게 바꿔 쓴다.
  //  texts: [{ no, t, lock(선생님이 손본 글: 되도록 그대로), free(기준 문장으로 만든 글: 문장 차례를 바꾸거나 이어도 된다) }]
  //  opt.keep: 바꾸면 안 되는 이름들 · opt.owner(Map)·opt.all(Set): 여러 글을 합쳐 한 칸에 넣는 경우 함께 쓰는 임자 표
  //  opt.limitOf(번호): 그 학생의 글이 넘으면 안 되는 바이트 수(없으면 0). 바꿔 쓴 글이 한도를 새로 넘기지 않게 한다
  //  opt.mates(번호): 같은 칸에 함께 들어가는 그 학생의 다른 글들(합쳐 넣는 칸). 이어 놓았을 때 같은 끝맺음이 되풀이되지 않게 본다
  //  → { out: Map(번호 → 새 글), left(바꿀 말이 없어 남은 같은 문장 수) }
  P.unshare = (texts, opt) => {
    const o = opt || {};
    const items = texts.filter((x) => x && x.t).map((x) => {
      const head = (HEAD.exec(x.t) || [''])[0];
      return { no: x.no, lock: !!x.lock, free: !!x.free, head, sens: K.splitSentences(x.t.slice(head.length)), orig: x.t, touched: false };
    });
    items.sort((a, b) => (a.lock === b.lock ? a.no - b.no : a.lock ? -1 : 1)); // 손본 글이 먼저 자리를 잡는다
    const keyOf = (sen) => { const k = norm(sen); return k.length >= 6 ? k : ''; };
    const loose = (it) => it.free && it.sens.length > 1 && !it.sens.some((sen, i) => i > 0 && LEAN.test(sen));
    // 1) 글 전체가 똑같은 학생들: 한 명만 그대로 두고 나머지는 문장 차례부터 달리한다
    const byText = new Map();
    for (const it of items) { const k = norm(it.orig); if (!byText.has(k)) byText.set(k, []); byText.get(k).push(it); }
    for (const list of byText.values()) {
      list.forEach((it, k) => {
        if (!k || !loose(it)) return;
        const ord = orderOf(it.sens.length, k);
        if (ord.every((v, i) => v === i)) return;
        it.sens = ord.map((i) => it.sens[i]);
        it.touched = true;
      });
    }
    // 2) 문장마다 먼저 온 학생이 임자다. 뒤에 온 학생은 바꿔 쓴 꼴을 쓴다
    const all = o.all || new Set();
    for (const it of items) for (const sen of it.sens) { const k = keyOf(sen); if (k) all.add(k); }
    const owner = o.owner || new Map();
    const fresh = (v) => { const k = keyOf(v); return !!k && !owner.has(k) && !all.has(k); };
    // 새로 붙인 끝맺음(한 글 안에서 같은 끝맺음이 되풀이되지 않게 본다)
    const tailOf = (sen) => { const m = /(모습을 보임|모습을 보여 줌|모습이 관찰됨|능력을 갖춤|줄 앎|해 냄|보여 줌|하였음|[가-힣][았었였]음)\.$/.exec(sen); return !m ? '' : /^모습/.test(m[1]) ? '모습' : /음$/.test(m[1]) ? '지난 일' : m[1]; };
    let left = 0;
    for (const it of items) {
      let links = it.sens.filter((sen) => LEAN.test(sen)).length; // 이미 이음말로 시작하는 문장도 센다(다시 눌러도 더 늘지 않게)
      const take = (i, v) => { it.sens[i] = v; owner.set(keyOf(v), it.no); it.touched = true; };
      // 글자 수 한도: 본디 한도 안이던 글은 한도 안에, 이미 넘은 글은 더 길어지지 않게
      const cap = typeof o.limitOf === 'function' ? o.limitOf(it.no) || 0 : 0;
      const room = cap ? Math.max(cap, K.bytes(it.orig)) : 0;
      const fits = (sens) => !room || K.bytes(it.head + K.joinSentences(sens)) <= room;
      const swap = (i, v) => { const c = it.sens.slice(); c[i] = v; return c; };
      for (let i = 0; i < it.sens.length; i += 1) {
        const sen = it.sens[i];
        const k = keyOf(sen);
        if (!k) continue;
        if (!owner.has(k)) { owner.set(k, it.no); continue; }
        if (owner.get(k) === it.no) continue; // 이 학생의 문장이다
        const forms = P.forms(sen, o);
        // 쓸 수 있는 꼴 가운데, 이 글에 같은 갈래의 끝맺음이 가장 적은 것을 고른다(같으면 덜 바꾼 꼴)
        const beside = typeof o.mates === 'function' ? [].concat(...(o.mates(it.no) || []).map((t) => K.splitSentences(t))) : [];
        const tails = new Map();
        for (const x of it.sens.filter((y, n) => n !== i).concat(beside)) { const fam = tailOf(x); if (fam) tails.set(fam, (tails.get(fam) || 0) + 1); }
        const usable = (f) => fresh(f) && fits(swap(i, f));
        let pick = null;
        let least = Infinity;
        for (const f of forms) {
          if (!usable(f)) continue;
          const n = tails.get(tailOf(f)) || 0;
          if (n < least) { pick = f; least = n; if (!n) break; }
        }
        if (pick) { take(i, pick); continue; }
        // 바꿔 쓸 말을 다 썼으면 이음말을 붙인다(첫 문장이면 뒤로 보낸 뒤에). 한 글에 한 번, 긴 글(여섯 문장부터)은 두 번까지.
        // 이음말이 붙은 문장 바로 옆에는 붙이지 않고, 한 글에 같은 이음말을 두 번 쓰지 않는다
        if (!LEAN.test(sen) && it.sens.length > 1 && links < (it.sens.length >= 6 ? 2 : 1)) {
          const at = i > 0 ? i : loose(it) ? it.sens.length - 1 : -1;
          const around = at === i ? [it.sens[i - 1], it.sens[i + 1]] : [it.sens[it.sens.length - 1]];
          const words = at < 0 || around.some((x) => x && LEAN.test(x)) ? [] : LINKS.filter((l) => !it.sens.some((x) => x.startsWith(l + ' ')));
          let linked = '';
          if (words.length) for (const f of [sen].concat(forms)) { linked = words.map((l) => `${l} ${f}`).find((x) => fresh(x) && fits(swap(i, x))) || ''; if (linked) break; }
          if (linked) {
            if (at !== i) { it.sens.splice(i, 1); it.sens.push(sen); i -= 1; }
            take(at, linked);
            links += 1;
            continue;
          }
        }
        // 그래도 없으면 앞 문장과 '~며,'로 잇는다
        if (it.free && i > 0 && !LEAN.test(sen) && it.sens[i - 1].length + sen.length <= 110) {
          const lead = toMyeo(it.sens[i - 1]);
          const joined = lead ? `${lead} ${sen}` : '';
          if (joined && fresh(joined) && fits(it.sens.slice(0, i - 1).concat([joined], it.sens.slice(i + 1)))) {
            const was = keyOf(it.sens[i - 1]);
            if (owner.get(was) === it.no) owner.delete(was);
            it.sens.splice(i - 1, 2, joined);
            owner.set(keyOf(joined), it.no);
            it.touched = true;
            i -= 1;
            continue;
          }
        }
        // 앞 문장과 이을 수 없으면 뒤 문장과 잇는다
        if (it.free && i + 1 < it.sens.length && !LEAN.test(it.sens[i + 1]) && sen.length + it.sens[i + 1].length <= 110) {
          const lead = toMyeo(sen);
          const joined = lead ? `${lead} ${it.sens[i + 1]}` : '';
          if (joined && fresh(joined) && fits(it.sens.slice(0, i).concat([joined], it.sens.slice(i + 2)))) {
            it.sens.splice(i, 2, joined);
            owner.set(keyOf(joined), it.no);
            it.touched = true;
            continue;
          }
        }
        left += 1;
      }
    }
    const out = new Map();
    for (const it of items) {
      if (!it.touched) continue;
      const t = it.head + K.joinSentences(it.sens);
      if (norm(t) !== norm(it.orig)) out.set(it.no, t);
    }
    return { out, left };
  };

  // cells를 다듬는다.
  //  others: { 과목 id: [이번에 다듬지 않는 학생들의 글] } — 그 글과도 같은 문장이 나오지 않게 한다
  //  apply(cell, 글): 받은 글을 넣는다(받는 대로 바로 부른다)
  //  check(cell, 글, 마지막 차례인가): 부르는 쪽 기준으로 한 번 더 본다(없으면 보지 않는다)
  //    true 넣는다 · false 다시 받는다 · { use: 글 } 그 글을 넣는다(마지막 차례에 가장 나았던 글) · null 넣지 않고 그대로 둔다
  //  → { done, failed, dup(같은 문장이 남은 글 수), weak(닮은 채로 넣은 글 수), kept(나아지지 않아 그대로 둔 글 수), calls }
  P.run = async ({ cells, others, ctx, apply, signal, onProgress, onWait, budget, chat, gap, workers, rounds, check }) => {
    const A = S.ai;
    const ask = chat || A.chatRetry;
    // 쉬는 시간: 정해 주지 않으면 방금 쓴 연결(이어 쓰기로 바뀌면 바뀐 연결) 기준
    const waitFor = () => (gap == null ? (typeof A.gapNow === 'function' ? A.gapNow() : 400) : gap);
    const used = new Map(); // 과목 → 쓴 문장(견줄 꼴)
    const seen = new Map(); // 과목 → 쓴 문장 [{ raw 본디 꼴, n 견줄 꼴, g 두 글자 조각 }]
    const bag = (m, sid, make) => { if (!m.has(sid)) m.set(sid, make()); return m.get(sid); };
    const remember = (sid, text) => {
      const u = bag(used, sid, () => new Set());
      const list = bag(seen, sid, () => []);
      for (const s of K.splitSentences(text)) { const n = norm(s); if (n.length >= 6 && !u.has(n)) { u.add(n); list.push({ raw: s, n, g: gramsOf(n) }); } }
    };
    // 이 글에 다른 학생의 글과 같거나 거의 같은 문장이 있는가
    const clashes = (sid, text) => {
      const u = bag(used, sid, () => new Set());
      const list = bag(seen, sid, () => []);
      for (const s of K.splitSentences(text)) {
        const n = norm(s);
        if (n.length < 6) continue;
        if (u.has(n)) return true;
        const g = gramsOf(n);
        if (list.some((x) => closeTo(n, g, x))) return true;
      }
      return false;
    };
    for (const sid in others || {}) for (const t of others[sid]) remember(sid, t);
    // 이 묶음의 초안과 닮은 문장 가운데 가장 최근 것부터 12개(피할 문장으로 알려 준다)
    const avoid = (part) => {
      const list = seen.get(part.g.sid) || [];
      const base = K.splitSentences(part.g.basis).map((b) => gramsOf(norm(b)));
      const out = [];
      for (let i = list.length - 1; i >= 0 && out.length < 12; i -= 1) if (base.some((b) => dice(b, list[i].g) >= 0.45)) out.push(list[i].raw);
      return out;
    };
    const total = cells.length;
    const stat = { done: 0, failed: 0, dup: 0, weak: 0, kept: 0, calls: 0 };
    const tick = () => { if (onProgress) onProgress(stat.done + stat.kept, total); };
    const stopped = () => signal && signal.aborted;
    const maxRounds = rounds || 3;
    let halt = null; // 한 과목에서 오류가 나면 다른 과목도 다음 요청부터 멈춘다
    let cap = budget || 2000; // 한 번에 받을 글의 양. 답이 잘리면 줄이고, 그 뒤의 과목들도 줄인 크기로 받는다
    let open = () => {};
    const gate = new Promise((res) => { open = res; });
    // 한도에 걸려 기다린 뒤로는 한 줄로 서서 보낸다(여러 과목이 한꺼번에 다시 몰려 또 걸리지 않게)
    let slow = false;
    let line = Promise.resolve();
    const waited = (sec, e) => { slow = true; if (onWait) onWait(sec, e); };
    const inLine = (fn) => { const run = line.then(fn, fn); line = run.catch(() => {}); return run; };

    // 과목 하나를 처음부터 끝까지(겹치는 글은 다음 차례에 다시)
    const runSubject = async (mine) => {
      let pending = mine;
      for (let round = 0; round < maxRounds && pending.length; round += 1) {
        const again = [];
        let cut = 0; // 잘린 요청이 받으려던 글의 양
        for (const parts of P.pack(P.groups(pending), cap)) {
          if (halt) return;
          if (stopped()) throw new A.AiError('작업을 멈췄습니다.', { aborted: true });
          let out = null;
          stat.calls += 1;
          try {
            const send = () => ask({ system: A.SYSTEM, user: P.prompt(parts, Object.assign({}, ctx, { avoid })), signal, onWait: waited, maxTokens: 6000, temperature: 0.9 });
            const text = await (slow ? inLine(send) : send());
            open(); // 첫 답을 받았다: 다른 과목도 함께 시작한다
            out = A.parseJson(text);
          } catch (e) {
            // 답이 잘렸거나 모양이 어긋난 경우: 이 요청의 글만 다음 차례에 더 잘게 나눠 다시 받는다
            if (!(e && (e.badJson || e.code === 'prompt_too_large'))) throw e;
            const want = parts.reduce((n, p) => n + p.cells.length * (p.g.basis.length + 16), 0);
            cut = cut ? Math.min(cut, want) : want;
            for (const p of parts) again.push(...p.cells);
            continue;
          }
          parts.forEach((p, i) => {
            const got = out && out['g' + (i + 1)];
            const arr = Array.isArray(got) ? got : typeof got === 'string' ? [got] : [];
            p.cells.forEach((cell, k) => {
              let t = typeof arr[k] === 'string' ? A.cleanOutput(arr[k]) : '';
              if (!t) { again.push(cell); return; }
              const last = round >= maxRounds - 1;
              const clash = !last && clashes(cell.sid, t); // 같거나 거의 같은 문장이 있다: 다시 받는다
              const v = check ? check(cell, t, last) : true; // 부르는 쪽은 다시 받을 때 알려 줄 '닮은 글'을 여기서 적어 둔다
              if (!last && (clash || v === false)) { again.push(cell); return; }
              if (v && typeof v.use === 'string') { t = v.use; stat.weak += 1; } else if (v !== true) { stat.kept += 1; return; }
              if (clashes(cell.sid, t)) stat.dup += 1;
              remember(cell.sid, t);
              apply(cell, t);
              stat.done += 1;
            });
          });
          tick();
          const w = waitFor();
          if (w) await S.sleep(w);
        }
        pending = again;
        if (cut) cap = Math.min(cap, Math.max(120, Math.floor(cut / 2))); // 잘린 요청의 절반씩
      }
      stat.failed += pending.length;
    };

    // 과목별로 나눠 몇 개씩 함께 돌린다(한 과목 안에서는 차례대로)
    const bySubject = new Map();
    for (const c of cells) bag(bySubject, c.sid, () => []).push(c);
    const queue = Array.from(bySubject.values());
    tick();
    const worker = async (i) => {
      if (i > 0) await gate; // 첫 요청(사용 허락을 묻는 창이 뜰 수 있다)이 끝난 뒤에 함께 돌린다
      while (queue.length && !halt) {
        try { await runSubject(queue.shift()); } catch (e) { halt = halt || e; open(); }
      }
      open();
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(workers || 1, queue.length)) }, (_, i) => worker(i)));
    if (halt) { halt.stat = stat; throw halt; } // 그때까지 받은 글은 이미 들어가 있다
    return stat;
  };
})(typeof window !== 'undefined' ? window : globalThis);
