/* 성취기준 데이터: 학교급별 파일을 필요할 때만 불러온다 */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const D = (S.data = { loading: {} });

  const loadScript = (src) => new Promise((resolve, reject) => {
    const el = root.document.createElement('script');
    el.src = src;
    el.onload = resolve;
    el.onerror = () => reject(new Error('자료 파일을 불러오지 못했습니다: ' + src));
    root.document.head.appendChild(el);
  });

  // 스크립트로 불러오지 못하는 환경에서는 같은 파일을 글로 받아 자료 부분만 읽는다
  const loadData = (key, src) => loadScript(src).catch((err) => {
    if (typeof root.fetch !== 'function') throw err;
    return root.fetch(src).then((res) => {
      if (!res.ok) throw err;
      return res.text();
    }).then((text) => {
      const m = /\]\s*=\s*\{/.exec(text);
      const end = text.lastIndexOf('}');
      if (!m || end < 0) throw err;
      (root.SGB_STD = root.SGB_STD || {})[key] = JSON.parse(text.slice(m.index + m[0].length - 1, end + 1));
    }).catch(() => { throw err; });
  });

  D.get = (key) => (root.SGB_STD && root.SGB_STD[key]) || null;
  D.load = (key) => {
    if (D.get(key)) return Promise.resolve(D.get(key));
    if (!D.loading[key]) {
      D.loading[key] = loadData(key, (S.base || '') + 'data/std-' + key + '.js')
        .then(() => { index = null; vocab = null; return D.get(key); })
        .catch((e) => { delete D.loading[key]; throw e; });
    }
    return D.loading[key];
  };

  D.bandFor = (school, grade) => {
    if (school === 'elem') return grade <= 2 ? '초1-2' : grade <= 4 ? '초3-4' : '초5-6';
    if (school === 'mid') return '중1-3';
    return null;
  };
  // 현재 학급에서 고를 수 있는 과목 묶음
  D.groups = (school, grade) => {
    const set = D.get(school);
    if (!set) return [];
    const band = D.bandFor(school, grade);
    return band ? set.groups.filter((g) => g.band === band) : set.groups;
  };
  D.findGroup = (school, grade, name) => {
    const list = D.groups(school, grade);
    const flat = (s) => String(s).replace(/\s+/g, '');
    return list.find((g) => g.subject === name) || list.find((g) => flat(g.subject) === flat(name)) ||
      list.find((g) => g.subject.split(',').map((x) => flat(x)).includes(flat(name))) || null;
  };
  D.subjectNames = (school, grade) => {
    const names = [];
    for (const g of D.groups(school, grade)) for (const n of g.subject.split(',')) if (!names.includes(n.trim())) names.push(n.trim());
    return names;
  };

  // 코드로 성취기준 찾기(불러온 학교급 전체에서)
  let index = null;
  D.lookup = (code) => {
    if (!index) {
      index = new Map();
      for (const key of ['elem', 'mid', 'high', 'voc']) {
        const set = D.get(key);
        if (!set) continue;
        for (const g of set.groups) for (const a of g.areas) for (const s of a.s) {
          if (!index.has(s[0])) index.set(s[0], { code: s[0], text: s[1], subject: g.subject.split(',')[0].trim(), area: a.name, band: g.band, school: key });
        }
      }
    }
    return index.get(String(code || '').replace(/[\[\]\s]/g, '')) || null;
  };

  // PDF 줄바꿈 보정에 쓰는 낱말 모음
  let vocab = null;
  D.vocab = () => {
    if (!vocab) {
      const texts = [];
      for (const key of ['elem', 'mid', 'high']) {
        const set = D.get(key);
        if (set) for (const g of set.groups) for (const a of g.areas) for (const s of a.s) texts.push(s[1]);
      }
      vocab = S.parse.vocabFrom(texts);
    }
    return vocab;
  };

  D.search = (school, grade, q) => {
    const key = String(q || '').replace(/\s+/g, '');
    if (!key) return [];
    const out = [];
    for (const g of D.groups(school, grade)) for (const a of g.areas) for (const s of a.s) {
      if (s[0].includes(key) || s[1].replace(/\s+/g, '').includes(key)) out.push({ group: g, area: a.name, code: s[0], text: s[1] });
      if (out.length >= 60) return out;
    }
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
