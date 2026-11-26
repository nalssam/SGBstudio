/* 평가 단계(척도)와 기본 루브릭 문장 만들기 */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const K = S.ko;
  const R = (S.rubric = {});

  // tone: top(뛰어남) · plain(도달) · partial(대체로) · weak(부분적) · low(도움 필요)
  R.PRESETS = [
    { id: 'k4', name: '4단계', labels: ['매우 잘함', '잘함', '보통', '노력 요함'], tones: ['top', 'plain', 'partial', 'low'] },
    { id: 'k3a', name: '3단계 · 매우 잘함부터', labels: ['매우 잘함', '잘함', '보통'], tones: ['top', 'plain', 'partial'] },
    { id: 'k3b', name: '3단계 · 잘함부터', labels: ['잘함', '보통', '노력 요함'], tones: ['top', 'partial', 'low'] },
    { id: 'sjh', name: '상·중·하', labels: ['상', '중', '하'], tones: ['top', 'partial', 'low'] },
    { id: 'ae', name: 'A~E', labels: ['A', 'B', 'C', 'D', 'E'], tones: ['top', 'plain', 'partial', 'weak', 'low'] },
  ];
  R.preset = (id) => R.PRESETS.find((p) => p.id === id) || R.PRESETS[0];

  // 단계 수에 맞춰 어조 배정(직접 만든 척도용)
  R.tonesFor = (n) => {
    if (n <= 1) return ['plain'];
    if (n === 2) return ['top', 'low'];
    if (n === 3) return ['top', 'partial', 'low'];
    if (n === 4) return ['top', 'plain', 'partial', 'low'];
    const mid = ['plain', 'partial', 'weak'];
    const out = ['top'];
    for (let i = 1; i < n - 1; i += 1) out.push(mid[Math.min(mid.length - 1, Math.floor(((i - 1) * mid.length) / (n - 2)))]);
    out.push('low');
    return out;
  };

  // 평가계획서에서 읽은 단계 이름을 표준 표기로
  const CANON = [
    [/^매우잘함$/, '매우 잘함'], [/^잘함$/, '잘함'], [/^보통$/, '보통'], [/^노력(요함|바람|필요)$/, '노력 요함'],
    [/^상$/, '상'], [/^중$/, '중'], [/^하$/, '하'], [/^([A-E])$/i, null],
    [/^우수$/, '우수'], [/^미흡$/, '미흡'], [/^탁월$/, '탁월'], [/^양호$/, '양호'],
    [/^도달$/, '도달'], [/^부분도달$/, '부분 도달'], [/^미도달$/, '미도달'], [/^기초$/, '기초'], [/^발전$/, '발전'], [/^심화$/, '심화'],
  ];
  R.levelLabel = (raw) => {
    const t = String(raw || '').replace(/[\s·.:：()\-–—]/g, '');
    if (!t || t.length > 6) return null;
    for (const [re, name] of CANON) {
      const m = re.exec(t);
      if (m) return name || m[1].toUpperCase();
    }
    return null;
  };
  R.matchPreset = (labels) => {
    const key = labels.join('|');
    return R.PRESETS.find((p) => p.labels.join('|') === key) || null;
  };

  // 성취기준 문장 하나 → 단계별 기준 문장(생기부 문체)
  R.fromStandard = (standardText, tones) => {
    const src = K.dropSubject(String(standardText || '').replace(/\s+/g, ' ').trim());
    if (!src) return tones.map(() => '');
    const plain = K.nominalSentence(src);
    const cls = K.predicateClass(src);
    const adn = K.adnominal(src);
    return tones.map((tone) => {
      if (tone === 'top') return K.insertAdverb(plain, cls.adverb, '매우');
      if (tone === 'partial') return K.insertAdverb(plain, '대체로');
      if (tone === 'weak') return K.insertAdverb(plain, '부분적으로');
      if (tone === 'low') {
        if (cls.kind.startsWith('att') && adn) return adn + ' 데 꾸준한 노력이 필요함.';
        return '교사의 도움을 받아 ' + plain;
      }
      return plain;
    });
  };

  // 평가 항목의 기준 문장 만들기(성취기준이 여럿이면 첫 문장을 기준으로)
  R.forItem = (item, scale) => {
    const basis = (item.stds && item.stds[0] && item.stds[0].text) || item.element || '';
    return R.fromStandard(basis, scale.tones);
  };

  // 척도가 바뀌었을 때 기존 기준 문장·평가 값을 새 단계 수에 맞춰 옮기기
  R.remapIndex = (i, from, to) => {
    if (i == null) return null;
    if (from <= 1 || to <= 1) return 0;
    return Math.round((i * (to - 1)) / (from - 1));
  };
  R.remapLevels = (levels, to) => {
    const from = levels.length;
    const out = [];
    for (let i = 0; i < to; i += 1) out.push(levels[R.remapIndex(i, to, from)] || '');
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
