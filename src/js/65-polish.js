/* AI 다듬기(교과): 학생마다 다른 문장으로.
   같은 초안(같은 수준)을 받은 학생들을 한 묶음으로 보내 '학생 수만큼 서로 다른 글'을 받는다. 학생 번호는 보내지 않는다.
   받은 글에 다른 학생과 같거나 거의 같은 문장이 있으면 그 글만 다시 받는다. */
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

  // 지시문. ctx: { classLine, labels, tones, len, limit, avoid(part) → [피할 문장] }
  P.prompt = (parts, ctx) => {
    const input = {};
    parts.forEach((p, i) => {
      const row = { 과목: p.g.subject, 초안: p.g.basis, 개수: p.cells.length };
      if (p.g.labels && p.g.labels.length) row.수준 = p.g.labels;
      if (p.g.facts) row.근거 = p.g.facts;
      const avoid = ctx.avoid ? ctx.avoid(p) : [];
      if (avoid.length) row['피할 문장'] = avoid;
      input['g' + (i + 1)] = row;
    });
    const palette = (ctx.labels || []).map((label, i) => (PALETTE[(ctx.tones || [])[i]] ? `  · ${label}: ${PALETTE[ctx.tones[i]]}` : null)).filter(Boolean);
    return [
      "[작업] 과목별 '성취수준 및 특기사항' 초안을 학생마다 다른 문장으로 다듬기",
      `[학급] ${ctx.classLine}`,
      ctx.labels && ctx.labels.length ? `[단계] ${ctx.labels.join(' > ')} (왼쪽이 가장 높은 단계)` : null,
      `[분량] ${ctx.len || '글마다 초안과 비슷한 길이'}${ctx.limit ? ', ' + ctx.limit : ''}. 초안보다 길어지지 않게 합니다.`,
      '[방법]',
      "- 묶음마다 '초안'을 바탕으로 '개수'만큼의 글을 씁니다. 글 하나가 학생 한 명의 것입니다.",
      '- 모든 글은 초안과 뜻이 같고 드러나는 수준도 같아야 합니다. 초안에 없는 활동이나 사실을 더하지 않습니다(아래 근거는 예외).',
      "- '근거'가 있는 묶음은 그 학생의 실제 답변·대화·점수·관찰 기록입니다. 그 가운데 학생의 생각이나 과정이 드러나는 구체적인 사실을 한두 가지 골라 초안에 자연스럽게 녹여 씁니다. 근거에 없는 사실은 지어내지 않고, 점수·이름·대화 상대(AI 챗봇)는 쓰지 않으며, 이때는 초안보다 한 문장쯤 길어져도 됩니다.",
      '- 어느 두 글에도 똑같은 문장이 있으면 안 됩니다(다른 묶음의 글과도 마찬가지). 글마다 문장을 잇거나 나누는 방식, 말의 차례, 서술어, 꾸미는 말을 달리합니다.',
      "- '수준'은 평가 항목별 단계입니다. 그 단계에 어울리는 표현을 아래에서 고루 골라 쓰고, 다른 단계처럼 읽히게 쓰지 않습니다.",
      ...palette,
      "- '피할 문장'에 적힌 문장은 그대로 다시 쓰지 않습니다.",
      '[입력]',
      JSON.stringify(input),
      "[출력] {\"g1\":[\"글\",\"글\"],\"g2\":[\"글\"]} 형태의 JSON만 출력합니다. 묶음마다 배열의 길이는 '개수'와 같아야 합니다.",
    ].filter((x) => x != null).join('\n');
  };

  // ── AI 없이 바꿔 쓰기 ────────────────────────────────────────────────
  // 뜻과 수준은 그대로 두고 문장 차례·이음말·끝맺음·낱말을 바꾼 글들을 차례로 내놓는다(같은 글이 겹칠 때 쓴다)
  const VERBS = '참여|설명|표현|발표|해결|완성|정리|이해|파악|실천|노력|제시|활용|수행|탐구|조사|관찰|계획|협력|분류|요약|평가|비교|계산|작성|제작|낭독|연주|감상|질문|기록|소개|전달|적용|구별|구분|분석|추론|실행|제안|탐색|실습|연습|도전';
  const ENDINGS = [
    (x) => x,
    (x) => x.replace(new RegExp(`(${VERBS})할 수 있음\\.$`), '$1하는 모습을 보임.').replace(new RegExp(`(${VERBS})함\\.$`), '$1하는 모습을 보임.'),
    (x) => x.replace(new RegExp(`(${VERBS})할 수 있음\\.$`), '$1할 줄 앎.').replace(new RegExp(`(${VERBS})함\\.$`), '$1해 냄.'),
    (x) => x.replace(/할 수 있음\.$/, '하는 능력을 갖춤.').replace(new RegExp(`(${VERBS})함\\.$`), '$1하는 태도가 드러남.'),
  ];
  const LINKS = ['', '또한 ', '아울러 ', '이와 함께 ', '더불어 '];
  const WORDS = [['스스로', '자기 힘으로'], ['적극적으로', '능동적으로'], ['꾸준히', '지속적으로'], ['친구들과', '또래 친구들과'], ['다양한', '여러 가지'], ['바탕으로', '토대로'], ['활용하여', '이용하여'], ['활동에서', '활동 중에'], ['과정을', '절차를'], ['차근차근', '하나씩'], ['끝까지', '마지막까지']];
  const LINKED = /^(또한|아울러|이와 함께|더불어|그리고|특히|한편)\s/;
  P.variants = (text, max) => {
    const sens = K.splitSentences(text);
    const n = sens.length;
    const out = [];
    const seen = new Set([norm(text)]);
    const lim = max || 60;
    for (let k = 1; k < 400 && out.length < lim; k += 1) {
      const rot = n > 1 ? k % n : 0;
      const e = Math.floor(k / Math.max(1, n)) % ENDINGS.length;
      const l = Math.floor(k / (Math.max(1, n) * ENDINGS.length)) % LINKS.length;
      const w = k % (WORDS.length + 1);
      let list = sens.slice(rot).concat(sens.slice(0, rot)).map((x) => x.replace(LINKED, ''));
      const ei = k % Math.max(1, n);
      // 도움·부분 수준을 나타내는 문장은 끝맺음을 바꾸면 수준이 달라 보일 수 있어 그대로 둔다
      list = list.map((x, i) => ((i === ei || e === 3) && !/도움|안내|부분적|기본적|노력|조금씩|대체로|어느 정도|익혀/.test(x) ? ENDINGS[e](K.ensurePeriod(x)) : x));
      if (n > 1 && LINKS[l]) { const at = 1 + (k % (n - 1 || 1)); if (list[at]) list[at] = LINKS[l] + list[at]; }
      let t = K.joinSentences(list);
      if (w < WORDS.length) { const [a, b] = WORDS[w]; if (t.includes(a)) t = t.replace(a, b); else if (t.includes(b)) t = t.replace(b, a); }
      const key = norm(t);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
    return out;
  };
  // taken(이미 쓰인 글들)과 가장 덜 닮은 바꿔 쓴 글. 없으면 ''
  P.localVary = (text, taken) => {
    let best = '';
    let bestScore = 2;
    for (const v of P.variants(text)) {
      const nv = norm(v);
      let worst = 0;
      let dup = false;
      for (const t of taken) { if (norm(t) === nv) { dup = true; break; } const a = alike(v, t); if (a > worst) worst = a; }
      if (dup) continue;
      const score = worst - (norm(v).slice(0, EDGE) !== norm(text).slice(0, EDGE) ? 0.02 : 0); // 첫머리가 달라진 글을 조금 더 친다
      if (score < bestScore) { bestScore = score; best = v; }
    }
    return best;
  };

  // cells를 다듬는다.
  //  others: { 과목 id: [이번에 다듬지 않는 학생들의 글] } — 그 글과도 같은 문장이 나오지 않게 한다
  //  apply(cell, 글): 받은 글을 넣는다(받는 대로 바로 부른다)
  //  → { done, failed, dup(같은 문장이 남은 글 수), calls }
  P.run = async ({ cells, others, ctx, apply, signal, onProgress, onWait, budget, chat, gap, workers, rounds }) => {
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
    const stat = { done: 0, failed: 0, dup: 0, calls: 0 };
    const tick = () => { if (onProgress) onProgress(stat.done, total); };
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
              const t = typeof arr[k] === 'string' ? A.cleanOutput(arr[k]) : '';
              if (!t) { again.push(cell); return; }
              const clash = clashes(cell.sid, t);
              if (clash && round < maxRounds - 1) { again.push(cell); return; } // 같거나 거의 같은 문장이 있다: 다시 받는다
              if (clash) stat.dup += 1;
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
