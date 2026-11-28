/* 평가계획서 인식: 문단/표 블록 → 과목별 평가 항목(성취기준·평가 요소·단계별 기준) */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const P = (S.parse = S.parse || {});
  const R = S.rubric;

  const flat = (s) => String(s || '').replace(/\s+/g, '');
  const one = (s) => String(s || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
  const unbullet = (s) => String(s || '').replace(/^[\s▪•·○◦●■□▶▷\-*–]+/, '').trim();

  const KEYS = [
    ['std', /성취기준/],
    ['criteria', /(성취수준|평가기준|채점기준|평가척도|수준별|단계별|평가준거|판단기준)/],
    ['element', /(평가요소|평가내용|평가과제|평가주제|평가문항|평가항목|수행과제|과제명)/],
    ['method', /(평가방법|평가유형|평가형태|평가도구|수업·?평가방법|수업평가방법)/],
    ['period', /(평가시기|시기|일정|실시시기|평가일)/],
    ['unit', /(단원|주제명|학습주제)/],
    ['area', /(영역|핵심아이디어)/],
    ['subject', /^(교과|과목|교과\(목\)|교과목|교과명|과목명)$/],
  ];
  const keyOf = (text) => {
    const t = flat(text);
    if (!t || t.length > 16) return null;
    for (const [k, re] of KEYS) if (re.test(t)) return k;
    return null;
  };

  // 성취기준 코드: [4국05-04], [9과10-04], [10공국1-01-01], [12문학01-01]
  const CODE = /\[\s*(\d{1,2}\s*[가-힣A-Za-zⅠⅡ]{1,6}(?:\s*\([가-힣]{1,4}\))?\s*\d{0,2}\s*[-–—‐‑−－]\s*\d{2}(?:\s*[-–—‐‑−－]\s*\d{2})?)\s*\]/g;
  const CODE1 = new RegExp(CODE.source);
  const hasCode = (s) => CODE1.test(String(s || ''));
  const CODE_AT_START = new RegExp('^\\s*' + CODE.source);
  const startsWithCode = (s) => CODE_AT_START.test(String(s || ''));
  const PREFIX = {
    국: '국어', 수: '수학', 사: '사회', 과: '과학', 도: '도덕', 체: '체육', 음: '음악', 미: '미술', 영: '영어', 실: '실과',
    바: '바른 생활', 슬: '슬기로운 생활', 즐: '즐거운 생활', 기가: '기술·가정', 정: '정보', 역: '역사', 한: '한문', 보: '보건', 환: '환경', 진로: '진로와 직업',
  };
  const subjectFromCode = (code) => {
    const m = /^(\d{1,2})([가-힣]+)/.exec(code);
    if (!m || +m[1] > 9) return null;
    return PREFIX[m[2]] || null;
  };
  function parseStandards(text, lookup) {
    const src = String(text || '');
    const found = [];
    CODE.lastIndex = 0;
    let m;
    while ((m = CODE.exec(src))) found.push({ code: flat(m[1]).replace(/[–—‐‑−－]/g, '-'), at: m.index, end: CODE.lastIndex });
    return found.map((f, i) => {
      const raw = one(src.slice(f.end, i + 1 < found.length ? found[i + 1].at : src.length));
      const hit = lookup ? lookup(f.code) : null;
      return { code: f.code, text: (hit && hit.text) || raw, subject: (hit && hit.subject) || subjectFromCode(f.code), area: hit && hit.area };
    });
  }
  P.parseStandards = parseStandards;

  // 한 칸 안에 '잘함: …' 처럼 단계가 줄로 적힌 경우
  const INLINE = /^[\s▪•·○◦●■□\-*–(\[]*(매우\s*잘함|잘함|보통|노력\s*요함|노력\s*바람|상|중|하|[A-Ea-e]|우수|미흡|도달|부분\s*도달|미도달)[\])]*\s*[:：\-–]\s*(.+)$/;
  function inlineLevels(text) {
    const out = [];
    for (const line of String(text || '').split('\n')) {
      const m = INLINE.exec(line);
      if (m) {
        const label = R.levelLabel(m[1]);
        if (label) { out.push({ label, text: m[2].trim() }); continue; }
      }
      if (out.length && line.trim()) out[out.length - 1].text += ' ' + line.trim();
    }
    return out.length >= 2 ? out : [];
  }

  // 단계 이름 칸(세로형)과 그 오른쪽 기준 칸 찾기: start 줄부터 단계 이름이 가장 많이 든 칸이 이름 칸이다
  function detectLabelCols(t, start) {
    const g = t.grid;
    let labelCol = -1;
    let top = 0;
    for (let c = 0; c < t.cols; c += 1) {
      let n = 0;
      for (let r = start; r < t.rows; r += 1) if (R.levelLabel(g[r][c])) n += 1;
      if (n > top) { top = n; labelCol = c; }
    }
    if (top < 2) return { labelCol: -1, descCol: -1 };
    for (let c = labelCol + 1; c < t.cols; c += 1) {
      let n = 0;
      for (let r = start; r < t.rows; r += 1) if (flat(g[r][c]).length > 6 && !R.levelLabel(g[r][c])) n += 1;
      if (n >= 1) return { labelCol, descCol: c };
    }
    return { labelCol: -1, descCol: -1 };
  }

  function analyzeTable(t) {
    const g = t.grid;
    if (!g || t.rows < 1 || t.cols < 2) return null; // 머리 행만 있는 표(다음 쪽에 내용이 이어지는 경우)도 머리글로 쓴다
    // 머리 행 찾기
    let hr = -1;
    let best = 0;
    for (let r = 0; r < Math.min(t.rows, 6); r += 1) {
      const kinds = new Set(g[r].map(keyOf).filter(Boolean));
      const score = kinds.size + (kinds.has('std') ? 1 : 0);
      if (kinds.size >= 2 && (kinds.has('std') || kinds.has('element') || kinds.has('criteria')) && score > best) { best = score; hr = r; }
    }
    if (hr < 0) return null;
    const col = {};
    const cols = {};
    g[hr].forEach((cell, c) => {
      const k = keyOf(cell);
      if (!k) return;
      (cols[k] = cols[k] || []).push(c);
      if (col[k] == null) col[k] = c;
    });
    let start = hr + 1;
    // 단계 이름이 가로로 놓인 머리 행
    const levelCols = [];
    for (const r of [hr, hr + 1]) {
      if (r >= t.rows) break;
      const found = [];
      g[r].forEach((cell, c) => {
        const label = R.levelLabel(cell);
        if (label && !found.some((f) => f.label === label)) found.push({ c, label });
      });
      if (found.length >= 2) { levelCols.push(...found); start = r + 1; break; }
    }
    // 병합된 머리 행(아래 줄에 같은 글이 반복)이면 건너뛴다
    while (start < t.rows && g[start].every((cell, c) => flat(cell) === flat(g[hr][c]) || keyOf(cell))) start += 1;

    const lc = levelCols.length ? { labelCol: -1, descCol: -1 } : detectLabelCols(t, start);
    return { hr, start, col, cols, levelCols, labelCol: lc.labelCol, descCol: lc.descCol };
  }

  // ── 쪽을 넘어 이어지는 표 ─────────────────────────────────────────────
  // 한글 문서의 표는 머리글이 첫 쪽에만 있는 경우가 많다. 머리글이 없는 표가 앞 표와 같은 칸 구조면 그 표의 이어진 부분으로 읽는다.
  // 두 표의 세로선 위치가 같은지(너비가 조금 달라도 비율이 같으면 같다고 본다)
  function sameEdges(xa, xb) {
    if (!xa || !xb || xa.length !== xb.length) return false;
    const wa = xa[xa.length - 1] - xa[0];
    const wb = xb[xb.length - 1] - xb[0];
    if (xa.every((x, i) => Math.abs(x - xb[i]) <= 4)) return true;
    return wa > 0 && wb > 0 && xa.every((x, i) => Math.abs((x - xa[0]) / wa - (xb[i] - xb[0]) / wb) <= 0.012);
  }
  // 머리 칸마다 가로 범위(쪽에서의 위치)를 적어 둔다. 다음 쪽 표의 칸 수가 달라도 위치로 짝지을 수 있다.
  function headerRanges(b, a) {
    if (!b.xs || b.xs.length !== b.cols + 1) return null;
    const rg = (c) => [b.xs[c], b.xs[c + 1]];
    const keys = {};
    for (const k of Object.keys(a.cols)) keys[k] = a.cols[k].map(rg);
    return { keys, levels: a.levelCols.map((lc) => ({ label: lc.label, r: rg(lc.c) })) };
  }
  // 칸 나눔이 다른 표 B를 앞 표(run)의 칸에 맞추는 좌표 변환. 한쪽의 세로선이 다른 쪽에 모두 들어 있어야 한다
  // (머리 행만 있는 표는 칸 나눔선이 덜 그어져 있고, 이어진 쪽의 표는 쪽을 넘어온 칸의 선이 빠져 칸이 적게 읽히기도 한다). 아니면 null.
  function nestedMap(xr, xb) {
    if (!xr || !xb || xr.length < 3 || xb.length < 3) return null;
    const wr = xr[xr.length - 1] - xr[0];
    const wb = xb[xb.length - 1] - xb[0];
    if (!(wr > 0 && wb > 0)) return null;
    const tol = 4;
    const frame = Math.max(tol, 0.012 * wr);
    const sameFrame = Math.abs(xr[0] - xb[0]) <= frame && Math.abs(xr[xr.length - 1] - xb[xb.length - 1]) <= frame;
    const T = sameFrame ? (x) => xr[0] + ((x - xb[0]) * wr) / wb : (x) => x; // 바깥 테두리가 같으면 너비 차이를 맞춘다
    const mb = xb.map(T);
    const near = (x, list) => list.some((y) => Math.abs(x - y) <= tol);
    const shared = mb.filter((x) => near(x, xr)).length;
    const bInRun = shared === mb.length;
    const runInB = xr.every((y) => near(y, mb));
    return shared >= 3 && (bInRun || runInB) ? T : null;
  }
  function remapAnalysis(run, B, T) {
    const hr = run.ranges;
    if (!hr || !B.xs || B.xs.length !== B.cols + 1) return null;
    const cols = [];
    for (let j = 0; j < B.cols; j += 1) cols.push([T(B.xs[j]), T(B.xs[j + 1])]);
    const pick = (r) => {
      const hit = [];
      cols.forEach(([l, rt], j) => {
        const mid = (l + rt) / 2;
        const lap = Math.min(r[1], rt) - Math.max(r[0], l);
        if ((mid >= r[0] - 2 && mid <= r[1] + 2) || lap >= (rt - l) * 0.5) hit.push(j);
      });
      return hit;
    };
    const col = {};
    const map = {};
    for (const [k, ranges] of Object.entries(hr.keys)) {
      const set = new Set();
      for (const r of ranges) pick(r).forEach((j) => set.add(j));
      if (!set.size) continue;
      map[k] = Array.from(set).sort((x, y) => x - y);
      col[k] = map[k][0];
    }
    if (col.std == null && col.element == null && col.criteria == null) return null;
    const levelCols = [];
    for (const lv of hr.levels) {
      const set = pick(lv.r);
      if (set.length && !levelCols.some((x) => x.c === set[0])) levelCols.push({ c: set[0], label: lv.label });
    }
    if (hr.levels.length && levelCols.length < 2) return null;
    const lc = levelCols.length ? { labelCol: -1, descCol: -1 } : detectLabelCols(B, 0);
    return { hr: -1, start: 0, col, cols: map, levelCols, labelCol: lc.labelCol, descCol: lc.descCol };
  }
  // 머리글이 없는 표 B를 run(앞 표)의 칸 구조대로 읽을 때의 분석. 칸 구조가 맞지 않으면 null.
  function continueAnalysis(run, B) {
    if (!B.grid || B.cols < 2 || !B.xs || !run.xs) return null;
    let a = null;
    if (B.cols === run.cols && sameEdges(run.xs, B.xs)) a = Object.assign({}, run.a, { hr: -1, start: 0 });
    else {
      const T = nestedMap(run.xs, B.xs);
      if (T) a = remapAnalysis(run, B, T);
    }
    if (!a) return null;
    // 머리 행만 있던 표에서 시작했다면 단계 이름 칸은 아직 모른다
    if (a.labelCol < 0 && !a.levelCols.length) Object.assign(a, detectLabelCols(B, 0));
    return a;
  }

  const DEFAULT_SUBJECTS = ['국어', '수학', '사회', '과학', '도덕', '체육', '음악', '미술', '영어', '실과', '바른 생활', '슬기로운 생활', '즐거운 생활',
    '통합교과', '통합', '기술·가정', '정보', '역사', '한문', '보건', '환경', '진로와 직업', '창의적 체험활동', '창체'];
  P.DEFAULT_SUBJECTS = DEFAULT_SUBJECTS;

  // 과목 이름으로 볼 수 있는 글인지: 아는 과목이면 그 이름, 아니면 짧고 주석·목록 모양이 아닌 글. 과목이 아니면 null.
  // ('▣ 2학기 문항수: 국어(3), 사회(2)…' 같은 요약 줄이 과목 칸에 걸쳐 있어도 과목으로 읽지 않는다)
  function subjectLike(text, known) {
    const s = one(text);
    if (!s) return null;
    const list = known || DEFAULT_SUBJECTS;
    const find = (t) => list.find((k) => flat(k) === flat(t));
    // '국어(3)', '국어 3개'처럼 항목 수가 붙은 이름은 수를 떼고 본다
    const hit = find(s) || find(s.replace(/[(（]\s*\d+\s*[)）]/g, '').replace(/\d+\s*(개|문항)\s*$/, ''));
    if (hit) return hit;
    if (s.length > 14) return null; // 과목 이름은 길지 않다
    if (/[:：▣※■□◆◇●○▶▷★☆*=,，]/.test(s) || /[(（]\s*\d+\s*[)）]/.test(s) || /\d+\s*(개|문항|회|점)/.test(s)) return null;
    const f = flat(s);
    if (list.filter((k) => f.includes(flat(k))).length >= 3) return null; // 과목 이름이 여럿 든 글은 목록이다
    return s;
  }
  P.subjectLike = subjectLike;

  function recognize(blocks, ctx) {
    const lookup = (ctx && ctx.lookup) || null;
    const known = (ctx && ctx.subjectNames) || DEFAULT_SUBJECTS;
    const items = [];
    const labelCount = new Map();
    const noteLabels = (labels) => { const k = labels.join('|'); if (k) labelCount.set(k, (labelCount.get(k) || 0) + 1); };
    let ctxSubject = null;
    const hints = {};
    const fullText = [];

    const subjectIn = (text) => {
      const t = one(text);
      if (!t || t.length > 40) return null;
      const toks = t.split(/[\s,·()\[\]<>〈〉《》【】:：\-–]+/).filter(Boolean);
      const hits = [];
      for (let i = toks.length - 1; i >= 0; i -= 1) {
        const tok = toks[i];
        const hit = known.find((k) => flat(k) === tok || flat(k) + '과' === tok);
        if (hit) { hits.push(hit); continue; }
        if (i > 0) {
          const two = toks[i - 1] + tok; // '바른 생활'처럼 두 낱말로 된 과목
          const hit2 = known.find((k) => flat(k) === two);
          if (hit2) { hits.push(hit2); i -= 1; }
        }
      }
      // '국어(3), 사회(2), 도덕(2)'처럼 과목이 여럿 나오는 글은 제목이 아니라 목록이다
      return new Set(hits).size === 1 ? hits[0] : null;
    };

    // 같은 머리글을 쓰는 표들. 쪽이 바뀌어 표가 나뉘어도 읽던 항목과 과목을 이어 간다.
    let run = null;
    const startRun = (b, a, header) => ({
      a, header, cols: b.cols, xs: b.xs || null, ranges: headerRanges(b, a),
      cur: null, lastLabel: null, rowSubject: null,
      gap: 0, page: null, bottom: null, empty: b.rows <= a.start, // gap: 마지막으로 읽은 뒤 사이에 낀 다른 표의 수, page·bottom: 마지막으로 읽은 쪽과 그 쪽에서 표가 끝난 자리, empty: 머리 행뿐인 표
      order: a.levelCols.length ? a.levelCols.map((x) => x.label) : [],
      unitHasArea: a.col.unit != null && /영역/.test(flat(b.grid[a.hr][a.col.unit])),
    });

    const finish = () => {
      if (!run || !run.cur) return;
      const cur = run.cur;
      const stds = parseStandards(cur.std, lookup);
      const item = {
        subject: cur.subject || (stds[0] && stds[0].subject) || cur.ctx || null,
        unit: one(cur.unit), area: one(cur.area) || (stds[0] && stds[0].area) || '',
        stds: stds.map((s) => ({ code: s.code, text: s.text })),
        stdRaw: one(cur.std),
        element: unbullet(one(cur.element)), method: one(cur.method), period: one(cur.period),
        levels: cur.levels,
      };
      if (cur.page != null) { item.page = cur.page; item.pageEnd = cur.pageEnd; }
      if (!item.stds.length && item.stdRaw) item.stds = [{ code: '', text: item.stdRaw }];
      if (run.unitHasArea && !one(cur.area)) {
        const um = /^(.*?)\s*[(（]([^()（）]{1,20})[)）]\s*$/.exec(item.unit);
        if (um) { item.unit = um[1].trim(); item.area = um[2].trim(); }
      }
      // 평가 요소도 단계별 기준도 없는 줄(성취기준 목록표)은 평가 항목이 아니다
      if (item.element || Object.keys(item.levels).length) {
        items.push(item);
        noteLabels(Object.keys(item.levels));
      }
      run.cur = null;
      run.lastLabel = null;
    };

    // 머리 행처럼 보이는 줄: 칸 이름이 둘 이상 적혀 있다
    const headerRow = (row) => {
      const kinds = new Set(row.map(keyOf).filter(Boolean));
      return kinds.size >= 2 && (kinds.has('std') || kinds.has('element') || kinds.has('criteria'));
    };

    // 같은 글이 표 너비의 대부분에 걸쳐 있는 줄(가로로 합친 칸 하나)
    const spanRow = (b, r) => {
      const texts = b.grid[r].map(flat).filter(Boolean);
      return b.cols >= 3 && texts.length >= Math.max(3, Math.ceil(b.cols * 0.6)) && texts.every((t) => t === texts[0]);
    };

    // 표 b의 from 줄부터 읽는다(a: 그 표의 칸 구조)
    const feed = (b, a, from) => {
      const g = b.grid;
      const cell = (r, k) => (a.col[k] != null ? g[r][a.col[k]] : '');
      const keyAt = (r) => ['std', 'element', 'unit'].map((k) => flat(cell(r, k))).join('|');
      const pageAt = (r) => (b.rowPage && b.rowPage[r] != null ? b.rowPage[r] : b.page);
      const open = (r) => {
        const pg = pageAt(r);
        // 과목은 표에 적힌 이름을 먼저 쓴다(합친 칸이면 앞 줄에서 이어 온 이름). 학교가 '통합'이라 적었으면 성취기준 코드가 가리키는 '슬기로운 생활'보다 그 이름을 따른다.
        run.cur = { subject: run.rowSubject, ctx: ctxSubject, unit: cell(r, 'unit'), area: cell(r, 'area'), std: cell(r, 'std'), element: cell(r, 'element'), method: cell(r, 'method'), period: cell(r, 'period'), levels: {}, tails: {}, key: '', page: pg, pageEnd: pg };
      };
      // 쪽이 바뀌며 한 줄(행)이 둘로 나뉘면 아랫 조각은 단원·영역·평가방법·시기 칸이 비고 앞 항목의 칸 글만 이어진다
      const identity = ['unit', 'area', 'method', 'period'].filter((k) => a.col[k] != null);
      const fragmentRow = (r) => {
        if (!run.cur || !identity.length || pageAt(r) == null || pageAt(r) === run.cur.pageEnd) return false;
        if (identity.some((k) => flat(cell(r, k)))) return false;
        if (a.col.subject != null && subjectLike(g[r][a.col.subject], known)) return false;
        if (startsWithCode(cell(r, 'std'))) return false; // 새 성취기준으로 시작하면 새 항목
        if (flat(cell(r, 'element')) && a.levelCols.every((lc) => flat(g[r][lc.c]))) return false; // 평가 요소와 단계 기준이 다 찬 줄은 새 항목
        return true;
      };
      // 앞 글에 조각을 잇는다. 낱말 중간에서 끊겼는지는 앞 글 끝의 공백 표시로 안다(한글이 만든 PDF). 모르면 낱말 사전으로 추정한다.
      const glue = (before, endsWord, more) => {
        const m = one(more);
        const p = one(before);
        if (!m) return p;
        if (!p) return m;
        const trail = endsWord ? true : (b.trust ? false : undefined);
        const sp = P.text ? P.text.needSpace(p, m, true, new Set(), trail, !!b.trust) : true;
        return p + (sp ? ' ' : '') + m;
      };
      const joinFragment = (r) => {
        const cur = run.cur;
        for (const k of ['std', 'element']) {
          const more = cell(r, k);
          if (flat(more)) cur[k] = glue(cur[k], /\s$/.test(cur[k]), more);
        }
        for (const lc of a.levelCols) {
          const more = g[r][lc.c];
          if (!flat(more)) continue;
          cur.levels[lc.label] = glue(cur.levels[lc.label], cur.tails[lc.label], more);
          cur.tails[lc.label] = /\s$/.test(more);
        }
      };
      for (let r = from; r < b.rows; r += 1) {
        const row = g[r];
        if (row.every((x) => !flat(x))) continue;
        if (row.map(flat).join('|') === run.header || headerRow(row)) continue; // 쪽마다 반복되는 머리 행(글자가 조금 달라도 건너뛴다)
        if (a.levelCols.length && row.filter((x) => R.levelLabel(x)).length >= 2) continue;
        if (spanRow(b, r)) {
          // 표 너비에 걸쳐 합친 줄(제목·주석·문항 수 합계)은 평가 항목이 아니다. 과목 제목이면 과목만 바꾼다.
          const s = subjectIn(row.find((x) => flat(x)) || '');
          if (s) { ctxSubject = s; run.rowSubject = s; }
          continue;
        }
        if (a.col.subject != null) {
          const s = subjectLike(row[a.col.subject], known);
          if (s) run.rowSubject = s;
        }
        const key = keyAt(r);
        if (a.levelCols.length) {
          // 가로형: 한 줄이 한 항목
          if (fragmentRow(r)) { joinFragment(r); run.cur.pageEnd = pageAt(r); continue; }
          if (!run.cur || (key !== '||' && key !== run.cur.key)) { finish(); open(r); run.cur.key = key; }
          run.cur.pageEnd = pageAt(r);
          for (const lc of a.levelCols) {
            const text = one(row[lc.c]);
            if (text && !run.cur.levels[lc.label]) { run.cur.levels[lc.label] = text; run.cur.tails[lc.label] = /\s$/.test(row[lc.c]); }
          }
          continue;
        }
        if (a.labelCol >= 0) {
          // 세로형: 단계 이름 칸 + 기준 칸
          const label = R.levelLabel(row[a.labelCol]);
          const desc = one(row[a.descCol]);
          const prev = run.cur;
          const cont = prev && label && !(label in prev.levels) && (!run.order.length || run.order.indexOf(label) !== 0 || !Object.keys(prev.levels).length);
          const isNew = !prev || (key !== '||' && key !== prev.key && !(cont && sameStd(prev, cell(r, 'std'))));
          if (isNew) { finish(); open(r); run.cur.key = key; }
          else if (key !== '||' && key !== prev.key) mergeContinuation(prev, r, cell); // 쪽이 바뀌며 칸이 나뉜 경우
          const cur = run.cur;
          cur.pageEnd = pageAt(r);
          if (label) {
            if (!run.order.includes(label)) run.order.push(label);
            cur.levels[label] = cur.levels[label] ? cur.levels[label] + ' ' + desc : desc;
            run.lastLabel = label;
          } else if (desc && run.lastLabel && flat(row[a.labelCol]) === '') {
            cur.levels[run.lastLabel] = (cur.levels[run.lastLabel] + ' ' + desc).trim();
          }
          continue;
        }
        // 기준 칸 안에 단계가 줄로 적혔거나, 단계가 없는 표
        if (!run.cur || key !== run.cur.key) { finish(); open(r); run.cur.key = key; }
        run.cur.pageEnd = pageAt(r);
        if (a.col.criteria != null) {
          for (const lv of inlineLevels(row[a.col.criteria])) {
            if (!run.order.includes(lv.label)) run.order.push(lv.label);
            if (!run.cur.levels[lv.label]) run.cur.levels[lv.label] = one(lv.text);
          }
        }
      }
    };

    // 머리글 없이 이어진 표가 평가 내용이 맞는지(결재란 같은 다른 표를 잘못 잇지 않도록): 읽을 칸에 성취기준 코드·단계 이름·평가 요소가 있어야 한다
    const dataLike = (b, a) => {
      const stdCols = (a.cols && a.cols.std) || (a.col.std != null ? [a.col.std] : []);
      for (let r = 0; r < b.rows; r += 1) {
        for (const c of stdCols) if (hasCode(b.grid[r][c])) return true;
        if (a.labelCol >= 0 && R.levelLabel(b.grid[r][a.labelCol])) return true;
        if (a.col.element != null && flat(b.grid[r][a.col.element]).length > 3) return true;
      }
      return false;
    };

    // 표 b가 run의 표 바로 다음 쪽에서 이어지는가(쪽 번호를 모르는 문서는 이어 붙이지 않는다)
    const firstPage = (b) => (b.rowPage ? b.rowPage[0] : b.page);
    const lastPage = (b) => (b.rowPage ? b.rowPage[b.rowPage.length - 1] : b.page);
    const adjacent = (b) => {
      const p = firstPage(b);
      return !!run && run.gap === 0 && p != null && run.page != null && p === run.page + 1;
    };
    // 머리글이 없는 표가 앞 표의 이어진 부분이려면: 다음 쪽 맨 위에서 시작하고, 앞 표가 쪽 아래까지 내려왔거나(칸이 안 들어가 다음 쪽으로 넘어간 경우) 머리 행뿐이어야 한다
    const continues = (b) => adjacent(b) && (b.top == null || b.top <= 0.25) && (run.empty || (run.bottom != null && run.bottom >= 0.5));
    const touch = (b) => {
      run.gap = 0;
      run.page = lastPage(b);
      run.bottom = b.bottom != null ? b.bottom : null;
    };

    for (const b of blocks) {
      if (b.type === 'p') {
        fullText.push(b.text);
        const s = subjectIn(b.text);
        if (s) ctxSubject = s;
        continue;
      }
      const a = analyzeTable(b);
      if (a) {
        const header = b.grid[a.hr].map(flat).join('|');
        if (adjacent(b) && run.header === header) { run.a = a; run.cols = b.cols; run.xs = b.xs || run.xs; run.ranges = headerRanges(b, a) || run.ranges; run.empty = b.rows <= a.start; } // 쪽마다 머리글을 되풀이한 표(empty: 방금 읽은 표가 머리 행뿐인가)
        else { finish(); run = startRun(b, a, header); }
        feed(b, a, a.start);
        touch(b);
        continue;
      }
      // 머리글이 없는 표: 앞 표에 이어지는 쪽인가
      const a2 = continues(b) ? continueAnalysis(run, b) : null;
      if (a2 && dataLike(b, a2)) {
        run.a = a2; run.cols = b.cols; run.xs = b.xs || run.xs; run.ranges = headerRanges(b, a2) || run.ranges; run.empty = false;
        feed(b, a2, 0);
        touch(b);
        continue;
      }
      if (run && b.cells.length > 4) run.gap += 1; // 이어지지 않는 다른 표가 끼었다(제목만 든 작은 표는 셈하지 않는다)
      // 제목만 든 작은 표에서 과목 이름 찾기
      if (b.cells.length <= 4) for (const c of b.cells) { const s = subjectIn(c.text); if (s) ctxSubject = s; }
    }
    finish();

    // 학년·학기 단서
    const all = fullText.join(' ');
    let m = /(\d{4})\s*학년도/.exec(all);
    if (m) hints.year = +m[1];
    m = /(?:^|[^\d])([1-6])\s*학년(?!도)/.exec(all);
    if (m) hints.grade = +m[1];
    m = /([12])\s*학기/.exec(all);
    if (m) hints.semester = +m[1];

    // 가장 많이 쓰인 단계 구성
    let labels = [];
    let top = 0;
    for (const [k, n] of labelCount) if (n > top) { top = n; labels = k.split('|'); }
    labels = sortLabels(labels);

    // 과목별로 묶기
    const subjects = [];
    const pages = new Set();
    for (const it of items) {
      const name = it.subject || '과목 미지정';
      let s = subjects.find((x) => x.name === name);
      if (!s) { s = { name, items: [] }; subjects.push(s); }
      delete it.subject;
      if (it.page != null) for (let p = it.page; p <= it.pageEnd; p += 1) pages.add(p);
      s.items.push(it);
    }
    return { subjects, labels, hints, count: items.length, pages: Array.from(pages).sort((x, y) => x - y) };
  }
  P.recognize = recognize;

  // 쪽마다 읽었는지 살핀다.
  //  missed: 성취기준 코드가 적혀 있는데 평가 항목이 하나도 나오지 않은 쪽, blank: 읽을 글자가 거의 없는 쪽(스캔한 그림일 수 있다)
  //  pageInfo: { 쪽 번호: { codes: 그 쪽에 적힌 성취기준 코드 수, chars: 읽은 글자 수 } }, rec: recognize의 결과
  P.coverage = (pageCount, pageInfo, rec) => {
    if (!pageCount || !pageInfo) return null;
    const read = new Set((rec && rec.pages) || []);
    const missed = [];
    const blank = [];
    for (let p = 1; p <= pageCount; p += 1) {
      const info = pageInfo[p];
      if (!info) continue;
      if (info.codes > 0 && !read.has(p)) missed.push(p);
      if (info.chars < 5) blank.push(p);
    }
    return { total: pageCount, read: Array.from(read).sort((x, y) => x - y), missed, blank };
  };

  const sameStd = (cur, text) => {
    const a = flat(cur.std);
    const b = flat(text);
    if (!b) return true;
    CODE.lastIndex = 0;
    return !CODE.test(text) && a !== b; // 새 코드가 없으면 앞 칸이 이어진 것으로 본다
  };
  function mergeContinuation(cur, r, cell) {
    for (const k of ['std', 'element', 'method']) {
      const more = cell(r, k);
      if (more && !flat(cur[k]).includes(flat(more))) cur[k] = (cur[k] + '\n' + more).trim();
    }
  }

  const ORDER = ['탁월', '매우 잘함', '우수', '잘함', '양호', '보통', '노력 요함', '미흡', '심화', '발전', '기초', '도달', '부분 도달', '미도달', '상', '중', '하', 'A', 'B', 'C', 'D', 'E'];
  function sortLabels(labels) {
    return labels.slice().sort((a, b) => {
      const x = ORDER.indexOf(a);
      const y = ORDER.indexOf(b);
      return (x < 0 ? 99 : x) - (y < 0 ? 99 : y);
    });
  }
  P.sortLabels = sortLabels;
})(typeof window !== 'undefined' ? window : globalThis);
