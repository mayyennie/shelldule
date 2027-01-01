/*
 * Days to look forward to: the weekend, public holidays and your own countdown (to exams, a trip, a launch).
 * Singapore's and Malaysia's public holidays are built in, so the countdowns work without downloading
 * anything (the browser version can't read Google's holiday calendars).
 * Shared by the planner (<script>, as window.LCDays) and the tests (require).
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const Plan = isNode ? require('./plan.js') : root.LCPlan;
  const mod = factory(Plan);
  if (isNode) module.exports = mod;
  else root.LCDays = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Plan) {
  'use strict';

  // ---------- built-in public holidays ----------
  // Only dates from the government's own published lists. Add next year's here once they're out.
  // Each row: [date, name, where, mayChange]. where: '*' for everywhere, the states that have it,
  // or '-' and the states that don't. mayChange: the list says the date may still change.
  //
  // Singapore 2027: Ministry of Manpower, "Public holidays for 2027" (18 June 2026).
  //   mom.gov.sg/newsroom/press-releases/2026/0618-public-holidays-for-2027
  // Malaysia 2027: Jadual Hari Kelepasan Am Persekutuan dan Negeri 2027, Bahagian Kabinet, Perlembagaan
  //   dan Perhubungan Antara Kerajaan, Jabatan Perdana Menteri. kabinet.gov.my/storage/2026/08/HKA_2027.pdf
  //   Replacement days off (when a holiday falls on a rest day) aren't in that list, so they aren't here.
  const BUILT_IN = {
    SG: {
      2027: [
        ['2027-01-01', "New Year's Day", '*'],
        ['2027-02-06', 'Chinese New Year', '*'],
        ['2027-02-07', 'Chinese New Year (day 2)', '*'],
        ['2027-02-08', 'Chinese New Year (day in lieu)', '*'],
        ['2027-03-10', 'Hari Raya Puasa', '*'],
        ['2027-03-26', 'Good Friday', '*'],
        ['2027-05-01', 'Labour Day', '*'],
        ['2027-05-17', 'Hari Raya Haji', '*'],
        ['2027-05-20', 'Vesak Day', '*'],
        ['2027-08-09', 'National Day', '*'],
        ['2027-10-28', 'Deepavali', '*'],
        ['2027-12-25', 'Christmas Day', '*'],
      ],
    },
    MY: {
      2027: [
        ['2027-01-01', "New Year's Day", '-JHR KDH KTN PLS TRG'],
        ['2027-01-06', 'Israk Mikraj', 'KDH NSN PLS TRG'],
        ['2027-01-14', "Yang di-Pertuan Besar of Negeri Sembilan's Birthday", 'NSN'],
        ['2027-01-22', 'Thaipusam', 'KUL PJY JHR NSN PRK PNG SGR'],
        ['2027-02-01', 'Federal Territory Day', 'KUL LBN PJY'],
        ['2027-02-06', 'Chinese New Year', '*'],
        ['2027-02-07', 'Chinese New Year (day 2)', '*'],
        ['2027-02-08', 'Awal Ramadan', 'JHR KDH', true],
        ['2027-02-20', 'Independence Declaration Day', 'MLK'],
        ['2027-02-24', 'Nuzul Al-Quran', 'KUL LBN PJY KTN PHG PRK PLS PNG SGR TRG'],
        ['2027-03-04', "Sultan of Terengganu's Coronation Day", 'TRG'],
        ['2027-03-10', 'Hari Raya Puasa', '*', true],
        ['2027-03-11', 'Hari Raya Puasa (day 2)', '*', true],
        ['2027-03-12', 'Hari Raya Puasa (day 3)', 'MLK'],
        ['2027-03-23', "Sultan of Johor's Birthday", 'JHR'],
        ['2027-03-26', 'Good Friday', 'SBH SWK'],
        ['2027-03-30', "Sabah Governor's Birthday", 'SBH'],
        ['2027-04-26', "Sultan of Terengganu's Birthday", 'TRG'],
        ['2027-05-01', 'Labour Day', '*'],
        ['2027-05-16', 'Hari Arafah', 'KTN TRG'],
        ['2027-05-17', 'Hari Raya Qurban', '*', true],
        ['2027-05-17', "Raja of Perlis's Birthday", 'PLS'],
        ['2027-05-18', 'Hari Raya Qurban (day 2)', 'KDH KTN PLS TRG', true],
        ['2027-05-20', 'Wesak Day', '*'],
        ['2027-05-22', 'Hol of Sultan Ahmad Shah', 'PHG'],
        ['2027-05-30', 'Pesta Kaamatan', 'LBN SBH'],
        ['2027-05-31', 'Pesta Kaamatan (day 2)', 'LBN SBH'],
        ['2027-06-01', 'Hari Gawai', 'SWK'],
        ['2027-06-02', 'Hari Gawai (day 2)', 'SWK'],
        ['2027-06-06', 'Awal Muharram', '*'],
        ['2027-06-07', "Agong's Birthday", '*'],
        ['2027-06-20', "Sultan of Kedah's Birthday", 'KDH'],
        ['2027-07-07', 'George Town World Heritage Day', 'PNG'],
        ['2027-07-10', "Penang Governor's Birthday", 'PNG'],
        ['2027-07-11', 'Hol of Sultan Iskandar', 'JHR'],
        ['2027-07-22', 'Sarawak Independence Day', 'SWK'],
        ['2027-07-30', "Sultan of Pahang's Birthday", 'PHG'],
        ['2027-08-15', "Prophet Muhammad's Birthday", '*'],
        ['2027-08-24', "Melaka Governor's Birthday", 'MLK'],
        ['2027-08-31', 'National Day', '*'],
        ['2027-09-16', 'Malaysia Day', '*'],
        ['2027-09-29', "Sultan of Kelantan's Birthday", 'KTN'],
        ['2027-09-30', "Sultan of Kelantan's Birthday (day 2)", 'KTN'],
        ['2027-10-09', "Sarawak Governor's Birthday", 'SWK'],
        ['2027-10-28', 'Deepavali', '-SWK', true],
        ['2027-11-05', "Sultan of Perak's Birthday", 'PRK'],
        ['2027-12-11', "Sultan of Selangor's Birthday", 'SGR'],
        ['2027-12-24', 'Christmas Eve', 'SBH'],
        ['2027-12-25', 'Christmas Day', '*'],
        ['2027-12-26', 'Israk Mikraj', 'KDH NSN PLS TRG'],
      ],
    },
  };
  const SOURCES = { SG: 'the Ministry of Manpower', MY: "the Prime Minister's Department" };
  const ALL_MY = Object.keys(Plan.MY_STATES);
  // With no state picked, Malaysia shows the holidays (nearly) every state has: 14 of the 16 or more.
  const NATIONWIDE = 14;

  /** Which states have this row's holiday. */
  function statesOf(where) {
    if (where === '*') return ALL_MY;
    if (where[0] === '-') { const not = where.slice(1).split(' '); return ALL_MY.filter((s) => !not.includes(s)); }
    return where.split(' ');
  }
  /** Is there a built-in holiday list for this country? */
  const hasBuiltIn = (region) => Object.prototype.hasOwnProperty.call(BUILT_IN, region);

  /**
   * The built-in holidays for a country (and, in Malaysia, a state; '' for the nationwide ones):
   * { years: ['2027'], days: { 'YYYY-MM-DD': 'Name' }, mayChange: { 'YYYY-MM-DD': true } }, or null.
   */
  function builtIn(region, state) {
    if (!hasBuiltIn(region)) return null;
    const st = region === 'MY' && Plan.MY_STATES[state] ? state : '';
    const out = { years: Object.keys(BUILT_IN[region]), days: {}, mayChange: {} };
    for (const rows of Object.values(BUILT_IN[region])) {
      for (const [date, name, where, maybe] of rows) {
        const states = region === 'MY' ? statesOf(where) : null;
        if (states && (st ? !states.includes(st) : states.length < NATIONWIDE)) continue;
        out.days[date] = out.days[date] ? `${out.days[date]} · ${name}` : name;
        if (maybe) out.mayChange[date] = true;
      }
    }
    return out;
  }

  let memo = { key: '', value: null };
  /**
   * Every public holiday we know for your country: the built-in list for the years it covers, and
   * the ones the desktop app downloaded (state.holidays) for the other years. { days, mayChange }
   */
  function holidays(settings, downloaded) {
    const region = settings && settings.holidayRegion;
    const got = downloaded && downloaded.region === region ? downloaded : null;
    const key = `${region}|${settings && settings.holidayState}|${got ? `${got.at}:${Object.keys(got.days).length}` : ''}`;
    if (memo.key === key) return memo.value;
    const out = { days: {}, mayChange: {} };
    if (region && region !== 'none') {
      const b = builtIn(region, settings.holidayState);
      for (const [k, v] of Object.entries(got ? got.days : {})) if (!b || !b.years.includes(k.slice(0, 4))) out.days[k] = v;
      if (b) { Object.assign(out.days, b.days); Object.assign(out.mayChange, b.mayChange); }
    }
    memo = { key, value: out };
    return out;
  }

  // ---------- the weekend ----------
  const weekendDays = (settings) => Plan.WEEKENDS[settings && settings.weekend] || Plan.WEEKENDS['sat-sun'];
  function isWeekend(key, settings) {
    return weekendDays(settings).includes(Plan.weekday(key));
  }
  /** Days off in a row around this day: weekend days and holidays. */
  function daysOffAround(key, settings, days) {
    const off = (k) => isWeekend(k, settings) || !!days[k];
    if (!off(key)) return 0;
    let n = 1;
    for (let k = Plan.addDays(key, -1); off(k) && n < 30; k = Plan.addDays(k, -1)) n++;
    for (let k = Plan.addDays(key, 1); off(k) && n < 30; k = Plan.addDays(k, 1)) n++;
    return n;
  }

  // ---------- exams ----------
  const PAPER_WORDS = /\bpapers?\b/i;
  /** Does this sound like an exam paper? "Biology exam", "Maths paper 2", "Chem quiz" */
  const isPaper = (title) => Plan.isExam(title) || PAPER_WORDS.test(String(title || ''));
  const MAX_EXAM_DAYS = 120;
  /** Your countdown, if you've set one: { name, start, end, papers }. papers: it's exams. */
  function examOf(settings) {
    const e = settings && settings.exam;
    return e && Plan.isKey(e.start) && Plan.isKey(e.end) && e.start <= e.end ? e : null;
  }
  /** The countdown's name: yours, or "Exams" or "Big day". */
  const examName = (e) => (e && e.name) || (e && e.papers ? 'Exams' : 'Big day');
  /**
   * The papers still to come in your exam period, soonest first: deadlines and events that sound like
   * exams. One that's started a while ago today has gone. [{ title, date, time }]
   */
  function papersLeft(state, today, nowMin) {
    const ex = examOf(state.settings);
    if (!ex || !ex.papers) return [];
    const from = today > ex.start ? today : ex.start;
    if (from > ex.end) return [];
    const over = (date, time) => date === today && time && Plan.toMinutes(time) + 120 < nowMin;
    const out = [];
    for (const d of state.deadlines || []) {
      if (!d.done && d.date >= from && d.date <= ex.end && isPaper(d.title) && !over(d.date, d.time)) out.push({ title: d.title, date: d.date, time: d.time || null });
    }
    const evs = (state.events || []).filter((e) => isPaper(e.title));
    if (evs.length) {
      for (let k = from, n = 0; k <= ex.end && n <= MAX_EXAM_DAYS; k = Plan.addDays(k, 1), n++) {
        for (const e of Plan.eventsOn(evs, k)) if (!over(k, e.allDay ? null : e.start)) out.push({ title: e.title, date: k, time: e.allDay ? null : e.start });
      }
    }
    return out.sort((a, b) => (a.date === b.date ? (Plan.toMinutes(a.time) || 0) - (Plan.toMinutes(b.time) || 0) : a.date < b.date ? -1 : 1));
  }

  // ---------- the countdowns ----------
  const inDays = (n) => (n === 1 ? 'tomorrow' : `in ${n} days`);
  const when = (key, today) => {
    const n = Plan.daysBetween(today, key);
    return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 7 ? `on ${Plan.DAY_SHORT[Plan.weekday(key)]}` : `in ${n} days`;
  };
  const firstName = (name) => String(name).split(' · ')[0];

  /** The weekend: { id: 'weekend', text, days, long }. A long weekend counts from its first day off. */
  function weekendChip(today, settings, days) {
    let n = 0;
    while (!isWeekend(Plan.addDays(today, n), settings) && n < 7) n++;
    const long = daysOffAround(Plan.addDays(today, n), settings, days) >= 3;
    if (long) while (n > 0 && days[Plan.addDays(today, n - 1)]) n--;
    const start = Plan.addDays(today, n);
    const word = long ? 'Long weekend' : 'Weekend';
    const text = n === 0 ? `It's the ${word.toLowerCase()}!` : n === 1 ? `${word} tomorrow!` : `${word} in ${n} days`;
    return { id: 'weekend', text, days: n, long, date: start };
  }
  /** The next public holiday, within a year: { id: 'holiday', text, days, date, name, mayChange } */
  function holidayChip(today, h) {
    const next = Object.keys(h.days).filter((k) => k >= today).sort()[0];
    if (!next) return null;
    const n = Plan.daysBetween(today, next);
    if (n > 366) return null;
    const name = firstName(h.days[next]);
    const text = n === 0 ? `${name} today!` : `${name} ${inDays(n)}`;
    return { id: 'holiday', text, days: n, date: next, name: h.days[next], mayChange: !!h.mayChange[next] };
  }
  /** Your countdown: counting down to it, the day it's on (for exams, the next paper), and a word just after. */
  function examChip(state, today, nowMin) {
    const ex = examOf(state.settings);
    if (!ex) return null;
    const name = examName(ex);
    const toStart = Plan.daysBetween(today, ex.start);
    if (toStart > 0) return { id: 'exam', text: `${name} ${inDays(toStart)}`, days: toStart, date: ex.start, phase: 'before' };
    const sinceEnd = Plan.daysBetween(ex.end, today);
    if (sinceEnd > 3) return null;
    if (sinceEnd > 0) return { id: 'exam', text: ex.papers ? `${name} done. Well done!` : `${name} done. Hope it went well!`, days: 0, date: ex.end, phase: 'after' };
    const next = papersLeft(state, today, nowMin)[0];
    if (next) {
      const at = when(next.date, today);
      // The day first, so it still shows when a long title is cut short.
      const text = at === 'today' ? `Good luck today: ${next.title}` : `Next paper ${at}: ${next.title}`;
      return { id: 'exam', text, days: Plan.daysBetween(today, next.date), date: next.date, phase: 'during', paper: next };
    }
    const total = Plan.daysBetween(ex.start, ex.end) + 1;
    const day = Plan.daysBetween(ex.start, today) + 1;
    const text = total > 1 ? `${name}: day ${day} of ${total}` : ex.papers ? `${name} today. Good luck!` : `${name} today!`;
    return { id: 'exam', text, days: 0, date: today, phase: 'during' };
  }
  /**
   * The countdowns for today, in this order: yours (once you've set it), the weekend, the next holiday.
   * nowMin: minutes since midnight, so a paper from this morning drops off.
   */
  function countdowns(state, today, nowMin = 0) {
    const h = holidays(state.settings, state.holidays);
    return [examChip(state, today, nowMin), weekendChip(today, state.settings, h.days), holidayChip(today, h)].filter(Boolean);
  }

  /**
   * Something to be excited about tomorrow: the weekend, a holiday, or a long weekend (three days off or more).
   * { kind: 'weekend' | 'holiday' | 'long', name, date } or null. name and date: the first holiday, if any.
   */
  function eve(today, settings, downloaded) {
    const h = holidays(settings, downloaded);
    if (isWeekend(today, settings) || h.days[today]) return null;
    const tomorrow = Plan.addDays(today, 1);
    const run = daysOffAround(tomorrow, settings, h.days);
    if (!run) return null;
    let hol = '';
    for (let i = 0; i < run && !hol; i++) hol = h.days[Plan.addDays(tomorrow, i)] ? Plan.addDays(tomorrow, i) : '';
    const name = hol ? firstName(h.days[hol]) : '';
    if (run >= 3 && hol) return { kind: 'long', name, date: hol };
    if (h.days[tomorrow]) return { kind: 'holiday', name, date: hol };
    return { kind: 'weekend', name: '', date: tomorrow };
  }
  /** What your companion says on the day before: "Happy Friday, May! Weekend tomorrow!" */
  function eveLine(e, today, you) {
    const to = you ? `, ${you}` : '';
    const tomorrow = Plan.addDays(today, 1);
    if (e.kind === 'long') return e.date === tomorrow ? `${e.name} tomorrow${to}! Long weekend, yay!` : `Long weekend from tomorrow${to}! Yay!`;
    if (e.kind === 'holiday') return `${e.name} tomorrow${to}! Yay!`;
    return Plan.weekday(today) === 5 ? `Happy Friday${to}! Weekend tomorrow!` : `Weekend tomorrow${to}! Yay!`;
  }

  return {
    BUILT_IN, SOURCES, NATIONWIDE, MAX_EXAM_DAYS, hasBuiltIn, builtIn, holidays, isWeekend, daysOffAround,
    isPaper, examOf, examName, papersLeft, weekendChip, holidayChip, examChip, countdowns, eve, eveLine,
  };
});
