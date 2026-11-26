/* AI 연결 창 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const A = S.ai;

  const GROUPS = [
    { id: 'here', title: '이 페이지에서 바로' },
    { id: 'free', title: '무료로 시작' },
    { id: 'key', title: 'API 키로 연결 · 쓴 만큼 결제' },
  ];

  U.aiModal = (message) => {
    let current = A.cfg.provider || (S.env.artifact ? 'claude' : 'openrouter');
    const listEl = h('div', { class: 'stack', style: { gap: '10px' } });
    const detail = h('div', { class: 'card flat', style: { padding: '16px' } });
    const statusEl = h('div');

    const paintStatus = () => {
      S.clear(statusEl);
      if (A.connected()) {
        statusEl.appendChild(h('div', { class: 'notice info' }, S.icon('check', 17), h('div', { class: 'grow' }, h('b', null, '연결됨 · '), A.label()),
          h('div', { class: 'row tight' },
            U.btn('연결 확인', { small: true, onClick: async (e) => {
              const b = e.currentTarget;
              b.disabled = true;
              try { const r = await A.test(); U.toast(`잘 연결되었습니다. 응답까지 ${(r.ms / 1000).toFixed(1)}초`); } catch (err) { U.fail(err); }
              b.disabled = false;
            } }),
            U.btn('연결 끊기', { small: true, kind: 'danger', onClick: () => { A.disconnect(); paint(); } }))));
      } else if (message) statusEl.appendChild(U.notice('warn', 'info', message));
    };

    const paintList = () => {
      S.clear(listEl);
      for (const g of GROUPS) {
        const provs = A.PROVIDERS.filter((p) => p.group === g.id && (p.id !== 'claude' || S.env.artifact));
        if (!provs.length) continue;
        listEl.appendChild(h('div', { class: 'sec-title' }, g.title));
        for (const p of provs) {
          const blocked = S.env.artifact && p.id !== 'claude';
          listEl.appendChild(h('button', { type: 'button', class: 'prov', 'aria-pressed': String(p.id === current), onClick: () => { current = p.id; paint(); } },
            S.tile(p.icon, p.tone, 38), h('span', null, h('b', null, p.name), h('span', { class: 'd' }, blocked ? '이 화면(Claude 아티팩트)에서는 밖으로 연결할 수 없습니다. 웹사이트로 열면 쓸 수 있습니다.' : p.desc)),
            A.cfg.provider === p.id && A.connected() ? U.tag('사용 중', 'good') : A.ready(p.id) && p.id !== 'claude' ? U.tag('연결 정보 있음') : h('span')));
        }
      }
    };

    // 모델 고르기
    const modelPicker = (pid) => {
      const all = (A.cfg.models && A.cfg.models[pid]) || [];
      const list = pid === 'openrouter' && A.cfg.freeOnly ? all.filter((m) => m.free) : all;
      const box = h('div', { class: 'col', style: { gap: '8px' } });
      const manual = h('input', { class: 'inp', placeholder: '모델 이름을 직접 입력', value: A.cfg.provider === pid ? A.cfg.model : '', 'aria-label': '모델 이름', onChange: () => { A.cfg.model = manual.value.trim(); A.cfg.provider = pid; A.saveCfg(); paintStatus(); } });
      if (!list.length) { box.appendChild(U.field('모델', manual)); return box; }
      const cur = A.cfg.provider === pid ? A.cfg.model : '';
      const sel = h('select', { class: 'inp', 'aria-label': '모델', onChange: () => {
        if (sel.value === '__manual') { manual.hidden = false; manual.focus(); return; }
        manual.hidden = true;
        A.cfg.model = sel.value;
        A.cfg.provider = pid;
        A.saveCfg();
        paintStatus();
      } }, list.slice(0, 120).map((m) => h('option', { value: m.id, selected: m.id === cur }, m.name && m.name !== m.id ? `${m.name} · ${m.id}` : m.id)), h('option', { value: '__manual' }, '직접 입력'));
      if (cur && !list.some((m) => m.id === cur)) { sel.value = '__manual'; manual.hidden = false; } else manual.hidden = true;
      box.appendChild(U.field('모델', h('div', { class: 'col', style: { gap: '6px' } }, sel, manual)));
      return box;
    };

    // 키로 연결: 키를 확인하면서 모델 목록을 받아 온다
    const connectWithKey = async (pid, key, errEl, btn) => {
      S.clear(errEl);
      if (!key && pid !== 'custom') { errEl.appendChild(U.notice('warn', 'alert', '키를 붙여넣어 주세요.')); return; }
      btn.disabled = true;
      try {
        let models = [];
        try { models = await A.listModels(pid, key); } catch (e) {
          if (pid === 'anthropic' && !e.status) models = A.FALLBACK_MODELS.anthropic.map((id) => ({ id, name: id }));
          else if (pid !== 'custom') throw e;
        }
        if (key) A.cfg.keys[pid] = key; else delete A.cfg.keys[pid];
        A.cfg.models[pid] = models.slice(0, 200);
        A.cfg.provider = pid;
        A.cfg.model = pid === 'custom' ? (A.cfg.custom.model || A.pickModel(pid, models)) : A.pickModel(pid, models, A.cfg.freeOnly);
        A.saveCfg();
        if (!A.cfg.model) errEl.appendChild(U.notice('warn', 'alert', '쓸 수 있는 모델을 찾지 못했습니다. 모델 이름을 직접 입력해 주세요.'));
        else U.toast('연결했습니다.');
        paint();
      } catch (e) {
        errEl.appendChild(U.notice('warn', 'alert', e.message + (e.detail ? ` (${e.detail})` : '')));
      }
      btn.disabled = false;
    };

    const paintDetail = () => {
      S.clear(detail);
      const p = A.provider(current);
      const errEl = h('div');
      const head = h('div', { class: 'row', style: { 'margin-bottom': '12px' } }, S.tile(p.icon, p.tone, 30), h('b', { style: { 'font-size': '16px' } }, p.name));
      detail.appendChild(head);

      if (S.env.artifact && p.id !== 'claude') {
        detail.appendChild(U.notice('', 'info', 'Claude 아티팩트 안에서는 다른 AI 서비스로 연결할 수 없습니다. 이 화면에서는 Claude를 쓰고, 다른 서비스는 웹사이트로 연 화면에서 연결해 주세요.'));
        return;
      }
      if (p.id === 'claude') {
        S.add(detail, h('p', { class: 'small muted', style: { 'margin-bottom': '12px' } }, '지금 이 페이지를 보고 있는 Claude 계정의 사용량으로 문장을 다듬습니다. 처음 쓸 때 허용할지 묻습니다.'),
          U.btn(A.cfg.provider === 'claude' ? '사용 중' : '이 계정의 Claude 쓰기', { kind: 'primary', disabled: A.cfg.provider === 'claude', onClick: () => { A.cfg.provider = 'claude'; A.cfg.model = 'claude'; A.saveCfg(); U.toast('Claude를 쓰도록 했습니다.'); paint(); } }));
        return;
      }
      if (p.id === 'openrouter') {
        const free = h('label', { class: 'check', style: { padding: '6px 0' } }, h('input', { type: 'checkbox', checked: A.cfg.freeOnly, onChange: (e) => {
          A.cfg.freeOnly = e.target.checked;
          if (A.cfg.provider === 'openrouter') A.cfg.model = A.pickModel('openrouter', A.cfg.models.openrouter || [], A.cfg.freeOnly) || A.cfg.model;
          A.saveCfg();
          paint();
        } }), h('span', null, h('b', null, '무료 모델만 쓰기'), h('span', { class: 'muted' }, ' · 요금이 나가지 않습니다. 하루 사용 횟수에 한도가 있습니다.')));
        if (A.keyOf('openrouter')) {
          const info = h('div', { class: 'small muted' });
          A.openrouterInfo().then((d) => {
            const f = d && d.free_model_daily_requests;
            if (f && typeof f.remaining === 'number') info.textContent = `오늘 무료 요청 ${f.remaining}회 남음 (하루 ${f.limit}회)`;
          }).catch(() => {});
          S.add(detail, free, modelPicker('openrouter'), info);
          return;
        }
        if (A.canOAuth()) {
          S.add(detail, h('p', { class: 'small muted', style: { 'margin-bottom': '12px' } }, 'OpenRouter 화면으로 이동해 가입하거나 로그인한 뒤 허용을 누르면 이 화면으로 돌아옵니다. 키를 복사할 필요가 없습니다.'),
            free, U.btn('브라우저로 연결', { kind: 'primary', icon: 'link', onClick: () => A.openrouterStart().catch(U.fail) }),
            h('div', { class: 'sec-title', style: { margin: '16px 0 8px' } }, '또는 키 붙여넣기'));
        } else {
          detail.appendChild(h('p', { class: 'small muted', style: { 'margin-bottom': '10px' } }, '파일로 열었거나 보안 연결이 아닌 화면에서는 브라우저 연결을 쓸 수 없어 키를 붙여넣어야 합니다.'));
          detail.appendChild(free);
        }
      }
      if (p.id === 'custom') {
        const base = h('input', { class: 'inp', value: A.cfg.custom.base || '', placeholder: 'http://localhost:11434/v1', 'aria-label': '주소', onChange: () => { A.cfg.custom.base = base.value.trim(); A.saveCfg(); } });
        const model = h('input', { class: 'inp', value: A.cfg.custom.model || '', placeholder: '예: gemma3', 'aria-label': '모델 이름', onChange: () => { A.cfg.custom.model = model.value.trim(); A.saveCfg(); } });
        const key = h('input', { class: 'inp', type: 'password', value: A.keyOf('custom'), placeholder: '없으면 비워 둡니다', autocomplete: 'off', 'aria-label': '키' });
        const btn = U.btn('연결', { kind: 'primary', onClick: () => { A.cfg.custom.base = base.value.trim(); A.cfg.custom.model = model.value.trim(); connectWithKey('custom', key.value.trim(), errEl, btn); } });
        S.add(detail, h('div', { class: 'stack', style: { gap: '12px' } }, U.field('주소(OpenAI 호환)', base, '내 컴퓨터에서 돌리는 Ollama·LM Studio를 쓰면 평가 자료가 컴퓨터 밖으로 나가지 않습니다.'), U.field('모델 이름', model), U.field('키(선택)', key), errEl, h('div', null, btn)));
        return;
      }
      const key = h('input', { class: 'inp', type: 'password', value: A.keyOf(p.id), placeholder: '키를 붙여넣으세요', autocomplete: 'off', spellcheck: false, 'aria-label': p.name + ' 키' });
      const btn = U.btn(A.keyOf(p.id) ? '다시 연결' : '연결', { kind: 'primary', onClick: () => connectWithKey(p.id, key.value.trim(), errEl, btn) });
      key.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
      S.add(detail, h('div', { class: 'stack', style: { gap: '12px' } },
        p.id !== 'openrouter' ? h('p', { class: 'small muted' }, p.desc) : null,
        U.field('키', h('div', { class: 'row', style: { 'flex-wrap': 'nowrap' } }, h('div', { class: 'grow' }, key), btn),
          h('span', null, h('a', { href: p.keyUrl, target: '_blank', rel: 'noopener' }, '키 만들기'), ' · 키는 이 브라우저에만 저장됩니다.')),
        errEl,
        A.keyOf(p.id) ? modelPicker(p.id) : null));
    };

    const paint = () => { paintStatus(); paintList(); paintDetail(); S.app.paintAi(); };

    const remember = h('label', { class: 'row tight small muted' }, h('input', { type: 'checkbox', checked: A.cfg.remember, onChange: (e) => { A.cfg.remember = e.target.checked; A.saveCfg(); } }), '연결 정보를 이 브라우저에 기억하기 (함께 쓰는 컴퓨터에서는 끄세요)');
    const why = h('details', { class: 'small muted' }, h('summary', { style: { cursor: 'pointer' } }, 'ChatGPT·Claude·Gemini 구독 계정으로는 연결할 수 없나요?'),
      h('p', { style: { 'margin-top': '8px' } }, 'ChatGPT 구독 로그인은 내 컴퓨터에서 실행하는 프로그램에만 허용되어 웹사이트에서는 쓸 수 없습니다. Claude 구독 로그인은 다른 서비스에 붙이는 것이 허용되지 않고, Gemini는 구독 로그인 방식이 없습니다. 그래서 웹에서는 각 서비스의 API 키로 연결합니다. Claude 아티팩트로 이 화면을 열면 보고 있는 Claude 계정으로 바로 쓸 수 있습니다.'));
    const m = U.modal({
      title: 'AI 연결', wide: true, icon: 'wand', tone: 'purple', lead: 'AI는 초안을 다듬는 데만 씁니다. 학생 이름과 번호는 보내지 않고, 보내기 전에 전화번호·메일·학교 이름을 한 번 더 걸러 냅니다.',
      body: [statusEl, h('div', { class: 'grid-2', style: { 'align-items': 'start' } }, listEl, detail),
        U.notice('warn', 'shield', h('b', null, '개인정보와 학교 지침을 먼저 확인하세요. '), '무료 키는 보낸 글이 서비스 개선(학습)에 쓰일 수 있어 유료 키나 내 컴퓨터의 모델을 권합니다. 일부 시·도교육청은 생활기록부 작성에 생성형 AI 사용을 제한하니 소속 교육청 지침을 따르세요. AI가 다듬은 글은 초안이며, 관찰한 사실과 대조해 고친 뒤 옮깁니다.'),
        why],
      foot: [remember, h('span', { class: 'grow' }), U.btn('닫기', { kind: 'primary', onClick: () => m.close() })],
      onClose: () => S.app.refresh(),
    });
    paint();
    return m;
  };
})(typeof window !== 'undefined' ? window : globalThis);
