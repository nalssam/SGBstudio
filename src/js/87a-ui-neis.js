/* 내보내기: 나이스에 자동으로 넣기(AutoHotkey 키보드 매크로 만들기) */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const N = S.neis;

  const STATE = {
    p: ['p', '붙여 넣습니다'],
    blank: ['b', '초안이 없어 칸만 건너뜁니다'],
    flag: ['f', '기재 유의 표현이 있어 칸만 건너뜁니다'],
    over: ['o', '글자 수가 넘어 칸만 건너뜁니다'],
    manual: ['m', '전출 등으로 표시: 줄은 있고 입력하지 않습니다'],
    gone: ['g', '나이스 목록에 줄이 없는 번호입니다'],
  };

  U.neisCard = (table, helpers) => {
    if (!table.cols.length) return null;
    const st = store.state;
    const box = h('section', { class: 'card neis-card' });
    const set = (patch) => { Object.assign(st.neis, patch); store.touch(); paint(); };
    const filledOf = (i) => table.rows.filter((r) => r.cells[i] && r.cells[i].has).length;
    const colIndex = () => {
      const i = table.cols.findIndex((c) => c.id === st.neis.col);
      if (i >= 0) return i;
      const j = table.cols.findIndex((c, k) => filledOf(k) > 0);
      return j >= 0 ? j : 0;
    };
    const check = (label, hint, on, onChange) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on, onChange: (e) => onChange(e.target.checked) }), h('span', null, h('b', null, label), hint ? h('span', { class: 'muted' }, ' · ' + hint) : null));
    const saved = (res, what) => U.toast(res.ok ? `${what} 저장했습니다.` : res.declined ? '저장을 취소했습니다.' : '이 화면에서는 파일을 저장할 수 없습니다. "스크립트 복사"를 이용해 주세요.', res.ok || res.declined ? '' : 'bad');
    // 번호를 누를 때마다: 입력 → 전출 등(줄은 있고 건너뜀) → 목록에 줄 없음 → 입력
    const cycle = (no) => {
      const c = N.normalize(st.neis);
      const inSkip = c.skip.includes(no);
      const inGone = c.gone.includes(no);
      const skip = c.skip.filter((n) => n !== no);
      const gone = c.gone.filter((n) => n !== no);
      if (!inSkip && !inGone) skip.push(no); else if (inSkip) gone.push(no);
      set({ skip, gone });
    };

    let ahkOpen = false; // 다시 그려도 펼친 상태를 지킨다
    function paint() {
      S.clear(box);
      const ci = colIndex();
      const cfg = N.normalize(st.neis);
      const plan = N.plan(table, ci, cfg, helpers);
      const meta = { klass: store.classLabel() };
      const c = plan.counts;
      const ready = c.paste > 0 && plan.fromIndex <= plan.items.length;
      const keysBad = cfg.next === 'custom' && !N.cleanKeys(st.neis.nextKeys);
      const editBad = !!String(st.neis.edit || '').trim() && !N.cleanKeys(st.neis.edit);
      const saveShown = ['ask', 'click', 'keys'].includes(st.neis.save) ? st.neis.save : 'ask'; // 저장 키를 아직 못 쓰는 동안에도 고른 값을 보여 준다
      const saveBad = saveShown === 'keys' && !N.cleanKeys(st.neis.saveKeys);

      const colSel = h('select', { class: 'inp', 'aria-label': '넣을 항목', onChange: (e) => set({ col: e.target.value }) },
        table.cols.map((col, i) => h('option', { value: col.id, selected: i === ci }, `${col.title} (초안 ${filledOf(i)}/${table.rows.length})`)));
      const from = h('input', { class: 'inp', type: 'number', min: 1, max: table.rows.length, value: cfg.from, 'aria-label': '시작 번호', onChange: (e) => set({ from: e.target.value }) });
      const nextSeg = U.seg([{ value: 'tab', label: 'Tab' }, { value: 'down', label: '↓' }, { value: 'enter', label: 'Enter' }, { value: 'custom', label: '직접 입력' }], cfg.next, (v) => set({ next: v }), '다음 칸으로 가는 키');
      const count = h('input', { class: 'inp', type: 'number', min: 1, max: 10, value: cfg.nextCount, 'aria-label': '이동 키를 누르는 횟수', style: { width: '76px' }, onChange: (e) => set({ nextCount: e.target.value }) });
      const custom = h('input', { class: 'inp', value: st.neis.nextKeys || '', placeholder: '{Tab}{Tab}{Down}', spellcheck: false, 'aria-label': '이동 키 직접 입력', onChange: (e) => set({ nextKeys: e.target.value }) });
      const edit = h('input', { class: 'inp', value: st.neis.edit || '', placeholder: '비워 둠 (예: {F2})', spellcheck: false, 'aria-label': '입력 전에 누를 키', onChange: (e) => set({ edit: e.target.value }) });
      const speed = h('select', { class: 'inp', 'aria-label': '입력 속도', onChange: (e) => set({ delay: e.target.value }) },
        N.SPEEDS.map((s) => h('option', { value: s.ms, selected: s.ms === cfg.delay }, `${s.label} (칸마다 ${(s.ms / 1000).toFixed(2).replace(/0$/, '')}초)`)),
        N.SPEEDS.some((s) => s.ms === cfg.delay) ? null : h('option', { value: cfg.delay, selected: true }, `${cfg.delay}ms`));
      const saveSeg = U.seg([{ value: 'ask', label: '직접 저장' }, { value: 'click', label: '저장 버튼 클릭' }, { value: 'keys', label: '저장 키' }], saveShown, (v) => set({ save: v }), '끝난 뒤');
      const saveKeys = h('input', { class: 'inp', value: st.neis.saveKeys || '', placeholder: '예: ^s', spellcheck: false, 'aria-label': '저장 키', onChange: (e) => set({ saveKeys: e.target.value }) });

      const chips = plan.items.map((it) => {
        const [cls, why] = it.act === 'p' ? STATE.p : STATE[it.why];
        return h('button', { type: 'button', class: 'nchip ' + cls, title: `${it.no}번 · ${why} (눌러서 전출 표시 바꾸기)`, 'aria-label': `${it.no}번 ${why}`, onClick: () => cycle(it.no) }, String(it.no));
      });
      const legend = h('div', { class: 'nlegend' },
        [['p', '붙여 넣음'], ['b', '초안 없음'], ['f', '유의 표현'], ['o', '글자 수 초과'], ['m', '전출 등(줄만 있음)'], ['g', '목록에 줄 없음']].map(([k, label]) => h('span', null, h('i', { class: 'nchip ' + k }), label)));

      const file = () => ({ name: N.fileName(meta, plan), text: N.script(plan, cfg, meta) });

      // 바로 넣기: 즐겨찾기 단추(처음 한 번 끌어다 놓기) + 나이스용 복사
      const mark = h('a', { class: 'neis-mark', href: N.bookmarklet(), title: '즐겨찾기 막대로 끌어다 놓으세요(누르지 마세요)', draggable: true, onClick: (e) => { e.preventDefault(); U.toast('누르지 말고, 즐겨찾기 막대로 끌어다 놓으세요.'); } }, S.icon('bolt', 15), '생기부→나이스');
      const direct = h('div', { class: 'neis-direct' },
        h('ol', { class: 'neis-steps' },
          h('li', null, h('b', null, '처음 한 번: '), '이 단추를 브라우저의 즐겨찾기 막대로 끌어다 놓습니다. ', mark,
            h('div', { class: 'tiny muted' }, `새 판(v${S.version})이 나오면 예전 단추를 지우고 다시 끌어다 놓습니다. 나이스에서 단추를 누르면 뜨는 창 위에 판 번호가 보입니다.`),
            h('div', { class: 'tiny muted' }, '즐겨찾기 막대가 안 보이면 Ctrl+Shift+B를 누릅니다. 끌기가 안 되면 ',
              h('button', { type: 'button', class: 'linkish', onClick: async () => U.toast((await S.copy(N.bookmarklet())) ? '복사했습니다. 즐겨찾기 막대에서 오른쪽 클릭 → 페이지 추가 → URL 칸에 붙여넣으세요.' : '복사하지 못했습니다.', 'good') }, '단추 주소를 복사'),
              '해 즐겨찾기 막대에서 오른쪽 클릭 → 페이지 추가 → URL 칸에 붙여넣습니다.')),
          h('li', null, h('b', null, '나이스에서 '), `${plan.col.title}의 입력 화면을 열고 [조회]를 눌러 학생 목록을 띄웁니다.`),
          h('li', null, h('b', null, '여기서 '), U.btn('나이스용 복사', { kind: 'primary', small: true, icon: 'copy', disabled: !c.paste, onClick: async () => U.toast((await S.copy(N.payload(plan, meta))) ? `${plan.col.title} ${c.paste}명의 글을 복사했습니다. 나이스에서 즐겨찾기 단추를 누르고 Ctrl+V 하세요.` : '복사하지 못했습니다.', 'good') }), ' 를 누릅니다.'),
          h('li', null, h('b', null, '나이스에서 즐겨찾기의 [생기부→나이스]를 누르고 '), '뜬 창에 Ctrl+V 합니다. 앞 3명만 넣어 보고 맞으면 [모두 넣기], 다 읽어 본 뒤 나이스의 [저장]을 직접 누릅니다.')),
        h('p', { class: 'tiny muted' }, '나이스 화면의 학생 번호를 읽어 그 줄의 칸에 넣으므로 줄이 밀리지 않습니다. 나이스 4세대처럼 칸을 눌러야 글상자가 생기는 표(행동특성및종합의견·학기말종합의견 등)는 줄마다 칸을 눌러 넣고 표를 내려 가므로, 넣는 동안 나이스 화면을 건드리지 마세요. 전출로 나이스 번호가 중간에 비어 사이트 번호와 엇갈리면, 창에서 “번호대로”와 “차례대로 당겨 넣기” 중 하나를 고르게 하고 그 학생 칸에 어느 글이 들어갈지 미리 보여 줍니다. 인터넷으로 아무것도 보내지 않고, 넣은 글을 저장하지도 않습니다. 학교 지침상 자동 입력이 제한되는지는 먼저 확인하세요. 안 들어가면 창의 [화면 구조 복사]를 눌러 보내 주세요.'));
      const actions = h('div', { class: 'row' },
        U.btn('스크립트 받기 (.ahk)', { kind: 'primary', icon: 'download', disabled: !ready || keysBad || editBad || saveBad, onClick: async () => { const f = file(); saved(await S.save(f.name, f.text, 'text/plain;charset=utf-8'), '스크립트를'); } }),
        U.btn('스크립트 복사', { icon: 'copy', disabled: !ready || keysBad || editBad || saveBad, onClick: async () => U.toast((await S.copy(file().text)) ? '복사했습니다. 메모장에 붙여넣어 .ahk 파일로 저장하세요(인코딩 UTF-8).' : '복사하지 못했습니다.') }),
        h('span', { class: 'tiny muted' }, ready ? `${plan.col.title} · ${plan.items[plan.fromIndex - 1].no}번부터 ${c.paste}칸에 넣습니다` : c.paste ? '시작 번호가 범위를 벗어났습니다' : '이 항목에는 넣을 초안이 없습니다'));

      S.add(box,
        h('div', { class: 'card-head' }, S.tile('bolt', 'teal', 34), h('div', { class: 'grow' }, h('h2', null, '나이스에 넣기'), h('p', null, '나이스 입력 화면에서 즐겨찾기 단추를 누르면 학생 번호에 맞춰 글이 들어갑니다. 프로그램을 설치하지 않습니다.'))),
        h('div', { class: 'stack' },
          h('div', { class: 'grid-2' },
            U.field('넣을 항목(나이스의 같은 화면)', colSel, '나이스에서 이 항목의 입력 화면을 열어 둡니다. 항목마다 따로 넣습니다.')),
          h('div', { class: 'field' }, h('label', null, '학생 번호 줄 맞추기'),
            h('div', { class: 'nchips' }, chips), legend,
            h('div', { class: 'tiny muted' }, '나이스 목록과 어긋나는 번호는 눌러서 바꿉니다. 한 번 누르면 “전출 등”(줄은 있고 입력만 건너뜀), 두 번 누르면 “목록에 줄 없음”(줄 자체가 없음), 세 번 누르면 원래대로입니다. 초안이 없는 칸은 저절로 건너뜁니다.'),
            h('div', { class: 'tiny' }, h('b', null, `붙여 넣기 ${c.paste}`), h('span', { class: 'muted' }, ` · 건너뜀 ${c.blank + c.manual + c.flag + c.over}(초안 없음 ${c.blank}, 전출 등 ${c.manual}, 유의 ${c.flag}, 초과 ${c.over}) · 목록에 줄 없음 ${c.gone}`))),
          h('div', { class: 'stack', style: { gap: '2px' } },
            check('기재 유의 표현이 든 칸은 건너뛰기', '점검 화면의 “기재할 수 없는 표현”에 걸린 칸', cfg.skipFlag, (v) => set({ skipFlag: v })),
            check('글자 수가 한도를 넘은 칸은 건너뛰기', '나이스에서 저장이 막힐 수 있습니다', cfg.skipOver, (v) => set({ skipOver: v }))),
          direct,
          h('details', { class: 'neis-ahk', open: ahkOpen, onToggle: (e) => { ahkOpen = e.target.open; } }, h('summary', null, h('b', null, '다른 방법: 키보드 매크로(AutoHotkey)'), h('span', { class: 'tiny muted' }, ' · 즐겨찾기 단추가 안 될 때 · 윈도우 프로그램 설치 필요')),
            h('div', { class: 'stack', style: { 'margin-top': '12px' } },
          U.notice('warn', 'shield', h('b', null, '먼저 확인하세요. '), '학교·교육청의 정보보안 지침에 따라 자동 입력 프로그램 사용이 제한될 수 있습니다. 이 스크립트는 나이스 화면을 읽거나 저장하지 않고, 붙여넣기(Ctrl+V)와 이동 키만 보냅니다. 인터넷에 접속하지 않고 AI도 거치지 않습니다. 넣은 글은 저장하기 전에 반드시 읽어 보세요.'),
          h('div', { class: 'grid-2' }, U.field('시작 번호', from, '이어서 할 때 바꿉니다. 번호 순서로 줄을 맞춥니다.')),
          h('div', { class: 'grid-2' },
            U.field('다음 학생 칸으로 가는 키', h('div', { class: 'row tight' }, nextSeg, cfg.next === 'custom' ? null : h('span', { class: 'row tight small muted' }, count, '번')), cfg.next === 'custom' ? null : '글을 붙인 뒤 누르는 키입니다. 칸마다 입력란이 여러 개면 횟수를 늘립니다.'),
            cfg.next === 'custom' ? U.field('이동 키(AutoHotkey 표기)', custom, keysBad ? '쓸 수 없는 키가 들어 있습니다. {Tab} {Down} {Enter} {Tab 2} +{Tab} 같은 이동 키만 쓸 수 있습니다.' : '예: {Tab}{Tab}{Down} · 이동·확정 키만 쓸 수 있습니다.') : U.field('입력 속도', speed, '일부 칸이 빠지면 느리게 합니다.')),
          cfg.next === 'custom' ? h('div', { class: 'grid-2' }, U.field('입력 속도', speed, '일부 칸이 빠지면 느리게 합니다.'), U.field('입력 전에 누를 키(선택)', edit, editBad ? '쓸 수 없는 키입니다.' : '칸을 눌러도 입력 상태가 안 될 때만 씁니다.')) : null,
          cfg.next !== 'custom' ? h('details', { class: 'small' }, h('summary', { style: { cursor: 'pointer' } }, '고급: 입력 전에 누를 키'), h('div', { style: { 'margin-top': '8px', 'max-width': '360px' } }, U.field('입력 전에 누를 키(선택)', edit, editBad ? '쓸 수 없는 키입니다.' : '칸을 눌러도 입력 상태가 안 될 때만 씁니다. 예: {F2}'))) : null,
          check('칸에 이미 있는 글을 지우고 넣기', 'Ctrl+A 뒤에 붙여 넣습니다. 끄면 커서 자리에 붙습니다.', cfg.replace, (v) => set({ replace: v })),
          h('div', { class: 'grid-2' },
            U.field('끝난 뒤', saveSeg, saveShown === 'click' ? '저장 버튼 위에 마우스를 올리고 F9를 누르면 위치를 기억해, 끝난 뒤 그 자리를 클릭합니다.' : saveShown === 'keys' ? '끝난 뒤 이 키를 보냅니다.' : '입력이 끝나면 알려 주고, 저장은 직접 누릅니다. 가장 안전합니다.'),
            saveShown === 'keys' ? U.field('저장 키', saveKeys, saveBad ? '쓸 수 없는 키입니다. 예: ^s' : '예: ^s (Ctrl+S)') : null),
          saveShown !== 'ask' ? check('저장하기 전에 확인창 띄우기', '권장', cfg.confirmSave, (v) => set({ confirmSave: v })) : null,
          actions,
          h('details', { class: 'small', open: true }, h('summary', { style: { cursor: 'pointer', 'font-weight': 600 } }, '쓰는 방법'),
            h('ol', { class: 'steps', style: { 'margin-top': '8px' } },
              h('li', null, h('b', null, 'AutoHotkey v2를 설치합니다(처음 한 번, 윈도우만). '), h('a', { href: 'https://www.autohotkey.com/', target: '_blank', rel: 'noopener noreferrer' }, 'autohotkey.com'), '에서 v2를 내려받아 설치합니다.'),
              h('li', null, h('b', null, '스크립트를 받아 더블클릭합니다. '), '안내 창이 뜨고 화면 오른쪽 아래에 초록색 H 아이콘이 생깁니다.'),
              h('li', null, h('b', null, '나이스에서 해당 화면을 열고 '), '시작 번호 학생의 입력 칸을 한 번 클릭해 커서를 둡니다.'),
              h('li', null, h('b', null, 'F7로 앞 3줄만 시험합니다. '), '줄이 맞으면 F8로 이어서 끝까지 넣습니다. 틀리면 들어간 글을 지우고 첫 칸을 다시 클릭한 뒤 F7을 누릅니다.'),
              h('li', null, h('b', null, '멈추려면 Esc. '), '끝나면 나이스의 내용을 읽어 본 뒤 저장합니다. 다른 항목은 그 화면에서 같은 순서로 반복합니다.'))),
          h('details', { class: 'small muted' }, h('summary', { style: { cursor: 'pointer' } }, '잘 안 될 때'),
            h('ul', { class: 'steps', style: { 'margin-top': '8px', 'list-style': 'disc' } },
              h('li', null, '글이 엉뚱한 칸에 들어갑니다 → 다음 칸으로 가는 키를 바꾸거나(Tab·↓·Enter) 누르는 횟수를 늘린 뒤 F7로 다시 시험합니다.'),
              h('li', null, '일부 칸이 빠지거나 겹칩니다 → 입력 속도를 느리게 합니다.'),
              h('li', null, '줄이 하나씩 밀립니다 → 전출 등으로 나이스 목록과 번호가 다른 학생을 위 번호 표에서 표시합니다.'),
              h('li', null, '스크립트가 실행되지 않습니다 → 학교 PC는 프로그램 설치나 실행이 막혀 있을 수 있습니다. 정보보안 담당자에게 확인하세요.'),
              h('li', null, '붙여 넣은 글은 윈도우 클립보드 기록(Win+V)에 남을 수 있습니다. 다 쓴 뒤 기록을 지우고, 받은 스크립트 파일도 삭제하세요.')))))));
    }
    paint();
    box.refresh = paint;
    return box;
  };
})(typeof window !== 'undefined' ? window : globalThis);
