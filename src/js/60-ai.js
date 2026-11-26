/* AI 연결: 브라우저에서 각 서비스로 직접 요청한다(중간 서버 없음). 연결 정보는 이 브라우저에만 둔다. */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const A = (S.ai = {});
  const CFG_KEY = 'sgb.ai.v1';
  const PKCE_KEY = 'sgb.or.pkce';

  A.PROVIDERS = [
    { id: 'openrouter', name: 'OpenRouter', group: 'free', tone: 'indigo', icon: 'globe', keyUrl: 'https://openrouter.ai/settings/keys',
      desc: '가입만 하면 무료 모델을 쓸 수 있습니다. 키를 복사하지 않고 브라우저로 연결합니다.', gap: 3300 },
    { id: 'gemini', name: 'Google Gemini', group: 'free', tone: 'blue', icon: 'sparkle', keyUrl: 'https://aistudio.google.com/apikey',
      desc: 'Google AI Studio에서 만든 키를 붙여넣습니다. 무료 한도가 있습니다.', gap: 4200 },
    { id: 'openai', name: 'ChatGPT (OpenAI)', group: 'key', tone: 'green', icon: 'bolt', keyUrl: 'https://platform.openai.com/api-keys',
      desc: 'OpenAI API 키로 연결합니다. 쓴 만큼 결제되며 ChatGPT 구독과는 별개입니다.', gap: 400 },
    { id: 'anthropic', name: 'Claude (Anthropic)', group: 'key', tone: 'orange', icon: 'star', keyUrl: 'https://platform.claude.com/settings/keys',
      desc: 'Claude API 키로 연결합니다. 쓴 만큼 결제되며 Claude 구독과는 별개입니다.', gap: 400 },
    { id: 'custom', name: '직접 입력', group: 'key', tone: 'gray', icon: 'chip', keyUrl: '',
      desc: 'OpenAI 호환 주소를 직접 넣습니다. 내 컴퓨터의 Ollama·LM Studio도 연결할 수 있습니다.', gap: 300 },
    { id: 'claude', name: 'Claude (이 페이지)', group: 'here', tone: 'orange', icon: 'star', keyUrl: '',
      desc: '지금 보고 있는 Claude 계정으로 바로 씁니다. 키가 필요 없습니다.', gap: 800 },
  ];
  A.provider = (id) => A.PROVIDERS.find((p) => p.id === id) || null;

  const blankCfg = () => ({ provider: null, model: '', remember: true, freeOnly: true, keys: {}, custom: { base: 'http://localhost:11434/v1', model: '' }, models: {} });
  A.cfg = blankCfg();
  A.loadCfg = () => {
    const raw = S.ls.get(CFG_KEY) || S.ss.get(CFG_KEY);
    if (!raw) return;
    try { A.cfg = Object.assign(blankCfg(), JSON.parse(raw)); } catch (e) { A.cfg = blankCfg(); }
    if (A.cfg.provider === 'claude' && !S.env.artifact) A.cfg.provider = null;
  };
  A.saveCfg = () => {
    const raw = JSON.stringify(A.cfg);
    if (A.cfg.remember) { S.ls.set(CFG_KEY, raw); S.ss.del(CFG_KEY); }
    else { S.ls.del(CFG_KEY); S.ss.set(CFG_KEY, raw); }
    for (const fn of A.listeners) fn();
  };
  A.listeners = [];
  A.onChange = (fn) => A.listeners.push(fn);
  A.disconnect = () => { A.cfg = Object.assign(blankCfg(), { remember: A.cfg.remember }); S.ls.del(CFG_KEY); S.ss.del(CFG_KEY); for (const fn of A.listeners) fn(); };

  A.keyOf = (id) => (A.cfg.keys && A.cfg.keys[id]) || '';
  A.ready = (id) => {
    const pid = id || A.cfg.provider;
    if (!pid) return false;
    if (pid === 'claude') return S.env.artifact;
    if (pid === 'custom') return !!(A.cfg.custom.base && A.cfg.custom.model);
    return !!A.keyOf(pid);
  };
  A.connected = () => A.ready() && !!A.model();
  A.model = () => (A.cfg.provider === 'claude' ? 'claude' : A.cfg.model || '');
  A.label = () => {
    const p = A.provider(A.cfg.provider);
    if (!p || !A.connected()) return '';
    return p.id === 'claude' ? 'Claude' : `${p.name.replace(/ \(.*\)$/, '')} · ${A.model()}`;
  };

  // ── 오류를 사용자에게 보일 말로 ──────────────────────────────────────
  class AiError extends Error {
    constructor(message, info) { super(message); Object.assign(this, info || {}); }
  }
  A.AiError = AiError;
  async function request(url, init) {
    let res;
    try {
      res = await root.fetch(url, init);
    } catch (e) {
      if (e && e.name === 'AbortError') throw new AiError('작업을 멈췄습니다.', { aborted: true });
      throw new AiError('서비스에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요. 이 서비스가 브라우저에서 바로 연결하는 것을 막았을 수도 있습니다.', { network: true });
    }
    if (res.ok) return res;
    let detail = '';
    try {
      const body = await res.json();
      detail = (body && (body.error && (body.error.message || body.error.code || body.error) || body.message)) || '';
      if (typeof detail !== 'string') detail = JSON.stringify(detail);
    } catch (e) { detail = ''; }
    const s = res.status;
    const retryAfter = parseFloat(res.headers.get('retry-after')) || 0;
    let msg = 'AI 서비스에서 오류가 났습니다.';
    if (s === 401 || s === 403) msg = '키가 올바르지 않거나 이 모델을 쓸 권한이 없습니다.';
    else if (s === 402) msg = '크레딧이 부족합니다. 무료 모델을 고르거나 크레딧을 확인해 주세요.';
    else if (s === 404) msg = '모델을 찾지 못했습니다. 다른 모델을 골라 주세요.';
    else if (s === 429) msg = '요청 한도에 걸렸습니다. 잠시 뒤 다시 해 주세요.';
    else if (s === 400) msg = '요청을 처리하지 못했습니다. 다른 모델을 골라 보세요.';
    else if (s >= 500) msg = 'AI 서비스에 일시적인 문제가 있습니다. 잠시 뒤 다시 해 주세요.';
    throw new AiError(msg, { status: s, detail: String(detail).slice(0, 240), retryAfter });
  }

  // ── 모델 목록 ───────────────────────────────────────────────────────
  A.listModels = async (pid, key) => {
    if (pid === 'openrouter') {
      const res = await request('https://openrouter.ai/api/v1/models', {});
      const data = (await res.json()).data || [];
      return data
        .filter((m) => !m.architecture || /->.*text/.test(m.architecture.modality || '->text'))
        .map((m) => ({
          id: m.id, name: m.name || m.id, created: m.created || 0,
          free: m.id === 'openrouter/free' || /:free$/.test(m.id) || (m.pricing && +m.pricing.prompt === 0 && +m.pricing.completion === 0),
        }))
        .sort((a, b) => (a.id === 'openrouter/free' ? -1 : b.id === 'openrouter/free' ? 1 : b.created - a.created));
    }
    if (pid === 'gemini') {
      const res = await request('https://generativelanguage.googleapis.com/v1beta/models?pageSize=300', { headers: { 'x-goog-api-key': key } });
      const data = (await res.json()).models || [];
      return data
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/i.test(m.name) && !/(embedding|image|tts|live|audio|aqa|robotics|computer-use|veo|imagen)/i.test(m.name))
        .map((m) => ({ id: m.name.replace(/^models\//, ''), name: m.displayName || m.name }))
        .sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }));
    }
    if (pid === 'openai') {
      const res = await request('https://api.openai.com/v1/models', { headers: { authorization: 'Bearer ' + key } });
      const data = (await res.json()).data || [];
      return data
        .filter((m) => /^(gpt-|o\d|chatgpt-)/.test(m.id) && !/(audio|realtime|image|tts|transcribe|embedding|moderation|instruct|search|codex|whisper|dall)/.test(m.id))
        .sort((a, b) => (b.created || 0) - (a.created || 0))
        .map((m) => ({ id: m.id, name: m.id }));
    }
    if (pid === 'anthropic') {
      const res = await request('https://api.anthropic.com/v1/models?limit=100', { headers: anthropicHeaders(key) });
      const data = (await res.json()).data || [];
      return data.map((m) => ({ id: m.id, name: m.display_name || m.id }));
    }
    if (pid === 'custom') {
      const base = String(A.cfg.custom.base || '').replace(/\/+$/, '');
      const headers = key ? { authorization: 'Bearer ' + key } : {};
      const res = await request(base + '/models', { headers });
      const data = (await res.json()).data || [];
      return data.map((m) => ({ id: m.id, name: m.id }));
    }
    return [];
  };
  // 목록에서 무난한 기본 모델 고르기
  A.pickModel = (pid, models, freeOnly) => {
    const list = pid === 'openrouter' && freeOnly ? models.filter((m) => m.free) : models;
    if (!list.length) return '';
    const find = (re, not) => list.find((m) => re.test(m.id) && !(not && not.test(m.id)));
    let m = null;
    if (pid === 'openrouter') m = list.find((x) => x.id === 'openrouter/free') || list[0];
    else if (pid === 'gemini') m = find(/flash/, /(lite|preview|exp|thinking|8b)/) || find(/flash/, /(lite|8b)/) || list[0];
    else if (pid === 'openai') m = find(/mini/, /(nano|preview)/) || list[0];
    else if (pid === 'anthropic') m = find(/sonnet/) || find(/haiku/) || list[0];
    else m = list[0];
    return m ? m.id : '';
  };
  A.FALLBACK_MODELS = {
    anthropic: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'],
  };

  const anthropicHeaders = (key) => ({
    'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true',
  });

  // ── 대화 한 번 ──────────────────────────────────────────────────────
  // 보내기 전 개인정보 거르기: 전화번호, 메일, 주민번호, 학교 이름, '이름: ○○○'
  const SCRUB = [
    [/\b\d{6}\s?-\s?[1-4]\d{6}\b/g, '[주민번호]'],
    [/01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g, '[전화번호]'],
    [/0\d{1,2}-\d{3,4}-\d{4}/g, '[전화번호]'],
    [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[메일]'],
    [/(^|[\s(「『'"])[가-힣]{2,10}(초등학교|중학교|고등학교|여자중학교|여자고등학교)/g, '$1○○$2'],
    [/(이름|성명|학생명)\s*[:：]\s*[가-힣]{2,4}/g, '$1: [이름]'],
  ];
  A.scrub = (text) => {
    let t = String(text || '');
    let n = 0;
    for (const [re, to] of SCRUB) t = t.replace(re, (...m) => { n += 1; return to.replace('$1', typeof m[1] === 'string' ? m[1] : '').replace('$2', typeof m[2] === 'string' ? m[2] : ''); });
    return { text: t, count: n };
  };
  A.chat = async (args) => {
    const sc = A.scrub(args.user);
    if (sc.count) A.scrubbed = (A.scrubbed || 0) + sc.count;
    return A.chatRaw(Object.assign({}, args, { user: sc.text }));
  };
  A.chatRaw = async ({ system, user, signal, maxTokens, provider, model, temperature }) => {
    const temp = typeof temperature === 'number' ? temperature : 0.5; // 학생마다 다른 글을 받을 때는 조금 높인다
    const pid = provider || A.cfg.provider;
    const mdl = model || A.model();
    const key = A.keyOf(pid);
    if (pid === 'claude') {
      const sample = await root.claude.use('sample');
      if (!sample) throw new AiError('이 화면에서는 Claude를 쓸 수 없습니다.', { unavailable: true });
      try {
        const out = await sample(system + '\n\n' + user, { cache: false, signal });
        return out.text;
      } catch (e) {
        const code = e && e.code;
        if (code === 'cancelled') throw new AiError('작업을 멈췄습니다.', { aborted: true });
        const map = {
          not_granted: 'Claude 사용을 허용하지 않아 실행하지 못했습니다.', rate_limited: 'Claude 사용 한도에 걸렸습니다. 잠시 뒤 다시 해 주세요.',
          session_expired: 'Claude에 다시 로그인해 주세요.', refused: 'Claude가 이 요청에 답하지 않았습니다. 내용을 바꾸어 다시 해 주세요.',
          prompt_too_large: '한 번에 보낼 내용이 너무 많습니다. 나누어 다시 해 주세요.', sampling_disabled: '이 계정에서는 Claude를 쓸 수 없습니다.',
        };
        throw new AiError(map[code] || 'Claude에서 답을 받지 못했습니다. 잠시 뒤 다시 해 주세요.', { code, status: code === 'rate_limited' ? 429 : 0 });
      }
    }
    if (pid === 'gemini') {
      const res = await request(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent`, {
        method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature: temp },
        }),
      });
      const data = await res.json();
      const cand = data.candidates && data.candidates[0];
      const text = cand && cand.content && (cand.content.parts || []).map((p) => p.text || '').join('');
      if (!text) throw new AiError('AI가 답을 내놓지 않았습니다. 내용을 바꾸거나 다른 모델로 다시 해 주세요.', { detail: (data.promptFeedback && data.promptFeedback.blockReason) || (cand && cand.finishReason) || '' });
      return text;
    }
    if (pid === 'anthropic') {
      const res = await request('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal, headers: anthropicHeaders(key),
        body: JSON.stringify(Object.assign({ model: mdl, max_tokens: maxTokens || 4096, system, messages: [{ role: 'user', content: user }] }, typeof temperature === 'number' ? { temperature: Math.min(1, temperature) } : {})),
      });
      const data = await res.json();
      const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
      if (!text) throw new AiError('AI가 답을 내놓지 않았습니다. 다시 해 주세요.', { detail: data.stop_reason || '' });
      return text;
    }
    // OpenAI 호환(OpenRouter, OpenAI, 직접 입력)
    const base = pid === 'openrouter' ? 'https://openrouter.ai/api/v1' : pid === 'openai' ? 'https://api.openai.com/v1' : String(A.cfg.custom.base || '').replace(/\/+$/, '');
    const headers = { 'content-type': 'application/json' };
    if (key) headers.authorization = 'Bearer ' + key;
    if (pid === 'openrouter') headers['X-Title'] = 'Saenggibu Draft Studio';
    const body = { model: mdl, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
    if (pid !== 'openai') body.temperature = temp;
    const res = await request(base + '/chat/completions', { method: 'POST', signal, headers, body: JSON.stringify(body) });
    const data = await res.json();
    if (data.error) throw new AiError('AI 서비스에서 오류가 났습니다.', { detail: String(data.error.message || data.error).slice(0, 240), status: data.error.code });
    const msg = data.choices && data.choices[0] && data.choices[0].message;
    const text = msg && (typeof msg.content === 'string' ? msg.content : (msg.content || []).map((p) => p.text || '').join(''));
    if (!text) throw new AiError('AI가 답을 내놓지 않았습니다. 다른 모델로 다시 해 주세요.');
    return text;
  };

  // 한도에 걸리면 잠시 기다렸다 다시(최대 2번)
  A.chatRetry = async (args) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await A.chat(args);
      } catch (e) {
        const retriable = e.status === 429 || (e.status >= 500 && e.status < 600);
        if (!retriable || attempt >= 2 || (args.signal && args.signal.aborted)) throw e;
        const wait = Math.min(40000, Math.max(e.retryAfter * 1000, 6000 * (attempt + 1)));
        if (args.onWait) args.onWait(Math.round(wait / 1000));
        await S.sleep(wait);
      }
    }
  };

  // 답에서 JSON만 꺼내기
  A.parseJson = (text) => {
    const t = String(text || '').trim();
    const tries = [t];
    const fence = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
    if (fence) tries.push(fence[1].trim());
    const a = t.search(/[{\[]/);
    const b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    if (a >= 0 && b > a) tries.push(t.slice(a, b + 1));
    for (const x of tries) {
      try { return JSON.parse(x); } catch (e) { /* 다음 방법 */ }
    }
    throw new AiError('AI의 답을 읽지 못했습니다. 다시 하거나 다른 모델을 골라 주세요.', { badJson: true });
  };

  A.test = async () => {
    const t0 = Date.now();
    const text = await A.chat({ system: '짧게 답합니다.', user: "'연결됨'이라고만 답하세요." });
    return { ms: Date.now() - t0, text: String(text).trim().slice(0, 40) };
  };

  // ── OpenRouter: 브라우저로 연결(OAuth PKCE) ─────────────────────────
  const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  A.canOAuth = () => S.env.secure && !S.env.framed && !S.env.artifact && !!(root.crypto && root.crypto.subtle);
  A.openrouterStart = async () => {
    const verifier = b64url(root.crypto.getRandomValues(new Uint8Array(32)));
    const state = b64url(root.crypto.getRandomValues(new Uint8Array(16)));
    const digest = new Uint8Array(await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    S.ss.set(PKCE_KEY, JSON.stringify({ verifier, state, at: Date.now() }));
    const cb = root.location.origin + root.location.pathname;
    const q = new URLSearchParams({ callback_url: cb, code_challenge: b64url(digest), code_challenge_method: 'S256', state, key_label: 'Saenggibu Draft Studio' });
    root.location.assign('https://openrouter.ai/auth?' + q.toString());
  };
  // 연결을 마치고 돌아왔을 때 주소에 붙은 code를 키로 바꾼다
  A.openrouterFinish = async () => {
    const q = new URLSearchParams(root.location.search);
    const code = q.get('code');
    if (!code) return null;
    let saved = null;
    try { saved = JSON.parse(S.ss.get(PKCE_KEY) || 'null'); } catch (e) { saved = null; }
    S.ss.del(PKCE_KEY);
    try { root.history.replaceState(null, '', root.location.pathname + root.location.hash); } catch (e) { /* 무시 */ }
    if (!saved) return { ok: false, message: '연결 정보가 사라졌습니다. 다시 연결해 주세요.' };
    const state = q.get('state');
    if (state && state !== saved.state) return { ok: false, message: '연결 요청이 일치하지 않습니다. 다시 연결해 주세요.' };
    try {
      const res = await request('https://openrouter.ai/api/v1/auth/keys', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, code_verifier: saved.verifier, code_challenge_method: 'S256' }),
      });
      const data = await res.json();
      if (!data.key) throw new AiError('키를 받지 못했습니다.');
      A.cfg.keys.openrouter = data.key;
      A.cfg.provider = 'openrouter';
      A.cfg.freeOnly = true;
      try {
        const models = await A.listModels('openrouter');
        A.cfg.models.openrouter = models;
        A.cfg.model = A.pickModel('openrouter', models, true);
      } catch (e) { A.cfg.model = 'openrouter/free'; }
      A.saveCfg();
      return { ok: true };
    } catch (e) {
      return { ok: false, message: e.message || '연결하지 못했습니다.' };
    }
  };
  A.openrouterInfo = async () => {
    const res = await request('https://openrouter.ai/api/v1/key', { headers: { authorization: 'Bearer ' + A.keyOf('openrouter') } });
    return (await res.json()).data || null;
  };

  // ── 작업용 지시문 ───────────────────────────────────────────────────
  const SYSTEM = [
    '당신은 대한민국 학교 교사의 학교생활기록부 작성을 돕는 문장 다듬기 도구입니다.',
    '교사가 직접 관찰하고 평가해서 만든 자료만을 근거로 문장을 다듬습니다.',
    '',
    '반드시 지킬 규칙',
    '1. 자료에 없는 사실, 활동, 수상, 수치, 평가를 새로 만들지 않습니다.',
    '2. 성취 수준의 뜻을 바꾸지 않습니다. 더 잘한 것처럼도, 더 못한 것처럼도 쓰지 않습니다.',
    "3. 모든 문장은 '~함', '~음', '~임'처럼 명사형으로 끝내고 마침표를 찍습니다. 문장 사이는 한 칸만 띄웁니다.",
    "4. 학생 이름, 번호, '학생은' 같은 주어를 쓰지 않습니다.",
    '5. 대회와 수상, 공인어학시험, 자격증, 교외 기관명·상호·강사명, 부모 정보, 사교육과 관련된 내용은 쓰지 않습니다.',
    '6. 꾸밈말을 늘리지 않고 구체적이고 담백하게 씁니다. 같은 낱말과 문장 틀을 되풀이하지 않습니다.',
    '7. 요청한 JSON만 출력합니다. 설명, 머리말, 코드 블록 표시는 붙이지 않습니다.',
  ].join('\n');
  A.SYSTEM = SYSTEM;

  const classLine = () => {
    const m = S.store.state.meta;
    return `${S.store.SCHOOLS[m.school]} ${m.grade}학년 ${m.semester}학기`;
  };
  const limitLine = (kind) => {
    const n = S.store.limit(kind);
    return n ? `한글 ${n}자 이내` : '';
  };

  A.classLine = classLine;
  A.limitLine = limitLine;

  A.prompts = {
    polish(kindName, input, kind) {
      const len = S.store.state.opts.length === 'brief' ? '1~2문장' : '2~4문장';
      return [
        `[작업] ${kindName} 초안 다듬기`,
        `[학급] ${classLine()}`,
        `[분량] 항목마다 ${len}${limitLine(kind) ? ', ' + limitLine(kind) : ''}. 초안보다 길어지지 않게 합니다.`,
        '[방법]',
        '- 초안의 뜻은 그대로 두고 문장이 자연스럽게 이어지도록 다듬습니다. 겹치는 내용은 한 문장으로 묶어도 됩니다.',
        '- 여러 학생의 초안이 같더라도 표현을 조금씩 달리하되 뜻은 같게 합니다.',
        '- 초안이 비어 있는 항목은 결과에서도 빈 문자열로 둡니다.',
        '[입력] 키는 학생 번호, 값은 항목별 초안입니다.',
        JSON.stringify(input),
        '[출력] 입력과 같은 구조의 JSON만 출력합니다.',
      ].join('\n');
    },
    behavior(input) {
      return [
        "[작업] '행동특성 및 종합의견' 초안 쓰기",
        `[학급] ${classLine()}`,
        `[분량] 학생마다 3~5문장${limitLine('beh') ? ', ' + limitLine('beh') : ''}`,
        '[방법]',
        "- 학생별로 주어진 '키워드', '추가', '메모', '기본문장'만 근거로 씁니다.",
        '- 키워드를 늘어놓지 말고 학생의 모습이 그려지도록 문장으로 풀어 씁니다.',
        "- '성장 지원'에 해당하는 내용은 단점으로 쓰지 말고, 노력하는 모습과 성장 가능성을 중심으로 씁니다.",
        '- 학생마다 문장 표현과 순서를 달리합니다.',
        '[입력] 키는 학생 번호입니다.',
        JSON.stringify(input),
        '[출력] {"1":"…함. …음.","2":"…"} 형태의 JSON만 출력합니다.',
      ].join('\n');
    },
    rubric(subjectName, items, labels) {
      return [
        '[작업] 평가 항목별 단계 기준 문장 쓰기',
        `[학급] ${classLine()} · ${subjectName}`,
        `[단계] ${labels.join(' > ')} (왼쪽이 가장 높은 단계)`,
        '[방법]',
        '- 평가 항목의 성취기준과 평가 요소에 맞추어 단계마다 한 문장씩 씁니다.',
        '- 단계가 낮아질수록 정확성, 능숙함, 스스로 해내는 정도가 낮아지도록 뚜렷이 구분합니다.',
        '- 가장 낮은 단계도 학생이 할 수 있는 것과 도움이 필요한 점을 중심으로 씁니다.',
        "- 생활기록부에 옮겨 쓸 수 있게 '~함', '~음'처럼 명사형으로 끝냅니다. 한 문장은 80자를 넘기지 않습니다.",
        '[입력]',
        JSON.stringify(items),
        `[출력] {"항목id":[${labels.map((l) => `"${l} 문장"`).join(',')}]} 형태의 JSON만 출력합니다.`,
      ].join('\n');
    },
    plan(text) {
      return [
        '[작업] 평가계획서에서 평가 항목 뽑기',
        '[방법]',
        "- 아래 [문서]는 교사가 올린 평가계획서에서 뽑은 글입니다. 표는 '|'로 칸을 나누었고 '〃'는 위 칸과 같다는 뜻입니다.",
        '- 평가 항목마다 과목, 단원, 영역, 성취기준 코드와 문장, 평가 요소, 평가 방법, 평가 시기, 단계별 기준을 찾습니다.',
        '- 문서에 적힌 그대로 옮기고, 없는 내용은 빈 문자열로 둡니다. 지어내지 않습니다.',
        '[출력] 다음 구조의 JSON만 출력합니다.',
        '{"labels":["매우 잘함","잘함","보통","노력 요함"],"items":[{"subject":"국어","unit":"","area":"","codes":["4국05-04"],"standard":"","element":"","method":"","period":"","levels":{"매우 잘함":"","잘함":""}}]}',
        '[문서]',
        text,
      ].join('\n');
    },
  };

  // 여러 묶음을 차례로 실행(서비스별 간격을 두어 한도를 넘지 않게)
  A.runBatches = async (batches, { onProgress, signal, onWait } = {}) => {
    const gap = (A.provider(A.cfg.provider) || {}).gap || 400;
    const out = [];
    for (let i = 0; i < batches.length; i += 1) {
      if (signal && signal.aborted) throw new AiError('작업을 멈췄습니다.', { aborted: true });
      if (onProgress) onProgress(i, batches.length);
      const text = await A.chatRetry({ system: SYSTEM, user: batches[i].prompt, signal, onWait, maxTokens: batches[i].maxTokens });
      out.push(A.parseJson(text));
      if (batches[i].apply) batches[i].apply(out[out.length - 1]);
      if (i < batches.length - 1) await S.sleep(gap);
    }
    if (onProgress) onProgress(batches.length, batches.length);
    return out;
  };

  const chunk = (arr, n) => { const o = []; for (let i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; };
  A.chunk = chunk;

  // AI가 돌려준 문장을 한 번 더 문체에 맞게 정리
  A.cleanOutput = (text) => S.ko.tidy(S.ko.dropSubject(String(text || '').replace(/\s*\n+\s*/g, ' ')));

  // AI가 뽑은 평가계획을 인식기와 같은 모양으로
  A.planFromJson = (data, lookup) => {
    const items = Array.isArray(data && data.items) ? data.items : [];
    const subjects = [];
    for (const it of items) {
      const stds = [];
      for (const c of it.codes || []) {
        const code = String(c).replace(/[\[\]\s]/g, '');
        const hit = lookup ? lookup(code) : null;
        stds.push({ code, text: (hit && hit.text) || '' });
      }
      if (!stds.length && it.standard) stds.push({ code: '', text: String(it.standard) });
      else if (stds.length === 1 && !stds[0].text && it.standard) stds[0].text = String(it.standard).replace(/^\s*\[[^\]]*\]\s*/, '');
      const name = (S.parse && S.parse.subjectLike ? S.parse.subjectLike(it.subject) : String(it.subject || '').trim()) || '과목 미지정';
      let s = subjects.find((x) => x.name === name);
      if (!s) { s = { name, items: [] }; subjects.push(s); }
      const levels = {};
      for (const k in it.levels || {}) {
        const label = S.rubric.levelLabel(k) || String(k).trim();
        if (it.levels[k]) levels[label] = String(it.levels[k]).trim();
      }
      s.items.push({ unit: String(it.unit || ''), area: String(it.area || ''), stds, stdRaw: String(it.standard || ''), element: String(it.element || ''), method: String(it.method || ''), period: String(it.period || ''), levels });
    }
    let labels = Array.isArray(data && data.labels) ? data.labels.map((l) => S.rubric.levelLabel(l) || String(l).trim()).filter(Boolean) : [];
    if (!labels.length) { const first = items.find((i) => i.levels && Object.keys(i.levels).length); if (first) labels = Object.keys(first.levels).map((l) => S.rubric.levelLabel(l) || l); }
    return { subjects, labels: S.parse.sortLabels(labels), hints: {}, count: items.length };
  };
})(typeof window !== 'undefined' ? window : globalThis);
