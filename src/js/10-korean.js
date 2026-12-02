/* 한국어 문장 엔진: 명사형 종결(~함/~음/~임), 관형형, 부사 넣기, 문장 잇기, NEIS 바이트, 기재 유의 표현 점검 */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const K = (S.ko = {});

  const HB = 0xac00;
  const HE = 0xd7a3;
  const isHangul = (ch) => {
    if (!ch) return false;
    const c = ch.charCodeAt(0);
    return c >= HB && c <= HE;
  };
  const jong = (ch) => (isHangul(ch) ? (ch.charCodeAt(0) - HB) % 28 : -1);
  const withJong = (ch, j) => String.fromCharCode(ch.charCodeAt(0) - jong(ch) + j);
  const last = (s) => s.charAt(s.length - 1);
  const J = { N: 4, D: 7, L: 8, LM: 10, M: 16, B: 17, S: 19, SS: 20, H: 27 };
  K.jong = jong;
  K.isHangul = isHangul;
  // 조사 고르기: K.josa('탐구', '을/를') → '탐구를'
  K.josa = (word, pair) => {
    const w = String(word || '').trim();
    const [a, b] = pair.split('/');
    const ch = last(w.replace(/[)\]'"’”\s]+$/, ''));
    if (!isHangul(ch)) return w + (/[013678]$/.test(ch) ? a : b);
    const j = jong(ch);
    if (pair === '으로/로') return w + (j === 0 || j === J.L ? '로' : '으로');
    return w + (j > 0 ? a : b);
  };

  // ㄹ 탈락 용언: '만든다 → 만듦', '안다 → 앎'
  const RIEUL_TAIL = { 만드: '만듦', 이끄: '이끎' };
  const RIEUL_WORD = { 아: '앎', 드: '듦', 푸: '풂', 여: '엶', 노: '놂' };
  const D_IRREG = ['깨닫', '일컫', '듣', '묻', '걷', '싣'];
  const B_IRREG_VERB = ['돕', '눕', '줍', '굽', '깁'];
  const B_REGULAR = ['잡', '입', '뽑', '씹', '업', '접', '집', '좁', '줍'];
  const S_IRREG = ['짓', '잇', '긋', '낫', '붓', '젓'];

  // 모음(또는 ㄹ)으로 끝나는 어간 + ㅁ
  function mForm(base) {
    if (!base) return base;
    const ch = last(base);
    if (!isHangul(ch)) return base + '임';
    const j = jong(ch);
    if (j === 0) return base.slice(0, -1) + withJong(ch, J.M);
    if (j === J.L) return base.slice(0, -1) + withJong(ch, J.LM);
    return base + '음';
  }

  // 자음으로 끝나는 어간 + 음 (불규칙 처리)
  function eumForm(stem, isVerb) {
    if (!stem) return stem;
    if (stem.endsWith('갖')) return stem.slice(0, -1) + '가짐';
    if (stem.endsWith('딛')) return stem.slice(0, -1) + '디딤';
    const ch = last(stem);
    const j = jong(ch);
    const head = stem.slice(0, -1);
    if (j === J.D && D_IRREG.some((v) => stem.endsWith(v))) return head + withJong(ch, J.L) + '음';
    if (j === J.B) {
      const irregular = isVerb ? B_IRREG_VERB.includes(ch) : !B_REGULAR.includes(ch);
      if (irregular) return head + withJong(ch, 0) + '움';
    }
    if (j === J.S && S_IRREG.includes(ch)) return head + withJong(ch, 0) + '음';
    if (j === J.L) return head + withJong(ch, J.LM);
    if (j === J.H && (ch === '렇' || ch === '떻')) return head + withJong(ch, 0) + '함';
    return stem + '음';
  }

  // 서술어로 자주 쓰이는 받침 없는 끝 음절. 그 밖에는 '명사+다'로 보고 '~임'을 붙인다.
  const PRED_END = '하되이니크쁘프르나리지치키히기우주보오가사서내세쓰뜨끄트차타파따싸짜매배새깨여려켜펴져쳐며';

  function nominalDa(w) {
    const stemPart = w.slice(0, -1);
    if (!stemPart) return w;
    const L = last(stemPart);
    if (!isHangul(L)) return stemPart + '임';
    const j = jong(L);
    const prev = stemPart.length > 1 ? stemPart.charAt(stemPart.length - 2) : '';

    // 합니다/입니다/있습니다
    if (L === '니' && isHangul(prev) && jong(prev) === J.B) {
      if (prev === '습') return eumForm(stemPart.slice(0, -2), false);
      const base = stemPart.slice(0, -2) + withJong(prev, 0);
      for (const k in RIEUL_TAIL) if (base.endsWith(k)) return base.slice(0, -k.length) + RIEUL_TAIL[k];
      if (base === '아') return '앎';
      return mForm(base);
    }
    if (j === J.SS) return stemPart + '음'; // 했다, 있다, 보였다
    if (L === '는' && isHangul(prev)) {
      if (jong(prev) > 0) return eumForm(stemPart.slice(0, -1), true); // 읽는다
      return mForm(stemPart.slice(0, -1));
    }
    if (j === J.N) {
      const base = stemPart.slice(0, -1) + withJong(L, 0);
      for (const k in RIEUL_TAIL) if (base.endsWith(k)) return base.slice(0, -k.length) + RIEUL_TAIL[k];
      if (RIEUL_WORD[base]) return RIEUL_WORD[base];
      return mForm(base); // 한다 → 함
    }
    if (j > 0) return eumForm(stemPart, false); // 없다, 같다, 쉽다, 좋다
    if (stemPart.endsWith('아니')) return stemPart.slice(0, -1) + '님';
    if (PRED_END.includes(L)) return mForm(stemPart); // 필요하다 → 필요함, 크다 → 큼
    return stemPart + '임'; // 태도다 → 태도임
  }

  function nominalYo(w) {
    const rules = [
      [/했어요$/, '했음'], [/하였어요$/, '하였음'], [/해요$/, '함'], [/하여요$/, '함'],
      [/이에요$/, '임'], [/예요$/, '임'], [/돼요$/, '됨'], [/되어요$/, '됨'],
      [/있어요$/, '있음'], [/없어요$/, '없음'], [/같아요$/, '같음'],
    ];
    for (const [re, to] of rules) if (re.test(w)) return w.replace(re, to);
    const m = /^(.*)([아어])요$/.exec(w);
    if (m && m[1]) {
      const stem = m[1];
      const ch = last(stem);
      const j = jong(ch);
      if (j === J.SS) return stem + '음';
      if (j === J.L) {
        if (['들', '걸', '물', '실'].includes(stem) || stem.endsWith('깨달')) return stem + '음';
        return stem.slice(0, -1) + withJong(ch, J.LM);
      }
      if (j > 0) return stem + '음';
    }
    return w;
  }

  // 단어(마지막 어절)를 명사형으로
  function nominalWord(w) {
    if (!w) return w;
    if (w.endsWith('다')) return nominalDa(w);
    if (w.endsWith('요')) return nominalYo(w);
    return w;
  }
  K.nominalWord = nominalWord;

  const TRAIL = /[.!?…。\s]+$/;
  const CLOSERS = /[)\]'"’”]+$/;

  // 문장 하나를 생기부 문체로: 명사형 종결 + 마침표
  function nominalSentence(s) {
    let t = String(s || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    t = t.replace(TRAIL, '');
    let closer = '';
    const cm = CLOSERS.exec(t);
    if (cm && t.length > cm[0].length) {
      closer = cm[0];
      t = t.slice(0, -closer.length);
    }
    const i = t.lastIndexOf(' ');
    const head = i >= 0 ? t.slice(0, i + 1) : '';
    const tail = i >= 0 ? t.slice(i + 1) : t;
    return head + nominalWord(tail) + closer + '.';
  }
  K.nominalSentence = nominalSentence;

  // 문장 나누기: 마침표 뒤 공백 기준(소수점·번호는 건드리지 않음)
  function splitSentences(text) {
    const t = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!t) return [];
    return t
      .split(/(?<=[^\d\s][.!?])\s+|\n+/)
      .map((x) => x.trim())
      .filter(Boolean);
  }
  K.splitSentences = splitSentences;

  K.nominalText = (text) => joinSentences(splitSentences(text).map(nominalSentence));

  // 띄어쓰기·문장부호 정리
  function tidy(text) {
    let t = String(text || '').replace(/\r\n?/g, '\n');
    t = t.replace(/[ \t 　]+/g, ' ');
    t = t.replace(/ *\n */g, '\n').replace(/\n{2,}/g, '\n');
    t = t.replace(/ +([.,!?;:])/g, '$1');
    t = t.replace(/([.!?])\1+/g, '$1');
    t = t.replace(/,\./g, '.').replace(/\.,/g, '.');
    t = t.replace(/([가-힣)\]'"’”])([.!?])(?=[가-힣A-Za-z(\['"‘“])/g, '$1$2 ');
    t = t.replace(/,(?=[가-힣A-Za-z])/g, ', ');
    return t.trim();
  }
  K.tidy = tidy;

  const ensurePeriod = (s) => {
    const t = String(s || '').trim();
    if (!t) return '';
    return /[.!?]$/.test(t) ? t : t + '.';
  };
  K.ensurePeriod = ensurePeriod;

  // 문장들을 '~함. ~함.' 꼴로 잇기
  function joinSentences(list) {
    return tidy((list || []).map(ensurePeriod).filter(Boolean).join(' '));
  }
  K.joinSentences = joinSentences;

  // 본문에 해당 문장이 이미 들어 있는지(마침표·공백 차이는 무시)
  const squash = (s) => String(s || '').replace(/[\s.]/g, '');
  K.hasSentence = (text, sentence) => {
    const key = squash(sentence);
    return !!key && splitSentences(text).some((x) => squash(x) === key);
  };
  K.removeSentence = (text, sentence) => {
    const key = squash(sentence);
    return joinSentences(splitSentences(text).filter((x) => squash(x) !== key));
  };
  K.addSentence = (text, sentence) => joinSentences(splitSentences(text).concat([sentence]));

  // ── 관형형: '~할 수 있다 / ~한다' → '~하는' ──────────────────────────────
  function adnFromFuture(e) {
    const special = [
      ['깨달을', '깨닫는'], ['들을', '듣는'], ['물을', '묻는'], ['걸을', '걷는'], ['실을', '싣는'],
      ['지을', '짓는'], ['이을', '잇는'], ['그을', '긋는'], ['도울', '돕는'], ['구울', '굽는'],
      ['누울', '눕는'], ['주울', '줍는'],
    ];
    for (const [a, b] of special) if (e.endsWith(a)) return e.slice(0, -a.length) + b;
    const ch = last(e);
    if (!isHangul(ch)) return null;
    if (ch === '을' && e.length > 1) return e.slice(0, -1) + '는';
    if (jong(ch) === J.L) return e.slice(0, -1) + withJong(ch, 0) + '는';
    return null;
  }
  function adnFromPresent(w) {
    if (!w.endsWith('다')) return null;
    const sp = w.slice(0, -1);
    const L = last(sp);
    if (!isHangul(L)) return null;
    const prev = sp.length > 1 ? sp.charAt(sp.length - 2) : '';
    if (L === '는' && isHangul(prev) && jong(prev) > 0) return sp;
    if (jong(L) === J.N) return sp.slice(0, -1) + withJong(L, 0) + '는';
    if (sp.endsWith('있') || sp.endsWith('없')) return sp + '는';
    return null;
  }
  // 문장 전체를 관형절로. 바꿀 수 없으면 null.
  function adnominal(sentence) {
    const t = String(sentence || '').replace(/\s+/g, ' ').trim().replace(TRAIL, '');
    const w = t.split(' ');
    const n = w.length;
    if (n >= 3 && w[n - 2] === '수' && /^있(다|음)$/.test(w[n - 1])) {
      const a = adnFromFuture(w[n - 3]);
      return a ? w.slice(0, n - 3).concat(a).join(' ') : null;
    }
    const a = adnFromPresent(w[n - 1]);
    return a ? w.slice(0, n - 1).concat(a).join(' ') : null;
  }
  K.adnominal = adnominal;

  // ── 서술어 앞에 정도 부사 넣기 ─────────────────────────────────────────
  const ADV_EOJEOL = /(하게|롭게|있게|없이|르게|쁘게|히|적으로|스스로|함께|골고루|두루)$/;
  function predicateIndex(words) {
    const n = words.length;
    if (n >= 3 && words[n - 2] === '수' && /^있(다|음)\.?$/.test(words[n - 1])) return n - 3;
    return n - 1;
  }
  // tone: 'top'이면 서술어 성격에 맞는 부사, 이미 부사가 있으면 '매우'로 강조한다.
  function insertAdverb(sentence, adverb, intensifier) {
    const dot = /[.!?]$/.test(sentence) ? sentence.slice(-1) : '';
    const body = dot ? sentence.slice(0, -1) : sentence;
    const w = body.split(' ');
    let i = predicateIndex(w);
    let word = adverb;
    // '고쳐 쓴다', '찾아 본다'처럼 이어진 서술어는 앞 낱말부터 한 덩어리로 본다
    if (i > 0 && /^(쓴다|쓸|씀|본다|볼|봄|낸다|낼|냄|준다|줄|줌|둔다|둘|둠)$/.test(w[i]) && /[아어여쳐려켜워와해]$/.test(w[i - 1]) && !/(대해|관해|위해|통해|의해|비해)$/.test(w[i - 1])) i -= 1;
    if (i > 0 && (ADV_EOJEOL.test(w[i - 1]) || w[i - 1] === '잘')) {
      i -= 1; // 이미 부사가 있으면 그 앞에
      if (intensifier) word = intensifier;
      if (i > 0 && /(하고|롭고|있고)$/.test(w[i - 1])) i -= 1; // '안전하고 건강하게' → 묶음 앞에
    }
    w.splice(i, 0, word);
    return w.join(' ') + dot;
  }
  K.insertAdverb = insertAdverb;

  const CLASS = [
    ['att2', /(감상|성찰|공감|느끼|느낀|느낄|음미)/, '깊이 있게'],
    ['att1', /(참여|실천|협력|돕|도울|노력|활동|소통|배려|존중|나눈|나눌|나누|대화|토의|토론|협의)/, '적극적으로'],
    ['att0', /(기르|기른|기를|지니|지닌|지닐|가지|가진|가질|갖|형성|지키|지킨|지킬|생활|즐기|즐긴|즐길|다짐|아끼|책임)/, '꾸준히'],
    ['cog', /(이해|안다|알|파악|인식|구별|구분|비교|분석|추론|판단|평가|탐색|찾|발견|예상|예측|짐작|해석|확인|읽|간추리|요약|쓴다|쓸|적는|적을)/, '정확하게'],
    ['expr', /(설명|말하|말한|말할|발표|표현|나타내|나타낸|나타낼|묘사|소개|전달|제시|이야기|주장|질문|답하|낭독|낭송)/, '분명하게'],
    ['perf', /(계산|측정|해결|구하|구한|구할|그리|그린|그릴|만들|만든|제작|수행|활용|적용|사용|조작|연주|부르|부른|부를|달리|던지|어림|작도|분류|정리|수집|조사|탐구|실험|관찰|설계|구성|작성|다루|기록|완성|꾸미|가꾸|조립|검색|제안|계획|실행|움직)/, '능숙하게'],
  ];
  // 성취기준 문장의 서술어 성격 → { kind, adverb }
  function predicateClass(sentence) {
    const t = String(sentence || '').replace(TRAIL, '');
    const w = t.split(' ');
    const i = predicateIndex(w);
    let probe = w[i] || '';
    if (/^(한다|할|하는|함|해|하고)$/.test(probe) && i > 0) probe = w[i - 1] + probe; // '계산을 할' → 목적어로 판단
    for (const [kind, re, adverb] of CLASS) if (re.test(probe)) return { kind, adverb };
    return { kind: 'etc', adverb: '매우 잘' };
  }
  K.predicateClass = predicateClass;

  // ── NEIS 바이트: 한글 3, 영문·숫자·공백 1, 줄바꿈 2(넉넉하게) (2026 기재요령) ──────
  K.bytes = (text) => {
    const t = String(text || '').replace(/\r\n?/g, '\n');
    let n = 0;
    for (const ch of t) {
      const c = ch.codePointAt(0);
      n += c === 10 ? 2 : c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; // 줄바꿈은 넉넉하게 2바이트
    }
    return n;
  };
  K.chars = (text) => Array.from(String(text || '').replace(/\r\n?/g, '\n')).length;

  // ── 기재 유의 표현 점검 (2026 학교생활기록부 기재요령 '작성 시 유의사항') ──
  const LINT = [
    [/(TOEIC|TOEFL|TEPS|HSK|JPT|JLPT|DELF|DALF|TORFL|DELE|토익|토플|텝스|한자능력검정|한자급수|한자자격)/i, '공인어학시험은 어떤 항목에도 쓸 수 없습니다.'],
    [/(대회|경시|올림피아드|콩쿠르|입상|상장|표창|(금상|은상|동상|대상|최우수상|우수상|장려상)(을|\s?수상)|수상\s?(실적|경력)|을 수상)/, '대회 참여 사실과 수상 실적은 쓸 수 없습니다. 해당하는지 확인하세요.'],
    [/(논문|학회|특허|실용신안|출간|책을 출판)/, '논문·도서 출간·지식재산권 관련 사실은 쓸 수 없습니다.'],
    [/(어학연수|해외\s?봉사|해외\s?연수)/, '해외 활동 실적은 쓸 수 없습니다.'],
    [/(장학금|장학생)/, '장학생·장학금 관련 내용은 쓸 수 없습니다.'],
    [/(자격증|급수를 취득|인증시험)/, '자격증·인증시험 관련 내용은 쓸 수 없습니다.'],
    [/(학원|과외|사교육|선행학습)/, '사교육을 떠올리게 하는 표현은 피합니다.'],
    [/[가-힣A-Za-z]{2,}(대학교|대학원)/, '구체적인 대학명·기관명·상호·강사명은 쓸 수 없습니다.'],
    [/(아버지|어머니|부모|아빠|엄마|할아버지|할머니)[가-힣 ]{0,8}(직업|회사|의사|교수|변호사|공무원|사장|대표)/, '부모의 사회·경제적 지위를 짐작하게 하는 내용은 쓸 수 없습니다.'],
  ];
  const LINT_SUBJECT = [[/(방과후학교|방과후|K-?MOOC|MOOC|KOCW)/i, '방과후학교·MOOC 관련 내용은 교과 성취수준 및 특기사항에 쓸 수 없습니다.']];
  const STYLE = [
    [/(학생은|학생이|이 학생|[0-9]+번은|[0-9]+번이)/, '주어(학생, 번호)는 쓰지 않습니다.'],
    [/[가-힣](다|요)([.!?](\s|$)|$)/, "문장은 '~함', '~음', '~임'처럼 명사형으로 끝냅니다."],
    [/ {2,}/, '띄어쓰기가 두 칸 이상인 곳이 있습니다.'],
  ];
  const SPECIAL = /[①-⑳●■◆◇▶▷※★☆○◎□▪•→⇒]|(^|\s)\(?[0-9]{1,2}[).]\s/;
  K.lint = (text, where, school) => {
    const t = String(text || '');
    const out = [];
    if (!t.trim()) return out;
    const lvl = school || (S.store && S.store.state ? S.store.state.meta.school : 'elem');
    let sets = where === 'subject' ? LINT.concat(LINT_SUBJECT) : LINT;
    if (lvl === 'high' && S.rules) sets = sets.concat(S.rules.FORBID_HIGH);
    if (lvl === 'kinder' && S.rules) sets = sets.concat(S.rules.FORBID_KINDER);
    if (lvl === 'special' && S.rules) sets = sets.concat(S.rules.FORBID_SPECIAL);
    for (const [re, msg] of sets) {
      const m = re.exec(t);
      if (m) out.push({ kind: 'rule', word: m[0].trim(), msg });
    }
    for (const [re, msg] of STYLE) {
      const m = re.exec(t);
      if (m) out.push({ kind: 'style', word: m[0].trim(), msg });
    }
    const sp = SPECIAL.exec(t);
    if (sp) out.push({ kind: 'style', word: sp[0].trim(), msg: '특수문자나 번호 매기기는 쓰지 않습니다.' });
    if (!/[.!?]$/.test(t.trim())) out.push({ kind: 'style', word: '', msg: '마지막 문장에 마침표가 없습니다.' });
    if (S.rules) {
      const hit = S.rules.CLICHE.filter((w) => t.includes(w));
      if (hit.length) out.push({ kind: 'cliche', word: hit[0], msg: `흔한 꾸밈 표현${hit.length > 1 ? ` ${hit.length}개` : ''}입니다. 관찰한 구체적 행동으로 바꾸면 학생마다 다른 글이 됩니다.` });
    }
    return out;
  };

  // 주어 제거: '학생은 …' → '…'
  K.dropSubject = (s) => String(s || '').replace(/^(이\s?)?학생(은|이)\s+/, '').replace(/^[0-9]+번(은|이)\s+/, '');
})(typeof window !== 'undefined' ? window : globalThis);
