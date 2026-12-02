/* AI 연결: 브라우저에서 각 서비스로 직접 요청한다(중간 서버 없음). 연결 정보는 이 브라우저에만 둔다. */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const A = (S.ai = {});
  const CFG_KEY = 'sgb.ai.v1';
  const PKCE_KEY = 'sgb.or.pkce';

  // family: 화면에서 한 카드로 묶는 서비스 · free: 무료로 시작할 수 있는가 · loginUrl: 내 계정으로 들어가는 주소
  A.PROVIDERS = [
    { id: 'gemini', name: 'Google Gemini', family: 'gemini', tone: 'blue', icon: 'sparkle', free: true, keyUrl: 'https://aistudio.google.com/apikey', loginUrl: 'https://gemini.google.com/app',
      desc: 'Google AI Studio에서 만든 키를 붙여넣습니다. 무료 한도가 있습니다.', gap: 4200 },
    { id: 'anthropic', name: 'Claude (API 키)', family: 'claude', tone: 'orange', icon: 'star', keyUrl: 'https://platform.claude.com/settings/keys', loginUrl: 'https://claude.ai/login',
      desc: 'Claude API 키로 연결합니다. 쓴 만큼 결제되며 Claude 구독과는 별개입니다.', gap: 400 },
    { id: 'claude', name: 'Claude (이 페이지)', family: 'claude', tone: 'orange', icon: 'star', keyUrl: '',
      desc: '지금 보고 있는 Claude 계정으로 바로 씁니다. 키가 필요 없습니다.', gap: 800 },
    { id: 'openai', name: 'ChatGPT (API 키)', family: 'chatgpt', tone: 'green', icon: 'bolt', keyUrl: 'https://platform.openai.com/api-keys', loginUrl: 'https://chatgpt.com/',
      desc: 'OpenAI API 키로 연결합니다. 쓴 만큼 결제되며 ChatGPT 구독과는 별개입니다.', gap: 400 },
    { id: 'opencode', name: 'OpenCode', family: 'opencode', tone: 'teal', icon: 'chip', free: true, keyUrl: 'https://opencode.ai/download', loginUrl: 'https://opencode.ai/',
      desc: '내 컴퓨터에서 OpenCode를 켜 두면 무료 모델을 바로 씁니다.', gap: 600 },
    { id: 'openrouter', name: 'OpenRouter', family: 'other', tone: 'indigo', icon: 'globe', free: true, keyUrl: 'https://openrouter.ai/settings/keys',
      desc: '가입만 하면 무료 모델을 쓸 수 있습니다. 키를 복사하지 않고 브라우저로 연결합니다.', gap: 3300 },
    { id: 'relay', name: '내 채팅창에 붙여넣기', family: 'relay', tone: 'purple', icon: 'copy', keyUrl: '',
      desc: '내가 로그인한 ChatGPT·Gemini·Claude 창에 글을 붙여넣고, 받은 답을 다시 붙여넣습니다. 키가 필요 없습니다.', gap: 0 },
    { id: 'custom', name: '직접 입력', family: 'other', tone: 'gray', icon: 'chip', keyUrl: '',
      desc: 'OpenAI 호환 주소를 직접 넣습니다. 내 컴퓨터의 Ollama·LM Studio도 연결할 수 있습니다.', gap: 300 },
  ];
  A.provider = (id) => A.PROVIDERS.find((p) => p.id === id) || null;
  // 붙여넣기로 쓸 채팅 서비스
  A.RELAY = {
    chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/' },
    gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
    claude: { name: 'Claude', url: 'https://claude.ai/new' },
  };
  A.OPENCODE_BASE = 'http://127.0.0.1:4096';
  A.CLAUDE_ARTIFACT = 'https://claude.ai/artifact/MGsM9QFEBebo8ka5GNF4BG';
  // 캔버스가 키를 대신 넣어 주는 Gemini 모델(캔버스가 허용하는 이름은 바뀔 수 있어 되는 것을 찾는다)
  A.CANVAS_MODELS = ['gemini-2.5-flash', 'gemini-2.5-flash-preview-09-2025', 'gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-2.5-flash-preview-05-20'];
  // 한도에 걸렸을 때 이어 쓸 순서와, 따로 정하지 않았을 때 포함할 서비스(요금이 나갈 수 있는 것은 뺀다)
  A.CHAIN_ORDER = ['opencode', 'openrouter', 'gemini', 'anthropic', 'openai', 'custom'];
  A.CHAIN_DEFAULT = ['opencode', 'openrouter', 'gemini'];

  const blankCfg = () => ({
    provider: null, model: '', remember: true, freeOnly: true, keys: {}, custom: { base: 'http://localhost:11434/v1', model: '' }, models: {},
    picks: {}, chosen: {}, relayTo: 'chatgpt', opencode: { base: A.OPENCODE_BASE, password: '' }, chain: false, chainOn: {},
  });
  A.cfg = blankCfg();
  A.loadCfg = () => {
    const raw = S.ls.get(CFG_KEY) || S.ss.get(CFG_KEY);
    if (raw) {
      try { A.cfg = Object.assign(blankCfg(), JSON.parse(raw)); } catch (e) { A.cfg = blankCfg(); }
      A.cfg.opencode = Object.assign(blankCfg().opencode, A.cfg.opencode);
      if (!A.cfg.chosen || typeof A.cfg.chosen !== 'object') A.cfg.chosen = {};
      if (A.cfg.provider === 'claude' && !S.env.artifact) A.cfg.provider = null;
    }
    // 캔버스에서는 키 없이 Gemini를 쓴다
    if (S.env.canvas && !A.cfg.provider) { A.cfg.provider = 'gemini'; A.cfg.model = A.CANVAS_MODELS[0]; }
  };
  A.saveCfg = () => {
    if (A.cfg.provider && A.cfg.model) A.cfg.picks[A.cfg.provider] = A.cfg.model; // 서비스마다 고른 모델을 기억해 이어 쓸 때 쓴다
    const raw = JSON.stringify(A.cfg);
    if (A.cfg.remember) { S.ls.set(CFG_KEY, raw); S.ss.del(CFG_KEY); }
    else { S.ls.del(CFG_KEY); S.ss.set(CFG_KEY, raw); }
    for (const fn of A.listeners) fn();
  };
  A.listeners = [];
  A.onChange = (fn) => A.listeners.push(fn);
  A.disconnect = () => { A.cfg = Object.assign(blankCfg(), { remember: A.cfg.remember }); S.ls.del(CFG_KEY); S.ss.del(CFG_KEY); for (const k of Object.keys(A.health)) delete A.health[k]; for (const fn of A.listeners) fn(); };

  A.keyOf = (id) => (A.cfg.keys && A.cfg.keys[id]) || '';
  A.ready = (id) => {
    const pid = id || A.cfg.provider;
    if (!pid) return false;
    if (pid === 'claude') return S.env.artifact;
    if (pid === 'relay') return true;
    if (pid === 'custom') return !!(A.cfg.custom.base && A.cfg.custom.model);
    if (pid === 'opencode') return !!A.cfg.opencode.base;
    if (pid === 'gemini' && S.env.canvas) return true;
    return !!A.keyOf(pid);
  };
  A.connected = () => A.ready() && !!A.model();
  A.model = () => (A.cfg.provider === 'claude' ? 'claude' : A.cfg.provider === 'relay' ? 'relay' : A.cfg.model || '');
  A.modelFor = (pid) => (pid === A.cfg.provider ? A.model() : (A.cfg.picks && A.cfg.picks[pid]) || '');
  A.relayName = () => (A.RELAY[A.cfg.relayTo] || A.RELAY.chatgpt).name;
  const shortModel = (pid, m) => (pid === 'opencode' ? String(m).replace(/^opencode\//, '') : m);
  A.label = () => {
    const p = A.provider(A.cfg.provider);
    if (!p || !A.connected()) return '';
    if (p.id === 'claude') return 'Claude';
    if (p.id === 'relay') return `내 ${A.relayName()} 창 · 붙여넣기`;
    return `${p.name.replace(/ \(.*\)$/, '')} · ${shortModel(p.id, A.model())}`;
  };

  // ── 오류를 사용자에게 보일 말로 ──────────────────────────────────────
  class AiError extends Error {
    constructor(message, info) { super(message); Object.assign(this, info || {}); }
  }
  A.AiError = AiError;

  // 같은 429라도 '크레딧이 없다'와 '잠깐 너무 많이 보냈다'는 할 일이 정반대다. 서비스가 보낸 본문을 읽어 갈래를 나눈다.
  //  kind: billing 요금·크레딧 · tier 이 계정에서 못 쓰는 모델 · daily 하루 한도 · rate 분당 한도 · big 한 번에 보낸 양이 한도보다 큼
  //        auth 키·권한 · model 없는 모델 · busy 서비스 쪽 문제 · bad 그 밖의 거절
  const pidOf = (url) => (/\/\/api\.openai\.com\//.test(url) ? 'openai' : /\/\/generativelanguage\.googleapis\.com\//.test(url) ? 'gemini'
    : /\/\/api\.anthropic\.com\//.test(url) ? 'anthropic' : /\/\/openrouter\.ai\//.test(url) ? 'openrouter' : 'custom');
  const BILL_CODE = /insufficient_quota|credit_balance_exhausted|spend_limit_exceeded|usage_limit_exceeded|billing_hard_limit_reached|billing_not_active|insufficient_(?:credits?|balance|funds)/i;
  const BILL_TEXT = /exceeded your current quota|check your plan and billing|credit balance|prepaid credits|no credits remaining|spend limit|insufficient (?:credits?|balance|funds|quota)/i;
  const LINKS = {
    openaiBilling: { label: 'OpenAI 결제 화면 열기', url: 'https://platform.openai.com/settings/organization/billing' },
    openaiLimits: { label: 'OpenAI 한도 화면 열기', url: 'https://platform.openai.com/settings/organization/limits' },
    anthropicBilling: { label: 'Claude 결제 화면 열기', url: 'https://platform.claude.com/settings/billing' },
    geminiLimits: { label: 'Gemini 무료 한도 안내 보기', url: 'https://ai.google.dev/gemini-api/docs/rate-limits' },
    openrouterCredits: { label: 'OpenRouter 크레딧 보기', url: 'https://openrouter.ai/settings/credits' },
  };
  // "Please try again in 1m26.4s", "Please retry in 37.2s" → 초
  const seconds = (text) => {
    const m = /(?:try again|retry)\s+in\s+((?:\d+(?:\.\d+)?\s*(?:ms|h|m|s)\s*)+)/i.exec(String(text || ''));
    if (!m) return 0;
    let t = 0;
    for (const p of m[1].matchAll(/(\d+(?:\.\d+)?)\s*(ms|h|m|s)/g)) t += +p[1] * { ms: 0.001, s: 1, m: 60, h: 3600 }[p[2]];
    return t;
  };
  const span = (sec) => (sec >= 90 ? `약 ${Math.ceil(sec / 60)}분` : `${Math.max(1, Math.ceil(sec))}초쯤`);
  // 화면에 보일 원문: 조직 번호와 키 조각은 가린다
  const tidy = (raw) => String(raw || '').replace(/\borg-[A-Za-z0-9]{6,}/g, 'org-…').replace(/\b(sk-[A-Za-z0-9_-]{4})[A-Za-z0-9_*-]{4,}/g, '$1…').replace(/\b(AIza[A-Za-z0-9_-]{4})[A-Za-z0-9_-]{8,}/g, '$1…').replace(/\s+/g, ' ').trim().slice(0, 320);
  A.explain = (pid, status, err, o) => {
    const opt = o || {};
    const e = err && typeof err === 'object' ? err : { message: err == null ? '' : String(err) };
    const meta = e.metadata && typeof e.metadata === 'object' ? e.metadata : {};
    const str = (v) => (typeof v === 'string' ? v : '');
    const code = str(e.code);
    const raw = [str(e.message) || str(e.detail), str(meta.raw)].filter(Boolean).join(' · ') || code;
    const tag = `${code} ${str(e.type)} ${str(e.status)}`;
    const details = Array.isArray(e.details) ? e.details.filter((d) => d && typeof d === 'object') : [];
    const viol = [].concat(...details.map((d) => (Array.isArray(d.violations) ? d.violations : [])));
    const quota = viol.map((v) => `${v.quotaId || ''} ${v.quotaMetric || ''}`).join(' ');
    const reasons = details.map((d) => str(d.reason)).join(' ');
    let wait = Math.max(+opt.retryAfter || 0, seconds(raw));
    for (const d of details) if (d.retryDelay) wait = Math.max(wait, parseFloat(d.retryDelay) || 0);
    const reset = meta.headers && +meta.headers['X-RateLimit-Reset'];
    const s = +status || 0;
    const model = opt.model || '';

    let kind = 'bad';
    if (/model_not_found/i.test(tag)) kind = 'model';
    else if (s === 429) {
      if (pid === 'gemini') {
        const zero = viol.some((v) => String(v.quotaValue) === '0') || /limit:\s*0\b/i.test(raw);
        kind = zero ? 'tier' : /PerDay/i.test(quota) || /per day|daily/i.test(raw) ? 'daily' : 'rate';
      } else if (BILL_CODE.test(tag) || (pid !== 'openrouter' && BILL_TEXT.test(raw))) kind = 'billing';
      else if (/request too large|must be reduced|too large for/i.test(raw)) kind = 'big';
      else if (/\blimit:?\s*0\s*,/i.test(raw)) kind = 'tier';
      else if (/per[- ]day|\((?:RPD|TPD)\)|daily/i.test(raw)) kind = 'daily';
      else kind = 'rate';
    } else if (s === 402) kind = 'billing';
    else if (s === 401) kind = 'auth';
    else if (s === 403) kind = BILL_CODE.test(tag) ? 'billing' : 'auth';
    else if (s === 404) kind = 'model';
    else if (s === 413) kind = 'big';
    else if (s === 400) {
      if (/credit balance|insufficient (?:credits?|balance|funds)/i.test(raw)) kind = 'billing';
      else if (/API_KEY_INVALID/i.test(reasons) || /api key (?:not valid|expired|invalid)/i.test(raw)) kind = 'auth';
      else if (/context length|maximum context|too many tokens|prompt is too long|request too large/i.test(raw)) kind = 'big';
    } else if (s >= 500) kind = 'busy';
    if (kind === 'rate' && pid === 'openrouter' && reset > Date.now()) wait = Math.max(wait, (reset - Date.now()) / 1000);
    if (kind === 'daily') wait = 0; // 하루 한도일 때 서비스가 알려 주는 '몇 초 뒤'는 맞지 않는다
    // 이 계정의 한도가 얼마인지(서비스가 알려 줄 때): "on requests per min (RPM): Limit 3, Used 3" · Gemini의 quotaValue
    let cap = '';
    const lim = /on (requests|tokens) per (min|day)[^:]*:\s*Limit:?\s*(\d+(?:,\d{3})*)/i.exec(raw);
    const q0 = viol[0];
    const amount = (n, tokens) => (tokens ? `토큰 ${n.toLocaleString('en-US')}개` : `요청 ${n.toLocaleString('en-US')}번`);
    if (lim && +lim[3].replace(/,/g, '') > 0) cap = `${/day/i.test(lim[2]) ? '하루' : '1분'}에 ${amount(+lim[3].replace(/,/g, ''), /tokens/i.test(lim[1]))}`;
    else if (q0 && +q0.quotaValue > 0) cap = `${/PerDay/i.test(quota) ? '하루' : '1분'}에 ${amount(+q0.quotaValue, /token/i.test(quota))}`;
    const capLine = cap ? `${pid === 'gemini' ? '이 키로' : '이 계정으로'} ${model ? model + ' 모델은' : '이 모델은'} ${cap}까지 쓸 수 있습니다. ` : '';

    let message = s === 400 ? '요청을 처리하지 못했습니다. 다른 모델을 골라 보세요.' : 'AI 서비스에서 오류가 났습니다.';
    let hint = '';
    let links = [];
    const that = model ? `${model} 모델` : '이 모델';
    if (kind === 'billing') {
      if (pid === 'openai' && /spend_limit_exceeded|billing_hard_limit_reached/i.test(tag)) {
        message = 'OpenAI에 정해 둔 지출 한도에 닿아 글을 받지 못했습니다.';
        hint = 'OpenAI 플랫폼의 한도 화면에서 월 지출 한도를 올리면 바로 다시 쓸 수 있습니다.';
        links = [LINKS.openaiLimits];
      } else if (pid === 'openai' && /usage_limit_exceeded/i.test(tag)) {
        message = '이 OpenAI 계정이 한 달에 쓸 수 있는 금액을 다 썼습니다.';
        hint = '계정 등급에 따라 정해진 월 사용 한도입니다. 크레딧을 더 충전하면 등급과 한도가 올라갑니다.';
        links = [LINKS.openaiBilling, LINKS.openaiLimits];
      } else if (pid === 'openai') {
        message = 'OpenAI API 크레딧이 없어 글을 받지 못했습니다.';
        hint = 'API 요금은 ChatGPT 구독(Plus 등)과 따로 냅니다. OpenAI 플랫폼의 결제 화면에서 크레딧을 충전한 뒤(2026년 12월 기준 5달러부터) 다시 확인해 주세요. 이미 충전했는데도 이 안내가 뜨면 키를 만든 조직과 충전한 조직이 같은지 확인해 주세요. 충전하지 않고 쓰려면 "내 ChatGPT 로그인으로 쓰기(붙여넣기)"나 Gemini 무료 키를 고르면 됩니다.';
        links = [LINKS.openaiBilling];
      } else if (pid === 'anthropic') {
        message = 'Claude API 크레딧이 부족해 글을 받지 못했습니다.';
        hint = 'API 요금은 Claude 구독과 따로 냅니다. Claude 콘솔의 결제 화면에서 크레딧을 충전한 뒤 다시 확인해 주세요.';
        links = [LINKS.anthropicBilling];
      } else if (pid === 'openrouter') {
        message = 'OpenRouter 크레딧이 부족합니다.';
        hint = '"무료 모델만 쓰기"를 켜거나 OpenRouter에서 크레딧을 확인해 주세요.';
        links = [LINKS.openrouterCredits];
      } else {
        message = '이 서비스의 크레딧(잔액)이 부족합니다.';
        hint = '서비스의 결제 화면에서 잔액을 확인해 주세요.';
      }
    } else if (kind === 'tier') {
      if (pid === 'gemini') {
        message = `${that}은 이 키의 무료 한도에 들어 있지 않습니다.`;
        hint = '모델 목록에서 이름에 flash가 들어간 다른 모델을 골라 주세요.';
        links = [LINKS.geminiLimits];
      } else {
        message = `이 계정에서는 ${that}을 쓸 수 없습니다.`;
        hint = pid === 'openai' ? '크레딧을 충전하지 않은 계정은 대부분의 모델이 막혀 있습니다. 결제 화면에서 크레딧을 충전하거나 다른 모델을 골라 주세요.' : '계정 등급에서 이 모델의 한도가 0으로 잡혀 있습니다. 다른 모델을 골라 주세요.';
        links = pid === 'openai' ? [LINKS.openaiBilling] : [];
      }
    } else if (kind === 'daily') {
      if (pid === 'gemini') {
        message = 'Gemini 무료 한도를 오늘 치 다 썼습니다.';
        hint = capLine + '하루 한도는 한국 시간으로 오후 4~5시쯤(태평양 시간 자정) 다시 채워집니다. 모델을 바꾸면 그 모델의 한도를 따로 쓰고, "한도에 걸리면 이어 쓰기"를 켜 두면 다른 연결로 넘어갑니다.';
        links = [LINKS.geminiLimits];
      } else if (pid === 'openrouter') {
        message = 'OpenRouter 무료 모델의 오늘 한도를 다 썼습니다.';
        hint = '한도는 하루 단위로 다시 채워집니다. 다른 연결을 쓰거나 내일 이어서 해 주세요.';
      } else {
        message = '오늘 쓸 수 있는 요청 한도를 다 썼습니다.';
        hint = capLine + '하루 단위로 다시 채워집니다. 다른 모델이나 다른 연결을 써 주세요.';
        links = pid === 'openai' ? [LINKS.openaiLimits] : [];
      }
    } else if (kind === 'rate') {
      message = wait ? `요청 한도에 걸렸습니다. ${span(wait)} 뒤에 다시 됩니다.` : '요청 한도에 걸렸습니다. 잠시 뒤 다시 해 주세요.';
      hint = /slow_down/i.test(tag) ? '요청을 갑자기 많이 보내 잠시 막혔습니다. 조금 기다렸다가 다시 하면 됩니다.'
        : capLine ? capLine + '조금 기다리면 풀리고, 그때까지 받은 글은 그대로 남아 있습니다.' + (pid === 'openai' ? ' 크레딧을 충전한 금액이 쌓이면 한도가 올라갑니다.' : '')
          : pid === 'gemini' ? '무료 키는 1분에 보낼 수 있는 횟수가 적습니다. 조금 기다리면 풀리고, 그때까지 받은 글은 그대로 남아 있습니다.'
            : '1분 동안 보낼 수 있는 양을 넘었습니다. 조금 기다리면 풀리고, 그때까지 받은 글은 그대로 남아 있습니다.';
      if (capLine && pid === 'openai') links = [LINKS.openaiLimits];
    } else if (kind === 'big') {
      message = '한 번에 보낸 글이 이 계정이나 모델의 한도보다 큽니다.';
      hint = '초안 다듬기는 더 작은 묶음으로 나눠 자동으로 다시 보냅니다. 계속 멈춘다면 다른 모델을 골라 주세요.';
    } else if (kind === 'auth') {
      message = '키가 올바르지 않거나 이 모델을 쓸 권한이 없습니다.';
      hint = '키를 처음부터 끝까지 다시 복사해 붙여넣어 주세요. 키를 지웠거나 새로 만들었다면 새 키를 넣어야 합니다.';
    } else if (kind === 'model') {
      message = '모델을 찾지 못했습니다. 다른 모델을 골라 주세요.';
      if (pid === 'openai') {
        hint = '이름이 바뀌었거나 이 계정에서 쓸 수 없는 모델입니다. 크레딧을 충전하지 않은 계정은 대부분의 모델이 막혀 있습니다. "다시 연결"을 눌러 모델 목록을 새로 받거나 결제 화면을 확인해 주세요.';
        links = [LINKS.openaiBilling];
      }
    } else if (kind === 'busy') message = 'AI 서비스에 일시적인 문제가 있습니다. 잠시 뒤 다시 해 주세요.';
    const out = { status: s, kind, code, param: str(e.param), detail: tidy(raw), retryAfter: wait, hint, links, provider: pid, model, message };
    if (kind === 'big') out.code = 'prompt_too_large'; // 다듬기는 이 표시를 보고 묶음을 줄여 다시 보낸다
    return out;
  };
  A.failure = (pid, status, err, o) => { const info = A.explain(pid, status, err, o); return new AiError(info.message, info); };

  async function request(url, init, ctx) {
    let res;
    try {
      res = await root.fetch(url, init);
    } catch (e) {
      if (e && e.name === 'AbortError') throw new AiError('작업을 멈췄습니다.', { aborted: true });
      throw new AiError('서비스에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요. 이 서비스가 브라우저에서 바로 연결하는 것을 막았을 수도 있습니다.', { network: true });
    }
    if (res.ok) return res;
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    const err = body && typeof body === 'object' ? (body.error != null ? body.error : body) : null;
    throw A.failure((ctx && ctx.pid) || pidOf(url), res.status, err, { retryAfter: parseFloat(res.headers.get('retry-after')) || 0, model: ctx && ctx.model });
  }

  // ── OpenCode: 내 컴퓨터에서 켠 서버에 연결 ───────────────────────────
  // 글만 주고받는다. OpenCode는 원래 파일 수정·명령 실행 도구를 쓸 수 있으므로 보낼 때마다 도구를 전부 끈다.
  const OC_TOOLS = ['invalid', 'question', 'bash', 'read', 'glob', 'grep', 'edit', 'write', 'task', 'webfetch', 'todowrite', 'websearch', 'skill', 'apply_patch'];
  const OC_TIMEOUT = 150000;
  let ocToolIds = null;
  let ocBlocked = false;
  const ocBase = () => String((A.cfg.opencode && A.cfg.opencode.base) || A.OPENCODE_BASE).replace(/\/+$/, '');
  const utf8b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(String(s))));
  const ocHeaders = (json) => {
    const h = json ? { 'content-type': 'application/json' } : {};
    const pw = A.cfg.opencode && A.cfg.opencode.password;
    if (pw) h.authorization = 'Basic ' + utf8b64('opencode:' + pw);
    return h;
  };
  async function ocRequest(path, init) {
    try {
      return await request(ocBase() + path, Object.assign({ headers: ocHeaders(false) }, init));
    } catch (e) {
      if (e.aborted) throw e;
      if (e.network) throw new AiError('내 컴퓨터의 OpenCode에 연결하지 못했습니다. OpenCode를 켠 창이 열려 있는지, 안내한 명령으로 시작했는지 확인해 주세요.', { network: true, opencode: true });
      if (e.status === 401) throw new AiError('OpenCode에 비밀번호가 걸려 있습니다. 비밀번호를 넣어 주세요.', { status: 401, opencode: true, needPassword: true });
      throw e;
    }
  }
  const ocToolsOff = async (signal) => {
    if (!ocToolIds) {
      ocToolIds = OC_TOOLS.slice();
      try {
        const ids = await (await ocRequest('/experimental/tool/ids', { signal })).json();
        if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'string' && !ocToolIds.includes(id)) ocToolIds.push(id);
      } catch (e) {
        if (e.aborted) { ocToolIds = null; throw e; }
      }
    }
    const off = {};
    for (const id of ocToolIds) off[id] = false;
    return off;
  };
  // 켜져 있는지 확인하고, 쓸 수 있는 모델(무료 먼저)을 돌려준다
  A.opencodeInfo = async (signal) => {
    const health = await (await ocRequest('/global/health', { signal })).json();
    if (!health || health.healthy === false) throw new AiError('OpenCode가 아직 준비되지 않았습니다. 잠시 뒤 다시 확인해 주세요.', { opencode: true });
    const data = await (await ocRequest('/config/providers', { signal })).json();
    const defaults = data.default || {};
    const models = [];
    for (const p of data.providers || []) {
      for (const id of Object.keys(p.models || {})) {
        const m = p.models[id] || {};
        if (m.status === 'deprecated') continue;
        const free = !!m.cost && m.cost.input === 0 && m.cost.output === 0;
        models.push({ id: p.id + '/' + id, name: (p.name || p.id) + ' · ' + (m.name || id), free, def: defaults[p.id] === id, provider: p.id });
      }
    }
    models.sort((a, b) => (b.free - a.free) || (b.def - a.def) || a.name.localeCompare(b.name, 'ko'));
    return { version: health.version || '', models };
  };
  function ocError(err) {
    const d = (err && err.data) || {};
    const raw = String(d.message || (err && err.message) || (err && err.name) || '');
    const detail = raw.slice(0, 240);
    if (err && err.name === 'MessageAbortedError') return new AiError('작업을 멈췄습니다.', { aborted: true });
    if (/free usage limit|usage limit|limit reached|quota|rate.?limit|too many/i.test(raw) || d.statusCode === 429) {
      return new AiError('OpenCode 무료 사용 한도에 걸렸습니다. 잠시 뒤 다시 하거나 다른 연결로 이어 쓰세요.', { status: 429, opencode: true, limit: true, detail });
    }
    if ((err && err.name === 'ProviderAuthError') || d.statusCode === 401 || d.statusCode === 403) {
      return new AiError('OpenCode에서 이 모델을 쓰려면 로그인이 필요합니다. 무료 모델을 고르거나 OpenCode에서 로그인해 주세요.', { status: 401, opencode: true, detail });
    }
    return new AiError('OpenCode에서 오류가 났습니다.', { status: d.statusCode >= 500 ? d.statusCode : 0, opencode: true, detail });
  }
  function ocCleanup(sid, running) {
    const go = (method, path) => { try { root.fetch(ocBase() + path, { method, headers: ocHeaders(false) }).catch(() => {}); } catch (e) { /* 무시 */ } };
    if (running) go('POST', `/session/${encodeURIComponent(sid)}/abort`);
    go('DELETE', `/session/${encodeURIComponent(sid)}`);
  }
  async function opencodeChat({ system, user, signal, model }) {
    if (ocBlocked) throw new AiError('OpenCode가 도구를 쓰려 해서 안전을 위해 이 연결을 멈췄습니다. 페이지를 새로 연 뒤 다시 시도해 주세요.', { opencode: true, unsafe: true });
    const at = String(model || '').indexOf('/');
    if (at < 1) throw new AiError('OpenCode에서 쓸 모델을 먼저 골라 주세요.', { opencode: true });
    const providerID = model.slice(0, at);
    const modelID = model.slice(at + 1);
    if (signal && signal.aborted) throw new AiError('작업을 멈췄습니다.', { aborted: true });
    const ctl = new AbortController();
    const onAbort = () => ctl.abort();
    if (signal) signal.addEventListener('abort', onAbort);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, OC_TIMEOUT);
    let sid = '';
    let done = false;
    try {
      const tools = await ocToolsOff(ctl.signal);
      const made = await (await ocRequest('/session', { method: 'POST', signal: ctl.signal, headers: ocHeaders(true), body: JSON.stringify({ title: '생기부 초안 스튜디오' }) })).json();
      sid = made && made.id;
      if (!sid) throw new AiError('OpenCode에서 대화를 시작하지 못했습니다.', { opencode: true });
      const res = await ocRequest(`/session/${encodeURIComponent(sid)}/message`, {
        method: 'POST', signal: ctl.signal, headers: ocHeaders(true),
        body: JSON.stringify({ model: { providerID, modelID }, system, tools, parts: [{ type: 'text', text: user }] }),
      });
      const data = await res.json();
      done = true;
      const parts = data.parts || [];
      if (parts.some((p) => p.type === 'tool' || p.type === 'patch')) {
        ocBlocked = true;
        throw new AiError('OpenCode가 도구를 쓰려 해서 안전을 위해 이 연결을 멈췄습니다. 페이지를 새로 연 뒤 다시 시도해 주세요.', { opencode: true, unsafe: true });
      }
      if (data.info && data.info.error) throw ocError(data.info.error);
      const text = parts.filter((p) => p.type === 'text' && !p.synthetic).map((p) => p.text || '').join('');
      if (!text.trim()) throw new AiError('AI가 답을 내놓지 않았습니다. 다른 모델로 다시 해 주세요.', { opencode: true });
      return text;
    } catch (e) {
      if (timedOut) throw new AiError(`OpenCode가 ${OC_TIMEOUT / 1000}초 안에 답하지 않았습니다. 무료 한도에 걸렸거나 모델이 바쁜 것일 수 있습니다.`, { status: 429, opencode: true, timeout: true });
      throw e;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (sid) ocCleanup(sid, !done);
    }
  }
  // 이 페이지 주소를 허용해 OpenCode를 켜는 명령(복사해서 터미널에 붙여넣는다)
  A.opencodeCommand = () => `opencode serve --port 4096 --hostname 127.0.0.1 --cors ${S.env.origin || 'https://sgbstudio.vercel.app'}`;
  A.opencodeResetBlock = () => { ocBlocked = false; };

  // ── 모델 목록 ───────────────────────────────────────────────────────
  A.listModels = async (pid, key) => {
    if (pid === 'opencode') return (await A.opencodeInfo()).models;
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
    else if (pid === 'openai') m = find(/terra/, /preview/) || find(/mini/, /(nano|preview)/) || find(/luna/, /preview/) || find(/nano/, /preview/) || list[0]; // 글쓰기에 알맞고 요금이 낮은 계열부터
    else if (pid === 'anthropic') m = find(/sonnet/) || find(/haiku/) || list[0];
    else if (pid === 'opencode') m = list.find((x) => x.free && x.def) || list.find((x) => x.free) || list.find((x) => x.def) || list[0];
    else m = list[0];
    return m ? m.id : '';
  };
  // 모델 이름 옆에 붙일 짧은 설명(OpenAI는 계열 이름만으로는 요금 차이를 알기 어렵다)
  A.modelNote = (pid, id) => {
    if (pid !== 'openai') return '';
    const m = String(id || '');
    if (/preview/.test(m)) return '';
    if (/astra|-pro\b/.test(m)) return '최고급 · 요금 매우 높음';
    if (/-sol\b/.test(m)) return '고급 · 요금 높음';
    if (/terra/.test(m)) return '자연스러운 글 · 요금 낮음';
    if (/luna|nano/.test(m)) return '가장 저렴';
    if (/mini/.test(m)) return '요금 낮음';
    return '';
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
  const geminiBody = (system, user, temp) => JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: { temperature: temp },
  });
  const geminiText = (data) => {
    const cand = data.candidates && data.candidates[0];
    const text = cand && cand.content && (cand.content.parts || []).map((p) => p.text || '').join('');
    if (!text) throw new AiError('AI가 답을 내놓지 않았습니다. 내용을 바꾸거나 다른 모델로 다시 해 주세요.', { detail: (data.promptFeedback && data.promptFeedback.blockReason) || (cand && cand.finishReason) || '' });
    return text;
  };
  // Gemini 캔버스 안에서는 키 없이 부른다(캔버스가 호출을 대신 인증해 준다). 허용되는 모델 이름이 바뀔 수 있어, 되는 것을 찾아 쓴다.
  async function canvasGemini({ system, user, signal, temp, model }) {
    const order = [model].concat(A.CANVAS_MODELS.filter((m) => m !== model)).filter(Boolean);
    let last = null;
    for (const m of order) {
      try {
        const res = await request(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=`, {
          method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: geminiBody(system, user, temp),
        });
        const text = geminiText(await res.json());
        if (m !== A.cfg.model) { A.cfg.model = m; A.saveCfg(); }
        return text;
      } catch (e) {
        if (e.aborted) throw e;
        last = e;
        if (!(e.status === 400 || e.status === 403 || e.status === 404)) throw e;
      }
    }
    throw last || new AiError('Gemini 캔버스에서 답을 받지 못했습니다.');
  }
  A.chatRaw = async ({ system, user, signal, maxTokens, provider, model, temperature, meta }) => {
    const temp = typeof temperature === 'number' ? temperature : 0.5; // 학생마다 다른 글을 받을 때는 조금 높인다
    const pid = provider || A.cfg.provider;
    const mdl = model || A.model();
    const key = A.keyOf(pid);
    if (pid === 'relay') {
      if (!A.relayHandler) throw new AiError('붙여넣기 연결은 화면을 보고 있을 때만 쓸 수 있습니다.', { unavailable: true });
      return A.relayHandler({ system, user, signal, service: A.cfg.relayTo, meta });
    }
    if (pid === 'opencode') return opencodeChat({ system, user, signal, model: mdl });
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
      if (!key && S.env.canvas) return canvasGemini({ system, user, signal, temp, model: mdl });
      const res = await request(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(mdl)}:generateContent`, {
        method: 'POST', signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: geminiBody(system, user, temp),
      }, { pid, model: mdl });
      return geminiText(await res.json());
    }
    if (pid === 'anthropic') {
      const res = await request('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal, headers: anthropicHeaders(key),
        body: JSON.stringify(Object.assign({ model: mdl, max_tokens: maxTokens || 4096, system, messages: [{ role: 'user', content: user }] }, typeof temperature === 'number' ? { temperature: Math.min(1, temperature) } : {})),
      }, { pid, model: mdl });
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
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
    const send = (body) => request(base + '/chat/completions', { method: 'POST', signal, headers, body: JSON.stringify(body) }, { pid, model: mdl });
    let res = null;
    if (pid === 'openai') {
      // OpenAI는 모델마다 받는 설정이 다르다. 생각(추론)은 가장 낮게 두어 빠르고 싸게 쓰고, 거절당한 설정만 바꿔 다시 보낸다.
      const t = tuned[mdl] || (tuned[mdl] = { effort: 0, temp: true });
      let plain = false;
      for (let n = 0; !res; n += 1) {
        const effort = EFFORTS[t.effort];
        const body = { model: mdl, messages };
        if (effort) body.reasoning_effort = effort;
        if (t.temp && (effort === 'none' || !effort)) body.temperature = temp; // 생각을 켠 채로는 온도 설정을 받지 않는다
        try { res = await send(body); } catch (e) {
          if (e.status !== 400 || n >= 5) throw e;
          if (retune(t, e)) continue;
          // 무엇이 거절당했는지 알 수 없으면 아무 설정 없이 한 번 더 보낸다(그래도 안 되면 처음 오류를 그대로 알린다)
          if (plain || !('reasoning_effort' in body || 'temperature' in body)) throw e;
          plain = true;
          const keep = { effort: t.effort, temp: t.temp };
          t.effort = EFFORTS.length - 1;
          t.temp = false;
          try { res = await send({ model: mdl, messages }); } catch (e2) { Object.assign(t, keep); throw e2.status === 400 ? e : e2; }
        }
      }
    } else res = await send({ model: mdl, messages, temperature: temp });
    const data = await res.json();
    if (data.error) throw A.failure(pid, +data.error.code || 0, data.error, { model: mdl });
    const msg = data.choices && data.choices[0] && data.choices[0].message;
    const text = msg && (typeof msg.content === 'string' ? msg.content : (msg.content || []).map((p) => p.text || '').join(''));
    if (!text) throw new AiError('AI가 답을 내놓지 않았습니다. 다른 모델로 다시 해 주세요.');
    return text;
  };
  // OpenAI 모델별로 통한 설정(이 페이지를 열어 둔 동안만 기억한다)
  const EFFORTS = ['none', 'minimal', 'low', ''];
  const tuned = {};
  A.tuned = tuned;
  // 거절당한 설정을 바꾼다. 더 바꿀 것이 없으면 false
  const retune = (t, e) => {
    const about = `${e.param || ''} ${e.detail || ''}`;
    if (/reasoning[._ ]?effort/i.test(about) && EFFORTS[t.effort]) {
      // 받는 값을 알려 주면("Supported values are: 'low', 'medium' …") 그 가운데 가장 낮은 것으로, 아예 모르는 설정이면 뺀다
      const listed = about.split(/supported values/i)[1] || '';
      const next = EFFORTS.findIndex((v, i) => i > t.effort && v && new RegExp(`['"\`]${v}['"\`]`).test(listed));
      t.effort = next > 0 ? next : /unrecognized|unknown (?:parameter|argument)|is not supported with this model|unsupported parameter/i.test(about) ? EFFORTS.length - 1 : t.effort + 1;
      return true;
    }
    if (/temperature/i.test(about) && t.temp) { t.temp = false; return true; }
    return false;
  };

  // ── 한도에 걸렸을 때 이어 쓰기 ───────────────────────────────────────
  // 내가 연결해 둔 서비스(내 키, 내 컴퓨터의 OpenCode, 무료 모델)만 차례로 쓴다. 새 계정을 만들거나 한도를 피해 가지 않는다.
  const cooldown = {};
  A.cooling = (id) => Math.max(0, (cooldown[id] || 0) - Date.now());
  A.resetCooldown = () => { for (const k of Object.keys(cooldown)) delete cooldown[k]; for (const k of Object.keys(hold)) delete hold[k]; };
  const coolDown = (route, e) => {
    let ms = 60000;
    if (e.kind === 'daily') ms = 3600000; // 하루 한도는 한참 뒤에야 풀린다
    else if (e.kind === 'billing' || e.kind === 'tier' || e.status === 401 || e.status === 402 || e.status === 403 || e.status === 404) ms = 600000; // 설정·요금 문제는 오래 쉰다
    else if (e.limit || (e.opencode && e.status === 429)) ms = 600000;
    else if (e.status === 429) ms = 90000;
    cooldown[route] = Date.now() + Math.max(ms, (+e.retryAfter || 0) * 1000);
  };

  // ── 연결 상태 ───────────────────────────────────────────────────────
  // 키가 맞아도 크레딧이 없거나 모델이 막혀 있으면 글을 받지 못한다. 실제로 받아 본 결과를 기억해 화면에 보인다(이 페이지를 열어 둔 동안만).
  A.health = {};
  const mark = (pid, v) => {
    const was = A.health[pid];
    A.health[pid] = Object.assign({ at: Date.now(), model: A.modelFor(pid) }, v);
    if (!was || was.ok !== v.ok || was.error !== v.error) for (const fn of A.listeners) fn();
  };
  // 지금 연결(또는 id)에 남아 있는 문제. 모델을 바꾸면 지난 결과는 보이지 않는다
  A.trouble = (id) => {
    const pid = id || A.cfg.provider;
    const x = A.health[pid];
    return x && !x.ok && x.model === A.modelFor(pid) ? x.error : null;
  };
  // 기다려도 풀리지 않는 문제(요금·등급·하루 한도·키·모델)
  const lasting = (e) => !!e && (e.kind === 'billing' || e.kind === 'tier' || e.kind === 'daily' || e.kind === 'auth' || e.kind === 'model');
  A.lasting = lasting;
  // 쓸 수 있는 연결 순서: 지금 연결을 맨 앞에, 이어 쓰기로 켠 나머지를 정해 둔 순서대로
  A.chainRoutes = () => {
    const first = A.cfg.provider;
    const list = [];
    if (first) list.push(first);
    if (first === 'relay' || first === 'claude') return list; // 붙여넣기와 이 페이지의 Claude는 단독으로만 쓴다
    const on = A.cfg.chainOn || {};
    for (const id of A.CHAIN_ORDER) {
      if (id === first) continue;
      const enabled = id in on ? !!on[id] : A.CHAIN_DEFAULT.includes(id);
      if (enabled && A.ready(id) && A.modelFor(id)) list.push(id);
    }
    return list;
  };
  A.chainCount = () => (A.cfg.chain ? A.chainRoutes().length : 1);

  // 한 연결에서: 분당 한도·서버 문제면 잠시 기다렸다 다시. 다른 연결이 남았으면 기다리지 않고 넘어간다.
  // 요금·등급·하루 한도처럼 기다려도 풀리지 않는 문제는 다시 보내지 않고 바로 알린다.
  const hold = {}; // 연결 → 이때까지 쉰다. 한도에 걸리면 그 연결로 가는 요청이 모두 함께 쉰다(한꺼번에 다시 몰려 또 걸리지 않게)
  const MAX_WAIT = 70000;
  async function attemptRoute(route, args, more) {
    const call = Object.assign({}, args, { provider: route, model: (args.provider === route && args.model) || A.modelFor(route) });
    const stopped = () => args.signal && args.signal.aborted;
    let mine = 0; // 내가 걸어 두고 이미 쉰 만큼은 다시 쉬지 않는다
    for (let attempt = 0; ; attempt += 1) {
      const rest = (hold[route] || 0) - Date.now();
      if (rest > 0 && !more && hold[route] !== mine) {
        if (args.onWait) args.onWait(Math.ceil(rest / 1000), { kind: 'rate' });
        await S.sleep(rest);
        if (stopped()) throw new AiError('작업을 멈췄습니다.', { aborted: true });
      }
      try {
        return await A.chat(call);
      } catch (e) {
        const limit = e.status === 429;
        const known = (+e.retryAfter || 0) * 1000;
        const wall = lasting(e) || e.kind === 'big' || e.limit || e.timeout || known > MAX_WAIT;
        const retriable = !wall && (limit || (e.status >= 500 && e.status < 600));
        if (!retriable || attempt >= (more ? 1 : limit ? 3 : 2) || stopped()) throw e;
        if (more && limit) throw e;
        const wait = Math.min(MAX_WAIT, Math.max(known ? known + 800 : 0, 6000 * (attempt + 1)));
        if (limit) { hold[route] = Math.max(hold[route] || 0, Date.now() + wait); mine = hold[route]; }
        if (args.onWait) args.onWait(Math.round(wait / 1000), e);
        await S.sleep(wait);
      }
    }
  }
  A.onSwitch = null;
  A.lastRoute = '';
  A.chatRetry = async (args) => {
    let routes = !args.provider && A.cfg.chain ? A.chainRoutes() : [args.provider || A.cfg.provider];
    if (!routes.length) routes = [A.cfg.provider];
    const rested = (r) => A.cooling(r) > 0;
    const order = routes.filter((r) => !rested(r)).concat(routes.filter(rested).sort((a, b) => A.cooling(a) - A.cooling(b)));
    let last = null;
    for (let k = 0; k < order.length; k += 1) {
      const route = order[k];
      const more = k < order.length - 1;
      try {
        const out = await attemptRoute(route, args, more);
        A.lastRoute = route;
        if (A.health[route] && !A.health[route].ok) mark(route, { ok: true });
        return out;
      } catch (e) {
        if (e.aborted || (args.signal && args.signal.aborted)) throw e;
        last = e;
        if (lasting(e)) mark(route, { ok: false, error: e });
        if (!more) throw e;
        coolDown(route, e);
        if (A.onSwitch) A.onSwitch({ from: route, to: order[k + 1], reason: e.message, kind: e.kind });
      }
    }
    throw last;
  };

  // 한 번에 보내는 묶음의 크기 배수(복사·붙여넣기는 오갈 때마다 사람이 움직이므로 크게 묶는다)
  A.batchScale = () => (A.cfg.provider === 'relay' ? 3 : 1);
  // 연결 고르기·모델 바꾸기
  A.use = (pid) => {
    const pick = pid === 'claude' || pid === 'relay' ? '' : (A.cfg.picks && A.cfg.picks[pid]) || (pid === A.cfg.provider ? A.cfg.model : '') || '';
    A.cfg.provider = pid;
    A.cfg.model = pick;
    A.saveCfg();
  };
  A.setModel = (pid, model) => {
    A.cfg.picks[pid] = model;
    A.cfg.chosen[pid] = true; // 직접 고른 모델은 다시 연결해도 그대로 둔다
    if (pid === A.cfg.provider) A.cfg.model = model;
    A.saveCfg();
  };
  // 한 서비스의 연결 정보(키·모델 목록·고른 모델)만 지운다
  A.forget = (pid) => {
    delete A.cfg.keys[pid];
    delete A.cfg.models[pid];
    delete A.cfg.picks[pid];
    delete A.cfg.chosen[pid];
    delete A.health[pid];
    if (A.cfg.chainOn) delete A.cfg.chainOn[pid];
    if (A.cfg.provider === pid) { A.cfg.provider = null; A.cfg.model = ''; }
    A.saveCfg();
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

  // 키로 연결: 모델 목록을 받아 보며 키가 맞는지 확인하고, 이 연결을 쓰도록 한다
  A.connectKey = async (pid, key) => {
    if (!key && pid !== 'custom') throw new AiError('키를 붙여넣어 주세요.');
    let models = [];
    try { models = await A.listModels(pid, key); } catch (e) {
      if (pid === 'anthropic' && !e.status && !e.aborted) models = A.FALLBACK_MODELS.anthropic.map((id) => ({ id, name: id }));
      else if (pid !== 'custom') throw e;
    }
    if (key) A.cfg.keys[pid] = key; else delete A.cfg.keys[pid];
    A.cfg.models[pid] = models.slice(0, 200);
    const kept = A.cfg.chosen[pid] && A.cfg.picks[pid];
    const model = pid === 'custom' ? (A.cfg.custom.model || A.pickModel(pid, models))
      : kept && models.some((m) => m.id === kept) ? kept : A.pickModel(pid, models, A.cfg.freeOnly);
    delete A.health[pid];
    A.cfg.provider = pid;
    A.cfg.model = model;
    A.saveCfg();
    return { models, model };
  };
  // OpenCode 연결: 켜져 있는지 확인하고 쓸 수 있는 모델(무료 먼저)을 받아 온다
  A.connectOpencode = async (signal) => {
    ocBlocked = false;
    const info = await A.opencodeInfo(signal);
    if (!info.models.length) throw new AiError('OpenCode에서 쓸 수 있는 모델을 찾지 못했습니다. OpenCode를 한 번 열어 모델을 확인해 주세요.', { opencode: true });
    A.cfg.models.opencode = info.models;
    const kept = A.cfg.picks.opencode;
    const model = kept && info.models.some((m) => m.id === kept) ? kept : A.pickModel('opencode', info.models);
    A.cfg.provider = 'opencode';
    A.cfg.model = model;
    A.saveCfg();
    return Object.assign({ model }, info);
  };

  A.test = async () => {
    if (A.cfg.provider === 'relay') throw new AiError('붙여넣기 연결은 시험하지 않습니다. 초안을 만들 때 안내 창이 열립니다.');
    const t0 = Date.now();
    const text = await A.chat({ system: '짧게 답합니다.', user: "'연결됨'이라고만 답하세요." });
    return { ms: Date.now() - t0, text: String(text).trim().slice(0, 40) };
  };
  // 글을 실제로 받아 보고 결과를 기억한다. 문제가 있어도 던지지 않고 { ok: false, error }로 돌려준다
  A.verify = async () => {
    const pid = A.cfg.provider;
    try {
      const r = await A.test();
      mark(pid, { ok: true, ms: r.ms });
      return { ok: true, ms: r.ms };
    } catch (e) {
      if (e.aborted) throw e;
      mark(pid, { ok: false, error: e });
      return { ok: false, error: e };
    }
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
      if (S.store && S.store.state.meta.school === 'kinder') return A.prompts.kinder(input);
      return [
        "[작업] '행동특성 및 종합의견' 초안 쓰기",
        `[학급] ${classLine()}`,
        `[분량] 학생마다 3~5문장${limitLine('beh') ? ', ' + limitLine('beh') : ''}`,
        '[방법]',
        "- 학생별로 주어진 '키워드', '추가', '메모', '기본문장', '자료'(교사가 올린 관찰 기록·활동 기록)만 근거로 씁니다. 근거에 없는 사실은 지어내지 않습니다.",
        '- 키워드를 늘어놓지 말고 학생의 모습이 그려지도록 문장으로 풀어 씁니다.',
        "- '성장 지원'에 해당하는 내용은 단점으로 쓰지 말고, 노력하는 모습과 성장 가능성을 중심으로 씁니다.",
        '- 학생마다 문장 표현과 순서를 달리합니다.',
        '[입력] 키는 학생 번호입니다.',
        JSON.stringify(input),
        '[출력] {"1":"…함. …음.","2":"…"} 형태의 JSON만 출력합니다.',
      ].join('\n');
    },
    // 유치원 '유아발달상황'(2026 유치원생활기록부 기재요령)
    kinder(input) {
      return [
        "[작업] 유치원생활기록부 '유아발달상황' 초안 쓰기",
        `[학급] 유치원 ${S.rules.gradeText(S.store.state.meta)}`,
        '[분량] 유아마다 5문장 내외, 띄어쓰기를 포함해 500자 이내',
        '[방법]',
        "- 유아별로 주어진 '키워드'(누리과정 5개 영역 관찰), '성장지원'(학기 중 변화), '추가', '메모', '기본문장'만 근거로 씁니다. 근거에 없는 사실은 지어내지 않습니다.",
        '- 놀이, 일상생활, 다양한 활동에서 나타난 경험과 배움을 바탕으로 유아 개인의 특성과 발달 변화를 씁니다. 신체운동·건강, 의사소통, 사회관계, 예술경험, 자연탐구 영역의 관찰을 하나의 글로 통합하여, 유아가 가장 즐겨하고 잘하는 것, 놀이의 특성, 흥미와 관심, 친구 관계, 놀이 자료의 활용이 드러나게 씁니다.',
        '- 영역 이름을 나열하지 않고 실제 놀이 장면이 그려지도록 씁니다. 부족한 점은 단점으로 쓰지 않고 변화와 성장의 과정으로 씁니다.',
        '- 유아의 이름(본인과 친구 모두)을 쓰지 않습니다.',
        "- 문장은 명사형 어미(~함, ~임 등)로 끝내고 마침표를 씁니다. 마침표, 쉼표, 가운뎃점 밖의 문장부호(따옴표, 괄호, 물음표 등)와 문단 기호는 쓰지 않습니다.",
        '- 유아마다 문장 표현과 순서를 달리합니다.',
        '[입력] 키는 유아 번호입니다.',
        JSON.stringify(input),
        '[출력] {"1":"…함. …임.","2":"…"} 형태의 JSON만 출력합니다.',
      ].join('\n');
    },
    // 특수교육: 개별화교육계획(IEP) 목표와 평가로 생활기록부 문장 쓰기
    iep(input) {
      return [
        '[작업] 개별화교육계획의 목표와 학기말 평가 결과로 학교생활기록부 문장 쓰기',
        `[학급] ${S.store.classLabel()}`,
        `[분량] 학생·항목마다 2~4문장${S.store.limit('subj') ? `, ${S.store.limit('subj')}자 이내` : ''}`,
        '[방법]',
        "- '목표'마다 주어진 '수행'(스스로 함, 교사의 말·몸짓 안내로 함, 교사와 함께 함, 아직 어려움)과 '메모', '기본문장'만 근거로 씁니다. 근거에 없는 사실은 지어내지 않습니다.",
        '- 도움을 받은 정도는 사실대로 쓰되 단점으로 쓰지 않고, 할 수 있게 된 것과 꾸준히 참여하는 모습, 성장 과정을 중심으로 씁니다. 스스로 하지 않은 것을 스스로 한 것처럼 쓰지 않습니다.',
        "- 장애명, 진단명, 치료, 약물, '특수교육', '개별화교육', 'IEP', '촉진' 같은 말은 쓰지 않습니다. 도움은 '교사의 안내에 따라', '교사와 함께'처럼 풀어 씁니다.",
        "- 문장은 '~함', '~음'처럼 명사형으로 끝냅니다. 학생마다 문장 표현과 순서를 달리합니다.",
        '[입력] 키는 "학생번호|항목" 입니다.',
        JSON.stringify(input),
        '[출력] {"1|국어":"…함. …음.","2|국어":"…"} 형태의 JSON만 출력합니다.',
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
  // 쉬는 시간: 방금 쓴 연결 기준(이어 쓰기로 다른 연결을 쓰고 있으면 그쪽 기준)
  A.gapNow = () => {
    const p = A.provider(A.lastRoute || A.cfg.provider);
    return p && typeof p.gap === 'number' ? p.gap : 400;
  };
  A.runBatches = async (batches, { onProgress, signal, onWait } = {}) => {
    A.lastRoute = '';
    const out = [];
    for (let i = 0; i < batches.length; i += 1) {
      if (signal && signal.aborted) throw new AiError('작업을 멈췄습니다.', { aborted: true });
      if (onProgress) onProgress(i, batches.length);
      const text = await A.chatRetry({ system: SYSTEM, user: batches[i].prompt, signal, onWait, maxTokens: batches[i].maxTokens, meta: { i, n: batches.length } });
      out.push(A.parseJson(text));
      if (batches[i].apply) batches[i].apply(out[out.length - 1]);
      if (i < batches.length - 1) await S.sleep(A.gapNow());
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
