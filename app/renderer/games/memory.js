// Snack pairs: a memory game with your companion, against the clock.
// Compete: you each get your own board, with the same snacks in different places. 3, 2, 1, go! The first to clear
//   their board wins. Your companion's little board sits beside yours, so you can see how they're doing.
// Team up: one board, taking turns (a pair keeps your turn), and a clock counting down. Clear it together in time.
// Your companion remembers lots of the cards they've seen, but often slips and picks the wrong ones.
(async function () {
  const api = window.companion;
  const G = window.LCGame;
  const A = window.LCActions;
  const { esc } = window.UI;

  const $ = (id) => document.getElementById(id);
  const board = $('board');
  const mini = $('mini');
  const overlay = $('overlay');
  const hint = $('hint');
  const sayEl = $('say');
  const petImg = $('pet');
  const buddy = petImg.parentElement;
  const turnEl = $('turn');
  const clockEl = $('score');

  let state = await api.getState();
  const petName = () => state.settings.petNames[state.settings.activePet];

  const PAIRS = A.MEMORY_PAIRS;
  const COLS = 4;
  // How often your companion remembers a card they've seen, each time they need it: about two times in three.
  // With the pace below, an ordinary player wins about 19 games in 20, and a slow one still wins some.
  const RECALL = 0.65;
  // Seconds to clear the board together in Team up: enough for a slow, forgetful player nearly every time.
  const TEAM_TIME = 50;
  // Your companion's pace, in ms: a look before each card, then a moment to see a pair or turn a miss back over.
  const PACE = { look: [660, 1035], gap: [570, 930], pair: 660, miss: 1500, rest: 285 };
  // How long your own two cards stay up when they don't match.
  const YOUR_MISS = 700;
  const MODES = {
    race: { name: 'Compete', desc: 'You each get a board. First to clear theirs wins!' },
    team: { name: 'Team up', desc: `Take turns on one board. Clear it in ${TEAM_TIME} seconds!` },
  };
  const TALK = {
    remember: ['I remember this one!', 'I saw that before!', 'Aha!', 'I know where it is!'],
    petMatch: ['A pair! Yay!', 'Got one!', 'Hehe, found it!', 'Found it!'],
    petMiss: ['Oops!', 'Hmm, not quite.', 'Aww, no.', 'I was so sure!'],
    youMatch: ['Nice find!', 'Great memory!', 'Ooh, well done!', 'You found one!'],
    youMiss: ['So close!', 'My turn now!', 'Hmm, tricky!', 'Not a pair!'],
    teamMatch: ['Got one for us!', 'Another pair for the team!', 'Yay, a pair!'],
    yourGo: ['Your go now!', 'Your turn, you try!', 'Over to you!'],
  };
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const rnd = ([a, b]) => a + Math.random() * (b - a);
  const sometimes = (p) => Math.random() < p;

  let mode = 'race';
  // g: { mode, t0, over, turn, score: { you, pet }, mine: table, theirs: table }. In Team up, mine and theirs are the same table.
  // A table: { cards: [{ id, up, done }], open: [], found, seen: Map(card -> snack), busy, el, big }
  let g = null;
  let timers = [];
  let ticker = null;
  let sayTimer = null;
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; clearInterval(ticker); ticker = null; };

  // A fair roll from 0 to n - 1, using the browser's crypto randomness where there is one.
  function randInt(n) {
    if (window.crypto && window.crypto.getRandomValues) {
      const a = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / n) * n;
      do window.crypto.getRandomValues(a); while (a[0] >= limit);
      return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }
  function shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // ---------- your companion ----------
  function face(eyes = 'open', mouth, pose) {
    petImg.src = UI.petURL(state, 4, { eyes, mouth, pose });
  }
  function say(text, ms = 1600) {
    clearTimeout(sayTimer);
    sayEl.textContent = text;
    sayEl.hidden = false;
    sayTimer = setTimeout(() => { sayEl.hidden = true; }, ms);
  }
  const setHint = (html) => { hint.innerHTML = html; };
  const KEYS = '<span class="keys">(click, or <kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> and <kbd>Enter</kbd>)</span>';

  // ---------- the cards ----------
  // Every game is a fresh shuffle. It's also never a copy of the last board, brings in at
  // least 3 snacks you didn't have last time, and keeps pairs from bunching up side by side.
  let lastDeal = null;
  function touching(ids) {
    let n = 0;
    ids.forEach((id, i) => {
      if (i % COLS < COLS - 1 && ids[i + 1] === id) n++;
      if (ids[i + COLS] === id) n++;
    });
    return n;
  }
  function layout(snacks, avoid) {
    let ids;
    for (let tries = 0; tries < 60; tries++) {
      ids = shuffle(snacks.concat(snacks));
      if (touching(ids) <= 1 && (!avoid || ids.join() !== avoid.join())) break;
    }
    return ids;
  }
  function deal() {
    let snacks;
    for (let tries = 0; tries < 60; tries++) {
      snacks = shuffle(Object.keys(G.TREATS)).slice(0, PAIRS);
      const kept = lastDeal ? snacks.filter((x) => lastDeal.snacks.includes(x)).length : 0;
      if (kept <= PAIRS - 3) break;
    }
    const ids = layout(snacks, lastDeal && lastDeal.ids);
    lastDeal = { snacks, ids };
    return { snacks, ids };
  }

  function makeTable(ids, el, big) {
    const t = { cards: ids.map((id) => ({ id, up: false, done: null })), open: [], found: 0, seen: new Map(), busy: false, el, big };
    const paw = UI.iconURL('fx', 'paw', big ? 3 : 1);
    el.innerHTML = t.cards.map((c, i) => (big
      ? `<button class="card" data-i="${i}"><span class="in"><span class="back"><img src="${paw}" alt=""></span><span class="face" data-pet="${esc(petName())}"><img src="${UI.iconURL('treat', c.id, 4)}" alt=""></span></span></button>`
      : `<span class="mc"><img src="${UI.iconURL('treat', c.id, 2)}" alt=""></span>`)).join('');
    paint(t);
    return t;
  }
  function blankBoard() {
    board.innerHTML = Array.from({ length: PAIRS * 2 }, () => `<button class="card" disabled><span class="in"><span class="back"><img src="${UI.iconURL('fx', 'paw', 3)}" alt=""></span><span class="face"></span></span></button>`).join('');
    mini.innerHTML = Array.from({ length: PAIRS * 2 }, () => '<span class="mc"></span>').join('');
  }

  function paint(t) {
    [...t.el.children].forEach((el, i) => {
      const c = t.cards[i];
      el.classList.toggle('up', c.up);
      el.classList.toggle('done', !!c.done);
      el.classList.toggle('you', c.done === 'you');
      el.classList.toggle('pet', c.done === 'pet');
      if (!t.big) return;
      el.disabled = !!c.done;
      const name = G.TREATS[c.id].name;
      el.setAttribute('aria-label', c.done ? `${name}, ${c.done === 'you' ? 'your pair' : `${petName()}'s pair`}` : c.up ? name : `Card ${i + 1}, face down`);
    });
  }

  function header() {
    if (!g) return;
    const n = (k) => `${k} pair${k === 1 ? '' : 's'}`;
    $('pairs-you').textContent = g.mode === 'race' ? `${g.score.you} / ${PAIRS} pairs` : n(g.score.you);
    $('pairs-pet').textContent = g.mode === 'race' ? `${g.score.pet} / ${PAIRS} pairs` : n(g.score.pet);
    $('side-you').classList.toggle('now', g.mode === 'team' && g.turn === 'you');
    $('side-pet').classList.toggle('now', g.mode === 'team' && g.turn === 'pet');
  }

  // ---------- the clock ----------
  const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const elapsed = () => (g && g.t0 ? (performance.now() - g.t0) / 1000 : 0);
  function tick() {
    if (!g || g.over || !g.t0) return;
    const s = elapsed();
    if (g.mode === 'race') { clockEl.textContent = clock(Math.floor(s)); return; }
    const left = Math.max(0, TEAM_TIME - s);
    clockEl.textContent = clock(Math.ceil(left));
    clockEl.classList.toggle('low', left <= 10);
    if (left <= 0) finish('timeout');
  }

  /** A short bounce on two cards: 'match' or 'miss'. */
  function mark(t, list, cls) {
    for (const i of list) {
      const el = t.el.children[i];
      el.classList.add(cls);
      setTimeout(() => el.classList.remove(cls), 500);
    }
  }

  function flip(t, i) {
    const c = t.cards[i];
    if (!c || c.up || c.done) return false;
    c.up = true;
    t.open.push(i);
    t.seen.set(i, c.id); // your companion is watching
    paint(t);
    return true;
  }

  /** Two cards are up: a pair stays found, otherwise they turn back over. Then `then(same)`. */
  function settle(t, who, then) {
    t.busy = true;
    const [a, b] = t.open;
    const same = t.cards[a].id === t.cards[b].id;
    later(same ? (who === 'pet' ? PACE.pair : 250) : who === 'pet' ? PACE.miss : YOUR_MISS, () => {
      if (!g || g.over) return;
      if (same) {
        t.cards[a].done = who;
        t.cards[b].done = who;
        t.found++;
        g.score[who]++;
        t.seen.delete(a);
        t.seen.delete(b);
        mark(t, [a, b], 'match');
      } else {
        t.cards[a].up = false;
        t.cards[b].up = false;
        mark(t, [a, b], 'miss');
      }
      t.open = [];
      t.busy = false;
      paint(t);
      header();
      then(same);
    });
  }

  // ---------- your companion's turn ----------
  const remembers = () => Math.random() < RECALL;
  const hiddenOf = (t, skip) => t.cards.map((c, i) => (!c.done && !c.up && i !== skip ? i : -1)).filter((i) => i >= 0);
  /** A new card when they remember which ones they've seen; when they slip, any card, even one they've already seen. */
  function freshPick(t, skip) {
    const left = hiddenOf(t, skip);
    const fresh = left.filter((i) => !t.seen.has(i));
    const from = fresh.length && remembers() ? fresh : left;
    return from[randInt(from.length)];
  }
  /** Two cards they've seen with the same snack, if any. */
  function knownPair(t) {
    const at = {};
    for (const [i, id] of t.seen) {
      if (t.cards[i].done) continue;
      if (id in at) return [at[id], i];
      at[id] = i;
    }
    return null;
  }
  /** They look at a card for a moment before turning it over. */
  function look(t, i, ms, then) {
    const el = t.el.children[i];
    el.classList.add('think');
    later(ms, () => { el.classList.remove('think'); if (g && !g.over) then(); });
  }

  /** Your companion turns over two cards on table t, then calls done(same). */
  function petMove(t, done) {
    if (!g || g.over) return;
    buddy.classList.add('thinking');
    face('squint');
    const known = knownPair(t);
    let first;
    let plan = null;
    if (known && remembers()) [first, plan] = known;
    else first = freshPick(t);
    look(t, first, rnd(PACE.look), () => {
      flip(t, first);
      let second = plan;
      if (second == null) {
        const mate = [...t.seen].find(([i, id]) => i !== first && id === t.cards[first].id && !t.cards[i].done && !t.cards[i].up);
        second = mate && remembers() ? mate[0] : freshPick(t, first);
        if (mate && second === mate[0] && sometimes(0.4)) say(pick(TALK.remember), 1200);
      } else if (sometimes(0.4)) say(pick(TALK.remember), 1200);
      look(t, second, rnd(PACE.gap), () => {
        flip(t, second);
        buddy.classList.remove('thinking');
        settle(t, 'pet', (same) => {
          if (same) { face('happy', 'open', 'paw'); if (sometimes(g.mode === 'team' ? 0.6 : 0.35)) say(pick(g.mode === 'team' ? TALK.teamMatch : TALK.petMatch), 1200); }
          else { face('squint'); if (sometimes(0.25)) say(pick(TALK.petMiss), 1200); }
          done(same);
        });
      });
    });
  }

  // Compete: your companion keeps going on their own board until it's clear.
  function petRace() {
    petMove(g.theirs, () => {
      if (g.theirs.found === PAIRS) { finish('pet'); return; }
      later(PACE.rest, petRace);
    });
  }
  // Team up: they keep going while they find pairs, but after two in a row they hand it back to you.
  function petTeamTurn() {
    if (!g || g.over || g.turn !== 'pet') return;
    petMove(g.mine, (same) => {
      if (g.mine.found === PAIRS) { finish('cleared'); return; }
      if (same && ++g.streak < 2) { later(PACE.rest + 200, petTeamTurn); return; }
      if (same) say(pick(TALK.yourGo), 1200);
      g.turn = 'you';
      showTurn();
    });
  }

  function showTurn() {
    const name = esc(petName());
    if (g.mode === 'race') {
      turnEl.textContent = `${petName()}'s board`;
      setHint(`Clear your board before ${name} clears theirs! ${KEYS}`);
    } else if (g.turn === 'you') {
      turnEl.textContent = 'Watching you';
      setHint(`Your turn: find a pair to go again. ${KEYS}`);
      face('open');
    } else {
      turnEl.textContent = `${petName()}'s turn`;
      setHint(`${name} is picking cards. Watch where the snacks are!`);
    }
    header();
  }

  // ---------- your turn ----------
  function yourPick(i) {
    if (!g || g.over || !g.t0) return;
    const t = g.mine;
    if (g.mode === 'team' && g.turn !== 'you') return;
    if (t.busy || t.open.length >= 2) return;
    if (!flip(t, i)) return;
    if (t.open.length < 2) return;
    settle(t, 'you', (same) => {
      if (same && sometimes(g.mode === 'team' ? 0.5 : 0.25)) say(pick(TALK.youMatch), 1200);
      if (g.mode === 'race') {
        if (t.found === PAIRS) finish('you');
        return;
      }
      if (t.found === PAIRS) { finish('cleared'); return; }
      if (same) return;
      if (sometimes(0.4)) say(pick(TALK.youMiss), 1200);
      g.turn = 'pet';
      g.streak = 0;
      showTurn();
      later(500, petTeamTurn);
    });
  }

  // ---------- start and finish ----------
  function modeButtons() {
    return `<div class="modes">${Object.entries(MODES).map(([k, m]) => `<button class="mode ${k === mode ? 'on' : ''}" data-act="mode" data-mode="${k}" aria-pressed="${k === mode}"><b>${m.name}</b><span>${esc(m.desc)}</span></button>`).join('')}</div>`;
  }
  function setMode(m) {
    mode = m;
    document.body.dataset.mode = m;
  }

  function intro() {
    clearTimers();
    g = null;
    setMode(mode);
    const name = esc(petName());
    $('pet-name').textContent = petName();
    clockEl.textContent = '0:00';
    clockEl.classList.remove('low');
    $('pairs-you').textContent = '0 pairs';
    $('pairs-pet').textContent = '0 pairs';
    turnEl.textContent = '';
    setHint('');
    face('happy', undefined, 'paw');
    blankBoard();
    overlay.innerHTML = `<div class="panel">
      <img src="${UI.petURL(state, 3, { eyes: 'happy', pose: 'paw' })}" alt="">
      <h1>Snack pairs</h1>
      <p>Flip two cards to find a matching pair of snacks. It's a race against the clock, with ${name}!</p>
      <p>${name} remembers lots of the cards, but often forgets too.</p>
      ${modeButtons()}
      <div class="row"><button class="btn primary" data-act="start">Let's play!</button></div>
    </div>`;
    overlay.querySelector('[data-act="start"]').focus();
  }

  function start() {
    clearTimers();
    overlay.innerHTML = '';
    setMode(mode);
    const { snacks, ids } = deal();
    g = { mode, t0: 0, over: false, turn: 'you', streak: 0, score: { you: 0, pet: 0 }, mine: null, theirs: null };
    g.mine = makeTable(ids, board, true);
    g.theirs = mode === 'race' ? makeTable(layout(snacks, ids), mini, false) : g.mine;
    clockEl.classList.remove('low');
    header();
    turnEl.textContent = '';
    setHint(mode === 'race' ? `Same snacks, different places. Get ready, ${esc(state.settings.userName || 'friend')}!` : 'You go first. Get ready!');
    face('happy');
    // 3, 2, 1, go!
    const steps = ['3', '2', '1'];
    steps.forEach((n, k) => later(k * 650, () => { clockEl.textContent = n; }));
    later(steps.length * 650, () => {
      clockEl.textContent = 'Go!';
      say('Go!', 900);
      g.t0 = performance.now();
      ticker = setInterval(tick, 100);
      showTurn();
      board.querySelector('.card').focus();
      if (mode === 'race') later(350, petRace);
    });
  }

  async function finish(how) {
    if (!g || g.over) return;
    g.over = true;
    const s = elapsed();
    clearTimers();
    buddy.classList.remove('thinking');
    [...board.children, ...mini.children].forEach((el) => el.classList.remove('think'));
    turnEl.textContent = '';
    setHint('');
    g.turn = null;
    header();
    const team = g.mode === 'team';
    const result = how === 'you' || how === 'cleared' ? 'win' : how === 'pet' ? 'lose' : 'draw';
    if (team) clockEl.textContent = clock(Math.max(0, Math.ceil(TEAM_TIME - s)));
    else clockEl.textContent = clock(Math.floor(s));
    let fx = [];
    try {
      const res = await api.dispatch({ type: 'game/memory', pairs: g.score.you, result });
      fx = (res && res.effects) || [];
    } catch (e) { fx = []; }
    const f = fx.find((x) => x.type === 'memory') || { xp: 0, treats: [] };
    const achievements = fx.filter((x) => x.type === 'achievement');
    const name = esc(petName());
    const time = clock(Math.floor(s));
    let title;
    let lines;
    let detail;
    if (!team) {
      title = result === 'win' ? 'You win!' : `${name} wins!`;
      lines = result === 'win' ? G.LINES.memoryWin : G.LINES.memoryLose;
      detail = result === 'win'
        ? `You cleared your board in ${time}. ${name} had found ${g.score.pet} of ${PAIRS} pairs.`
        : `${name} cleared theirs in ${time}. You found ${g.score.you} of ${PAIRS} pairs.`;
    } else if (how === 'cleared') {
      title = 'Board cleared!';
      lines = G.LINES.memoryTeamWin;
      detail = `Done in ${time}, with ${Math.max(0, Math.ceil(TEAM_TIME - s))} seconds to spare. You found ${g.score.you}, ${name} found ${g.score.pet}.`;
    } else {
      title = "Time's up!";
      lines = G.LINES.memoryTeamLose;
      detail = `Together you found ${g.score.you + g.score.pet} of ${PAIRS} pairs.`;
    }
    const happy = result === 'win';
    face(happy ? 'heart' : 'happy', 'open', 'paw');
    const got = [f.xp ? `+${f.xp} XP` : '', ...(f.treats || []).map((t) => `a ${G.TREATS[t].name.toLowerCase()}`)].filter(Boolean);
    overlay.innerHTML = `<div class="panel">
      <img src="${UI.petURL(state, 3, { eyes: happy ? 'heart' : 'happy', pose: 'paw' })}" alt="">
      <h1>${title}</h1>
      <p>“${esc(G.pick(lines, state.settings.userName))}”</p>
      <ul>
        <li>${detail}</li>
        ${got.length ? `<li class="got">You got ${esc(got.join(' and '))}</li>` : '<li>No more play XP today, but thanks for playing!</li>'}
        ${achievements.map((a) => `<li class="got">Achievement unlocked: ${esc(a.name)}! Pick your prize on the Trophy Shelf.</li>`).join('')}
      </ul>
      ${modeButtons()}
      <div class="row"><button class="btn primary" data-act="start">Play again</button><button class="btn" data-act="close">Done</button></div>
    </div>`;
    overlay.querySelector('[data-act="start"]').focus();
  }

  // ---------- input ----------
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act], .card');
    if (!b) return;
    if (b.classList.contains('card')) { if (b.dataset.i != null) yourPick(Number(b.dataset.i)); return; }
    switch (b.dataset.act) {
      case 'start': start(); break;
      case 'close': api.command('closeGame'); break;
      case 'mode':
        setMode(b.dataset.mode);
        overlay.querySelectorAll('.mode').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
        break;
      default: break;
    }
  });

  // Arrow keys move between cards (skipping pairs already found); Enter or Space flips the one you're on.
  board.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLS, ArrowDown: COLS }[e.key];
    const at = e.target.closest('.card');
    if (!step || !at || at.dataset.i == null) return;
    e.preventDefault();
    const cards = [...board.children];
    for (let i = Number(at.dataset.i) + step; i >= 0 && i < cards.length; i += step) {
      if (!cards[i].disabled) { cards[i].focus(); break; }
    }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && !(e.target.closest && e.target.closest('button')) && overlay.innerHTML) {
      e.preventDefault();
      start();
    }
  });

  api.onState((s) => { state = s; UI.applyTheme(state); });
  UI.applyTheme(state);
  intro();
})();
