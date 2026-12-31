/*
 * Two-way sync with Google Calendar: turning Google events into Shelldule events and back,
 * and merging what changed on each side. No network here: the main process makes the requests
 * and hands the answers to the reducer (actions.js), which calls applyPull / applyPushed.
 *
 * How an event is linked: e.gid is its Google event id. e.updated is when it last changed here,
 * e.gUpdated when Google last changed it (as we last saw it), e.dirty means "changed here, not sent yet",
 * and e.gSnap remembers what Google had, so an edit sends only the parts that changed.
 *
 * Repeating events:
 *  - A repeating event made in Shelldule goes to Google as a repeating event. Google's copies of each day
 *    are folded back into it: a day deleted in Google becomes a skipped day here, a day changed in Google
 *    becomes its own one-off event (e.gSeries points at the repeating one).
 *  - A repeating event made in Google shows here day by day, as one-off events (e.gSeries = Google's series id).
 *    Changing one here changes only that day in Google.
 * Shared by the main process (require) and the windows (<script>, as window.LCGCal).
 */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const Plan = isNode ? require('./plan.js') : root.LCPlan;
  const mod = factory(Plan);
  if (isNode) module.exports = mod;
  else root.LCGCal = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Plan) {
  'use strict';

  const DAY = 86400000;
  const KEEP_DAYS = 30; // how far back Google events are fetched and kept
  const AHEAD_DAYS = 400; // one-off days of a Google repeating event, this far ahead
  const PRUNE_DAYS = 60; // Google events older than this leave Shelldule (they stay in Google)
  const MAX_EVENTS = 5000;
  const MAX_OPS = 50; // changes sent to Google in one go; the rest follow straight after
  const MAX_DELETES = 500;
  const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const GROUPS = ['title', 'when', 'location', 'notes', 'repeat'];

  const clip = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
  const isRepeating = (e) => !!(e && e.repeat && e.repeat.type && e.repeat.type !== 'none');
  const ms = (iso) => { const n = Date.parse(iso || ''); return Number.isFinite(n) ? n : 0; };
  function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(36);
  }

  // ---------- Google → Shelldule ----------

  /** A Google start/end ({ date } or { dateTime }) as a local day and time. */
  function gWhen(t) {
    if (!t) return null;
    if (t.date && Plan.isKey(t.date)) return { date: t.date, time: null, allDay: true };
    if (t.dateTime) {
      const d = new Date(t.dateTime);
      if (isNaN(d)) return null;
      return { date: Plan.dateKey(d), time: Plan.nowTime(d), allDay: false };
    }
    return null;
  }

  /** Google descriptions can hold a little HTML. Keep the words and line breaks. */
  function plainText(html) {
    const ents = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
    return String(html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h\d)>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m, k) => ents[k])
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /**
   * A Google event as Shelldule fields: { title, date, allDay, start, end, location, notes }.
   * null when it shouldn't show: cancelled, declined, or a "working location" marker.
   * An event that runs past midnight shows on its first day, until 23:59.
   */
  function fromGoogle(it) {
    if (!it || it.status === 'cancelled' || it.eventType === 'workingLocation') return null;
    if (Array.isArray(it.attendees) && it.attendees.some((a) => a && a.self && a.responseStatus === 'declined')) return null;
    const s = gWhen(it.start);
    if (!s) return null;
    const out = {
      title: clip(it.summary, 120) || '(No title)',
      date: s.date,
      allDay: s.allDay,
      start: s.allDay ? null : s.time,
      end: null,
      location: clip(it.location, 120),
      notes: plainText(it.description).slice(0, 2000),
    };
    if (!s.allDay) {
      const e = gWhen(it.end);
      const from = Plan.toMinutes(s.time);
      let to = e && !e.allDay ? (e.date === s.date ? Plan.toMinutes(e.time) : 24 * 60 - 1) : null;
      if (to == null || to <= from) to = from + 60;
      out.end = Plan.fromMinutes(Math.min(to, 24 * 60 - 1));
    }
    return out;
  }

  /** Only what the merge needs from a Google event, so big pulls stay small. */
  function slim(it) {
    if (!it || typeof it !== 'object' || !it.id) return null;
    const out = { id: String(it.id), status: it.status || 'confirmed', updated: it.updated || '' };
    for (const k of ['summary', 'location', 'description', 'start', 'end', 'recurringEventId', 'originalStartTime', 'recurrence', 'eventType']) {
      if (it[k] != null) out[k] = it[k];
    }
    const me = Array.isArray(it.attendees) ? it.attendees.find((a) => a && a.self) : null;
    if (me) out.attendees = [{ self: true, responseStatus: me.responseStatus }];
    const own = it.extendedProperties && it.extendedProperties.private && it.extendedProperties.private.shelldule;
    if (own) out.extendedProperties = { private: { shelldule: String(own) } };
    return out;
  }

  /** Every day a Shelldule repeat lands on, from its first day, up to a count. Used to turn COUNT= into an end day. */
  function untilFromCount(repeat, start, count) {
    const probe = { date: start, repeat: Object.assign({}, repeat, { until: null }), exceptions: [] };
    let seen = 0;
    let day = start;
    for (let i = 0; i < 3660; i++, day = Plan.addDays(day, 1)) {
      if (Plan.occursOn(probe, day) && ++seen >= count) return day;
    }
    return day;
  }

  /**
   * A Google repeating event's rule as a Shelldule repeat: { repeat, exceptions }.
   * null when Shelldule can't show it as one (every 2 weeks, the 2nd Tuesday, yearly...).
   */
  function repeatFromGoogle(lines, start) {
    if (!Array.isArray(lines) || !Plan.isKey(start)) return null;
    const rules = lines.filter((l) => /^RRULE:/i.test(l));
    if (rules.length !== 1 || lines.some((l) => /^(RDATE|EXRULE)/i.test(l))) return null;
    const p = {};
    rules[0].slice(6).split(';').forEach((kv) => { const [k, v] = kv.split('='); if (k) p[k.toUpperCase()] = (v || '').toUpperCase(); });
    if (p.INTERVAL && p.INTERVAL !== '1') return null;
    if (['BYSETPOS', 'BYMONTH', 'BYYEARDAY', 'BYWEEKNO', 'BYHOUR', 'BYMINUTE', 'BYSECOND'].some((k) => p[k])) return null;
    const days = p.BYDAY ? p.BYDAY.split(',') : [];
    if (days.some((d) => !WD.includes(d))) return null; // "2TU", "-1FR": a weekday of the month
    const nums = days.map((d) => WD.indexOf(d));
    let repeat;
    if (p.FREQ === 'DAILY' && !days.length) repeat = { type: 'daily' };
    else if ((p.FREQ === 'WEEKLY' || p.FREQ === 'DAILY') && !p.BYMONTHDAY) {
      const set = new Set(nums.length ? nums : [Plan.weekday(start)]);
      repeat = set.size === 5 && [1, 2, 3, 4, 5].every((d) => set.has(d)) ? { type: 'weekdays' } : { type: 'weekly', days: [...set].sort() };
    } else if (p.FREQ === 'MONTHLY' && !days.length && (!p.BYMONTHDAY || Number(p.BYMONTHDAY) === Plan.parseKey(start).getDate())) {
      repeat = { type: 'monthly' };
    } else return null;
    repeat.until = null;
    if (p.UNTIL) {
      const u = Plan.icsDate(p.UNTIL, {});
      if (!u) return null;
      repeat.until = u.date;
    } else if (p.COUNT) {
      repeat.until = untilFromCount(repeat, start, Math.max(1, Number(p.COUNT) || 1));
    }
    const exceptions = [];
    for (const line of lines) {
      const m = /^EXDATE([^:]*):(.*)$/i.exec(line);
      if (!m) continue;
      const params = {};
      m[1].split(';').forEach((pp) => { const eq = pp.indexOf('='); if (eq > 0) params[pp.slice(0, eq).toUpperCase()] = pp.slice(eq + 1); });
      m[2].split(',').forEach((v) => { const d = Plan.icsDate(v.trim(), params); if (d && !exceptions.includes(d.date)) exceptions.push(d.date); });
    }
    return { repeat, exceptions };
  }

  // ---------- Shelldule → Google ----------

  const compact = (key) => key.replace(/-/g, '');
  /** A local day and time as a UTC stamp for RRULE/EXDATE: 20250131T155959Z. */
  function utcStamp(key, time, seconds = 0) {
    const d = Plan.parseKey(key);
    const m = Plan.toMinutes(time) || 0;
    d.setHours(Math.floor(m / 60), m % 60, seconds, 0);
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }

  /** A Shelldule repeat as Google's RRULE and EXDATE lines. */
  function recurrence(e) {
    const r = e.repeat || { type: 'none' };
    let rule;
    if (r.type === 'daily') rule = 'FREQ=DAILY';
    else if (r.type === 'weekdays') rule = 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    else if (r.type === 'weekly') rule = 'FREQ=WEEKLY;BYDAY=' + (r.days && r.days.length ? r.days : [Plan.weekday(e.date)]).map((d) => WD[d]).join(',');
    else if (r.type === 'monthly') rule = 'FREQ=MONTHLY';
    else return [];
    if (r.until) rule += ';UNTIL=' + (e.allDay ? compact(r.until) : utcStamp(r.until, '23:59', 59));
    const lines = ['RRULE:' + rule];
    const ex = (e.exceptions || []).filter(Plan.isKey).sort();
    if (ex.length) lines.push(e.allDay ? 'EXDATE;VALUE=DATE:' + ex.map(compact).join(',') : 'EXDATE:' + ex.map((k) => utcStamp(k, e.start)).join(','));
    return lines;
  }

  /** What Google holds for each part of an event, as short fingerprints. An edit sends only the parts that changed. */
  function snapshot(e) {
    const r = e.repeat || { type: 'none' };
    return {
      title: hash(String(e.title || '')),
      when: hash([e.date, !!e.allDay, e.start || '', e.end || ''].join('|')),
      location: hash(String(e.location || '')),
      notes: hash(String(e.notes || '')),
      repeat: e.gSeries ? '' : hash(JSON.stringify([r.type || 'none', r.days || [], r.until || null, isRepeating(e) ? (e.exceptions || []).slice().sort() : []])),
    };
  }
  /** Which parts differ from what Google last had. All of them when we don't know. */
  function changedParts(e) {
    const now = snapshot(e);
    const was = e.gSnap;
    return GROUPS.filter((k) => !was || was[k] !== now[k]);
  }
  /** Did an edit touch anything Google keeps (not just the subject, reminder or focus timer)? */
  function syncedChange(before, after) {
    const a = snapshot(before);
    const b = snapshot(after);
    return GROUPS.some((k) => a[k] !== b[k]);
  }

  /** A Google event body: all of it, or only the given parts (for a patch). */
  function toGoogle(e, tz, parts) {
    const want = (k) => !parts || parts.includes(k);
    const b = {};
    if (want('title')) b.summary = e.title;
    if (want('location')) b.location = e.location || '';
    if (want('notes')) b.description = e.notes || '';
    if (want('when') || (want('repeat') && isRepeating(e))) {
      if (e.allDay) {
        b.start = { date: e.date };
        b.end = { date: Plan.addDays(e.date, 1) };
      } else {
        b.start = { dateTime: `${e.date}T${e.start}:00`, timeZone: tz };
        b.end = { dateTime: `${e.date}T${e.end || e.start}:00`, timeZone: tz };
      }
    }
    if (want('repeat') && !e.gSeries && isRepeating(e)) b.recurrence = recurrence(e);
    return b;
  }

  // ---------- what to send ----------

  /** Worth putting in Google when first connected: from a week ago on, or still repeating. */
  function relevant(e, today) {
    if (isRepeating(e)) return !e.repeat.until || e.repeat.until >= today;
    return e.date >= Plan.addDays(today, -7);
  }
  /** Events that travel to Google: made in Shelldule, or from Google. Not calendar links or imported files. */
  const syncs = (e) => !!e && (!e.source || e.source === 'google');
  function needsPush(e, today) {
    if (!syncs(e) || e.gSkip) return false;
    if (e.gid) return !!e.dirty;
    if (e.gSeries) return false;
    return !!e.dirty || relevant(e, today);
  }
  function hasPending(s, today) {
    return !!(s.google && s.google.connected) && ((s.google.deletes || []).length > 0 || s.events.some((e) => needsPush(e, today)));
  }

  /**
   * The requests to send: [{ op: 'insert'|'patch'|'replace'|'delete'|'noop', id, gid, body, sent, snap }].
   * sent is the event's e.updated when read, so a reply only clears "changed" if nothing changed since.
   */
  function pushOps(s, today, tz) {
    const ops = [];
    for (const gid of (s.google && s.google.deletes) || []) {
      if (ops.length >= MAX_OPS) return ops;
      ops.push({ op: 'delete', gid });
    }
    for (const e of s.events) {
      if (ops.length >= MAX_OPS) break;
      if (!needsPush(e, today)) continue;
      const base = { id: e.id, sent: e.updated || 0, snap: snapshot(e), series: isRepeating(e) };
      if (!e.gid) {
        const body = toGoogle(e, tz);
        body.extendedProperties = { private: { shelldule: e.id } };
        ops.push(Object.assign(base, { op: 'insert', body }));
      } else if (e.gRecur && !isRepeating(e)) {
        // No longer repeating: Google can't simply drop the rule, so the event is put back as a one-off.
        const body = toGoogle(e, tz);
        body.extendedProperties = { private: { shelldule: e.id } };
        ops.push(Object.assign(base, { op: 'replace', gid: e.gid, body }));
      } else {
        const parts = changedParts(e);
        ops.push(Object.assign(base, parts.length ? { op: 'patch', gid: e.gid, body: toGoogle(e, tz, parts) } : { op: 'noop' }));
      }
    }
    return ops;
  }

  /** Google's replies to pushOps: [{ op, id, gid, gUpdated, sent, snap, series, error: ''|'gone'|'skip' }]. */
  function applyPushed(s, results) {
    const byId = new Map(s.events.map((e) => [e.id, e]));
    const g = s.google;
    for (const r of Array.isArray(results) ? results : []) {
      if (!r) continue;
      if (r.op === 'delete') { g.deletes = g.deletes.filter((x) => x !== r.gid); continue; }
      const e = byId.get(r.id);
      if (!e) continue;
      if (r.error === 'gone') {
        // Deleted in Google, but changed here since: it goes back to Google as a new event.
        e.gid = null; e.gUpdated = 0; e.gSnap = null; e.gRecur = false; e.gSeries = null;
        e.source = null;
        e.dirty = true;
        continue;
      }
      if (r.error === 'skip') {
        // Google said no (an event you were invited to, a birthday...). Stop trying; Google's copy comes back.
        e.dirty = false; e.gSkip = true; e.gUpdated = 0;
        continue;
      }
      if (r.gid) e.gid = String(r.gid);
      if (r.gUpdated) e.gUpdated = r.gUpdated;
      if (r.op !== 'noop') { e.gSnap = r.snap || snapshot(e); e.gRecur = !!r.series; }
      if ((e.updated || 0) === (r.sent || 0)) e.dirty = false;
    }
  }

  // ---------- merging what Google sent ----------

  function sameAsSeries(f, m, original) {
    return f.date === original && f.title === m.title && f.allDay === m.allDay && f.start === m.start && f.end === m.end && f.location === m.location && f.notes === m.notes;
  }

  /**
   * Merge a pull into the state (inside the reducer, so s is already a copy).
   * p: { items, masters, full, complete, timeMin, syncToken, calendar, timeZone }
   * h: { uid, clean } from actions.js (the event cleaner, so the fields stay valid).
   */
  function applyPull(s, p, c, h) {
    const g = s.google;
    const today = c.today;
    const oldest = Plan.addDays(today, -KEEP_DAYS);
    const newest = Plan.addDays(today, AHEAD_DAYS);
    const items = (Array.isArray(p.items) ? p.items : []).map(slim).filter(Boolean);
    const masters = new Map((Array.isArray(p.masters) ? p.masters : []).map(slim).filter(Boolean).map((m) => [m.id, m]));
    const gone = new Set(); // local ids to remove
    const byGid = new Map();
    for (const e of s.events) if (e.gid) byGid.set(e.gid, e);
    const byLocal = new Map(s.events.map((e) => [e.id, e]));
    const seen = new Set(); // Google ids in this pull
    const added = [];
    const newer = (e, gUp) => e.dirty && (e.updated || 0) > gUp;
    const unlink = (e) => { e.gid = null; e.gUpdated = 0; e.gSnap = null; e.gRecur = false; e.gSeries = null; e.source = null; e.dirty = true; };
    const removeSeries = (sid) => { for (const e of s.events) if (e.gSeries === sid) gone.add(e.id); };
    const take = (e, f, gUp, extra) => {
      Object.assign(e, h.clean(f, e), extra || {});
      e.gUpdated = gUp;
      e.dirty = false;
      e.gSkip = false;
      e.gSnap = snapshot(e);
    };

    // 1. Repeating events made here: Google's copy of the whole series.
    const owned = new Map(); // series id -> { e, m (Google's fields), local (local edit wins) }
    for (const e of s.events) {
      if (!e.gid || !isRepeating(e) || e.gSeries) continue;
      const m = masters.get(e.gid);
      if (!m) { owned.set(e.gid, { e, m: null, local: true }); continue; }
      const mUp = ms(m.updated);
      if (m.status === 'cancelled') {
        if (newer(e, mUp)) unlink(e);
        else gone.add(e.id);
        removeSeries(m.id);
        continue;
      }
      const f = fromGoogle(m);
      const r = f && repeatFromGoogle(m.recurrence, f.date);
      if (!f || !r) {
        // Changed in Google into something Shelldule can't repeat: show it day by day instead, from a fresh pull.
        gone.add(e.id);
        removeSeries(m.id);
        g.syncToken = '';
        continue;
      }
      if (newer(e, mUp)) {
        e.gUpdated = mUp;
        e.gSnap = snapshot(Object.assign({}, e, f, { repeat: r.repeat, exceptions: r.exceptions }));
        owned.set(e.gid, { e, m: f, local: true });
        continue;
      }
      if (mUp > (e.gUpdated || 0)) {
        const exceptions = Array.from(new Set((e.exceptions || []).concat(r.exceptions))).sort();
        take(e, Object.assign({}, f, { repeat: r.repeat, exceptions }), mUp, { gRecur: true });
      }
      owned.set(e.gid, { e, m: f, local: false });
    }

    // 2. Each event (or one day of a repeating event) that changed in Google.
    for (const it of items) {
      seen.add(it.id);
      if (it.recurringEventId) seen.add(it.recurringEventId);
      if (owned.has(it.id)) continue; // a series made here: handled above, from its full copy
      const gUp = ms(it.updated);
      const mine = it.extendedProperties ? byLocal.get(it.extendedProperties.private.shelldule) : null;
      if (it.recurringEventId && !owned.has(it.recurringEventId) && mine && !mine.gid && syncs(mine) && isRepeating(mine)) {
        // A repeating event made here, already in Google (signed out and back in): link it again.
        mine.gid = it.recurringEventId;
        mine.gRecur = true;
        byGid.set(mine.gid, mine);
        owned.set(mine.gid, { e: mine, m: null, local: true });
      }
      const series = it.recurringEventId ? owned.get(it.recurringEventId) : null;
      if (series && !gone.has(series.e.id)) {
        const L = series.e;
        const orig = gWhen(it.originalStartTime);
        if (!orig) continue;
        const day = orig.date;
        const ov = byGid.get(it.id);
        const f = fromGoogle(it);
        const skip = (on) => {
          const has = L.exceptions.includes(day);
          if (on && !has) L.exceptions = L.exceptions.concat(day).sort();
          if (!on && has) L.exceptions = L.exceptions.filter((d) => d !== day);
          if (!series.local) L.gSnap = snapshot(L);
        };
        if (!f) { skip(true); if (ov) gone.add(ov.id); continue; }
        if (series.local || !series.m) continue; // the whole series goes to Google first
        if (sameAsSeries(f, series.m, day)) { if (ov) gone.add(ov.id); skip(false); continue; }
        skip(true);
        if (ov) {
          if (gUp <= (ov.gUpdated || 0) || newer(ov, gUp)) continue;
          take(ov, f, gUp);
        } else {
          const e = h.clean(Object.assign({}, f, { source: L.source || null, tagId: L.tagId || null, remind: L.remind !== false, repeat: { type: 'none' }, exceptions: [] }));
          if (!e) continue;
          Object.assign(e, { id: h.uid(), gid: it.id, gSeries: L.gid, gUpdated: gUp, updated: 0, dirty: false });
          e.gSnap = snapshot(e);
          added.push(e);
          byGid.set(it.id, e);
        }
        continue;
      }

      let L = byGid.get(it.id);
      if (!L && mine && !mine.gid && syncs(mine) && !isRepeating(mine) && !it.recurringEventId) {
        // Made here and already in Google (signed out and back in): link it again instead of adding it twice.
        L = mine;
        L.gid = it.id;
        byGid.set(it.id, L);
      }
      if (it.status === 'cancelled') {
        if (L) { if (newer(L, gUp)) unlink(L); else gone.add(L.id); }
        removeSeries(it.id); // a whole Google series was deleted
        continue;
      }
      if (it.recurrence) continue; // a series itself: its days come one by one
      const f = fromGoogle(it);
      if (!f) { if (L && !newer(L, gUp)) gone.add(L.id); continue; }
      if (L) {
        if (gUp && gUp <= (L.gUpdated || 0)) continue; // nothing new (often our own change coming back)
        if (newer(L, gUp)) {
          L.gUpdated = gUp;
          L.gSnap = snapshot(Object.assign({}, L, f)); // send every part that differs from Google now
          continue;
        }
        take(L, f, gUp, it.recurringEventId ? { gSeries: it.recurringEventId } : null);
        continue;
      }
      if (f.date < oldest || (it.recurringEventId && f.date > newest)) continue;
      const e = h.clean(Object.assign({}, f, { source: 'google', tagId: g.tagId || null, remind: true, repeat: { type: 'none' }, exceptions: [] }));
      if (!e) continue;
      Object.assign(e, { id: h.uid(), gid: it.id, gSeries: it.recurringEventId || null, gUpdated: gUp, updated: 0, dirty: false });
      e.gSnap = snapshot(e);
      added.push(e);
      byGid.set(it.id, e);
    }

    // 3. A full pull that finished: anything linked that Google no longer has was deleted there.
    if (p.full && p.complete) {
      const from = Plan.dateKey(new Date(Number(p.timeMin) || c.nowMs - KEEP_DAYS * DAY));
      for (const e of s.events) {
        if (!e.gid || gone.has(e.id) || seen.has(e.gid)) continue;
        const stillOn = isRepeating(e) ? !e.repeat.until || e.repeat.until >= from : e.date >= from;
        if (!stillOn) continue;
        if (e.dirty) unlink(e);
        else gone.add(e.id);
      }
    }

    // 4. Tidy up: old Google events leave (they stay in Google), and there's a limit.
    const cutoff = Plan.addDays(today, -PRUNE_DAYS);
    let events = s.events.filter((e) => !gone.has(e.id)).concat(added);
    events = events.filter((e) => !(e.source === 'google' && !isRepeating(e) && !e.dirty && e.date < cutoff));
    const extra = events.filter((e) => e.source === 'google').length - MAX_EVENTS;
    if (extra > 0) {
      // Too many: the furthest-away ones wait for a later pull.
      const far = events.filter((e) => e.source === 'google' && !e.dirty).sort((a, b) => (a.date < b.date ? 1 : -1));
      const drop = new Set(far.slice(0, extra).map((e) => e.id));
      events = events.filter((e) => !drop.has(e.id));
    }
    s.events = events;
    return { added: added.length, removed: gone.size };
  }

  /** Signing out: events from Google leave Shelldule; events made here stay, no longer linked. */
  function unlinkAll(s) {
    s.events = s.events.filter((e) => e.source !== 'google');
    for (const e of s.events) {
      if (!('gid' in e) && !('gSeries' in e)) continue;
      e.gid = null; e.gSeries = null; e.gUpdated = 0; e.gSnap = null; e.gRecur = false; e.gSkip = false; e.dirty = false;
    }
  }

  return {
    KEEP_DAYS, MAX_OPS, MAX_DELETES,
    isRepeating, fromGoogle, slim, plainText, repeatFromGoogle, recurrence, toGoogle,
    snapshot, changedParts, syncedChange, needsPush, hasPending, pushOps, applyPushed, applyPull, unlinkAll,
  };
});
