/* 나이스 자동 입력 스크립트 만들기(AutoHotkey v2).
   - 화면을 읽거나 캡처하지 않고, 클립보드 붙여넣기(Ctrl+V)와 이동 키만 보낸다.
   - 인터넷에 접속하지 않고 AI도 거치지 않는다. 학생 이름은 다루지 않고 번호 순서로만 맞춘다.
   - 줄 맞추기: 초안이 없는 칸은 건너뛰고, 전출 등으로 줄만 있는 번호는 건너뛰며, 목록에서 빠진 번호는 줄을 붙인다.
   계획(plan)과 키 흐름(simulate)은 스크립트와 같은 규칙으로 따로 만들어 둬서 시험할 수 있다. */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const N = (S.neis = {});

  const clamp = (v, a, b, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };

  N.DEFAULTS = { skip: [], gone: [], next: 'tab', nextCount: 1, nextKeys: '', edit: '', delay: 400, replace: false, skipFlag: true, skipOver: true, save: 'ask', saveKeys: '', confirmSave: true, col: '', from: 1 };
  N.SPEEDS = [{ ms: 250, label: '빠름' }, { ms: 400, label: '보통' }, { ms: 800, label: '느림' }, { ms: 1500, label: '아주 느림' }];
  N.TEST_COUNT = 3;

  // ── 키 ────────────────────────────────────────────────────────────────
  // 스크립트가 보내는 키는 이동·확정 키로만 제한한다(윈도 키·Alt·글자 입력은 허용하지 않는다).
  // F7·F8·F9·Esc는 스크립트 자신의 단축키라 보내지 않는다.
  const CANON = { tab: 'Tab', down: 'Down', up: 'Up', left: 'Left', right: 'Right', enter: 'Enter', home: 'Home', end: 'End', pgdn: 'PgDn', pgup: 'PgUp', f2: 'F2', space: 'Space' };
  const TOKEN_SRC = `\\{(?:${Object.values(CANON).join('|')})(?: \\d{1,2})?\\}|\\+\\{Tab(?: \\d{1,2})?\\}|\\^[a-z]`;
  N.cleanKeys = (text) => {
    // 키 이름은 대소문자를 가리지 않고 받아 정식 이름으로 바꾼다
    const s = String(text == null ? '' : text).trim().replace(/\s+/g, ' ').replace(/\{([A-Za-z0-9]+)((?: \d+)?)\}/g, (m, n, c) => (CANON[n.toLowerCase()] ? `{${CANON[n.toLowerCase()]}${c}}` : m));
    if (!s || s.length > 80) return '';
    const parts = s.match(new RegExp(TOKEN_SRC, 'g')) || [];
    // 허용한 키 묶음 밖의 글자가 남으면(공백은 제외) 쓰지 않는다
    if (!parts.length || parts.length > 12 || s.replace(new RegExp(TOKEN_SRC, 'g'), '').replace(/ /g, '') !== '') return '';
    for (const p of parts) { const m = / (\d+)\}$/.exec(p); if (m && +m[1] > 20) return ''; }
    return parts.join('');
  };
  const KEY = { tab: 'Tab', down: 'Down', enter: 'Enter' };
  N.nextKeys = (cfg) => {
    if (cfg.next === 'custom') return N.cleanKeys(cfg.nextKeys) || '{Tab}';
    const n = clamp(cfg.nextCount, 1, 10, 1);
    return `{${KEY[cfg.next] || 'Tab'}${n > 1 ? ' ' + n : ''}}`;
  };

  // 설정 정리: 저장된 값이 어떻게 깨져 있어도 안전한 값으로 돌려 놓는다
  N.normalize = (cfg) => {
    const c = Object.assign({}, N.DEFAULTS, cfg || {});
    const nums = (a) => Array.from(new Set((Array.isArray(a) ? a : []).map((n) => parseInt(n, 10)).filter((n) => n > 0))).sort((x, y) => x - y);
    c.skip = nums(c.skip);
    c.gone = nums(c.gone).filter((n) => !c.skip.includes(n));
    c.next = ['tab', 'down', 'enter', 'custom'].includes(c.next) ? c.next : 'tab';
    c.nextCount = clamp(c.nextCount, 1, 10, 1);
    c.nextKeys = String(c.nextKeys || '');
    c.edit = N.cleanKeys(c.edit);
    c.delay = clamp(c.delay, 100, 5000, 400);
    c.replace = !!c.replace;
    c.skipFlag = c.skipFlag !== false;
    c.skipOver = c.skipOver !== false;
    c.confirmSave = c.confirmSave !== false;
    c.saveKeys = N.cleanKeys(c.saveKeys);
    c.save = ['ask', 'click', 'keys'].includes(c.save) ? c.save : 'ask';
    if (c.save === 'keys' && !c.saveKeys) c.save = 'ask';
    c.from = clamp(c.from, 1, 999, 1);
    return c;
  };

  // ── 계획: 학생 번호 순서대로 무엇을 할지 ────────────────────────────────
  // act: p(붙여넣고 다음 칸) · s(칸만 건너뜀) · g(나이스 목록에 줄이 없어 아무것도 하지 않음)
  // why: 건너뛴 까닭(blank 초안 없음 · manual 전출 등 · flag 기재 유의 · over 글자 수 초과 · gone 줄 없음)
  const flat = (t) => String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  N.flat = flat;
  N.plan = (table, ci, cfg0, helpers) => {
    const cfg = N.normalize(cfg0);
    const H = helpers || {};
    const col = table.cols[ci];
    const items = [];
    const counts = { paste: 0, blank: 0, manual: 0, flag: 0, over: 0, gone: 0 };
    for (const r of table.rows) {
      const no = r.no;
      if (cfg.gone.includes(no)) { items.push({ no, act: 'g', why: 'gone' }); counts.gone += 1; continue; }
      if (cfg.skip.includes(no)) { items.push({ no, act: 's', why: 'manual' }); counts.manual += 1; continue; }
      const cell = r.cells[ci] || {};
      const text = flat(cell.text);
      if (!text) { items.push({ no, act: 's', why: 'blank' }); counts.blank += 1; continue; }
      if (cfg.skipFlag && cell.flag) { items.push({ no, act: 's', why: 'flag' }); counts.flag += 1; continue; }
      const limit = H.limit ? H.limit(col) : 0;
      if (cfg.skipOver && limit && H.bytes && H.bytes(text) > limit * 3) { items.push({ no, act: 's', why: 'over' }); counts.over += 1; continue; }
      items.push({ no, act: 'p', text });
      counts.paste += 1;
    }
    let fromIndex = items.findIndex((it) => it.no >= cfg.from) + 1;
    if (!fromIndex) fromIndex = items.length + 1;
    return { col: { id: col && col.id, title: col ? col.title : '' }, items, counts, fromIndex };
  };

  // 스크립트가 하는 일을 그대로 따라 해 본 키 흐름(시험용)
  N.simulate = (plan, cfg0, o) => {
    const cfg = N.normalize(cfg0);
    const opt = o || {};
    const items = plan.items;
    let pos = opt.pos || plan.fromIndex;
    const last = opt.test ? Math.min(items.length, pos + opt.test - 1) : items.length;
    const events = [];
    const next = N.nextKeys(cfg);
    while (pos <= last) {
      const it = items[pos - 1];
      if (it.act === 'p') {
        if (cfg.edit) events.push('edit');
        events.push('paste:' + it.no);
        events.push(next);
      } else if (it.act === 's') events.push(next);
      pos += 1;
    }
    return { events, pos };
  };

  // ── 스크립트 ──────────────────────────────────────────────────────────
  // AutoHotkey v2 문자열: 역따옴표가 이스케이프 문자다
  const esc = (s) => flat(s).replace(/`/g, '``').replace(/"/g, '`"');
  const q = (s) => '"' + esc(s) + '"';
  const qm = (lines) => '"' + lines.map((l) => (l === '' ? '' : esc(l))).join('`n') + '"';
  const comment = (s) => '; ' + flat(s);
  N.quote = q;
  // 위 규칙으로 만든 문자열을 다시 읽어 원래 글로 돌린다(시험용)
  N.unquote = (lit) => lit.slice(1, -1).replace(/``|`"|`n|`t/g, (m) => ({ '``': '`', '`"': '"', '`n': '\n', '`t': '\t' }[m]));

  N.script = (plan, cfg0, meta) => {
    const cfg = N.normalize(cfg0);
    const m = meta || {};
    const next = N.nextKeys(cfg);
    const startNo = plan.items[plan.fromIndex - 1] ? plan.items[plan.fromIndex - 1].no : null;
    const label = [m.klass, plan.col.title].filter(Boolean).join(' · ');
    const L = [];
    L.push('#Requires AutoHotkey v2.0', '#SingleInstance Force');
    L.push(
      '; 생기부 초안 스튜디오가 만든 나이스 자동 입력 스크립트(AutoHotkey v2)',
      comment(`항목: ${label} · 학생 ${plan.items.length}줄 중 ${plan.counts.paste}줄에 글을 넣습니다.`),
      '; - 화면을 읽거나 캡처하지 않고, 붙여넣기(Ctrl+V)와 이동 키만 보냅니다.',
      '; - 인터넷에 접속하지 않으며 AI를 거치지 않습니다.',
      '; - 이 파일에는 초안 글이 들어 있습니다. 다 쓴 뒤에는 지워 주세요.',
      'CoordMode("Mouse", "Screen")',
      '',
      `TITLE := ${q('생기부 초안 스튜디오 · 나이스 자동 입력')}`,
      `NEXT_KEYS := ${q(next)}`,
      `EDIT_KEYS := ${q(cfg.edit)}`,
      `DELAY := ${cfg.delay}`,
      `REPLACE := ${cfg.replace ? 'true' : 'false'}`,
      `SAVE_MODE := ${q(cfg.save)}`,
      `SAVE_KEYS := ${q(cfg.saveKeys)}`,
      `CONFIRM_SAVE := ${cfg.confirmSave ? 'true' : 'false'}`,
      `TEST_COUNT := ${N.TEST_COUNT}`,
      `FROM_INDEX := ${plan.fromIndex}`,
      '',
      '; 줄: 번호, p(붙여넣고 다음 칸) / s(칸만 건너뜀) / g(나이스 목록에 줄이 없음), 글',
      'rows := []',
      'SgbRow(no, act, text := "") {',
      '    rows.Push([no, act, text])',
      '}',
    );
    for (const it of plan.items) L.push(it.act === 'p' ? `SgbRow(${it.no}, "p", ${q(it.text)})` : `SgbRow(${it.no}, "${it.act}")`);
    L.push(
      '',
      'pos := FROM_INDEX',
      'running := false',
      'stopFlag := false',
      'saveX := ""',
      'saveY := ""',
      '',
      `MsgBox(${qm([
        label,
        `학생 ${plan.items.length}줄 중 ${plan.counts.paste}줄에 글을 넣습니다.`,
        '',
        `1) 나이스에서 해당 화면을 열고 ${startNo ? startNo + '번 학생의 ' : ''}입력 칸을 한 번 클릭해 커서를 둡니다.`,
        `2) F7: 앞 ${N.TEST_COUNT}줄만 시험 입력 · F8: 입력 시작(이어서) · Esc: 멈춤`,
        ...(cfg.save === 'click' ? ['3) 저장 버튼을 자동으로 누르려면 저장 버튼 위에 마우스를 올리고 F9를 누릅니다.'] : []),
        '',
        '화면을 읽지 않고 키보드(붙여넣기·이동 키)만 보냅니다. 입력하는 동안에는 마우스와 키보드를 건드리지 마세요.',
      ])}, TITLE, "Iconi")`,
      '',
      'F7::SgbStart(TEST_COUNT)',
      'F8::SgbStart(0)',
      'F9::SgbRemember()',
      '#HotIf running',
      'Esc::SgbStop()',
      '#HotIf',
      '',
      'SgbStop() {',
      '    global stopFlag',
      '    stopFlag := true',
      '}',
      '',
      'SgbRemember() {',
      '    global saveX, saveY',
      '    CoordMode("Mouse", "Screen")',
      '    MouseGetPos(&saveX, &saveY)',
      `    ToolTip(${q('저장 버튼 위치를 기억했습니다.')})`,
      '    SetTimer(() => ToolTip(), -1500)',
      '}',
      '',
      'SgbStart(testCount) {',
      '    global pos, running, stopFlag',
      '    if (running)',
      '        return',
      '    if (testCount > 0)',
      '        pos := FROM_INDEX',
      '    if (pos > rows.Length) {',
      `        MsgBox(${q('끝까지 입력했습니다. 처음부터 다시 하려면 이 스크립트를 다시 실행하세요.')}, TITLE, "Iconi")`,
      '        return',
      '    }',
      '    last := rows.Length',
      '    if (testCount > 0)',
      '        last := Min(rows.Length, pos + testCount - 1)',
      '    target := WinExist("A")',
      '    saved := ClipboardAll()',
      '    running := true',
      '    stopFlag := false',
      '    reason := ""',
      '    first := pos',
      '    while (pos <= last) {',
      '        if (stopFlag) {',
      `            reason := ${q('멈췄습니다.')}`,
      '            break',
      '        }',
      '        if (WinExist("A") != target) {',
      `            reason := ${q('다른 창으로 바뀌어 멈췄습니다.')}`,
      '            break',
      '        }',
      '        item := rows[pos]',
      '        ToolTip("나이스 입력 중 " . pos . " / " . rows.Length . "   (멈추려면 Esc)")',
      '        if (item[2] = "p") {',
      '            if (EDIT_KEYS != "") {',
      '                Send(EDIT_KEYS)',
      '                Sleep(DELAY)',
      '            }',
      '            A_Clipboard := item[3]',
      '            ClipWait(1)',
      '            if (REPLACE)',
      '                Send("^a")',
      '            Send("^v")',
      '            Sleep(DELAY)',
      '            Send(NEXT_KEYS)',
      '            Sleep(DELAY)',
      '        } else if (item[2] = "s") {',
      '            Send(NEXT_KEYS)',
      '            Sleep(DELAY)',
      '        }',
      '        pos += 1',
      '    }',
      '    ToolTip()',
      '    try A_Clipboard := saved',
      '    saved := ""',
      '    running := false',
      '    done := pos - first',
      '    if (reason != "") {',
      '        MsgBox(reason . "`n`n" . done . "줄까지 처리했습니다. 이어서 하려면 다음 줄의 칸을 클릭한 뒤 F8을 누르세요.", TITLE, "Icon!")',
      '        return',
      '    }',
      '    if (testCount > 0) {',
      '        MsgBox("앞 " . done . "줄을 시험으로 입력했습니다.`n`n맞게 들어갔다면 F8을 눌러 이어서 입력하세요(커서는 다음 칸에 있어야 합니다).`n잘못 들어갔다면 들어간 글을 지우고 첫 칸을 클릭한 뒤 F7로 다시 시험하세요.", TITLE, "Iconi")',
      '        return',
      '    }',
      '    SgbFinish()',
      '}',
      '',
      'SgbFinish() {',
      '    if (SAVE_MODE = "ask") {',
      `        MsgBox(${qm(['입력이 끝났습니다.', '', '나이스에 들어간 내용을 읽어 본 뒤 직접 저장해 주세요.'])}, TITLE, "Iconi")`,
      '        return',
      '    }',
      '    if (CONFIRM_SAVE) {',
      `        if (MsgBox(${qm(['입력이 끝났습니다.', '', '내용을 확인한 뒤 저장할까요?'])}, TITLE, "YesNo Icon?") != "Yes")`,
      '            return',
      '        Sleep(400)',
      '    }',
      '    if (SAVE_MODE = "keys") {',
      '        Send(SAVE_KEYS)',
      '    } else if (SAVE_MODE = "click") {',
      '        if (saveX = "") {',
      `            MsgBox(${qm(['저장 버튼 위치를 기억해 두지 않았습니다.', '', '저장 버튼 위에 마우스를 올리고 F9를 누른 뒤 다시 실행하거나, 직접 저장해 주세요.'])}, TITLE, "Icon!")`,
      '            return',
      '        }',
      '        CoordMode("Mouse", "Screen")',
      '        MouseClick("Left", saveX, saveY, 1, 0)',
      '    }',
      '}',
      '',
    );
    // 윈도 메모장에서도 한글이 깨지지 않도록 UTF-8 BOM과 CRLF
    return '\uFEFF' + L.join('\r\n');
  };

  // 받을 파일 이름(윈도에서 쓸 수 없는 글자는 뺀다)
  N.fileName = (meta, plan) => `나이스입력_${[meta.klass, plan.col.title].filter(Boolean).join('_')}`.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/_+/g, '_').slice(0, 80) + '.ahk';
})(typeof window !== 'undefined' ? window : globalThis);
