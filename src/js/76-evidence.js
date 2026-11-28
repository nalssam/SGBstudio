/* 학생 자료 읽기: 엑셀·CSV·PDF에 든 학생별 평가 기록(단계 체크·점수·메모·답변·챗봇 대화·행발 체크·창체 기록)을
   번호에 맞춰 과목의 평가 항목, 행발, 창체로 옮긴다. 이름 칸은 번호를 찾는 데만 쓰고 저장하지 않으며, 글 속 이름도 지운다. */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const V = (S.evidence = {});

  // ── 글 읽기 ──────────────────────────────────────────────────────────
  // CSV는 구글 설문(UTF-8)과 엑셀에서 저장한 것(CP949)이 섞여 들어온다
  V.decode = (u8) => {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^﻿/, ''); } catch (e) { /* 아래로 */ }
    try { return new TextDecoder('euc-kr').decode(u8); } catch (e) { return new TextDecoder().decode(u8); }
  };
  V.csv = (text) => {
    const t = String(text || '').replace(/^﻿/, '');
    const first = t.split(/\r?\n/, 1)[0] || '';
    const count = (ch) => { let n = 0; let q = false; for (const c of first) { if (c === '"') q = !q; else if (c === ch && !q) n += 1; } return n; };
    const delim = ['\t', ',', ';'].map((d) => [d, count(d)]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = [];
    let row = [];
    let cell = '';
    let q = false;
    for (let i = 0; i < t.length; i += 1) {
      const c = t[i];
      if (q) {
        if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i += 1; } else q = false; } else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  };

  // ── 작은 도구 ────────────────────────────────────────────────────────
  const flat = (s) => String(s == null ? '' : s).replace(/\s+/g, '');
  const low = (s) => flat(s).toLowerCase();
  const clean = (s) => String(s == null ? '' : s).replace(/\r/g, '').replace(/[ \t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const grams = (s) => { const t = flat(s).replace(/[^\p{L}\p{N}]/gu, ''); const g = new Set(); for (let i = 0; i < t.length - 1; i += 1) g.add(t.slice(i, i + 2)); return g; };
  const dice = (a, b) => { const A = grams(a); const B = grams(b); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n += 1; return (2 * n) / (A.size + B.size); };
  // 겹치는 정도: 짧은 쪽이 긴 쪽에 얼마나 들어 있는가(머리글이 평가 요소의 일부만 적은 경우)
  const cover = (short, long) => { const A = grams(short); const B = grams(long); if (!A.size || !B.size) return 0; let n = 0; for (const x of A) if (B.has(x)) n += 1; return n / A.size; };
  V.dice = dice;

  const NO_HEAD = /(^|[^가-힣])(출석\s*)?번호|^번$|^no\.?$|^num(ber)?$|^#$|^학생\s*번호/i;
  const HAKBEON = /학번|student\s*id/i;
  const NAME_HEAD = /^(이름|성명|성\s*명|학생\s*(이름|명)|학생|name|student(\s*name)?|이름을.*|성명을.*|.*이름\s*\(.*\))$/i;
  const SKIP_HEAD = /^(타임\s*스탬프|timestamp|(이메일|e-?mail|전자\s*우편)(\s*주소)?|학년|반|성별|날짜|일시|시간|time|date|제출\s*(시각|시간|일시?)|비밀번호|(휴대\s*)?전화(\s*번호)?|연락처|id|email\s*address)$/i;
  const ROLE_HEAD = /보낸\s*사람|^역할$|^role$|^sender$|^화자$|작성자|^from$|^author$/i;
  const ROLE_STUDENT = /^(학생|student|user|사용자|나|me)$/i;
  const SCORE_HEAD = /점수|score|득점|총점|원점수|환산/i;

  // 생활기록부·평가에서 쓰는 단계 이름의 차례(왼쪽이 높다)
  const SCALES = [
    ['매우잘함', '잘함', '보통', '노력요함'], ['잘함', '보통', '노력요함'], ['매우잘함', '잘함', '보통', '노력필요'], ['잘함', '보통', '노력필요'],
    ['탁월', '우수', '보통', '미흡'], ['매우우수', '우수', '보통', '미흡', '매우미흡'], ['우수', '보통', '미흡'], ['상', '중', '하'], ['상', '중상', '중', '중하', '하'],
    ['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c'], ['도달', '부분도달', '미도달'], ['도달', '미도달'], ['심화', '발전', '기초'], ['◎', '○', '△'], ['◎', '○', '△', '×'],
  ];
  const CHECK_ON = /^(o|○|◯|●|v|✓|✔|√|☑|y|yes|예|네|true|1|있음|해당|ㅇ)$/i;
  const CHECK_OFF = /^(x|×|✕|n|no|아니오|아니요|false|0|-|없음|미해당)$/i;

  // 값 → 이 반 척도의 단계 번호(못 알아보면 null)
  V.levelIndex = (value, labels) => {
    const v = low(value).replace(/[()（）]/g, '');
    if (!v) return null;
    const n = labels.length;
    const mine = labels.map(low);
    const i = mine.indexOf(v);
    if (i >= 0) return i;
    for (const sc of SCALES) {
      const k = sc.indexOf(v);
      if (k < 0) continue;
      if (sc.length === n && sc.every((x, j) => x === mine[j])) return k;
      return Math.round((k / (sc.length - 1)) * (n - 1));
    }
    return null;
  };
  const isLevel = (value, labels) => V.levelIndex(value, labels) != null;

  // 점수: '8 / 10', '8/10', '80점', '8.5'
  V.score = (value) => {
    const t = String(value == null ? '' : value).replace(/\s+/g, '');
    let m = /^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)(점)?$/.exec(t);
    if (m) return { v: +m[1], max: +m[2] };
    m = /^(-?\d+(?:\.\d+)?)(점)?$/.exec(t);
    if (m) return { v: +m[1], max: null };
    return null;
  };
  const maxFromHead = (head) => { const m = /(?:\(|\/|만점\s*)\s*(\d+(?:\.\d+)?)\s*점?\s*\)?/.exec(String(head || '')); return m ? +m[1] : null; };
  const niceMax = (v) => [5, 10, 20, 25, 30, 40, 50, 60, 100].find((x) => x >= v) || Math.ceil(v);
  // 비율 → 단계 번호(위에서부터): 4단계 90·75·50, 5단계 90·80·70·60, 3단계 80·50
  V.ratioLevel = (r, n) => {
    const cut = n === 4 ? [0.9, 0.75, 0.5] : n === 5 ? [0.9, 0.8, 0.7, 0.6] : n === 3 ? [0.8, 0.5] : n === 2 ? [0.6] : Array.from({ length: n - 1 }, (_, i) => 1 - (i + 1) / n);
    for (let i = 0; i < cut.length; i += 1) if (r >= cut[i] - 1e-9) return i;
    return n - 1;
  };

  // 번호 읽기: '7', '07', '7번', 학번 '30207'(끝 두 자리)
  const parseNo = (value, hak) => {
    const t = String(value == null ? '' : value).trim();
    let m = /^(\d{1,2})(?:\s*번)?$/.exec(t);
    if (m && !hak) { const n = +m[1]; return n >= 1 && n <= 45 ? n : null; }
    m = /^(\d{3,6})$/.exec(t);
    if (m) { const n = +m[1].slice(-2); return n >= 1 && n <= 45 ? n : null; }
    if (m == null && hak) { m = /^(\d{1,2})$/.exec(t); if (m) { const n = +m[1]; return n >= 1 && n <= 45 ? n : null; } }
    return null;
  };

  // ── 이름 지우기 ──────────────────────────────────────────────────────
  // 이름 칸의 글과 PDF의 '이름: ○○○'을 모아, 저장하는 모든 글에서 지운다(성까지 적은 이름과 이름 두 글자)
  V.scrubber = (names) => {
    const full = new Set();
    const given = new Set();
    for (const raw of names || []) {
      const n = flat(raw).replace(/[^가-힣a-zA-Z]/g, '');
      if (n.length < 2 || n.length > 5) continue;
      full.add(n);
      if (/^[가-힣]{3}$/.test(n)) given.add(n.slice(1));
    }
    const P = '(?:이가|이는|이를|이의|이도|이랑|이와|이에게|이가|이야|에게|아|야|이|가|는|은|을|를|의|도|와|과|랑|님)?';
    const fulls = [...full].sort((a, b) => b.length - a.length);
    const re = fulls.length ? new RegExp(`(${fulls.join('|')})${P}\\s*`, 'g') : null;
    const gre = given.size ? new RegExp(`(^|[^가-힣])(${[...given].join('|')})${P}(?![가-힣])\\s*`, 'g') : null;
    return (text) => {
      let t = String(text || '');
      t = t.replace(/(이름|성명)\s*[:：]\s*/g, '');
      if (re) t = t.replace(re, '');
      if (gre) t = t.replace(gre, '$1');
      return t.replace(/[ \t]{2,}/g, ' ').replace(/^[\s,.]+/, '').trim();
    };
  };

  // ── 표 하나 살피기 ────────────────────────────────────────────────────
  // 머리글 줄과 번호(또는 이름) 칸을 찾는다
  function findHeader(rows) {
    const lim = Math.min(rows.length, 12);
    for (let r = 0; r < lim; r += 1) {
      const row = rows[r] || [];
      let no = -1; let name = -1; let hak = false;
      row.forEach((c, i) => {
        const t = clean(c);
        if (!t || t.length > 24) return;
        if (no < 0 && HAKBEON.test(t)) { no = i; hak = true; return; }
        if (no < 0 && NO_HEAD.test(t) && !/전화|문항|순번|일련/.test(t)) { no = i; return; }
        if (name < 0 && NAME_HEAD.test(t.replace(/\s+/g, ' '))) name = i;
      });
      if (no >= 0 || name >= 0) return { r, no, name, hak };
    }
    // 머리글이 없으면 1, 2, 3 … 으로 이어지는 칸을 번호로 본다
    for (let c = 0; c < 3; c += 1) {
      let run = 0;
      for (let r = 0; r < Math.min(rows.length, 50); r += 1) { if (parseNo((rows[r] || [])[c]) === run + 1) run += 1; else if (run) break; }
      if (run >= 5) return { r: -1, no: c, name: -1, hak: false };
    }
    return null;
  }

  // 한 표 → 학생별 칸 묶음. roster: 이름 → 번호(다른 표에서 모은 것)
  function readTable(tb, roster) {
    const rows = (tb.rows || []).map((r) => (r || []).map((c) => clean(c)));
    const hd = findHeader(rows);
    if (!hd) return null;
    const title = rows.slice(0, Math.max(0, hd.r)).map((r) => r.filter(Boolean).join(' ')).filter(Boolean).join(' ');
    // 머리글이 두 줄일 수 있다(위: 과목·묶음, 아래: 평가 항목) — 번호 칸이 비고 다른 칸에 글이 있는 줄
    let start = hd.r + 1;
    const heads = [hd.r];
    while (start < rows.length && heads.length < 3) {
      const row = rows[start] || [];
      const keyCell = hd.no >= 0 ? row[hd.no] : row[hd.name];
      if (keyCell && (hd.no < 0 || parseNo(keyCell, hd.hak) != null)) break;
      if (!row.some(Boolean)) { start += 1; continue; }
      heads.push(start);
      start += 1;
    }
    const width = Math.max(...rows.map((r) => r.length), 0);
    const head = [];
    for (let c = 0; c < width; c += 1) {
      const parts = [];
      heads.forEach((hr, k) => {
        let v = hr >= 0 ? (rows[hr] || [])[c] || '' : '';
        if (!v && k < heads.length - 1) { for (let cc = c - 1; cc >= 0; cc -= 1) { const w = (rows[hr] || [])[cc]; if (w) { v = w; break; } } } // 합친 칸: 왼쪽 글을 이어 쓴다
        if (v && !parts.includes(v)) parts.push(v);
      });
      head.push(parts.join(' '));
    }
    let role = -1;
    head.forEach((t, i) => { if (role < 0 && ROLE_HEAD.test(flat(t))) role = i; });
    const recs = [];
    const names = [];
    for (let r = start; r < rows.length; r += 1) {
      const row = rows[r] || [];
      if (!row.some(Boolean)) continue;
      let no = hd.no >= 0 ? parseNo(row[hd.no], hd.hak) : null;
      const name = hd.name >= 0 ? row[hd.name] : '';
      if (name) names.push(name);
      if (no == null && name && roster) no = roster.get(flat(name)) || null;
      if (no == null) continue;
      if (role >= 0 && row[role] && !ROLE_STUDENT.test(flat(row[role]))) continue; // 챗봇 기록에서 AI가 한 말은 뺀다
      recs.push({ no, row, name });
    }
    return { title, head, hd, role, recs, names, byName: hd.no < 0 };
  }

  // ── 무엇에 쓸 자료인가 ────────────────────────────────────────────────
  const AREA_WORDS = [['auto', /자율|자치/], ['club', /동아리/], ['career', /진로/], ['serve', /봉사/], ['free', /자유\s*학기/]];
  const areaOf = (s) => { for (const [a, re] of AREA_WORDS) if (re.test(s)) return a; return null; };
  const BEH_CTX = /행발|행특|행동\s*특성|종합\s*의견|생활\s*(태도|기록|관찰)|인성|관찰\s*기록|교우|성격|특성\s*체크/;
  const ACT_CTX = /창체|창의적\s*체험|자율|자치|동아리|진로\s*활동|봉사/;
  const MEMO_HEAD = /메모|관찰|특기|비고|의견|코멘트|피드백|교사|기록|누가|평가\s*내용|특이/;
  const CHAT_CTX = /대화|챗봇|채팅|chat|메시지|message|prompt|프롬프트|brisk|브리스크|ai\s*튜터|magicschool|매직스쿨/i;
  const REFLECT_HEAD = /소감|느낀|후기|생각|성찰|배운\s*점|답변|응답|답안|서술|답|풀이|설명/;

  // 과목 이름 찾기: 반에 있는 과목 이름이 글에 들어 있는가(띄어쓰기 무시, '통합사회1'은 '통합사회'로도)
  function subjectIn(text, subjects) {
    const t = flat(text);
    let best = null;
    for (const s of subjects) {
      const names = [flat(s.name), flat(s.name).replace(/\d+$/, ''), flat(s.name).replace(/[ⅠⅡ1-2·,].*$/, '')].filter((x) => x.length >= 2);
      for (const n of names) if (t.includes(n) && (!best || n.length > best.len)) best = { s, len: n.length };
    }
    return best ? best.s : null;
  }
  const codesOf = (it) => (it.stds || []).map((x) => flat(x.code)).filter(Boolean);
  const itemText = (it) => [it.element, it.unit, it.area, ...(it.stds || []).map((x) => x.text)].filter(Boolean).join(' ');
  // 파일 이름에 흔히 붙는 말(구글 설문·응답·형성평가·번호 등)은 견주기 전에 뺀다
  const NOISE = /구글|설문지?|\(?응답\)?(\s*시트\s*\d*)?|형성\s*평가|단원\s*평가|수행\s*평가|퀴즈|quiz|시트\s*\d*|sheet\s*\d*|form\s*responses?|responses?|\d+\s*(단원|차시|회차?|번)|^\d+_|[_()（）\-–]/gi;
  // parts: 머리글·파일 이름·시트 이름처럼 짧은 글 여러 개. 성취기준 코드가 있으면 확실, 없으면 글이 가장 많이 겹치는 항목
  function itemIn(subject, parts) {
    if (!subject) return null;
    const items = subject.items.filter((i) => i.use !== false);
    const name = flat(subject.name).replace(/\d+$/, '');
    const list = (Array.isArray(parts) ? parts : [parts]).map((p) => String(p || '').replace(NOISE, ' ').split(name).join(' ').replace(/\s+/g, ' ').trim()).filter((p) => flat(p).length >= 2);
    for (const p of list) { const t = flat(p); for (const it of items) if (codesOf(it).some((c) => c && t.includes(c))) return { it, sure: true }; }
    const scored = items.map((it) => ({ it, sc: Math.max(0, ...list.map((p) => Math.max(dice(p, it.element || ''), cover(p, itemText(it)) * 0.9))) })).sort((a, b) => b.sc - a.sc);
    if (!scored.length) return null;
    const [a, b] = scored;
    if (a.sc >= 0.3 && (!b || a.sc - b.sc >= 0.08)) return { it: a.it, sure: a.sc >= 0.55 };
    return null;
  }
  // 행발 키워드 맞추기: '협동' ↔ '협동심', '성실' ↔ '성실함'
  function behKey(head, keys) {
    const t = flat(head).replace(/[()]/g, '');
    if (!t) return null;
    for (const k of keys) if (flat(k) === t) return k;
    for (const k of keys) { const f = flat(k); if (t.length >= 2 && (f.startsWith(t) || t.startsWith(f))) return k; }
    return null;
  }

  // 열 하나의 성격: level · score · check · text · skip
  function columnKind(vals, labels, head) {
    const xs = vals.filter((v) => v !== '');
    if (!xs.length) return null;
    const distinct0 = new Set(xs.map(low)).size;
    const ck0 = xs.filter((v) => CHECK_ON.test(flat(v)) || CHECK_OFF.test(flat(v))).length;
    if (ck0 === xs.length && (distinct0 === 1 || distinct0 <= 2 && xs.some((v) => CHECK_OFF.test(flat(v)))) && (ck0 >= 2 || flat(head).length <= 8)) return 'check'; // O·✓만 있는 칸(한 명만 표시해도)
    const lv = xs.filter((v) => isLevel(v, labels)).length;
    if (lv >= Math.max(2, xs.length * 0.6) && !SCORE_HEAD.test(head)) return 'level';
    const sc = xs.filter((v) => V.score(v)).length;
    if (sc >= Math.max(2, xs.length * 0.7)) return 'score';
    const ck = xs.filter((v) => CHECK_ON.test(flat(v)) || CHECK_OFF.test(flat(v))).length;
    if (ck >= Math.max(2, xs.length * 0.7) && new Set(xs.map(low)).size <= 3) return 'check';
    const avg = xs.reduce((a, v) => a + v.length, 0) / xs.length;
    const distinct = new Set(xs).size;
    if (distinct === 1 && xs.length >= 3) return 'skip'; // 모두 같은 글(활동 이름·과제 이름 등)
    if (avg < 6 && distinct <= 6) return 'skip';
    if (xs.length >= 3 && distinct < xs.length && distinct <= Math.max(4, xs.length * 0.3) && avg < 15) return 'skip'; // 객관식 보기처럼 같은 답이 되풀이되는 칸 // 객관식 답(①·③ 등)이나 짧은 표시
    if (!/[가-힣a-zA-Z]/.test(xs.join(''))) return 'skip';
    return 'text';
  }

  // tables: [{ file, sheet, rows }] → { sources, names, notes }
  //  ctx: { subjects: [{ id, name, items }], labels, behKeys, actAreas }
  V.analyze = (tables, ctx) => {
    const labels = ctx.labels || [];
    const subjects = ctx.subjects || [];
    const behKeys = ctx.behKeys || [];
    const actAreas = ctx.actAreas || ['auto', 'club', 'career', 'serve'];
    const notes = [];
    // 1) 번호와 이름이 함께 든 표에서 이름 → 번호 명부를 만든다(번호 없이 이름만 든 챗봇 기록 등에 쓴다)
    const roster = new Map();
    const first = tables.map((tb) => readTable(tb, null));
    first.forEach((t) => { if (t && !t.byName) for (const r of t.recs) if (r.name) roster.set(flat(r.name), r.no); });
    const names = new Set();
    const sources = [];
    tables.forEach((tb, ti) => {
      const t = first[ti] && first[ti].byName ? readTable(tb, roster) : first[ti];
      const label = [tb.file, tb.sheet].filter(Boolean).join(' › ');
      if (!t) { notes.push(`${label}: 번호 칸을 찾지 못해 건너뛰었습니다.`); return; }
      for (const n of t.names) names.add(n);
      if (!t.recs.length) {
        notes.push(t.byName ? `${label}: 번호 칸이 없고 이름으로도 번호를 찾지 못했습니다. 번호와 이름이 함께 든 파일(체크표 등)과 같이 올려 주세요.` : `${label}: 학생 줄을 찾지 못했습니다.`);
        return;
      }
      const ctxText = [tb.file, tb.sheet, t.title].filter(Boolean).join(' ');
      const tableSubject = subjectIn(ctxText, subjects);
      const isBeh = !tableSubject && BEH_CTX.test(ctxText);
      const tableArea = !tableSubject && !isBeh && ACT_CTX.test(ctxText) ? areaOf(ctxText) || 'auto' : null;
      const isAct = !tableSubject && !isBeh && ACT_CTX.test(ctxText);
      const chatCtx = CHAT_CTX.test(ctxText);
      const checks = [];
      let levelOrder = 0;
      t.head.forEach((head, c) => {
        if (c === t.hd.no || c === t.hd.name || c === t.role) return;
        if (SKIP_HEAD.test(flat(head)) && !SCORE_HEAD.test(head)) return;
        const vals = t.recs.map((r) => r.row[c] || '');
        const kind = columnKind(vals, labels, head);
        if (!kind || kind === 'skip') return;
        const src = { id: `${ti}:${c}`, file: tb.file || '', sheet: tb.sheet || '', head: head || `${c + 1}번째 칸`, label: `${label} › ${head || c + 1 + '번째 칸'}`, kind, values: {}, n: 0, sample: '', target: null, sure: false, use: true, byName: t.byName };
        if (kind === 'check') { checks.push({ c, head, vals }); return; }
        if (kind === 'level' || kind === 'score') {
          const subj = subjectIn(head, subjects) || tableSubject;
          const hit = itemIn(subj, [head]) || itemIn(subj, [head, tb.file, tb.sheet, t.title].map((x) => String(x || '').replace(/\.[a-z0-9]+$/i, '')));
          const nthItem = () => { const list = subj ? subj.items.filter((i) => i.use !== false) : []; return list[levelOrder] || null; };
          const it = hit ? hit.it : kind === 'level' ? nthItem() : null; // 점수는 어느 항목인지 모르면 선생님이 고른다
          if (kind === 'level') levelOrder += 1;
          if (subj && it) { src.target = { type: 'item', sid: subj.id, iid: it.id }; src.sure = !!(hit && hit.sure); }
          let max = maxFromHead(head);
          const nums = [];
          for (const r of t.recs) {
            const v = r.row[c] || '';
            if (!v) continue;
            if (kind === 'level') { const k = V.levelIndex(v, labels); if (k != null) src.values[r.no] = k; continue; }
            const s = V.score(v);
            if (!s) continue;
            if (s.max) max = max || s.max;
            nums.push(s.v);
            src.values[r.no] = s;
          }
          if (kind === 'score') {
            if (!max) max = niceMax(Math.max(...nums, 1));
            src.max = max;
            for (const no in src.values) { const s = src.values[no]; const m = s.max || max; src.values[no] = { v: s.v, max: m, lv: V.ratioLevel(m ? s.v / m : 0, labels.length || 4) }; }
          }
        } else {
          // 글: 과목(교사 메모는 초안에, 학생 답변·대화는 AI가 참고할 근거로), 행발, 창체
          const area = isAct ? areaOf(head) || tableArea : !subjectIn(head, subjects) && ACT_CTX.test(head) ? areaOf(head) : null;
          const subj = subjectIn(head, subjects) || tableSubject;
          const memo = MEMO_HEAD.test(head) && !REFLECT_HEAD.test(head);
          src.sub = chatCtx || CHAT_CTX.test(head) ? 'chat' : memo ? 'memo' : 'answer';
          if (subj && !(isAct && area)) { src.target = { type: 'subj', sid: subj.id }; src.sure = true; }
          else if (isBeh) { src.target = { type: 'beh' }; src.sure = true; }
          else if (area && actAreas.includes(area)) { src.target = { type: 'act', area }; src.sure = true; if (!REFLECT_HEAD.test(head)) src.sub = 'memo'; }
          else if (BEH_CTX.test(head)) { src.target = { type: 'beh' }; }
          for (const r of t.recs) {
            const v = r.row[c] || '';
            if (!v) continue;
            src.values[r.no] = src.values[r.no] ? src.values[r.no] + ' / ' + v : v; // 대화처럼 한 학생이 여러 줄이면 잇는다
          }
        }
        src.n = Object.keys(src.values).length;
        if (!src.n) return;
        const firstVal = src.values[Object.keys(src.values)[0]];
        src.sample = kind === 'level' ? labels[firstVal] : kind === 'score' ? `${firstVal.v}/${firstVal.max} → ${labels[firstVal.lv]}` : String(firstVal).slice(0, 80);
        sources.push(src);
      });
      if (checks.length) {
        const src = { id: `${ti}:check`, file: tb.file || '', sheet: tb.sheet || '', head: checks.map((x) => x.head).join(', '), label: `${label} › 체크(${checks.length}칸)`, kind: 'check', values: {}, n: 0, sample: '', target: { type: 'beh' }, sure: isBeh, use: true };
        t.recs.forEach((r) => {
          const on = checks.filter((x) => CHECK_ON.test(flat(r.row[x.c] || ''))).map((x) => behKey(x.head, behKeys) || clean(x.head));
          if (on.length) src.values[r.no] = Array.from(new Set((src.values[r.no] || []).concat(on)));
        });
        src.n = Object.keys(src.values).length;
        src.sample = src.n ? src.values[Object.keys(src.values)[0]].join(', ') : '';
        if (src.n) sources.push(src);
      }
    });
    // 이름을 지운 글만 남긴다
    const scrub = V.scrubber([...names]);
    for (const s of sources) {
      if (s.kind !== 'text') continue;
      for (const no in s.values) { const v = scrub(s.values[no]); if (v) s.values[no] = v; else delete s.values[no]; }
      s.n = Object.keys(s.values).length;
      s.sample = s.n ? String(s.values[Object.keys(s.values)[0]]).slice(0, 80) : '';
    }
    return { sources: sources.filter((s) => s.n), names: names.size, notes, roster: roster.size };
  };

  // 쪽 글(PDF·한글 문서) → 학생별 글. '3번', '번호: 3', '3학년 2반 7번' 같은 표시로 학생을 나눈다
  V.pagesToTable = (pages, file) => {
    const rows = [['번호', '이름', '답안']];
    const NO = /(?:번호\s*[:：]?\s*(\d{1,2})(?!\d))|(?:(?:^|[^\d])(\d{1,2})\s*번(?![호지째]))/;
    for (const pg of pages) {
      const text = clean(pg.text);
      if (!text) continue;
      const head = text.slice(0, 160);
      const m = NO.exec(head);
      if (!m) continue;
      const no = m[1] || m[2];
      const nm = /(?:이름|성명)\s*[:：]?\s*([가-힣]{2,4})/.exec(head);
      const body = text.replace(/^.*?(?:이름|성명)\s*[:：]?\s*[가-힣]{2,4}/s, '').replace(/^[^\n]*\d{1,2}\s*번[^\n]*\n?/, '').trim() || text;
      rows.push([no, nm ? nm[1] : '', body]);
    }
    return { file, sheet: '', rows };
  };

  // ── 넣기 ────────────────────────────────────────────────────────────
  const CAP = 1500; // 학생·영역마다 근거 글의 최대 길이(저장 공간 아끼기)
  const evBag = (st, key) => { st.evidence = st.evidence || {}; return (st.evidence[key] = st.evidence[key] || {}); };
  const keyOf = (tg) => (tg.type === 'subj' || tg.type === 'item' ? 's:' + tg.sid : tg.type === 'beh' ? 'beh' : 'act:' + tg.area);
  V.addEvidence = (st, key, no, from, text) => {
    const bag = evBag(st, key);
    const list = (bag[no] = bag[no] || []);
    const t = String(text || '').trim();
    if (!t || list.some((x) => x.t === t)) return false;
    list.push({ from, t: t.slice(0, 900) });
    let total = list.reduce((a, x) => a + x.t.length, 0);
    while (total > CAP && list.length > 1) { total -= list[0].t.length; list.shift(); }
    return true;
  };

  // 고른 자료를 넣는다. overwrite: 이미 입력한 평가 값도 바꾼다
  V.apply = (sources, opts) => {
    const store = S.store;
    const K = S.ko;
    const st = store.state;
    const o = Object.assign({ overwrite: false }, opts);
    const out = { grades: 0, keptGrades: 0, notes: 0, evidence: 0, beh: 0, act: 0, skipped: 0, count: 0 };
    // 학생 수를 자료에 맞춘다: 자료의 마지막 번호가 더 크면 늘리고, 더 작으면 그 뒤 번호에 아무 자료가 없을 때만 줄인다
    const maxNo = Math.max(0, ...sources.filter((x) => x.use && x.target).flatMap((x) => Object.keys(x.values).map(Number)));
    if (maxNo && maxNo <= 45 && maxNo !== st.meta.count) {
      const beyond = (no) => no > maxNo;
      const has = (bag) => bag && Object.keys(bag).some((k) => beyond(+k) && bag[k] && (bag[k].t || bag[k] === 0 || typeof bag[k] === 'number' || (bag[k].keys && bag[k].keys.length) || (typeof bag[k] === 'string' && bag[k].trim())));
      const used = maxNo > st.meta.count ? false : Object.values(st.grades).some(has) || Object.values(st.drafts.subj).some(has) || Object.values(st.drafts.act).some(has) || has(st.drafts.beh) || has(st.beh) || Object.values(st.notes).some(has);
      if (!used) { store.setCount(maxNo); out.count = maxNo; }
    }
    const nos = new Set(store.students());
    for (const src of sources) {
      if (!src.use || !src.target) { out.skipped += 1; continue; }
      const tg = src.target;
      const from = [src.file.replace(/\.[^.]+$/, ''), src.head].filter(Boolean).join(' · ').slice(0, 60);
      for (const k in src.values) {
        const no = +k;
        if (!nos.has(no)) continue;
        const v = src.values[k];
        if (src.kind === 'level' || src.kind === 'score') {
          if (tg.type !== 'item') continue;
          const lv = src.kind === 'level' ? v : v.lv;
          if (store.levelOf(tg.iid, no) != null && !o.overwrite) { out.keptGrades += 1; continue; }
          store.setGrade(tg.iid, no, lv);
          store.markStale(tg.sid, no);
          out.grades += 1;
          if (src.kind === 'score' && V.addEvidence(st, 's:' + tg.sid, no, from, `${src.head}: ${v.v}점/${v.max}점`)) out.evidence += 1;
        } else if (src.kind === 'check') {
          if (tg.type !== 'beh') continue;
          const b = (st.beh[no] = st.beh[no] || { keys: [], extra: [], note: '' });
          const bankKeys = new Set(store.behKeys());
          for (const x of v) {
            if (bankKeys.has(x)) { if (!b.keys.includes(x)) { b.keys.push(x); out.beh += 1; } } else if (!b.extra.includes(x)) { b.extra.push(x); out.beh += 1; }
          }
        } else if (src.kind === 'text') {
          if (tg.type === 'subj' || tg.type === 'item') {
            if (src.sub === 'memo') {
              const notes = (st.notes[tg.sid] = st.notes[tg.sid] || {});
              const cur = notes[no] || '';
              if (!flat(cur).includes(flat(v))) { notes[no] = cur ? cur.trim() + ' ' + v : v; out.notes += 1; store.markStale(tg.sid, no); }
            } else if (V.addEvidence(st, keyOf(tg), no, from, v)) out.evidence += 1;
          } else if (tg.type === 'beh') {
            const b = (st.beh[no] = st.beh[no] || { keys: [], extra: [], note: '' });
            if (src.sub === 'memo') { if (!flat(b.note).includes(flat(v))) { b.note = b.note ? b.note.trim() + ' ' + v : v; out.beh += 1; } }
            else if (V.addEvidence(st, 'beh', no, from, v)) out.evidence += 1;
          } else if (tg.type === 'act') {
            if (src.sub === 'memo') {
              const d = store.draft('act', tg.area, no);
              const cur = (d && d.t) || '';
              const sen = K && K.nominalText ? K.nominalText(v) : v;
              if (!flat(cur).includes(flat(sen))) { store.setDraft('act', tg.area, no, { t: K && K.addSentence ? K.addSentence(cur, sen) : (cur + ' ' + sen).trim(), src: d && d.src === 'edit' ? 'edit' : 'rule' }); out.act += 1; }
            } else if (V.addEvidence(st, keyOf(tg), no, from, v)) out.evidence += 1;
          }
        }
      }
    }
    store.touch();
    return out;
  };

  // AI에게 줄 근거(학생 답변·대화·점수). key: 's:과목id' · 'beh' · 'act:영역'
  V.facts = (key, no, max) => {
    const st = S.store.state;
    const list = st.evidence && st.evidence[key] && st.evidence[key][no];
    if (!list || !list.length) return '';
    const lim = max || 500;
    let out = '';
    for (const x of list.slice().reverse()) {
      const line = `[${x.from}] ${x.t}`;
      if (out.length + line.length + 1 > lim) { if (!out) out = line.slice(0, lim); break; }
      out = out ? out + '\n' + line : line;
    }
    return out;
  };
  // 넣은 자료 현황
  V.summary = () => {
    const st = S.store.state;
    const ev = st.evidence || {};
    const count = (key) => Object.values(ev[key] || {}).filter((l) => l && l.length).length;
    return { keys: Object.keys(ev), count };
  };
  V.clear = () => { S.store.state.evidence = {}; S.store.touch(); };
})(typeof window !== 'undefined' ? window : globalThis);
