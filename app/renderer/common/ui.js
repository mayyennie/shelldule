// Small helpers shared by the windows: escaping, pixel pictures, icons, formatting.
(function () {
  const S = window.LCSprites;
  const P = window.LCPlan;
  const A = window.LCActions;

  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const urlCache = new Map();
  function gridURL(key, makeGrid, scale) {
    const k = key + '@' + scale;
    if (urlCache.has(k)) return urlCache.get(k);
    const grid = makeGrid();
    if (!grid) return '';
    const c = document.createElement('canvas');
    c.width = grid[0].length * scale;
    c.height = grid.length * scale;
    S.drawGrid(c.getContext('2d'), grid, 0, 0, scale);
    const url = c.toDataURL('image/png');
    if (urlCache.size > 400) urlCache.clear();
    urlCache.set(k, url);
    return url;
  }

  /** Picture of a companion. opts: { pet, design, outfit, eyes, mouth, pose, look, prop, propFrame } */
  function petURL(state, scale, opts = {}) {
    const pet = opts.pet || state.settings.activePet;
    const design = opts.design || state.settings.petDesigns[pet];
    const outfit = opts.outfit || A.activeOutfit(state, pet);
    const o = { pet, design, outfit, eyes: opts.eyes || 'open', mouth: opts.mouth, pose: opts.pose, look: opts.look || 0, prop: opts.prop || '', propFrame: opts.propFrame || 0 };
    return gridURL('pet:' + JSON.stringify(o), () => S.compose(o), scale);
  }
  function iconURL(kind, id, scale) {
    return gridURL(kind + ':' + id, () => S.picture(kind, id), scale);
  }
  function outfitURL(id, scale) {
    return gridURL('outfit:' + id, () => {
      const o = S.outfitPicture(id);
      if (!o) return null;
      // crop to the drawn area
      let x0 = 99, y0 = 99, x1 = -1, y1 = -1;
      o.pic.forEach((row, y) => row.forEach((c, x) => { if (c) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }));
      return o.pic.slice(y0, y1 + 1).map((r) => r.slice(x0, x1 + 1));
    }, scale);
  }

  // Simple line icons (24x24).
  const PATHS = {
    star: '<path d="m12 3.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    sprout: '<path d="M12 21v-8M12 13c0-4 3-6 7-6 0 4-3 6-7 6zM12 15c0-3-2-5-6-5 0 3 2 5 6 5z"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/>',
    paw: '<circle cx="7" cy="9" r="2"/><circle cx="17" cy="9" r="2"/><circle cx="10" cy="5" r="2"/><circle cx="14" cy="5" r="2"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5c0 2-2 3-4 2-2 1-4 0-4-2z"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6v4H9z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    popout: '<path d="M14 4h6v6M20 4l-8 8M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
    game: '<path d="M7 7h10a5 5 0 0 1 5 5v1a4 4 0 0 1-7.2 2.4L14 14h-4l-.8 1.4A4 4 0 0 1 2 13v-1a5 5 0 0 1 5-5z"/><path d="M7 10v4M5 12h4"/><circle cx="16" cy="11" r=".6"/><circle cx="18" cy="13" r=".6"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2v.5h5V16c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/>',
    pin: '<path d="M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v8"/>',
    book: '<path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4V4zM5 16a4 4 0 0 1 4-4h10"/>',
    play: '<path d="M7 5l12 7-12 7V5z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    skip: '<path d="M6 5l9 7-9 7V5zM18 5v14"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    steps: '<path d="M3.5 6.5l1.5 1.5 3-3M11 7h10M3.5 13.5l1.5 1.5 3-3M11 14h10M4 20h4M11 20h10"/>',
    drop: '<path d="M12 3.5s6 6.4 6 10.8a6 6 0 0 1-12 0c0-4.4 6-10.8 6-10.8z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2 2.3"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 21h4"/>',
    heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    repeat: '<path d="M4 12V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 12v3a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    pin2: '<path d="M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
    bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6l1-7z"/>',
    home: '<path d="M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-6h4v6"/>',
    moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 3v5h5M4 13a8 8 0 0 0 14.3 4.9L20 16M20 21v-5h-5"/>',
    ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
    sound: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="15.5" cy="9.5" r="1.5"/><path d="M3 16l5-5 4 4 3-3 6 6"/>',
    music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    sliders: '<path d="M5 4v6M5 14v6M12 4v3M12 11v9M19 4v9M19 17v3M3 10h4M10 7h4M17 13h4"/>',
    phone: '<path d="M4.5 13.5c4.5-3.4 10.5-3.4 15 0l-1.6 2.8-3.2-1.1v-2.4a8.5 8.5 0 0 0-5.4 0v2.4l-3.2 1.1z"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10.5l5-3v9l-5-3"/>',
  };

  // Arrows are drawn as crisp pixel chevrons, to match the pixel pets.
  const CHEVRON = [[1, 0, 2, 1], [2, 1, 2, 1], [3, 2, 2, 1], [4, 3, 2, 2], [3, 5, 2, 1], [2, 6, 2, 1], [1, 7, 2, 1]]; // points right, 7x8
  const PIX = {
    right: { box: '0 0 7 8', cells: CHEVRON },
    left: { box: '0 0 7 8', cells: CHEVRON.map(([x, y, w, h]) => [7 - x - w, y, w, h]) },
    down: { box: '0 0 8 7', cells: CHEVRON.map(([x, y, w, h]) => [y, x, h, w]) },
    up: { box: '0 0 8 7', cells: CHEVRON.map(([x, y, w, h]) => [y, 7 - x - w, h, w]) },
  };
  function icon(name) {
    const px = PIX[name];
    if (px) {
      const d = px.cells.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h-${w}z`).join('');
      return `<svg class="pix" viewBox="${px.box}" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="${d}"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
  }

  // Light or dark: the saved choice, or the computer's own setting for "system".
  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let themed = null;
  function modeOf(state) {
    const m = state.settings.mode;
    if (m === 'light' || m === 'dark') return m;
    return darkQuery && darkQuery.matches ? 'dark' : 'light';
  }
  function applyTheme(state) {
    themed = state;
    const root = document.documentElement;
    const G = window.LCGame;
    const theme = state.settings.theme;
    root.dataset.theme = G && G.THEMES[theme] ? theme : 'peach';
    root.dataset.mode = modeOf(state);
  }
  if (darkQuery) darkQuery.addEventListener('change', () => { if (themed) applyTheme(themed); });
  const today = () => P.dateKey(new Date());
  const time = (state, t) => P.formatTime(t, state.settings.use24h);
  function tagChip(state, id) {
    const t = A.tagOf(state, id);
    return t ? `<span class="chip muted"><span class="dot" style="background:${t.color}"></span>${esc(t.name)}</span>` : '';
  }
  function tagColor(state, id) {
    const t = A.tagOf(state, id);
    return t ? t.color : null;
  }

  // A button or checkbox without an id is found again by its tag, data-* attributes and label.
  function focusKey(el) {
    const data = Object.entries(el.dataset).sort().map(([k, v]) => `${k}=${v}`).join('&');
    const label = el.getAttribute('aria-label') || '';
    return data || label ? `${el.tagName}|${data}|${label}` : '';
  }
  // The same kind of control (say, any to-do checkbox), for when the exact one has gone.
  const kindKey = (el) => `${el.tagName}|${Object.keys(el.dataset).sort().join('&')}`;

  /** Re-render without losing what someone is typing, or where the keyboard was. */
  function keepInputs(root, fn) {
    const active = document.activeElement;
    const activeId = active && root.contains(active) && active.id;
    const key = !activeId && active && active !== root && root.contains(active) ? focusKey(active) : '';
    const same = key ? [...root.querySelectorAll(active.tagName)].filter((el) => focusKey(el) === key) : [];
    const nth = same.indexOf(active);
    const kind = key ? kindKey(active) : '';
    const nthKind = kind ? [...root.querySelectorAll(active.tagName)].filter((el) => kindKey(el) === kind).indexOf(active) : -1;
    const sel = activeId && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
    const values = {};
    root.querySelectorAll('input[id]:not([type=checkbox]):not([type=radio]), textarea[id], select[id]').forEach((el) => { values[el.id] = el.value; });
    fn();
    for (const [id, v] of Object.entries(values)) {
      const el = document.getElementById(id);
      // data-reset fields show the saved value, unless someone is typing in them right now
      if (el && (el.dataset.reset !== '1' || id === activeId) && el.value !== v) el.value = v;
    }
    if (activeId) {
      const el = document.getElementById(activeId);
      if (el) {
        el.focus();
        if (sel && typeof el.setSelectionRange === 'function') { try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* ignore */ } }
      }
    } else if (key) {
      const again = [...root.querySelectorAll(active.tagName)].filter((el) => focusKey(el) === key);
      const kin = [...root.querySelectorAll(active.tagName)].filter((el) => kindKey(el) === kind && Object.keys(el.dataset).length);
      // The same control if it's still there; otherwise the next one like it (the next to-do, say).
      const el = again.length ? again[Math.max(0, Math.min(nth, again.length - 1))] : kin[Math.max(0, Math.min(nthKind, kin.length - 1))];
      if (el) el.focus({ preventScroll: true });
    }
  }

  function mmss(ms) {
    const total = Math.max(0, Math.round(ms / 1000));
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }
  function focusLeft(state) {
    const f = state.focus;
    if (f.phase === 'idle') return 0;
    return f.paused ? f.remaining || 0 : Math.max(0, (f.endsAt || 0) - Date.now());
  }

  /**
   * Should the pet cheer you on right now? Halfway through a round, in its last 5 minutes,
   * and every 5 minutes in between. mem remembers what was said this round. Returns a line, or ''.
   */
  function focusCheerDue(state, mem, now = Date.now()) {
    const f = state.focus;
    if (f.phase !== 'work' || f.paused) return '';
    const G = window.LCGame;
    const total = (f.minutes || state.settings.focus.work) * 60000;
    const left = focusLeft(state);
    if (mem.round !== f.round) Object.assign(mem, { round: f.round, half: false, end: false, last: Math.max(mem.last || 0, now - 60000) });
    if (!mem.half && total >= 10 * 60000 && left <= total / 2) { mem.half = true; mem.last = now; return G.pick(G.LINES.focusHalf, state.settings.userName); }
    if (!mem.end && total > 6 * 60000 && left <= 5 * 60000) { mem.end = true; mem.last = now; return G.pick(G.LINES.focusEnd, state.settings.userName); }
    if (now - (mem.last || 0) >= 5 * 60000) { mem.last = now; return G.pick(G.LINES.focusCheer, state.settings.userName); }
    return '';
  }

  window.UI = { esc, petURL, iconURL, outfitURL, icon, applyTheme, modeOf, today, time, tagChip, tagColor, keepInputs, mmss, focusLeft, focusCheerDue };
})();
