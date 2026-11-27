/* 공통 도구: 환경 감지, DOM 만들기, 아이콘, 복사·저장 */
(function (root) {
  'use strict';
  const S = (root.SGB = root.SGB || {});
  const doc = root.document;

  S.version = '0.2.0';
  S.base = S.base || '';
  S.env = {
    // Claude 아티팩트 안인지는 쓸 때마다 다시 본다(실행 환경이 늦게 준비될 수 있다)
    get artifact() { return !!(root.claude && typeof root.claude.use === 'function'); },
    // Gemini 캔버스용 한 파일 판(tools/build.mjs가 SGB_CANVAS를 켠다): 캔버스가 Gemini 연결을 대신 해 준다
    get canvas() { return !!root.SGB_CANVAS; },
    // 이 도구를 내려받은 주소(공유·OpenCode 연결 안내에 쓴다)
    get origin() { return root.location && /^https?:$/.test(root.location.protocol) ? root.location.origin : ''; },
    file: root.location && root.location.protocol === 'file:',
    secure: root.location && (root.location.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(root.location.hostname)),
    framed: (() => { try { return root.top !== root.self; } catch (e) { return true; } })(),
  };

  S.uid = (p) => (p || 'id') + Math.random().toString(36).slice(2, 9);
  S.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  S.debounce = (fn, ms) => {
    let t = null;
    const w = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
    w.flush = (...a) => { clearTimeout(t); fn(...a); };
    return w;
  };
  S.sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ── DOM ─────────────────────────────────────────────────────────────
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SVG_TAGS = new Set(['svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'g', 'text', 'defs', 'linearGradient', 'stop', 'ellipse', 'tspan', 'clipPath']);
  function h(tag, props, ...kids) {
    const svg = SVG_TAGS.has(tag);
    const el = svg ? doc.createElementNS(SVG_NS, tag) : doc.createElement(tag);
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.setAttribute('class', v);
        else if (k === 'style' && typeof v === 'object') for (const s in v) el.style.setProperty(s, v[s]);
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (!svg && k in el && k !== 'list' && k !== 'form') { try { el[k] = v; } catch (e) { el.setAttribute(k, v); } }
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    add(el, kids);
    return el;
  }
  function add(el, kids) {
    for (const k of kids) {
      if (k == null || k === false) continue;
      if (Array.isArray(k)) add(el, k);
      else el.appendChild(k.nodeType ? k : doc.createTextNode(String(k)));
    }
    return el;
  }
  S.h = h;
  S.add = (el, ...kids) => add(el, kids);
  S.clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  S.$ = (sel, base) => (base || doc).querySelector(sel);
  S.$$ = (sel, base) => Array.from((base || doc).querySelectorAll(sel));

  // ── 아이콘(선 아이콘, 24 격자) ────────────────────────────────────────
  const ICONS = {
    home: 'M4 11.5 12 5l8 6.5M6.5 10v8.5h11V10M10 18.5v-5h4v5',
    sliders: 'M5 7h9M18 7h1M5 12h2M11 12h8M5 17h10M19 17h0M16 5v4M9 10v4M17 15v4',
    chart: 'M5 19V11M10 19V6M15 19v-6M20 19V9M3.5 19.5h17',
    book: 'M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5v-14ZM5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 8h6M9 11.5h6',
    sparkle: 'M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6L12 4ZM18.5 15l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z',
    heart: 'M12 19.5s-7-4.3-7-9.6A3.9 3.9 0 0 1 12 7.6a3.9 3.9 0 0 1 7 2.3c0 5.3-7 9.6-7 9.6Z',
    share: 'M12 15V4M8 7.5 12 4l4 3.5M6 12v7h12v-7',
    plus: 'M12 5v14M5 12h14',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    x: 'M6 6l12 12M18 6 6 18',
    trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 10.5v5M13.5 10.5v5',
    copy: 'M9 9h10v11H9zM15 9V5H5v11h4',
    upload: 'M12 16V5M8 9l4-4 4 4M5 15v4h14v-4',
    download: 'M12 5v11M8 12l4 4 4-4M5 19h14',
    file: 'M7 3.5h7l4 4V20.5H7zM14 3.5v4h4M9.5 12h5M9.5 15.5h5',
    link: 'M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11.5 6.8M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.3-1.3',
    refresh: 'M19 12a7 7 0 1 1-2.1-5M19 5v4h-4',
    wand: 'M5 19 15.5 8.5M14 7l3 3M17.5 3.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6.6-1.4ZM7 4.5l.5 1 1 .5-1 .5-.5 1-.5-1-1-.5 1-.5.5-1Z',
    chevron: 'M9 6l6 6-6 6',
    down: 'M6 9l6 6 6-6',
    info: 'M12 8v0M12 11v6M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
    alert: 'M12 9v4M12 16.5v0M10.3 4.9 3.3 17a2 2 0 0 0 1.7 3h14a2 2 0 0 0 1.7-3l-7-12.1a2 2 0 0 0-3.4 0Z',
    lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
    users: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.5 19a5.5 5.5 0 0 1 11 0M16 11a2.5 2.5 0 1 0-.5-4.9M17 14.2a4.5 4.5 0 0 1 3.5 4.3',
    user: 'M12 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM5 20a7 7 0 0 1 14 0',
    grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
    edit: 'M5 19l1-4L16.5 4.5l3 3L9 18l-4 1ZM14.5 6.5l3 3',
    key: 'M14.5 9.5a3.5 3.5 0 1 1-3.3 4.7L8 14.5v2H6v2H3.5v-2.6l5.4-5.4a3.5 3.5 0 0 1 5.6-1ZM16 8.2v0',
    bolt: 'M13 3 5 13.5h6l-1 7.5 8-10.5h-6l1-7.5Z',
    cloud: 'M7 18.5a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.6 1.2 3.4 3.4 0 0 1-.5 6.8H7Z',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l4.5 4.5',
    flag: 'M6 21V4M6 5h11l-2 3.5 2 3.5H6',
    star: 'M12 4l2.4 5 5.6.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.6-.8L12 4Z',
    list: 'M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h0M4.5 12h0M4.5 17.5h0',
    moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z',
    doc: 'M6 3.5h12v17H6zM9 8h6M9 11.5h6M9 15h4',
    undo: 'M8 8H4V4M4 8a8 8 0 1 1-1.5 6',
    eye: 'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
    stop: 'M7 7h10v10H7z',
    play: 'M8 5.5v13l10.5-6.5L8 5.5Z',
    shield: 'M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6l-7-2.5ZM9 12l2.2 2.2L15.2 10',
    globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3.5 12h17M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.500 5.6 12 3Z',
    chip: 'M8 8h8v8H8zM10 4v4M14 4v4M10 16v4M14 16v4M4 10h4M4 14h4M16 10h4M16 14h4',
    menu: 'M4 7h16M4 12h16M4 17h16',
    sprout: 'M12 20v-8M12 12c0-3.5-2.5-6-6.5-6 0 3.8 2.6 6 6.5 6ZM12 13.5c0-3.3 2.4-5.7 6.5-5.7 0 3.6-2.5 5.7-6.5 5.7ZM7 20h10',
    compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM15.5 8.5l-2 5-5 2 2-5 5-2Z',
    cap: 'M2.5 9.5 12 5l9.5 4.5L12 14 2.5 9.5ZM6.5 11.5v4c1.5 1.6 3.4 2.4 5.5 2.4s4-.8 5.5-2.4v-4M21 9.5v5',
    layers: 'M12 4 3.5 8.5 12 13l8.5-4.5L12 4ZM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5',
    check2: 'M4 12.5l4 4L18 6.5M14 16.5l1.5 1.5 4.5-5',
    swap: 'M7 7h12l-3-3M17 17H5l3 3',
    table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14',
  };
  // 미리 정한 SVG 글(사용자 입력 아님)을 요소로
  S.svg = (markup) => { const t = root.document.createElement('template'); t.innerHTML = String(markup).trim(); return t.content.firstChild; };
  S.icon = (name, size) => {
    const d = ICONS[name] || ICONS.info;
    return h('svg', { viewBox: '0 0 24 24', width: size || 18, height: size || 18, class: 'ic', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      h('path', { d, pathLength: 100 }));
  };
  // 둥근 사각형 아이콘 타일
  S.tile = (name, tone, size) => h('span', { class: 'tile tile-' + (tone || 'blue'), style: size ? { '--tile': size + 'px' } : null }, S.icon(name, Math.round((size || 32) * 0.56)));

  // ── 복사 ─────────────────────────────────────────────────────────────
  S.copy = async (text) => {
    try {
      await root.navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = h('textarea', { value: text, class: 'offscreen', readOnly: true });
      doc.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = doc.execCommand('copy'); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  };

  // ── 파일 저장: 일반 웹에서는 내려받기, Claude 아티팩트 안에서는 저장 기능 사용 ──
  let downloadsCap;
  S.save = async (filename, data, mime) => {
    if (S.env.artifact) {
      try {
        if (downloadsCap === undefined) downloadsCap = await root.claude.use('downloads');
        if (downloadsCap) {
          await downloadsCap.save({ filename, data });
          return { ok: true };
        }
      } catch (e) {
        if (e && e.code === 'declined') return { ok: false, declined: true };
      }
      return { ok: false, unavailable: true };
    }
    try {
      const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: filename, class: 'offscreen' });
      doc.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 2000);
      return { ok: true };
    } catch (e) {
      return { ok: false };
    }
  };

  // 브라우저 저장소(막혀 있어도 동작하도록 감싼다)
  const mem = {};
  S.ls = {
    get(key) { try { const v = root.localStorage.getItem(key); return v == null ? (key in mem ? mem[key] : null) : v; } catch (e) { return key in mem ? mem[key] : null; } },
    set(key, val) { mem[key] = val; try { root.localStorage.setItem(key, val); return true; } catch (e) { return false; } },
    del(key) { delete mem[key]; try { root.localStorage.removeItem(key); } catch (e) { /* 저장소 사용 불가 */ } },
  };
  S.ss = {
    get(key) { try { return root.sessionStorage.getItem(key); } catch (e) { return null; } },
    set(key, val) { try { root.sessionStorage.setItem(key, val); } catch (e) { /* 무시 */ } },
    del(key) { try { root.sessionStorage.removeItem(key); } catch (e) { /* 무시 */ } },
  };
})(typeof window !== 'undefined' ? window : globalThis);
