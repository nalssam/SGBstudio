/* 내 문장고: 선생님이 가진 문장 모음(이지에듀 .dat, 엑셀, 글 파일)을 이 브라우저 안에서만 읽어 두고 골라 쓴다.
   파일 내용은 어디로도 보내지 않고, 사람 이름이 들어 있을 수 있는 칸은 읽지 않는다. */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const KEY = 'sgb.lib.v1';
  const MAX = 12000;
  const L = (S.library = {});

  const NOISE = /(참고예문|더블클릭|선택한 예문만|최신예문|전체영역보기|전체단원보기|곧 업데이트|로그인없이|내용수정:|예문 다운|버튼을 눌러)/;
  const SUBJ = ['국어', '도덕', '사회', '수학', '과학', '실과', '체육', '음악', '미술', '영어'];
  const SUBJ12 = ['국어', '수학', '바른 생활', '슬기로운 생활', '즐거운 생활'];

  let cache = null;
  const load = () => {
    if (cache) return cache;
    try { cache = JSON.parse(S.ls.get(KEY) || 'null'); } catch (e) { cache = null; }
    if (!cache || !Array.isArray(cache.items)) cache = { items: [], sources: [] };
    return cache;
  };
  const save = () => S.ls.set(KEY, JSON.stringify(load()));
  L.items = () => load().items;
  L.sources = () => load().sources;
  L.count = () => load().items.length;
  L.clear = () => { cache = { items: [], sources: [] }; S.ls.del(KEY); };

  // ── FarPoint Spread(.dat) 칸 읽기: [0x38 0x00][전체 길이 u32][열 u32][행 u32][CP949 글][0] ──
  L.cells = (u8) => {
    const dec = new TextDecoder('euc-kr');
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const out = [];
    for (let i = 0; i + 14 < u8.length;) {
      if (u8[i] === 0x38 && u8[i + 1] === 0) {
        const len = dv.getUint32(i + 2, true);
        const col = dv.getUint32(i + 6, true);
        const row = dv.getUint32(i + 10, true);
        if (len > 15 && len < 40000 && col < 300 && row < 200000 && i + len <= u8.length && u8[i + len - 1] === 0) {
          out.push({ col, row, t: dec.decode(u8.subarray(i + 14, i + len - 1)).trim() });
          i += len;
          continue;
        }
      }
      i += 1;
    }
    return out;
  };
  const isSentence = (t) => t && t.length >= 8 && /[가-힣]{2}/.test(t) && !NOISE.test(t) && !/^[\d\s.,]+$/.test(t);
  const clean = (t) => S.ko.ensurePeriod(S.ko.tidy(String(t).replace(/\s+/g, ' ').trim()));

  // .dat 한 파일 → [{k, cat, s, subj?, lv?}]
  L.fromDat = (u8, grade, name) => {
    const hint = /(행동|행발|인성|종합의견)/.test(name || '') ? 'beh' : /(창체|창의|체험)/.test(name || '') ? 'act' : '';
    const cells = L.cells(u8);
    const rows = new Map();
    for (const c of cells) { if (!rows.has(c.row)) rows.set(c.row, {}); rows.get(c.row)[c.col] = c.t; }
    const longAt = (col) => cells.some((c) => c.col === col && c.t.length >= 15);
    const out = [];
    if (longAt(15) || longAt(25)) { // 교과 예시문: 10칸마다 한 과목(영역·단원·잘함·횟수·보통)
      const names = +grade <= 2 ? SUBJ12 : SUBJ;
      for (const [, r] of rows) {
        for (let b = 0; b < 10; b += 1) {
          const c = 3 + b * 10;
          const subj = names[b] || (+grade <= 2 ? '통합(주제)' : '교과');
          const area = r[c] && r[c].length < 30 ? r[c] : '';
          if ((r[c] || r[c + 1]) && isSentence(r[c + 2])) {
            out.push({ k: 'subj', subj, cat: area, lv: '잘함', s: clean(r[c + 2]) });
            if (isSentence(r[c + 4])) out.push({ k: 'subj', subj, cat: area, lv: '보통', s: clean(r[c + 4]) });
          } else {
            for (const cc of [c - 1, c + 2]) if (isSentence(r[cc])) out.push({ k: 'subj', subj, cat: area, lv: '', s: clean(r[cc]) });
          }
        }
      }
      return out;
    }
    // 창체·행동 예시문: 2열 분류, 3·5열 문장. 7열 이후(학생 이름이 있을 수 있음)는 읽지 않는다.
    let cat = '';
    for (const [, r] of [...rows.entries()].sort((a, b) => a[0] - b[0])) {
      if (r[2] && r[2].length <= 24 && !NOISE.test(r[2])) cat = r[2];
      for (const col of [3, 5]) {
        if (!isSentence(r[col])) continue;
        const k = hint || (/(행동|인성|발달|특성|생활)/.test(cat) && !/(자율|자치|동아리|진로|봉사)/.test(cat) ? 'beh' : 'act');
        out.push({ k, cat, s: clean(r[col]) });
      }
    }
    return out;
  };
  // 글·CSV·엑셀: 한 줄에 문장 하나(탭이나 쉼표로 '분류, 문장'도 가능)
  L.fromLines = (lines, kind) => {
    const out = [];
    for (const line of lines) {
      const parts = String(line).split(/\t|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((x) => x.replace(/^"|"$/g, '').trim()).filter(Boolean);
      if (!parts.length) continue;
      const s = parts.reduce((a, b) => (b.length > a.length ? b : a), '');
      if (!isSentence(s)) continue;
      const cat = parts.find((p) => p !== s && p.length <= 24) || '';
      out.push({ k: kind || 'act', cat, s: clean(s) });
    }
    return out;
  };

  L.add = (name, list) => {
    const lib = load();
    const seen = new Set(lib.items.map((x) => x.s));
    let n = 0;
    for (const it of list) {
      if (seen.has(it.s) || lib.items.length >= MAX) continue;
      seen.add(it.s);
      lib.items.push(it);
      n += 1;
    }
    lib.sources.push({ name, n, at: Date.now() });
    const ok = save();
    return { added: n, ok, full: lib.items.length >= MAX };
  };

  L.importFile = async (file, kind) => {
    const grade = S.store.state.meta.grade;
    let list = [];
    if (/\.dat$/i.test(file.name)) list = L.fromDat(new Uint8Array(await file.arrayBuffer()), grade, file.name);
    else if (/\.xlsx$/i.test(file.name)) list = L.fromLines(await S.xlsx.readText(file), kind);
    else list = L.fromLines((await file.text()).split(/\r?\n/), kind);
    if (!list.length) throw new Error(`${file.name}에서 문장을 찾지 못했습니다.`);
    return L.add(file.name, list);
  };

  // 창체 영역 ↔ 분류 이름
  const AREA = { auto: /(자율|자치|적응|행사)/, club: /동아리/, career: /진로/, serve: /봉사/, free: /(자유학기|주제선택|진로탐색)/ };

  // 문장고 창: 찾기·거르기·골라 넣기
  L.open = ({ area, kind, subj, onPick } = {}) => {
    const { h } = S;
    const U = S.ui;
    let k = kind || (area ? 'act' : 'all');
    let q = '';
    const list = h('div', { class: 'lib-list' });
    const info = h('div', { class: 'tiny muted' });
    const search = h('input', { class: 'inp', type: 'search', placeholder: '낱말로 찾기 (예: 협력, 실험, 배려)', 'aria-label': '문장 찾기', onInput: () => { q = search.value.trim(); paint(); } });
    const paint = () => {
      S.clear(list);
      const all = L.items();
      let rows = all.filter((x) => k === 'all' || x.k === k);
      if (k === 'act' && area && AREA[area]) { const f = rows.filter((x) => AREA[area].test(x.cat)); if (f.length) rows = f; }
      if (k === 'subj' && subj) { const f = rows.filter((x) => subj.includes(x.subj) || x.subj.includes(subj)); if (f.length) rows = f; }
      if (q) { const ws = q.split(/\s+/); rows = rows.filter((x) => ws.every((w) => x.s.includes(w) || (x.cat || '').includes(w))); }
      info.textContent = `${rows.length.toLocaleString()}문장${rows.length > 150 ? ' 가운데 150개를 보여 줍니다. 낱말로 좁혀 보세요.' : ''}`;
      for (const it of rows.slice(0, 150)) {
        list.appendChild(h('button', { type: 'button', class: 'lib-item', onClick: async () => {
          if (onPick) { onPick(it.s); U.toast('넣었습니다. 학생에 맞게 고쳐 쓰세요.'); } else U.toast((await S.copy(it.s)) ? '복사했습니다.' : '복사하지 못했습니다.');
        } }, h('span', { class: 'lib-meta' }, [it.subj, it.cat, it.lv].filter(Boolean).join(' · ') || '분류 없음'), h('span', null, it.s)));
      }
      if (!rows.length) list.appendChild(h('p', { class: 'muted small' }, all.length ? '맞는 문장이 없습니다.' : '아직 불러온 문장이 없습니다. 아래에서 파일을 불러오세요.'));
    };
    const tabs = U.seg([{ value: 'all', label: '전체' }, { value: 'subj', label: '교과' }, { value: 'act', label: '창체' }, { value: 'beh', label: '행동' }], k, (v) => { k = v; paint(); }, '종류');
    const file = h('input', { type: 'file', multiple: true, class: 'offscreen', accept: '.dat,.txt,.csv,.xlsx', 'aria-label': '문장 파일 고르기', onChange: async () => {
      const fs = Array.from(file.files);
      file.value = '';
      let added = 0;
      for (const f of fs) {
        try { const r = await L.importFile(f, k === 'all' ? 'act' : k); added += r.added; if (!r.ok) U.toast('브라우저 저장 공간이 부족해 일부만 남았을 수 있습니다.', 'bad'); } catch (e) { U.toast(e.message, 'bad'); }
      }
      if (added) U.toast(`${added.toLocaleString()}문장을 불러왔습니다.`);
      paint();
    } });
    const md = U.modal({
      title: '내 문장고', icon: 'layers', tone: 'indigo', wide: true,
      lead: onPick ? '문장을 누르면 선택한 학생의 글에 넣습니다.' : '문장을 누르면 복사합니다.',
      body: h('div', { class: 'stack' }, h('div', { class: 'row' }, tabs, h('div', { class: 'grow' }, search)), info, list,
        U.notice('', 'lock', h('b', null, '파일은 이 브라우저 안에서만 읽습니다. '), '이지에듀 예시문(.dat), 엑셀(.xlsx), 글(.txt·.csv) 파일을 불러올 수 있습니다. 학생 이름이 담길 수 있는 칸은 읽지 않으며, 불러온 문장은 다른 곳으로 보내지 않습니다. 예시 문장은 그대로 쓰지 말고 학생의 실제 모습에 맞게 고쳐 쓰세요.')),
      foot: [U.btn('파일 불러오기', { icon: 'upload', onClick: () => file.click() }), file,
        L.count() ? U.btn('모두 지우기', { kind: 'plain', icon: 'trash', onClick: async () => { if (await U.confirm('문장고를 비울까요?', '불러온 문장이 모두 지워집니다. 원래 파일은 그대로 있습니다.', '비우기', true)) { L.clear(); paint(); } } }) : null,
        h('span', { class: 'grow' }), U.btn('닫기', { kind: 'primary', onClick: () => md.close() })],
    });
    paint();
    return md;
  };
})(typeof window !== 'undefined' ? window : globalThis);
