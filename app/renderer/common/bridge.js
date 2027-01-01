/*
 * Inside the app, preload.js provides window.companion.
 * Opened in a plain browser (for previewing the pages), this stand-in keeps the
 * data in localStorage instead, so the planner and pet can still be tried out.
 */
(function () {
  if (window.companion) return;
  const KEY = 'shelldule-web';
  const A = window.LCActions;
  const P = window.LCPlan;
  const G = window.LCGame;
  // Preview only: add ?all to the address (or run it once; it's remembered) to see every companion and skin.
  const ALL_KEY = 'little-companion-preview-all';
  // (unlock-all is off in the browser version)
  if (/[?&]all=0\b/.test(location.search)) localStorage.removeItem(ALL_KEY);
  const showAll = (s) => {
    return s;
    s.unlocked.pets = [s.settings.activePet].concat(G.PET_ORDER.filter((p) => p !== s.settings.activePet));
    s.unlocked.skins = Object.keys(G.SKINS);
    return s;
  };
  const load = (raw) => showAll(A.normalize(raw));
  let state;
  try { state = load(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { state = load(null); }
  const listeners = { state: [], pet: [], command: [] };
  const save = () => localStorage.setItem(KEY, JSON.stringify(state));
  const on = (list, cb) => { list.push(cb); return () => list.splice(list.indexOf(cb), 1); };

  window.companion = {
    preview: true,
    platform: 'web',
    getState: async () => state,
    dispatch: async (action) => {
      const was = state.settings.holidayRegion;
      let r = A.reduce(state, action, Date.now());
      // Public holidays download only in the desktop app (Google's holiday calendars can't be read from a web page).
      // Singapore's and Malaysia's are built in (shared/days.js), so they work here too.
      const region = r.state.settings.holidayRegion;
      if (r.changed && region !== was && P.HOLIDAY_REGIONS[region] && !(window.LCDays && window.LCDays.hasBuiltIn(region))) {
        r = Object.assign({}, r, { state: A.reduce(r.state, { type: 'system/holidays', error: 'Holidays load in the desktop app.' }, Date.now()).state });
      }
      if (r.changed) {
        state = r.state;
        save();
        listeners.state.forEach((cb) => cb(state));
        r.effects.forEach((fx) => listeners.pet.forEach((cb) => cb(fx)));
      }
      return { effects: r.effects };
    },
    command: async (name, payload) => {
      if (name === 'openPlanner') { location.href = '../planner/planner.html#' + ((payload && payload.tab) || ''); return null; }
      if (name === 'petGetPos') return [0, 0];
      if (name === 'appInfo') return { version: 'web', packaged: false, platform: 'web', hotkey: 'Ctrl + Shift + Space', google: { ready: false, note: 'Google sign-in only works in the Windows app.' } };
      if (name.startsWith('google')) return { error: 'Google sign-in only works in the Windows app.' };
      if (name === 'exportData' || name === 'importData') return { error: 'Moving your data only works in the Windows app.' };
      if (name === 'openGame') { location.href = `../games/${payload && ['blaster', 'memory'].includes(payload.game) ? payload.game : 'football'}.html?v=526697c`; return null; }
      // Back to where you came from, or to Play Corner if the game was opened straight from a link.
      if (name === 'closeGame') { if (history.length > 1) history.back(); else location.href = '../planner/planner.html#games'; return null; }
      // The study call takes over the page: first a little card while your friends pick up, then the call in its place.
      // Leave (or Hang up) comes back to the Focus Nook.
      if (name === 'openCall') { location.href = '../call/ring.html?v=526697c'; return null; }
      if (name === 'joinCall') { location.replace('../call/call.html?v=526697c'); return null; }
      if (name === 'closeCall' || name === 'closeRing') { if (history.length > 1) history.back(); else location.href = '../planner/planner.html#focus'; return null; }
      if (name === 'addFeed' || name === 'syncFeeds') return { error: 'Calendar links only work in the Windows app. Here, you can drop an .ics file instead.' };
      if (name === 'openLink') { window.open(payload.url, '_blank', 'noopener'); return null; }
      // In the preview, the floating timer opens as a small browser pop-up.
      if (name === 'popTimer') { window.open('../timer/timer.html?v=526697c', 'shelldule-timer', 'popup=yes,width=268,height=190'); return null; }
      if (name === 'hideTimer') { if (window.name === 'shelldule-timer') window.close(); return null; }
      if (name === 'timerResize') { if (window.name === 'shelldule-timer') window.resizeTo(payload.width + window.outerWidth - window.innerWidth, payload.height + window.outerHeight - window.innerHeight); return null; }
      return null;
    },
    onState: (cb) => on(listeners.state, cb),
    onPetEvent: (cb) => on(listeners.pet, cb),
    onCommand: (cb) => on(listeners.command, cb),
  };

  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    state = load(JSON.parse(e.newValue));
    listeners.state.forEach((cb) => cb(state));
  });
})();
