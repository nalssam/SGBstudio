/* 내보내기: 작성 현황, 표로 보기, 복사·파일 저장, 백업 */
(function (root) {
  'use strict';
  const S = root.SGB;
  const { h } = S;
  const U = S.ui;
  const store = S.store;
  const E = S.engine;
  const K = S.ko;

  // 표 만들기: 학교급 규칙에 맞게 칸을 구성한다
  function buildTable() {
    const st = store.state;
    const m = st.meta;
    const views = S.rules.views(m.school, m.role);
    const cols = [];
    const drafts = st.drafts;
    const cell = (parts) => ({ text: '', has: parts.some((d) => d && d.t), fill: false });
    if (views.includes('subject')) {
      const integ = E.integratedSubjects();
      const integIds = new Set(integ.map((s) => s.id));
      for (const s of st.subjects) {
        if (integIds.has(s.id)) continue;
        // fill: 평가를 입력하지 않은 항목을 기본 단계로 쓴 글이다
        cols.push({ id: 'subj:' + s.id, title: s.name, kind: 'subj', get: (no) => { const d = (drafts.subj[s.id] || {})[no]; const c = cell([d]); c.text = (d && d.t) || ''; c.fill = E.assumed(s, no); return c; } });
      }
      if (integ.length) {
        cols.push({ id: 'subj:integ', title: '바른 생활·슬기로운 생활·즐거운 생활(통합)', kind: 'subj', get: (no) => {
          const ds = integ.map((s) => (drafts.subj[s.id] || {})[no]);
          const c = cell(ds);
          c.text = K.joinSentences(ds.filter((d) => d && d.t).map((d) => d.t));
          c.fill = integ.some((s) => E.assumed(s, no));
          return c;
        } });
      }
    }
    if (views.includes('iep')) {
      // 특수교육: 개별화교육 화면의 교과·일상생활 활동 영역마다 한 칸
      for (const a of st.iep.areas) {
        const key = 'iep:' + a.id;
        const daily = a.kind === 'daily';
        cols.push({ id: 'subj:' + key, title: daily ? `일상생활 활동(${a.name})` : a.name, kind: daily ? 'daily' : 'subj', lim: daily ? 'daily' : 'subj', get: (no) => { const d = (drafts.subj[key] || {})[no]; const c = cell([d]); c.text = (d && d.t) || ''; return c; } });
      }
    }
    if (views.includes('activity')) {
      const act = (a) => (no) => { const d = (drafts.act[a] || {})[no]; const c = cell([d]); c.text = (d && d.t) || ''; return c; };
      if (m.school === 'elem') {
        cols.push({ id: 'act:merged', title: '자율·자치활동·동아리활동(통합)', kind: 'act', area: 'auto', get: (no) => {
          const ds = [(drafts.act.auto || {})[no], (drafts.act.club || {})[no]];
          const c = cell(ds);
          c.text = K.joinSentences(ds.filter((d) => d && d.t).map((d) => d.t));
          return c;
        } });
      } else {
        cols.push({ id: 'act:auto', title: S.areaName('auto'), kind: 'act', area: 'auto', lim: 'auto', get: act('auto') });
        cols.push({ id: 'act:club', title: '동아리활동', kind: 'act', area: 'club', lim: 'club', get: act('club') });
      }
      cols.push({ id: 'act:career', title: '진로활동', kind: 'act', area: 'career', lim: 'career', get: act('career') });
      if (store.actAreas().includes('free')) cols.push({ id: 'act:free', title: '자유학기활동', kind: 'free', area: 'free', lim: 'free', get: act('free') });
      if (Object.values(drafts.act.serve || {}).some((d) => d && d.t)) cols.push({ id: 'act:serve', title: '봉사활동 실적 내용', kind: 'serve', area: 'serve', get: act('serve') });
    }
    if (views.includes('behavior')) cols.push({ id: 'beh', title: S.rules.level(m.school).behTitle || '행동특성 및 종합의견', kind: 'beh', get: (no) => { const d = drafts.beh[no]; const c = cell([d]); c.text = (d && d.t) || ''; return c; } });
    const rows = store.students().map((no) => ({ no, cells: cols.map((c) => c.get(no)) }));
    return { cols, rows };
  }
  S.buildExportTable = buildTable;

  const flat = (t) => String(t || '').replace(/[\t\r\n]+/g, ' ');
  const toTsv = (t) => [['번호'].concat(t.cols.map((c) => c.title)).join('\t')].concat(t.rows.map((r) => [r.no].concat(r.cells.map((c) => flat(c.text))).join('\t'))).join('\n');
  const csvCell = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const toCsv = (t) => '﻿' + [['번호'].concat(t.cols.map((c) => c.title)).map(csvCell).join(',')].concat(t.rows.map((r) => [r.no].concat(r.cells.map((c) => flat(c.text))).map(csvCell).join(','))).join('\r\n');
  const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const toXlsx = (t) => {
    const head = ['번호'].concat(t.cols.map((c) => c.title));
    const rows = [head].concat(t.rows.map((r) => [r.no].concat(r.cells.map((c) => c.text))));
    // 둘째 시트: 나이스에 한 칸씩 옮기기 좋은 세로 목록(번호·항목·글·바이트)
    const long = [['번호', '항목', '내용', '바이트', '글자 수']];
    for (const r of t.rows) r.cells.forEach((c, i) => { if (c.text) long.push([r.no, t.cols[i].title, c.text, K.bytes(c.text), K.chars(c.text)]); });
    return S.xlsx.write([
      { name: '학생별 표', rows, widths: [6].concat(t.cols.map(() => 48)) },
      { name: '항목별 목록', rows: long, widths: [6, 22, 90, 9, 9] },
    ]);
  };
  const stamp = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`; };
  const fileBase = () => { const m = store.state.meta; return `생기부초안_${S.rules.level(m.school).short}${m.school === 'kinder' || m.school === 'special' ? S.rules.gradeText(m) : m.grade + '학년'}${m.klass ? m.klass + '반' : ''}${m.tag ? '_' + m.tag : ''}_${m.semester}학기_${stamp()}`; };
  const saved = (res, what) => {
    if (res.ok) U.toast(what + ' 저장했습니다.');
    else if (res.declined) U.toast('저장을 취소했습니다.');
    else U.toast('이 화면에서는 파일을 저장할 수 없습니다. 표 복사를 이용해 주세요.', 'bad');
  };

  S.views.export = {
    head: () => ({ eyebrow: store.classLabel(), title: '내보내기', lead: '초안을 표로 모았습니다. 읽고 고친 뒤 생활기록부에 옮기세요. 칸을 누르면 그 글이, 항목 이름을 누르면 그 항목 전체가 복사됩니다.' }),
    render(el) {
      const st = store.state;
      const t = buildTable();
      const where = { subj: 'subject', act: 'act', serve: 'act', beh: 'beh', free: 'act' };
      let filled = 0;
      let flagged = 0; // 기재할 수 없는 표현이 든 칸
      let assumed = 0; // 평가 없이 기본 단계로 쓴 칸
      for (const r of t.rows) r.cells.forEach((c, i) => {
        if (!c.has) return;
        filled += 1;
        c.flag = K.lint(c.text, where[t.cols[i].kind]).filter((w) => w.kind === 'rule')[0] || null;
        if (c.flag) flagged += 1;
        if (c.fill) assumed += 1;
      });
      const empty = t.rows.length * t.cols.length - filled;

      const restore = h('input', { type: 'file', accept: '.json,application/json', class: 'offscreen', 'aria-label': '백업 파일 고르기', onChange: async () => {
        const f = restore.files[0];
        restore.value = '';
        if (!f) return;
        try {
          const text = await f.text();
          if (!(await U.confirm('백업을 불러올까요?', '지금 이 브라우저에 있는 자료가 백업 파일의 내용으로 바뀝니다.', '불러오기'))) return;
          store.importJson(text);
          U.toast('백업을 불러왔습니다.');
          S.app.refresh();
        } catch (e) { U.toast(e.message || '백업 파일을 읽지 못했습니다.', 'bad'); }
      } });

      const table = h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, h('th', { class: 'no' }, '번호'), t.cols.map((c, ci) => h('th', null, h('button', { type: 'button', class: 'th-copy', title: '이 항목을 학생 순서대로 복사(나이스 붙여넣기용)', onClick: async () => {
          const lines = t.rows.map((r) => flat(r.cells[ci].text));
          U.toast((await S.copy(lines.join('\n'))) ? `${c.title} ${lines.filter(Boolean).length}명 글을 학생 순서대로 복사했습니다.` : '복사하지 못했습니다.');
        } }, c.title, S.icon('copy', 13)))))),
        h('tbody', null, t.rows.map((r) => h('tr', null, h('td', { class: 'no' }, String(r.no)), r.cells.map((c, i) => {
          if (!c.text) return h('td', null, h('span', { class: 'cell none' }, '—'));
          const col = t.cols[i];
          const limit = store.limit(col.lim || col.kind);
          const bytes = K.bytes(c.text);
          const over = limit && bytes > limit * 3;
          return h('td', null, h('button', { type: 'button', class: 'cell', title: '눌러서 복사', onClick: async () => { U.toast((await S.copy(c.text)) ? `${r.no}번 ${col.title} 복사했습니다.` : '복사하지 못했습니다.'); } },
            h('span', { class: 'txt' }, c.text),
            h('span', { class: 'ft' }, h('span', { class: 'count' + (over ? ' over' : '') }, limit ? `${bytes}/${limit * 3}B` : `${bytes}B`),
              c.fill ? U.tag('미평가 항목 있음', 'warn') : null, c.flag ? h('span', { class: 'tag bad', title: c.flag.msg }, `유의: ${c.flag.word}`) : null)));
        })))));

      S.add(el, h('div', { class: 'stack lg' },
        h('div', { class: 'grid-3' },
          h('section', { class: 'card' }, h('div', { class: 'stat' }, h('b', null, String(filled)), h('span', null, '만든 초안(칸)'))),
          h('section', { class: 'card' }, h('div', { class: 'stat' }, h('b', null, String(empty)), h('span', null, '비어 있는 칸'))),
          h('section', { class: 'card' }, h('div', { class: 'stat' }, h('b', { style: flagged ? { color: 'var(--bad)' } : null }, String(flagged)), h('span', null, '기재 유의 표현이 든 칸')))),
        assumed ? U.notice('warn', 'info', h('b', null, `평가를 입력하지 않은 항목이 든 교과 초안이 ${assumed}칸 있습니다. `), '그 항목은 기본 단계의 기준 문장으로 쓴 것입니다. 평가 입력을 마친 뒤에 옮겨 주세요. ',
          h('button', { type: 'button', class: 'btn ghost small', onClick: () => S.app.go('grade') }, '평가 입력으로')) : null,
        filled ? U.notice('', 'shield', h('b', null, '초안은 그대로 옮기지 않습니다. '), '학생의 실제 수행과 맞는지, 과장이나 사실과 다른 내용이 없는지 읽고 고친 뒤 옮겨 주세요. AI로 만든 글을 서술형 항목에 그대로 입력하는 것은 2026 학교생활기록부 기재요령에서 금지합니다.') : null,
        h('section', { class: 'card' },
          h('div', { class: 'row between', style: { 'margin-bottom': '14px' } },
            h('div', { class: 'row' }, S.tile('grid', 'gray', 34), h('div', null, h('h2', { style: { 'font-size': '19px' } }, store.classLabel()), h('p', { class: 'small muted' }, st.meta.school === 'elem' ? '초등학교 기준: 자율·자치와 동아리는 한 칸으로 합쳤습니다.' : `글자 수는 ${S.rules.YEAR} 기재요령 한도(한글 1자 3바이트)로 셉니다.${st.meta.role === 'subject' ? ' 과목 담당: 세특만 보입니다.' : st.meta.role === 'homeroom' ? ' 담임: 창체·행특만 보입니다.' : ''}`))),
            h('div', { class: 'row tight' },
              U.btn('표 복사', { icon: 'copy', onClick: async () => U.toast((await S.copy(toTsv(t))) ? '표를 복사했습니다. 엑셀이나 한셀에 붙여넣으세요.' : '복사하지 못했습니다.') }),
              U.btn('엑셀 저장', { kind: 'primary', icon: 'table', onClick: async () => saved(await S.save(fileBase() + '.xlsx', new Blob([toXlsx(t)], { type: XLSX_MIME }), XLSX_MIME), '엑셀 파일을') }),
              U.btn('CSV', { icon: 'download', onClick: async () => saved(await S.save(fileBase() + '.csv', toCsv(t), 'text/csv;charset=utf-8'), 'CSV 파일을') }))),
          filled ? h('div', { class: 'tbl-wrap' }, table) : U.empty('share', 'gray', '아직 만든 초안이 없습니다', '교과, 창체, 행발 화면에서 초안을 만들면 여기에 모입니다.')),
        filled ? h('section', { class: 'card' },
          h('div', { class: 'card-head' }, S.tile('list', 'teal', 34), h('div', null, h('h2', null, '나이스로 옮기는 순서'), h('p', null, '읽고 고친 글을 나이스로 옮기는 순서입니다. 직접 붙여 넣어도 되고, 아래 자동 입력을 써도 됩니다.'))),
          h('ol', { class: 'steps' },
            h('li', null, h('b', null, '점검 화면에서 '), '글자 수 초과·기재 유의 표현·비슷한 글을 먼저 고칩니다.'),
            h('li', null, h('b', null, '표의 항목 이름을 누르면 '), '그 항목의 글이 학생 번호 순서대로 복사됩니다. 칸 하나를 누르면 그 글만 복사됩니다.'),
            h('li', null, h('b', null, '나이스 입력 화면에서 '), '학생 순서를 확인하며 붙여 넣고, 저장 전에 한 번 더 읽습니다.'),
            h('li', null, h('b', null, '엑셀 저장의 둘째 시트('), "'항목별 목록')는 학생·항목마다 한 줄이라 검토용 출력에 좋습니다."))) : null,
        filled ? U.neisCard(t, { limit: (col) => store.limit(col.lim || col.kind), bytes: K.bytes }) : null,
        h('section', { class: 'card' },
          h('div', { class: 'card-head' }, S.tile('lock', 'blue', 34), h('div', null, h('h2', null, '자료 보관'), h('p', null, '자료는 이 브라우저에만 있습니다. 다른 컴퓨터에서 이어 하려면 백업 파일을 저장해 옮기세요.'))),
          h('div', { class: 'row' },
            U.btn('백업 파일 저장', { icon: 'download', onClick: async () => saved(await S.save(fileBase() + '_백업.json', store.exportJson(), 'application/json'), '백업 파일을') }),
            U.btn('백업 불러오기', { icon: 'upload', onClick: () => restore.click() }), restore,
            h('span', { class: 'grow' }),
            U.btn('모든 자료 지우기', { kind: 'danger', icon: 'trash', onClick: async () => {
              if (await U.confirm('모든 자료를 지울까요?', '학급 설정, 평가 설정, 평가 값, 초안이 이 브라우저에서 모두 지워집니다. 되돌릴 수 없습니다.', '모두 지우기', true)) {
                store.reset();
                U.toast('모든 자료를 지웠습니다.');
                S.app.go('start');
              }
            } })))));
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
