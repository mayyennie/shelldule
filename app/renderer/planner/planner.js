// The planner: plan days and weeks, deadlines, habits and focus, and look after your companion.
(async function () {
  const api = window.companion;
  const P = window.LCPlan;
  const G = window.LCGame;
  const A = window.LCActions;
  const D = window.LCDays;
  const S = window.LCSprites;
  const { esc, icon } = window.UI;

  const nav = document.getElementById('nav');
  const main = document.getElementById('main');
  const modalRoot = document.getElementById('modal-root');
  const toastEl = document.getElementById('toast');

  const TABS = [
    ['home', 'Pet Yard', 'home'],
    ['today', "Today's Plan", 'clock'],
    ['week', 'Plan Ahead', 'calendar'],
    ['deadlines', 'Deadline Dash', 'flag'],
    ['focus', 'Focus Nook', 'timer'],
    ['habits', 'Habit Garden', 'sprout'],
    ['games', 'Play Corner', 'game'],
    ['achievements', 'Trophy Shelf', 'trophy'],
  ];
  const MODES = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon'], ['system', 'Auto', 'monitor']];
  // A colour theme's dot: pastel on the left, neon on the right.
  const themeDot = (id) => {
    const sw = (G.THEMES[id] && G.THEMES[id].swatch) || ['#ccc', '#999'];
    return `<span class="theme-dot" style="background:linear-gradient(135deg, ${sw[0]} 50%, ${sw[1]} 50%)"></span>`;
  };
  // Where people find the link to their calendar.
  const CAL_HELP = [
    ['Google', [
      'Open Google Calendar on a computer and go to Settings.',
      'On the left, under “Settings for my calendars”, click your calendar.',
      'Scroll to “Integrate calendar” and copy “Secret address in iCal format”.',
    ], [['Open Google Calendar settings', 'https://calendar.google.com/calendar/r/settings']]],
    ['Outlook', [
      'Open Outlook on the web and go to Settings, Calendar, Shared calendars.',
      'Under “Publish a calendar”, pick your calendar and “Can view all details”, then Publish.',
      'Copy the ICS link. (Some work accounts have this turned off.)',
    ], [['Outlook.com', 'https://outlook.live.com/calendar/0/options/calendar/SharedCalendars'], ['Work or school', 'https://outlook.office.com/calendar/options/calendar/SharedCalendars']]],
    ['Apple', [
      'In the Calendar app, right-click your calendar and choose Share Calendar.',
      'Tick “Public Calendar” and copy the link. It starts with webcal://',
    ], []],
    ['School', [
      'Canvas: Calendar, then “Calendar Feed” at the bottom right.',
      'Moodle: Calendar, then “Export calendar” and “Get calendar URL”.',
      'Other portals: look for “Subscribe”, “iCal” or “Calendar feed”.',
    ], []],
  ];
  const PRIORITY = [['low', 'Low'], ['normal', 'Normal'], ['high', 'Important']];
  const SIZES = [['Small', 3], ['Medium', 4], ['Large', 5], ['Huge', 6]];
  // How often a reminder can pop up, and the names of the ready-made ones.
  const NUDGE_MINS = [15, 20, 30, 45, 60, 90, 120, 180, 240];
  const NUDGE_NAMES = { water: 'Water', stretch: 'Stretch', eyes: 'Rest eyes', posture: 'Sit straight', walk: 'Walk' };
  const nudgeName = (r) => (r.kind === 'custom' ? r.label : NUDGE_NAMES[r.kind]);
  const nudgeOptions = (every) => (NUDGE_MINS.includes(every) ? NUDGE_MINS : [...NUDGE_MINS, every].sort((a, b) => a - b))
    .map((m) => `<option value="${m}" ${m === every ? 'selected' : ''}>${m < 60 || m % 60 ? `${m} min` : `${m / 60} h`}</option>`).join('');
  const HABIT_IDEAS = ['Drink water', 'Read 20 min', 'Exercise', 'Review notes', 'Stretch', 'Journal', 'Sleep before 12'];
  const HOUR_PX = 46;
  const TODO_MIN = 30; // how long a timed to-do looks on the schedule

  let state = await api.getState();
  let version = '';
  let gInfo = { ready: false, note: '', signedIn: false }; // is Google sign-in set up in this copy of Shelldule, and are you signed in?
  let safer = null; // extra backups, from the desktop app: { can, on, place, last, error } (null in the browser version)
  /** Ask the desktop app how extra backups are doing, and show it if it changed. */
  const loadSafer = () => api.command('saferInfo').then((i) => {
    const was = JSON.stringify(safer);
    safer = i && typeof i === 'object' && !i.error ? i : null;
    if (JSON.stringify(safer) !== was && (view.tab === 'settings' || view.tab === 'home') && !modal) render();
  }).catch(() => {});
  const view = { tab: 'boot', signin: null, siKeep: true, day: UI.today(), showDoneDeadlines: false, habitDays: [], calHelp: 0, feedBusy: false, gBusy: '', anchor: null, openSteps: new Set(), weekOpen: new Set(), noteDay: null };
  // The Home page's companion: what they're saying and doing right now.
  const home = { greetPart: '', greetWord: '', tips: new Set(), started: false, asked: '', askTimer: null };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // First-time tips on the Home page: small pop-ups from your companion, one at a time.
  const TIPS = [
    ['pat', 'pet', "Hi, I'm NAME! Rub your cursor back and forth over me for pats."],
    ['boop', 'pet', 'Click me to boop my nose. Hehe.'],
    ['sit', 'chair', "Click the SEAT and I'll sit down. You can also drag me onto it! I sit still there, so pats are easy."],
    ['ball', 'ball', "Wanna play? Drag the ball and let go to throw it. I'll bring it back!"],
    ['feed', 'tray', "I'm a little hungry... Drag a snack from your tray and hold it out for me!"],
    ['garden', 'garden', 'This is our flower bed! Each area grows a flower when you finish its to-dos. Click it to see them up close.'],
  ];
  const HELP_UNTIL = 5; // the light bulb stays on the yard until this level
  const HELP = [
    ['Pat', 'Rub your cursor over NAME'],
    ['Boop', 'Click NAME'],
    ['Fist bump', 'Click the paw NAME holds up'],
    ['Sit', 'Click the SEAT'],
    ['Fetch', 'Throw the toy. NAME brings it back'],
    ['Snack', 'Hold one out, wave it, or let go to drop it'],
    ['Garden', 'Click the flower bed to see your areas grow'],
    ['Games', 'Open Play Corner'],
  ];
  let modal = null; // the open edit form, if any

  // ---------- small helpers ----------
  const today = () => UI.today();
  const st = () => state.settings;
  const petName = () => st().petNames[st().activePet];
  const fmt = (key, o) => P.formatDate(key, o);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const prettyKey = (k) => k.replace('CommandOrControl', api.platform === 'darwin' ? 'Cmd' : 'Ctrl').replace(/\+/g, ' + ');
  const dayOrder = () => (st().weekStartsOn === 0 ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0]);
  const colorStyle = (c) => (c ? `style="--c:${c}"` : '');
  const leadName = (n) => (n === 0 ? 'When it starts' : n === 60 ? '1 hour before' : `${n} min before`);
  /** The event form's reminder choices: off, when it starts, or some minutes before. */
  function leadOptions(d) {
    const cur = d.remind === false ? 'off' : String(A.eventLead(state, d));
    return [['off', 'No reminder'], ...A.LEADS.map((n) => [String(n), leadName(n)])]
      .map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('');
  }

  function tagOptions(selected) {
    return `<option value="">No area</option>${state.tags.map((t) => `<option value="${t.id}" ${t.id === selected ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}`;
  }
  function dayChips(attr, selected) {
    return `<div class="daychips">${dayOrder().map((d) => `<label><input type="checkbox" data-${attr}="${d}" ${selected.includes(d) ? 'checked' : ''}><span>${P.DAY_SHORT[d]}</span></label>`).join('')}</div>`;
  }
  function dayTitle(d) {
    const t = today();
    if (d === t) return 'Today';
    if (d === P.addDays(t, 1)) return 'Tomorrow';
    if (d === P.addDays(t, -1)) return 'Yesterday';
    return fmt(d, { long: true });
  }
  function ago(ms) {
    if (!ms) return 'never';
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    const h = Math.round(m / 60);
    return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
  }
  const isDark = () => UI.modeOf(state) === 'dark';
  const meta = (parts) => {
    const inner = parts.filter(Boolean).join('');
    return inner ? `<div class="meta">${inner}</div>` : '';
  };

  // ---------- toasts ----------
  const toasts = [];
  let toastTimer = null;
  function toast(text) {
    toasts.push(text);
    if (!toastTimer) nextToast();
  }
  function nextToast() {
    const text = toasts.shift();
    if (!text) { toastEl.hidden = true; toastTimer = null; return; }
    toastEl.textContent = text;
    toastEl.hidden = false;
    toastTimer = setTimeout(nextToast, 3200);
  }

  /** Send a change, then tell the person about anything special that happened. */
  async function act(action) {
    const res = await api.dispatch(action);
    for (const fx of (res && res.effects) || []) {
      if (fx.type === 'achievement') {
        // Straight to the prize pick, unless a form is open: then it waits on the Trophy Shelf.
        if (modal) toast(`Achievement unlocked: ${fx.name}! Pick your prize on the Trophy Shelf.`);
        else setTimeout(() => { if (!modal) openPrize(); }, 700);
      }
      else if (fx.type === 'levelup') toast(`${petName()} reached level ${fx.level}!`);
      else if (fx.type === 'reward') toast(`+${fx.xp} XP${fx.treats.length ? ' and ' + fx.treats.map((t) => G.TREATS[t].name).join(', ') : ''}`);
      else if (fx.type === 'habit' && fx.allDone) toast(`All of today's habits done! +1 ${G.TREATS[fx.treats[0]] ? G.TREATS[fx.treats[0]].name : 'treat'}`);
      else if (fx.type === 'no-treat') toast('None of those left. Finish to-dos to earn more treats!');
      else if (fx.type === 'fed' && view.tab !== 'home') toast(fx.favorite ? `${petName()} loves that one!` : `${petName()} enjoyed the snack.`);
      else if (fx.type === 'box') toast(`Level ${fx.level} surprise! A mystery box is ready to open in Settings.`);
      else if (fx.type === 'gift') {
        const what = fx.reward[0] === 'outfit' ? `${fx.rewardName}! Try it on in Dress up.` : fx.reward[0] === 'treat' ? `a new snack, ${fx.rewardName.toLowerCase()}!` : fx.reward[0] === 'seat' ? `a ${fx.rewardName.toLowerCase()} for your yard! Pick it in Settings, Look.` : fx.reward[0] === 'toy' ? `a ${fx.rewardName.toLowerCase()}! Pick it in the toy box on Home.` : `${fx.rewardName}!`;
        toast(`Level ${fx.level} surprise! A mystery gift: ${what}`);
      }
      else if (fx.type === 'added') toast(`Added ${fx.kind === 'todo' ? 'to-do' : fx.kind}: ${fx.title}`);
      else if (fx.type === 'top3') {
        const full = fx.count >= A.TOP3_MAX;
        toast(`${full ? 'Your top 3 are done!' : 'All your picks for today are done!'} +${fx.xp} XP${fx.treats.length ? ' and a ' + G.TREATS[fx.treats[0]].name.toLowerCase() : ''}`);
        if (view.tab === 'home') yard.say(G.pick(full ? ['Top 3 done! You did it!', 'All three done! So proud of you!', 'That was a big day. Well done!'] : ['All your picks are done. Lovely work!', 'Done and done! Nice one!']), 4200);
      }
      else if (fx.type === 'water') {
        const h = fx.habit;
        if (fx.reached || h) toast(`Water goal reached!${h && h.streak >= 2 ? ` ${h.streak} days in a row.` : ''} +${fx.xp} XP${h && h.allDone && h.treats.length ? ` · All habits done: +1 ${G.TREATS[h.treats[0]] ? G.TREATS[h.treats[0]].name.toLowerCase() : 'treat'}` : ''}`);
        if (view.tab === 'home') yard.say(fx.reached || h ? G.pick(G.LINES.waterGoal, st().userName) : `${G.pick(G.LINES.waterLog, st().userName)} ${A.mlText(fx.total)} today.`, 3200);
      }
      else if (fx.type === 'step' && fx.allDone) toast(`All steps done! Tick off “${fx.title}” when you're ready.`);
      else if (fx.type === 'grow') {
        toast(window.Garden.growLine(fx));
        if (view.tab === 'home') yard.grew(fx.tagId, window.Garden.growLine(fx));
      }
    }
    return res;
  }

  // ---------- navigation ----------
  const PAGES = {
    boot: () => '', signin: pageSignin, welcome: pageWelcome, home: pageHome, today: pageToday, week: pageWeek, deadlines: pageDeadlines, habits: pageHabits,
    focus: pageFocus, achievements: pageAchievements, settings: pageSettings, games: pageGames,
  };
  function goTab(tab, anchor) {
    // "recap" isn't a page: it's the weekly recap, opened over Plan Ahead.
    if (tab === 'recap') { goTab('week'); openRecap(); return; }
    const was = view.tab;
    view.tab = tab !== 'boot' && Object.prototype.hasOwnProperty.call(PAGES, tab) ? tab : 'home';
    if (view.tab === 'signin' && !view.signin) { view.signin = { from: st().onboarded ? 'later' : 'first', back: 'home' }; view.siKeep = state.google.remember !== false; }
    if (view.tab === 'today' && was !== 'today') view.schedScroll = null; // opening Today shows the time right now
    if (location.hash.slice(1) !== view.tab) history.replaceState(null, '', location.href.split('#')[0] + '#' + view.tab);
    if (view.tab === 'welcome' && was !== 'welcome') view.wStep = 1;
    if (view.tab === 'settings' && anchor === 'calendars') view.setTab = 'calendars';
    if (view.tab === 'settings' && anchor === 'companion') view.setTab = 'pets';
    if (view.tab === 'settings' && anchor === 'exams') view.setTab = 'plan';
    if (view.tab === 'settings' && anchor === 'backups') view.setTab = 'app';
    if (view.tab === 'settings' || view.tab === 'home') loadSafer();
    if (view.tab === 'home' && (was !== 'home' || !home.started)) { home.started = true; yard.reset(...yardHello()); tipNext(); askTop3(); }
    else if (view.tab !== 'home') yard.coach(null);
    render();
    const target = anchor && document.getElementById(anchor);
    if (target) target.scrollIntoView({ block: 'start' });
    else window.scrollTo(0, 0);
  }

  const narrow = () => window.innerWidth < 900;
  const collapsed = () => st().sidebarCollapsed || narrow();

  function navHTML() {
    const lv = G.levelFromXp(state.pet.xp);
    const keys = prettyKey(st().hotkey);
    const small = collapsed();
    // Things waiting for you show a little gift on the sidebar: beside the name while it's open, on the corner of the icon while it's closed.
    const navBadge = (id) => {
      const n = state.prizes.length;
      if (id === 'achievements' && n) return { text: `${n} prize${n === 1 ? '' : 's'} to pick`, pic: UI.iconURL('fx', 'gift', 2) };
      if (id === 'settings' && A.boxesReady(state)) return { text: 'a mystery box to open', pic: UI.iconURL('fx', 'gift', 2) };
      return null;
    };
    const navBtn = ([id, label, ic]) => {
      const b = navBadge(id);
      const name = b ? `${label}: ${b.text}` : label;
      const badge = b ? `<span class="nav-gift" aria-hidden="true"><img src="${b.pic}" alt=""></span>` : '';
      return `<button class="nav ${view.tab === id ? 'active' : ''}" data-go="${id}" ${view.tab === id ? 'aria-current="page"' : ''} title="${esc(name)}"${b ? ` aria-label="${esc(name)}"` : ''}>${icon(ic)}<span class="label">${esc(label)}</span>${badge}</button>`;
    };
    return `<div class="side-top">
        <button class="brand" data-go="home" title="Home">
          <img src="${UI.petURL(state, small ? 1 : 2)}" alt="">
          <span class="label"><b>${esc(petName())}</b><span>Level ${lv} ${esc(G.PETS[st().activePet].label.toLowerCase())}</span></span>
        </button>
        ${narrow() ? '' : `<button class="icon-btn side-toggle" data-a="toggle-side" title="${small ? 'Open the sidebar' : 'Close the sidebar'} (Ctrl + \\)" aria-label="${small ? 'Open the sidebar' : 'Close the sidebar'}" aria-expanded="${!small}">${icon(small ? 'right' : 'left')}</button>`}
      </div>
      <button class="btn primary quick" data-a="quick" title="Quick add (${esc(keys)})">${icon('plus')}<span class="label">Quick add</span></button>
      <div class="hint label">${esc(keys)} from any app</div>
      <div class="nav-list">
        ${TABS.map(navBtn).join('')}
      </div>
      <div class="spacer"></div>
      ${signNav()}
      ${navBtn(['settings', 'Settings', 'gear'])}`;
  }
  /** Trying Shelldule first? A Sign in button waits on the sidebar. It asks again when the sign-in runs out. */
  function signNav() {
    const g = state.google;
    if (!gInfo.ready || (g.connected && !g.needsSignin)) return '';
    const on = view.tab === 'signin';
    const label = g.connected ? 'Sign in again' : 'Sign in';
    const tip = g.connected ? 'Sign in again to keep Google Calendar syncing' : 'Sign up or log in with Google';
    return `<button class="nav sign-nav ${on ? 'active' : ''} ${g.connected ? 'warn' : ''}" data-a="go-signin" ${on ? 'aria-current="page"' : ''} title="${tip}">${icon('user')}<span class="label">${label}</span></button>`;
  }

  // ---------- cards fold down to just their title bar ----------
  // The – on a card's title bar folds it; + opens it again. Remembered on this computer.
  const MIN_KEY = 'shelldule-folded-cards';
  let folded = new Set();
  try { folded = new Set(JSON.parse(localStorage.getItem(MIN_KEY) || '[]').filter((k) => typeof k === 'string')); } catch (e) { /* none saved */ }
  const saveFolded = () => { try { localStorage.setItem(MIN_KEY, JSON.stringify([...folded])); } catch (e) { /* fine */ } };
  const ownText = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
  function foldButtons(root) {
    root.querySelectorAll('.card.pad').forEach((card) => {
      const bar = card.firstElementChild;
      if (!bar || !(bar.tagName === 'H2' || bar.classList.contains('study-head'))) return;
      const h = bar.tagName === 'H2' ? bar : bar.querySelector('h2');
      const name = h ? ownText(h) : '';
      if (!name) return;
      const key = `${view.tab}:${name}`;
      const min = folded.has(key);
      card.classList.toggle('min', min);
      bar.classList.add('has-min');
      bar.insertAdjacentHTML('beforeend', `<button type="button" class="win-min" data-a="card-min" data-key="${esc(key)}" aria-expanded="${!min}" aria-label="${min ? 'Open' : 'Minimise'} ${esc(name)}" title="${min ? 'Open' : 'Minimise'}">${icon(min ? 'plus' : 'minus')}</button>`);
    });
  }

  /** Scroll the schedule box ourselves (not you scrolling, so it keeps following the time). */
  function schedTo(box, top, smooth) {
    const max = Math.max(0, box.scrollHeight - box.clientHeight);
    const y = Math.max(0, Math.min(max, Math.round(top)));
    view.schedAuto = performance.now() + (smooth ? 1000 : 300);
    if (smooth) box.scrollTo({ top: y, behavior: 'smooth' }); else box.scrollTop = y;
    view.schedScroll = { day: box.dataset.sched, top: y };
  }

  function render() {
    UI.applyTheme(state);
    document.querySelector('.app').classList.toggle('collapsed', collapsed());
    UI.keepInputs(document.querySelector('.app'), () => {
      nav.innerHTML = navHTML();
      main.innerHTML = PAGES[view.tab]();
      foldButtons(main);
    });
    // Today's schedule shows the time right now, and follows it through the day, until you scroll
    // to look around (then it stays put; Now brings it back). Other days open at their first thing.
    const sched = main.querySelector('.sched-scroll');
    if (sched) {
      const tl = sched.querySelector('.timeline');
      const nowAt = tl.dataset.now ? Number(tl.dataset.now) : null;
      const kept = view.schedScroll && view.schedScroll.day === sched.dataset.sched;
      if (!kept) view.schedFollow = nowAt != null;
      schedTo(sched, view.schedFollow && nowAt != null ? nowAt - sched.clientHeight * 0.35 : kept ? view.schedScroll.top : Number(tl.dataset.opens) || 0);
    }
    // A day picked in the month view: bring it into sight in its week, with a little flash.
    if (view.flashDay) {
      const day = main.querySelector(`[data-drop-day="${view.flashDay}"]`);
      view.flashDay = null;
      if (day) { day.scrollIntoView({ block: 'center' }); day.classList.add('flash'); }
    }
    const slot = document.getElementById('yard-slot');
    if (slot) yard.mount(slot);
    // The mood pop-up opens upward when there's no room below it.
    const pop = main.querySelector('.mood-pop');
    if (pop && pop.getBoundingClientRect().bottom > window.innerHeight - 8) pop.classList.add('up');
  }

  // ---------- steps: break a to-do or deadline into small pieces ----------
  const stepKey = (place, kind, id) => `${place}:${kind}:${id}`;
  function stepsChip(kind, it, place = 'list') {
    const list = it.steps || [];
    // In the top 3 there's no hover menu, so offer to add steps right there.
    if (!list.length) return place === 'top3' && !it.done ? `<button class="chip muted steps-chip" data-a="steps" data-place="${place}" data-kind="${kind}" data-id="${it.id}" aria-expanded="${view.openSteps.has(stepKey(place, kind, it.id))}" title="Break into small steps">${icon('steps')}Add steps</button>` : '';
    const done = list.filter((x) => x.done).length;
    const open = view.openSteps.has(stepKey(place, kind, it.id));
    return `<button class="chip steps-chip ${done === list.length ? 'ok' : ''}" data-a="steps" data-place="${place}" data-kind="${kind}" data-id="${it.id}" aria-expanded="${open}" title="${open ? 'Hide the steps' : 'Show the steps'}">${icon('steps')}${done} of ${list.length} step${list.length === 1 ? '' : 's'}</button>`;
  }
  function stepsPanel(kind, it, place = 'list') {
    const key = stepKey(place, kind, it.id);
    if (!view.openSteps.has(key)) return '';
    const list = it.steps || [];
    const name = esc(it.text || it.title);
    return `<div class="steps" role="group" aria-label="Steps for ${name}">
      ${list.length ? `<ul>${list.map((x) => `<li class="step ${x.done ? 'done' : ''}">
        <input type="checkbox" class="check" data-step-toggle="${kind}:${it.id}:${x.id}" ${x.done ? 'checked' : ''} aria-label="${esc(x.text)}">
        <span>${esc(x.text)}</span>
        <button class="step-x" data-a="step-remove" data-kind="${kind}" data-id="${it.id}" data-step="${x.id}" title="Remove this step" aria-label="Remove step: ${esc(x.text)}">${icon('x')}</button>
      </li>`).join('')}</ul>` : ''}
      ${list.length < A.MAX_STEPS ? `<form class="step-add" data-form="step" data-kind="${kind}" data-id="${it.id}">
        <input data-step-new="${key}" maxlength="${A.STEP_MAX}" placeholder="${list.length ? 'Add another step' : 'First small step, e.g. Read the brief'}" aria-label="New step for ${name}" autocomplete="off">
        <button class="btn small">${icon('plus')} Add</button>
      </form>` : '<p class="note">That\'s the most steps one thing can have.</p>'}
    </div>`;
  }
  const stepsBtn = (kind, it) => ((it.steps || []).length ? '' : `<button class="icon-btn" data-a="steps" data-place="list" data-kind="${kind}" data-id="${it.id}" title="Break into steps" aria-label="Break “${esc(it.text || it.title)}” into steps">${icon('steps')}</button>`);
  const stepsOpen = (kind, it, place = 'list') => view.openSteps.has(stepKey(place, kind, it.id));

  // ---------- shared rows ----------
  function todoRow(t, drag) {
    const late = !t.done && t.date && t.date < today();
    return `<li class="row ${t.done ? 'done' : ''} ${stepsOpen('todo', t) ? 'steps-open' : ''}"${drag ? ` draggable="true" data-drag="todo:${t.id}" title="Drag onto the schedule to plan a time"` : ''}>
      <input type="checkbox" class="check" data-toggle-todo="${t.id}" ${t.done ? 'checked' : ''} aria-label="Done">
      <div class="main"><div class="title" data-a="edit-todo" data-id="${t.id}">${t.priority === 'high' ? '<span class="flag">! </span>' : ''}${esc(t.text)}</div>
        ${meta([
          t.time && `<span class="chip muted">${UI.time(state, t.time)}</span>`,
          late && `<span class="chip warn">from ${esc(P.relativeDay(t.date, today()))}</span>`,
          UI.tagChip(state, t.tagId),
          t.notes && '<span class="chip muted">has notes</span>',
          stepsChip('todo', t),
        ])}${stepsPanel('todo', t)}</div>
      <div class="acts">
        ${late ? `<button class="icon-btn" data-a="todo-today" data-id="${t.id}" title="Move to today">${icon('right')}</button>` : ''}
        ${stepsBtn('todo', t)}
        <button class="icon-btn" data-a="edit-todo" data-id="${t.id}" title="Edit">${icon('edit')}</button>
        <button class="icon-btn" data-a="del-todo" data-id="${t.id}" title="Delete">${icon('trash')}</button>
      </div>
    </li>`;
  }

  function deadlineRow(d) {
    const t = today();
    const n = P.daysBetween(t, d.date);
    const cls = d.done ? 'ok' : n < 0 ? 'danger' : n <= 1 ? 'warn' : '';
    const label = d.done ? 'done' : P.countdown(d, Date.now(), st().use24h);
    return `<li class="row ${d.done ? 'done' : ''} ${stepsOpen('deadline', d) ? 'steps-open' : ''}">
      <input type="checkbox" class="check" data-toggle-dl="${d.id}" ${d.done ? 'checked' : ''} aria-label="Done">
      <div class="main"><div class="title" data-a="edit-dl" data-id="${d.id}">${d.priority === 'high' ? '<span class="flag">! </span>' : ''}${esc(d.title)}</div>
        ${meta([
          `<span class="chip ${cls}">${esc(label)}</span>`,
          `<span class="chip muted">${esc(fmt(d.date))}${d.time ? ', ' + UI.time(state, d.time) : ''}</span>`,
          UI.tagChip(state, d.tagId),
          d.notes && '<span class="chip muted">has notes</span>',
          stepsChip('deadline', d),
        ])}${stepsPanel('deadline', d)}</div>
      <div class="acts">
        ${stepsBtn('deadline', d)}
        <button class="icon-btn" data-a="edit-dl" data-id="${d.id}" title="Edit">${icon('edit')}</button>
        <button class="icon-btn" data-a="del-dl" data-id="${d.id}" title="Delete">${icon('trash')}</button>
      </div>
    </li>`;
  }

  // ---------- Today ----------
  function timeline(dayKey) {
    const evs = P.eventsOn(state.events, dayKey);
    const timed = evs.filter((e) => !e.allDay);
    // To-dos and deadlines with a time sit on the schedule too. They're the same items, so a change shows everywhere.
    const plan = state.todos.filter((x) => x.date === dayKey && x.time).map((x) => ({ kind: 'todo', x }))
      .concat(state.deadlines.filter((x) => x.date === dayKey && x.time).map((x) => ({ kind: 'dl', x })));
    const items = timed.map((e) => ({ e, s: P.toMinutes(e.start), en: P.toMinutes(e.end) }))
      .concat(plan.map(({ kind, x }) => { const m = P.toMinutes(x.time); return { kind, x, s: m, en: Math.min(1440, m + TODO_MIN) }; }))
      .sort((a, b) => a.s - b.s || b.en - a.en);
    // The whole day, midnight to midnight. It sits in a box you scroll.
    const from = 0;
    const to = 24;

    // Side-by-side columns for things that overlap.
    let group = [];
    let groupEnd = -1;
    const closeGroup = () => {
      const cols = Math.max(...group.map((x) => x.col)) + 1;
      group.forEach((x) => { x.cols = cols; });
      group = [];
    };
    for (const it of items) {
      if (group.length && it.s >= groupEnd) { closeGroup(); groupEnd = -1; }
      const used = group.filter((x) => x.en > it.s).map((x) => x.col);
      let col = 0;
      while (used.includes(col)) col++;
      it.col = col;
      group.push(it);
      groupEnd = Math.max(groupEnd, it.en);
    }
    if (group.length) closeGroup();

    const hours = [];
    for (let h = from; h < to; h++) {
      hours.push(`<div class="hour" data-hour="${h}" title="Add an event at ${UI.time(state, P.fromMinutes(h * 60))}"><span class="lbl">${UI.time(state, P.fromMinutes(h * 60))}</span></div>`);
    }
    const blocks = items.map((it) => {
      const top = ((it.s - from * 60) / 60) * HOUR_PX;
      const h = Math.max(20, ((it.en - it.s) / 60) * HOUR_PX - 2);
      const w = 100 / it.cols;
      const place = `top:${top}px;height:${h}px;left:calc(${it.col * w}% + 4px);width:calc(${w}% - 8px);`;
      if (it.x) {
        const x = it.x;
        const dl = it.kind === 'dl';
        const c = dl ? 'var(--danger)' : UI.tagColor(state, x.tagId);
        return `<div class="event plan-ev ${dl ? 'dl-ev' : ''} ${x.done ? 'done' : ''}" draggable="true" data-drag="${it.kind}:${x.id}" title="${dl ? 'Due: ' : ''}${esc(dl ? x.title : x.text)} · ${esc(UI.time(state, x.time))} · drag to move" style="${place}${c ? `--c:${c}` : ''}">
          <input type="checkbox" class="check" data-toggle-${dl ? 'dl' : 'todo'}="${x.id}" ${x.done ? 'checked' : ''} aria-label="Done">
          <b data-a="edit-${dl ? 'dl' : 'todo'}" data-id="${x.id}">${dl ? icon('flag') : ''}${x.priority === 'high' ? '<span class="flag">! </span>' : ''}${esc(dl ? x.title : x.text)}</b></div>`;
      }
      const e = it.e;
      const c = UI.tagColor(state, e.tagId);
      const when = `${UI.time(state, e.start)} – ${UI.time(state, e.end)}`;
      const extra = [when, P.describeRepeat(e.repeat), e.location].filter(Boolean).map(esc).join(' · ');
      return `<button class="event" data-a="edit-event" data-id="${e.id}" data-date="${dayKey}" title="${esc(e.title)} · ${esc(when)}"
        style="${place}${c ? `--c:${c}` : ''}">
        <b>${esc(e.title)}</b>${h >= 34 ? `<span>${extra}</span>` : ''}</button>`;
    }).join('');

    let now = '';
    if (dayKey === today()) {
      const d = new Date();
      const m = d.getHours() * 60 + d.getMinutes();
      if (m >= from * 60 && m < to * 60) now = `<div class="nowline" style="top:${((m - from * 60) / 60) * HOUR_PX}px"></div>`;
    }
    // Where the box first opens: an hour before now on today, else just before the day's first thing (or 8 AM).
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const start = dayKey === today() ? nowMin - 60 : (items.length ? items[0].s : 8 * 60) - 30;
    const opensAt = (Math.max(0, start) / 60) * HOUR_PX;
    const nowAt = dayKey === today() ? ` data-now="${Math.round((nowMin / 60) * HOUR_PX)}"` : '';
    return `<div class="timeline" data-day="${dayKey}" data-from="${from}" data-to="${to}" data-opens="${Math.round(opensAt)}"${nowAt} style="height:${(to - from) * HOUR_PX}px">${hours.join('')}${blocks}${now}</div>`;
  }

  function pageToday() {
    const t = today();
    const d = view.day;
    const evs = P.eventsOn(state.events, d);
    const allDay = evs.filter((e) => e.allDay);
    const dueToday = state.deadlines.filter((x) => x.date === d && !x.done && !x.time);
    const planned = evs.length || state.todos.some((x) => x.date === d && x.time) || state.deadlines.some((x) => x.date === d && x.time);
    const todos = A.todosFor(state, d, t);
    const open = todos.filter((x) => !x.done);
    const done = todos.filter((x) => x.done);
    const soon = A.upcomingDeadlines(state, t, 14).slice(0, 6);
    const habitsOk = d <= t && P.daysBetween(d, t) <= 7;
    const habits = state.habits.filter((h) => G.habitScheduled(h, d));

    return `<div class="page-head">
        <div><h1>${esc(dayTitle(d))}</h1><div class="sub">${esc(fmt(d, { long: true, year: true }))}${holidayOn(d) ? ` · <span class="hol-text">${icon('star')}${esc(holidayOn(d))}</span>` : ''}</div></div>
        <div class="grow"></div>
        ${d !== t ? '<button class="btn" data-a="day-today">Today</button>' : ''}
        <div class="seg-nav">
          <button class="icon-btn" data-a="day-prev" title="Previous day" aria-label="Previous day">${icon('left')}</button>
          <input type="date" id="day-pick" data-reset="1" value="${d}" aria-label="Pick a day">
          <button class="icon-btn" data-a="day-next" title="Next day" aria-label="Next day">${icon('right')}</button>
        </div>
        <button class="btn" data-a="new-event" data-date="${d}">${icon('calendar')} Add event</button>
        <button class="btn" data-a="new-deadline" data-date="${d}">${icon('flag')} Add deadline</button>
      </div>
      <div class="grid-2">
        <section class="card pad">
          <h2>${icon('clock')} Schedule${d === t ? ` <button class="btn ghost small" data-a="sched-now" title="Show the time right now">${icon('clock')} Now</button>` : ''}</h2>
          <div class="allday" data-drop-due="${d}">${dueToday.map((x) => `<button data-a="edit-dl" data-id="${x.id}" draggable="true" data-drag="dl:${x.id}" title="Drag onto the schedule to set a time" style="--c:var(--danger)">Due: ${esc(x.title)}</button>`).join('')}${allDay.map((e) => `<button data-a="edit-event" data-id="${e.id}" data-date="${d}" ${colorStyle(UI.tagColor(state, e.tagId))}>${esc(e.title)}</button>`).join('')}</div>
          ${planned ? '' : `<p class="empty">Nothing planned yet. Click an hour to add an event${state.feeds.length || state.google.connected ? '' : ', or <button class="link" data-go="settings" data-anchor="calendars">connect your calendar</button>'}.</p>`}
          <div class="sched-scroll" data-sched="${d}" tabindex="-1">${timeline(d)}</div>
        </section>
        <div class="stack">
          <section class="card pad" data-drop-list="${d}">
            <h2>${icon('list')} To-dos <span class="count">${open.length}</span></h2>
            <form class="inline-form" data-form="todo">
              <input id="todo-new" class="grow" placeholder="Add a to-do${d === t ? '' : ' for ' + esc(fmt(d))}" autocomplete="off" maxlength="200" aria-label="New to-do">
              <button class="btn primary">${icon('plus')} Add</button>
            </form>
            <ul class="rows">${open.map((x) => todoRow(x, true)).join('') || '<li class="empty">Your list is clear for now.</li>'}</ul>
            ${done.length ? `<div class="group-title">Finished (${done.length})<span class="grow"></span><button class="btn ghost small" data-a="clear-done">Clear all finished</button></div><ul class="rows">${done.map((x) => todoRow(x)).join('')}</ul>` : ''}
          </section>
          <section class="card pad">
            <h2>${icon('flag')} Coming up <span class="count">${soon.length}</span></h2>
            <ul class="rows">${soon.map(deadlineRow).join('') || '<li class="empty">No deadlines in the next two weeks.</li>'}</ul>
            <button class="btn ghost small" data-go="deadlines">All deadlines ${icon('right')}</button>
          </section>
          <section class="card pad">
            <h2>${icon('sprout')} Habits</h2>
            ${!state.habits.length ? '<p class="empty">No habits yet.</p><button class="btn small" data-go="habits">Add a habit</button>'
              : !habitsOk ? '<p class="empty">You can tick habits on the day itself.</p>'
                : habits.length ? `<div class="suggest">${habits.map((h) => `<button class="hchip ${h.log[d] ? 'on' : ''}" style="--c:${h.color}" data-a="habit" data-id="${h.id}" data-date="${d}" aria-pressed="${!!h.log[d]}">${h.log[d] ? '✓ ' : ''}${esc(h.name)}</button>`).join('')}</div>`
                  : '<p class="empty">No habits planned for this day.</p>'}
          </section>
        </div>
      </div>`;
  }

  // ---------- Week ----------
  // Plan Ahead shows a week (Week Ahead) or a whole month (Month Ahead); the choice is remembered on this computer.
  const WEEK_VIEW_KEY = 'shelldule-week-view';
  try { view.weekMode = localStorage.getItem(WEEK_VIEW_KEY) === 'month' ? 'month' : 'week'; } catch (e) { view.weekMode = 'week'; }
  function setWeekMode(m) {
    view.weekMode = m === 'month' ? 'month' : 'week';
    try { localStorage.setItem(WEEK_VIEW_KEY, view.weekMode); } catch (e) { /* fine */ }
  }
  const weekSwitch = () => `<div class="seg" role="group" aria-label="Show a week or a month">${[['week', 'Week'], ['month', 'Month']].map(([m, l]) => `<button class="${view.weekMode === m ? 'on' : ''}" data-a="week-mode" data-mode="${m}" aria-pressed="${view.weekMode === m}">${l}</button>`).join('')}</div>`;

  function pageWeek() {
    if (view.weekMode === 'month') return pageMonth();
    const t = today();
    const start = P.startOfWeek(view.day, st().weekStartsOn);
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => P.addDays(start, i));
    const cards = days.map((k) => {
      const evs = P.eventsOn(state.events, k);
      const dls = state.deadlines.filter((x) => x.date === k && !x.done);
      const tds = state.todos.filter((x) => x.date === k);
      // Everything in time order: deadlines due any time first, to-dos with no time last. Drag one to another day.
      const rows = [
        ...dls.map((x) => ({ at: x.time ? P.toMinutes(x.time) : -2, html: `<button class="wk-dl" data-a="edit-dl" data-id="${x.id}" draggable="true" data-drag="dl:${x.id}" title="Drag to another day">${icon('flag')}<span><b>${esc(x.title)}</b>${x.time ? `<i>due ${UI.time(state, x.time)}</i>` : '<i>due by end of day</i>'}</span></button>` })),
        ...evs.map((e) => ({ at: e.allDay ? -1 : P.toMinutes(e.start), html: `<button class="wk-ev" data-a="edit-event" data-id="${e.id}" data-date="${k}" ${colorStyle(UI.tagColor(state, e.tagId))}><i>${e.allDay ? 'All day' : `${UI.time(state, e.start)} to ${UI.time(state, e.end)}`}${e.focus ? ' · focus timer' : ''}</i><b>${esc(e.title)}</b></button>` })),
        ...tds.map((x) => ({ at: x.time ? P.toMinutes(x.time) : 1500 + x.done, html: `<div class="wk-todo ${x.done ? 'done' : ''}" draggable="true" data-drag="todo:${x.id}" title="Drag to another day"><input type="checkbox" class="check" data-toggle-todo="${x.id}" ${x.done ? 'checked' : ''} aria-label="Done"><span data-a="edit-todo" data-id="${x.id}">${x.time ? `<i>${UI.time(state, x.time)}</i>` : ''}${esc(x.text)}</span></div>` })),
      ].sort((a, b) => a.at - b.at);
      const list = rows.map((x) => x.html);
      // A day stays small: the first few things, then an arrow to see the rest (and all of a long note).
      const open = view.weekOpen.has(k);
      const note = state.journal[k] || '';
      const hidden = Math.max(0, list.length - WEEK_SHOW);
      const more = hidden > 0 || note.length > 110 || note.includes('\n');
      const items = (open ? list : list.slice(0, WEEK_SHOW)).join('');
      // The day, its Add button and how you felt along the top; what's on that day underneath.
      const body = `${items ? `<div class="day-items">${items}</div>` : ''}${dayNote(k, note)}`;
      return `<section data-drop-day="${k}" class="card day ${k === t ? 'today' : ''} ${k < t ? 'past' : ''} ${open ? 'open' : ''} ${more ? 'has-more' : ''}">
        <div class="day-top">
          <button class="day-head" data-a="open-day" data-date="${k}" title="Open this day"><b>${P.DAY_LONG[P.weekday(k)]}</b><span>${esc(fmt(k, { weekday: false }))}${k === t ? ' · today' : ''}</span></button>
          <button class="btn ghost small add" data-a="new-event" data-date="${k}" aria-label="Add to ${esc(fmt(k))}">${icon('plus')} Add</button>
          ${holidayOn(k) ? `<span class="hol" title="Public holiday">${icon('star')}<span>${esc(holidayOn(k))}</span></span>` : ''}
          ${moodPicker(k)}
        </div>
        ${body.trim() ? `<div class="day-body">${body}</div>` : ''}
        ${more ? `<button class="day-more" data-a="day-more" data-date="${k}" aria-expanded="${open}" title="${open ? 'Show less' : 'View more'}">${open ? `Less ${icon('up')}` : `${hidden ? `${hidden} more` : 'More'} ${icon('down')}`}</button>` : ''}
      </section>`;
    });
    return `<div class="page-head">
        <div><h1>Week Ahead</h1><div class="sub">${esc(fmt(start, { weekday: false }))} to ${esc(fmt(days[6], { weekday: false, year: true }))}</div></div>
        <div class="grow"></div>
        ${weekSwitch()}
        ${days.includes(t) ? '' : '<button class="btn" data-a="day-today">This week</button>'}
        <div class="seg-nav">
          <button class="icon-btn" data-a="week-prev" title="Previous week" aria-label="Previous week">${icon('left')}</button>
          <span class="seg-label">${days.includes(t) ? 'This week' : `Week of ${esc(fmt(start, { weekday: false }))}`}</span>
          <button class="icon-btn" data-a="week-next" title="Next week" aria-label="Next week">${icon('right')}</button>
        </div>
        <button class="btn" data-a="recap-open" data-start="${start < P.startOfWeek(t, st().weekStartsOn) ? start : ''}" title="See how a week went">${icon('star')} Weekly recap</button>
        <button class="btn" data-a="new-event" data-date="${days.includes(t) ? t : start}">${icon('calendar')} Add event</button>
      </div>
      <div class="week">${cards.join('')}</div>`;
  }

  // ---------- Month ----------
  const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // A colour for each mood, to tint the days in the month.
  const MOOD_COLORS = { happy: '#ffd66e', excited: '#ffad6b', loved: '#ff9fbf', calm: '#9fe3c6', tired: '#c9b6f5', sad: '#9fc9f5', stressed: '#f59a8a', grumpy: '#b3adc9' };
  const MONTH_SHOW = 3; // things shown in a day before "+N more"
  const monthOf = (k) => `${k.slice(0, 7)}-01`;
  // The month keeps to the big things: deadlines and one-off events. Repeating ones (classes, the gym) show
  // only if you switch them on, remembered on this computer.
  const REPEATS_KEY = 'shelldule-month-repeats';
  try { view.monthRepeats = localStorage.getItem(REPEATS_KEY) === '1'; } catch (e) { view.monthRepeats = false; }
  const repeats = (e) => !!(e.repeat && e.repeat.type && e.repeat.type !== 'none');
  function pageMonth() {
    const t = today();
    const first = monthOf(view.day);
    const [y, m] = first.split('-').map(Number);
    const last = `${first.slice(0, 8)}${P.pad(new Date(y, m, 0).getDate())}`;
    const ws = st().weekStartsOn;
    const cells = [];
    for (let k = P.startOfWeek(first, ws); k <= last || cells.length % 7; k = P.addDays(k, 1)) cells.push(k);
    const name = `${MONTH_LONG[m - 1]} ${y}`;
    const thisMonth = monthOf(t) === first;
    let hidden = 0;
    const cell = (k) => {
      const all = P.eventsOn(state.events, k);
      const evs = view.monthRepeats ? all : all.filter((e) => !repeats(e));
      if (monthOf(k) === first) hidden += all.length - evs.length;
      const dls = state.deadlines.filter((x) => x.date === k && !x.done);
      // Deadlines due any time first, then all-day events, then the rest by time.
      const items = [
        ...dls.map((x) => ({ at: x.time ? P.toMinutes(x.time) : -2, html: `<span class="mi dl">${icon('flag')}<span>${esc(x.title)}</span></span>` })),
        ...evs.map((e) => ({ at: e.allDay ? -1 : P.toMinutes(e.start), html: `<span class="mi" ${colorStyle(UI.tagColor(state, e.tagId))}><span>${e.allDay ? '' : `<i>${esc(UI.time(state, e.start))}</i> `}${esc(e.title)}</span></span>` })),
      ].sort((a, b) => a.at - b.at);
      const more = items.length - MONTH_SHOW;
      const moods = (state.moods[k] || []).filter((x) => MOOD_COLORS[x]);
      const hol = holidayOn(k);
      const cls = ['mday', monthOf(k) !== first && 'out', k === t && 'today', k < t && 'past', moods.length && 'has-mood'].filter(Boolean).join(' ');
      const label = [fmt(k, { long: true }), k === t && 'today', hol, items.length && `${items.length} thing${items.length === 1 ? '' : 's'}`, moods.length && `felt ${moods.map((x) => G.MOODS[x].toLowerCase()).join(' and ')}`].filter(Boolean).join(', ');
      // How you felt: a tiny dot of each mood's colour in the top-right corner.
      return `<button class="${cls}" data-a="month-day" data-date="${k}" aria-label="${esc(label)}" title="Open this day in its week">
        <span class="md-top"><b>${Number(k.slice(8))}</b>${hol ? `<span class="md-hol" title="${esc(hol)}">${icon('star')}</span>` : ''}</span>
        ${moods.length ? `<span class="md-moods" aria-hidden="true">${moods.map((x) => `<i style="--mc:${MOOD_COLORS[x]}" title="${esc(G.MOODS[x])}"></i>`).join('')}</span>` : ''}
        <span class="md-items">${items.slice(0, MONTH_SHOW).map((x) => x.html).join('')}${more > 0 ? `<span class="md-more">+${more}<span class="long"> more</span></span>` : ''}</span>
      </button>`;
    };
    return `<div class="page-head">
        <div><h1>Month Ahead</h1><div class="sub">${esc(name)} · click a day to open it in its week</div></div>
        <div class="grow"></div>
        ${weekSwitch()}
        ${thisMonth ? '' : '<button class="btn" data-a="day-today">This month</button>'}
        <div class="seg-nav">
          <button class="icon-btn" data-a="month-prev" title="Previous month" aria-label="Previous month">${icon('left')}</button>
          <span class="seg-label">${esc(name)}</span>
          <button class="icon-btn" data-a="month-next" title="Next month" aria-label="Next month">${icon('right')}</button>
        </div>
        <button class="btn" data-a="new-event" data-date="${thisMonth ? t : first}">${icon('calendar')} Add event</button>
      </div>
      ${(() => {
        const grid = cells.map(cell).join('');
        return `<div class="month-bar">
          <label class="month-opt"><span class="switch"><input type="checkbox" data-month-repeats ${view.monthRepeats ? 'checked' : ''}><span></span></span>
            <span>Show repeating events<span class="long">, like weekly classes or the gym</span>${!view.monthRepeats && hidden ? ` <span class="sub">(${hidden} hidden)</span>` : ''}</span></label>
        </div>
        <div class="month-head" aria-hidden="true">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<span>${P.DAY_SHORT[(ws + i) % 7]}</span>`).join('')}</div>
        <div class="month">${grid}</div>`;
      })()}`;
  }

  /** Under a day's list: a short note about the day. Click it to write or edit. */
  function dayNote(k, note) {
    const past = k <= today();
    if (view.noteDay === k) {
      return `<form class="wk-note-edit" data-form="journal" data-date="${k}">
          <textarea id="note-${k}" data-note="${k}" maxlength="${A.JOURNAL_MAX}" rows="2" placeholder="${past ? 'How was your day?' : 'A note for this day'}" aria-label="Note for ${esc(fmt(k))}">${esc(note)}</textarea>
          <div class="wk-note-btns"><button class="btn small primary">Save</button><button type="button" class="btn small ghost" data-a="note-cancel">Cancel</button><span class="sub">Enter to save, Shift + Enter for a new line</span></div>
        </form>`;
    }
    // Days still to come stay small: a note can be added once the day arrives.
    return note
      ? `<button class="wk-note" data-a="note-edit" data-date="${k}" title="Edit the note">${icon('edit')}<span>${esc(note)}</span></button>`
      : past ? `<button class="wk-note empty" data-a="note-edit" data-date="${k}">${icon('edit')}<span>How was your day? Add a note</span></button>` : '';
  }

  /** Top-right of a day: how you feel (up to two). */
  function moodPicker(k) {
    const mine = state.moods[k] || [];
    const open = view.moodDay === k;
    const face = (m, n) => `<img src="${UI.iconURL('mood', m, n)}" alt="${esc(G.MOODS[m])}" title="${esc(G.MOODS[m])}">`;
    return `<div class="mood-pick">
      <button class="mood-btn ${mine.length ? 'set' : ''}" data-a="mood-open" data-date="${k}" aria-expanded="${open}" aria-label="How do you feel on ${esc(fmt(k))}?" title="How do you feel?">
        ${mine.length ? mine.map((m) => face(m, 3)).join('') : `${icon('smile')}<span>Mood</span>`}</button>
      ${open ? `<div class="mood-pop" role="dialog" aria-label="How do you feel?">
        <div class="mood-top"><b>How do you feel?</b><span class="sub">Pick up to ${G.MAX_MOODS}</span></div>
        <div class="mood-grid">${Object.keys(G.MOODS).map((m) => `<button class="mood ${mine.includes(m) ? 'on' : ''}" data-a="mood" data-date="${k}" data-mood="${m}" aria-pressed="${mine.includes(m)}">${face(m, 3)}<span>${esc(G.MOODS[m])}</span></button>`).join('')}</div>
      </div>` : ''}
    </div>`;
  }

  // ---------- Deadlines ----------
  function pageDeadlines() {
    const t = today();
    const weekEnd = P.addDays(t, 7);
    const byDue = (a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'));
    const open = state.deadlines.filter((d) => !d.done).sort(byDue);
    const groups = [
      ['Overdue', open.filter((d) => d.date < t)],
      ['Next 7 days', open.filter((d) => d.date >= t && d.date <= weekEnd)],
      ['Later', open.filter((d) => d.date > weekEnd)],
    ].filter((g) => g[1].length);
    const done = state.deadlines.filter((d) => d.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 30);
    return `<div class="page-head">
        <div><h1>Deadline Dash</h1><div class="sub">Essays, reports, bills: anything with a due date. ${esc(petName())} counts down for you.</div></div>
        <div class="grow"></div>
        <button class="btn" data-go="settings" data-anchor="exams">${icon('calendar')} Countdown</button>
        <button class="btn" data-a="dl-widget">${icon('pin')} ${st().showDeadlineWidget ? 'Hide from desktop' : 'Show on desktop'}</button>
        <button class="btn primary" data-a="new-deadline">${icon('plus')} Add deadline</button>
      </div>
      <section class="card pad">
        <h2>${icon('flag')} Your deadlines</h2>
        <form class="inline-form" data-form="deadline">
          <input id="dl-title" class="grow" placeholder="What's due? e.g. History essay or phone bill" autocomplete="off" maxlength="120" aria-label="What's due">
          <input id="dl-date" type="date" value="${P.addDays(t, 7)}" aria-label="Due date">
          <input id="dl-time" type="time" aria-label="Due time (optional)">
          <select id="dl-tag" aria-label="Area">${tagOptions('')}</select>
          <button class="btn primary">${icon('plus')} Add</button>
        </form>
        ${groups.map(([title, list]) => `<div class="group-title">${title} <span class="count">${list.length}</span></div><ul class="rows">${list.map(deadlineRow).join('')}</ul>`).join('')
          || '<p class="empty">No deadlines coming up. Add one above, or type “phone bill due fri” in quick add.</p>'}
        ${done.length ? `<button class="btn ghost small" data-a="toggle-done-dl" style="margin-top:12px">${view.showDoneDeadlines ? 'Hide' : 'Show'} finished (${done.length})</button>
          ${view.showDoneDeadlines ? `<ul class="rows">${done.map(deadlineRow).join('')}</ul>` : ''}` : ''}
      </section>`;
  }

  // ---------- Habits ----------
  function habitDays(h) {
    return !h.days || !h.days.length ? 'Every day' : P.describeRepeat({ type: 'weekly', days: h.days });
  }
  function pageHabits() {
    const t = today();
    const last7 = [6, 5, 4, 3, 2, 1, 0].map((i) => P.addDays(t, -i));
    const list = state.habits.map((h) => {
      const water = A.isWaterHabit(h);
      return `<section class="card habit ${water ? 'water-habit' : ''}">
        <div class="h-name"><b><span class="dot" style="background:${h.color}"></span>${esc(h.name)}</b>${water ? '' : `<span class="sub">${esc(habitDays(h))}</span>`}
          ${water ? `<button class="water-toggle" data-a="water-open" aria-expanded="${waterOpen}" title="${waterOpen ? 'Hide' : 'Show'} the water bottle">${icon('drop')}<span><b>${Math.round(A.waterOn(state, t)).toLocaleString('en-US')}</b> / ${A.mlText(st().water.goal)}</span>${icon(waterOpen ? 'up' : 'down')}</button>` : ''}</div>
        <div class="h-days">${last7.map((k) => {
          const on = !!h.log[k];
          const planned = G.habitScheduled(h, k);
          // Drink water days fill up with the water you logged, a quarter at a time.
          const fill = water ? `;--fill:${waterQuarter(k)}%` : '';
          const tip = water ? `: ${waterOf(k)}` : on ? ': done' : '';
          return `<button class="hday ${on ? 'on' : ''} ${water ? 'water-day' : ''} ${!planned && !on ? 'off' : ''} ${k === t ? 'today' : ''}" style="--c:${h.color}${fill}" data-a="habit" data-id="${h.id}" data-date="${k}" aria-pressed="${on}" title="${esc(fmt(k) + tip)}">${P.DAY_SHORT[P.weekday(k)].slice(0, 2)}<br>${on ? '✓' : P.parseKey(k).getDate()}</button>`;
        }).join('')}</div>
        <div class="h-streak"><b>${G.habitStreak(h, t)}</b>day streak</div>
        <div class="acts" style="opacity:1">
          ${A.isWaterHabit(h) ? waterGear('icon-btn') : ''}
          <button class="icon-btn" data-a="edit-habit" data-id="${h.id}" title="Edit">${icon('edit')}</button>
          <button class="icon-btn" data-a="del-habit" data-id="${h.id}" title="Delete">${icon('trash')}</button>
        </div>
        ${water && waterOpen ? waterBox() : ''}
      </section>`;
    }).join('');
    return `<div class="page-head">
        <div><h1>Habit Garden</h1><div class="sub">Small things, often. Tick them off to grow your streak and earn treats.</div></div>
      </div>
      <div class="stack">
        <section class="card pad">
          <h2>${icon('plus')} New habit</h2>
          <form class="inline-form" data-form="habit">
            <input id="habit-name" class="grow" placeholder="e.g. Read for 20 minutes" autocomplete="off" maxlength="60" aria-label="Habit name">
            ${dayChips('hday-new', view.habitDays)}
            <button class="btn primary">${icon('plus')} Add</button>
          </form>
          <div class="sub">Pick days, or leave them all off for every day.</div>
          <div class="suggest">${HABIT_IDEAS.filter((n) => !state.habits.some((h) => h.name.toLowerCase() === n.toLowerCase()) && !(n === 'Drink water' && A.waterHabit(state))).map((n) => `<button type="button" class="btn small" data-a="habit-idea" data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div>
        </section>
        ${list || '<p class="empty">No habits yet. Try one of the ideas above!</p>'}
        ${checkIns()}
      </div>`;
  }
  // ---------- Water ----------
  // A pixel water bottle, 12 wide and 28 tall: o is the outline, c the cap. Your daily goal fills it to the shoulder.
  const BOTTLE = ['...oooooo...', '...occcco...', '...oooooo...', '....o..o....', '....o..o....', '...oo..oo...', '..o......o..', '.o........o.']
    .concat(Array(19).fill('o..........o'), ['.oooooooooo.']);
  // The inside of each row, as [first x, width]; water fills it from the bottom up. 20 rows make 100%, and two more top it up.
  const BOTTLE_IN = BOTTLE.map((row, y) => (y < 3 || y === BOTTLE.length - 1 ? null : [row.indexOf('o.') + 1, row.lastIndexOf('.o') - row.indexOf('o.')]));
  const WATER_ROWS = Array.from({ length: 22 }, (_, i) => 26 - i);
  const cells = (list) => list.map(([x, y, w]) => `M${x} ${y}h${w}v1h-${w}z`).join('');
  let waterShown = null; // what the bottle showed last time, so new water pours in
  let waterEdit = false; // the cup, bottle and goal sizes are open
  let waterOpen = false; // the bottle is showing on the Drink water habit

  /** How full a day's water is, a quarter at a time: 0, 25, 50, 75 or 100. */
  function waterQuarter(key) {
    return Math.min(4, Math.floor((A.waterOn(state, key) / st().water.goal) * 4)) * 25;
  }
  /** "750 ml of 2,000 ml" for a day: the tooltip on its day. */
  function waterOf(key) { return `${A.mlText(A.waterOn(state, key))} of ${A.mlText(st().water.goal)}`; }

  /** How many rows of the bottle are full: a little water shows at least one, and it only looks full once you reach your goal. */
  function waterRows(total, goal) {
    if (total <= 0) return 0;
    if (total >= goal) return WATER_ROWS.length;
    return Math.min(19, Math.max(1, Math.round((total / goal) * 20)));
  }

  function bottleSvg(n, from, done, label) {
    const pick = (ch) => cells(BOTTLE.flatMap((row, y) => [...row].map((c, x) => (c === ch ? [x, y, 1] : null)).filter(Boolean)));
    const glass = cells(BOTTLE_IN.map((r, y) => (r ? [r[0], y, r[1]] : null)).filter(Boolean));
    const water = WATER_ROWS.slice(0, n).map((y, i) => {
      const [x, w] = BOTTLE_IN[y];
      const cls = `wb-water${i === n - 1 ? ' wb-surf' : ''}${i >= from ? ' wb-new' : ''}`;
      return `<rect class="${cls}" fill="${i === n - 1 ? '#a9d6ff' : '#6fa8ec'}" x="${x}" y="${y}" width="${w}" height="1"${i >= from ? ` style="animation-delay:${(i - from) * 45}ms"` : ''}/>`;
    }).join('');
    return `<svg class="water-bottle" viewBox="0 0 12 28" width="48" height="112" shape-rendering="crispEdges" role="img" aria-label="${esc(label)}">
        <path class="wb-glass" fill="#e6f2ff" d="${glass}"/>${water}
        <path class="wb-mark" fill="#6a4c55" fill-opacity=".4" d="${cells([[10, 22, 1], [10, 17, 1], [10, 12, 1]])}"/>
        <path class="wb-shine" fill="#fff" fill-opacity=".55" d="M2 9h1v14h-1z"/>
        <path class="wb-line" fill="#6a4c55" d="${pick('o')}"/><path class="wb-cap" fill="#ffb0c6" d="${pick('c')}"/>
        ${done ? `<path class="wb-spark" fill="#ffd76e" d="${cells([[1, 1, 1], [0, 2, 1], [2, 2, 1], [1, 3, 1], [10, 4, 1], [11, 5, 1], [9, 5, 1], [10, 6, 1]])}"/>` : ''}
      </svg>`;
  }

  /** The gear that opens your cup, bottle and goal sizes. */
  function waterGear(cls) {
    return `<button class="${cls}" data-a="water-sizes" aria-expanded="${waterEdit}" title="Cup, bottle and goal sizes" aria-label="Cup, bottle and goal sizes">${icon('gear')}</button>`;
  }

  /** The bottle that fills up as you log a cup or a bottle, and your sizes when the gear is open. */
  function waterBox() {
    const w = st().water;
    const t = today();
    const list = state.water[t] || [];
    const total = A.waterOn(state, t);
    const done = total >= w.goal;
    const n = waterRows(total, w.goal);
    const from = waterShown && waterShown.day === t ? Math.min(waterShown.n, n) : n;
    waterShown = { day: t, n };
    const last = list[list.length - 1];
    const L = A.WATER_LIMITS;
    const size = (k, label, step) => `<label><span>${label}</span><span class="ml-in"><input type="number" id="w-${k}" data-water="${k}" data-reset="1" min="${L[k][0]}" max="${L[k][1]}" step="${step}" value="${w[k]}" aria-label="${label}, in ml"><i>ml</i></span></label>`;
    const add = (kind, ml) => `<button class="water-add" data-a="water-add" data-ml="${ml}" title="Add a ${kind} (${A.mlText(ml)})"><b>+${Math.round(ml).toLocaleString('en-US')}</b><span>ml</span></button>`;
    return `<div class="water-box">
        <div class="water-main">
          ${bottleSvg(n, from, done, `${A.mlText(total)} of ${A.mlText(w.goal)}`)}
          <div class="water-side">
            <div class="water-total"><b>${Math.round(total).toLocaleString('en-US')}</b> / ${A.mlText(w.goal)}${done ? ` <span class="water-yay">${icon('check')} Goal!</span>` : ''}
              ${last ? `<button class="icon-btn water-undo" data-a="water-undo" title="Undo the last drink (${A.mlText(last)})" aria-label="Undo the last drink">${icon('undo')}</button>` : ''}</div>
            <div class="water-btns">${add('cup', w.cup)}${add('bottle', w.bottle)}</div>
          </div>
        </div>
        ${waterEdit ? `<div class="water-sizes">${size('cup', 'Cup', 10)}${size('bottle', 'Bottle', 10)}${size('goal', 'Daily goal', 50)}</div>` : ''}
      </div>`;
  }

  /** Water today on Pet Yard: part of your Drink water habit, so it goes when the habit does. */
  function waterCard() {
    if (!A.waterHabit(state)) return '';
    return `<section class="card pad water-card">
        <h2>${icon('drop')} Water today${waterGear('btn ghost small')}</h2>
        ${waterBox()}
      </section>`;
  }
  /** Your companion looking after you: little reminders, and asking if you've eaten. */
  function checkIns() {
    const n = st().nudges;
    const meals = st().meals;
    const nudgeTile = (r) => `<div class="nudge">
        <span title="${esc(nudgeName(r))}">${esc(nudgeName(r))}</span>
        <button class="nudge-x" data-a="nudge-remove" data-id="${esc(r.id)}" title="Remove" aria-label="Remove the ${esc(nudgeName(r))} reminder">${icon('x')}</button>
        <select data-nudge-every="${esc(r.id)}" aria-label="How often: ${esc(nudgeName(r))}">${nudgeOptions(r.every)}</select>
      </div>`;
    return `<div class="grid-even checkins">
        <section class="card pad nudge-box ${n.enabled ? '' : 'off'}">
          <div class="study-head"><h2>${icon('bell')} Reminders</h2>
            <label class="switch" title="Little pop-ups from ${esc(petName())}. Paused when you're away and in quiet hours."><input type="checkbox" data-nudge-enabled ${n.enabled ? 'checked' : ''} aria-label="Reminders"><span></span></label></div>
          <div class="nudges">
            ${n.list.map(nudgeTile).join('')}
            ${n.list.length < A.MAX_NUDGES ? `<button class="nudge nudge-add" data-a="nudge-new">${icon('plus')} Add</button>` : ''}
          </div>
          ${n.list.length ? '' : `<p class="empty">No reminders yet. Add water, stretches or anything you like.</p>`}
          <div class="quiet"><span class="quiet-l">${icon('moon')} Quiet hours</span>
            <span class="quiet-t"><input type="time" id="n-qs" data-nudge="quietStart" data-reset="1" value="${n.quietStart}" aria-label="Quiet from">
            to <input type="time" id="n-qe" data-nudge="quietEnd" data-reset="1" value="${n.quietEnd}" aria-label="Quiet until"></span></div>
        </section>
        <section class="card pad nudge-box meal-box ${meals.enabled ? '' : 'off'}">
          <div class="study-head"><h2>${icon('heart')} Meal check-ins</h2>
            <label class="switch" title="${esc(petName())} asks if you've eaten. Waits while you're away or focusing."><input type="checkbox" data-meals-enabled ${meals.enabled ? 'checked' : ''} aria-label="Meal check-ins"><span></span></label></div>
          <div class="meal-times">${A.MEALS.map((k) => `<label>${esc(A.MEAL_LABEL[k])}<input type="time" id="meal-${k}" data-meal="${k}" data-reset="1" value="${meals[k]}"></label>`).join('')}</div>
        </section>
      </div>`;
  }

  // ---------- Focus ----------
  // The Focus Nook pet cheers you on: when a round starts or ends, halfway, near the end and every 5 minutes. Click for more.
  const focusPet = { line: '', timer: null, last: Date.now() };
  function focusCheer(text) {
    const f = state.focus;
    focusPet.line = text || G.pick(f.phase === 'short' || f.phase === 'long' ? G.LINES.breakCheer : G.LINES.focusCheer, st().userName);
    focusPet.last = Date.now();
    if (view.tab !== 'focus') return;
    render();
    const btn = main.querySelector('.focus-pet-btn');
    if (btn) btn.classList.add('hop');
    clearTimeout(focusPet.timer);
    focusPet.timer = setTimeout(() => { focusPet.line = ''; if (view.tab === 'focus') render(); }, 6000);
  }

  /** The Focus Nook pet: at its desk with a laptop or book while studying. Frame 1 turns a page. */
  function focusPetSrc(frame) {
    const idle = state.focus.phase === 'idle';
    const eyes = focusPet.line || !(idle || state.focus.phase === 'work') ? 'happy' : 'open';
    return UI.petURL(state, 6, { eyes, prop: A.studyingWith(state), propFrame: frame });
  }
  /** Keep me company (study mode): its own switch, and laptop or book. Shows by the focus timer and on the desktop. */
  function studyCard() {
    const s = st();
    return `<section class="card pad study-card ${s.studyMode ? 'on' : ''}">
        <div class="study-head"><h2>${icon('book')} Keep me company</h2>
          <label class="switch"><input type="checkbox" data-set="studyMode" ${s.studyMode ? 'checked' : ''} aria-label="Keep me company"><span></span></label></div>
        <p class="sub">${esc(petName())} keeps you company here. It doesn't count as focus time.</p>
        <div class="study-picks" role="radiogroup" aria-label="Keep you company with">
          ${[['laptop', 'Laptop'], ['book', 'Book']].map(([id, l]) => `<button role="radio" class="study-pick ${s.studyProp === id ? 'on' : ''}" aria-checked="${s.studyProp === id}" data-a="study-prop" data-prop="${id}">
            <img src="${UI.petURL(state, 2, { prop: id })}" alt=""><span>${l}</span></button>`).join('')}
        </div>
      </section>`;
  }
  /** The focus call: everyone works with you, like a video call, with soft study sounds. */
  function callCard() {
    const s = st();
    const running = state.focus.phase !== 'idle';
    return `<section class="card pad call-card">
        <h2>${icon('video')} Focus call</h2>
        <div class="call-row">
          <button class="btn ${running ? 'primary' : ''}" data-a="open-call">${icon('video')} ${running ? 'Join the call' : 'Start a call'}</button>
          <label class="mini"><input type="checkbox" class="check" data-set="studyCall" ${s.studyCall ? 'checked' : ''}> Open it when I press Start</label>
          ${api.platform === 'web' ? '' : `<label class="mini"><input type="checkbox" class="check" data-set="studyRing" ${s.studyRing ? 'checked' : ''}> Ring me at planned focus times</label>`}
        </div>
      </section>`;
  }
  function pageFocus() {
    const f = state.focus;
    const fs = st().focus;
    const ds = state.stats.daily[today()] || { focus: 0 };
    const idle = f.phase === 'idle';
    const label = idle ? 'Ready when you are'
      : f.paused ? 'Paused'
        : f.phase === 'work' ? `Focusing · round ${(f.round || 0) + 1}`
          : f.phase === 'long' ? 'Long break. You earned it!' : 'Short break. Stretch a little!';
    const left = idle ? fs.work * 60000 : UI.focusLeft(state);
    const btns = idle
      ? `<button class="btn primary" data-a="focus-start">${icon('play')} Start ${fs.work} min focus</button>`
      : `${f.paused ? `<button class="btn primary" data-a="focus-resume">${icon('play')} Resume</button>` : `<button class="btn" data-a="focus-pause">${icon('pause')} Pause</button>`}
         <button class="btn" data-a="focus-skip">${icon('skip')} ${f.phase === 'work' ? 'Skip to break' : 'End break'}</button>
         <button class="btn danger" data-a="focus-stop">${icon('stop')} Stop</button>`;
    // Pick an area before you start, and its plant in the life garden grows from your focus time.
    const subject = !state.tags.length ? ''
      : idle ? `<label class="focus-subject">Working on:<select id="f-tag">${tagOptions(f.tagId || '')}</select></label>`
        : f.tagId ? `<div class="focus-subject">Working on: ${UI.tagChip(state, f.tagId)}</div>` : '';
    return `<div class="page-head">
        <div><h1>Focus Nook</h1><div class="sub">Work in short, focused rounds with breaks in between. ${esc(petName())} keeps you company.</div></div>
      </div>
      <div class="grid-2">
        <section class="card pad focus-card">
          <h2>${icon('timer')} Focus timer<button class="btn ghost small pop-out" data-a="pop-timer" title="Keep a small timer on top while you work in other apps">${icon('popout')} Pop out</button></h2>
          <div class="focus-say ${focusPet.line ? 'on' : ''}" aria-live="polite">${esc(focusPet.line || (idle ? `Press start and I'll cheer you on!` : `Click me for a cheer!`))}</div>
          <button class="focus-pet-btn" data-a="focus-cheer" title="Cheer me on!" aria-label="Ask ${esc(petName())} to cheer you on"><img class="focus-pet" src="${focusPetSrc(0)}" alt=""></button>
          <div class="focus-clock" data-clock>${UI.mmss(left)}</div>
          <div class="focus-phase">${label}</div>
          ${subject}
          <div class="focus-btns">${btns}</div>
          <p class="sub">Each finished session gives +15 XP and a treat.</p>
        </section>
        <div class="stack">
          ${callCard()}
          ${studyCard()}
          <section class="card pad">
            <h2>${icon('bolt')} Your focus</h2>
            <div class="tiles">
              <div class="tile"><div class="n">${ds.focus || 0}<small> min</small></div><div class="l">Today</div></div>
              <div class="tile"><div class="n">${state.stats.focusSessions}</div><div class="l">Sessions</div></div>
              <div class="tile"><div class="n">${(state.stats.focusMinutes / 60).toFixed(1)}<small> h</small></div><div class="l">All time</div></div>
            </div>
          </section>
          <section class="card pad">
            <h2>${icon('timer')} Timer</h2>
            <div class="field-grid">
              <label>Focus (minutes)<input type="number" id="f-work" data-focus="work" data-reset="1" min="1" max="120" value="${fs.work}"></label>
              <label>Short break<input type="number" id="f-short" data-focus="short" data-reset="1" min="1" max="30" value="${fs.short}"></label>
              <label>Long break<input type="number" id="f-long" data-focus="long" data-reset="1" min="1" max="60" value="${fs.long}"></label>
              <label>Long break every<input type="number" id="f-every" data-focus="longEvery" data-reset="1" min="2" max="8" value="${fs.longEvery}"></label>
            </div>
          </section>
        </div>
      </div>`;
  }

  // ---------- Companion bits (Welcome, Home and Settings) ----------
  function designLabel(pet, design) {
    const d = S.DESIGNS[pet] && S.DESIGNS[pet][design];
    return d ? d.label : design;
  }
  /** Colour choices for a companion. Special skins show locked until you earn them. */
  function swatches(p, freeOnly) {
    const list = G.PET_DESIGNS[p].filter((dz, i) => !freeOnly || i < G.FREE_SKINS);
    return `<div class="swatches">${list.map((dz) => {
      const have = A.canWear(state, p, dz);
      const label = have ? designLabel(p, dz) : `${designLabel(p, dz)}: locked. A special colour you can win as a trophy prize.`;
      return `<button type="button" class="swatch ${st().petDesigns[p] === dz ? 'on' : ''} ${have ? '' : 'locked'}" ${have ? `data-a="design" data-pet="${p}" data-design="${dz}"` : 'aria-disabled="true"'} title="${esc(label)}" aria-label="${esc(label)}"><img src="${UI.petURL(state, 1, { pet: p, design: dz, outfit: {} })}" alt=""></button>`;
    }).join('')}</div>`;
  }
  /** Seats for the yard: the bench, plus furniture you win. Locked ones say how to get them. */
  function seatPicker() {
    return `<div class="seat-picks">${Object.entries(G.SEATS).map(([id, seat]) => {
      const have = state.unlocked.seats.includes(id);
      const label = have ? seat.name : `${seat.name}: locked. Win it as a trophy prize or in a mystery gift.`;
      return `<button type="button" class="seat-pick ${st().seat === id ? 'on' : ''} ${have ? '' : 'locked'}" ${have ? `data-a="seat" data-seat="${id}"` : 'aria-disabled="true"'} title="${esc(label)}" aria-label="${esc(label)}">
        <img src="${UI.iconURL('seat', id, 2)}" alt=""><b>${esc(seat.name)}</b><span>${have ? (st().seat === id ? 'In your yard' : 'Use it') : 'A prize to win'}</span></button>`;
    }).join('')}</div>`;
  }
  function birthdayFields(prefix) {
    const [mm, dd] = (st().birthday || '-').split('-');
    return `<select id="${prefix}-bm" data-bday="m" aria-label="Birthday month"><option value="">Month</option>${MONTHS.map((m, i) => `<option value="${String(i + 1).padStart(2, '0')}" ${mm === String(i + 1).padStart(2, '0') ? 'selected' : ''}>${m}</option>`).join('')}</select>
      <select id="${prefix}-bd" data-bday="d" aria-label="Birthday day"><option value="">Day</option>${Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((d) => `<option value="${d}" ${dd === d ? 'selected' : ''}>${Number(d)}</option>`).join('')}</select>`;
  }
  function wardrobe() {
    const pet = st().activePet;
    const fit = A.activeOutfit(state, pet);
    return Object.entries(G.SLOTS).map(([slot, label]) => `<div class="slot-title">${label}</div><div class="items">
      <button class="item ${fit[slot] ? '' : 'on'}" data-a="wear" data-slot="${slot}" data-item="">Nothing</button>
      ${Object.entries(G.OUTFITS).filter(([, o]) => o.slot === slot).map(([id, o]) => {
        const have = state.unlocked.outfits.includes(id);
        const tip = have ? o.name : 'Locked. Win it as a trophy prize or in a mystery gift.';
        return `<button class="item ${fit[slot] === id ? 'on' : ''} ${have ? '' : 'locked'}" data-a="wear" data-slot="${slot}" data-item="${id}" title="${esc(tip)}"><img src="${UI.outfitURL(id, 2)}" alt="">${esc(o.name)}</button>`;
      }).join('')}
    </div>`).join('');
  }
  /** The next surprises (every 10 levels): [{ level, kind: 'friend' | 'gift' }]. */
  const friendsLeft = () => Math.max(0, Math.min(G.PET_ORDER.length - G.START_PETS - G.friendsBy(G.levelFromXp(state.pet.xp)),
    G.PET_ORDER.length - state.unlocked.pets.length - A.freeSpots(state) - A.boxesReady(state)));
  function surprises(n) {
    return G.nextSurprises(G.levelFromXp(state.pet.xp), friendsLeft(), n);
  }
  /** The levels where the friends you don't have yet will turn up. */
  function mysteryLevels() {
    return surprises(friendsLeft() * 2 + 1).filter((x) => x.kind === 'friend').map((x) => x.level);
  }
  function companionCard() {
    const s = st();
    const owned = G.PET_ORDER.filter((p) => state.unlocked.pets.includes(p));
    const sw = (key, label) => `<label class="switch"><input type="checkbox" data-set="${key}" ${s[key] ? 'checked' : ''} aria-label="${esc(label)}"><span></span></label>`;
    const row = (title, desc, control) => `<div class="set-row"><div class="lbl"><b>${title}</b>${desc ? `<span>${desc}</span>` : ''}</div>${control}</div>`;
    const buddies = owned.map((p) => `<div class="buddy ${p === s.activePet ? 'on' : ''}">
        <img src="${UI.petURL(state, 2, { pet: p })}" alt="">
        <b>${esc(s.petNames[p])}</b><span class="sub">${G.PETS[p].label}</span>
        ${p === s.activePet ? '<span class="chip">With you</span>' : `<button class="btn small" data-a="switch-pet" data-pet="${p}">Switch</button>`}
      </div>`).join('')
      + Array.from({ length: A.freeSpots(state) }, () => `<button type="button" class="buddy lock-tile open" data-a="pick-open">
        <img class="lock-img" src="${UI.iconURL('fx', 'pawopen', 4)}" alt=""><b>Free spot</b><span class="sub">Pick a friend</span></button>`).join('')
      + Array.from({ length: A.boxesReady(state) }, () => `<button type="button" class="buddy lock-tile open ready" data-a="open-box">
        <img class="lock-img" src="${UI.iconURL('fx', 'pawopen', 4)}" alt=""><b>Mystery box</b><span class="sub">Ready to open!</span></button>`).join('')
      + mysteryLevels().map((l) => `<div class="buddy lock-tile" title="A mystery friend is inside. It opens at level ${l}.">
        <img class="lock-img" src="${UI.iconURL('fx', 'pawlock', 4)}" alt=""><b>Mystery box</b><span class="sub">Opens at level ${l}</span></div>`).join('');
    return `<section class="card pad" id="companion"><h2>${icon('paw')} Your companions</h2>
      <p class="sub">Switch any time. Each mystery box holds a friend you don't have yet.</p>
      <div class="buddies">${buddies}</div>
      ${row('Colour', 'Special skins can be trophy prizes.', swatches(s.activePet))}
      ${row('Name', '', `<form class="inline-form tight" data-form="rename"><input id="pet-name" data-reset="1" value="${esc(petName())}" maxlength="24" aria-label="Companion's name"><button class="btn small">Rename</button></form>`)}
      ${row('On the desktop', '', `<div class="pair">${sw('showPet', 'Show companion on the desktop')}<select id="set-size" data-set-num="petSize" data-reset="1" aria-label="Size">${SIZES.map(([l, n]) => `<option value="${n}" ${s.petSize === n ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`)}
      ${row('How to play', '', '<button class="btn small" data-a="tips-again">Show the tips again</button>')}
    </section>`;
  }

  // ---------- Achievements ----------
  // One calm page: the few goals you're closest to, the next goal in each series by category,
  // and the trophies you've already won tucked away in a shelf you can open.
  const ACH_ICONS = { todos: 'list', top3: 'steps', deadlines: 'flag', focus: 'timer', habits: 'sprout', planning: 'calendar', play: 'game', growing: 'star' };
  const ACH_SHOW = 4; // goals shown per category before "more"
  const WEEK_SHOW = 4; // things shown in a Week Ahead day before its "more" arrow
  function achValue(a) {
    try { return Math.max(0, a.value(state) || 0); } catch (e) { return 0; }
  }
  const achFmt = (a, v) => (a.unit === 'min' ? `${(v / 60).toFixed(1).replace(/\.0$/, '')} h` : String(v));
  /** The next goal in every series you haven't finished: [{ a, v, pct, step, list }]. */
  function achNext() {
    const bySeries = new Map();
    for (const a of G.ACHIEVEMENTS) {
      if (!bySeries.has(a.series)) bySeries.set(a.series, []);
      bySeries.get(a.series).push(a);
    }
    const out = [];
    for (const list of bySeries.values()) {
      const step = list.findIndex((a) => !state.achievements[a.id]);
      if (step < 0) continue;
      const a = list[step];
      const v = Math.min(achValue(a), a.goal);
      out.push({ a, v, pct: Math.round((v / a.goal) * 100), step, list });
    }
    return out;
  }
  function prizePic(reward) {
    const [kind, id] = reward;
    return kind === 'treat' ? `<img src="${UI.iconURL('treat', id, 2)}" alt="">`
      : kind === 'outfit' ? `<img src="${UI.outfitURL(id, 1)}" alt="">`
        : kind === 'treats' ? `<img src="${UI.iconURL('treat', 'cookie', 2)}" alt="">`
          : kind === 'skin' ? `<img src="${UI.petURL(state, 1, { pet: id.split('/')[0], design: id.split('/')[1], outfit: {} })}" alt="">`
            : kind === 'seat' ? `<img src="${UI.iconURL('seat', id, 1)}" alt="">`
              : kind === 'toy' ? `<img src="${UI.iconURL('toy', id === 'feather' ? 'wand' : id, 2)}" alt="">`
                : kind === 'snack' ? `<img src="${UI.iconURL('treat', id, 2)}" alt="">` : themeDot(id);
  }
  /** A surprise prize: you see what's inside only when you've won the trophy. */
  const giftPic = () => `<img src="${UI.iconURL('fx', 'gift', 2)}" alt="">`;
  const prizeLabel = (reward) => G.rewardName(reward).replace(/ skin$/, '');
  function achCard({ a, v, step, list }) {
    const later = list.slice(step + 1);
    const pips = list.length > 1
      ? `<span class="ach-pips" role="img" aria-label="Goal ${step + 1} of ${list.length}" title="${later.length ? esc(`Then: ${later.map((x) => `${x.name} (${achFmt(x, x.goal)})`).join(', ')}`) : 'Last one in this set'}">${list.map((x, i) => `<i class="${i < step ? 'got' : i === step ? 'now' : ''}"></i>`).join('')}</span>` : '';
    return `<div class="ach">
        <span class="badge"><img src="${UI.iconURL('fx', 'lock', 3)}" alt="Locked"></span>
        <div class="main">
          <b>${esc(a.name)}${pips}</b>
          <span class="ach-desc">${esc(a.desc)}</span>
          <span class="ach-bar"><span class="progress thin"><span style="width:${Math.min(100, Math.round((v / a.goal) * 100))}%"></span></span><span class="ach-n">${achFmt(a, v)}/${achFmt(a, a.goal)}</span></span>
        </div>
      </div>`;
  }
  /** What you won for a trophy: the prize you picked, a button if you haven't picked yet, or (from before) its old prize. */
  function wonPrize(a) {
    if (state.prizes.some((p) => p.id === a.id)) return `<button class="btn small primary" data-a="prize-open" data-id="${a.id}">Pick prize</button>`;
    const r = state.prizesWon[a.id] || a.reward;
    return `<span class="prize-pic" title="You won: ${esc(G.rewardName(r))}">${prizePic(r)}</span>`;
  }
  function pageAchievements() {
    const list = G.ACHIEVEMENTS;
    const won = list.filter((a) => state.achievements[a.id]).sort((x, y) => state.achievements[y.id] - state.achievements[x.id]);
    const next = achNext();
    const left = (n) => {
      const togo = n.a.goal - n.v;
      return n.a.unit === 'min' ? `${achFmt(n.a, togo)} to go` : `${togo} to go`;
    };
    // Closest to done first; when nothing has started yet, the easiest goals.
    const upNext = next.slice().sort((x, y) => (y.pct - x.pct) || ((x.a.goal - x.v) - (y.a.goal - y.v))).slice(0, 3);
    const open = view.achOpen || (view.achOpen = new Set());
    const cats = Object.keys(G.ACH_CATS).map((cat) => {
      const all = list.filter((a) => a.cat === cat);
      const items = next.filter((n) => n.a.cat === cat).sort((x, y) => y.pct - x.pct);
      const shown = open.has(cat) ? items : items.slice(0, ACH_SHOW);
      const more = items.length - ACH_SHOW;
      return `<section class="ach-group">
        <h2>${icon(ACH_ICONS[cat] || 'trophy')} ${esc(G.ACH_CATS[cat])} <span class="count">${all.filter((a) => state.achievements[a.id]).length} / ${all.length}</span></h2>
        <div class="ach-grid">
          ${shown.map(achCard).join('')}
          ${!items.length ? `<div class="ach ach-all"><span class="badge"><img src="${UI.iconURL('fx', 'trophy', 3)}" alt=""></span><div class="main"><b>All done here!</b><span class="ach-desc">You've won every trophy in this set.</span></div></div>` : ''}
          ${more > 0 ? `<button class="ach-more" data-a="ach-more" data-cat="${cat}" aria-expanded="${open.has(cat)}">${open.has(cat) ? 'Show less' : `+ ${more} more goal${more === 1 ? '' : 's'}`}</button>` : ''}
        </div>
      </section>`;
    }).join('');
    const shelf = won.length ? `<section class="ach-archive">
        <button class="ach-archive-head" data-a="ach-archive" aria-expanded="${!!view.achArchive}">
          <span class="ach-shelf-pics">${won.slice(0, 6).map(() => `<img src="${UI.iconURL('fx', 'trophy', 2)}" alt="">`).join('')}</span>
          <span class="ach-archive-t"><b>Trophies you've won</b><span>${won.length} so far. ${state.prizes.length ? `<b class="ach-to-pick">${state.prizes.length} prize${state.prizes.length === 1 ? '' : 's'} to pick</b>` : `Newest: ${esc(won[0].name)}`}</span></span>
          <span class="ach-archive-chev">${icon(view.achArchive ? 'up' : 'down')}</span>
        </button>
        ${view.achArchive ? `<div class="ach-won">${won.map((a) => `<div class="ach-mini">
            <img class="ach-mini-cup" src="${UI.iconURL('fx', 'trophy', 2)}" alt="">
            <span class="ach-mini-t"><b>${esc(a.name)}</b><span>${esc(a.desc)}</span><span class="ach-got">${icon('check')} ${esc(fmt(P.dateKey(new Date(state.achievements[a.id])), { weekday: false }))}</span></span>
            ${wonPrize(a)}
          </div>`).join('')}</div>` : ''}
      </section>` : '';
    return `<div class="page-head">
        <div><h1>Trophy Shelf</h1><div class="sub">Finish a goal, then pick 1 of 3 surprise prizes for ${esc(petName())}.</div></div>
        <div class="ach-total"><b>${icon('trophy')} ${won.length} / ${list.length}</b><div class="progress"><span style="width:${Math.round((won.length / list.length) * 100)}%"></span></div></div>
      </div>
      ${upNext.length ? `<section class="card pad ach-up">
        <h2>${icon('star')} Up next <span class="sub">Closest to a new trophy</span></h2>
        <div class="ach-up-list">${upNext.map((n) => `<div class="ach-up-item">
            <span class="prize-pic" title="A surprise prize">${giftPic()}</span>
            <span class="ach-up-t"><b>${esc(n.a.name)}</b><span class="ach-desc">${esc(n.a.desc)}</span>
              <span class="ach-bar"><span class="progress thin"><span style="width:${n.pct}%"></span></span><span class="ach-n">${esc(left(n))}</span></span></span>
          </div>`).join('')}</div>
      </section>` : ''}
      ${shelf}
      ${window.Garden.shelfHTML(state)}
      ${cats}`;
  }

  // ---------- Settings ----------
  const SET_TABS = [['pets', 'Companions', 'paw'], ['you', 'You', 'smile'], ['look', 'Look', 'heart'], ['calendars', 'Calendars', 'calendar'], ['plan', 'Planning', 'clock'], ['app', 'App', 'gear']];
  function pageSettings() {
    const s = st();
    const sw = (key, label) => `<label class="switch"><input type="checkbox" data-set="${key}" ${s[key] ? 'checked' : ''} aria-label="${esc(label)}"><span></span></label>`;
    const row = (title, desc, control) => `<div class="set-row"><div class="lbl"><b>${title}</b>${desc ? `<span>${desc}</span>` : ''}</div>${control}</div>`;
    const themes = Object.entries(G.THEMES).map(([id, th]) => {
      const have = state.unlocked.themes.includes(id);
      const by = G.unlockedBy('theme', id);
      return `<button class="theme-btn ${s.theme === id ? 'on' : ''}" data-a="theme" data-th="${id}" ${have ? '' : 'disabled'} title="${esc(have ? th.name : `Locked. Earn “${by ? by.name : '?'}”: ${by ? by.desc : ''}`)}">${themeDot(id)}${esc(th.name)}${have ? '' : icon('lock')}</button>`;
    }).join('');
    const tags = state.tags.map((t) => `<div class="tag-row">
        <input type="color" value="${t.color}" data-tagcolor="${t.id}" aria-label="Colour for ${esc(t.name)}">
        <input id="tag-${t.id}" data-tagname="${t.id}" data-reset="1" value="${esc(t.name)}" maxlength="40" class="grow" aria-label="Area name">
        <button class="icon-btn" data-a="del-tag" data-id="${t.id}" title="Delete">${icon('trash')}</button>
      </div>`).join('');

    const tab = SET_TABS.some(([id]) => id === view.setTab) ? view.setTab : 'pets';
    const keys = esc(prettyKey(s.hotkey));
    const sections = {
      pets: () => companionCard(),
      you: () => `<section class="card pad"><h2>${icon('smile')} You</h2>
          ${row(`What ${esc(petName())} calls you`, '', `<form class="inline-form tight" data-form="username"><input id="set-name" data-reset="1" value="${esc(s.userName)}" maxlength="30" placeholder="Your name" aria-label="Your name"><button class="btn small">Save</button></form>`)}
          ${row('Your birthday', `${esc(petName())} will throw you a party.`, `<div class="bday">${birthdayFields('s')}</div>`)}
        </section>`,
      look: () => `<section class="card pad"><h2>${icon('heart')} Look</h2>
          ${row('Light or dark', 'Auto follows your computer.', `<div class="seg" role="group" aria-label="Light or dark">${MODES.map(([m, l, ic]) => `<button class="${s.mode === m ? 'on' : ''}" data-a="mode" data-mode="${m}" aria-pressed="${s.mode === m}">${icon(ic)}${l}</button>`).join('')}</div>`)}
          ${row('Colour', 'Pastel in light mode, neon in dark.', `<div class="themes">${themes}</div>`)}
        </section>
        <section class="card pad"><h2>${icon('home')} Pet Yard seat</h2>
          <p class="sub">Pick where ${esc(petName())} sits in the yard. Win more furniture from trophies and mystery gifts.</p>
          ${seatPicker()}
        </section>
        <section class="card pad"><h2>${icon('list')} Desktop widgets</h2>
          ${row('To-do list', 'Keep it on top of other windows, or let it sit on your desktop.', `<div class="pair">${sw('showTodoWidget', 'Show to-do widget')}<label class="mini"><input type="checkbox" class="check" data-set="todoOnTop" ${s.todoOnTop ? 'checked' : ''}> On top</label></div>`)}
          ${row('Deadlines board', 'Big countdowns for what\'s due.', `<div class="pair">${sw('showDeadlineWidget', 'Show deadlines widget')}<label class="mini"><input type="checkbox" class="check" data-set="deadlineOnTop" ${s.deadlineOnTop ? 'checked' : ''}> On top</label></div>`)}
        </section>`,
      calendars: () => googleCard() + calendarsCard() + holidaysCard(),
      plan: () => `<section class="card pad"><h2>${icon('clock')} Planning</h2>
          ${row('Reminders', 'For to-dos with a time, and events from Google or calendar links. Events you make here each have their own, in the event.', `<select id="set-lead" data-set-num="reminderLead" data-reset="1">${A.LEADS.map((n) => `<option value="${n}" ${s.reminderLead === n ? 'selected' : ''}>${n ? `${n} min before` : 'When it starts'}</option>`).join('')}</select>`)}
          ${row('Week starts on', '', `<select id="set-week" data-set-num="weekStartsOn" data-reset="1"><option value="1" ${s.weekStartsOn === 1 ? 'selected' : ''}>Monday</option><option value="0" ${s.weekStartsOn === 0 ? 'selected' : ''}>Sunday</option></select>`)}
          ${row('Weekend', 'For the weekend countdown. Kedah, Kelantan and Terengganu rest on Friday and Saturday.', `<select id="set-weekend" data-set-str="weekend" data-reset="1" aria-label="Weekend">${[['sat-sun', 'Saturday and Sunday'], ['fri-sat', 'Friday and Saturday']].map(([v, l]) => `<option value="${v}" ${s.weekend === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
          ${row('24-hour clock', '', sw('use24h', '24-hour clock'))}
          ${row('Quick add shortcut', `Try it from any app: <code>report due fri 5pm #work</code>`, `<select id="set-hotkey" data-set-str="hotkey" data-reset="1" aria-label="Quick add shortcut, now ${keys}">${A.HOTKEYS.map((k) => `<option value="${k}" ${s.hotkey === k ? 'selected' : ''}>${esc(prettyKey(k))}</option>`).join('')}</select>`)}
        </section>
        ${examCard()}
        <section class="card pad"><h2>${icon('book')} Areas</h2>
          <p class="sub">Colour-code the parts of your life: classes, work, home, hobbies. In quick add, use <code>#name</code>.</p>
          ${tags || ''}
          <form class="inline-form" data-form="tag" style="margin-top:8px">
            <input id="tag-new" class="grow" placeholder="e.g. Maths, Work, Gym" maxlength="40" autocomplete="off" aria-label="New area">
            <button class="btn">${icon('plus')} Add</button>
          </form>
        </section>`,
      app: () => `<section class="card pad"><h2>${icon('gear')} App</h2>
          ${row('Open when my computer starts', `${esc(petName())} pops up by itself when you sign in. Works in the installed app.`, sw('startAtLogin', 'Open when my computer starts'))}
          ${row('Your data', 'Saved in this browser, on this device only. No account needed.', `<button class="btn small" data-a="data-folder">${icon('folder')} Open folder</button>`)}
          ${saferRow(row)}
          ${row('Move to a new computer', 'Save a copy locked with a password, then open it in Shelldule on the new computer.', `<div class="set-btns"><button class="btn small" data-a="copy-save">${icon('upload')} Save a copy</button><button class="btn small" data-a="copy-open">${icon('folder')} Open a copy</button></div>`)}
          ${row('Close Shelldule', 'Closes everything, including the pet on your desktop. Open it again from the Start menu.', `<button class="btn small danger" data-a="quit">${icon('x')} Close</button>`)}
          ${row('Shelldule', version ? `Version ${esc(version)} · free to use` : 'Free to use', '')}
        </section>`,
    };
    return `<div class="settings">
      <div class="page-head"><div><h1>Settings</h1></div></div>
      <div class="set-tabs" role="tablist" aria-label="Settings sections">${SET_TABS.map(([id, l, ic]) => `<button role="tab" class="${tab === id ? 'on' : ''}" aria-selected="${tab === id}" data-a="set-tab" data-tab="${id}">${icon(ic)}<span>${l}</span></button>`).join('')}</div>
      <div class="stack">${sections[tab]()}</div>
    </div>`;
  }

  const seatWord = () => (G.SEATS[st().seat] || G.SEATS.bench).short;
  /** The public holiday on this day: built in for Singapore and Malaysia, downloaded for other countries. */
  function holidayOn(k) {
    return D.holidays(st(), state.holidays).days[k] || '';
  }
  function holidaysCard() {
    const s = state.settings;
    const h = state.holidays;
    const region = s.holidayRegion && s.holidayRegion !== 'none' ? s.holidayRegion : '';
    const built = !!region && D.hasBuiltIn(region);
    const ready = built || (!!region && h.region === region);
    const t = today();
    const H = D.holidays(s, h);
    const next = ready ? Object.keys(H.days).filter((k) => k >= t).sort().slice(0, 3) : [];
    let status = 'Shows days off in your plans, and counts down to the next one. Free, no sign-in needed.';
    if (region && !ready && h.error) status = `<span class="chip danger">Couldn't load</span> ${esc(h.error)}`;
    else if (region && !ready) status = 'Loading holidays…';
    else if (next.length) status = 'Next: ' + next.map((k) => `${esc(H.days[k])} (${esc(fmt(k, { weekday: false }))})`).join(', ');
    // The browser version can't download holiday calendars: only the countries built in.
    const web = api.platform === 'web';
    const opts = Object.entries(P.HOLIDAY_REGIONS).filter(([code]) => !web || D.hasBuiltIn(code) || code === region)
      .sort((a, b) => a[1][0].localeCompare(b[1][0]))
      .map(([code, [name]]) => `<option value="${code}" ${region === code ? 'selected' : ''}>${esc(name)}</option>`).join('');
    const states = Object.entries(P.MY_STATES).map(([code, name]) => `<option value="${code}" ${s.holidayState === code ? 'selected' : ''}>${esc(name)}</option>`).join('');
    return `<section class="card pad"><h2>${icon('star')} Public holidays</h2>
      <div class="set-row"><div class="lbl"><b>Country</b><span>${status}</span></div>
        <select id="set-holidays" data-set-str="holidayRegion" aria-label="Country for public holidays">
          ${s.holidayRegion === null ? '<option value="" selected disabled>Choose your country</option>' : ''}
          <option value="none" ${s.holidayRegion === 'none' ? 'selected' : ''}>Don't show holidays</option>${opts}
        </select></div>
      ${region === 'MY' ? `<div class="set-row"><div class="lbl"><b>State</b><span>Holidays differ by state.${s.holidayState ? '' : ' For now you see the ones all of Malaysia has.'}</span></div>
        <select id="set-hstate" data-hstate="1" aria-label="Your state, for its public holidays">
          <option value="" ${s.holidayState ? '' : 'selected'}>All of Malaysia</option>${states}
        </select></div>` : ''}
      ${built ? `<p class="sub">From the official list by ${esc(D.SOURCES[region])}. Dates for some festivals can still change.</p>` : ''}
    </section>`;
  }
  /** Your countdown to a big day (exams, a trip, a launch), shown on the Pet Yard. */
  function examCard() {
    const ex = st().exam;
    return `<section class="card pad" id="exams"><h2>${icon(ex.papers ? 'book' : 'calendar')} Countdown</h2>
      <p class="sub">${esc(petName())} counts down to a big day on the Pet Yard: exams, a trip, a launch. Give it a name and its first and last day.</p>
      <form class="exam-form" data-form="exam">
        <div class="field-grid">
          <label>Name<input id="exam-name" data-reset="1" value="${esc(ex.name)}" maxlength="40" placeholder="${ex.papers ? 'Exams' : 'Big day'}" autocomplete="off"></label>
          <label>First day<input type="date" id="exam-start" data-reset="1" value="${ex.start}"></label>
          <label>Last day<input type="date" id="exam-end" data-reset="1" value="${ex.end}"></label>
        </div>
        <label class="exam-papers"><input type="checkbox" class="check" id="exam-papers" ${ex.papers ? 'checked' : ''}> It's exams: show which paper is next while they're on</label>
        ${ex.papers ? '<p class="sub">Add each paper as a deadline or event with exam, test or paper in its name, like “Chemistry paper 2”.</p>' : ''}
        <div class="set-btns"><button class="btn small primary">Save</button>${ex.start ? '<button type="button" class="btn small ghost" data-a="exam-clear">Clear</button>' : ''}<span class="sub exam-err" id="exam-err" role="alert"></span></div>
      </form>
      ${api.platform === 'web' || !ex.papers ? '' : `<p class="sub">On the day: if your exam uses Safe Exam Browser, Shelldule hides by itself while it's open, and comes back after.</p>`}
    </section>`;
  }

  function googleCard() {
    const g = state.google;
    const busy = view.gBusy;
    let body;
    if (!g.connected) {
      body = `<p class="sub">Sign in once and your main Google Calendar syncs both ways. Events you add or change here show up in Google, and changes in Google show up here.</p>
        <button class="btn primary" data-a="g-signin" ${gInfo.ready ? '' : 'disabled'}>${icon('user')} Sign in with Google</button>
        ${gInfo.ready ? '' : `<p class="sub g-note">${esc(gInfo.note || "Google sign-in isn't set up in this copy of Shelldule yet.")}${api.platform === 'web' ? '' : ' You can still add Google with a calendar link below (one way only).'}</p>`}`;
    } else {
      const status = g.error ? `<span class="chip danger" title="${esc(g.error)}">Not syncing</span> ${esc(g.error)}`
        : busy === 'sync' ? 'Syncing…' : `Synced ${esc(ago(g.lastSync))}`;
      const twice = state.feeds.some((f) => /(^|\.)google\.com$/i.test(hostOf(f.url)));
      body = `<p class="sub">Your main Google Calendar syncs both ways, every 5 minutes and a few seconds after you change something. Deadlines stay in Shelldule.</p>
        <div class="feeds"><div class="feed">
          <span class="dot" style="background:${UI.tagColor(state, g.tagId) || 'var(--accent)'}"></span>
          <div class="main"><b>${esc(g.calendar || 'Main calendar')}</b><span class="sub">${status}</span></div>
          <select data-gtag="1" aria-label="Area for Google events">${tagOptions(g.tagId)}</select>
          <button class="icon-btn" data-a="g-sync" title="Sync now" aria-label="Sync Google Calendar now" ${busy ? 'disabled' : ''}>${icon('refresh')}</button>
        </div></div>
        ${twice ? '<p class="sub g-note">You also have a Google calendar link below. Remove it if you see events twice.</p>' : ''}
        <div class="g-actions">
          <label class="si-keep g-keep"><input type="checkbox" data-gkeep="1" ${g.remember ? 'checked' : ''} ${busy ? 'disabled' : ''}> Keep me signed in on this computer</label>
          ${g.needsSignin ? `<button class="btn primary small" data-a="g-signin" ${busy ? 'disabled' : ''}>${icon('user')} Sign in again</button>` : ''}
          <button class="btn small" data-a="g-signout" ${busy ? 'disabled' : ''}>${icon('x')} ${busy === 'signout' ? 'Signing out…' : 'Sign out'}</button>
        </div>`;
    }
    return `<section class="card pad" id="calendars"><h2>${icon('calendar')} Google Calendar</h2>${body}</section>`;
  }
  const hostOf = (url) => { try { return new URL(url).hostname; } catch (e) { return ''; } };

  function calendarsCard() {
    const feeds = state.feeds.map((f) => `<div class="feed">
        <span class="dot" style="background:${UI.tagColor(state, f.tagId) || 'var(--accent)'}"></span>
        <div class="main"><b>${esc(f.name)}</b>
          <span class="sub">${f.error ? `<span class="chip danger" title="${esc(f.error)}">Couldn't update</span> ${esc(f.error)}` : `${f.count} event${f.count === 1 ? '' : 's'} · updated ${esc(ago(f.lastSync))}`}</span></div>
        <select data-feedtag="${f.id}" aria-label="Area for ${esc(f.name)}">${tagOptions(f.tagId)}</select>
        <button class="icon-btn" data-a="feed-sync" data-id="${f.id}" title="Update now" aria-label="Update ${esc(f.name)} now">${icon('refresh')}</button>
        <button class="icon-btn" data-a="feed-del" data-id="${f.id}" title="Disconnect" aria-label="Disconnect ${esc(f.name)}">${icon('x')}</button>
      </div>`).join('');
    const [, steps, links] = CAL_HELP[view.calHelp] || CAL_HELP[0];
    return `<section class="card pad" id="calendar-links"><h2>${icon('link')} Calendar links</h2>
      <p class="sub">For Outlook, Apple, school timetables or any calendar with a link. Paste it once and Shelldule checks it every 15 minutes, so new classes and meetings appear by themselves. One way only: change these events in their own calendar.</p>
      <form class="inline-form" data-form="feed">
        <input id="feed-url" type="url" class="grow" placeholder="https://… or webcal://…" autocomplete="off" spellcheck="false" aria-label="Calendar link">
        <button class="btn primary" ${view.feedBusy ? 'disabled' : ''}>${icon('link')} ${view.feedBusy ? 'Connecting…' : 'Connect'}</button>
      </form>
      ${feeds ? `<div class="feeds">${feeds}</div>` : ''}
      <div class="cal-help">
        <div class="cal-help-head"><b>Where's my link?</b>
          <div class="seg small" role="tablist">${CAL_HELP.map(([n], i) => `<button role="tab" class="${i === view.calHelp ? 'on' : ''}" data-a="cal-help" data-i="${i}" aria-selected="${i === view.calHelp}">${n}</button>`).join('')}</div>
        </div>
        <ol>${steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
        ${links.length ? `<div class="cal-links">${links.map(([l, u]) => `<button class="btn small" data-a="open-link" data-url="${esc(u)}">${icon('ext')} ${esc(l)}</button>`).join('')}</div>` : ''}
      </div>
      <div class="file-row"><span class="sub">Have an .ics file instead? Drop it anywhere on this window, or</span>
        <button class="btn small" data-a="pick-ics">${icon('upload')} Choose file</button></div>
    </section>`;
  }

  // ---------- Home ----------
  const special = () => G.specialDay(today(), st().birthday);
  function greeting() {
    // Pick the words once per part of the day, so they don't change on every redraw.
    const h = new Date().getHours();
    const part = h < 12 ? 'am' : h < 18 ? 'pm' : 'eve';
    if (home.greetPart !== part) { home.greetPart = part; home.greetWord = G.greetingWord(h); }
    return G.greeting(new Date(), st().userName, st().birthday, home.greetWord);
  }
  /**
   * What your companion says when they come out: a birthday or holiday wish, good luck on a paper today,
   * or excitement the day before the weekend or a holiday (with confetti). [line, special]
   */
  function yardHello() {
    const sp = special();
    if (sp) return [greeting(), sp];
    const t = today();
    const you = st().userName;
    const ex = D.examChip(state, t, new Date().getHours() * 60 + new Date().getMinutes());
    if (ex && ex.paper && ex.paper.date === t) return [`Good luck with ${ex.paper.title}${you ? `, ${you}` : ''}! You've got this.`, null];
    const e = D.eve(t, st(), state.holidays);
    if (e) return [D.eveLine(e, t, you), { id: 'eve' }];
    return [greeting(), null];
  }
  // Countdowns to look forward to: yours (exams, a trip... once you've set it), the weekend and the next public holiday.
  const CD_ICON = { exam: 'calendar', weekend: 'sun', holiday: 'star' };
  const cdIcon = (c) => (c.id === 'exam' && st().exam.papers ? 'book' : CD_ICON[c.id]);
  function cdTitle(c) {
    if (c.id === 'weekend') return `${c.long ? 'Long weekend' : 'Weekend'}: ${fmt(c.date, { long: true })}`;
    if (c.id === 'holiday') return `${c.name}: ${fmt(c.date, { long: true, year: true })}${c.mayChange ? '. The date may still change.' : ''}`;
    const ex = st().exam;
    const p = c.paper;
    return `${p ? `${p.title}: ${fmt(p.date)}${p.time ? ` at ${UI.time(state, p.time)}` : ''}. ` : ''}${D.examName(ex)}: ${fmt(ex.start)}${ex.end !== ex.start ? ` to ${fmt(ex.end)}` : ''}. Click to change.`;
  }
  function countdownRow() {
    const now = new Date();
    const list = D.countdowns(state, today(), now.getHours() * 60 + now.getMinutes());
    if (!list.length) return '';
    return `<ul class="cd-row" aria-label="Countdowns">${list.map((c) => {
      const inner = `${icon(cdIcon(c))}<span>${esc(c.text)}</span>`;
      const cl = `cd cd-${c.id}${c.days === 0 ? ' now' : ''}`;
      return `<li>${c.id === 'exam' ? `<button type="button" class="${cl}" data-go="settings" data-anchor="exams" title="${esc(cdTitle(c))}">${inner}</button>`
        : `<span class="${cl}" title="${esc(cdTitle(c))}">${inner}</span>`}</li>`;
    }).join('')}</ul>`;
  }

  // The day at a glance: what you've already done, what's next, and what's still to come.
  function dayLines() {
    const t = today();
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const onToday = (ms) => !!ms && P.dateKey(new Date(ms)) === t;
    const n = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
    const list = (bits) => (bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1] : bits[0]);

    const done = [];
    const todosDone = state.todos.filter((x) => x.done && onToday(x.doneAt)).length;
    const dlsDone = state.deadlines.filter((x) => x.done && onToday(x.doneAt)).length;
    const habitsDone = state.habits.filter((h) => h.log[t]).length;
    const focusMin = (state.stats.daily[t] || {}).focus || 0;
    if (todosDone) done.push(n(todosDone, 'to-do'));
    if (dlsDone) done.push(n(dlsDone, 'deadline'));
    if (habitsDone) done.push(n(habitsDone, 'habit'));
    if (focusMin) done.push(`${focusMin} min of focus`);

    const evs = P.eventsOn(state.events, t);
    const next = evs.find((e) => !e.allDay && P.toMinutes(e.start) >= nowMin);
    const left = evs.filter((e) => e.allDay || P.toMinutes(e.end) > nowMin);
    const todos = A.todosFor(state, t, t).filter((x) => !x.done);
    const soon = A.upcomingDeadlines(state, t, 3);
    const rest = [];
    if (left.length) rest.push(n(left.length, 'event'));
    if (todos.length) rest.push(n(todos.length, 'to-do'));
    if (soon.length) rest.push(`${n(soon.length, 'deadline')} in the next 3 days`);

    const lines = [];
    if (done.length) lines.push(`<li class="done">${icon('check')}<span><b>Done today:</b> ${list(done)}. Nice work!</span></li>`);
    if (next) lines.push(`<li>${icon('clock')}<span><b>Next up:</b> ${esc(next.title)} at ${UI.time(state, next.start)}</span></li>`);
    if (rest.length) lines.push(`<li>${icon('list')}<span><b>Still to come:</b> ${list(rest)}</span></li>`);
    else lines.push(`<li>${icon('sun')}<span>Nothing left on your plate today. Enjoy it!</span></li>`);
    const sp = special();
    if (sp && sp.id === 'birthday') lines.push(`<li>${icon('star')}<span>Take it easy today, birthday star!</span></li>`);
    return `<ul class="day-lines">${lines.join('')}</ul>`;
  }

  const hasSnacks = () => state.unlocked.treats.some((id) => (state.pet.treats[id] || 0) > 0);
  /** Show the next tip you haven't seen yet. */
  function helpBulb() {
    if (!st().homeTipsDone || G.levelFromXp(state.pet.xp) >= HELP_UNTIL) return '';
    const name = esc(petName());
    const key = esc(prettyKey(st().hotkey));
    const panel = view.help ? `<div class="yard-help" role="dialog" aria-label="How to play">
        <button class="yc-x" data-a="help" aria-label="Close">${icon('x')}</button>
        <b class="yh-title">How to play with ${name}</b>
        <dl>${HELP.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v).replace(/NAME/g, name).replace('SEAT', seatWord()).replace('KEY', `<kbd>${key}</kbd>`)}</dd>`).join('')}</dl>
        <button class="link" data-a="tips-again">Show me step by step</button>
      </div>` : '';
    return `<button class="bulb ${view.help ? 'on' : ''}" data-a="help" title="How to play" aria-label="How to play" aria-expanded="${!!view.help}">${icon('bulb')}</button>${panel}`;
  }

  const playXpToday = () => (state.pet.playXp && state.pet.playXp.date === today() ? Math.min(30, state.pet.playXp.xp) : 0);
  function pageGames() {
    const name = esc(petName());
    const x = state.stats;
    const pet = UI.petURL(state, 4, { pose: 'paw', mouth: 'happy' });
    const snack = (id, cls) => `<img class="${cls}" src="${UI.iconURL('treat', id, 3)}" alt="">`;
    // Snack Blaster: your best time on the hardest level you've won.
    const blastLv = ['hard', 'medium', 'easy'].find((k) => A.blasterTimes(state, k).length);
    const blastBest = blastLv ? A.blasterTimes(state, blastLv)[0].ms : 0;
    const mmss = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${Math.floor((ms % 1000) / 100)}`;
    const wins = (n) => `${n} win${n === 1 ? '' : 's'}`;
    const games = [
      {
        id: 'blaster', name: 'Snack Blaster', tag: 'Team up',
        blurb: `Grumpy gloomies are floating in. You and ${name} throw snacks to cheer them up before they reach your house.`,
        stats: !x.blasterGames ? 'New! Not played yet' : blastLv ? `Best: ${mmss(blastBest)} on ${blastLv[0].toUpperCase() + blastLv.slice(1)} · ${wins(x.blasterWins)}` : `${wins(x.blasterWins)} · no best time yet`,
        art: snack('cookie', 's1') + snack('strawberry', 's2') + snack('cupcake', 's3'),
      },
      {
        id: 'football', name: 'Penalty shootout', tag: 'You vs. ' + name,
        blurb: `Take turns with ${name}: shoot at the goal, then dive to save. Most goals wins.`,
        stats: x.footballGames ? `${x.footballWins} win${x.footballWins === 1 ? '' : 's'} · ${x.goals} goal${x.goals === 1 ? '' : 's'}` : 'Not played yet',
        art: `<img class="ball" src="${UI.iconURL('fx', 'football', 3)}" alt="">`,
      },
      {
        id: 'memory', name: 'Snack pairs', tag: 'Memory',
        blurb: `Flip cards to find matching snacks. Race ${name} to clear your board first, or team up and beat the clock together.`,
        stats: x.memoryGames ? `${x.memoryWins} win${x.memoryWins === 1 ? '' : 's'} · ${x.pairsFound} pair${x.pairsFound === 1 ? '' : 's'} found` : 'New! Not played yet',
        art: `<span class="mc mc1"></span><span class="mc mc2"><img src="${UI.iconURL('treat', 'donut', 3)}" alt=""></span><span class="mc mc3"><img src="${UI.iconURL('treat', 'donut', 3)}" alt=""></span><span class="mc mc4"></span>`,
      },
    ];
    return `<div class="page-head">
        <div><h1>Play Corner</h1><div class="sub">Play with ${name} to earn XP. Win a game for a snack (once a day each).</div></div>
        <span class="chip games-xp" title="Games, pats and fist bumps share this">${icon('star')} Play XP today: ${playXpToday()} / 30</span>
      </div>
      <div class="games-grid">${games.map((g) => `<button class="game-tile" data-a="game" data-game="${g.id}">
          <span class="gt-art ${g.id}"><img class="pet" src="${pet}" alt="">${g.art}</span>
          <span class="gt-body">
            <span class="gt-tag">${esc(g.tag)}</span>
            <b>${g.name}</b>
            <span class="gt-blurb">${g.blurb}</span>
            <span class="gt-foot"><span class="gt-stats">${g.stats}</span><span class="btn primary small">${icon('game')} Play</span></span>
          </span>
        </button>`).join('')}</div>
`;
  }

  function tipNext() {
    clearTimeout(home.tipTimer);
    if (st().homeTipsDone || view.tab !== 'home') { home.tip = null; yard.coach(null); return; }
    const i = TIPS.findIndex(([id]) => !home.tips.has(id) && !(id === 'feed' && !hasSnacks()));
    if (i < 0) {
      home.tip = null;
      yard.coach(null);
      act({ type: 'settings/update', patch: { homeTipsDone: true } });
      return;
    }
    const [id, target, text] = TIPS[i];
    home.tip = id;
    yard.coach({
      text: text.replace(/NAME/g, petName()).replace('SEAT', seatWord()).replace('KEY', prettyKey(st().hotkey)),
      target: target === 'tray' ? () => main.querySelector('.treat-list') : target,
      step: i + 1,
      total: TIPS.length,
      onClose: () => { home.tips.add(id); home.tip = null; yard.coach(null); home.tipTimer = setTimeout(tipNext, 500); },
    });
  }
  /** You did the thing a tip asked for (or another one on the list). */
  function tipDone(id) {
    if (st().homeTipsDone || home.tips.has(id)) return;
    home.tips.add(id);
    if (home.tip !== id) return;
    home.tip = null;
    const left = TIPS.some(([t]) => !home.tips.has(t) && !(t === 'feed' && !hasSnacks()));
    const i = TIPS.findIndex(([t]) => t === id);
    yard.coach({ text: left ? 'Yay, you got it!' : "You know all my tricks now. Let's have a great day!", target: TIPS[i][1] === 'tray' ? 'pet' : TIPS[i][1], yay: true, onClose: tipNext });
    clearTimeout(home.tipTimer);
    home.tipTimer = setTimeout(tipNext, left ? 1600 : 4000);
  }

  // ---------- Today's top 3 ----------
  function top3Card() {
    const t = today();
    const picks = A.top3For(state, t);
    const done = picks.filter((p) => p.item.done).length;
    const all = picks.length > 0 && done === picks.length;
    const slot = (p, i) => {
      if (!p) return all ? '' : `<li class="t3 open"><button class="t3-add" data-a="top3-pick">${icon('plus')}<span>${i === 0 ? 'Pick your first' : 'Add one more'}</span></button></li>`;
      const it = p.item;
      const title = it.text || it.title;
      const when = p.kind === 'deadline'
        ? `<span class="chip ${it.done ? 'ok' : P.daysBetween(t, it.date) <= 0 ? 'warn' : 'muted'}">${icon('flag')}${esc(it.done ? 'done' : P.countdown(it, Date.now(), st().use24h))}</span>`
        : it.time ? `<span class="chip muted">${UI.time(state, it.time)}</span>` : '';
      return `<li class="t3 ${it.done ? 'done' : ''}">
        <span class="t3-n" aria-hidden="true">${i + 1}</span>
        <input type="checkbox" class="check" ${p.kind === 'todo' ? `data-toggle-todo="${it.id}"` : `data-toggle-dl="${it.id}"`} ${it.done ? 'checked' : ''} aria-label="Done: ${esc(title)}">
        <div class="main"><div class="title" data-a="${p.kind === 'todo' ? 'edit-todo' : 'edit-dl'}" data-id="${it.id}">${esc(title)}</div>
          ${meta([when, stepsChip(p.kind, it, 'top3')])}${stepsPanel(p.kind, it, 'top3')}</div>
        <button class="step-x" data-a="top3-remove" data-kind="${p.kind}" data-id="${it.id}" title="Take off your top 3" aria-label="Take “${esc(title)}” off your top 3">${icon('x')}</button>
      </li>`;
    };
    return `<section class="card pad top3 ${all ? 'all-done' : ''}" id="top3">
      <h2>${icon('star')} Today's top 3 ${picks.length ? `<span class="count">${done}/${picks.length}</span>` : ''}</h2>
      ${picks.length ? `<ol class="t3-list">${[0, 1, 2].map((i) => slot(picks[i], i)).join('')}</ol>
        ${all ? `<p class="t3-yay">${icon('trophy')}<span>${picks.length >= A.TOP3_MAX ? 'All three done. You did it!' : 'All your picks are done. Lovely work!'}</span></p>` : ''}`
        : `<div class="t3-start"><p>What matters most today? Pick up to 3 things, and ${esc(petName())} will cheer you on.</p>
          <button class="btn primary" data-a="top3-pick">${icon('star')} Pick my top 3</button></div>`}
    </section>`;
  }
  // Once a day, a little while after saying hello, your companion asks about your top 3.
  function askTop3() {
    clearTimeout(home.askTimer);
    const ready = () => view.tab === 'home' && st().homeTipsDone && home.asked !== today() && !A.top3For(state, today()).length;
    if (!ready()) return;
    home.askTimer = setTimeout(() => {
      if (!ready()) return;
      home.asked = today();
      yard.say(`What are your top 3 for today${st().userName ? ', ' + st().userName : ''}?`, 6000);
    }, 7000);
  }

  function pageHome() {
    const t = today();
    const s = st();
    const lp = G.levelProgress(state.pet.xp);
    const hap = G.happiness(state.pet, Date.now());
    const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
    const evs = P.eventsOn(state.events, t)
      .filter((e) => e.allDay || P.toMinutes(e.end) > nowMin)
      .sort((a, b) => (a.allDay ? -1 : P.toMinutes(a.start)) - (b.allDay ? -1 : P.toMinutes(b.start)));
    // Today's list: deadlines due today (or late) first, then your to-dos.
    const list = A.upcomingDeadlines(state, t, 0).map(deadlineRow).concat(A.todosFor(state, t, t).filter((x) => !x.done).map(todoRow));
    const habits = state.habits.filter((h) => G.habitScheduled(h, t));
    const treats = state.unlocked.treats.filter((id) => (state.pet.treats[id] || 0) > 0);
    const myst = surprises(1)[0];
    const inMins = (e) => {
      const m = P.toMinutes(e.start) - nowMin;
      if (m <= 0) return 'now';
      return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
    };
    return `<section class="card home-hero">
        <div class="yard-wrap"><div id="yard-slot" class="yard-slot"></div>${helpBulb()}</div>
        <div class="hello">
          <div class="hello-main">
            <div class="sub">${esc(fmt(t, { long: true, year: true }))}${holidayOn(t) ? ` · <span class="hol-text">${icon('star')}${esc(holidayOn(t))}</span>` : ''}</div>
            <h1>${esc(greeting())}</h1>
            ${dayLines()}
            ${countdownRow()}
            ${s.userName ? '' : `<form class="inline-form tight" data-form="username">
              <input id="home-name" maxlength="30" placeholder="What should ${esc(petName())} call you?" aria-label="Your name" autocomplete="off">
              <button class="btn small">Save</button></form>`}
          </div>
          <div class="hello-side">
            <div class="hello-stats">
              <div class="hearts" title="${hap}% happy">${[0, 1, 2, 3, 4].map((i) => `<span class="${i < Math.round(hap / 20) ? 'on' : ''}">${icon('heart')}</span>`).join('')}</div>
              <span class="sub"><b>Level ${lp.level}</b> · ${A.boxesReady(state) ? '<button class="link" data-go="settings" data-anchor="companion">open your mystery box!</button>' : `mystery ${myst.kind === 'friend' ? 'box' : 'gift'} at ${myst.level}`}</span>
            </div>
            <div class="progress" title="${lp.into} of ${lp.need} XP to level ${lp.level + 1}"><span style="width:${lp.pct}%"></span></div>
            <div class="treat-row">
              <span class="sub" title="Drag a snack into the yard and hold it out, or click it">Feed your pet</span>
              <div class="treat-list">${treats.length ? treats.map((id) => `<button type="button" class="treat" data-treat="${id}" title="${esc(G.TREATS[id].name)}${id === G.PETS[s.activePet].favorite ? ` (${esc(petName())}'s favourite!)` : ''}"><img src="${UI.iconURL('treat', id, 3)}" alt="${esc(G.TREATS[id].name)}" draggable="false"><span>${state.pet.treats[id]}</span></button>`).join('')
                : '<span class="sub">None left. Finish to-dos to earn more!</span>'}</div>
            </div>
            ${toyBox()}
          </div>
        </div>
      </section>
      ${recapBanner() || saferBanner()}
      ${top3Card()}
      <div class="home-grid">
        <section class="card pad"><h2>${icon('clock')} Up next</h2>
          <ul class="rows">${evs.slice(0, 5).map((e) => `<li class="row"><span class="time">${e.allDay ? 'All day' : UI.time(state, e.start)}</span>
            <div class="main"><div class="title" data-a="edit-event" data-id="${e.id}" data-date="${t}">${esc(e.title)}</div>
            ${meta([!e.allDay && `<span class="chip ${P.toMinutes(e.start) - nowMin <= 15 ? 'warn' : 'muted'}">${inMins(e)}</span>`, UI.tagChip(state, e.tagId), e.location && `<span class="chip muted">${esc(e.location)}</span>`])}</div></li>`).join('')
            || `<li class="empty">Nothing else on your calendar today.</li>`}</ul>
          <div class="card-foot"><button class="btn ghost small" data-go="today">Open today ${icon('right')}</button>
            ${state.feeds.length || state.google.connected ? '' : `<button class="btn ghost small" data-go="settings" data-anchor="calendars">${icon('link')} Connect a calendar</button>`}</div>
        </section>
        <section class="card pad"><h2>${icon('list')} To-dos <span class="count">${list.length}</span></h2>
          <form class="inline-form" data-form="home-todo">
            <input id="home-todo" class="grow" placeholder="Add a to-do for today" autocomplete="off" maxlength="200" aria-label="New to-do">
            <button class="btn primary" aria-label="Add">${icon('plus')}</button>
          </form>
          <ul class="rows">${list.slice(0, 6).join('') || '<li class="empty">All clear. Nice!</li>'}</ul>
          ${list.length > 6 ? `<div class="card-foot"><button class="btn ghost small" data-go="today">${list.length - 6} more ${icon('right')}</button></div>` : ''}
        </section>
        <section class="card pad"><h2>${icon('sprout')} Habits today</h2>
          ${habits.length ? `<div class="suggest">${habits.map((h) => `<button class="hchip ${h.log[t] ? 'on' : ''} ${A.isWaterHabit(h) ? 'water-chip' : ''}" style="--c:${h.color}${A.isWaterHabit(h) ? `;--fill:${waterQuarter(t)}%` : ''}"${A.isWaterHabit(h) ? ` title="${esc(waterOf(t))}"` : ''} data-a="habit" data-id="${h.id}" data-date="${t}" aria-pressed="${!!h.log[t]}">${h.log[t] ? '✓ ' : ''}${esc(h.name)}</button>`).join('')}</div>`
            : `<p class="empty">${state.habits.length ? 'No habits planned for today.' : 'No habits yet.'}</p>`}
          <div class="card-foot"><button class="btn ghost small" data-go="habits">Habits ${icon('right')}</button></div>
        </section>
        ${waterCard()}
      </div>
      <section class="card pad dress-up"><h2>${icon('heart')} Dress up ${esc(petName())}</h2>
        <p class="sub">Win outfits as trophy prizes. Each companion keeps their own look.</p>
        ${wardrobe()}
      </section>`;
  }

  // The toy box under the snacks: pick which toy is out in the yard (and on the desktop).
  // It only shows once there's something to swap to (two toys or more), and holds five at most.
  function toyBox() {
    const s = st();
    const toys = Object.keys(G.TOYS).filter((id) => state.unlocked.toys.includes(id)).slice(0, 5);
    if (toys.length < 2) return '';
    const more = toys.length < Object.keys(G.TOYS).length;
    return `<div class="treat-row toy-row">
        <span class="sub">Toys</span>
        <div class="treat-list">${toys.map((id) => `<button type="button" class="toy-btn ${s.toy === id ? 'on' : ''}" data-a="toy" data-id="${id}" aria-pressed="${s.toy === id}" title="${esc(G.TOYS[id].name)}: ${esc(G.TOYS[id].tip)}"><img src="${UI.iconURL('toy', id === 'feather' ? 'wand' : id, 3)}" alt="${esc(G.TOYS[id].name)}" draggable="false"></button>`).join('')}
          ${more ? '<span class="sub toy-more">Win more toys as trophy prizes</span>' : ''}</div>
      </div>`;
  }

  // The yard on the Home page: kept alive between redraws so the companion doesn't jump around.
  const yard = window.Yard.create({
    getState: () => state,
    petName,
    onInteract: (kind) => act({ type: 'pet/interact', kind }),
    onFeed: async (treat) => {
      const res = await act({ type: 'pet/feed', treat });
      return ((res && res.effects) || []).find((e) => e.type === 'fed') || null;
    },
    // They ate the snack right out of your hand: the drag is over.
    onHandFed: () => {
      if (!snack) return;
      if (snack.ghost) snack.ghost.remove();
      snack = null;
    },
    onGarden: (tagId) => openGarden(tagId),
    onTip: (id) => tipDone(id),
  });

  // The life garden, up close: opened from the flower bed in the yard.
  const garden = window.Garden.create({
    getState: () => state,
    act,
    close: () => closeModal(),
    addTodo: (tagId) => openItem('todo', null, { tagId }),
  });
  function openGarden(tagId) {
    modal = { type: 'garden' };
    openModal('');
    garden.mount(modalRoot.querySelector('.modal'), tagId);
  }
  /** A pressed bouquet from the Trophy Shelf, up close. nav: 'older' or 'newer' when flipping from another one. */
  function openBouquet(id, nav) {
    const html = window.Garden.bouquetHTML(state, id);
    if (!html) return;
    modal = { type: 'bouquet', id };
    openModal(html);
    const box = modalRoot.querySelector('.modal');
    box.classList.add('bouquet-modal');
    box.setAttribute('aria-label', 'Pressed bouquet');
    const again = nav && (box.querySelector(`[data-nav="${nav}"]`) || box.querySelector('[data-nav]'));
    if (again) again.focus();
  }

  // Snacks: drag one from the tray into the yard and hold it out (they follow it about, jump for it
  // and nibble it from your hand), let go to drop it, or click to toss it next to your companion.
  let snack = null;
  document.addEventListener('pointerdown', (e) => {
    const t = e.target.closest('.treat[data-treat]');
    if (!t || e.button !== 0) return;
    e.preventDefault();
    snack = { id: t.dataset.treat, x: e.clientX, y: e.clientY, ghost: null };
  });
  document.addEventListener('pointermove', (e) => {
    if (!snack) return;
    if (!snack.ghost && Math.hypot(e.clientX - snack.x, e.clientY - snack.y) > 5) {
      snack.ghost = document.createElement('img');
      snack.ghost.className = 'snack-ghost';
      snack.ghost.src = UI.iconURL('treat', snack.id, 4);
      snack.ghost.alt = '';
      document.body.appendChild(snack.ghost);
    }
    if (snack.ghost) {
      // Over the yard, the yard draws the snack itself (pixel for pixel), so hide the floating one.
      const over = view.tab === 'home' && yard.lure(snack.id, e.clientX, e.clientY);
      if (!snack) return; // eaten right out of your hand
      snack.ghost.style.visibility = over ? 'hidden' : '';
      snack.ghost.style.transform = `translate(${e.clientX - 20}px, ${e.clientY - 20}px)`;
    }
  });
  document.addEventListener('pointerup', (e) => {
    if (!snack) return;
    const s = snack;
    snack = null;
    yard.lure(null);
    if (s.ghost) {
      s.ghost.remove();
      if (!yard.dropTreat(s.id, e.clientX, e.clientY)) toast(`Drop it on the grass for ${petName()}.`);
    } else yard.dropTreat(s.id);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && view.help && !modal) { view.help = false; render(); return; }
    if (e.key === 'Escape' && view.moodDay) { view.moodDay = null; render(); return; }
    const note = e.target.closest && e.target.closest('textarea[data-note]');
    if (note && e.key === 'Escape') { view.noteDay = null; render(); return; }
    if (note && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); note.form.requestSubmit(); return; }
    const t = e.target.closest && e.target.closest('.treat[data-treat]');
    if (t && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); yard.dropTreat(t.dataset.treat); }
  });

  // ---------- calendar files ----------
  async function importFile(file) {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast('That file is too big (over 10 MB).'); return; }
    const text = await file.text();
    if (!/BEGIN:VCALENDAR/i.test(text)) { toast(`“${file.name}” isn't a calendar file. Look for one ending in .ics.`); return; }
    const events = P.parseICS(text);
    if (!events.length) { toast('No events found in that file.'); return; }
    const res = await act({ type: 'import/ics', events, fileName: file.name });
    const fx = ((res && res.effects) || []).find((e) => e.type === 'imported');
    if (fx) toast(`Added ${fx.count} event${fx.count === 1 ? '' : 's'} from ${file.name}${fx.skipped ? ` (skipped ${fx.skipped} old ones)` : ''}.`);
  }

  // ---------- Sign in: your Google account is your Shelldule account ----------
  // Google's own "G", as its sign-in button guidelines ask.
  const GOOGLE_G = '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  /** from: 'first' (a new copy of Shelldule), 'back' (signed out when Shelldule last quit) or 'later' (the sidebar or Settings). */
  function openSignin(from, back, anchor) {
    view.signin = { from, back: back && back !== 'signin' && back !== 'boot' ? back : 'home', anchor };
    view.siKeep = state.google.remember !== false;
    goTab('signin');
  }
  function leaveSignin() {
    const s = view.signin || {};
    view.signin = null;
    if (s.from === 'first') goTab('welcome');
    else goTab(s.back || 'home', s.anchor);
  }
  function pageSignin() {
    const from = (view.signin && view.signin.from) || 'later';
    const waiting = view.gBusy === 'signin';
    const pic = from === 'first' ? UI.petURL(state, 4, { pet: 'turtle', outfit: {}, eyes: 'happy' }) : UI.petURL(state, 4, { eyes: 'happy', pose: 'paw' });
    const [title, lead] = {
      first: ['Welcome to Shelldule!', 'Sign up or log in with Google, and your Google Calendar and Shelldule stay in sync both ways. Or have a look around first.'],
      back: ['Welcome back!', `${esc(petName())} missed you. Log in to keep your Google Calendar in sync.`],
      later: ['Sign in to Shelldule', 'Sign up or log in with your Google account, and your Google Calendar and Shelldule stay in sync both ways.'],
    }[from] || [];
    return `<div class="card signin">
      <img class="si-pet" src="${pic}" alt="">
      <h1>${title}</h1>
      <p class="lead">${lead}</p>
      <div class="si-box">
        ${waiting
          ? `<div class="g-wait"><span>${icon('ext')} Finish signing in in your browser…</span><button class="btn small ghost" data-a="g-cancel">Cancel</button></div>`
          : `<button class="btn g-btn" data-a="g-go" ${gInfo.ready ? '' : 'disabled'}>${GOOGLE_G}<span>Continue with Google</span></button>`}
        <label class="si-keep"><input type="checkbox" data-sikeep="1" ${view.siKeep ? 'checked' : ''} ${waiting ? 'disabled' : ''}> Keep me signed in on this computer</label>
        ${gInfo.ready ? '' : `<p class="sub g-note">${esc(gInfo.note || "Google sign-in isn't set up in this copy of Shelldule yet.")}</p>`}
        <div class="si-or"><span>or</span></div>
        <button class="btn si-skip" data-a="si-skip" ${waiting ? 'disabled' : ''}>${from === 'first' ? 'Try it first' : 'Not now'}</button>
        ${from === 'first' ? `<p class="sub si-later">You can sign up any time from the sidebar.</p>
          <p class="sub si-move">Moving from another computer? <button class="link" data-a="copy-open">Open your copy</button></p>` : ''}
      </div>
      <p class="sub si-small">${icon('lock')} No new password. Shelldule only asks to see and edit your calendar events. Your to-dos, notes and pets stay on this computer.</p>
    </div>`;
  }

  // ---------- Welcome: three short steps ----------
  function pageWelcome() {
    const s = st();
    const step = view.wStep || 1;
    const picked = G.PET_ORDER.filter((p) => state.unlocked.pets.includes(p));
    const dots = [1, 2, 3].map((i) => `<span class="${i === step ? 'on' : i < step ? 'done' : ''}"></span>`).join('');
    let body = '';
    if (step === 1) {
      const later = mysteryLevels();
      body = `<h1>Welcome to Shelldule!</h1>
        <p class="lead">Pick <b>two</b> friends to keep you company. You can switch between them any time.${later.length ? ` The others join later as surprises.` : ''}</p>
        <div class="w-pets">${G.PET_ORDER.map((p) => {
          const on = picked.includes(p);
          return `<button type="button" class="w-pet ${on ? 'on' : ''}" data-a="pick-pet" data-pet="${p}" aria-pressed="${on}">
            <span class="tick">${icon('check')}</span>
            <img src="${UI.petURL(state, 3, { pet: p, outfit: {}, eyes: on ? 'happy' : 'open' })}" alt="">
            <b>${G.PETS[p].label}</b><span class="sub">${esc(G.PETS[p].blurb)}</span>
          </button>`;
        }).join('')}</div>
        <div class="w-foot"><span class="sub">${picked.length} of ${G.START_PETS} picked</span>
          <button class="btn primary" data-a="w-next" ${picked.length < G.START_PETS ? 'disabled' : ''}>Next ${icon('right')}</button></div>`;
    } else if (step === 2) {
      body = `<h1>Make them yours</h1>
        <p class="lead">Choose a colour and a name. Special skins can be won later as trophy prizes.</p>
        <div class="w-make">${picked.map((p) => `<div class="w-buddy ${p === s.activePet ? 'on' : ''}">
          <img class="big" src="${UI.petURL(state, 4, { pet: p, outfit: {}, eyes: 'happy' })}" alt="">
          ${swatches(p, true)}
          <input data-petname="${p}" value="${esc(s.petNames[p])}" maxlength="24" aria-label="Name your ${G.PETS[p].label.toLowerCase()}" autocomplete="off">
          ${p === s.activePet ? `<span class="chip">${icon('check')} Comes out first</span>` : `<button type="button" class="btn ghost small" data-a="switch-pet" data-pet="${p}">Start with this one</button>`}
        </div>`).join('')}</div>
        <div class="w-foot"><button class="btn ghost" data-a="w-back">${icon('left')} Back</button>
          <button class="btn primary" data-a="w-next">Next ${icon('right')}</button></div>`;
    } else {
      const n = esc(petName());
      body = `<div class="w-you">
          <img src="${UI.petURL(state, 4, { eyes: 'happy', pose: 'paw', outfit: {} })}" alt="">
          <h1>What should ${n} call you?</h1>
          <form data-form="w-you"><input id="w-you" value="${esc(s.userName)}" maxlength="30" placeholder="Your name or a nickname" aria-label="Your name" autocomplete="off"></form>
          <div class="w-bday"><span>When's your birthday? <span class="sub">(optional)</span></span>${birthdayFields('w')}</div>
          <p class="sub">${n} will greet you every day, and throw you a little party on your birthday.</p>
        </div>
        <div class="w-foot"><button class="btn ghost" data-a="w-back">${icon('left')} Back</button>
          <button class="btn primary" data-a="finish-welcome">Let's go!</button></div>`;
    }
    return `<div class="card welcome"><div class="w-steps" aria-label="Step ${step} of 3">${dots}</div>${body}</div>`;
  }
  async function finishWelcome() {
    const you = document.getElementById('w-you');
    await act({ type: 'settings/update', patch: { userName: you ? you.value.trim() : st().userName, onboarded: true } });
    goTab('home');
  }
  /** Save the names typed on the Welcome page. */
  async function saveWelcomeNames() {
    for (const input of main.querySelectorAll('[data-petname]')) {
      const name = input.value.trim();
      if (name && name !== st().petNames[input.dataset.petname]) await act({ type: 'pet/rename', pet: input.dataset.petname, name });
    }
  }

  // ---------- modals ----------
  function openModal(html) {
    modalRoot.innerHTML = `<div class="modal-back"><div class="card modal" role="dialog" aria-modal="true">${html}</div></div>`;
    const first = modalRoot.querySelector('input:not([type=checkbox]), select, textarea, button');
    if (first) first.focus();
  }
  function closeModal() {
    modalRoot.innerHTML = '';
    modal = null;
    garden.closed();
  }

  /** Fill a free spot: choose who moves in. */
  function openPick() {
    const left = G.PET_ORDER.filter((p) => !state.unlocked.pets.includes(p));
    if (!left.length || A.freeSpots(state) <= 0) return;
    modal = { type: 'pick' };
    openModal(`<h2>Pick a friend</h2><p class="sub">Who should move in with ${esc(petName())}?</p>
      <div class="pick-grid">${left.map((p) => `<button type="button" class="pick-card" data-a="pick-pet" data-pet="${p}">
        <img src="${UI.petURL(state, 2, { pet: p, outfit: {} })}" alt=""><b>${esc(G.PETS[p].label)}</b><span class="sub">${esc(G.PETS[p].blurb)}</span></button>`).join('')}</div>
      <div class="modal-btns"><button type="button" class="btn ghost" data-a="m-cancel">Not now</button></div>`);
  }
  /** Open a mystery box: it wiggles, pops, and a new friend says hi. */
  async function openBox() {
    if (A.boxesReady(state) <= 0) return;
    modal = { type: 'box' };
    openModal(`<div class="box-reveal"><img class="lock-img wiggle" src="${UI.iconURL('fx', 'pawopen', 6)}" alt="A mystery box"><p class="sub">Who's inside?</p></div>`);
    const [res] = await Promise.all([act({ type: 'pet/open-box' }), new Promise((r) => setTimeout(r, 1200))]);
    const fx = ((res && res.effects) || []).find((e) => e.type === 'mystery');
    const box = modal && modal.type === 'box' && modalRoot.querySelector('.modal');
    if (!box) return;
    if (!fx) { closeModal(); return; }
    box.innerHTML = `<div class="box-reveal shown">
        <img class="new-pet" src="${UI.petURL(state, 4, { pet: fx.pet, outfit: {} })}" alt="">
        <h2>It's ${esc(fx.name)} the ${esc(fx.label.toLowerCase())}!</h2>
        <p class="sub">${esc(G.PETS[fx.pet].blurb)}</p>
        <div class="modal-btns"><button type="button" class="btn primary" data-a="switch-pet" data-pet="${fx.pet}">Hang out with ${esc(fx.name)}</button><button type="button" class="btn ghost" data-a="m-cancel">Yay!</button></div>
      </div>`;
    box.querySelector('.btn.primary').focus();
  }
  /** What sort of prize it is, and where to find it once it's yours. */
  function prizeInfo([kind]) {
    if (kind === 'outfit') return { what: 'Something to wear', where: 'Try it on in Dress up.' };
    if (kind === 'toy') return { what: 'A toy to play with', where: 'Find it in the toy box on Home.' };
    if (kind === 'seat') return { what: 'A seat for the yard', where: 'Pick it in Settings, Look.' };
    if (kind === 'skin') return { what: 'A special colour', where: 'Pick it in Settings, Companions.' };
    if (kind === 'treat') return { what: 'A new snack to try', where: 'You got 3. They are in your snacks on Home.' };
    return { what: 'A pile of snacks', where: 'They are in your snacks on Home.' };
  }
  /** You finished an achievement: three surprise prizes, keep one. */
  function openPrize(id) {
    const p = state.prizes.find((x) => x.id === id) || state.prizes[0];
    if (!p) return;
    const a = G.ACHIEVEMENTS.find((x) => x.id === p.id) || { name: 'New trophy', desc: '' };
    const more = state.prizes.length - 1;
    modal = { type: 'prize', id: p.id };
    openModal(`<div class="prize-pick">
        <img class="prize-cup" src="${UI.iconURL('fx', 'trophy', 4)}" alt="">
        <h2>Achievement unlocked: ${esc(a.name)}!</h2>
        <p class="sub">${esc(a.desc)}. Pick one prize to keep.</p>
        <div class="prize-opts">${p.options.map((r, i) => `<button type="button" class="prize-opt" data-a="prize-pick" data-id="${p.id}" data-i="${i}">
          <span class="prize-opt-pic">${prizePic(r)}</span><b>${esc(prizeLabel(r))}</b><span class="sub">${esc(prizeInfo(r).what)}</span></button>`).join('')}</div>
        <div class="modal-btns"><button type="button" class="btn ghost" data-a="m-cancel">Decide later</button>${more ? `<span class="sub">${more} more to pick after this</span>` : ''}</div>
      </div>`);
    // Focus the box, not the first prize, so none of them looks already picked.
    const box = modalRoot.querySelector('.modal');
    box.tabIndex = -1;
    box.focus();
  }
  async function pickPrize(id, index) {
    const res = await act({ type: 'prize/pick', id, index });
    const fx = ((res && res.effects) || []).find((e) => e.type === 'prize');
    const box = modal && modal.type === 'prize' && modalRoot.querySelector('.modal');
    if (!box) return;
    if (!fx) { closeModal(); return; }
    const more = state.prizes.filter((p) => p.id !== id).length;
    box.innerHTML = `<div class="prize-pick shown">
        <span class="prize-won">${prizePic(fx.reward)}</span>
        <h2>You got: ${esc(prizeLabel(fx.reward))}!</h2>
        <p class="sub">${esc(prizeInfo(fx.reward).where)}</p>
        <div class="modal-btns">${more ? `<button type="button" class="btn primary" data-a="prize-next">Next prize (${more} left)</button>` : ''}<button type="button" class="btn ${more ? 'ghost' : 'primary'}" data-a="m-cancel">Yay!</button></div>
      </div>`;
    box.querySelector('.btn.primary').focus();
  }

  // ---------- weekly recap ----------
  // The week whose recap is ready: this week on a Sunday (if your week starts on Monday), otherwise last week.
  const recapWeek = () => P.recapWeek(today(), st().weekStartsOn);
  const recapSeen = (k) => st().recapSeen >= k;
  function mins(m) {
    if (m < 60) return `${m}<small> min</small>`;
    return `${Math.floor(m / 60)}<small> h</small>${m % 60 ? ` ${m % 60}<small> min</small>` : ''}`;
  }
  /** How a week went, with your companion cheering. Arrows step back through older weeks. */
  function openRecap(start) {
    const ready = recapWeek();
    start = start && start <= ready ? P.startOfWeek(start, st().weekStartsOn) : ready;
    view.recapStart = start;
    // Your first look at a week's recap comes with confetti.
    const party = start === ready && !recapSeen(start) && view.recapParty !== start;
    if (party) {
      view.recapParty = start;
      act({ type: 'settings/update', patch: { recapSeen: start } });
    }
    const r = A.weekRecap(state, start);
    const score = r.todos + r.deadlines * 2 + r.habits + Math.floor(r.focus / 25);
    const line = G.pick(G.LINES[score >= 25 ? 'recapBusy' : score >= 5 ? 'recapGood' : 'recapQuiet'], st().userName);
    const tile = (n, label) => `<div class="tile"><div class="n">${n}</div><div class="l">${label}</div></div>`;
    const day = (k) => P.DAY_LONG[P.weekday(k)];
    modal = { type: 'recap' };
    openModal(`<div class="recap">
        <div class="recap-head">
          <button type="button" class="icon-btn" data-a="recap-prev" title="Week before" aria-label="Week before">${icon('left')}</button>
          <div class="recap-title"><h2>${start === ready ? 'Your week' : 'Week of ' + esc(fmt(start, { weekday: false }))}</h2><span class="sub">${esc(fmt(start, { weekday: false }))} to ${esc(fmt(r.end, { weekday: false }))}</span></div>
          <button type="button" class="icon-btn" data-a="recap-next" title="Week after" aria-label="Week after" ${P.addDays(start, 7) > ready ? 'disabled' : ''}>${icon('right')}</button>
        </div>
        <div class="recap-pet"><img src="${UI.petURL(state, 3, { eyes: 'happy' })}" alt=""><p class="recap-say">${esc(line)}</p></div>
        <div class="tiles recap-tiles">${tile(r.todos, 'To-dos done')}${tile(r.deadlines, 'Deadlines done')}${tile(mins(r.focus), 'Focus time')}${tile(r.habits, 'Habit ticks')}</div>
        ${r.best ? `<p class="recap-line">${icon('star')} Your busiest day was ${esc(day(r.best.date))}, with ${r.best.todos} to-do${r.best.todos === 1 ? '' : 's'} done.</p>` : ''}
        <div class="recap-part"><b>How you felt</b>
          ${r.moods.length ? `<div class="recap-moods">${r.moods.map(([m, n]) => `<span class="recap-mood"><img src="${UI.iconURL('mood', m, 3)}" alt="">${esc(G.MOODS[m])}${n > 1 ? `<i>×${n}</i>` : ''}</span>`).join('')}</div>` : '<span class="sub">No moods noted. Tap “Mood” on a day in Plan Ahead.</span>'}
        </div>
        ${r.notes.length ? `<div class="recap-part"><b>Notes from your week</b>${r.notes.map((n) => `<div class="recap-note"><span>${esc(day(n.date).slice(0, 3))}</span><p>${esc(n.text)}</p></div>`).join('')}</div>` : ''}
        <div class="modal-btns"><button type="button" class="btn primary" data-a="m-cancel">Thanks, ${esc(petName())}!</button></div>
      </div>`);
    const box = modalRoot.querySelector('.modal');
    box.tabIndex = -1;
    box.focus();
    if (party) confetti(box);
  }
  /**
   * When you open Shelldule once a week is over (on Sunday, or the next time you come if you missed it),
   * its recap pops up by itself. Only the latest week, only once, and only if there's something in it.
   */
  function popRecap() {
    if (modal || !st().onboarded || view.tab === 'welcome' || document.hidden) return;
    const k = recapWeek();
    if (recapSeen(k) || view.recapParty === k || !A.weekRecap(state, k).active) return;
    openRecap();
  }
  // Party pieces in the desktop pet's confetti colours.
  const CONFETTI = ['#ff8fab', '#ffd76e', '#8fd3c4', '#9fc6ff', '#c3b2ff', '#ffb38a'];
  /** Pixel confetti bursting out of the top of a box, then fluttering down. None if the computer asks for less motion. */
  function confetti(from) {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cv = document.createElement('canvas');
    cv.className = 'confetti';
    cv.setAttribute('aria-hidden', 'true');
    const w = innerWidth;
    const h = innerHeight;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    document.body.appendChild(cv);
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    const r = from.getBoundingClientRect();
    // Speeds in pixels a millisecond.
    const bits = Array.from({ length: 80 }, (_, i) => ({
      x: r.left + 20 + Math.random() * Math.max(0, r.width - 40), y: r.top + Math.random() * 30,
      vx: (Math.random() - 0.5) * 0.6, vy: -0.3 - Math.random() * 0.5,
      size: 5 + (i % 3) * 2, color: CONFETTI[i % CONFETTI.length], turn: Math.random() * 6, life: 2200 + Math.random() * 1000,
    }));
    const t0 = performance.now();
    let last = t0;
    function step(now) {
      const dt = Math.min(40, now - last);
      last = now;
      ctx.clearRect(0, 0, w, h);
      let left = 0;
      for (const b of bits) {
        const age = now - t0;
        if (age > b.life) continue;
        left++;
        b.vy = Math.min(0.22, b.vy + 0.0011 * dt); // falls, then flutters down slowly
        b.vx *= 0.985;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        ctx.globalAlpha = Math.min(1, (b.life - age) / 500);
        ctx.fillStyle = b.color;
        const flip = Math.abs(Math.cos(age / 140 + b.turn)); // turning over: a square, then a thin strip
        ctx.fillRect(Math.round(b.x), Math.round(b.y), b.size, Math.max(2, Math.round(b.size * flip)));
      }
      if (left) requestAnimationFrame(step);
      else cv.remove();
    }
    requestAnimationFrame(step);
  }
  /** When a week is over, Home offers its recap (until you've seen it or hidden it). */
  function recapBanner() {
    const last = recapWeek();
    if (recapSeen(last) || P.daysBetween(P.addDays(last, 7), today()) > 2 || !A.weekRecap(state, last).active) return '';
    return `<div class="card recap-banner">
        <img class="recap-banner-pet" src="${UI.petURL(state, 2, { eyes: 'happy' })}" alt="">
        <span class="recap-banner-t"><b>Your weekly recap is ready!</b><span class="sub">See how your week went with ${esc(petName())}.</span></span>
        <button type="button" class="btn small primary" data-a="recap-open">See it</button>
        <button type="button" class="icon-btn" data-a="recap-dismiss" title="Not now" aria-label="Hide the weekly recap">${icon('x')}</button>
      </div>`;
  }

  // ---------- extra backups (desktop app only) ----------
  /** Asked once on Home, after the first tips: keep extra backups in a folder you choose? */
  function saferBanner() {
    if (!safer || !safer.can || st().saferBackups !== null || !st().homeTipsDone) return '';
    return `<div class="card recap-banner" id="backups">
        <span class="safer-banner-ic">${icon('lock')}</span>
        <span class="recap-banner-t"><b>Keep extra backups?</b><span class="sub">Save a locked copy each day to a folder you choose, like OneDrive or Google Drive, in case this computer breaks or gets lost.</span></span>
        <button type="button" class="btn small primary" data-a="safer-setup">Set it up</button>
        <button type="button" class="btn small ghost" data-a="safer-no">No thanks</button>
      </div>`;
  }
  /** The Settings row: a switch, where the backups go, and when the last one was saved. */
  function saferRow(row) {
    if (!safer || !safer.can) return '';
    const on = safer.on;
    let desc = 'Save a locked copy each day to a folder you choose, like OneDrive or Google Drive, in case this computer breaks or gets lost. Off until you turn it on.';
    if (on && safer.error) desc = `<span class="safer-err">${esc(safer.error)}</span>`;
    else if (on) desc = `Each day to <strong>${esc(safer.place)}</strong>, keeping the last 7. Last saved ${esc(ago(safer.last))}. To use one, choose Open a copy below.`;
    return row('Extra backups', desc, `<div class="pair">${on ? `<button class="btn small" data-a="safer-open">${icon('folder')} Open folder</button>` : ''}<label class="switch"><input type="checkbox" data-a="safer-toggle" ${on ? 'checked' : ''} aria-label="Extra backups"><span></span></label></div>`)
      .replace('<div class="set-row"', '<div class="set-row" id="backups"');
  }
  function openSaferSetup() {
    modal = { type: 'safer' };
    openModal(`<form data-form="safer">
      <h2>Extra backups</h2>
      <p class="sub">Each day, Shelldule saves a copy of everything into a folder you choose, and keeps the last 7. Pick a folder that's also kept somewhere else, like OneDrive or Google Drive, so your plans stay safe even if this computer breaks.</p>
      <div class="set-row safer-pick"><div class="lbl"><b>Folder</b><span id="m-splace">None chosen yet</span></div><button type="button" class="btn small" data-a="safer-pick">${icon('folder')} Choose</button></div>
      <label>Password<input type="password" id="m-spw" required autocomplete="new-password" aria-describedby="m-serr"></label>
      <label>Type it again<input type="password" id="m-spw2" required autocomplete="new-password" aria-describedby="m-serr"></label>
      <p class="note">The backups are locked with this password. You'll need it to open one on another computer. Shelldule keeps it locked on this computer so it can save each day. If it's forgotten, the backups can't be opened.</p>
      <p class="m-err" id="m-serr" aria-live="polite"></p>
      <div class="modal-btns"><button class="btn primary">${icon('check')} Turn on</button><button type="button" class="btn ghost" data-a="m-cancel">Cancel</button></div>
    </form>`);
  }

  /** A small "are you sure?" box. Resolves with the chosen value, or null. */
  function choose(text, options) {
    return new Promise((resolve) => {
      const layer = document.createElement('div');
      layer.className = 'modal-back confirm';
      layer.innerHTML = `<div class="card modal" role="alertdialog" aria-modal="true"><p>${esc(text)}</p><div class="modal-btns">${options.map((o, i) => `<button class="btn ${o.cls || ''}" data-i="${i}">${esc(o.label)}</button>`).join('')}</div></div>`;
      const done = (v) => { layer.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
      layer.addEventListener('click', (e) => {
        const b = e.target.closest('[data-i]');
        if (b) done(options[Number(b.dataset.i)].value);
        else if (e.target === layer) done(null);
      });
      document.addEventListener('keydown', onKey, true);
      document.body.appendChild(layer);
      const primary = layer.querySelector('.primary, .danger') || layer.querySelector('button');
      if (primary) primary.focus();
    });
  }
  const confirmDelete = (what) => choose(`Delete “${what}”? This can't be undone.`, [{ label: 'Delete', value: true, cls: 'danger' }, { label: 'Cancel', value: null, cls: 'ghost' }]);

  // Event, to-do and deadline forms share one modal.
  const KIND_LABEL = { event: 'event', todo: 'to-do', deadline: 'deadline' };
  function openItem(kind, item, defaults = {}) {
    const date = defaults.date || view.day || today();
    let data;
    if (kind === 'event') {
      data = item ? JSON.parse(JSON.stringify(item)) : {
        title: '', date, allDay: false, start: defaults.start || '09:00', end: defaults.end || '10:00',
        repeat: { type: 'none' }, tagId: null, location: '', notes: '', remind: true, lead: A.EVENT_LEAD,
      };
      data.repeat = data.repeat || { type: 'none' };
    } else if (kind === 'todo') {
      data = item ? Object.assign({}, item, { title: item.text }) : { title: '', date, time: null, priority: 'normal', tagId: defaults.tagId || null, notes: '' };
    } else {
      data = item ? Object.assign({}, item) : { title: '', date: defaults.date || P.addDays(today(), 7), time: null, priority: 'normal', tagId: null, notes: '' };
    }
    modal = { type: 'item', kind, id: item ? item.id : null, item, occurrence: defaults.occurrence || null, data };
    openModal(itemFormHTML());
  }

  const fmtMins = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
  /** "4 rounds of 25 min: 1 h 40 min focus, 15 min breaks" for a session from start to end. */
  function focusPlanText(start, end) {
    const f = st().focus;
    const a = P.toMinutes(start);
    const b = P.isTime(end) ? P.toMinutes(end) : a + 60;
    if (!Number.isFinite(a) || b <= a) return 'Pick a start and end time to see your rounds.';
    const p = G.focusPlan(b - a, f);
    if (!p.rounds) return `Too short for a ${f.work} min round. Make the session longer, or shorten rounds in the Focus Nook.`;
    return `<b>${p.rounds} round${p.rounds > 1 ? 's' : ''} of ${f.work} min:</b> ${fmtMins(p.study)} focus, ${p.rest ? `${fmtMins(p.rest)} of breaks` : 'no breaks'}. ${esc(petName())} will offer to start the timer when it begins.`;
  }

  function itemFormHTML() {
    const { kind, data: d, id, item } = modal;
    const pri = `<label>Priority<select id="m-pri">${PRIORITY.map(([v, l]) => `<option value="${v}" ${d.priority === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
    const tag = `<label>Area<select id="m-tag">${tagOptions(d.tagId)}</select></label>`;
    const kinds = id ? '' : `<div class="themes" role="group" aria-label="Kind">${['event', 'todo', 'deadline'].map((k) => `<button type="button" class="theme-btn ${k === kind ? 'on' : ''}" data-a="m-kind" data-kind="${k}">${cap(KIND_LABEL[k])}</button>`).join('')}</div>`;
    let fields;
    if (kind === 'event') {
      const r = d.repeat || { type: 'none' };
      fields = `<label>Title<input id="m-title" value="${esc(d.title)}" maxlength="120" required autocomplete="off"></label>
        <div class="two"><label>Date<input type="date" id="m-date" value="${d.date}" required></label>
          <label class="inline"><input type="checkbox" class="check" id="m-allday" ${d.allDay ? 'checked' : ''}> All day</label></div>
        ${d.allDay ? '' : `<div class="two"><label>Starts<input type="time" id="m-start" value="${d.start || ''}" required></label><label>Ends<input type="time" id="m-end" value="${d.end || ''}"></label></div>
        <div class="focus-opt"><label class="inline"><input type="checkbox" class="check" id="m-focus" ${d.focus ? 'checked' : ''}> ${icon('timer')} Use the focus timer</label>
          ${d.focus ? `<p class="note" id="m-focus-plan">${focusPlanText(d.start, d.end)}</p>` : ''}</div>`}
        ${d.gSeries ? '' : `<div class="two"><label>Repeats<select id="m-repeat">${[['none', 'Does not repeat'], ['daily', 'Every day'], ['weekdays', 'Every weekday'], ['weekly', 'Every week'], ['monthly', 'Every month']].map(([v, l]) => `<option value="${v}" ${r.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          ${r.type !== 'none' ? `<label>Until (optional)<input type="date" id="m-until" value="${r.until || ''}"></label>` : ''}</div>
        ${r.type === 'weekly' ? dayChips('m-day', r.days && r.days.length ? r.days : [P.weekday(d.date)]) : ''}`}
        <div class="two">${tag}<label>Where<input id="m-loc" value="${esc(d.location || '')}" maxlength="120" autocomplete="off"></label></div>
        <label>Notes<textarea id="m-notes" maxlength="2000">${esc(d.notes || '')}</textarea></label>
        ${d.allDay ? '' : `<label class="m-lead">${icon('bell')} Remind me<select id="m-lead" aria-label="When to remind you">${leadOptions(d)}</select></label>`}
        ${id && r.type !== 'none' ? '<p class="note">Changes apply to every repeat.</p>' : ''}
        ${item && item.source === 'ics' ? '<p class="note">Imported from a calendar file. Importing that file again replaces it.</p>' : ''}
        ${item && item.gSeries ? '<p class="note">One day of a repeating event in your Google Calendar. Changes here apply to this day only, here and in Google.</p>'
          : item && item.gid ? '<p class="note">Synced with your Google Calendar.</p>' : ''}
        ${item && item.source === 'feed' ? `<p class="note">From your “${esc((state.feeds.find((f) => f.id === item.feedId) || {}).name || 'connected')}” calendar. It refreshes every 15 minutes, so change it in that calendar instead.</p>` : ''}`;
    } else {
      fields = `<label>${kind === 'todo' ? 'What to do' : "What's due"}<input id="m-title" value="${esc(d.title)}" maxlength="${kind === 'todo' ? 200 : 120}" required autocomplete="off"></label>
        <div class="two"><label>${kind === 'todo' ? 'Day' : 'Due date'}<input type="date" id="m-date" value="${d.date || ''}" required></label>
          <label>${kind === 'todo' ? 'Time (optional)' : 'Due time (optional)'}<span class="time-wrap"><input type="time" id="m-time" value="${d.time || ''}"><button type="button" class="icon-btn" data-a="m-clear-time" title="No set time" aria-label="Clear the time" ${d.time ? '' : 'hidden'}>${icon('x')}</button></span></label></div>
        <div class="two">${pri}${tag}</div>
        <label>Notes<textarea id="m-notes" maxlength="2000">${esc(d.notes || '')}</textarea></label>
        ${kind === 'deadline' ? `<p class="note">${esc(petName())} reminds you 3 days and 1 day before, on the day, and an hour before a set time.</p>` : ''}`;
    }
    return `<form data-form="item">
      <h2>${id ? 'Edit' : 'New'} ${KIND_LABEL[kind]}</h2>
      ${kinds}
      ${fields}
      <div class="modal-btns">
        <button class="btn primary">${icon('check')} Save</button>
        <button type="button" class="btn ghost" data-a="m-cancel">Cancel</button>
        <span class="grow"></span>
        ${id ? `<button type="button" class="btn danger" data-a="m-delete">${icon('trash')} Delete</button>` : ''}
      </div>
    </form>`;
  }

  function readItemForm() {
    if (!modal || modal.type !== 'item') return;
    const el = (id) => document.getElementById(id);
    const d = modal.data;
    const val = (id, key) => { if (el(id)) d[key] = el(id).value; };
    val('m-title', 'title');
    val('m-date', 'date');
    val('m-time', 'time');
    val('m-start', 'start');
    val('m-end', 'end');
    val('m-pri', 'priority');
    val('m-tag', 'tagId');
    val('m-loc', 'location');
    val('m-notes', 'notes');
    if (el('m-allday')) d.allDay = el('m-allday').checked;
    if (el('m-remind')) d.remind = el('m-remind').checked;
    if (el('m-lead')) {
      const v = el('m-lead').value;
      d.remind = v !== 'off';
      if (v !== 'off') d.lead = Number(v);
    }
    if (el('m-focus')) d.focus = el('m-focus').checked;
    if (el('m-repeat')) {
      const type = el('m-repeat').value;
      d.repeat = Object.assign({}, d.repeat, { type });
      if (el('m-until')) d.repeat.until = el('m-until').value || null;
      const boxes = modalRoot.querySelectorAll('[data-m-day]');
      if (boxes.length) d.repeat.days = [...boxes].filter((b) => b.checked).map((b) => Number(b.dataset.mDay));
      if (type === 'weekly' && (!d.repeat.days || !d.repeat.days.length)) d.repeat.days = [P.weekday(d.date)];
    }
  }

  function redrawItemForm() {
    const box = modalRoot.querySelector('.modal');
    if (box) UI.keepInputs(box, () => { box.innerHTML = itemFormHTML(); });
  }

  async function saveItem() {
    readItemForm();
    const { kind, id, data: d } = modal;
    const title = (d.title || '').trim();
    if (!title || !P.isKey(d.date)) return;
    if (kind === 'event') {
      if (!d.allDay && !P.isTime(d.start)) return toast('Pick a start time, or tick “All day”.');
      const r = d.repeat || { type: 'none' };
      const ev = {
        title, date: d.date, allDay: !!d.allDay, start: d.allDay ? null : d.start, end: d.allDay ? null : d.end || null,
        repeat: { type: r.type, days: r.days || [], until: r.until || null }, tagId: d.tagId || null,
        location: d.location || '', notes: d.notes || '', remind: d.remind !== false, focus: !d.allDay && !!d.focus,
        lead: d.lead != null ? d.lead : null,
      };
      await act(id ? { type: 'event/update', id, patch: ev } : { type: 'event/add', event: ev });
    } else if (kind === 'todo') {
      const td = { text: title, date: d.date, time: d.time || null, priority: d.priority, tagId: d.tagId || null, notes: d.notes || '' };
      await act(id ? { type: 'todo/update', id, patch: td } : { type: 'todo/add', todo: td });
    } else {
      const dl = { title, date: d.date, time: d.time || null, priority: d.priority, tagId: d.tagId || null, notes: d.notes || '' };
      await act(id ? { type: 'deadline/update', id, patch: dl } : { type: 'deadline/add', deadline: dl });
    }
    if (!id) toast(`Added ${KIND_LABEL[kind]}: ${title}`);
    closeModal();
  }

  async function deleteItem() {
    const { kind, id, item, occurrence } = modal;
    if (kind === 'event') {
      const repeating = item.repeat && item.repeat.type !== 'none';
      if (repeating) {
        const day = occurrence || item.date;
        const scope = await choose(`“${item.title}” repeats. Which should go?`, [
          { label: `Only ${fmt(day)}`, value: 'one', cls: 'primary' },
          { label: 'Every repeat', value: 'all', cls: 'danger' },
          { label: 'Cancel', value: null, cls: 'ghost' },
        ]);
        if (!scope) return;
        await act({ type: 'event/delete', id, scope, date: day });
      } else {
        const ask = item.gSeries ? `Delete “${item.title}” on ${fmt(item.date)}? Only this day goes, here and in Google.`
          : item.gid ? `Delete “${item.title}”? It's also deleted from your Google Calendar.` : null;
        if (!(await (ask ? choose(ask, [{ label: 'Delete', value: true, cls: 'danger' }, { label: 'Cancel', value: null, cls: 'ghost' }]) : confirmDelete(item.title)))) return;
        await act({ type: 'event/delete', id });
      }
    } else if (kind === 'todo') {
      if (!(await confirmDelete(item.text))) return;
      await act({ type: 'todo/delete', id });
    } else {
      if (!(await confirmDelete(item.title))) return;
      await act({ type: 'deadline/delete', id });
    }
    closeModal();
  }

  // Pick today's top 3: from today's to-dos and the week's deadlines, or something new.
  function top3ModalHTML() {
    const t = today();
    const picks = A.top3For(state, t);
    const picked = new Set(picks.map((p) => `${p.kind}:${p.id}`));
    const todos = A.todosFor(state, t, t).filter((x) => !x.done && !picked.has(`todo:${x.id}`));
    const dls = A.upcomingDeadlines(state, t, 7).filter((x) => !picked.has(`deadline:${x.id}`));
    const left = A.TOP3_MAX - picks.length;
    const opt = (kind, it, sub) => `<button type="button" class="t3-opt" data-a="top3-add" data-kind="${kind}" data-id="${it.id}">
      ${icon(kind === 'todo' ? 'list' : 'flag')}<span><b>${esc(it.text || it.title)}</b><i>${esc(sub)}</i></span>${icon('plus')}</button>`;
    const todoSub = (x) => (x.date < t ? `To-do from ${P.relativeDay(x.date, t)}` : x.time ? `To-do at ${UI.time(state, x.time)}` : 'To-do for today');
    return `<form data-form="top3-new">
      <h2>Today's top 3</h2>
      <p class="sub">${left ? `Pick ${left === A.TOP3_MAX ? 'up to 3 things' : left === 1 ? 'one more thing' : `${left} more things`} that ${left === 1 ? 'matters' : 'matter'} most today.` : 'All 3 picked. Have a lovely day!'}</p>
      ${picks.length ? `<ol class="t3-picked">${picks.map((p) => `<li>${esc(p.item.text || p.item.title)}</li>`).join('')}</ol>` : ''}
      ${left ? `<div class="inline-form">
          <input id="m-t3" class="grow" maxlength="200" placeholder="Something new, e.g. Book the dentist" autocomplete="off" aria-label="Something new for your top 3">
          <button class="btn primary">${icon('plus')} Add</button>
        </div>
        ${todos.length || dls.length ? `<p class="t3-or">Or pick from your list</p><div class="t3-opts">
          ${todos.map((x) => opt('todo', x, todoSub(x))).join('')}
          ${dls.map((x) => opt('deadline', x, `Deadline, ${P.countdown(x, Date.now(), st().use24h)}`)).join('')}</div>`
          : '<p class="note">Nothing on today\'s list yet. Type something above and it becomes a to-do for today.</p>'}` : ''}
      <div class="modal-btns"><button type="button" class="btn ${left ? 'ghost' : 'primary'}" data-a="m-cancel">Done</button></div>
    </form>`;
  }
  function openTop3() {
    modal = { type: 'top3' };
    openModal(top3ModalHTML());
  }
  function redrawTop3() {
    if (!modal || modal.type !== 'top3') return;
    const box = modalRoot.querySelector('.modal');
    if (!box) return;
    UI.keepInputs(box, () => { box.innerHTML = top3ModalHTML(); });
    if (A.top3For(state, today()).length >= A.TOP3_MAX) box.querySelector('[data-a="m-cancel"]').focus();
  }

  function openHabit(h) {
    modal = { type: 'habit', id: h.id };
    openModal(`<form data-form="habit-edit">
      <h2>Edit habit</h2>
      <label>Name<input id="m-hname" value="${esc(h.name)}" maxlength="60" required autocomplete="off"></label>
      <label>Days</label>${dayChips('m-day', h.days || [])}
      <p class="note">Leave all days off for every day.</p>
      <label class="inline">Colour <input type="color" id="m-hcolor" value="${h.color}"></label>
      <div class="modal-btns"><button class="btn primary">${icon('check')} Save</button><button type="button" class="btn ghost" data-a="m-cancel">Cancel</button></div>
    </form>`);
  }

  // A new reminder: one of the ready-made ones you don't have yet, or your own words.
  function openNudge() {
    modal = { type: 'nudge' };
    const have = new Set(st().nudges.list.map((r) => r.id));
    const ready = A.NUDGES.filter((k) => !have.has(k));
    openModal(`<form data-form="nudge">
      <h2>New reminder</h2>
      <label>What should ${esc(petName())} remind you about?<input id="m-nlabel" maxlength="${A.NUDGE_LABEL_MAX}" placeholder="e.g. Take my vitamins" required autocomplete="off"></label>
      ${ready.length ? `<div class="suggest">${ready.map((k) => `<button type="button" class="hchip" data-a="nudge-pick" data-kind="${k}">${NUDGE_NAMES[k]}</button>`).join('')}</div>` : ''}
      <label>How often<select id="m-nevery">${nudgeOptions(60)}</select></label>
      <p class="note">Reminders pause while you're away from your computer and during quiet hours.</p>
      <div class="modal-btns"><button class="btn primary">${icon('plus')} Add reminder</button><button type="button" class="btn ghost" data-a="m-cancel">Cancel</button></div>
    </form>`);
  }

  function describeParse(p) {
    const kind = { todo: 'To-do', deadline: 'Deadline', event: 'Event' }[p.kind];
    const parts = [kind];
    if (p.repeat && p.repeat.type !== 'none') parts.push(P.describeRepeat(p.repeat));
    else if (p.date) parts.push(fmt(p.date));
    if (p.time) parts.push(UI.time(state, p.time) + (p.end ? ' – ' + UI.time(state, p.end) : ''));
    if (p.tag) parts.push('#' + p.tag);
    if (p.priority === 'high') parts.push('Important');
    return parts.join(' · ');
  }
  function openQuick() {
    modal = { type: 'quick' };
    openModal(`<form data-form="quick">
      <h2>Quick add</h2>
      <input id="q-text" placeholder="e.g. report due fri 5pm #work" autocomplete="off" maxlength="300" aria-label="What do you want to add?">
      <p class="note" id="q-preview">Try “call mum tomorrow 6pm” or “maths class every mon 9-11am”.</p>
      <div class="modal-btns"><button class="btn primary">${icon('plus')} Add</button><button type="button" class="btn ghost" data-a="m-cancel">Cancel</button></div>
    </form>`);
  }

  // ---------- moving to a new computer ----------
  function openCopySave() {
    modal = { type: 'copy-save' };
    openModal(`<form data-form="copy-save">
      <h2>Save a copy of your data</h2>
      <p class="sub">Everything in Shelldule goes into one file, locked with a password you choose. Open it in Shelldule on your new computer.</p>
      <label>Password<input type="password" id="m-cpw" required autocomplete="new-password" aria-describedby="m-cerr"></label>
      <label>Type it again<input type="password" id="m-cpw2" required autocomplete="new-password" aria-describedby="m-cerr"></label>
      <p class="note">You'll need this password to open the copy. If it's forgotten, the copy can't be opened. Your Google sign-in isn't in the copy: sign in again on the new computer.</p>
      <p class="m-err" id="m-cerr" aria-live="polite"></p>
      <div class="modal-btns"><button class="btn primary">${icon('upload')} Save copy</button><button type="button" class="btn ghost" data-a="m-cancel">Cancel</button></div>
    </form>`);
  }
  async function openCopyFile(file) {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) { toast('That file is too big to be a Shelldule copy.'); return; }
    const text = await file.text();
    let head = null;
    try { head = JSON.parse(text); } catch (e) { head = null; }
    if (!head || head.kind !== 'shelldule-copy') { toast(`“${file.name}” isn't a Shelldule copy. Look for a file ending in .shelldule.`); return; }
    const made = typeof head.made === 'string' && !Number.isNaN(Date.parse(head.made)) ? P.dateKey(new Date(head.made)) : '';
    modal = { type: 'copy-open', text };
    openModal(`<form data-form="copy-open">
      <h2>Open a copy</h2>
      <p class="sub"><b>${esc(file.name)}</b>${made ? `, saved ${esc(fmt(made))}` : ''}</p>
      <label>Password<input type="password" id="m-opw" required autocomplete="current-password" aria-describedby="m-oerr"></label>
      <p class="note">This replaces everything in Shelldule on this computer with the copy. What's here now is kept in the data folder, just in case.</p>
      <p class="m-err" id="m-oerr" aria-live="polite"></p>
      <div class="modal-btns"><button class="btn primary">${icon('check')} Replace my data</button><button type="button" class="btn ghost" data-a="m-cancel">Cancel</button></div>
    </form>`);
  }

  // ---------- events ----------
  async function onAction(el) {
    const id = el.dataset.id;
    const find = (list) => list.find((x) => x.id === id);
    switch (el.dataset.a) {
      case 'quick': openQuick(); break;
      case 'day-prev': view.day = P.addDays(view.day, -1); render(); break;
      case 'sched-now': {
        const box = main.querySelector('.sched-scroll');
        const tl = box && box.querySelector('.timeline[data-now]');
        if (tl) { view.schedFollow = true; schedTo(box, Number(tl.dataset.now) - box.clientHeight * 0.35, true); }
        break;
      }
      case 'day-next': view.day = P.addDays(view.day, 1); render(); break;
      case 'day-today': view.day = today(); render(); break;
      case 'week-prev': view.day = P.addDays(view.day, -7); render(); break;
      case 'week-mode': setWeekMode(el.dataset.mode); render(); break;
      case 'month-prev': view.day = monthOf(P.addDays(monthOf(view.day), -1)); render(); break;
      case 'month-next': view.day = monthOf(P.addDays(monthOf(view.day), 40)); render(); break;
      case 'month-day': view.day = el.dataset.date; view.flashDay = el.dataset.date; setWeekMode('week'); render(); break;
      case 'week-next': view.day = P.addDays(view.day, 7); render(); break;
      case 'open-day': view.day = el.dataset.date; goTab('today'); break;
      case 'new-event': openItem('event', null, { date: el.dataset.date }); break;
      case 'new-deadline': openItem('deadline', null, { date: el.dataset.date }); break;
      case 'edit-event': { const e = find(state.events); if (e) openItem('event', e, { occurrence: el.dataset.date }); break; }
      case 'edit-todo': { const t = find(state.todos); if (t) openItem('todo', t); break; }
      case 'edit-dl': { const d = find(state.deadlines); if (d) openItem('deadline', d); break; }
      case 'todo-today': act({ type: 'todo/moveToToday', id }); break;
      case 'del-todo': { const t = find(state.todos); if (t && (await confirmDelete(t.text))) act({ type: 'todo/delete', id }); break; }
      case 'del-dl': { const d = find(state.deadlines); if (d && (await confirmDelete(d.title))) act({ type: 'deadline/delete', id }); break; }
      case 'clear-done':
        if (await choose('Remove every finished to-do (on all days)?', [{ label: 'Clear', value: true, cls: 'danger' }, { label: 'Cancel', value: null, cls: 'ghost' }])) act({ type: 'todo/clearDone' });
        break;
      case 'toggle-done-dl': view.showDoneDeadlines = !view.showDoneDeadlines; render(); break;
      case 'habit': act({ type: 'habit/toggle', id, date: el.dataset.date }); break;
      case 'habit-idea': {
        const input = document.getElementById('habit-name');
        if (input) { input.value = el.dataset.name; input.focus(); }
        break;
      }
      case 'edit-habit': { const h = find(state.habits); if (h) openHabit(h); break; }
      case 'del-habit': { const h = find(state.habits); if (h && (await confirmDelete(h.name))) act({ type: 'habit/delete', id }); break; }
      case 'focus-start': {
        const pick = document.getElementById('f-tag');
        act(pick ? { type: 'focus/start', tagId: pick.value || null } : { type: 'focus/start' });
        if (st().studyCall) api.command('openCall');
        break;
      }
      case 'open-call': api.command('openCall'); break;
      case 'focus-pause': act({ type: 'focus/pause' }); break;
      case 'focus-resume': act({ type: 'focus/resume' }); break;
      case 'focus-skip': act({ type: 'focus/skip' }); break;
      case 'focus-stop': act({ type: 'focus/stop' }); break;
      case 'pick-pet':
        await act({ type: 'pet/pick', pet: el.dataset.pet });
        if (modal && modal.type === 'pick') { closeModal(); toast(`${st().petNames[el.dataset.pet]} the ${G.PETS[el.dataset.pet].label.toLowerCase()} moved in!`); }
        break;
      case 'pick-open': openPick(); break;
      case 'open-box': openBox(); break;
      case 'recap-open': openRecap(el.dataset.start || null); break;
      case 'recap-prev': openRecap(P.addDays(view.recapStart, -7)); break;
      case 'recap-next': openRecap(P.addDays(view.recapStart, 7)); break;
      case 'recap-dismiss': act({ type: 'settings/update', patch: { recapSeen: recapWeek() } }); break;
      case 'prize-open': case 'prize-next': openPrize(el.dataset.id); break;
      case 'prize-pick':
        if (el.disabled) break;
        modalRoot.querySelectorAll('.prize-opt').forEach((b) => { b.disabled = true; });
        pickPrize(el.dataset.id, Number(el.dataset.i));
        break;
      case 'switch-pet':
        closeModal();
        await saveWelcomeNames();
        await act({ type: 'pet/select', pet: el.dataset.pet });
        if (view.tab === 'home') yard.reset(`Hi! ${petName()} here!`, special());
        break;
      case 'w-next':
        await saveWelcomeNames();
        view.wStep = Math.min(3, (view.wStep || 1) + 1);
        render();
        main.scrollTop = 0;
        break;
      case 'w-back':
        await saveWelcomeNames();
        view.wStep = Math.max(1, (view.wStep || 1) - 1);
        render();
        break;
      case 'design': act({ type: 'pet/design', pet: el.dataset.pet, design: el.dataset.design }); break;
      case 'seat': act({ type: 'settings/update', patch: { seat: el.dataset.seat } }); toast(`${G.SEATS[el.dataset.seat].name} is in your yard now.`); break;
      case 'wear': {
        const item = el.dataset.item;
        if (item && !state.unlocked.outfits.includes(item)) { toast(el.title); break; }
        act({ type: 'pet/wear', pet: st().activePet, slot: el.dataset.slot, item: item || null });
        break;
      }
      case 'feed': {
        const t = el.dataset.treat;
        if (!state.unlocked.treats.includes(t)) { toast(el.title); break; }
        act({ type: 'pet/feed', treat: t });
        break;
      }
      case 'play':
        if (!st().showPet) toast(`${petName()} is hidden. Turn them on in Settings first.`);
        else api.command('petPlay', { kind: el.dataset.kind });
        break;
      case 'football': api.command('openGame'); break;
      case 'game': api.command('openGame', { game: el.dataset.game }); break;
      case 'dl-widget': {
        const on = !st().showDeadlineWidget;
        await act({ type: 'settings/update', patch: { showDeadlineWidget: on } });
        toast(on ? 'The deadlines widget is on your desktop.' : 'Deadlines widget hidden.');
        break;
      }
      case 'theme': act({ type: 'settings/update', patch: { theme: el.dataset.th } }); break;
      case 'mode': act({ type: 'settings/update', patch: { mode: el.dataset.mode } }); break;
      case 'card-min': {
        const k = el.dataset.key;
        if (folded.has(k)) folded.delete(k); else folded.add(k);
        saveFolded();
        render();
        break;
      }
      case 'toggle-side': act({ type: 'settings/update', patch: { sidebarCollapsed: !st().sidebarCollapsed } }); break;
      case 'set-tab': view.setTab = el.dataset.tab; render(); window.scrollTo(0, 0); break;
      case 'help': view.help = !view.help; render(); break;
      case 'pop-timer': api.command('popTimer'); break;
      case 'focus-cheer': focusCheer(); break;
      case 'study-prop': act({ type: 'settings/update', patch: { studyProp: el.dataset.prop } }); break;
      case 'toy': if (el.dataset.id !== st().toy) act({ type: 'settings/update', patch: { toy: el.dataset.id } }); break;
      case 'nudge-new': openNudge(); break;
      case 'water-add': act({ type: 'water/add', ml: Number(el.dataset.ml) }); break;
      case 'water-undo': act({ type: 'water/undo' }); break;
      case 'water-sizes': waterEdit = !waterEdit; if (waterEdit) waterOpen = true; render(); if (waterEdit) main.querySelector('#w-cup')?.focus(); break;
      case 'water-open': waterOpen = !waterOpen; if (!waterOpen) waterEdit = false; render(); break;
      case 'top3-pick': openTop3(); break;
      case 'top3-add': await act({ type: 'top3/add', kind: el.dataset.kind, id }); redrawTop3(); break;
      case 'top3-remove': act({ type: 'top3/remove', kind: el.dataset.kind, id }); break;
      case 'steps': {
        const key = stepKey(el.dataset.place || 'list', el.dataset.kind, id);
        const open = !view.openSteps.has(key);
        if (open) view.openSteps.add(key); else view.openSteps.delete(key);
        render();
        const input = open && main.querySelector(`[data-step-new="${key}"]`);
        const it = state[el.dataset.kind === 'todo' ? 'todos' : 'deadlines'].find((x) => x.id === id);
        if (input && it && !(it.steps || []).length) input.focus();
        break;
      }
      case 'step-remove': act({ type: 'step/remove', kind: el.dataset.kind, id, step: el.dataset.step }); break;
      case 'ach-more': {
        const set = view.achOpen || (view.achOpen = new Set());
        if (set.has(el.dataset.cat)) set.delete(el.dataset.cat); else set.add(el.dataset.cat);
        render();
        const back = main.querySelector(`[data-a="ach-more"][data-cat="${el.dataset.cat}"]`);
        if (back) back.focus();
        break;
      }
      case 'ach-archive': {
        view.achArchive = !view.achArchive;
        render();
        const back = main.querySelector('[data-a="ach-archive"]');
        if (back) back.focus();
        break;
      }
      case 'nudge-pick': {
        document.getElementById('m-nlabel').value = NUDGE_NAMES[el.dataset.kind];
        document.getElementById('m-nevery').value = String(A.NUDGE_EVERY[el.dataset.kind]);
        modalRoot.querySelectorAll('[data-a="nudge-pick"]').forEach((b) => b.classList.toggle('on', b === el));
        break;
      }
      case 'nudge-remove': {
        const r = st().nudges.list.find((x) => x.id === id);
        if (!r) break;
        await act({ type: 'nudge/remove', id });
        toast(`Removed the ${nudgeName(r)} reminder.`);
        break;
      }
      case 'day-more': { const k = el.dataset.date; if (view.weekOpen.has(k)) view.weekOpen.delete(k); else view.weekOpen.add(k); render(); break; }
      case 'note-edit': {
        view.noteDay = el.dataset.date;
        render();
        const ta = document.getElementById(`note-${el.dataset.date}`);
        if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
        break;
      }
      case 'note-cancel': view.noteDay = null; render(); break;
      case 'mood-open': view.moodDay = view.moodDay === el.dataset.date ? null : el.dataset.date; render(); break;
      case 'mood': {
        await act({ type: 'mood/toggle', date: el.dataset.date, mood: el.dataset.mood });
        if ((state.moods[el.dataset.date] || []).length >= G.MAX_MOODS) view.moodDay = null;
        render();
        break;
      }
      case 'tips-again':
        view.help = false;
        home.tips.clear();
        await act({ type: 'settings/update', patch: { homeTipsDone: false } });
        goTab('home');
        break;
      case 'cal-help': view.calHelp = Number(el.dataset.i) || 0; render(); break;
      case 'g-signin': openSignin('later', 'settings', 'calendars'); break;
      case 'go-signin': openSignin(st().onboarded ? 'later' : 'first', view.tab); break;
      case 'si-skip': leaveSignin(); break;
      case 'copy-save': openCopySave(); break;
      case 'copy-open': document.getElementById('copy-file').click(); break;
      case 'g-go': {
        if (view.gBusy) break;
        view.gBusy = 'signin';
        render();
        const r = await api.command('googleSignIn', { remember: view.siKeep });
        view.gBusy = '';
        if (r && r.ok) {
          gInfo.signedIn = true;
          toast(r.warning || "You're signed in! Your Google Calendar is syncing.");
          if (view.tab === 'signin') leaveSignin(); else render();
        } else {
          render();
          if (r && r.error) toast(r.error);
        }
        break;
      }
      case 'g-cancel': api.command('googleCancel'); break;
      case 'g-sync': {
        view.gBusy = 'sync';
        render();
        const r = await api.command('googleSync');
        view.gBusy = '';
        render();
        if (r) toast(r.error || 'Google Calendar is up to date.');
        break;
      }
      case 'g-signout': {
        if (!(await choose('Sign out of Google? Events from Google leave Shelldule. Events you made here stay, here and in Google.', [{ label: 'Sign out', value: true, cls: 'danger' }, { label: 'Cancel', value: null, cls: 'ghost' }]))) break;
        view.gBusy = 'signout';
        render();
        const r = await api.command('googleSignOut');
        view.gBusy = '';
        render();
        if (r && !r.error) gInfo.signedIn = false;
        if (r) toast(r.error || 'Signed out of Google.');
        break;
      }
      case 'open-link': api.command('openLink', { url: el.dataset.url }); break;
      case 'pick-ics': document.getElementById('ics-file').click(); break;
      case 'feed-sync': {
        const f = find(state.feeds);
        if (!f) break;
        toast(`Updating ${f.name}…`);
        const r = await api.command('syncFeeds', { id });
        if (r && r.error) toast(r.error);
        else if (r) toast(`${f.name} is up to date.`);
        break;
      }
      case 'feed-del': {
        const f = find(state.feeds);
        if (f && (await choose(`Disconnect “${f.name}”? Its events leave Shelldule. Your calendar itself isn't touched.`, [{ label: 'Disconnect', value: true, cls: 'danger' }, { label: 'Cancel', value: null, cls: 'ghost' }]))) act({ type: 'feed/remove', id });
        break;
      }
      case 'del-tag': {
        const t = find(state.tags);
        if (t && (await choose(`Delete “${t.name}”? Things tagged with it stay, without an area.`, [{ label: 'Delete', value: true, cls: 'danger' }, { label: 'Cancel', value: null, cls: 'ghost' }]))) act({ type: 'tag/delete', id });
        break;
      }
      case 'exam-clear': act({ type: 'settings/update', patch: { exam: { name: '', start: '', end: '' } } }); break;
      case 'data-folder': api.command('openDataFolder'); break;
      case 'safer-setup': openSaferSetup(); break;
      case 'safer-no':
        await act({ type: 'settings/update', patch: { saferBackups: false } });
        toast('No problem. You can turn on extra backups any time in Settings, under App.');
        break;
      case 'safer-pick': {
        const r = await api.command('saferPick');
        const place = document.getElementById('m-splace');
        const err = document.getElementById('m-serr');
        if (!r || r.canceled || !place) break;
        if (r.error) { if (err) err.textContent = r.error; break; }
        place.textContent = r.place;
        if (modal) modal.place = r.place;
        if (err) err.textContent = '';
        const pw = document.getElementById('m-spw');
        if (pw) pw.focus();
        break;
      }
      case 'safer-toggle':
        if (safer && safer.on) {
          const off = await choose('Turn off extra backups? The backups already saved stay in their folder.', [{ label: 'Turn off', value: true, cls: 'danger' }, { label: 'Cancel', value: null, cls: 'ghost' }]);
          if (off) {
            safer = (await api.command('saferStop')) || safer;
            toast('Extra backups are off.');
          }
          render();
        } else {
          render();
          openSaferSetup();
        }
        break;
      case 'safer-open': api.command('saferOpen'); break;
      case 'quit': api.command('quit'); break;
      case 'finish-welcome': await finishWelcome(); break;
      case 'm-cancel': closeModal(); break;
      case 'bouquet': openBouquet(el.dataset.id, el.dataset.nav); break;
      case 'm-clear-time': {
        const t = document.getElementById('m-time');
        if (t) t.value = '';
        if (modal && modal.data) modal.data.time = '';
        el.hidden = true;
        break;
      }
      case 'm-delete': deleteItem(); break;
      case 'm-kind': {
        readItemForm();
        const keep = modal.data;
        openItem(el.dataset.kind, null, { date: keep.date });
        Object.assign(modal.data, { title: keep.title, tagId: keep.tagId, notes: keep.notes });
        redrawItemForm();
        const t = document.getElementById('m-title');
        if (t) t.focus();
        break;
      }
      default: break;
    }
  }

  let downOnBack = false;
  document.addEventListener('mousedown', (e) => { downOnBack = e.target.classList.contains('modal-back') && !e.target.classList.contains('confirm'); });
  document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-back') && !e.target.classList.contains('confirm')) {
      if (downOnBack) closeModal();
      return;
    }
    if (view.moodDay && !e.target.closest('.mood-pick')) { view.moodDay = null; render(); }
    const go = e.target.closest('[data-go]');
    if (go) { closeModal(); goTab(go.dataset.go, go.dataset.anchor); return; }
    const hour = e.target.closest('.hour[data-hour]');
    if (hour) {
      const h = Number(hour.dataset.hour);
      openItem('event', null, { date: view.day, start: P.fromMinutes(h * 60), end: P.fromMinutes(Math.min(h * 60 + 60, 1439)) });
      return;
    }
    const el = e.target.closest('[data-a]');
    if (el && !el.disabled) onAction(el);
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    const d = el.dataset;
    if (d.toggleTodo) act({ type: 'todo/toggle', id: d.toggleTodo });
    else if (d.toggleDl) act({ type: 'deadline/toggle', id: d.toggleDl });
    else if (d.stepToggle) { const [kind, id, step] = d.stepToggle.split(':'); act({ type: 'step/toggle', kind, id, step }); }
    else if (el.id === 'day-pick') { if (P.isKey(el.value)) { view.day = el.value; render(); } }
    else if ('monthRepeats' in d) {
      view.monthRepeats = el.checked;
      try { localStorage.setItem(REPEATS_KEY, el.checked ? '1' : '0'); } catch (err) { /* fine */ }
      render();
    }
    else if (d.set) act({ type: 'settings/update', patch: { [d.set]: el.checked } });
    else if (d.setNum) act({ type: 'settings/update', patch: { [d.setNum]: Number(el.value) } });
    else if (d.setStr) act({ type: 'settings/update', patch: { [d.setStr]: el.value } });
    else if (d.hstate) {
      // Kedah, Kelantan and Terengganu rest on Friday and Saturday: picking one of them brings its weekend along.
      const code = el.value;
      const was = st().weekend;
      const weekend = P.FRI_SAT_STATES.includes(code) ? 'fri-sat' : code ? 'sat-sun' : was;
      act({ type: 'settings/update', patch: { holidayState: code, weekend } });
      if (weekend !== was) toast(`Your weekend is now ${weekend === 'fri-sat' ? 'Friday and Saturday' : 'Saturday and Sunday'}. You can change it in Settings, Planning.`);
    }
    else if (d.focus) act({ type: 'settings/update', patch: { focus: { [d.focus]: Number(el.value) } } });
    else if (d.water) { if (el.value !== '') act({ type: 'settings/update', patch: { water: { [d.water]: Number(el.value) } } }); else render(); }
    else if (d.nudge) act({ type: 'settings/update', patch: { nudges: { [d.nudge]: el.value } } });
    else if (d.nudgeEvery) act({ type: 'nudge/update', id: d.nudgeEvery, every: Number(el.value) });
    else if ('nudgeEnabled' in d) act({ type: 'settings/update', patch: { nudges: { enabled: el.checked } } });
    else if ('mealsEnabled' in d) act({ type: 'settings/update', patch: { meals: { enabled: el.checked } } });
    else if (d.meal) act({ type: 'settings/update', patch: { meals: { [d.meal]: el.value } } });
    else if (d.tagcolor) act({ type: 'tag/update', id: d.tagcolor, color: el.value });
    else if (d.tagname) { if (el.value.trim()) act({ type: 'tag/update', id: d.tagname, name: el.value }); }
    else if (d.feedtag) act({ type: 'feed/update', id: d.feedtag, tagId: el.value || null });
    else if (d.gtag) act({ type: 'google/update', tagId: el.value || null });
    else if (d.sikeep) view.siKeep = el.checked;
    else if (d.gkeep) {
      const on = el.checked;
      api.command('googleRemember', { on }).then((r) => {
        if (r && r.error) { render(); toast(r.error); return; }
        toast(on ? "You'll stay signed in on this computer." : "You'll be signed out when Shelldule quits.");
      });
    }
    else if (el.id === 'ics-file') { importFile(el.files[0]); el.value = ''; }
    else if (el.id === 'copy-file') { openCopyFile(el.files[0]); el.value = ''; }
    else if (d.bday) {
      const box = el.parentElement;
      const m = box.querySelector('[data-bday="m"]').value;
      const dd = box.querySelector('[data-bday="d"]').value;
      if (!m) act({ type: 'settings/update', patch: { birthday: '' } });
      else if (dd) act({ type: 'settings/update', patch: { birthday: `${m}-${dd}` } });
    }
    else if ('hdayNew' in d) {
      view.habitDays = [...document.querySelectorAll('[data-hday-new]')].filter((b) => b.checked).map((b) => Number(b.dataset.hdayNew));
    } else if (modal && modal.type === 'item' && (el.id === 'm-allday' || el.id === 'm-repeat' || el.id === 'm-focus' || (modal.data.focus && (el.id === 'm-start' || el.id === 'm-end')))) {
      readItemForm();
      redrawItemForm();
    }
  });

  document.addEventListener('input', (e) => {
    // Typing a password again clears the message about it.
    if (/^m-(cpw2?|opw)$/.test(e.target.id)) { const err = document.getElementById(e.target.id === 'm-opw' ? 'm-oerr' : 'm-cerr'); if (err) err.textContent = ''; }
    if (e.target.id === 'q-text') {
      const out = document.getElementById('q-preview');
      const text = e.target.value.trim();
      if (out) out.textContent = text ? describeParse(P.parseQuickAdd(text, new Date())) : 'Try “call mum tomorrow 6pm” or “maths class every mon 9-11am”.';
    }
    // The clear button shows while there's a time, or part of one.
    if (e.target.id === 'm-time') {
      const x = e.target.parentElement.querySelector('[data-a="m-clear-time"]');
      if (x) x.hidden = !e.target.value && !e.target.validity.badInput;
    }
  });

  // A time box with only part of a time left in it (say the hour wiped but not AM/PM) would stop
  // the form saving. Count it as no time, then save.
  document.addEventListener('invalid', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.type !== 'time' || !t.validity.badInput) return;
    e.preventDefault();
    t.value = '';
    if (t.id === 'm-time' && modal && modal.data) modal.data.time = '';
    const form = t.form;
    if (form && !form.dataset.retry) {
      form.dataset.retry = '1';
      setTimeout(() => { delete form.dataset.retry; form.requestSubmit(); }, 0);
    }
  }, true);

  document.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const value = (id) => (document.getElementById(id) ? document.getElementById(id).value.trim() : '');
    const clear = (id) => { const el = document.getElementById(id); if (el) el.value = ''; };
    switch (form.dataset.form) {
      case 'copy-save': {
        const pw = document.getElementById('m-cpw').value;
        const err = document.getElementById('m-cerr');
        if (pw.length < 6) { err.textContent = 'Use at least 6 characters.'; return; }
        if (pw !== document.getElementById('m-cpw2').value) { err.textContent = "The two passwords don't match."; return; }
        err.textContent = '';
        const btn = form.querySelector('.btn.primary');
        btn.disabled = true;
        const r = await api.command('exportData', { password: pw });
        btn.disabled = false;
        if (r && r.canceled) break;
        if (!r || r.error) { err.textContent = (r && r.error) || "Couldn't save the copy. Try again."; break; }
        closeModal();
        toast(`Saved “${r.name}”. Open it in Shelldule on your new computer.`);
        break;
      }
      case 'safer': {
        const pw = document.getElementById('m-spw').value;
        const err = document.getElementById('m-serr');
        if (!modal || !modal.place) { err.textContent = 'Choose a folder first.'; return; }
        if (pw.length < 6) { err.textContent = 'Use at least 6 characters.'; return; }
        if (pw !== document.getElementById('m-spw2').value) { err.textContent = "The two passwords don't match."; return; }
        err.textContent = '';
        const btn = form.querySelector('.btn.primary');
        btn.disabled = true;
        const r = await api.command('saferStart', { password: pw });
        btn.disabled = false;
        if (!r || r.error) { err.textContent = (r && r.error) || "Couldn't turn on extra backups. Try again."; break; }
        safer = r;
        closeModal();
        render();
        toast(`Extra backups are on. The first one is saved in ${r.place}.`);
        break;
      }
      case 'copy-open': {
        const pw = document.getElementById('m-opw').value;
        const err = document.getElementById('m-oerr');
        if (!pw) { err.textContent = 'Type the password for this copy.'; return; }
        err.textContent = '';
        const btn = form.querySelector('.btn.primary');
        btn.disabled = true;
        const r = await api.command('importData', { text: modal && modal.text, password: pw });
        btn.disabled = false;
        if (!r || r.error) { err.textContent = (r && r.error) || "Couldn't open that copy."; break; }
        closeModal();
        if (r.google) gInfo = r.google;
        toast('Your data is here. Welcome to your new computer!');
        if (r.connected && !gInfo.signedIn) openSignin('back', 'home');
        else if (view.tab === 'signin' || view.tab === 'welcome') { view.signin = null; goTab(r.onboarded ? 'home' : 'welcome'); }
        else render();
        break;
      }
      case 'todo': {
        const text = value('todo-new');
        if (!text) return;
        clear('todo-new');
        act({ type: 'todo/add', todo: { text, date: view.day } });
        break;
      }
      case 'deadline': {
        const title = value('dl-title');
        const date = value('dl-date');
        if (!title) return;
        if (!P.isKey(date)) { toast('Pick a due date.'); return; }
        clear('dl-title');
        act({ type: 'deadline/add', deadline: { title, date, time: value('dl-time') || null, tagId: value('dl-tag') || null } });
        break;
      }
      case 'habit': {
        const name = value('habit-name');
        if (!name) return;
        clear('habit-name');
        const days = view.habitDays.length === 7 ? [] : view.habitDays;
        view.habitDays = [];
        act({ type: 'habit/add', name, days });
        break;
      }
      case 'nudge': {
        const label = value('m-nlabel');
        if (!label) return;
        // Typing the name of a ready-made one you don't have yet gives you that one, with your companion's own lines.
        const have = new Set(st().nudges.list.map((r) => r.id));
        const kind = A.NUDGES.find((k) => !have.has(k) && NUDGE_NAMES[k].toLowerCase() === label.toLowerCase()) || 'custom';
        await act({ type: 'nudge/add', kind, label, every: Number(value('m-nevery')) });
        closeModal();
        toast(`${petName()} will remind you: ${kind === 'custom' ? label : NUDGE_NAMES[kind]}.`);
        break;
      }
      case 'habit-edit': {
        const days = [...modalRoot.querySelectorAll('[data-m-day]')].filter((b) => b.checked).map((b) => Number(b.dataset.mDay));
        await act({ type: 'habit/update', id: modal.id, name: value('m-hname'), days: days.length === 7 ? [] : days, color: value('m-hcolor') });
        closeModal();
        break;
      }
      case 'rename': {
        const name = value('pet-name');
        if (!name) return;
        await act({ type: 'pet/rename', pet: st().activePet, name });
        toast(`Hi, I'm ${name}!`);
        break;
      }
      case 'tag': {
        const name = value('tag-new');
        if (!name) return;
        clear('tag-new');
        act({ type: 'tag/add', name });
        break;
      }
      case 'home-todo': {
        const text = value('home-todo');
        if (!text) return;
        clear('home-todo');
        act({ type: 'todo/add', todo: { text, date: today() } });
        break;
      }
      case 'journal': {
        const k = form.dataset.date;
        const ta = document.getElementById(`note-${k}`);
        view.noteDay = null;
        await act({ type: 'journal/set', date: k, text: ta ? ta.value : '' });
        render();
        break;
      }
      case 'username': {
        const name = value('home-name') || value('set-name');
        await act({ type: 'settings/update', patch: { userName: name } });
        if (name) yard.say(`Nice to meet you, ${name}!`);
        break;
      }
      case 'w-you': await finishWelcome(); break;
      case 'exam': {
        const exam = { name: value('exam-name'), start: value('exam-start'), end: value('exam-end'), papers: !!(document.getElementById('exam-papers') || {}).checked };
        const err = document.getElementById('exam-err');
        if (!exam.start || !exam.end) { err.textContent = 'Pick the first and last day.'; return; }
        const [a, b] = exam.start <= exam.end ? [exam.start, exam.end] : [exam.end, exam.start];
        if (P.daysBetween(a, b) >= A.EXAM_DAYS) { err.textContent = `That's longer than ${A.EXAM_DAYS} days. Pick a shorter time.`; return; }
        err.textContent = '';
        await act({ type: 'settings/update', patch: { exam } });
        toast(`Saved. ${petName()} is counting down with you!`);
        break;
      }
      case 'feed': {
        const url = value('feed-url');
        if (!url) return;
        if (!A.feedUrl(url)) { toast('Paste a calendar link that starts with https:// or webcal://'); return; }
        view.feedBusy = true;
        render();
        const r = await api.command('addFeed', { url });
        view.feedBusy = false;
        if (r && r.error) { render(); toast(r.error); return; }
        clear('feed-url');
        render();
        if (r) toast(`Connected “${r.name}”: ${r.count} event${r.count === 1 ? '' : 's'}.`);
        break;
      }
      case 'item': saveItem(); break;
      case 'step': {
        const input = form.querySelector('input');
        const text = input ? input.value.trim() : '';
        if (!text) return;
        input.value = '';
        act({ type: 'step/add', kind: form.dataset.kind, id: form.dataset.id, text });
        break;
      }
      case 'top3-new': {
        const text = value('m-t3');
        if (!text) return;
        clear('m-t3');
        await act({ type: 'top3/add', text });
        redrawTop3();
        break;
      }
      case 'quick': {
        const text = value('q-text');
        if (!text) return;
        closeModal();
        act({ type: 'quickadd', text });
        break;
      }
      default: break;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal) { e.preventDefault(); closeModal(); }
    if (e.key === '\\' && (e.ctrlKey || e.metaKey) && !narrow()) { e.preventDefault(); act({ type: 'settings/update', patch: { sidebarCollapsed: !st().sidebarCollapsed } }); }
  });

  // Drag a to-do or deadline onto the schedule to give it a time, or onto another day in Week Ahead.
  // Drag it off the schedule (onto the To-dos list or the Due row) to take its time off.
  let drag = null; // { kind: 'todo' | 'dl', id }
  let dragGrab = 0;
  let hintEl = null;
  const dragItem = () => drag && (drag.kind === 'dl' ? state.deadlines : state.todos).find((x) => x.id === drag.id);
  document.addEventListener('dragstart', (e) => {
    const el = e.target.closest && e.target.closest('[data-drag]');
    if (!el || !e.dataTransfer) return;
    const [kind, id] = el.dataset.drag.split(':');
    drag = { kind, id };
    const x = dragItem();
    if (!x) { drag = null; return; }
    // Moving a block on the schedule keeps it under the pointer where you grabbed it.
    dragGrab = el.classList.contains('plan-ev') ? Math.max(0, e.clientY - el.getBoundingClientRect().top) : 0;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', x.text || x.title);
    document.body.classList.toggle('drag-timed-dl', kind === 'dl' && !!x.time);
    requestAnimationFrame(() => el.classList.add('dragging'));
  });
  document.addEventListener('dragend', () => {
    drag = null;
    dropHint(null);
    document.body.classList.remove('drag-timed-dl');
    document.querySelectorAll('.dragging').forEach((x) => x.classList.remove('dragging'));
  });
  // Where the dragged item would land: { el, date, time? }, or null.
  function dropAt(e) {
    const at = e.target.closest ? e.target : e.target.parentElement;
    const x = dragItem();
    if (!at || !x) return null;
    const tl = at.closest('.timeline[data-day]');
    if (tl) {
      const from = Number(tl.dataset.from) * 60;
      const to = Number(tl.dataset.to) * 60;
      const y = e.clientY - dragGrab - tl.getBoundingClientRect().top;
      const m = Math.max(from, Math.min(to - 15, Math.round((from + (y / HOUR_PX) * 60) / 15) * 15));
      return { el: tl, date: tl.dataset.day, time: P.fromMinutes(m), top: ((m - from) / 60) * HOUR_PX };
    }
    const day = at.closest('[data-drop-day]');
    if (day) return { el: day, date: day.dataset.dropDay };
    const off = x.time && at.closest(drag.kind === 'dl' ? '[data-drop-due]' : '[data-drop-list]');
    if (off) return { el: off, date: off.dataset.dropDue || off.dataset.dropList, time: null };
    return null;
  }
  function dropHint(z) {
    document.querySelectorAll('.drop-on').forEach((x) => { if (!z || x !== z.el) x.classList.remove('drop-on'); });
    if (z) z.el.classList.add('drop-on');
    if (!z || z.top == null) { if (hintEl) hintEl.remove(); return; }
    if (!hintEl) { hintEl = document.createElement('div'); hintEl.className = 'drop-at'; }
    if (hintEl.parentNode !== z.el) z.el.appendChild(hintEl);
    hintEl.style.top = `${z.top}px`;
    hintEl.style.height = `${(TODO_MIN / 60) * HOUR_PX - 2}px`;
    hintEl.textContent = UI.time(state, z.time);
  }
  function dropItem(e) {
    const z = dropAt(e);
    const x = dragItem();
    const dl = drag.kind === 'dl';
    drag = null;
    dropHint(null);
    if (!z || !x) return;
    const patch = { date: z.date };
    if ('time' in z) patch.time = z.time;
    if (patch.date === x.date && (!('time' in patch) || patch.time === (x.time || null))) return;
    act({ type: dl ? 'deadline/update' : 'todo/update', id: x.id, patch });
    const day = z.date === today() ? '' : `, ${fmt(z.date)}`;
    toast(z.time ? `${dl ? 'Due at' : 'Planned for'} ${UI.time(state, z.time)}${day}.`
      : 'time' in z ? (dl ? 'Due by end of day.' : 'Back on your list, no set time.') : `Moved to ${fmt(z.date)}.`);
  }

  // Drop an .ics file anywhere on the window to bring its events in.
  const dropEl = document.getElementById('drop');
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  let dragDepth = 0;
  document.addEventListener('dragenter', (e) => { if (hasFiles(e)) { dragDepth++; dropEl.hidden = false; } });
  document.addEventListener('dragleave', (e) => { if (hasFiles(e) && --dragDepth <= 0) { dragDepth = 0; dropEl.hidden = true; } });
  document.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (!e.dataTransfer) return;
    if (drag) {
      // Near the top or bottom of the schedule box, it scrolls so you can reach any hour.
      const box = e.target.closest && e.target.closest('.sched-scroll');
      if (box) {
        const r = box.getBoundingClientRect();
        if (e.clientY < r.top + 36) box.scrollTop -= 14;
        else if (e.clientY > r.bottom - 36) box.scrollTop += 14;
      }
      const z = dropAt(e); dropHint(z); e.dataTransfer.dropEffect = z ? 'move' : 'none'; return;
    }
    e.dataTransfer.dropEffect = hasFiles(e) ? 'copy' : 'none';
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    if (drag) { dropItem(e); return; }
    dragDepth = 0;
    dropEl.hidden = true;
    const files = [...((e.dataTransfer && e.dataTransfer.files) || [])];
    if (!files.length) return;
    const copy = files.find((f) => /\.shelldule$/i.test(f.name));
    if (copy) { openCopyFile(copy); return; }
    files.slice(0, 5).forEach((f) => importFile(f));
  });
  // Remember where the schedule box is scrolled to, so a redraw doesn't jump it.
  document.addEventListener('scroll', (e) => {
    const box = e.target;
    if (!box || !box.classList || !box.classList.contains('sched-scroll')) return;
    if (performance.now() > (view.schedAuto || 0)) view.schedFollow = false; // you scrolled: stop following the time
    view.schedScroll = { day: box.dataset.sched, top: box.scrollTop };
  }, true);
  let lastNarrow = narrow();
  window.addEventListener('resize', () => { if (narrow() !== lastNarrow) { lastNarrow = narrow(); render(); } });

  // ---------- start ----------
  api.onState((s) => {
    const was = state.focus;
    state = s;
    render();
    redrawTop3();
    if (modal && modal.type === 'garden') garden.refresh();
    const f = s.focus;
    if (view.tab !== 'focus' || (was.phase === f.phase && was.paused === f.paused)) return;
    if (f.phase === 'idle') focusCheer(was.phase === 'work' ? 'Great session! Rest up.' : 'Nice work today!');
    else if (f.paused) focusCheer("Take your time. I'll wait right here.");
    else if (was.phase !== f.phase && f.phase === 'work') focusCheer("Let's do this! I'm right here with you.");
    else focusCheer();
  });
  api.onCommand((c) => { if (c && c.name === 'tab') { closeModal(); goTab(c.tab); } });
  window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (t && t !== view.tab) goTab(t); });
  // The weekly recap pops up when you open Shelldule: a moment after it starts, and when you come back to it
  // (closing the planner only hides it, so it may have been open since before the week ended).
  setTimeout(popRecap, 1800);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) popRecap(); });
  window.addEventListener('focus', () => { popRecap(); loadSafer(); });

  // Keep the focus clock ticking, and refresh countdowns every minute (unless someone is typing).
  setInterval(() => {
    const c = main.querySelector('[data-clock]');
    if (c && state.focus.phase !== 'idle') c.textContent = UI.mmss(UI.focusLeft(state));
    const due = UI.focusCheerDue(state, focusPet);
    if (due) focusCheer(due);
    // reading: turn a page every few seconds
    const img = main.querySelector('.focus-pet');
    if (img && A.studyingWith(state) === 'book') {
      const flip = Math.floor(Date.now() / 1000) % 7 === 0;
      if (flip !== !!focusPet.flip) { focusPet.flip = flip; img.src = focusPetSrc(flip ? 1 : 0); }
    }
  }, 1000);
  setInterval(() => {
    const a = document.activeElement;
    if (a && main.contains(a) && a.matches('input, textarea, select')) return;
    render();
  }, 60000);

  const infoReady = api.command('appInfo').then((i) => {
    if (i && i.google) gInfo = i.google;
    if (i && i.version) version = i.version;
    if (i && view.tab === 'settings') render();
  }).catch(() => {});
  // Wait a moment for that, so a new copy can open on the sign-in page.
  Promise.race([infoReady, new Promise((r) => setTimeout(r, 1500))]).then(() => {
    const asked = location.hash.slice(1);
    const g = state.google;
    const fresh = !st().onboarded && (!asked || asked === 'welcome' || asked === 'signin');
    if (fresh && gInfo.ready && !g.connected) openSignin('first');
    else if (st().onboarded && gInfo.ready && g.connected && !gInfo.signedIn) openSignin('back', asked);
    else goTab(asked && asked !== 'signin' ? asked : (st().onboarded ? 'home' : 'welcome'));
  });
})();
