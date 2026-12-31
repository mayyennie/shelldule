// The small floating focus timer. It pops out of the Focus Nook and stays on top,
// so the countdown (and a little cheering) comes with you to other apps.
(async function () {
  const api = window.companion;
  const G = window.LCGame;
  const { esc, icon } = window.UI;

  const root = document.getElementById('app');
  let state = await api.getState();
  let line = '';
  let lineTimer = null;
  let hop = false;
  const mem = { last: Date.now() }; // what the pet has said this round

  const phaseLabel = (f) => (f.phase === 'idle' ? 'Ready to focus'
    : f.paused ? 'Paused'
      : f.phase === 'work' ? `Focus · round ${(f.round || 0) + 1}`
        : f.phase === 'long' ? 'Long break' : 'Short break');

  function left() {
    const f = state.focus;
    return f.phase === 'idle' ? state.settings.focus.work * 60000 : UI.focusLeft(state);
  }
  function pct() {
    const f = state.focus;
    if (f.phase === 'idle') return 0;
    const total = (f.minutes || state.settings.focus.work) * 60000;
    return Math.max(0, Math.min(100, Math.round((1 - left() / total) * 100)));
  }

  function html() {
    const st = state.settings;
    const f = state.focus;
    const idle = f.phase === 'idle';
    const work = f.phase === 'work';
    const eyes = idle || work ? 'open' : 'happy';
    const btns = idle
      ? `<button class="btn primary small" data-act="start">${icon('play')} Start ${st.focus.work} min</button>`
      : `${f.paused ? `<button class="icon-btn" data-act="resume" title="Resume" aria-label="Resume">${icon('play')}</button>` : `<button class="icon-btn" data-act="pause" title="Pause" aria-label="Pause">${icon('pause')}</button>`}
         <button class="icon-btn" data-act="skip" title="${work ? 'Skip to break' : 'End break'}" aria-label="${work ? 'Skip to break' : 'End break'}">${icon('skip')}</button>
         <button class="icon-btn" data-act="stop" title="Stop" aria-label="Stop">${icon('stop')}</button>`;
    return `<div class="card timer ${idle ? 'idle' : work ? 'work' : 'rest'} ${f.paused ? 'paused' : ''}">
      <header>
        <b>${esc(phaseLabel(f))}</b>
        <button class="icon-btn" data-act="planner" title="Open the Focus Nook" aria-label="Open the Focus Nook">${icon('book')}</button>
        <button class="icon-btn" data-act="hide" title="Close the timer" aria-label="Close the timer">${icon('x')}</button>
      </header>
      <div class="main">
        <button class="pet ${hop ? 'hop' : ''}" data-act="cheer" title="Cheer me on!" aria-label="Ask ${esc(st.petNames[st.activePet])} to cheer you on">
          <img src="${UI.petURL(state, 2, { eyes: line ? 'happy' : eyes, prop: window.LCActions.studyingWith(state), propFrame: mem.flip ? 1 : 0 })}" alt="">
        </button>
        <div class="right">
          <div class="clock" data-clock>${UI.mmss(left())}</div>
          <div class="bar"><span data-bar style="width:${pct()}%"></span></div>
          <div class="btns">${btns}</div>
        </div>
      </div>
      <div class="say ${line ? 'on' : ''}" aria-live="polite">${esc(line || `${st.petNames[st.activePet]} is here with you.`)}</div>
    </div>`;
  }

  function render() {
    UI.applyTheme(state);
    UI.keepInputs(root, () => { root.innerHTML = html(); });
  }

  /** The pet says something kind, and does a little hop. */
  function cheer(text) {
    const f = state.focus;
    const list = f.phase === 'short' || f.phase === 'long' ? G.LINES.breakCheer : G.LINES.focusCheer;
    line = text || G.pick(list, state.settings.userName);
    hop = true;
    mem.last = Date.now();
    render();
    clearTimeout(lineTimer);
    setTimeout(() => { hop = false; render(); }, 600);
    lineTimer = setTimeout(() => { line = ''; render(); }, 6000);
  }

  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    switch (el.dataset.act) {
      case 'start': api.dispatch({ type: 'focus/start' }); break;
      case 'pause': api.dispatch({ type: 'focus/pause' }); break;
      case 'resume': api.dispatch({ type: 'focus/resume' }); break;
      case 'skip': api.dispatch({ type: 'focus/skip' }); break;
      case 'stop': api.dispatch({ type: 'focus/stop' }); break;
      case 'planner': api.command('openPlanner', { tab: 'focus' }); break;
      case 'hide': api.command('hideTimer'); break;
      case 'cheer': cheer(); break;
      default: break;
    }
  });

  // Resize from the corner grip; the clock and pet grow with the window.
  const BASE = { w: 268, h: 190 };
  const A = window.LCActions;
  function scale() {
    const s = Math.min(window.innerWidth / BASE.w, window.innerHeight / BASE.h);
    document.documentElement.style.setProperty('--s', Math.max(0.7, Math.min(2.4, s)).toFixed(3));
    document.documentElement.classList.toggle('tiny', window.innerHeight < 160);
  }
  window.addEventListener('resize', scale);
  scale();
  const grip = document.getElementById('grip');
  let drag = null;
  const clampW = (v) => Math.max(A.TIMER_MIN.w, Math.min(A.TIMER_MAX.w, Math.round(v)));
  const clampH = (v) => Math.max(A.TIMER_MIN.h, Math.min(A.TIMER_MAX.h, Math.round(v)));
  grip.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    drag = { x: e.screenX, y: e.screenY, w: window.innerWidth, h: window.innerHeight, raf: 0 };
  });
  grip.addEventListener('pointermove', (e) => {
    if (!drag || drag.raf) return;
    const w = clampW(drag.w + e.screenX - drag.x);
    const h = clampH(drag.h + e.screenY - drag.y);
    drag.raf = requestAnimationFrame(() => { if (drag) drag.raf = 0; });
    api.command('timerResize', { width: w, height: h });
  });
  const endDrag = (e) => {
    if (!drag) return;
    const w = clampW(drag.w + e.screenX - drag.x);
    const h = clampH(drag.h + e.screenY - drag.y);
    drag = null;
    api.command('timerResize', { width: w, height: h, save: true });
  };
  grip.addEventListener('pointerup', endDrag);
  grip.addEventListener('pointercancel', endDrag);

  api.onState((s) => {
    const was = state.focus.phase;
    state = s;
    render();
    if (was !== s.focus.phase) {
      if (s.focus.phase === 'work') cheer("Let's do this! I'm right here with you.");
      else if (s.focus.phase === 'idle') cheer(was === 'work' ? 'Great session! Rest up.' : 'Nice work today!');
      else cheer();
    }
  });
  setInterval(() => {
    const c = root.querySelector('[data-clock]');
    if (c) c.textContent = UI.mmss(left());
    const b = root.querySelector('[data-bar]');
    if (b) b.style.width = pct() + '%';
    // Encouragement halfway, near the end, and every 5 minutes while you focus.
    const due = UI.focusCheerDue(state, mem);
    if (due) cheer(due);
    // reading: turn a page every few seconds
    const img = root.querySelector('.pet img');
    if (img && window.LCActions.studyingWith(state) === 'book') {
      const flip = Math.floor(Date.now() / 1000) % 7 === 0;
      if (flip !== !!mem.flip) {
        mem.flip = flip;
        img.src = UI.petURL(state, 2, { eyes: line ? 'happy' : 'open', prop: 'book', propFrame: flip ? 1 : 0 });
      }
    }
  }, 1000);
  render();
})();
