/*
 * Dates, repeating events, quick-add parsing and .ics import.
 * Shared by the main process (require) and the windows (<script>, as window.LCPlan).
 */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else root.LCPlan = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ---------- dates ("YYYY-MM-DD" keys in local time) ----------

  function dateKey(d) {
    const x = d instanceof Date ? d : new Date(d);
    return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  }
  function parseKey(key) {
    const [y, m, d] = String(key).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function isKey(key) {
    return typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && !isNaN(parseKey(key));
  }
  function isTime(t) {
    return typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  }
  function addDays(key, n) {
    const d = parseKey(key);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }
  function daysBetween(a, b) {
    return Math.round((parseKey(b) - parseKey(a)) / 86400000);
  }
  function weekday(key) {
    return parseKey(key).getDay();
  }
  function startOfWeek(key, weekStartsOn = 1) {
    const diff = (weekday(key) - weekStartsOn + 7) % 7;
    return addDays(key, -diff);
  }
  /**
   * The week whose recap is ready (its first day): the latest week that's over by Sunday, or today if it's Sunday.
   * With weeks from Monday, that's this week on a Sunday and last week on any other day.
   */
  function recapWeek(key, weekStartsOn = 1) {
    const sunday = addDays(key, -weekday(key));
    return addDays(startOfWeek(addDays(sunday, 1), weekStartsOn), -7);
  }
  function toMinutes(t) {
    if (!t) return null;
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  }
  function fromMinutes(min) {
    const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }
  function atTime(key, t) {
    const d = parseKey(key);
    const m = toMinutes(t) || 0;
    d.setHours(Math.floor(m / 60), m % 60, 0, 0);
    return d.getTime();
  }
  function nowTime(d) {
    const x = d instanceof Date ? d : new Date(d);
    return `${pad(x.getHours())}:${pad(x.getMinutes())}`;
  }

  function formatTime(t, use24) {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    if (use24) return `${pad(h)}:${pad(m)}`;
    const ap = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return m ? `${h12}:${pad(m)} ${ap}` : `${h12} ${ap}`;
  }
  function formatDate(key, opts = {}) {
    const d = parseKey(key);
    const wd = opts.long ? DAY_LONG[d.getDay()] : DAY_SHORT[d.getDay()];
    return `${opts.weekday === false ? '' : wd + ' '}${d.getDate()} ${MONTH_SHORT[d.getMonth()]}${opts.year ? ' ' + d.getFullYear() : ''}`;
  }
  function relativeDay(key, today) {
    const n = daysBetween(today, key);
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    if (n > 1 && n < 7) return DAY_LONG[weekday(key)];
    if (n >= 7) return `in ${n} days`;
    return `${-n} days ago`;
  }
  /** "due tomorrow", "due in 3 days", "due today at 5 PM", "2 days late" */
  function countdown(item, nowMs, use24) {
    const now = new Date(nowMs);
    const today = dateKey(now);
    const n = daysBetween(today, item.date);
    const at = item.time ? ` at ${formatTime(item.time, use24)}` : '';
    if (n < 0) return n === -1 ? '1 day late' : `${-n} days late`;
    if (n === 0) {
      if (item.time) {
        const mins = Math.round((atTime(item.date, item.time) - nowMs) / 60000);
        if (mins < 0) return 'overdue';
        if (mins < 60) return `due in ${mins} min`;
        if (mins < 180) return `due in ${Math.round(mins / 60)} h`;
      }
      return `due today${at}`;
    }
    if (n === 1) return `due tomorrow${at}`;
    return `due in ${n} days`;
  }

  // ---------- repeating events ----------
  // event.repeat = { type: 'none'|'daily'|'weekdays'|'weekly'|'monthly', days: [0-6], until: key|null }

  function occursOn(ev, key) {
    if (!ev || !isKey(ev.date)) return false;
    if (Array.isArray(ev.exceptions) && ev.exceptions.includes(key)) return false;
    const r = ev.repeat || { type: 'none' };
    if (!r.type || r.type === 'none') return ev.date === key;
    if (key < ev.date) return false;
    if (r.until && key > r.until) return false;
    const wd = weekday(key);
    switch (r.type) {
      case 'daily': return true;
      case 'weekdays': return wd >= 1 && wd <= 5;
      case 'weekly': {
        const days = Array.isArray(r.days) && r.days.length ? r.days : [weekday(ev.date)];
        return days.includes(wd);
      }
      case 'monthly': return parseKey(key).getDate() === parseKey(ev.date).getDate();
      default: return false;
    }
  }
  function eventsOn(events, key) {
    return (events || [])
      .filter((e) => occursOn(e, key))
      .map((e) => Object.assign({}, e, { occurrence: key }))
      .sort((a, b) => {
        if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
        return (toMinutes(a.start) || 0) - (toMinutes(b.start) || 0);
      });
  }
  function describeRepeat(r) {
    if (!r || !r.type || r.type === 'none') return '';
    if (r.type === 'daily') return 'Every day';
    if (r.type === 'weekdays') return 'Every weekday';
    if (r.type === 'monthly') return 'Every month';
    if (r.type === 'weekly') {
      const days = (r.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      return days.length ? 'Every ' + days.map((d) => DAY_SHORT[d]).join(', ') : 'Every week';
    }
    return '';
  }

  // ---------- quick add ----------
  // "essay due fri 5pm #english !high"  -> deadline
  // "team meeting tomorrow 3-4pm"        -> event
  // "maths class every mon and wed 9-11am #maths" -> repeating event
  // "buy milk"                           -> to-do

  const WD_RE = '(?:sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)';
  const MON_RE = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const MONTH_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const WD_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
  const EVENT_WORDS = /\b(meeting|meet|class|lecture|lect|tutorial|tut|lab|seminar|interview|appointment|appt|standup|stand-up|sync|practice|training|session|workshop|webinar|presentation|rehearsal|shift)\b/i;
  const EXAM_WORDS = /\b(exam|test|quiz|midterm|midterms|finals?)\b/i;

  const wdIndex = (w) => WD_KEYS.indexOf(w.slice(0, 3).toLowerCase());
  /** Does this title sound like an exam or test? */
  const isExam = (title) => EXAM_WORDS.test(String(title || ''));

  function to24(h, m, ap) {
    let hh = Number(h);
    const mm = Number(m || 0);
    if (ap) {
      ap = ap.toLowerCase();
      if (hh < 1 || hh > 12) return null;
      if (ap === 'pm' && hh < 12) hh += 12;
      if (ap === 'am' && hh === 12) hh = 0;
    }
    if (hh > 23 || mm > 59) return null;
    return `${pad(hh)}:${pad(mm)}`;
  }
  // "at 5" with no am/pm: 1-7 means afternoon/evening, 8-11 morning, 12 noon.
  const guessHour = (h) => (h >= 1 && h <= 7 ? h + 12 : h);

  function parseQuickAdd(input, nowArg) {
    const now = nowArg instanceof Date ? nowArg : new Date(nowArg == null ? Date.now() : nowArg);
    const today = dateKey(now);
    let t = ` ${String(input || '').replace(/\s+/g, ' ').trim()} `;
    const out = { kind: 'todo', title: '', date: null, time: null, end: null, allDay: false, priority: 'normal', tag: null, repeat: null };
    let tonight = false;

    const cut = (re, fn) => {
      const m = t.match(re);
      if (!m) return false;
      if (fn(m) === false) return false;
      t = t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length);
      return true;
    };

    // #tag and !priority
    cut(/\s#([^\s#]+)(?=\s)/u, (m) => { out.tag = m[1]; });
    cut(/\s(!!!?|!|!high|!urgent|!important)(?=\s)/i, () => { out.priority = 'high'; });
    cut(/\s!low(?=\s)/i, () => { out.priority = 'low'; });

    // repeats
    cut(/\s(?:every\s*day|daily)(?=\s)/i, () => { out.repeat = { type: 'daily' }; }) ||
      cut(/\s(?:every\s+weekday|on\s+weekdays|weekdays)(?=\s)/i, () => { out.repeat = { type: 'weekdays' }; }) ||
      cut(new RegExp(`\\severy\\s+(${WD_RE}(?:\\s*(?:,|and|&|/)\\s*${WD_RE})*)(?=\\s)`, 'i'), (m) => {
        const days = m[1].split(/\s*(?:,|and|&|\/)\s*/i).map(wdIndex).filter((d) => d >= 0);
        out.repeat = { type: 'weekly', days: Array.from(new Set(days)) };
      }) ||
      cut(/\severy\s+week(?=\s)/i, () => { out.repeat = { type: 'weekly', days: [] }; }) ||
      cut(/\s(?:every\s+month|monthly)(?=\s)/i, () => { out.repeat = { type: 'monthly' }; });

    // time range: 3-4pm, 9:30am-11, 14:00-15:30, from 3 to 5
    cut(/\s(from\s+|at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*(?:-|–|to|until|till)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?(?=\s)/i, (m) => {
      const [, from, h1, m1, ap1, h2, m2, ap2] = m;
      if (!ap1 && !ap2 && !m1 && !m2 && !from) return false; // "read 5-10 pages" is not a time
      let a1 = ap1;
      if (!a1 && ap2) {
        const s = Number(h1) % 12;
        const e = Number(h2) % 12;
        a1 = ap2.toLowerCase() === 'pm' && s > e ? 'am' : ap2;
      }
      let start = a1 ? to24(h1, m1, a1) : to24(m1 ? h1 : guessHour(Number(h1)), m1);
      let end = ap2 ? to24(h2, m2, ap2) : to24(m2 ? h2 : guessHour(Number(h2)), m2);
      if (!start || !end) return false;
      if (toMinutes(end) <= toMinutes(start)) end = fromMinutes(Math.min(toMinutes(start) + 60, 24 * 60 - 1));
      out.time = start;
      out.end = end;
    });

    // single time: 5pm, 5:30 pm, 17:00, at 5, noon
    if (!out.time) {
      cut(/\s(?:at\s+|@\s?|by\s+|before\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)(?=\s)/i, (m) => {
        const v = to24(m[1], m[2], m[3]);
        if (!v) return false;
        out.time = v;
      }) ||
        cut(/\s(?:at\s+|@\s?|by\s+)?(\d{1,2}):(\d{2})(?=\s)/, (m) => {
          const v = to24(m[1], m[2]);
          if (!v) return false;
          out.time = v;
        }) ||
        cut(/\s(?:at\s+|@\s?)(\d{1,2})(?=\s)/i, (m) => {
          const v = to24(guessHour(Number(m[1])), 0);
          if (!v) return false;
          out.time = v;
        }) ||
        cut(/\s(?:at\s+|by\s+)?(noon|midday)(?=\s)/i, () => { out.time = '12:00'; }) ||
        cut(/\s(?:at\s+|by\s+)?midnight(?=\s)/i, () => { out.time = '23:59'; });
    }

    // dates
    const setDate = (k) => { if (!out.date) out.date = k; };
    cut(/\s(?:the\s+)?day\s+after\s+tomorrow(?=\s)/i, () => setDate(addDays(today, 2))) ||
      cut(/\s(?:by\s+|on\s+)?(tomorrow|tmrw?|tml|tomorow|tmw)(?=\s)/i, () => setDate(addDays(today, 1))) ||
      cut(/\s(?:by\s+)?tonight(?=\s)/i, () => { setDate(today); tonight = true; }) ||
      cut(/\s(?:by\s+|for\s+)?today(?=\s)/i, () => setDate(today)) ||
      cut(/\snext\s+week(?=\s)/i, () => {
        const diff = (1 - weekday(today) + 7) % 7 || 7;
        setDate(addDays(today, diff));
      }) ||
      cut(/\s(?:this\s+)?weekend(?=\s)/i, () => {
        const wd = weekday(today);
        setDate(wd === 6 || wd === 0 ? today : addDays(today, 6 - wd));
      }) ||
      cut(/\sin\s+(\d+|an?|one|two|three|four|five|six|seven)\s+(days?|weeks?)(?=\s)/i, (m) => {
        const n = NUM_WORDS[m[1].toLowerCase()] || Number(m[1]);
        setDate(addDays(today, /week/i.test(m[2]) ? n * 7 : n));
      }) ||
      cut(new RegExp(`\\s(?:on\\s+|by\\s+|this\\s+)?(next\\s+)?(${WD_RE})(?=\\s)`, 'i'), (m) => {
        const target = wdIndex(m[2]);
        let diff = (target - weekday(today) + 7) % 7;
        if (m[1] && diff === 0) diff = 7;
        setDate(addDays(today, diff));
      }) ||
      cut(new RegExp(`\\s(?:on\\s+|by\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MON_RE})\\.?(?:\\s+(\\d{4}))?(?=\\s)`, 'i'), (m) => {
        const k = monthDay(Number(m[1]), m[2], m[3], today);
        if (!k) return false;
        setDate(k);
      }) ||
      cut(new RegExp(`\\s(?:on\\s+|by\\s+)?(${MON_RE})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?=\\s)`, 'i'), (m) => {
        const k = monthDay(Number(m[2]), m[1], m[3], today);
        if (!k) return false;
        setDate(k);
      }) ||
      cut(/\s(?:on\s+|by\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s)/, (m) => {
        // day first (31/12), like most of the world
        let y = m[3] ? Number(m[3]) : parseKey(today).getFullYear();
        if (y < 100) y += 2000;
        const d = new Date(y, Number(m[2]) - 1, Number(m[1]));
        if (d.getDate() !== Number(m[1])) return false;
        let k = dateKey(d);
        if (!m[3] && daysBetween(today, k) < -1) k = dateKey(new Date(y + 1, Number(m[2]) - 1, Number(m[1])));
        setDate(k);
      });

    // what kind of thing is it?
    if (/\s(due|deadline)(?=\s)/i.test(t)) {
      out.kind = 'deadline';
      t = t.replace(/\s(due|deadline)(?=\s)/gi, ' ');
    } else if (out.repeat || out.end) {
      out.kind = 'event';
    } else if (EXAM_WORDS.test(t)) {
      out.kind = 'deadline';
    } else if (out.time && EVENT_WORDS.test(t)) {
      out.kind = 'event';
    }

    if (tonight && !out.time) out.time = '20:00';

    let title = t.replace(/\s+/g, ' ').trim();
    title = title.replace(/^(?:(?:at|on|by|from|for|in)\s+)+/i, '').replace(/(?:\s+(?:at|on|by|from|for|in|and|,|-))+$/i, '');
    title = title.replace(/[\s,;:-]+$/, '').trim();
    out.title = title || 'Untitled';
    out.dated = !!out.date; // did the text say when?

    if (out.kind === 'event') {
      if (!out.date) out.date = today;
      if (out.time && !out.end) out.end = fromMinutes(toMinutes(out.time) + 60);
      if (!out.time) out.allDay = true;
      if (out.repeat && out.repeat.type === 'weekly' && !out.repeat.days.length) out.repeat.days = [weekday(out.date)];
    } else {
      if (!out.date) out.date = today;
      out.repeat = null;
      out.end = null;
    }
    return out;
  }

  function monthDay(day, monthWord, yearStr, today) {
    const month = MONTH_KEYS.indexOf(monthWord.slice(0, 3).toLowerCase());
    if (month < 0) return null;
    let y = yearStr ? Number(yearStr) : parseKey(today).getFullYear();
    const d = new Date(y, month, day);
    if (d.getMonth() !== month) return null;
    let k = dateKey(d);
    if (!yearStr && daysBetween(today, k) < -1) k = dateKey(new Date(y + 1, month, day));
    return k;
  }

  // ---------- .ics import ----------

  function unescapeIcs(v) {
    return String(v || '').replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  }

  function zonedToDate(y, mo, d, h, mi, tz) {
    const guess = Date.UTC(y, mo, d, h, mi);
    try {
      const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: tz.replace(/^"|"$/g, ''), hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
      });
      const p = {};
      fmt.formatToParts(new Date(guess)).forEach((x) => { p[x.type] = x.value; });
      const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute));
      return new Date(guess - (asUtc - guess));
    } catch (e) {
      // Windows-style zone names ("Singapore Standard Time") are not known here: use local time.
      return new Date(y, mo, d, h, mi);
    }
  }

  function icsDate(value, params) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value || '').trim());
    if (!m) return null;
    const [, y, mo, d, hh, mi, , z] = m;
    if (!hh) return { allDay: true, date: `${y}-${mo}-${d}` };
    let dt;
    if (z) dt = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mi)));
    else if (params && params.TZID) dt = zonedToDate(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mi), params.TZID);
    else dt = new Date(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mi));
    return { allDay: false, date: dateKey(dt), time: nowTime(dt), ms: dt.getTime() };
  }

  function icsDuration(v) {
    const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(String(v || ''));
    if (!m) return null;
    return ((Number(m[1] || 0) * 7 + Number(m[2] || 0)) * 24 + Number(m[3] || 0)) * 60 + Number(m[4] || 0);
  }

  const ICS_DAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

  function icsRepeat(rrule, start) {
    if (!rrule) return { type: 'none' };
    const p = {};
    rrule.split(';').forEach((kv) => { const [k, v] = kv.split('='); if (k) p[k.toUpperCase()] = v || ''; });
    let until = null;
    if (p.UNTIL) { const u = icsDate(p.UNTIL, {}); if (u) until = u.date; }
    const days = (p.BYDAY || '').split(',').map((s) => ICS_DAYS[s.replace(/^[+-]?\d+/, '')]).filter((d) => d !== undefined);
    let r;
    switch (p.FREQ) {
      case 'DAILY': r = { type: 'daily' }; break;
      case 'WEEKLY': {
        const set = new Set(days);
        r = set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d))
          ? { type: 'weekdays' }
          : { type: 'weekly', days: days.length ? days : [weekday(start)] };
        break;
      }
      case 'MONTHLY': r = { type: 'monthly' }; break;
      default: return { type: 'none' };
    }
    if (!until && p.COUNT) {
      const count = Math.max(1, Number(p.COUNT));
      if (r.type === 'daily') until = addDays(start, count - 1);
      else if (r.type === 'weekdays') until = addDays(start, Math.ceil(count / 5) * 7);
      else if (r.type === 'weekly') until = addDays(start, Math.ceil(count / r.days.length) * 7 - 1);
      else if (r.type === 'monthly') { const d = parseKey(start); d.setMonth(d.getMonth() + count - 1); until = dateKey(d); }
    }
    r.until = until;
    return r;
  }

  /** Returns plain event objects (no ids) ready for the planner. */
  function parseICS(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
    const raw = [];
    let cur = null;
    for (const line of lines) {
      if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
      if (line === 'END:VEVENT') { if (cur) raw.push(cur); cur = null; continue; }
      if (!cur) continue;
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const [name, ...paramParts] = line.slice(0, idx).split(';');
      const params = {};
      paramParts.forEach((pp) => { const eq = pp.indexOf('='); if (eq > 0) params[pp.slice(0, eq).toUpperCase()] = pp.slice(eq + 1); });
      const key = name.toUpperCase();
      const value = line.slice(idx + 1);
      if (key === 'EXDATE') (cur.EXDATE = cur.EXDATE || []).push({ value, params });
      else if (!cur[key]) cur[key] = { value, params };
    }

    const events = [];
    const masters = new Map();
    const moved = [];
    for (const ev of raw) {
      // A changed or cancelled single occurrence of a repeating event: handled after the repeating ones.
      if (ev['RECURRENCE-ID']) { moved.push(ev); continue; }
      if (ev.STATUS && /CANCELLED/i.test(ev.STATUS.value)) continue;
      const out = icsEvent(ev);
      if (!out) continue;
      if (out.uid && out.repeat.type !== 'none') masters.set(out.uid, out);
      events.push(out);
    }
    for (const ev of moved) {
      const was = icsDate(ev['RECURRENCE-ID'].value, ev['RECURRENCE-ID'].params);
      const master = ev.UID && masters.get(ev.UID.value);
      if (master && was && !master.exceptions.includes(was.date)) master.exceptions.push(was.date);
      if (ev.STATUS && /CANCELLED/i.test(ev.STATUS.value)) continue;
      const out = icsEvent(ev);
      if (!out) continue;
      out.repeat = { type: 'none' };
      out.override = true;
      events.push(out);
    }
    return events;
  }

  function icsEvent(ev) {
    const s = ev.DTSTART && icsDate(ev.DTSTART.value, ev.DTSTART.params);
    if (!s) return null;
    const out = {
      title: unescapeIcs(ev.SUMMARY && ev.SUMMARY.value) || 'Untitled',
      date: s.date,
      allDay: s.allDay,
      start: s.allDay ? null : s.time,
      end: null,
      location: unescapeIcs(ev.LOCATION && ev.LOCATION.value) || '',
      notes: (unescapeIcs(ev.DESCRIPTION && ev.DESCRIPTION.value) || '').slice(0, 2000),
      uid: ev.UID ? ev.UID.value : null,
      repeat: icsRepeat(ev.RRULE && ev.RRULE.value, s.date),
      exceptions: [],
    };
    if (!s.allDay) {
      let endMin = null;
      const e = ev.DTEND && icsDate(ev.DTEND.value, ev.DTEND.params);
      if (e && !e.allDay) endMin = e.date === s.date ? toMinutes(e.time) : 24 * 60 - 1;
      else if (ev.DURATION) endMin = toMinutes(s.time) + icsDuration(ev.DURATION.value);
      if (endMin == null || endMin <= toMinutes(s.time)) endMin = toMinutes(s.time) + 60;
      out.end = fromMinutes(Math.min(endMin, 24 * 60 - 1));
    }
    for (const ex of ev.EXDATE || []) {
      ex.value.split(',').forEach((v) => { const d = icsDate(v, ex.params); if (d) out.exceptions.push(d.date); });
    }
    return out;
  }

  /** The calendar's own name (X-WR-CALNAME), if it has one. */
  function icsName(text) {
    const m = /^X-WR-CALNAME:(.*)$/m.exec(String(text || '').replace(/\r\n?/g, '\n'));
    return m ? unescapeIcs(m[1]).trim().slice(0, 60) : '';
  }

  // ---------- public holidays ----------
  // Free public-holiday calendars from Google, one per country. No sign-in needed.
  const HOLIDAY_REGIONS = {
    AU: ['Australia', 'australian'], BR: ['Brazil', 'brazilian'], CA: ['Canada', 'canadian'], CN: ['China', 'china'],
    FR: ['France', 'french'], DE: ['Germany', 'german'], HK: ['Hong Kong', 'hong_kong'], IN: ['India', 'indian'],
    ID: ['Indonesia', 'indonesian'], IE: ['Ireland', 'irish'], IT: ['Italy', 'italian'], JP: ['Japan', 'japanese'],
    MY: ['Malaysia', 'malaysia'], MX: ['Mexico', 'mexican'], NL: ['Netherlands', 'dutch'], NZ: ['New Zealand', 'new_zealand'],
    PH: ['Philippines', 'philippines'], SG: ['Singapore', 'singapore'], KR: ['South Korea', 'south_korea'], ES: ['Spain', 'spain'],
    TW: ['Taiwan', 'taiwan'], GB: ['United Kingdom', 'uk'], US: ['United States', 'usa'], VN: ['Vietnam', 'vietnamese'],
  };
  // Malaysia's holidays differ by state. Codes for the states and federal territories.
  const MY_STATES = {
    JHR: 'Johor', KDH: 'Kedah', KTN: 'Kelantan', KUL: 'Kuala Lumpur', LBN: 'Labuan', MLK: 'Melaka',
    NSN: 'Negeri Sembilan', PHG: 'Pahang', PNG: 'Penang', PRK: 'Perak', PLS: 'Perlis', PJY: 'Putrajaya',
    SBH: 'Sabah', SWK: 'Sarawak', SGR: 'Selangor', TRG: 'Terengganu',
  };
  // Your weekend (day numbers, Sunday is 0). Kedah, Kelantan and Terengganu rest on Friday and Saturday.
  const WEEKENDS = { 'sat-sun': [6, 0], 'fri-sat': [5, 6] };
  const FRI_SAT_STATES = ['KDH', 'KTN', 'TRG'];
  function holidayUrl(code) {
    const r = HOLIDAY_REGIONS[code];
    return r ? `https://calendar.google.com/calendar/ical/en.${r[1]}%23holiday%40group.v.calendar.google.com/public/basic.ics` : null;
  }
  /** The country part of a locale like "en-SG", if we have holidays for it. */
  function guessRegion(locale) {
    const m = /[-_]([A-Za-z]{2})\b/.exec(String(locale || ''));
    const code = m ? m[1].toUpperCase() : String(locale || '').toUpperCase();
    return HOLIDAY_REGIONS[code] ? code : '';
  }
  /** Country-wide public holidays from a holiday calendar: { 'YYYY-MM-DD': 'Name' }. Skips observances and state-only days. */
  function parseHolidays(text) {
    const days = {};
    for (const e of parseICS(text)) {
      if (!e.allDay || !/^Public holiday(?! in)/i.test(e.notes || '')) continue;
      days[e.date] = days[e.date] ? `${days[e.date]} · ${e.title}` : e.title;
    }
    return days;
  }

  return {
    DAY_SHORT, DAY_LONG, MONTH_SHORT, HOLIDAY_REGIONS, MY_STATES, WEEKENDS, FRI_SAT_STATES, holidayUrl, guessRegion, parseHolidays,
    pad, dateKey, parseKey, isKey, isTime, addDays, daysBetween, weekday, startOfWeek, recapWeek,
    toMinutes, fromMinutes, atTime, nowTime, formatTime, formatDate, relativeDay, countdown,
    occursOn, eventsOn, describeRepeat,
    parseQuickAdd, parseICS, icsName, icsDate, isExam,
  };
});
