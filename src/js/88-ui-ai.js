/* AI 연결: 평가를 시작하기 전에 거치는 화면과, 어디서든 여는 같은 내용의 창.
   서비스마다 '내 계정으로 쓰는 길'과 'API 키 받는 곳으로 가는 링크'를 나란히 둔다. */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const A = S.ai;
  const store = S.store;

  const short = (p) => p.name.replace(/ \(.*\)$/, '');
  const sandboxed = () => S.env.artifact || S.env.canvas;
  // 키·주소·모델이 갖춰져 바로 쓸 수 있는가(붙여넣기는 늘 가능)
  const connectedFor = (pid) => (pid === 'relay' ? true : A.ready(pid) && !!A.modelFor(pid));
  const modelFree = (pid) => { const m = ((A.cfg.models && A.cfg.models[pid]) || []).find((x) => x.id === A.modelFor(pid)); return !!(m && m.free); };

  // 새 탭으로 여는 링크(단추 모양)
  U.link = (label, href, o) => {
    const opt = o || {};
    const kind = opt.kind === undefined ? 'soft' : opt.kind;
    return h('a', { class: ['btn', kind, opt.small ? 'small' : ''].filter(Boolean).join(' '), href, target: '_blank', rel: 'noopener noreferrer' }, S.icon(opt.icon || 'link', opt.small ? 15 : 17), label);
  };

  // ── 복사·붙여넣기 연결: 내가 로그인한 채팅창을 거친다 ──────────────────────
  A.relayHandler = ({ system, user, signal, service, meta }) => new Promise((resolve, reject) => {
    const svc = A.RELAY[service] || A.RELAY.chatgpt;
    const aborted = () => new A.AiError('작업을 멈췄습니다.', { aborted: true });
    if (signal && signal.aborted) { reject(aborted()); return; }
    const prompt = system + '\n\n' + user;
    let finished = false;
    let m = null;
    const finish = (fn, v) => { if (finished) return; finished = true; if (signal) signal.removeEventListener('abort', onAbort); fn(v); };
    const onAbort = () => { if (m) m.close(); else finish(reject, aborted()); };
    const err = h('div');
    const copied = h('span', { class: 'tag good', hidden: true }, S.icon('check', 12), '복사됨');
    const copy = async (quiet) => {
      const ok = await S.copy(prompt);
      if (ok) copied.hidden = false; else if (!quiet) U.toast('복사하지 못했습니다. 아래 글을 직접 선택해 복사해 주세요.', 'bad');
    };
    const answer = h('textarea', { class: 'ta mono', rows: 7, spellcheck: false, placeholder: `${svc.name}의 답을 여기에 붙여넣으세요`, 'aria-label': `${svc.name}에서 받은 답` });
    const done = U.btn('답을 붙여넣었습니다', { kind: 'primary', icon: 'check', onClick: () => {
      S.clear(err);
      const text = answer.value.trim();
      if (!text) { err.appendChild(U.notice('warn', 'alert', '받은 답을 붙여넣어 주세요.')); return; }
      try { A.parseJson(text); } catch (e) {
        err.appendChild(U.notice('warn', 'alert', `답에서 JSON을 찾지 못했습니다. ${svc.name}의 답을 처음부터 끝까지 그대로 복사했는지 확인해 주세요. 답이 중간에 끊겼다면 "이어서 끝까지 써 줘"라고 한 뒤 전체를 다시 복사합니다.`));
        return;
      }
      finish(resolve, text);
      m.close();
    } });
    const part = meta && meta.n > 1 ? ` (${meta.i + 1}/${meta.n}번째)` : '';
    m = U.modal({
      title: `내 ${svc.name} 창에 붙여넣기${part}`, icon: 'copy', tone: 'purple', wide: true,
      lead: '글을 복사해 내 계정으로 로그인한 채팅창에 붙여넣고, 받은 답을 아래에 붙여넣으세요.',
      body: [
        h('div', { class: 'relay-step' }, h('span', { class: 'n' }, '1'), h('div', { class: 'grow' }, h('b', null, '이 글을 복사합니다'),
          h('div', { class: 'row', style: { 'margin-top': '8px' } }, U.btn('글 복사', { kind: 'primary', icon: 'copy', onClick: () => copy(false) }), copied),
          h('details', { class: 'small muted', style: { 'margin-top': '8px' } }, h('summary', { style: { cursor: 'pointer' } }, `보낼 글 보기 (${prompt.length.toLocaleString('ko-KR')}자)`),
            h('textarea', { class: 'ta mono', rows: 8, readOnly: true, value: prompt, 'aria-label': '보낼 글', style: { 'margin-top': '8px' } })))),
        h('div', { class: 'relay-step' }, h('span', { class: 'n' }, '2'), h('div', { class: 'grow' }, h('b', null, `${svc.name}를 열어 새 대화에 붙여넣고 보냅니다`),
          h('div', { class: 'row', style: { 'margin-top': '8px' } }, U.link(`${svc.name} 열기`, svc.url, {})),
          h('p', { class: 'tiny muted', style: { 'margin-top': '6px' } }, '로그인되어 있지 않으면 로그인한 뒤 붙여넣습니다. 답은 JSON 코드 블록으로 나오며 상자의 복사 단추를 누르면 됩니다.'))),
        h('div', { class: 'relay-step' }, h('span', { class: 'n' }, '3'), h('div', { class: 'grow' }, h('b', null, '받은 답을 붙여넣습니다'), h('div', { style: { 'margin-top': '8px' } }, answer), err)),
        meta && meta.n > 1 ? U.notice('', 'info', `묶음이 ${meta.n}개라서 이 과정이 ${meta.n}번 반복됩니다. 한 번에 보내는 학생 수를 이미 크게 묶어 두었습니다.`) : null,
      ],
      foot: [U.btn('멈추기', { icon: 'stop', onClick: () => m.close() }), h('span', { class: 'grow' }), done],
      onClose: () => finish(reject, aborted()),
    });
    if (signal) signal.addEventListener('abort', onAbort);
    copy(true);
  });

  // ── 연결 화면(보기·창 공통) ────────────────────────────────────────────
  U.aiPanel = (opts) => {
    const o = opts || {};
    const rootEl = h('div', { class: 'stack lg ai-panel' });

    const route = (title, badge, ...kids) => h('div', { class: 'route' }, h('div', { class: 'route-head' }, h('b', null, title), badge || null), kids);
    const nowTag = (pid) => (A.cfg.provider === pid && A.connected() ? (A.trouble(pid) ? U.tag('확인 필요', 'warn') : U.tag('사용 중', 'good')) : pid !== 'relay' && connectedFor(pid) ? U.tag('연결됨') : null);
    const useBtn = (pid, label) => (connectedFor(pid) && A.cfg.provider !== pid
      ? U.btn(label || '이 연결 쓰기', { small: true, onClick: () => { A.use(pid); U.toast(`${short(A.provider(pid))} 연결을 쓰도록 했습니다.`); paint(); } })
      : null);
    const forgetBtn = (pid) => (A.keyOf(pid) || (A.cfg.models && A.cfg.models[pid]) ? U.btn('키 지우기', { small: true, kind: 'plain', onClick: () => { A.forget(pid); U.toast('저장된 연결 정보를 지웠습니다.'); paint(); } }) : null);
    const card = (p, title, sub, tag, ...routes) => h('section', { class: 'card ai-card' },
      h('div', { class: 'card-head' }, S.tile(p.icon, p.tone, 38), h('div', { class: 'grow' }, h('h2', null, title), h('p', null, sub)), tag || null),
      h('div', { class: 'routes' }, routes));

    // 모델 고르기
    const modelPicker = (pid) => {
      const all = (A.cfg.models && A.cfg.models[pid]) || [];
      const list = pid === 'openrouter' && A.cfg.freeOnly ? all.filter((m) => m.free) : all;
      const cur = A.modelFor(pid);
      const manual = h('input', { class: 'inp', placeholder: '모델 이름을 직접 입력', value: cur, 'aria-label': '모델 이름', onChange: () => { const v = manual.value.trim(); if (v) { A.setModel(pid, v); paintBar(); } } });
      if (!list.length) return U.field('모델', manual);
      const best = pid === 'openai' ? A.pickModel(pid, list) : '';
      const note = (m) => [A.modelNote(pid, m.id), m.id === best ? '권장' : ''].filter(Boolean).map((x) => ' · ' + x).join('');
      const label = (m) => (m.free && pid !== 'openrouter' ? '무료 · ' : '') + (m.name && m.name !== m.id ? `${m.name} · ${m.id}` : m.id) + note(m);
      const sel = h('select', { class: 'inp', 'aria-label': '모델', onChange: () => {
        if (sel.value === '__manual') { manual.hidden = false; manual.focus(); return; }
        manual.hidden = true;
        A.setModel(pid, sel.value);
        paint(); // 모델을 바꾸면 지난 확인 결과(문제 안내)는 치운다
      } }, list.slice(0, 150).map((m) => h('option', { value: m.id, selected: m.id === cur }, label(m))), h('option', { value: '__manual' }, '직접 입력'));
      if (cur && !list.some((m) => m.id === cur)) { sel.value = '__manual'; manual.hidden = false; } else manual.hidden = true;
      return U.field('모델', h('div', { class: 'col', style: { gap: '6px' } }, sel, manual),
        pid === 'openai' ? '처음에는 "권장" 모델이면 충분합니다. 생각(추론) 단계는 가장 낮게 맞춰 빠르고 싸게 씁니다. 모델을 바꾼 뒤에는 위쪽 "연결 확인"으로 글이 오는지 확인해 주세요.' : undefined);
    };

    // API 키 길: 키 받는 곳 링크 + 붙여넣기 + 연결
    const keyRoute = (pid, o2) => {
      const p = A.provider(pid);
      const opt = o2 || {};
      const errEl = h('div');
      const key = h('input', { class: 'inp', type: 'password', value: A.keyOf(pid), placeholder: '키를 붙여넣으세요', autocomplete: 'off', spellcheck: false, 'aria-label': `${short(p)} 키` });
      const btn = U.btn(A.keyOf(pid) ? '다시 연결' : '연결', { kind: 'primary', onClick: async () => {
        S.clear(errEl);
        const v = key.value.trim();
        if (!v) { errEl.appendChild(U.notice('warn', 'alert', '키를 붙여넣어 주세요.')); return; }
        btn.disabled = true;
        try {
          const r = await A.connectKey(pid, v);
          if (!r.model) { errEl.appendChild(U.notice('warn', 'alert', '쓸 수 있는 모델을 찾지 못했습니다. 모델 이름을 직접 입력해 주세요.')); btn.disabled = false; paint(); return; }
          // 키가 맞아도 크레딧이 없거나 모델이 막혀 있으면 글을 받지 못한다. 짧은 글을 실제로 받아 본다
          btn.textContent = '글을 받아 보는 중…';
          const t = await A.verify();
          if (t.ok) U.toast(`${short(p)}에 연결했습니다. 응답까지 ${(t.ms / 1000).toFixed(1)}초`);
          paint();
          if (!t.ok) { const el = rootEl.querySelector(`.route[data-pid="${pid}"] .trouble`); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        } catch (e) {
          btn.disabled = false;
          btn.textContent = A.keyOf(pid) ? '다시 연결' : '연결';
          errEl.appendChild(e.hint ? U.notice('warn', 'alert', U.trouble(e)) : U.notice('warn', 'alert', e.message + (e.detail ? ` (${e.detail})` : '')));
        }
      } });
      key.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
      const bad = A.cfg.provider === pid ? A.trouble(pid) : null;
      const el = route(opt.title || 'API 키로 연결', nowTag(pid),
        h('p', null, opt.desc || p.desc),
        h('div', { class: 'acts' }, U.link('API 키 받기', p.keyUrl, { kind: 'soft' }), h('span', { class: 'tiny muted' }, '로그인하면 키 만드는 화면이 열립니다. 만든 키를 복사해 아래에 붙여넣으세요.')),
        h('div', { class: 'row', style: { 'flex-wrap': 'nowrap' } }, h('div', { class: 'grow' }, key), btn),
        errEl,
        bad ? U.notice('warn', 'alert', U.trouble(bad)) : null,
        A.keyOf(pid) ? modelPicker(pid) : null,
        h('div', { class: 'acts' }, useBtn(pid), forgetBtn(pid)),
        h('p', { class: 'tiny muted' }, '키는 이 브라우저에만 저장되고, 이 도구는 키를 서버로 보내지 않습니다.'));
      el.dataset.pid = pid;
      return el;
    };

    // 내 채팅창에 붙여넣기 길(ChatGPT·Gemini·Claude 공통)
    const relayRoute = (service, title) => {
      const svc = A.RELAY[service];
      const on = A.cfg.provider === 'relay' && A.cfg.relayTo === service;
      return route(title || `내 ${svc.name} 창에 붙여넣기`, on ? U.tag('사용 중', 'good') : null,
        h('p', null, `내 계정으로 로그인한 ${svc.name} 창을 거치는 방식입니다. 초안을 만들 때 안내 창이 열리면 글을 복사해 ${svc.name}에 붙여넣고, 받은 답을 다시 붙여넣기만 하면 됩니다. 키도 추가 요금도 없이 내 구독·무료 한도로 쓰입니다.`),
        h('div', { class: 'acts' }, U.link(`${svc.name} 열기`, svc.url, { kind: 'soft' }),
          U.btn(on ? '사용 중' : '이 방식으로 쓰기', { kind: on ? '' : 'primary', disabled: on, onClick: () => { A.cfg.relayTo = service; A.use('relay'); U.toast(`내 ${svc.name} 창에 붙여넣는 방식으로 쓰도록 했습니다.`); paint(); } })));
    };

    // ── Gemini ────────────────────────────────────────────────────────
    const geminiCard = (sb) => {
      const p = A.provider('gemini');
      const level = store.state.meta.school;
      const L = S.rules.level(level);
      const canvasUrl = `${S.base || ''}gemini-canvas-${level}.html`;
      const liteUrl = `${S.base || ''}gemini-canvas-lite-${level}.html`;
      const fetchText = async (url) => {
        const res = await root.fetch(url);
        if (!res.ok) throw new Error('not found');
        return res.text();
      };
      // 긴 코드를 주면 Gemini가 통째로 다시 쓰다가 멈춘다. 사이트에서 본체를 불러오는 짧은 코드와 "그대로 실행" 부탁을 함께 복사한다
      const ASK = '아래 HTML 코드를 한 글자도 바꾸지 말고 그대로 캔버스에 넣어 미리보기로 실행해 줘. 설명이나 수정은 필요 없어.';
      const copyBtn = U.btn(`캔버스용 코드 복사 (${L.short})`, { kind: 'primary', icon: 'copy', onClick: async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          const text = await fetchText(liteUrl);
          const ok = await S.copy(ASK + '\n\n```html\n' + text.trim() + '\n```\n');
          U.toast(ok ? '복사했습니다. Gemini에서 캔버스를 켜고 채팅창에 그대로 붙여넣어 보내세요.' : '복사하지 못했습니다. 아래 "전체 코드 파일"을 써 보세요.', ok ? '' : 'bad');
        } catch (err) { U.toast('코드를 불러오지 못했습니다. 웹사이트 주소로 연 화면에서 눌러 주세요.', 'bad'); }
        b.disabled = false;
      } });
      const saveBtn = U.btn('전체 코드 파일', { kind: 'plain', small: true, icon: 'download', onClick: async () => {
        try { const text = await fetchText(canvasUrl); const r = await S.save(`생기부초안스튜디오-gemini-캔버스-${L.short}.html`, text, 'text/html;charset=utf-8'); if (!r.ok) U.toast('파일을 저장하지 못했습니다.', 'bad'); } catch (err) { U.toast('코드를 불러오지 못했습니다.', 'bad'); }
      } });
      const canvasRoute = S.env.canvas
        ? route('Gemini 캔버스 안에서 실행 중', U.tag('사용 중', 'good'), h('p', null, '지금 Gemini 캔버스에서 열려 있습니다. 내 Google 계정으로 로그인한 상태이고, AI 연결은 캔버스가 대신 해 줍니다. 모델 이름은 되는 것으로 자동으로 맞춥니다.'))
        : route('내 Gemini 캔버스로 가져가서 쓰기', null,
          h('p', null, '짧은 코드 한 번만 붙여넣으면 내 Gemini 캔버스에서 이 도구가 열립니다. 내 Google 계정으로 로그인한 채 쓰고, AI 연결도 캔버스가 대신 해 줍니다.'),
          h('div', { class: 'acts' }, copyBtn, U.link('Gemini 열기', A.RELAY.gemini.url, { kind: 'soft' }), saveBtn),
          h('ol', { class: 'steps small', style: { 'margin-top': '8px' } },
            h('li', null, h('b', null, '캔버스용 코드 복사'), '를 누릅니다(부탁 문장과 짧은 코드가 함께 복사됩니다).'),
            h('li', null, '"Gemini 열기"로 들어가 입력창의 도구에서 ', h('b', null, '캔버스(Canvas)'), '를 켭니다.'),
            h('li', null, '채팅창에 ', h('b', null, '그대로 붙여넣고 보내면'), ' 몇 초 뒤 미리보기에 도구가 열립니다.')),
          h('p', { class: 'tiny muted' }, '예전처럼 긴 코드 전체를 붙여넣으면 Gemini가 코드를 다시 쓰느라 멈출 수 있어 짧은 코드로 바꿨습니다. 짧은 코드는 본체를 이 사이트에서 불러옵니다. 캔버스가 AI를 대신 불러 주는 방식은 공식 문서에 없는 기능이라 바뀌거나 막힐 수 있습니다. 그럴 때는 API 키나 붙여넣기 방식을 쓰세요.'));
      return card(p, 'Google Gemini', sb ? '캔버스 안에서 내 계정으로 씁니다.' : '내 캔버스로 가져가거나, API 키로 연결합니다.', nowTag('gemini'),
        canvasRoute, sb ? null : keyRoute('gemini', { title: 'API 키로 연결', desc: 'Google AI Studio에서 키를 만들어 붙여넣습니다. 무료 한도가 있으며, 한도는 분당·하루당으로 나뉩니다.' }),
        sb ? null : relayRoute('gemini', '또는 내 Gemini 창에 붙여넣기'));
    };

    // ── Claude ────────────────────────────────────────────────────────
    const claudeCard = (sb) => {
      const p = A.provider('claude');
      const artifactRoute = S.env.artifact
        ? route('이 Claude 아티팩트에서 바로 쓰기', nowTag('claude'),
          h('p', null, '지금 보고 있는 Claude 계정으로 바로 씁니다. 처음 쓸 때 허용할지 묻고, 사용량은 내 계정에서 차감됩니다.'),
          h('div', { class: 'acts' }, U.btn(A.cfg.provider === 'claude' ? '사용 중' : '이 계정의 Claude 쓰기', { kind: 'primary', disabled: A.cfg.provider === 'claude', onClick: () => { A.use('claude'); U.toast('Claude를 쓰도록 했습니다.'); paint(); } })))
        : route('내 Claude 계정에서 쓰기 (아티팩트)', null,
          h('p', null, '이 도구를 Claude 아티팩트로도 올려 두었습니다. Claude에 로그인한 뒤 아티팩트를 열어 ', h('b', null, '사용자 지정(Customize)'), '으로 내 계정에 복제하면, 내 Claude 한도로 바로 쓰고 AI 연결은 따로 필요 없습니다.'),
          h('div', { class: 'acts' }, U.link('Claude 로그인', A.provider('anthropic').loginUrl, { kind: 'soft' }), U.link('아티팩트 열기', A.CLAUDE_ARTIFACT, { kind: 'primary' })),
          h('p', { class: 'tiny muted' }, '링크가 열리지 않으면 공유가 꺼져 있는 것입니다. 만든 사람에게 "링크가 있는 모든 사용자"로 공유해 달라고 요청하세요.'));
      return card(p, 'Claude', sb ? '이 아티팩트에서 내 계정으로 씁니다.' : '내 계정의 아티팩트로 쓰거나, API 키로 연결합니다.', sb ? nowTag('claude') : nowTag('anthropic'),
        artifactRoute, sb ? null : keyRoute('anthropic', { title: 'API 키로 연결', desc: 'Claude API 키로 연결합니다. 쓴 만큼 결제되며 Claude 구독과는 별개입니다.' }),
        sb ? null : relayRoute('claude', '또는 내 Claude 창에 붙여넣기'));
    };

    // ── ChatGPT ───────────────────────────────────────────────────────
    const chatgptCard = () => card(A.provider('openai'), 'ChatGPT', '내 ChatGPT 로그인으로 쓰거나, API 키로 연결합니다.', nowTag('openai') || (A.cfg.provider === 'relay' && A.cfg.relayTo === 'chatgpt' ? U.tag('사용 중', 'good') : null),
      relayRoute('chatgpt', '내 ChatGPT 로그인으로 쓰기 (붙여넣기)'),
      keyRoute('openai', { title: 'API 키로 연결', desc: 'OpenAI API 키로 연결합니다. 쓴 만큼 결제되며 ChatGPT 구독과는 별개입니다.' }));

    // ── OpenCode ──────────────────────────────────────────────────────
    const opencodeCard = () => {
      const p = A.provider('opencode');
      const errEl = h('div');
      const pw = h('input', { class: 'inp', type: 'password', value: A.cfg.opencode.password || '', placeholder: '걸어 두지 않았다면 비워 둡니다', autocomplete: 'off', 'aria-label': 'OpenCode 비밀번호', onChange: () => { A.cfg.opencode.password = pw.value; A.saveCfg(); } });
      const base = h('input', { class: 'inp', value: A.cfg.opencode.base || A.OPENCODE_BASE, 'aria-label': 'OpenCode 주소', onChange: () => { A.cfg.opencode.base = base.value.trim() || A.OPENCODE_BASE; A.saveCfg(); } });
      const more = h('details', { class: 'small' }, h('summary', { style: { cursor: 'pointer' } }, '비밀번호·주소 바꾸기'),
        h('div', { class: 'stack', style: { gap: '10px', 'margin-top': '8px' } }, U.field('주소', base), U.field('비밀번호(선택)', pw, 'OPENCODE_SERVER_PASSWORD를 설정해 켰다면 넣습니다.')));
      const connect = U.btn(connectedFor('opencode') ? '다시 확인' : '연결 확인', { kind: 'primary', icon: 'refresh', onClick: async () => {
        S.clear(errEl);
        connect.disabled = true;
        try {
          const info = await A.connectOpencode();
          U.toast(`OpenCode에 연결했습니다. 모델 ${info.models.length}개${info.version ? ' · v' + info.version : ''}`);
          paint();
        } catch (e) {
          connect.disabled = false;
          errEl.appendChild(U.notice('warn', 'alert', e.message));
          if (e.needPassword) more.open = true;
        }
      } });
      const cmd = A.opencodeCommand();
      const free = A.provider('opencode').free && modelFree('opencode');
      return card(p, 'OpenCode · 무료 모델', '내 컴퓨터에서 OpenCode를 켜 두면 무료 모델을 바로 씁니다.', nowTag('opencode'),
        route('내 컴퓨터의 OpenCode로 연결', free ? U.tag('무료 모델', 'good') : null,
          h('ol', { class: 'steps' },
            h('li', null, 'OpenCode를 설치합니다. ', h('a', { href: p.keyUrl, target: '_blank', rel: 'noopener noreferrer' }, '내려받기'), ' (또는 ', h('code', null, 'npm i -g opencode-ai'), ')'),
            h('li', null, '터미널(윈도우는 PowerShell)에 아래 한 줄을 붙여넣고 창을 켜 둡니다.',
              h('div', { class: 'cmd' }, h('code', null, cmd), U.btn('복사', { small: true, icon: 'copy', onClick: async () => { U.toast((await S.copy(cmd)) ? '복사했습니다.' : '복사하지 못했습니다.'); } }))),
            h('li', null, '아래 "연결 확인"을 누르면 쓸 수 있는 모델이 나타납니다. 무료 모델이 먼저 보입니다.')),
          h('div', { class: 'acts' }, connect, useBtn('opencode'), forgetBtn('opencode')),
          errEl,
          connectedFor('opencode') ? modelPicker('opencode') : null,
          more,
          h('p', { class: 'tiny muted' }, '무료 모델은 운영 사정에 따라 바뀌거나 한도가 있습니다. 한도에 걸리면 아래 "이어 쓰기"로 다른 연결에 넘길 수 있습니다. Chrome·Edge에서 "로컬 네트워크 접근" 허용 창이 뜨면 허용하세요(Safari는 막혀 있어 쓸 수 없습니다).')),
        U.notice('info', 'shield', h('b', null, '내 컴퓨터는 안전합니다. '), 'OpenCode는 원래 파일을 읽고 명령을 실행할 수 있는 도구입니다. 이 도구는 글만 보내고, 보낼 때마다 그런 도구를 모두 끈 채로 요청합니다.'));
    };

    // ── OpenRouter · 직접 입력 ─────────────────────────────────────────
    const openrouterCard = () => {
      const p = A.provider('openrouter');
      const free = h('label', { class: 'check', style: { padding: '6px 0' } }, h('input', { type: 'checkbox', checked: A.cfg.freeOnly, onChange: (e) => {
        A.cfg.freeOnly = e.target.checked;
        if (A.cfg.provider === 'openrouter') A.cfg.model = A.pickModel('openrouter', A.cfg.models.openrouter || [], A.cfg.freeOnly) || A.cfg.model;
        A.saveCfg();
        paint();
      } }), h('span', null, h('b', null, '무료 모델만 쓰기'), h('span', { class: 'muted' }, ' · 요금이 나가지 않습니다. 하루 사용 횟수에 한도가 있습니다.')));
      const info = h('div', { class: 'tiny muted' });
      if (A.keyOf('openrouter')) {
        A.openrouterInfo().then((d) => {
          const f = d && d.free_model_daily_requests;
          if (f && typeof f.remaining === 'number') info.textContent = `오늘 무료 요청 ${f.remaining}회 남음 (하루 ${f.limit}회)`;
        }).catch(() => {});
      }
      const oauth = A.canOAuth() && !A.keyOf('openrouter')
        ? route('브라우저로 연결', null,
          h('p', null, 'OpenRouter 화면으로 이동해 가입하거나 로그인한 뒤 허용을 누르면 이 화면으로 돌아옵니다. 키를 복사할 필요가 없습니다.'),
          h('div', { class: 'acts' }, U.btn('브라우저로 연결', { kind: 'primary', icon: 'link', onClick: () => A.openrouterStart().catch(U.fail) })))
        : null;
      return card(p, 'OpenRouter', '가입만 하면 무료 모델을 쓸 수 있습니다.', nowTag('openrouter'),
        oauth, route('무료 모델 설정', null, free, A.keyOf('openrouter') ? modelPicker('openrouter') : null, info),
        keyRoute('openrouter', { title: 'API 키로 연결', desc: '키를 직접 붙여넣어 연결합니다.' }));
    };
    const customCard = () => {
      const p = A.provider('custom');
      const errEl = h('div');
      const base = h('input', { class: 'inp', value: A.cfg.custom.base || '', placeholder: 'http://localhost:11434/v1', 'aria-label': '주소', onChange: () => { A.cfg.custom.base = base.value.trim(); A.saveCfg(); } });
      const model = h('input', { class: 'inp', value: A.cfg.custom.model || '', placeholder: '예: gemma3', 'aria-label': '모델 이름', onChange: () => { A.cfg.custom.model = model.value.trim(); A.saveCfg(); } });
      const key = h('input', { class: 'inp', type: 'password', value: A.keyOf('custom'), placeholder: '없으면 비워 둡니다', autocomplete: 'off', 'aria-label': '키' });
      const btn = U.btn('연결', { kind: 'primary', onClick: async () => {
        S.clear(errEl);
        A.cfg.custom.base = base.value.trim();
        A.cfg.custom.model = model.value.trim();
        btn.disabled = true;
        try {
          const r = await A.connectKey('custom', key.value.trim());
          if (!r.model) { errEl.appendChild(U.notice('warn', 'alert', '쓸 수 있는 모델을 찾지 못했습니다. 모델 이름을 직접 입력해 주세요.')); btn.disabled = false; } else U.toast('연결했습니다.');
          paint();
        } catch (e) { btn.disabled = false; errEl.appendChild(U.notice('warn', 'alert', e.message + (e.detail ? ` (${e.detail})` : ''))); }
      } });
      return card(p, '직접 입력', p.desc, nowTag('custom'), route('OpenAI 호환 주소', null,
        U.field('주소', base, '내 컴퓨터에서 돌리는 Ollama·LM Studio를 쓰면 평가 자료가 컴퓨터 밖으로 나가지 않습니다.'), U.field('모델 이름', model), U.field('키(선택)', key), errEl, h('div', { class: 'acts' }, btn, useBtn('custom'))));
    };

    // ── 한도에 걸리면 이어 쓰기 ─────────────────────────────────────────
    const chainCard = () => {
      const order = A.chainRoutes().filter((id) => id !== 'relay' && id !== 'claude');
      const rows = A.CHAIN_ORDER.map((id) => {
        const p = A.provider(id);
        const cur = id === A.cfg.provider;
        const ok = cur ? A.connected() : connectedFor(id);
        const enabled = cur || (id in (A.cfg.chainOn || {}) ? !!A.cfg.chainOn[id] : A.CHAIN_DEFAULT.includes(id));
        const paid = id === 'anthropic' || id === 'openai';
        const isFree = id === 'openrouter' ? A.cfg.freeOnly : id === 'opencode' ? modelFree(id) : id === 'gemini';
        return h('label', { class: 'check chain-row' + (ok ? '' : ' off') },
          h('input', { type: 'checkbox', checked: enabled && ok, disabled: !ok || cur, onChange: (e) => { A.cfg.chainOn[id] = e.target.checked; A.saveCfg(); paint(); } }),
          h('span', { class: 'grow' }, h('b', null, short(p)), h('span', { class: 'muted' }, ok ? ` · ${String(A.modelFor(id)).replace(/^opencode\//, '')}` : ' · 연결 안 됨')),
          cur && ok ? U.tag('지금 연결', 'accent') : null, ok && paid ? U.tag('요금 발생', 'warn') : ok && isFree ? U.tag('무료 한도', 'good') : null);
      });
      const names = order.map((id) => short(A.provider(id)));
      return h('section', { class: 'card' },
        h('div', { class: 'card-head' }, S.tile('layers', 'indigo', 38), h('div', { class: 'grow' }, h('h2', null, '한도에 걸리면 이어 쓰기'), h('p', null, '연결해 둔 서비스의 무료 한도와 내 키를 차례로 씁니다.')),
          U.switch(!!A.cfg.chain, (v) => { A.cfg.chain = v; A.saveCfg(); paint(); }, '한도에 걸리면 이어 쓰기')),
        h('p', { class: 'small muted', style: { 'margin-bottom': '12px' } }, '한 곳이 한도에 걸리면 같은 작업을 다음 연결로 이어서 합니다. 내가 연결한 것만 쓰며, 새 계정을 만들거나 한도를 피해 가지 않습니다. 요금이 나가는 연결은 직접 체크한 경우에만 씁니다.'),
        A.cfg.chain
          ? h('div', { class: 'stack', style: { gap: '10px' } }, h('div', { class: 'chain-order' }, names.length > 1 ? `쓰는 순서: ${names.join(' → ')}` : '연결을 하나 더 해 두면 이어 쓰기가 작동합니다.'), h('div', { class: 'chain-list' }, rows))
          : h('div', { class: 'tiny muted' }, '꺼져 있습니다. 켜면 연결 목록과 순서가 나타납니다.'));
    };

    // ── 위쪽 상태 ───────────────────────────────────────────────────────
    const statusBar = () => {
      const on = A.connected();
      const bad = on ? A.trouble() : null;
      const next = o.next ? o.next() : null;
      const nextBtn = next ? U.btn(on ? `다음: ${next.name}` : `AI 없이 다음: ${next.name}`, { kind: on && !bad ? 'primary' : 'soft', icon: 'chevron', onClick: () => { store.state.meta.aiAsked = true; store.touch(); S.app.go(next.id); } }) : null;
      if (on) {
        // 글을 실제로 받아 본다. 문제가 있으면 잠깐 뜨는 알림이 아니라 이 자리에 까닭과 할 일을 남긴다
        const checkBtn = A.cfg.provider === 'relay' ? null : U.btn(bad ? '다시 확인' : '연결 확인', { small: true, kind: bad ? 'primary' : '', onClick: async (e) => {
          const b = e.currentTarget;
          b.disabled = true;
          b.textContent = '확인 중…';
          let r = null;
          try { r = await A.verify(); } catch (err) { r = null; }
          if (r && r.ok) U.toast(`잘 연결되었습니다. 응답까지 ${(r.ms / 1000).toFixed(1)}초`);
          paint();
        } });
        if (bad) {
          return h('div', { class: 'notice warn ai-status' }, S.icon('alert', 17),
            h('div', { class: 'grow' }, h('div', { class: 'small' }, A.label()), U.trouble(bad), h('div', { class: 'row tight' }, checkBtn, nextBtn)));
        }
        return h('div', { class: 'notice info ai-status' }, S.icon('check', 17), h('div', { class: 'grow' }, h('b', null, '연결됨 · '), A.label()),
          h('div', { class: 'row tight' }, checkBtn, nextBtn));
      }
      return h('div', { class: 'notice ai-status' + (o.message ? ' warn' : ' info') }, S.icon(o.message ? 'alert' : 'info', 17),
        h('div', { class: 'grow' }, o.message ? o.message : h('span', null, h('b', null, 'AI는 선택입니다. '), '연결하지 않아도 기준 문장으로 초안이 만들어지고, 연결하면 학생마다 다른 문장으로 다듬어 줍니다.')), nextBtn);
    };
    const barHost = h('div');
    const paintBar = () => { S.clear(barHost); barHost.appendChild(statusBar()); };

    const notes = () => [
      U.notice('warn', 'shield', h('b', null, '개인정보와 학교 지침을 먼저 확인하세요. '), '학생 이름과 번호는 AI로 보내지 않고, 보내기 전에 전화번호·메일·학교 이름을 한 번 더 걸러 냅니다. 무료 키는 보낸 글이 서비스 개선(학습)에 쓰일 수 있어 유료 키나 내 컴퓨터의 모델을 권합니다. 일부 시·도교육청은 생활기록부 작성에 생성형 AI 사용을 제한하니 소속 교육청 지침을 따르세요. AI가 다듬은 글은 초안이며, 관찰한 사실과 대조해 고친 뒤 옮깁니다.'),
      h('details', { class: 'small muted' }, h('summary', { style: { cursor: 'pointer' } }, 'ChatGPT·Claude·Gemini 구독 계정으로는 웹사이트에서 바로 연결할 수 없나요?'),
        h('p', { style: { 'margin-top': '8px' } }, 'ChatGPT 구독 로그인은 내 컴퓨터에서 실행하는 프로그램에만 허용되고, Claude 구독 로그인은 다른 서비스에 붙이는 것이 허용되지 않으며, Gemini는 구독 로그인 방식이 없습니다. PC에 설치하는 프로그램은 내 컴퓨터의 로그인을 쓸 수 있지만 웹사이트는 그럴 수 없습니다. 그래서 이 도구는 ① 내 계정의 채팅창·캔버스·아티팩트로 가져가서 쓰는 길과 ② 서비스별 API 키로 연결하는 길을 나란히 제공합니다.')),
      h('div', { class: 'row between' },
        h('label', { class: 'row tight small muted' }, h('input', { type: 'checkbox', checked: A.cfg.remember, onChange: (e) => { A.cfg.remember = e.target.checked; A.saveCfg(); } }), '연결 정보를 이 브라우저에 기억하기 (함께 쓰는 컴퓨터에서는 끄세요)'),
        U.btn('저장된 연결 정보 모두 지우기', { small: true, kind: 'plain', onClick: async () => { if (await U.confirm('연결 정보를 모두 지울까요?', '이 브라우저에 저장된 키와 연결 설정이 지워집니다. 평가 자료는 지워지지 않습니다.', '모두 지우기', true)) { A.disconnect(); U.toast('지웠습니다.'); paint(); } } })),
    ];

    const sandboxCards = () => {
      const relayCard = () => {
        const seg = U.seg(Object.keys(A.RELAY).map((k) => ({ value: k, label: A.RELAY[k].name })), A.cfg.relayTo, (v) => { A.cfg.relayTo = v; A.saveCfg(); paint(); }, '붙여넣을 채팅창');
        return card(A.provider('relay'), '내 채팅창에 붙여넣기', '어디서든 쓸 수 있는 방식입니다.', A.cfg.provider === 'relay' ? U.tag('사용 중', 'good') : null,
          route('붙여넣을 곳', null, seg), relayRoute(A.cfg.relayTo));
      };
      const web = h('div', { class: 'notice' }, S.icon('globe', 17), h('div', { class: 'grow' }, S.env.artifact
        ? h('span', null, h('b', null, '지금 Claude 아티팩트 안에서 열려 있습니다. '), '이 화면에서는 보고 있는 Claude 계정으로 바로 쓰거나 붙여넣기 방식을 쓸 수 있습니다. OpenCode·API 키 같은 연결은 웹사이트 주소로 열었을 때 쓸 수 있습니다.')
        : h('span', null, h('b', null, '지금 Gemini 캔버스 안에서 열려 있습니다. '), '이 화면에서는 캔버스가 대신 해 주는 Gemini 연결이나 붙여넣기 방식을 쓸 수 있습니다. 다른 연결은 웹사이트 주소로 열었을 때 쓸 수 있습니다.')));
      return [web, h('div', { class: 'ai-grid' }, S.env.artifact ? claudeCard(true) : geminiCard(true), relayCard())];
    };
    const normalCards = () => [
      h('div', { class: 'ai-grid' }, geminiCard(false), claudeCard(false), chatgptCard(), opencodeCard()),
      h('div', { class: 'ai-grid' }, openrouterCard(), customCard()),
      chainCard(),
    ];

    const paint = () => {
      paintBar();
      S.clear(rootEl);
      S.add(rootEl, barHost, sandboxed() ? sandboxCards() : normalCards(), notes());
    };
    rootEl.paint = paint;
    paint();
    return rootEl;
  };

  // 어디서든 여는 창
  U.aiModal = (message) => {
    const panel = U.aiPanel({ message });
    const m = U.modal({
      title: 'AI 연결', wide: true, icon: 'wand', tone: 'purple', lead: 'AI는 초안을 다듬는 데만 씁니다. 서비스마다 내 계정으로 쓰는 길과 API 키 링크가 있습니다.',
      body: [panel], foot: [h('span', { class: 'grow' }), U.btn('닫기', { kind: 'primary', onClick: () => m.close() })], onClose: () => S.app.refresh(),
    });
    return m;
  };

  // 평가를 시작하기 전에 거치는 화면
  S.views.ai = {
    head: () => ({ eyebrow: '평가를 시작하기 전에', title: 'AI 연결', lead: '쓰는 서비스를 고르세요. 내 계정으로 쓰는 길과 API 키를 받는 곳이 함께 있습니다. 건너뛰어도 됩니다.' }),
    render(el) {
      const ids = U.views();
      const next = ids[ids.findIndex((v) => v.id === 'ai') + 1] || null;
      S.add(el, U.aiPanel({ next: () => next }));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
