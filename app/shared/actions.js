/*
 * All changes to the saved data go through reduce(state, action, now).
 * It returns the new state plus "effects" for the companion to react to
 * (treats earned, achievements, level ups...). The main process saves the result.
 * Shared by the main process (require) and the windows (<script>, as window.LCActions).
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const Plan = isNode ? require('./plan.js') : root.LCPlan;
  const Game = isNode ? require('./game.js') : root.LCGame;
  const GCal = isNode ? require('./gcal.js') : root.LCGCal;
  const mod = factory(Plan, Game, GCal);
  if (isNode) module.exports = mod;
  else root.LCActions = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Plan, Game, GCal) {
  'use strict';

  const TAG_COLORS = ['#ffb3c8', '#a8e6cf', '#c3b2ff', '#ffd3a1', '#9fd3ff', '#ffe27a', '#ffb7a1', '#c8ec9f'];
  const HOTKEYS = ['CommandOrControl+Shift+Space', 'CommandOrControl+Alt+Space', 'CommandOrControl+Shift+K', 'Alt+Shift+A'];
  const LEADS = [0, 5, 10, 15, 30, 60];
  const EVENT_LEAD = 15; // new events remind you this many minutes before; each event can have its own
  // Gentle reminders from the desktop pet, each on its own timer. These five are ready-made; you can add your own too.
  const NUDGES = ['water', 'stretch', 'eyes', 'posture', 'walk'];
  const NUDGE_EVERY = { water: 60, stretch: 60, eyes: 30, posture: 45, walk: 120 };
  const MAX_NUDGES = 8;
  const JOURNAL_MAX = 500; // characters in a day's note
  // Meal check-ins: your companion asks if you've eaten, once around each of these times.
  const MEALS = ['breakfast', 'lunch', 'tea', 'dinner'];
  const MEAL_TIMES = { breakfast: '08:30', lunch: '12:30', tea: '15:30', dinner: '19:00' };
  const MEAL_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', tea: 'Tea time', dinner: 'Dinner' };
  const NUDGE_LABEL_MAX = 40;
  // Water: log a cup or a bottle (sizes you set, in ml), and see how much you've had today against a goal.
  const WATER = { cup: 250, bottle: 500, goal: 2000 };
  const WATER_LIMITS = { cup: [50, 1000], bottle: [100, 3000], goal: [250, 6000] };
  const WATER_LOGS = 60; // drinks you can log in a day
  const WATER_XP = 5; // for reaching your goal (once a day)
  const HABIT_XP = 5; // for ticking a habit (once a day each)
  const MEMORY_PAIRS = 8; // Snack pairs: 16 cards
  // "Drink water" is the habit your water fills in. Names an old habit might have for it:
  const WATER_HABIT = /^(drink(ing)?( some| more| enough)? water|water|hydrate|stay hydrated)$/i;
  const isWaterHabit = (h) => !!h && h.kind === 'water';
  /** 1250 → "1,250 ml" */
  const mlText = (n) => `${Math.round(Number(n) || 0).toLocaleString('en-US')} ml`;
  const STUDY_PROPS = ['laptop', 'book'];
  // The study call's sounds: which ones play, and how loud (0-100). They start quiet.
  const CALL_SOUNDS = { on: true, volume: 30, music: true, pages: true };
  const CALL_SOUND_KINDS = ['music', 'pages']; // the lofi music, and pages turning
  const CALL_SCENES = ['bedroom', 'cafe', 'library', 'plain']; // where you are in the study call
  // Wall colours for your plain wall or bedroom in the study call ('' is your companion's own colour).
  const CALL_WALLS = ['#bde8c6', '#bcd5f7', '#ffc2d8', '#ffe09a', '#ffc9a8', '#d8c6f2', '#bfe7e4', '#e8dccb'];
  // How small and how big the floating focus timer can be.
  const TIMER_MIN = { w: 200, h: 136 };
  const TIMER_MAX = { w: 640, h: 460 };
  const PRIORITIES = ['low', 'normal', 'high'];
  const REPEATS = ['none', 'daily', 'weekdays', 'weekly', 'monthly'];
  const MODES = ['system', 'light', 'dark'];
  const MAX_FEEDS = 12;
  const BLASTER_WAVES = 5; // Snack Blaster rounds on Easy (older games always played Easy)
  // Snack Blaster levels, and how many waves you clear on each to save the yard.
  const BLASTER_LEVELS = { easy: 5, medium: 8, hard: 12 };
  const BLASTER_TOP = 3; // best times kept for each level
  // Today's top 3: the few things that matter most today. A fresh pick every day.
  const TOP3_MAX = 3;
  const TOP3_KINDS = { todo: 'todos', deadline: 'deadlines' };
  // Steps: break a to-do or deadline into small pieces.
  const MAX_STEPS = 12;
  const STEP_MAX = 100;
  // The subject garden: every subject (tag) is a plant in the flower bed. Finishing a to-do or deadline with that
  // subject, or focus time on a study session with it, makes it grow. Plants only ever grow, never wilt.
  // A new term presses this term's flowers into a bouquet for the Trophy Shelf and plants fresh seeds.
  const GARDEN_STAGES = ['seed', 'sprout', 'leaves', 'bud', 'bloom', 'full'];
  const GARDEN_STAGE_NAME = { seed: 'Seed', sprout: 'Sprout', leaves: 'Leaves', bud: 'Bud', bloom: 'Bloom', full: 'Full bloom' };
  const GARDEN_AT = [0, 1, 3, 6, 10, 15]; // growth each stage starts at
  const GARDEN_POINTS = { todo: 1, deadline: 3 }; // growth for each one finished
  const GARDEN_FOCUS = 25; // and 1 for every 25 minutes of focus
  const FLOWER_KINDS = ['daisy', 'tulip', 'bell', 'star', 'poppy', 'lavender', 'rose', 'sunny'];
  const GARDEN_RECENT = 5; // the last few things a plant grew from
  const MAX_BOUQUETS = 40;
  const BOUQUET_NAME_MAX = 40;

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const str = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
  const int = (v, lo, hi, def) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
  };
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const isColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

  function defaultState(nowMs = Date.now()) {
    const names = {};
    const designs = {};
    const outfits = {};
    Game.PET_ORDER.forEach((p) => {
      names[p] = Game.PETS[p].name;
      designs[p] = Game.PET_DESIGNS[p][0];
      outfits[p] = { head: null, face: null, neck: null };
    });
    return {
      version: 1,
      settings: {
        activePet: 'cat',
        seat: 'bench', // the seat in the yard
        toy: 'ball', // the toy out in the yard (and on the desktop)
        studyProp: 'laptop', // what your companion studies with: 'laptop' or 'book'
        studyMode: false, // keep studying without the focus timer (in class, at the library)
        studyCall: true, // Start in the Focus Nook opens the study call, where everyone studies with you
        studyRing: true, // a planned study session starts with your study group calling you (a little pop-up)
        callSounds: Object.assign({}, CALL_SOUNDS),
        callScene: 'bedroom', // your background in the study call
        callWall: '', // its wall colour: '' for your companion's colour, or one of CALL_WALLS
        petNames: names,
        petDesigns: designs,
        petSize: 4,
        showPet: true,
        showTodoWidget: true,
        todoOnTop: true,
        showDeadlineWidget: true,
        deadlineOnTop: false,
        deadlineMode: 'deadlines',
        startAtLogin: false,
        use24h: false,
        weekStartsOn: 1,
        theme: 'peach',
        mode: 'system',
        sidebarCollapsed: false,
        userName: '',
        birthday: '',
        holidayRegion: null, // a country code like 'SG', 'none' when turned off, null until set
        holidayState: '', // in Malaysia, your state (holidays differ): a code like 'SGR', or '' for the nationwide ones
        weekend: 'sat-sun', // or 'fri-sat' (Kedah, Kelantan and Terengganu)
        exam: { name: '', start: '', end: '', papers: false }, // your countdown to a big day; papers: it's exams (show which paper is next)
        homeTipsDone: false,
        waterHabit: false, // the Drink water habit was set up (once: delete it and it stays gone)
        recapSeen: '', // the last week whose recap you've seen (its first day)
        hotkey: HOTKEYS[0],
        reminderLead: 10,
        focus: { work: 25, short: 5, long: 15, longEvery: 4 },
        nudges: { enabled: true, list: NUDGES.map((k) => ({ id: k, kind: k, every: NUDGE_EVERY[k] })), quietStart: '22:00', quietEnd: '08:00' },
        meals: Object.assign({ enabled: true }, MEAL_TIMES),
        water: Object.assign({}, WATER),
        petPos: null,
        todoPos: null,
        deadlinePos: null,
        showTimer: false, // the small floating focus timer
        timerPos: null,
        timerSize: null, // { w, h } once you resize it
        onboarded: false,
        // Extra backups to a folder you choose: null until you're asked, then true (on) or false (no thanks, or turned off).
        // The folder and its password stay in the desktop app's data folder, locked, never in here.
        saferBackups: null,
      },
      tags: [],
      feeds: [],
      // Two-way sync with your main Google Calendar. The sign-in itself is kept by the main process, encrypted, never here.
      google: { connected: false, remember: true, calendar: '', tagId: null, syncToken: '', fullAt: 0, lastSync: 0, error: '', needsSignin: false, deletes: [] },
      holidays: { region: '', days: {}, at: 0, error: '' }, // public holidays, from a free Google calendar
      events: [],
      todos: [],
      deadlines: [],
      habits: [],
      top3: { date: '', items: [], celebrated: '' }, // items: [{ kind: 'todo' | 'deadline', id }]
      // plants: { tagId: { kind, todos, deadlines, focus, recent: [{ kind, title, at }] } }
      // bouquets: past terms' flowers, pressed: [{ id, name, from, to, flowers: [{ name, color, kind, stage, todos, deadlines, focus }] }]
      garden: { term: 1, since: Plan.dateKey(new Date(nowMs)), plants: {}, bouquets: [] },
      pet: {
        xp: 0,
        happiness: 80,
        lastInteraction: nowMs,
        outfits,
        treats: { cookie: 3, strawberry: 1, carrot: 1, fish: 1, bone: 1 },
        triedPets: ['cat'],
        playXp: { date: '', xp: 0 },
        lastWinPrize: '',
        lastBlasterPrize: '',
        lastMemoryPrize: '',
      },
      unlocked: {
        treats: Object.keys(Game.TREATS).filter((t) => Game.TREATS[t].start),
        outfits: [],
        themes: Object.keys(Game.THEMES).filter((t) => Game.THEMES[t].start),
        pets: [],
        skins: [],
        seats: Object.keys(Game.SEATS).filter((k) => Game.SEATS[k].start),
        toys: Object.keys(Game.TOYS).filter((k) => Game.TOYS[k].start),
        boxes: 0, // mystery boxes opened
      },
      achievements: {},
      prizes: [], // achievements waiting for you to pick a prize: [{ id, options: [3 prizes] }]
      prizesWon: {}, // { achievementId: the prize you picked }
      moods: {}, // { 'YYYY-MM-DD': ['happy', 'tired'] }
      journal: {}, // a short note for a day: { 'YYYY-MM-DD': 'Baked cookies with Mum.' }
      water: {}, // what you drank on a day, one entry per drink, in ml: { 'YYYY-MM-DD': [250, 500] }
      stats: {
        pats: 0, boops: 0, fistBumps: 0, balls: 0, feeds: 0,
        todosDone: 0, deadlinesDone: 0, deadlinesEarly: 0,
        focusSessions: 0, focusMinutes: 0, habitChecks: 0, bestStreak: 0,
        quickAdds: 0, imports: 0, repeatEvents: 0, plannedDates: [],
        nightOwl: 0, earlyBird: 0, daily: {},
        footballGames: 0, footballWins: 0, goals: 0, saves: 0,
        blasterGames: 0, blasterWins: 0, gloomsCheered: 0, blasterBest: 0,
        blasterTimes: { easy: [], medium: [], hard: [] }, // your fastest wins on each level: [{ ms, day }]
        memoryGames: 0, memoryWins: 0, pairsFound: 0,
        top3Days: 0, stepsDone: 0,
        waterDays: 0, waterGoalDay: '', // days you reached your water goal, and the last one
      },
      focus: { phase: 'idle', endsAt: null, remaining: null, paused: false, round: 0 },
      fired: {},
      greeted: null,
    };
  }

  // Fill in anything missing (older save files, hand edits) from the defaults.
  function merge(def, val) {
    if (Array.isArray(def)) return Array.isArray(val) ? val : def;
    if (isObj(def)) {
      if (!isObj(val)) return def;
      const out = Object.assign({}, val);
      for (const k of Object.keys(def)) out[k] = merge(def[k], val[k]);
      return out;
    }
    if (def === null) return val === undefined ? null : val;
    return typeof val === typeof def ? val : def;
  }
  /** Your best Snack Blaster times on a level, fastest first (only tidy entries). */
  function blasterTimes(s, level) {
    const all = s && s.stats && isObj(s.stats.blasterTimes) ? s.stats.blasterTimes[level] : null;
    return (Array.isArray(all) ? all : []).filter((e) => isObj(e) && Number.isFinite(e.ms) && e.ms > 0)
      .map((e) => ({ ms: Math.round(e.ms), day: typeof e.day === 'string' ? e.day : '' }))
      .sort((x, y) => x.ms - y.ms).slice(0, BLASTER_TOP);
  }
  /** How many companions you can have: the two you pick, plus the mystery friends your level has brought. */
  function petsAllowed(s) {
    return Game.START_PETS + (s.settings.onboarded ? Game.friendsBy(Game.levelFromXp(s.pet.xp)) : 0);
  }
  /** Empty spots you fill yourself: the two companions you pick at the start. */
  function freeSpots(s) {
    return s.settings.onboarded ? Math.max(0, Game.START_PETS + s.unlocked.boxes - s.unlocked.pets.length) : 0;
  }
  /** Mystery boxes your level has unlocked that you haven't opened yet. Each one holds a friend you don't have. */
  function boxesReady(s) {
    if (!s.settings.onboarded) return 0;
    const left = Game.PET_ORDER.length - s.unlocked.pets.length - freeSpots(s);
    return Math.max(0, Math.min(Game.friendsBy(Game.levelFromXp(s.pet.xp)) - s.unlocked.boxes, left));
  }
  /** Can this companion wear this colour? The first three are free; special skins are earned. */
  function canWear(s, pet, design) {
    return Game.skinFree(pet, design) || (Game.PET_DESIGNS[pet] || []).includes(design) && s.unlocked.skins.includes(`${pet}/${design}`);
  }

  function normalize(raw, nowMs = Date.now()) {
    const s = merge(defaultState(nowMs), isObj(raw) ? raw : {});
    if (!Game.PETS[s.settings.activePet]) s.settings.activePet = 'cat';
    // The old "Starry night" theme became dark mode; whoever earned it gets Lemon soda instead.
    if (s.settings.theme === 'night') { s.settings.theme = 'peach'; s.settings.mode = 'dark'; }
    s.unlocked.themes = Array.from(new Set(s.unlocked.themes.map((t) => (t === 'night' ? 'lemon' : t)))).filter((t) => Game.THEMES[t]);
    if (!s.unlocked.themes.includes('peach')) s.unlocked.themes.unshift('peach');
    if (!s.unlocked.themes.includes(s.settings.theme)) s.settings.theme = 'peach';
    if (!MODES.includes(s.settings.mode)) s.settings.mode = 'system';
    // Every colour theme is free now.
    s.unlocked.themes = Object.keys(Game.THEMES);
    // Companions you have: the one you picked, plus the mystery friends your level has earned. Nothing more.
    s.unlocked.pets = Array.from(new Set(s.unlocked.pets.filter((p) => Game.PETS[p] && p !== s.settings.activePet)));
    s.unlocked.pets.unshift(s.settings.activePet);
    s.unlocked.pets = s.unlocked.pets.slice(0, petsAllowed(s));
    // Friends who already moved in count as opened boxes.
    const boxes = Math.max(Math.floor(Number(s.unlocked.boxes)) || 0, s.unlocked.pets.length - Game.START_PETS);
    s.unlocked.boxes = Math.max(0, Math.min(boxes, Game.friendsBy(Game.levelFromXp(s.pet.xp))));
    // Special skins only once you've earned them.
    s.unlocked.skins = Array.from(new Set(s.unlocked.skins.filter((k) => Game.SKINS[k])));
    // Seats: the bench is always yours; the rest once won.
    s.unlocked.seats = Array.from(new Set(['bench', ...s.unlocked.seats.filter((k) => Game.SEATS[k])]));
    if (!s.unlocked.seats.includes(s.settings.seat)) s.settings.seat = 'bench';
    // Toys: the ball is always yours; the rest once won.
    s.unlocked.toys = Array.from(new Set(['ball', ...s.unlocked.toys.filter((k) => Game.TOYS[k])]));
    if (!s.unlocked.toys.includes(s.settings.toy)) s.settings.toy = 'ball';
    // Prizes: only for trophies you have, and only ones we know how to give.
    cleanPrizes(s);
    // Moods: real days, known moods, two at most.
    const moods = {};
    for (const [k, v] of Object.entries(isObj(s.moods) ? s.moods : {})) {
      const list = Array.isArray(v) ? Array.from(new Set(v.filter((m) => Game.MOODS[m]))).slice(-Game.MAX_MOODS) : [];
      if (Plan.isKey(k) && list.length) moods[k] = list;
    }
    s.moods = moods;
    // Day notes: real days, a few lines each.
    const journal = {};
    for (const [k, v] of Object.entries(isObj(s.journal) ? s.journal : {})) {
      const text = typeof v === 'string' ? v.trim().slice(0, JOURNAL_MAX) : '';
      if (Plan.isKey(k) && text) journal[k] = text;
    }
    s.journal = journal;
    // Water: real days, sensible amounts, the last 120 days.
    const water = {};
    for (const [k, v] of Object.entries(isObj(s.water) ? s.water : {})) {
      const list = (Array.isArray(v) ? v : []).map((n) => Math.round(Number(n))).filter((n) => n >= 1 && n <= WATER_LIMITS.bottle[1]).slice(-WATER_LOGS);
      if (Plan.isKey(k) && list.length) water[k] = list;
    }
    s.water = Object.fromEntries(Object.entries(water).sort(([a], [b]) => (a < b ? -1 : 1)).slice(-120));
    for (const k of Object.keys(WATER)) s.settings.water[k] = int(s.settings.water[k], WATER_LIMITS[k][0], WATER_LIMITS[k][1], WATER[k]);
    // Drink water: one habit, ticked when you reach your water goal. Everyone gets it once; an old "Drink water" habit becomes it.
    let waterSeen = false;
    for (const h of s.habits) {
      if (!isObj(h) || !('kind' in h)) continue;
      if (h.kind !== 'water' || waterSeen) delete h.kind;
      else waterSeen = true;
    }
    if (!s.settings.waterHabit) {
      s.settings.waterHabit = true;
      const old = s.habits.find((h) => isObj(h) && WATER_HABIT.test(String(h.name || '').trim()));
      if (waterSeen) { /* already there */ } else if (old) old.kind = 'water';
      else s.habits.unshift({ id: uid(), name: 'Drink water', kind: 'water', days: [], color: '#9fd3ff', created: Plan.dateKey(new Date(nowMs)), log: {}, rewardedOn: null });
    }
    // Reminders used to be five fixed timers, where 0 meant off. Now they're a list you add to and remove from.
    const oldNudges = isObj(raw) && isObj(raw.settings) && isObj(raw.settings.nudges) ? raw.settings.nudges : null;
    if (oldNudges && !Array.isArray(oldNudges.list)) {
      s.settings.nudges.list = NUDGES.filter((k) => !(k in oldNudges) || Number(oldNudges[k]) > 0)
        .map((k) => ({ kind: k, every: k in oldNudges ? oldNudges[k] : NUDGE_EVERY[k] }));
    }
    s.settings.nudges.list = cleanNudges(s.settings.nudges.list);
    for (const k of NUDGES) delete s.settings.nudges[k];
    s.settings.meals.enabled = !!s.settings.meals.enabled;
    for (const m of MEALS) if (!Plan.isTime(s.settings.meals[m])) s.settings.meals[m] = MEAL_TIMES[m];
    if (!STUDY_PROPS.includes(s.settings.studyProp)) s.settings.studyProp = 'laptop';
    s.settings.studyMode = !!s.settings.studyMode;
    s.settings.studyCall = s.settings.studyCall !== false;
    s.settings.studyRing = s.settings.studyRing !== false;
    s.settings.callSounds = cleanCallSounds(s.settings.callSounds);
    if (s.settings.saferBackups !== true && s.settings.saferBackups !== false) s.settings.saferBackups = null;
    if (!CALL_SCENES.includes(s.settings.callScene)) s.settings.callScene = 'bedroom';
    if (!CALL_WALLS.includes(s.settings.callWall)) s.settings.callWall = '';
    const hs = s.settings.holidayRegion;
    if (hs !== null && hs !== 'none' && !Plan.HOLIDAY_REGIONS[hs]) s.settings.holidayRegion = null;
    if (!Plan.MY_STATES[s.settings.holidayState]) s.settings.holidayState = '';
    if (!Plan.WEEKENDS[s.settings.weekend]) s.settings.weekend = 'sat-sun';
    // The countdown used to be for exams only: one already set keeps its exam wording.
    const oldExam = isObj(raw) && isObj(raw.settings) && isObj(raw.settings.exam) && !('papers' in raw.settings.exam) ? raw.settings.exam : null;
    if (oldExam) s.settings.exam.papers = !!(oldExam.start && oldExam.end);
    s.settings.exam = cleanExam(s.settings.exam) || { name: '', start: '', end: '', papers: false };
    s.holidays = cleanHolidays(s.holidays);
    s.google = cleanGoogle(s.google, s.tags);
    s.top3 = cleanTop3(s.top3);
    s.garden = cleanGarden(s.garden, s.tags, nowMs);
    if (s.focus.tagId != null && !s.tags.some((t) => t.id === s.focus.tagId)) delete s.focus.tagId;
    for (const list of [s.todos, s.deadlines]) for (const x of list) if (isObj(x) && 'steps' in x) x.steps = cleanSteps(x.steps);
    for (const p of Game.PET_ORDER) if (!canWear(s, p, s.settings.petDesigns[p])) s.settings.petDesigns[p] = Game.PET_DESIGNS[p][0];
    return s;
  }

  // ---------- cleaning input ----------
  /** One reminder: a ready-made kind (water, stretch...) or your own words. Every 5 to 240 minutes. */
  function cleanNudge(src) {
    if (!isObj(src)) return null;
    if (NUDGES.includes(src.kind)) return { id: src.kind, kind: src.kind, every: int(src.every, 5, 240, NUDGE_EVERY[src.kind]) };
    const label = str(src.label, NUDGE_LABEL_MAX);
    if (!label) return null;
    return { id: src.id ? String(src.id).slice(0, 40) : uid(), kind: 'custom', label, every: int(src.every, 5, 240, 60) };
  }
  function cleanNudges(list) {
    const out = [];
    for (const src of Array.isArray(list) ? list : []) {
      const n = cleanNudge(src);
      if (n && out.length < MAX_NUDGES && !out.some((x) => x.id === n.id)) out.push(n);
    }
    return out;
  }
  const EXAM_DAYS = 120; // a countdown's days (an exam period, a trip) are at most this long
  /** The countdown: a name, its first and last day, and whether it's exams. Empty dates clear it. null if it doesn't make sense. */
  function cleanExam(e) {
    if (!isObj(e)) return null;
    const name = str(e.name, 40);
    const papers = !!e.papers;
    if (!e.start && !e.end) return { name, start: '', end: '', papers };
    let start = Plan.isKey(e.start) ? e.start : '';
    let end = Plan.isKey(e.end) ? e.end : '';
    if (!start || !end) return null;
    if (end < start) [start, end] = [end, start];
    if (Plan.daysBetween(start, end) >= EXAM_DAYS) return null;
    return { name, start, end, papers };
  }
  function cleanHolidays(h) {
    const out = { region: '', days: {}, at: 0, error: '' };
    if (!isObj(h)) return out;
    out.region = Plan.HOLIDAY_REGIONS[h.region] ? h.region : '';
    out.at = Number(h.at) || 0;
    out.error = str(h.error, 160);
    let n = 0;
    for (const [k, v] of Object.entries(isObj(h.days) ? h.days : {})) {
      if (n >= 1500) break;
      if (Plan.isKey(k) && typeof v === 'string' && v.trim()) { out.days[k] = str(v, 120); n++; }
    }
    return out;
  }
  function cleanGoogle(g, tags) {
    const out = { connected: !!g.connected, remember: g.remember !== false, calendar: str(g.calendar, 120), tagId: null, syncToken: typeof g.syncToken === 'string' ? g.syncToken.slice(0, 2000) : '',
      fullAt: Number(g.fullAt) || 0, lastSync: Number(g.lastSync) || 0, error: str(g.error, 200), needsSignin: !!g.needsSignin, deletes: [] };
    out.tagId = g.tagId && tags.some((t) => t.id === g.tagId) ? g.tagId : null;
    out.deletes = (Array.isArray(g.deletes) ? g.deletes : []).filter((x) => typeof x === 'string' && x).slice(-GCal.MAX_DELETES);
    return out;
  }
  function cleanTop3(t) {
    const out = { date: '', items: [], celebrated: '' };
    if (!isObj(t)) return out;
    out.date = Plan.isKey(t.date) ? t.date : '';
    out.celebrated = Plan.isKey(t.celebrated) ? t.celebrated : '';
    for (const p of Array.isArray(t.items) ? t.items : []) {
      if (!isObj(p) || !TOP3_KINDS[p.kind] || !p.id || out.items.length >= TOP3_MAX) continue;
      const id = String(p.id).slice(0, 40);
      if (!out.items.some((x) => x.kind === p.kind && x.id === id)) out.items.push({ kind: p.kind, id });
    }
    return out;
  }
  // ---------- the subject garden ----------
  const count = (v, max) => int(v, 0, max, 0);
  /** A flower kind nobody else in the bed has yet (or the least used one, once every kind is taken). */
  function freeKind(used) {
    const n = (k) => used.filter((u) => u === k).length;
    return FLOWER_KINDS.slice().sort((a, b) => n(a) - n(b) || FLOWER_KINDS.indexOf(a) - FLOWER_KINDS.indexOf(b))[0];
  }
  function cleanPlant(p) {
    const src = isObj(p) ? p : {};
    const recent = (Array.isArray(src.recent) ? src.recent : [])
      .filter((r) => isObj(r) && ['todo', 'deadline', 'focus'].includes(r.kind))
      .map((r) => ({ kind: r.kind, title: str(r.title, 120), at: Number(r.at) || 0 }))
      .slice(-GARDEN_RECENT);
    return { kind: FLOWER_KINDS.includes(src.kind) ? src.kind : null, todos: count(src.todos, 1e6), deadlines: count(src.deadlines, 1e6), focus: count(src.focus, 1e8), recent };
  }
  /** One flower in a pressed bouquet. */
  function cleanFlower(f) {
    if (!isObj(f) || !str(f.name, 40)) return null;
    return {
      name: str(f.name, 40), color: isColor(f.color) ? f.color : TAG_COLORS[0], kind: FLOWER_KINDS.includes(f.kind) ? f.kind : FLOWER_KINDS[0],
      stage: int(f.stage, 1, GARDEN_STAGES.length - 1, 1), todos: count(f.todos, 1e6), deadlines: count(f.deadlines, 1e6), focus: count(f.focus, 1e8),
    };
  }
  /** Every subject has a plant (a seed to start with), each with its own kind of flower. */
  function cleanGarden(g, tags, nowMs) {
    const src = isObj(g) ? g : {};
    const out = { term: int(src.term, 1, 999, 1), since: Plan.isKey(src.since) ? src.since : Plan.dateKey(new Date(nowMs)), plants: {}, bouquets: [] };
    const old = isObj(src.plants) ? src.plants : {};
    const list = (Array.isArray(tags) ? tags : []).filter((t) => isObj(t) && t.id);
    for (const t of list) out.plants[t.id] = cleanPlant(old[t.id]);
    for (const t of list) {
      const p = out.plants[t.id];
      if (!p.kind) p.kind = freeKind(Object.values(out.plants).map((x) => x.kind).filter(Boolean));
    }
    const seen = new Set();
    for (const b of Array.isArray(src.bouquets) ? src.bouquets : []) {
      if (!isObj(b)) continue;
      const flowers = (Array.isArray(b.flowers) ? b.flowers : []).map(cleanFlower).filter(Boolean).slice(0, 40);
      let id = b.id ? String(b.id).slice(0, 40) : uid();
      while (seen.has(id)) id += 'x';
      seen.add(id);
      if (flowers.length) out.bouquets.push({ id, name: str(b.name, BOUQUET_NAME_MAX) || 'A season', from: Plan.isKey(b.from) ? b.from : '', to: Plan.isKey(b.to) ? b.to : '', flowers });
    }
    out.bouquets = out.bouquets.slice(-MAX_BOUQUETS);
    return out;
  }
  /** How much a plant has grown: 1 for each to-do, 3 for each deadline, 1 for every 25 minutes of focus. */
  function gardenPoints(p) {
    if (!p) return 0;
    return (p.todos || 0) * GARDEN_POINTS.todo + (p.deadlines || 0) * GARDEN_POINTS.deadline + Math.floor((p.focus || 0) / GARDEN_FOCUS);
  }
  /** Which stage that is: 0 (seed) to 5 (full bloom). */
  function gardenStage(points) {
    let i = 0;
    while (i + 1 < GARDEN_AT.length && points >= GARDEN_AT[i + 1]) i++;
    return i;
  }
  /** The plant for a subject, made (as a seed) if it isn't there yet. */
  function plantFor(s, tagId) {
    if (!tagId || !s.tags.some((t) => t.id === tagId)) return null;
    const plants = s.garden.plants;
    if (!plants[tagId]) plants[tagId] = Object.assign(cleanPlant(null), { kind: freeKind(Object.values(plants).map((p) => p.kind)) });
    return plants[tagId];
  }
  /** Something with a subject got done: its plant grows (and says so when it reaches a new stage). */
  function grow(s, tagId, kind, title, c, minutes) {
    const p = plantFor(s, tagId);
    if (!p) return;
    const before = gardenStage(gardenPoints(p));
    if (kind === 'focus') p.focus += Math.max(0, Math.round(minutes) || 0);
    else p[kind === 'deadline' ? 'deadlines' : 'todos']++;
    p.recent = p.recent.concat({ kind, title: str(title, 120), at: c.nowMs }).slice(-GARDEN_RECENT);
    const after = gardenStage(gardenPoints(p));
    if (after > before) {
      const tag = s.tags.find((t) => t.id === tagId);
      c.fx.push({ type: 'grow', tagId, name: tag.name, color: tag.color, flower: p.kind, stage: GARDEN_STAGES[after], stageName: GARDEN_STAGE_NAME[GARDEN_STAGES[after]] });
    }
  }

  /** A to-do's or deadline's steps: short, at most MAX_STEPS. */
  function cleanSteps(list) {
    const out = [];
    for (const src of Array.isArray(list) ? list : []) {
      if (!isObj(src) || out.length >= MAX_STEPS) continue;
      const text = str(src.text, STEP_MAX);
      if (!text) continue;
      let id = src.id ? String(src.id).slice(0, 40) : uid();
      while (out.some((x) => x.id === id)) id += 'x';
      out.push({ id, text, done: !!src.done, rewarded: !!src.rewarded });
    }
    return out;
  }
  function cleanRepeat(r) {
    if (!isObj(r) || !REPEATS.includes(r.type)) return { type: 'none' };
    const out = { type: r.type };
    if (r.type === 'weekly') out.days = Array.from(new Set((r.days || []).map(Number).filter((d) => d >= 0 && d <= 6))).sort();
    if (r.type !== 'none') out.until = Plan.isKey(r.until) ? r.until : null;
    return out;
  }

  function cleanEvent(src, base) {
    const e = Object.assign({}, base || {});
    if (!isObj(src)) return null;
    if ('title' in src) e.title = str(src.title, 120);
    if ('date' in src && Plan.isKey(src.date)) e.date = src.date;
    if ('allDay' in src) e.allDay = !!src.allDay;
    if ('start' in src) e.start = Plan.isTime(src.start) ? src.start : null;
    if ('end' in src) e.end = Plan.isTime(src.end) ? src.end : null;
    if ('tagId' in src) e.tagId = src.tagId ? String(src.tagId) : null;
    if ('remind' in src) e.remind = src.remind !== false;
    // Minutes before it starts that the pet reminds you. null: the Reminders setting decides.
    if ('lead' in src) e.lead = src.lead !== null && src.lead !== '' && LEADS.includes(Number(src.lead)) ? Number(src.lead) : null;
    if ('focus' in src) e.focus = !!src.focus; // study with the focus timer
    if ('location' in src) e.location = str(src.location, 120);
    if ('notes' in src) e.notes = String(src.notes || '').slice(0, 2000);
    if ('repeat' in src) e.repeat = cleanRepeat(src.repeat);
    if ('exceptions' in src) e.exceptions = (src.exceptions || []).filter(Plan.isKey).slice(0, 1000);
    if ('uid' in src) e.uid = src.uid ? String(src.uid).slice(0, 300) : null;
    if ('source' in src) e.source = ['ics', 'feed', 'google'].includes(src.source) ? src.source : null;
    if (!e.title || !Plan.isKey(e.date)) return null;
    if (e.allDay || !e.start) {
      e.allDay = true;
      e.start = null;
      e.end = null;
      e.focus = false;
    } else if (!e.end || Plan.toMinutes(e.end) <= Plan.toMinutes(e.start)) {
      e.end = Plan.fromMinutes(Plan.toMinutes(e.start) + 60);
    }
    e.allDay = !!e.allDay;
    e.repeat = e.repeat || { type: 'none' };
    e.exceptions = e.exceptions || [];
    e.remind = e.remind !== false;
    return e;
  }

  function cleanTodo(src, base) {
    const t = Object.assign({}, base || {});
    if (!isObj(src)) return null;
    if ('text' in src) t.text = str(src.text, 200);
    if ('date' in src) t.date = Plan.isKey(src.date) ? src.date : null;
    if ('time' in src) t.time = Plan.isTime(src.time) ? src.time : null;
    if ('tagId' in src) t.tagId = src.tagId ? String(src.tagId) : null;
    if ('priority' in src) t.priority = PRIORITIES.includes(src.priority) ? src.priority : 'normal';
    if ('notes' in src) t.notes = String(src.notes || '').slice(0, 2000);
    if ('steps' in src) t.steps = cleanSteps(src.steps);
    if (!t.text) return null;
    t.priority = t.priority || 'normal';
    return t;
  }

  function cleanDeadline(src, base) {
    const d = Object.assign({}, base || {});
    if (!isObj(src)) return null;
    if ('title' in src) d.title = str(src.title, 120);
    if ('date' in src && Plan.isKey(src.date)) d.date = src.date;
    if ('time' in src) d.time = Plan.isTime(src.time) ? src.time : null;
    if ('tagId' in src) d.tagId = src.tagId ? String(src.tagId) : null;
    if ('priority' in src) d.priority = PRIORITIES.includes(src.priority) ? src.priority : 'normal';
    if ('notes' in src) d.notes = String(src.notes || '').slice(0, 2000);
    if ('steps' in src) d.steps = cleanSteps(src.steps);
    if (!d.title || !Plan.isKey(d.date)) return null;
    d.priority = d.priority || 'normal';
    return d;
  }

  // ---------- rewards ----------
  function addXp(s, n) { s.pet.xp = Math.max(0, (s.pet.xp || 0) + n); }

  /** A surprise snack, outfit, toy or seat you don't have yet (or a basket of snacks once you have them all). */
  function mysteryGift(s) {
    const any = (list) => list[Math.floor(Math.random() * list.length)];
    const outfits = Object.keys(Game.OUTFITS).filter((id) => !s.unlocked.outfits.includes(id));
    const treats = Object.keys(Game.TREATS).filter((id) => !s.unlocked.treats.includes(id));
    const seats = Object.keys(Game.SEATS).filter((id) => !s.unlocked.seats.includes(id));
    const toys = Object.keys(Game.TOYS).filter((id) => !s.unlocked.toys.includes(id));
    if (toys.length && Math.random() < 0.3) {
      const id = any(toys);
      s.unlocked.toys.push(id);
      return ['toy', id];
    }
    if (seats.length && Math.random() < 0.3) {
      const id = any(seats);
      s.unlocked.seats.push(id);
      return ['seat', id];
    }
    if (outfits.length && (!treats.length || Math.random() < 0.5)) {
      const id = any(outfits);
      s.unlocked.outfits.push(id);
      return ['outfit', id];
    }
    if (treats.length) {
      const id = any(treats);
      s.unlocked.treats.push(id);
      s.pet.treats[id] = (s.pet.treats[id] || 0) + 3;
      return ['treat', id];
    }
    giveTreats(s, 8);
    return ['treats', 8];
  }
  function giveTreats(s, n) {
    const pool = s.unlocked.treats.length ? s.unlocked.treats : ['cookie'];
    const got = [];
    for (let i = 0; i < n; i++) {
      const t = pool[Math.floor(Math.random() * pool.length)];
      s.pet.treats[t] = (s.pet.treats[t] || 0) + 1;
      got.push(t);
    }
    return got;
  }

  // ---------- prizes: finish an achievement, then pick 1 of 3 surprises ----------
  const PRIZES = 3;
  const ACH_BY_ID = new Map(Game.ACHIEVEMENTS.map((a) => [a.id, a]));
  const PRIZE_LISTS = { outfit: Game.OUTFITS, toy: Game.TOYS, seat: Game.SEATS, skin: Game.SKINS, treat: Game.TREATS };
  /** A prize we know how to give: ['outfit' | 'toy' | 'seat' | 'skin' | 'treat', id] or ['snack', treatId, count]. */
  function validPrize(r) {
    if (!Array.isArray(r)) return false;
    const [kind, id, n] = r;
    if (kind === 'snack') return !!Game.TREATS[id] && Number.isInteger(n) && n > 0 && n <= 99;
    return !!PRIZE_LISTS[kind] && Object.prototype.hasOwnProperty.call(PRIZE_LISTS[kind], id);
  }
  const prizeKey = (r) => `${r[0]}:${r[1]}`;
  const hasPrize = (s, r) => r[0] !== 'snack' && s.unlocked[r[0] + 's'].includes(r[1]);
  function shuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  /** Things you could still win, by kind. Special skins come with the bigger goals, for companions you have. */
  function prizePool(s, a) {
    const step = Game.ACHIEVEMENTS.filter((x) => x.series === a.series).indexOf(a);
    const skins = a.reward[0] === 'skin' || step >= 2;
    const pool = {};
    for (const kind of Object.keys(PRIZE_LISTS)) {
      if (kind === 'skin' && !skins) continue;
      let ids = Object.keys(PRIZE_LISTS[kind]).filter((id) => !hasPrize(s, [kind, id]));
      if (kind === 'skin') { const mine = ids.filter((k) => s.unlocked.pets.includes(k.split('/')[0])); ids = mine.length ? mine : ids; }
      if (ids.length) pool[kind] = shuffle(ids).map((id) => [kind, id]);
    }
    return pool;
  }
  /**
   * Fill a prize list up to three. Each one a different kind where it can be (an outfit, a toy, a seat...),
   * nothing you have, nothing offered twice. Once you have everything: a few of a snack you choose.
   */
  function fillPrizes(s, a, keep, avoid = new Set()) {
    const out = keep.slice(0, PRIZES);
    const taken = new Set(out.map(prizeKey));
    const free = (r) => !taken.has(prizeKey(r)) && !avoid.has(prizeKey(r));
    const pool = prizePool(s, a);
    const add = (r) => { out.push(r); taken.add(prizeKey(r)); };
    // The prize this goal was made for comes first, when it's new to you.
    const own = a.reward;
    const forYou = own[0] !== 'skin' || s.unlocked.pets.includes(String(own[1]).split('/')[0]);
    if (!out.length && PRIZE_LISTS[own[0]] && validPrize(own) && !hasPrize(s, own) && forYou) add(own);
    for (const kind of shuffle(Object.keys(pool))) {
      if (out.length >= PRIZES) break;
      if (out.some((r) => r[0] === kind)) continue;
      const r = pool[kind].find(free);
      if (r) add(r);
    }
    const rest = shuffle([].concat(...Object.values(pool)));
    for (const r of rest) { if (out.length >= PRIZES) break; if (free(r)) add(r); }
    for (const r of rest) { if (out.length >= PRIZES) break; if (!taken.has(prizeKey(r))) add(r); }
    const n = own[0] === 'treats' ? Math.max(3, Math.min(30, own[1])) : 5;
    const snacks = shuffle(s.unlocked.treats.length ? s.unlocked.treats : ['cookie']).map((id) => ['snack', id, n]);
    for (const r of snacks) { if (out.length >= PRIZES) break; if (free(r)) add(r); }
    for (const r of snacks) { if (out.length >= PRIZES) break; if (!taken.has(prizeKey(r))) add(r); }
    return out;
  }
  /** Prizes waiting to be picked: swap out anything you've got since (from a gift or another pick). */
  function refreshPrizes(s) {
    for (const p of s.prizes) {
      const a = ACH_BY_ID.get(p.id);
      const keep = p.options.filter((r) => !hasPrize(s, r));
      if (a && keep.length < PRIZES) p.options = fillPrizes(s, a, keep);
    }
  }
  function givePrize(s, r) {
    const [kind, id, n] = r;
    if (kind === 'snack') { s.pet.treats[id] = (s.pet.treats[id] || 0) + n; return; }
    const list = s.unlocked[kind + 's'];
    if (!list.includes(id)) list.push(id);
    if (kind === 'treat') s.pet.treats[id] = (s.pet.treats[id] || 0) + 3;
  }
  function cleanPrizes(s) {
    const seen = new Set();
    s.prizes = (Array.isArray(s.prizes) ? s.prizes : []).filter((p) => isObj(p) && ACH_BY_ID.has(p.id) && s.achievements[p.id] && !seen.has(p.id) && seen.add(p.id))
      .map((p) => ({ id: p.id, options: (Array.isArray(p.options) ? p.options : []).filter(validPrize).slice(0, PRIZES) }));
    const won = {};
    for (const [id, r] of Object.entries(isObj(s.prizesWon) ? s.prizesWon : {})) if (ACH_BY_ID.has(id) && validPrize(r)) won[id] = r;
    s.prizesWon = won;
    refreshPrizes(s);
  }

  /** The Drink water habit, if you have it. */
  function waterHabit(s) { return (s.habits || []).find(isWaterHabit) || null; }

  /**
   * Tick a habit for a day and keep the best streak. Today's first tick gives XP and a cheer, and a snack once every
   * habit planned for today is done. Returns the habit effect for today's first tick, otherwise null.
   */
  function tickHabit(s, h, date, c) {
    h.log[date] = true;
    if (date < h.created) h.created = date;
    const streak = Game.habitStreak(h, c.today);
    s.stats.bestStreak = Math.max(s.stats.bestStreak, streak);
    if (date !== c.today || h.rewardedOn === c.today) return null;
    h.rewardedOn = c.today;
    s.stats.habitChecks++;
    dayStat(s, c.today).habits++;
    addXp(s, HABIT_XP);
    cheer(s, 2, c);
    const allDone = s.habits.filter((x) => Game.habitScheduled(x, c.today)).every((x) => x.log[c.today]);
    return { type: 'habit', name: h.name, streak, treats: allDone ? giveTreats(s, 1) : [], allDone };
  }

  /** How much water you drank on a day, in ml. */
  function waterOn(s, key) {
    return (s.water && s.water[key] || []).reduce((sum, n) => sum + n, 0);
  }

  function dayStat(s, key) {
    const d = s.stats.daily;
    if (!d[key]) {
      d[key] = { todos: 0, focus: 0, habits: 0 };
      const keys = Object.keys(d).sort();
      while (keys.length > 120) delete d[keys.shift()];
    }
    return d[key];
  }

  function cheer(s, amount, c) {
    s.pet.happiness = Math.min(100, Game.happiness(s.pet, c.nowMs) + amount);
    s.pet.lastInteraction = c.nowMs;
  }

  function completeTodo(s, t, c) {
    t.done = true;
    t.doneAt = c.nowMs;
    if (t.rewarded) return;
    t.rewarded = true;
    s.stats.todosDone++;
    dayStat(s, c.today).todos++;
    const h = c.now.getHours();
    if (h >= 23 || h < 4) s.stats.nightOwl++;
    if (h >= 4 && h < 8) s.stats.earlyBird++;
    addXp(s, 10);
    cheer(s, 3, c);
    c.fx.push({ type: 'reward', source: 'todo', title: t.text, treats: giveTreats(s, 1), xp: 10 });
    grow(s, t.tagId, 'todo', t.text, c);
  }

  function completeDeadline(s, d, c) {
    d.done = true;
    d.doneAt = c.nowMs;
    if (d.rewarded) return;
    d.rewarded = true;
    s.stats.deadlinesDone++;
    if (Plan.daysBetween(c.today, d.date) >= 1) s.stats.deadlinesEarly++;
    addXp(s, 25);
    cheer(s, 5, c);
    c.fx.push({ type: 'reward', source: 'deadline', title: d.title, treats: giveTreats(s, 2), xp: 25 });
    grow(s, d.tagId, 'deadline', d.title, c);
  }

  function findTag(s, name) {
    const n = str(name, 40).toLowerCase();
    return s.tags.find((t) => t.name.toLowerCase() === n) || null;
  }
  function addTag(s, name, color) {
    const n = str(name, 40);
    if (!n) return null;
    const found = findTag(s, n);
    if (found) return found;
    const tag = { id: uid(), name: n, color: isColor(color) ? color : TAG_COLORS[s.tags.length % TAG_COLORS.length] };
    s.tags.push(tag);
    plantFor(s, tag.id); // a new subject: a seed in the flower bed
    return tag;
  }

  function addEvent(s, src, c) {
    const e = cleanEvent(src);
    if (!e) return null;
    e.id = uid();
    e.updated = c.nowMs; // when it last changed here, for two-way sync
    s.events.push(e);
    const planned = s.stats.plannedDates;
    if (!planned.includes(e.date)) {
      planned.push(e.date);
      if (planned.length > 60) planned.splice(0, planned.length - 60);
    }
    if (e.repeat.type !== 'none' && e.source !== 'ics') s.stats.repeatEvents++;
    return e;
  }

  const byId = (list, id) => list.find((x) => x.id === id);
  /** The to-do or deadline a top 3 pick or a step belongs to. */
  const itemOf = (s, kind, id) => (TOP3_KINDS[kind] ? byId(s[TOP3_KINDS[kind]], id) || null : null);
  const stepOf = (it, stepId) => (it && Array.isArray(it.steps) ? byId(it.steps, stepId) || null : null);

  /** All of today's picks done? Celebrate once a day: 5 XP a pick, and a snack for a full three. */
  function checkTop3(s, c) {
    const t = s.top3;
    t.items = t.items.filter((p) => itemOf(s, p.kind, p.id));
    if (t.date !== c.today || t.celebrated === c.today || !t.items.length) return;
    const picks = t.items.map((p) => itemOf(s, p.kind, p.id));
    if (!picks.every((x) => x.done)) return;
    t.celebrated = c.today;
    const full = picks.length >= TOP3_MAX;
    if (full) s.stats.top3Days++;
    const xp = 5 * picks.length;
    addXp(s, xp);
    cheer(s, 5, c);
    c.fx.push({ type: 'top3', count: picks.length, xp, treats: full ? giveTreats(s, 1) : [] });
  }

  /** A calendar link people paste (https or webcal), cleaned up, or null if it can't be one. */
  function feedUrl(raw) {
    let u = String(raw || '').trim();
    if (/^webcals?:\/\//i.test(u)) u = 'https://' + u.replace(/^webcals?:\/\//i, '');
    let url;
    try { url = new URL(u); } catch (e) { return null; }
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname || u.length > 2000) return null;
    return url.toString();
  }
  function feedHost(url) {
    try { return new URL(url).hostname.replace(/^(www|calendar|p\d+-calendars?)\./, ''); } catch (e) { return 'Calendar'; }
  }
  // Short, stable ids for calendar events, so a re-download doesn't repeat reminders.
  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }
  function isRelevant(raw, today) {
    const repeating = raw && raw.repeat && raw.repeat.type && raw.repeat.type !== 'none';
    return !!raw && (repeating ? !raw.repeat.until || raw.repeat.until >= today : raw.date >= Plan.addDays(today, -14));
  }
  /** Replace a connected calendar's events with a fresh copy. */
  function applyFeed(s, f, list, c) {
    const fresh = [];
    const seen = new Set();
    for (const raw of list.slice(0, 5000)) {
      if (!isRelevant(raw, c.today)) continue;
      const e = cleanEvent(Object.assign({}, raw, { source: 'feed', remind: true, tagId: f.tagId }));
      if (!e) continue;
      let id = f.id + '-' + hash((raw.uid || raw.title + raw.date + raw.start) + (raw.override ? '@' + raw.date : ''));
      while (seen.has(id)) id += 'x';
      seen.add(id);
      e.id = id;
      e.feedId = f.id;
      fresh.push(e);
    }
    s.events = s.events.filter((e) => e.feedId !== f.id).concat(fresh);
    f.count = fresh.length;
    f.lastSync = c.nowMs;
    f.error = null;
  }

  /** Marks an event as changed here, so it's sent to Google. */
  function changedHere(e, c) {
    e.updated = c.nowMs;
    e.dirty = true;
    e.gSkip = false;
  }

  // ---------- the actions ----------
  const H = {
    'event/add'(s, a, c) { addEvent(s, a.event, c); },
    'event/update'(s, a, c) {
      const i = s.events.findIndex((e) => e.id === a.id);
      if (i < 0) return;
      const e = cleanEvent(a.patch, s.events[i]);
      if (!e) return;
      if (GCal.syncedChange(s.events[i], e)) changedHere(e, c);
      s.events[i] = e;
    },
    'event/delete'(s, a, c) {
      const e = byId(s.events, a.id);
      if (!e) return;
      if (a.scope === 'one' && e.repeat && e.repeat.type !== 'none' && Plan.isKey(a.date)) {
        if (!e.exceptions.includes(a.date)) { e.exceptions.push(a.date); changedHere(e, c); }
      } else {
        s.events = s.events.filter((x) => x.id !== a.id);
        if (e.gid) {
          // Gone from Google too. A repeating event's changed days go with it.
          if (!s.google.deletes.includes(e.gid)) s.google.deletes = s.google.deletes.concat(e.gid).slice(-GCal.MAX_DELETES);
          if (GCal.isRepeating(e)) s.events = s.events.filter((x) => x.gSeries !== e.gid);
        }
      }
    },

    'todo/add'(s, a, c) {
      const t = cleanTodo(Object.assign({ date: c.today }, a.todo));
      if (!t) return;
      Object.assign(t, { id: uid(), done: false, doneAt: null, rewarded: false, created: c.nowMs });
      s.todos.push(t);
    },
    'todo/update'(s, a) {
      const i = s.todos.findIndex((t) => t.id === a.id);
      if (i < 0) return;
      const t = cleanTodo(a.patch, s.todos[i]);
      if (t) s.todos[i] = t;
    },
    'todo/toggle'(s, a, c) {
      const t = byId(s.todos, a.id);
      if (!t) return;
      if (t.done) { t.done = false; t.doneAt = null; } else completeTodo(s, t, c);
    },
    'todo/complete'(s, a, c) {
      const t = byId(s.todos, a.id);
      if (t && !t.done) completeTodo(s, t, c);
    },
    'todo/moveToToday'(s, a, c) {
      const t = byId(s.todos, a.id);
      if (t) t.date = c.today;
    },
    'todo/delete'(s, a) { s.todos = s.todos.filter((t) => t.id !== a.id); },
    'todo/clearDone'(s) { s.todos = s.todos.filter((t) => !t.done); },

    'deadline/add'(s, a, c) {
      const d = cleanDeadline(Object.assign({ date: c.today }, a.deadline));
      if (!d) return;
      Object.assign(d, { id: uid(), done: false, doneAt: null, rewarded: false, created: c.nowMs });
      s.deadlines.push(d);
    },
    'deadline/update'(s, a) {
      const i = s.deadlines.findIndex((d) => d.id === a.id);
      if (i < 0) return;
      const d = cleanDeadline(a.patch, s.deadlines[i]);
      if (d) s.deadlines[i] = d;
    },
    'deadline/toggle'(s, a, c) {
      const d = byId(s.deadlines, a.id);
      if (!d) return;
      if (d.done) { d.done = false; d.doneAt = null; } else completeDeadline(s, d, c);
    },
    'deadline/delete'(s, a) { s.deadlines = s.deadlines.filter((d) => d.id !== a.id); },

    // Today's top 3: pick a to-do or deadline, or type something new (it becomes a to-do for today).
    'top3/add'(s, a, c) {
      const t = s.top3;
      if (t.date !== c.today) { t.date = c.today; t.items = []; } // a new day starts fresh
      t.items = t.items.filter((p) => itemOf(s, p.kind, p.id));
      if (t.items.length >= TOP3_MAX) return;
      let kind = a.kind;
      let it = itemOf(s, kind, a.id);
      if (!it) {
        const text = str(a.text, 200);
        if (!text) return;
        const before = s.todos.length;
        H['todo/add'](s, { todo: { text, date: c.today } }, c);
        if (s.todos.length === before) return;
        kind = 'todo';
        it = s.todos[s.todos.length - 1];
      }
      if (it.done || t.items.some((p) => p.kind === kind && p.id === it.id)) return;
      t.items.push({ kind, id: it.id });
    },
    'top3/remove'(s, a, c) {
      if (s.top3.date !== c.today) return;
      s.top3.items = s.top3.items.filter((p) => !(p.kind === a.kind && p.id === a.id));
    },

    // Steps inside a to-do or deadline. Each one ticked (the first time) gives a little XP.
    'step/add'(s, a) {
      const it = itemOf(s, a.kind, a.id);
      const text = str(a.text, STEP_MAX);
      if (!it || !text) return;
      const steps = Array.isArray(it.steps) ? it.steps : (it.steps = []);
      if (steps.length < MAX_STEPS) steps.push({ id: uid(), text, done: false, rewarded: false });
    },
    'step/toggle'(s, a, c) {
      const it = itemOf(s, a.kind, a.id);
      const step = stepOf(it, a.step);
      if (!step) return;
      step.done = !step.done;
      if (!step.done || step.rewarded) return;
      step.rewarded = true;
      s.stats.stepsDone++;
      addXp(s, 2);
      cheer(s, 1, c);
      c.fx.push({ type: 'step', step: step.text, title: it.text || it.title, allDone: !it.done && it.steps.every((x) => x.done), xp: 2 });
    },
    'step/update'(s, a) {
      const step = stepOf(itemOf(s, a.kind, a.id), a.step);
      const text = str(a.text, STEP_MAX);
      if (step && text) step.text = text;
    },
    'step/remove'(s, a) {
      const it = itemOf(s, a.kind, a.id);
      if (it && Array.isArray(it.steps)) it.steps = it.steps.filter((x) => x.id !== a.step);
    },

    'tag/add'(s, a) { addTag(s, a.name, a.color); },
    'tag/update'(s, a) {
      const t = byId(s.tags, a.id);
      if (!t) return;
      if (a.name != null && str(a.name, 40)) t.name = str(a.name, 40);
      if (isColor(a.color)) t.color = a.color;
    },
    'tag/delete'(s, a) {
      s.tags = s.tags.filter((t) => t.id !== a.id);
      for (const list of [s.events, s.todos, s.deadlines]) list.forEach((x) => { if (x.tagId === a.id) x.tagId = null; });
      if (s.google.tagId === a.id) s.google.tagId = null;
      delete s.garden.plants[a.id];
      if (s.focus.tagId === a.id) delete s.focus.tagId;
    },

    // Reminders: add a ready-made one or your own, change how often, or take one away.
    'nudge/add'(s, a) {
      const n = s.settings.nudges;
      const kind = NUDGES.includes(a.kind) ? a.kind : 'custom';
      const add = cleanNudge({ kind, label: a.label, every: a.every });
      if (!add || n.list.length >= MAX_NUDGES || n.list.some((x) => x.id === add.id)) return;
      n.list = n.list.concat(add);
    },
    'nudge/update'(s, a) {
      const r = byId(s.settings.nudges.list, a.id);
      if (!r) return;
      if ('every' in a) r.every = int(a.every, 5, 240, r.every);
      if (r.kind === 'custom' && str(a.label, NUDGE_LABEL_MAX)) r.label = str(a.label, NUDGE_LABEL_MAX);
    },
    'nudge/remove'(s, a) { s.settings.nudges.list = s.settings.nudges.list.filter((r) => r.id !== a.id); },

    'habit/add'(s, a, c) {
      const name = str(a.name, 60);
      if (!name) return;
      const days = Array.isArray(a.days) ? Array.from(new Set(a.days.map(Number).filter((d) => d >= 0 && d <= 6))) : [];
      const h = { id: uid(), name, days, color: isColor(a.color) ? a.color : TAG_COLORS[s.habits.length % TAG_COLORS.length], created: c.today, log: {}, rewardedOn: null };
      if ((a.kind === 'water' || WATER_HABIT.test(name)) && !waterHabit(s)) h.kind = 'water';
      s.habits.push(h);
      // Water you already drank today counts.
      if (h.kind === 'water' && waterOn(s, c.today) >= s.settings.water.goal) h.log[c.today] = true;
    },
    'habit/update'(s, a) {
      const h = byId(s.habits, a.id);
      if (!h) return;
      if (a.name != null && str(a.name, 60)) h.name = str(a.name, 60);
      if (Array.isArray(a.days)) h.days = Array.from(new Set(a.days.map(Number).filter((d) => d >= 0 && d <= 6)));
      if (isColor(a.color)) h.color = a.color;
    },
    'habit/delete'(s, a) { s.habits = s.habits.filter((h) => h.id !== a.id); },
    'habit/toggle'(s, a, c) {
      const h = byId(s.habits, a.id);
      const date = Plan.isKey(a.date) ? a.date : c.today;
      if (!h || date > c.today || Plan.daysBetween(date, c.today) > 7) return;
      if (h.log[date]) { delete h.log[date]; return; }
      const fx = tickHabit(s, h, date, c);
      if (fx) c.fx.push(fx);
    },

    // Switch between the companions you have.
    'pet/select'(s, a) {
      if (!Game.PETS[a.pet] || !s.unlocked.pets.includes(a.pet)) return;
      s.settings.activePet = a.pet;
      if (!s.pet.triedPets.includes(a.pet)) s.pet.triedPets.push(a.pet);
    },
    // Pick (or un-pick) your two companions while setting up. Later, fill an empty spot if you have one.
    'pet/pick'(s, a) {
      if (!Game.PETS[a.pet]) return;
      const owned = s.unlocked.pets;
      if (!s.settings.onboarded) {
        if (owned.includes(a.pet)) {
          if (owned.length < 2) return;
          s.unlocked.pets = owned.filter((p) => p !== a.pet);
          if (s.settings.activePet === a.pet) s.settings.activePet = s.unlocked.pets[0];
          return;
        }
        s.unlocked.pets = owned.concat(a.pet).slice(-Game.START_PETS);
        if (!s.unlocked.pets.includes(s.settings.activePet)) s.settings.activePet = a.pet;
      } else {
        if (owned.includes(a.pet) || freeSpots(s) <= 0) return;
        owned.push(a.pet);
      }
      if (!s.pet.triedPets.includes(a.pet)) s.pet.triedPets.push(a.pet);
    },
    // Open a mystery box: a random friend you don't have yet moves in.
    'pet/open-box'(s, a, c) {
      if (boxesReady(s) <= 0) return;
      const left = Game.PET_ORDER.filter((p) => !s.unlocked.pets.includes(p));
      const pet = left[Math.floor(Math.random() * left.length)];
      s.unlocked.pets.push(pet);
      s.unlocked.boxes += 1;
      if (!s.pet.triedPets.includes(pet)) s.pet.triedPets.push(pet);
      c.fx.push({ type: 'mystery', pet, name: s.settings.petNames[pet], label: Game.PETS[pet].label });
    },
    // Pick or un-pick how you feel on a day. A third pick replaces the oldest one.
    'mood/toggle'(s, a, c) {
      if (!Plan.isKey(a.date) || !Game.MOODS[a.mood]) return;
      const had = s.moods[a.date] || [];
      const next = had.includes(a.mood) ? had.filter((m) => m !== a.mood) : had.concat(a.mood).slice(-Game.MAX_MOODS);
      if (next.length) s.moods[a.date] = next;
      else delete s.moods[a.date];
      if (!had.includes(a.mood) && a.date === c.today) c.fx.push({ type: 'mood', mood: a.mood });
    },
    /** You drank some water: { ml, date? } (today, or a day before). Reaching your goal today gives a little XP, once a day. */
    'water/add'(s, a, c) {
      const k = a.date || c.today;
      const ml = Math.round(Number(a.ml));
      if (!Plan.isKey(k) || k > c.today || !(ml >= 1 && ml <= WATER_LIMITS.bottle[1])) return;
      const list = s.water[k] || [];
      if (list.length >= WATER_LOGS) return;
      const before = waterOn(s, k);
      s.water[k] = list.concat(ml);
      const days = Object.keys(s.water).sort();
      while (days.length > 120) delete s.water[days.shift()];
      const goal = s.settings.water.goal;
      const total = before + ml;
      const reached = k === c.today && before < goal && total >= goal && s.stats.waterGoalDay !== k;
      if (reached) {
        s.stats.waterGoalDay = k;
        s.stats.waterDays = (s.stats.waterDays || 0) + 1;
        addXp(s, WATER_XP);
        cheer(s, 3, c);
      }
      // Reaching your goal ticks Drink water for that day. Its reward rides along with the water, as one cheer.
      const h = waterHabit(s);
      const habit = h && before < goal && total >= goal && !h.log[k] ? tickHabit(s, h, k, c) : null;
      const xp = (reached ? WATER_XP : 0) + (habit ? HABIT_XP : 0);
      c.fx.push({ type: 'water', date: k, ml, total, goal, reached, xp, habit: habit && { streak: habit.streak, treats: habit.treats, allDone: habit.allDone } });
    },
    /** Take back the last drink you logged on a day. */
    'water/undo'(s, a, c) {
      const k = a.date || c.today;
      const list = s.water[k];
      if (!Array.isArray(list) || !list.length) return;
      const before = waterOn(s, k);
      if (list.length > 1) s.water[k] = list.slice(0, -1);
      else delete s.water[k];
      // Back under your goal: Drink water isn't done for that day any more.
      const h = waterHabit(s);
      const goal = s.settings.water.goal;
      if (h && h.log[k] && before >= goal && waterOn(s, k) < goal) delete h.log[k];
    },
    /** Write (or clear) the note for a day. */
    'journal/set'(s, a, c) {
      if (!Plan.isKey(a.date)) return;
      const text = typeof a.text === 'string' ? a.text.replace(/\r\n?/g, '\n').trim().slice(0, JOURNAL_MAX) : '';
      const had = s.journal[a.date];
      if (text) s.journal[a.date] = text;
      else delete s.journal[a.date];
      if (text && !had && a.date === c.today) c.fx.push({ type: 'journal', date: a.date });
    },
    'pet/rename'(s, a) {
      const name = str(a.name, 24);
      if (Game.PETS[a.pet] && name) s.settings.petNames[a.pet] = name;
    },
    'pet/design'(s, a) {
      if (Game.PETS[a.pet] && canWear(s, a.pet, a.design)) s.settings.petDesigns[a.pet] = a.design;
    },
    'pet/interact'(s, a, c) {
      const kinds = { pat: ['pats', 2, 1], boop: ['boops', 2, 1], fistbump: ['fistBumps', 5, 3], ball: ['balls', 5, 3] };
      const k = kinds[a.kind];
      if (!k) return;
      s.stats[k[0]]++;
      cheer(s, k[1], c);
      const px = s.pet.playXp.date === c.today ? s.pet.playXp : (s.pet.playXp = { date: c.today, xp: 0 });
      if (px.xp < 30) { px.xp += k[2]; addXp(s, k[2]); }
    },
    // A finished penalty shootout. Play XP shares the daily cap with pats and bumps;
    // the first win of the day also earns a treat.
    'game/football'(s, a, c) {
      const goals = int(a.goals, 0, 12, 0);
      const saves = int(a.saves, 0, 12, 0);
      const result = ['win', 'lose', 'draw'].includes(a.result) ? a.result : 'draw';
      s.stats.footballGames++;
      s.stats.goals += goals;
      s.stats.saves += saves;
      if (result === 'win') s.stats.footballWins++;
      cheer(s, 8, c);
      const px = s.pet.playXp.date === c.today ? s.pet.playXp : (s.pet.playXp = { date: c.today, xp: 0 });
      const xp = Math.max(0, Math.min(30 - px.xp, 2 + goals + saves + (result === 'win' ? 4 : 0)));
      px.xp += xp;
      addXp(s, xp);
      let treats = [];
      if (result === 'win' && s.pet.lastWinPrize !== c.today) {
        s.pet.lastWinPrize = c.today;
        treats = giveTreats(s, 1);
      }
      c.fx.push({ type: 'football', goals, saves, result, xp, treats });
    },
    // Snack Blaster: you and your companion cheer up grumpy gloomies with snacks, wave by wave.
    // Easy, Medium or Hard; a win on a level goes on its board of best times if it's one of your 3 fastest.
    'game/blaster'(s, a, c) {
      const level = Object.keys(BLASTER_LEVELS).includes(a.level) ? a.level : 'easy';
      const need = BLASTER_LEVELS[level];
      const waves = int(a.waves, 0, need, 0);
      const cheered = int(a.cheered, 0, 1000, 0);
      const win = a.result === 'win' && waves >= need;
      s.stats.blasterGames++;
      s.stats.gloomsCheered += cheered;
      s.stats.blasterBest = Math.max(s.stats.blasterBest || 0, waves);
      if (win) s.stats.blasterWins++;
      let rank = 0;
      const ms = int(a.ms, 0, 6 * 3600000, 0);
      if (win && ms > 0) {
        const mine = { ms, day: c.today };
        const list = blasterTimes(s, level).concat(mine).sort((x, y) => x.ms - y.ms).slice(0, BLASTER_TOP);
        rank = list.indexOf(mine) + 1;
        s.stats.blasterTimes = Object.assign({}, s.stats.blasterTimes, { [level]: list });
      }
      cheer(s, 8, c);
      // Shares the daily play XP with the shootout.
      const px = s.pet.playXp.date === c.today ? s.pet.playXp : (s.pet.playXp = { date: c.today, xp: 0 });
      const xp = Math.max(0, Math.min(30 - px.xp, 1 + waves * 2 + Math.floor(cheered / 10) + (win ? 4 : 0)));
      px.xp += xp;
      addXp(s, xp);
      let treats = [];
      if (win && s.pet.lastBlasterPrize !== c.today) {
        s.pet.lastBlasterPrize = c.today;
        treats = giveTreats(s, 1);
      }
      c.fx.push({ type: 'blaster', level, waves, cheered, result: win ? 'win' : 'lose', xp, treats, ms: win ? ms : 0, rank });
    },
    // Snack pairs: a memory game, taking turns with your companion. Play XP shares the daily cap;
    // the first win of the day also earns a treat.
    'game/memory'(s, a, c) {
      const pairs = int(a.pairs, 0, MEMORY_PAIRS, 0);
      const result = ['win', 'lose', 'draw'].includes(a.result) ? a.result : 'draw';
      s.stats.memoryGames++;
      s.stats.pairsFound += pairs;
      if (result === 'win') s.stats.memoryWins++;
      cheer(s, 8, c);
      const px = s.pet.playXp.date === c.today ? s.pet.playXp : (s.pet.playXp = { date: c.today, xp: 0 });
      const xp = Math.max(0, Math.min(30 - px.xp, 2 + pairs + (result === 'win' ? 4 : 0)));
      px.xp += xp;
      addXp(s, xp);
      let treats = [];
      if (result === 'win' && s.pet.lastMemoryPrize !== c.today) {
        s.pet.lastMemoryPrize = c.today;
        treats = giveTreats(s, 1);
      }
      c.fx.push({ type: 'memory', pairs, result, xp, treats });
    },
    'pet/feed'(s, a, c) {
      const t = a.treat;
      if (!Game.TREATS[t]) return;
      if (!(s.pet.treats[t] > 0)) { c.fx.push({ type: 'no-treat', treat: t }); return; }
      s.pet.treats[t]--;
      s.stats.feeds++;
      const favorite = Game.PETS[s.settings.activePet].favorite === t;
      cheer(s, favorite ? 20 : 10, c);
      addXp(s, favorite ? 8 : 5);
      c.fx.push({ type: 'fed', treat: t, favorite });
    },
    /** Pick one of the three prizes for a trophy you've won. */
    'prize/pick'(s, a, c) {
      const i = s.prizes.findIndex((p) => p.id === a.id);
      if (i < 0) return;
      const p = s.prizes[i];
      let r = p.options[Math.floor(Number(a.index))];
      if (!validPrize(r)) return;
      if (hasPrize(s, r)) r = ['snack', s.unlocked.treats[0] || 'cookie', 5];
      s.prizes.splice(i, 1);
      givePrize(s, r);
      s.prizesWon[p.id] = r;
      const ach = ACH_BY_ID.get(p.id);
      c.fx.push({ type: 'prize', id: p.id, name: ach ? ach.name : '', reward: r, rewardName: Game.rewardName(r) });
    },
    'pet/wear'(s, a) {
      const pet = Game.PETS[a.pet] ? a.pet : s.settings.activePet;
      const slot = Game.SLOTS[a.slot] ? a.slot : null;
      if (!slot) return;
      const fit = s.pet.outfits[pet] || (s.pet.outfits[pet] = { head: null, face: null, neck: null });
      if (!a.item) { fit[slot] = null; return; }
      const o = Game.OUTFITS[a.item];
      if (o && o.slot === slot && s.unlocked.outfits.includes(a.item)) fit[slot] = a.item;
    },

    'settings/update'(s, a) {
      const p = isObj(a.patch) ? a.patch : {};
      const st = s.settings;
      for (const k of ['showPet', 'showTodoWidget', 'todoOnTop', 'showDeadlineWidget', 'deadlineOnTop', 'startAtLogin', 'use24h', 'onboarded', 'sidebarCollapsed', 'showTimer', 'studyMode', 'studyCall', 'studyRing']) if (k in p) st[k] = !!p[k];
      if (isObj(p.callSounds)) st.callSounds = cleanCallSounds(Object.assign({}, st.callSounds, p.callSounds));
      if ('callScene' in p && CALL_SCENES.includes(p.callScene)) st.callScene = p.callScene;
      if ('callWall' in p && (p.callWall === '' || CALL_WALLS.includes(p.callWall))) st.callWall = p.callWall;
      if ('studyProp' in p && STUDY_PROPS.includes(p.studyProp)) st.studyProp = p.studyProp;
      if ('mode' in p && MODES.includes(p.mode)) st.mode = p.mode;
      if ('userName' in p) st.userName = str(p.userName, 30);
      if ('homeTipsDone' in p) st.homeTipsDone = !!p.homeTipsDone;
      if ('birthday' in p) {
        const m = /^(\d{2})-(\d{2})$/.exec(String(p.birthday || ''));
        st.birthday = m && Number(m[1]) >= 1 && Number(m[1]) <= 12 && Number(m[2]) >= 1 && Number(m[2]) <= 31 ? p.birthday : '';
      }
      if ('seat' in p && s.unlocked.seats.includes(p.seat)) st.seat = p.seat;
      if ('toy' in p && s.unlocked.toys.includes(p.toy)) st.toy = p.toy;
      if ('holidayRegion' in p && (p.holidayRegion === 'none' || Plan.HOLIDAY_REGIONS[p.holidayRegion])) st.holidayRegion = p.holidayRegion;
      if ('holidayState' in p && (p.holidayState === '' || Plan.MY_STATES[p.holidayState])) st.holidayState = p.holidayState;
      if ('weekend' in p && Plan.WEEKENDS[p.weekend]) st.weekend = p.weekend;
      if ('exam' in p) { const e = cleanExam(p.exam); if (e) st.exam = e; }
      if ('deadlineMode' in p) st.deadlineMode = p.deadlineMode === 'todos' ? 'todos' : 'deadlines';
      if ('petSize' in p) st.petSize = int(p.petSize, 2, 6, 4);
      if ('weekStartsOn' in p) st.weekStartsOn = Number(p.weekStartsOn) === 0 ? 0 : 1;
      if ('theme' in p && s.unlocked.themes.includes(p.theme)) st.theme = p.theme;
      if ('hotkey' in p && HOTKEYS.includes(p.hotkey)) st.hotkey = p.hotkey;
      if ('reminderLead' in p && LEADS.includes(Number(p.reminderLead))) st.reminderLead = Number(p.reminderLead);
      if (isObj(p.focus)) {
        const f = p.focus;
        if ('work' in f) st.focus.work = int(f.work, 1, 120, 25);
        if ('short' in f) st.focus.short = int(f.short, 1, 30, 5);
        if ('long' in f) st.focus.long = int(f.long, 1, 60, 15);
        if ('longEvery' in f) st.focus.longEvery = int(f.longEvery, 2, 8, 4);
      }
      if (isObj(p.nudges)) {
        const n = p.nudges;
        if ('enabled' in n) st.nudges.enabled = !!n.enabled;
        if (Plan.isTime(n.quietStart)) st.nudges.quietStart = n.quietStart;
        if (Plan.isTime(n.quietEnd)) st.nudges.quietEnd = n.quietEnd;
      }
      if ('recapSeen' in p && Plan.isKey(p.recapSeen)) st.recapSeen = p.recapSeen;
      // "No thanks" to extra backups. Turning them on or off goes through the desktop app (it keeps the folder and password).
      if (p.saferBackups === false && st.saferBackups !== true) st.saferBackups = false;
      if (isObj(p.meals)) {
        if ('enabled' in p.meals) st.meals.enabled = !!p.meals.enabled;
        for (const m of MEALS) if (Plan.isTime(p.meals[m])) st.meals[m] = p.meals[m];
      }
      if (isObj(p.water)) for (const k of Object.keys(WATER)) if (k in p.water) st.water[k] = int(p.water[k], WATER_LIMITS[k][0], WATER_LIMITS[k][1], st.water[k]);
      if ('timerSize' in p) st.timerSize = isObj(p.timerSize) ? { w: int(p.timerSize.w, TIMER_MIN.w, TIMER_MAX.w, 268), h: int(p.timerSize.h, TIMER_MIN.h, TIMER_MAX.h, 190) } : null;
      for (const k of ['petPos', 'todoPos', 'deadlinePos', 'timerPos']) {
        if (k in p) st[k] = isObj(p[k]) ? { x: int(p[k].x, -20000, 20000, 0), y: int(p[k].y, -20000, 20000, 0) } : null;
      }
    },

    // A focus session can have a subject (a study session from your calendar): its time grows that subject's plant.
    // The subject stays for the rounds after it, until you stop.
    'focus/start'(s, a, c) {
      const mins = s.settings.focus.work;
      const tagId = 'tagId' in a ? (a.tagId && s.tags.some((t) => t.id === a.tagId) ? a.tagId : null) : s.focus.tagId || null;
      s.focus = { phase: 'work', endsAt: c.nowMs + mins * 60000, remaining: null, paused: false, round: s.focus.round || 0, minutes: mins };
      if (tagId) s.focus.tagId = tagId;
      c.fx.push({ type: 'focus', phase: 'work', minutes: mins });
    },
    'focus/pause'(s, a, c) {
      if (s.focus.phase === 'idle' || s.focus.paused) return;
      s.focus.remaining = Math.max(0, s.focus.endsAt - c.nowMs);
      s.focus.endsAt = null;
      s.focus.paused = true;
    },
    'focus/resume'(s, a, c) {
      if (!s.focus.paused) return;
      s.focus.endsAt = c.nowMs + (s.focus.remaining || 0);
      s.focus.remaining = null;
      s.focus.paused = false;
    },
    'focus/stop'(s) {
      s.focus = { phase: 'idle', endsAt: null, remaining: null, paused: false, round: 0 };
    },
    'focus/skip'(s, a, c) {
      if (s.focus.phase === 'work') startBreak(s, c);
      else if (s.focus.phase !== 'idle') s.focus = Object.assign({ phase: 'idle', endsAt: null, remaining: null, paused: false, round: s.focus.round }, s.focus.tagId ? { tagId: s.focus.tagId } : {});
    },
    'focus/tick'(s, a, c) {
      const f = s.focus;
      if (f.phase === 'idle' || f.paused || !f.endsAt || c.nowMs < f.endsAt - 500) return;
      if (f.phase === 'work') {
        const m = f.minutes || s.settings.focus.work;
        s.stats.focusSessions++;
        s.stats.focusMinutes += m;
        dayStat(s, c.today).focus += m;
        addXp(s, 15);
        cheer(s, 5, c);
        f.round = (f.round || 0) + 1;
        const treats = giveTreats(s, 1);
        if (f.tagId) grow(s, f.tagId, 'focus', 'Focus session', c, m);
        startBreak(s, c);
        c.fx.push({ type: 'focus-done', minutes: m, treats, breakMinutes: s.focus.minutes, phase: s.focus.phase });
      } else {
        s.focus = { phase: 'idle', endsAt: null, remaining: null, paused: false, round: f.round };
        if (f.tagId) s.focus.tagId = f.tagId;
        c.fx.push({ type: 'break-done' });
      }
    },

    'quickadd'(s, a, c) {
      const p = Plan.parseQuickAdd(a.text, c.now);
      if (!p.title || p.title === 'Untitled') return;
      // Typed into the deadlines widget: always a deadline, due in a week if the text didn't say when.
      if (a.as === 'deadline') {
        p.kind = 'deadline';
        if (!p.dated && !p.time) p.date = Plan.addDays(c.today, 7);
        p.repeat = null;
      }
      const tag = p.tag ? addTag(s, p.tag) : null;
      const tagId = tag ? tag.id : null;
      if (p.kind === 'event') {
        addEvent(s, { title: p.title, date: p.date, start: p.time, end: p.end, allDay: p.allDay, repeat: p.repeat || { type: 'none' }, tagId, remind: true, lead: EVENT_LEAD }, c);
      } else if (p.kind === 'deadline') {
        H['deadline/add'](s, { deadline: { title: p.title, date: p.date, time: p.time, priority: p.priority, tagId } }, c);
      } else {
        H['todo/add'](s, { todo: { text: p.title, date: p.date, time: p.time, priority: p.priority, tagId } }, c);
      }
      s.stats.quickAdds++;
      c.fx.push({ type: 'added', kind: p.kind, title: p.title, date: p.date, time: p.time, repeat: p.repeat });
    },

    // Calendars connected by link. The main process downloads them and sends the events here.
    'feed/add'(s, a, c) {
      const url = feedUrl(a.url);
      if (!url || s.feeds.length >= MAX_FEEDS || s.feeds.some((f) => f.url === url)) return;
      const f = { id: uid(), url, name: str(a.name, 60) || feedHost(url), tagId: null, lastSync: null, error: null, count: 0 };
      s.feeds.push(f);
      if (Array.isArray(a.events)) applyFeed(s, f, a.events, c);
      s.stats.imports++;
      c.fx.push({ type: 'feed-added', id: f.id, name: f.name, count: f.count });
    },
    'feed/update'(s, a) {
      const f = byId(s.feeds, a.id);
      if (!f) return;
      if ('name' in a && str(a.name, 60)) f.name = str(a.name, 60);
      if ('tagId' in a) {
        f.tagId = a.tagId && s.tags.some((t) => t.id === a.tagId) ? a.tagId : null;
        s.events.forEach((e) => { if (e.feedId === f.id) e.tagId = f.tagId; });
      }
    },
    'feed/remove'(s, a) {
      s.feeds = s.feeds.filter((f) => f.id !== a.id);
      s.events = s.events.filter((e) => e.feedId !== a.id);
    },
    'system/holidays'(s, a, c) {
      if (a.error) { s.holidays.error = str(a.error, 160); return; } // try again on the next sync
      s.holidays = cleanHolidays({ region: a.region, days: a.days, at: c.nowMs, error: '' });
    },

    // Google Calendar. Signing in and out happens in the main process, which then reports here.
    'google/update'(s, a) {
      if (!('tagId' in a)) return;
      const g = s.google;
      g.tagId = a.tagId && s.tags.some((t) => t.id === a.tagId) ? a.tagId : null;
      s.events.forEach((e) => { if (e.source === 'google') e.tagId = g.tagId; });
    },
    'system/gcal-connected'(s, a) {
      Object.assign(s.google, { connected: true, error: '', needsSignin: false, syncToken: '', fullAt: 0 });
      if ('remember' in a) s.google.remember = a.remember !== false;
      if ('calendar' in a) s.google.calendar = str(a.calendar, 120);
    },
    'system/gcal-remember'(s, a) {
      s.google.remember = !!a.on;
    },
    'system/gcal-pulled'(s, a, c) {
      const g = s.google;
      if (!g.connected) return;
      // Signed in again with a different Google account: the old account's events leave, events made here stay.
      if (a.full && a.calendar && g.calendar && str(a.calendar, 120) !== g.calendar) GCal.unlinkAll(s);
      if (a.calendar) g.calendar = str(a.calendar, 120);
      if (typeof a.syncToken === 'string') g.syncToken = a.syncToken.slice(0, 2000);
      if (a.full && a.complete) g.fullAt = c.nowMs;
      GCal.applyPull(s, a, c, { uid, clean: cleanEvent }); // may ask for a fresh full pull next time
    },
    'system/gcal-pushed'(s, a) {
      if (s.google.connected) GCal.applyPushed(s, a.results);
    },
    'system/gcal-status'(s, a, c) {
      const g = s.google;
      if (!g.connected) return;
      g.error = str(a.error, 200);
      g.needsSignin = !!a.signin;
      if (!a.error) g.lastSync = c.nowMs;
    },
    'system/gcal-disconnected'(s) {
      GCal.unlinkAll(s);
      s.google = cleanGoogle({ tagId: s.google.tagId, remember: s.google.remember }, s.tags);
    },

    'system/feed-synced'(s, a, c) {
      const f = byId(s.feeds, a.id);
      if (!f) return;
      if (a.error) { f.error = str(a.error, 160); f.lastTry = c.nowMs; return; }
      if (Array.isArray(a.events)) applyFeed(s, f, a.events, c);
    },

    'import/ics'(s, a, c) {
      const list = Array.isArray(a.events) ? a.events : [];
      const oldest = Plan.addDays(c.today, -14);
      let added = 0;
      let skipped = 0;
      for (const raw of list.slice(0, 5000)) {
        const repeating = raw && raw.repeat && raw.repeat.type && raw.repeat.type !== 'none';
        const relevant = raw && (repeating ? !raw.repeat.until || raw.repeat.until >= c.today : raw.date >= oldest);
        if (!relevant) { skipped++; continue; }
        if (raw.uid) s.events = s.events.filter((e) => e.uid !== raw.uid);
        if (addEvent(s, Object.assign({}, raw, { source: 'ics', remind: true }), c)) added++;
        else skipped++;
      }
      s.stats.imports++;
      c.fx.push({ type: 'imported', count: added, skipped, fileName: str(a.fileName, 80) });
    },

    // A new term: this term's flowers are pressed into a bouquet for the Trophy Shelf, and every subject starts again
    // as a seed (the same kind of flower as before). Nothing to press yet? Then there's nothing to start.
    'garden/new-term'(s, a, c) {
      const g = s.garden;
      const flowers = s.tags.map((t) => ({ t, p: g.plants[t.id] })).filter(({ p }) => p && gardenPoints(p) > 0)
        .map(({ t, p }) => ({ name: t.name, color: t.color, kind: p.kind, stage: gardenStage(gardenPoints(p)), todos: p.todos, deadlines: p.deadlines, focus: p.focus }));
      if (!flowers.length) return;
      const name = str(a.name, BOUQUET_NAME_MAX) || `Season ${g.term}`;
      const bouquet = { id: uid(), name, from: g.since, to: c.today, flowers: flowers.slice(0, 40) };
      g.bouquets = g.bouquets.concat(bouquet).slice(-MAX_BOUQUETS);
      for (const id of Object.keys(g.plants)) g.plants[id] = Object.assign(cleanPlant(null), { kind: g.plants[id].kind });
      g.term += 1;
      g.since = c.today;
      c.fx.push({ type: 'new-term', name, flowers: bouquet.flowers.length });
    },

    'system/fired'(s, a, c) {
      s.fired[String(a.key)] = c.today;
      const cutoff = Plan.addDays(c.today, -2);
      for (const k of Object.keys(s.fired)) if (s.fired[k] < cutoff) delete s.fired[k];
    },
    'system/greeted'(s, a, c) { s.greeted = c.today; },
    'system/safer-backups'(s, a) { s.settings.saferBackups = a.on === true || a.on === false ? a.on : null; },
  };

  function startBreak(s, c) {
    const f = s.settings.focus;
    const round = s.focus.round || 0;
    const long = round > 0 && round % f.longEvery === 0;
    const mins = long ? f.long : f.short;
    const tagId = s.focus.tagId;
    s.focus = { phase: long ? 'long' : 'short', endsAt: c.nowMs + mins * 60000, remaining: null, paused: false, round, minutes: mins };
    if (tagId) s.focus.tagId = tagId;
  }

  function checkAchievements(s, fx, nowMs) {
    for (const a of Game.ACHIEVEMENTS) {
      if (s.achievements[a.id]) continue;
      let v = 0;
      try { v = a.value(s) || 0; } catch (e) { v = 0; }
      if (v < a.goal) continue;
      s.achievements[a.id] = nowMs;
      // The prize is a surprise: three to choose from, picked with 'prize/pick'.
      const avoid = new Set([].concat(...s.prizes.map((p) => p.options.map(prizeKey))));
      s.prizes.push({ id: a.id, options: fillPrizes(s, a, [], avoid) });
      fx.push({ type: 'achievement', id: a.id, name: a.name, pick: true });
    }
  }

  function reduce(prev, action, nowMs = Date.now()) {
    const handler = action && Object.prototype.hasOwnProperty.call(H, action.type) ? H[action.type] : null;
    if (!handler) return { state: prev, effects: [], changed: false };
    const s = structuredClone(prev);
    const now = new Date(nowMs);
    const c = { now, nowMs, today: Plan.dateKey(now), fx: [] };
    const levelBefore = Game.levelFromXp(s.pet.xp);
    handler(s, action, c);
    checkTop3(s, c);
    const levelAfter = Game.levelFromXp(s.pet.xp);
    if (levelAfter > levelBefore) c.fx.push({ type: 'levelup', level: levelAfter });
    for (let l = levelBefore + 1; l <= levelAfter; l++) {
      // A friend level unlocks a mystery box to open; the others bring a gift straight away.
      const kind = Game.mysteryAt(l, Game.PET_ORDER.length - Game.START_PETS - Game.friendsBy(l - 1));
      if (kind === 'friend') {
        c.fx.push({ type: 'box', level: l });
      } else if (kind === 'gift') {
        const reward = mysteryGift(s);
        c.fx.push({ type: 'gift', level: l, reward, rewardName: Game.rewardName(reward) });
      }
    }
    checkAchievements(s, c.fx, nowMs);
    refreshPrizes(s);
    return { state: s, effects: c.fx, changed: true };
  }

  // ---------- read helpers for the windows ----------
  /**
   * A week at a glance, from its first day: what you finished, focus time, habit ticks, how you felt and your notes.
   * Per-day counts are kept for about four months, so older weeks show what's left.
   */
  function weekRecap(s, start) {
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => Plan.addDays(start, i));
    const end = days[6];
    const daily = days.map((k) => s.stats.daily[k] || {});
    const sum = (f) => daily.reduce((n, d) => n + (Number(d[f]) || 0), 0);
    const inWeek = (ms) => { if (!ms) return false; const k = Plan.dateKey(new Date(ms)); return k >= start && k <= end; };
    const moods = {};
    for (const k of days) for (const m of s.moods[k] || []) moods[m] = (moods[m] || 0) + 1;
    const notes = days.filter((k) => s.journal[k]).map((k) => ({ date: k, text: s.journal[k] }));
    let best = null;
    days.forEach((k, i) => { const n = Number(daily[i].todos) || 0; if (n > 0 && (!best || n > best.todos)) best = { date: k, todos: n }; });
    const r = {
      start, end, todos: sum('todos'), focus: sum('focus'), habits: sum('habits'),
      deadlines: s.deadlines.filter((d) => d.done && inWeek(d.doneAt)).length,
      moods: Object.entries(moods).sort((a, b) => b[1] - a[1]),
      moodDays: days.filter((k) => (s.moods[k] || []).length).length,
      notes, best,
    };
    r.active = r.todos + r.focus + r.habits + r.deadlines + r.moodDays + notes.length > 0;
    return r;
  }
  /** How many minutes before an event the pet reminds you: its own choice, or the Reminders setting. */
  function eventLead(s, ev) {
    return ev && ev.lead != null && LEADS.includes(ev.lead) ? ev.lead : s.settings.reminderLead;
  }
  function tagOf(s, id) { return id ? s.tags.find((t) => t.id === id) || null : null; }
  function todosFor(s, date, today) {
    return s.todos
      .filter((t) => t.date === date || (date === today && !t.done && t.date && t.date < today))
      .sort((a, b) => (a.done - b.done) || (PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority)) || ((a.time || '99') < (b.time || '99') ? -1 : 1));
  }
  /** Today's top 3, as [{ kind, id, item }]. Empty on a new day until you pick. */
  function top3For(s, today) {
    if (!s.top3 || s.top3.date !== today) return [];
    return s.top3.items.map((p) => ({ kind: p.kind, id: p.id, item: itemOf(s, p.kind, p.id) })).filter((p) => p.item);
  }
  function upcomingDeadlines(s, today, days = 14) {
    const until = Plan.addDays(today, days);
    return s.deadlines
      .filter((d) => !d.done && d.date <= until)
      .sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
  }
  function activeOutfit(s, pet) {
    const fit = (s.pet.outfits || {})[pet || s.settings.activePet] || {};
    return { head: fit.head || null, face: fit.face || null, neck: fit.neck || null };
  }

  /** The study call's sound mixer: on/off for the music and each sound, and a volume from 0 to 100. */
  function cleanCallSounds(v) {
    const c = isObj(v) ? v : {};
    const out = { on: 'on' in c ? !!c.on : true, volume: int(c.volume, 0, 100, CALL_SOUNDS.volume) };
    for (const k of CALL_SOUND_KINDS) out[k] = k in c ? !!c[k] : true;
    return out;
  }

  /**
   * The flower bed, one plant per subject in your subjects' order:
   * [{ tag, plant, points, stage (0 to 5), stageId, stageName, next: { stageName, need } | null }]
   */
  function gardenPlants(s) {
    const plants = (s.garden && s.garden.plants) || {};
    return s.tags.map((tag, i) => {
      const plant = plants[tag.id] || Object.assign(cleanPlant(null), { kind: FLOWER_KINDS[i % FLOWER_KINDS.length] });
      const points = gardenPoints(plant);
      const stage = gardenStage(points);
      const up = stage + 1 < GARDEN_STAGES.length ? stage + 1 : null;
      return {
        tag, plant, points, stage, stageId: GARDEN_STAGES[stage], stageName: GARDEN_STAGE_NAME[GARDEN_STAGES[stage]],
        next: up == null ? null : { stageName: GARDEN_STAGE_NAME[GARDEN_STAGES[up]], need: GARDEN_AT[up] - points, from: GARDEN_AT[stage], to: GARDEN_AT[up] },
      };
    });
  }

  /**
   * Study mode: your companion studies with you ('laptop' or 'book') on the desktop and by the focus timer.
   * It has its own switch and counts no focus time. Returns '' when it's off.
   */
  function studyingWith(s) {
    return s.settings.studyMode ? s.settings.studyProp : '';
  }

  return {
    TAG_COLORS, HOTKEYS, LEADS, EVENT_LEAD, eventLead, NUDGES, NUDGE_EVERY, MAX_NUDGES, MEALS, MEAL_TIMES, MEAL_LABEL, JOURNAL_MAX, WATER, WATER_LIMITS, WATER_LOGS, WATER_XP, HABIT_XP, MEMORY_PAIRS, mlText, waterOn, waterHabit, isWaterHabit, NUDGE_LABEL_MAX, STUDY_PROPS, CALL_SOUNDS, CALL_SOUND_KINDS, CALL_SCENES, CALL_WALLS, studyingWith, BLASTER_WAVES, BLASTER_LEVELS, BLASTER_TOP, blasterTimes, TIMER_MIN, TIMER_MAX, MODES, MAX_FEEDS, uid, feedUrl, feedHost,
    TOP3_MAX, MAX_STEPS, STEP_MAX, top3For, EXAM_DAYS,
    GARDEN_STAGES, GARDEN_STAGE_NAME, GARDEN_AT, GARDEN_POINTS, GARDEN_FOCUS, FLOWER_KINDS, MAX_BOUQUETS, BOUQUET_NAME_MAX, gardenPoints, gardenStage, gardenPlants,
    defaultState, normalize, reduce, petsAllowed, canWear, freeSpots, boxesReady,
    tagOf, todosFor, upcomingDeadlines, activeOutfit, weekRecap,
  };
});
