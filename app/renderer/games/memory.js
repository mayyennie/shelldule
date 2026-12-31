// Snack pairs: a memory game with your companion. Flip two cards: a matching pair of snacks is yours, and you go again.
// No match, and they flip back over: your companion's turn. They watch every card you turn over and remember some of
// them (Gentle forgets more, Sharp remembers most). Whoever finds the most pairs wins.
(async function () {
  const api = window.companion;
  const G = window.LCGame;
  const A = window.LCActions;
  const { esc } = window.UI;

  const $ = (id) => document.getElementById(id);
  const board = $('board');
  const overlay = $('overlay');
  const hint = $('hint');
  const sayEl = $('say');
  const petImg = $('pet');
  const buddy = petImg.parentElement;
  const turnEl = $('turn');

  let state = await api.getState();
  const petName = () => state.settings.petNames[state.settings.activePet];

  const PAIRS = A.MEMORY_PAIRS;
  const COLS = 4;
  // How likely your companion is to remember a card they saw, each time they need it.
  const LEVELS = {
    gentle: { name: 'Gentle', recall: 0.4, desc: 'They forget quite a lot. Relaxed and fun.' },
    sharp: { name: 'Sharp', recall: 0.85, desc: 'They remember almost everything!' },
  };
  const TALK = {
    myTurn: ['My turn!', 'Hmm, let me think...', 'Ooh, which one...', 'My go!'],
    remember: ['I remember this one!', 'I saw that before!', 'Aha!', 'I know where it is!'],
    petMatch: ['A pair! Yay!', 'Got one!', 'Hehe, mine!', 'Found it!'],
    petMiss: ['Oops!', 'Hmm, not quite.', 'Aww, no.', 'I was so sure!'],
    youMatch: ['Nice find!', 'Great memory!', 'Ooh, well done!', 'You found one!'],
    youMiss: ['So close!', 'My turn now!', 'Hmm, tricky!', 'Not a pair!'],
  };
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  let level = 'gentle';
  let g = null; // { cards: [{ id, up, owner }], turn, open: [], you, pet, seen: Map(card -> snack), busy }
  let timers = [];
  let sayTimer = null;
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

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
  function say(text, ms = 1800) {
    clearTimeout(sayTimer);
    sayEl.textContent = text;
    sayEl.hidden = false;
    sayTimer = setTimeout(() => { sayEl.hidden = true; }, ms);
  }
  const setHint = (html) => { hint.innerHTML = html; };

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
  function deal() {
    let snacks;
    let ids;
    for (let tries = 0; tries < 60; tries++) {
      snacks = shuffle(Object.keys(G.TREATS)).slice(0, PAIRS);
      ids = shuffle(snacks.concat(snacks));
      const kept = lastDeal ? snacks.filter((x) => lastDeal.snacks.includes(x)).length : 0;
      if (touching(ids) <= 1 && kept <= PAIRS - 3 && (!lastDeal || ids.join() !== lastDeal.ids.join())) break;
    }
    lastDeal = { snacks, ids };
    const cards = ids.map((id) => ({ id, up: false, owner: null }));
    const paw = UI.iconURL('fx', 'paw', 3);
    board.innerHTML = cards.map((c, i) => `<button class="card" data-i="${i}">
        <span class="in"><span class="back"><img src="${paw}" alt=""></span><span class="face" data-pet="${esc(petName())}"><img src="${UI.iconURL('treat', c.id, 4)}" alt=""></span></span>
      </button>`).join('');
    return cards;
  }

  function update() {
    board.querySelectorAll('.card').forEach((el, i) => {
      const c = g.cards[i];
      el.classList.toggle('up', c.up);
      el.classList.toggle('done', !!c.owner);
      el.classList.toggle('you', c.owner === 'you');
      el.classList.toggle('pet', c.owner === 'pet');
      el.disabled = !!c.owner;
      const name = G.TREATS[c.id].name;
      el.setAttribute('aria-label', c.owner ? `${name}, ${c.owner === 'you' ? 'your pair' : `${petName()}'s pair`}` : c.up ? name : `Card ${i + 1}, face down`);
    });
    $('score').textContent = `${g.you} : ${g.pet}`;
    $('pairs-you').textContent = `${g.you} pair${g.you === 1 ? '' : 's'}`;
    $('pairs-pet').textContent = `${g.pet} pair${g.pet === 1 ? '' : 's'}`;
    $('side-you').classList.toggle('now', g.turn === 'you');
    $('side-pet').classList.toggle('now', g.turn === 'pet');
  }

  /** A short bounce on two cards: 'match' or 'miss'. */
  function mark(list, cls) {
    for (const i of list) {
      const el = board.children[i];
      el.classList.add(cls);
      setTimeout(() => el.classList.remove(cls), 500);
    }
  }

  function flip(i) {
    const c = g.cards[i];
    if (!c || c.up || c.owner) return false;
    c.up = true;
    g.open.push(i);
    g.seen.set(i, c.id); // your companion is watching
    update();
    return true;
  }

  function showTurn() {
    const name = esc(petName());
    if (g.turn === 'you') {
      turnEl.textContent = 'Your turn';
      setHint(`Your turn: flip two cards. Find a pair and you go again. <span class="keys">(click, or <kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> and <kbd>Enter</kbd>)</span>`);
      face('open');
      buddy.classList.remove('thinking');
    } else {
      turnEl.textContent = `${petName()}'s turn`;
      setHint(`${name} is picking cards. Watch where the snacks are!`);
    }
    update();
  }

  // ---------- a turn ----------
  function yourPick(i) {
    if (!g || g.turn !== 'you' || g.busy || g.open.length >= 2) return;
    if (!flip(i)) return;
    if (g.open.length === 2) check('you');
  }

  /** Two cards are up: a pair stays with whoever found it, otherwise they flip back and the turn passes. */
  function check(who) {
    g.busy = true;
    const [a, b] = g.open;
    const same = g.cards[a].id === g.cards[b].id;
    later(same ? 450 : 1100, () => {
      if (same) {
        g.cards[a].owner = who;
        g.cards[b].owner = who;
        g[who]++;
        g.seen.delete(a);
        g.seen.delete(b);
        mark([a, b], 'match');
        if (who === 'you') { face('happy', 'open'); say(pick(TALK.youMatch)); } else { face('happy', 'open', 'paw'); say(pick(TALK.petMatch)); }
      } else {
        g.cards[a].up = false;
        g.cards[b].up = false;
        mark([a, b], 'miss');
        if (who === 'you') say(pick(TALK.youMiss)); else { face('squint'); say(pick(TALK.petMiss)); }
      }
      g.open = [];
      update();
      if (g.you + g.pet === PAIRS) { later(800, finish); return; }
      if (!same) g.turn = who === 'you' ? 'pet' : 'you';
      g.busy = false;
      showTurn();
      if (g.turn === 'pet') { g.busy = true; later(same ? 900 : 700, petTurn); }
    });
  }

  // ---------- your companion's turn ----------
  const remembers = () => Math.random() < LEVELS[level].recall;
  const hidden = () => g.cards.map((c, i) => (!c.owner && !c.up ? i : -1)).filter((i) => i >= 0);
  /** Two cards they've seen with the same snack, if any. */
  function knownPair() {
    const at = {};
    for (const [i, id] of g.seen) {
      if (g.cards[i].owner) continue;
      if (id in at) return [at[id], i];
      at[id] = i;
    }
    return null;
  }
  /** A card they haven't seen yet, if there is one; otherwise any card still face down. */
  function guess(skip) {
    const left = hidden().filter((i) => i !== skip);
    const fresh = left.filter((i) => !g.seen.has(i));
    const from = fresh.length ? fresh : left;
    return from[Math.floor(Math.random() * from.length)];
  }
  /** They look at a card for a moment before turning it over. */
  function think(i, then) {
    const el = board.children[i];
    el.classList.add('think');
    later(550, () => { el.classList.remove('think'); then(); });
  }

  function petTurn() {
    if (!g || g.turn !== 'pet') return;
    g.busy = true;
    buddy.classList.add('thinking');
    face('squint');
    say(pick(TALK.myTurn), 1400);
    const known = knownPair();
    let plan = null;
    let first;
    if (known && remembers()) { [first, plan] = known; }
    else first = guess();
    later(800, () => think(first, () => {
      flip(first);
      later(650, () => {
        let second = plan;
        if (second == null) {
          const mate = [...g.seen].find(([i, id]) => i !== first && id === g.cards[first].id && !g.cards[i].owner && !g.cards[i].up);
          if (mate && remembers()) { second = mate[0]; face('happy'); say(pick(TALK.remember), 1400); }
          else second = guess(first);
        } else { face('happy'); say(pick(TALK.remember), 1400); }
        later(450, () => think(second, () => {
          buddy.classList.remove('thinking');
          flip(second);
          check('pet');
        }));
      });
    }));
  }

  // ---------- start and finish ----------
  function levelButtons() {
    return `<div class="levels">${Object.entries(LEVELS).map(([k, l]) => `<button class="level ${k === level ? 'on' : ''}" data-act="level" data-level="${k}" aria-pressed="${k === level}"><b>${l.name}</b><span>${esc(l.desc)}</span></button>`).join('')}</div>`;
  }

  function intro() {
    clearTimers();
    g = null;
    const name = esc(petName());
    $('pet-name').textContent = petName();
    $('score').textContent = '0 : 0';
    $('pairs-you').textContent = '0 pairs';
    $('pairs-pet').textContent = '0 pairs';
    turnEl.textContent = '';
    setHint('');
    face('happy', undefined, 'paw');
    board.innerHTML = Array.from({ length: PAIRS * 2 }, () => `<button class="card" disabled><span class="in"><span class="back"><img src="${UI.iconURL('fx', 'paw', 3)}" alt=""></span><span class="face"></span></span></button>`).join('');
    overlay.innerHTML = `<div class="panel">
      <img src="${UI.petURL(state, 3, { eyes: 'happy', pose: 'paw' })}" alt="">
      <h1>Snack pairs</h1>
      <p>Take turns with ${name} to flip two cards. Match two snacks to keep the pair and go again. Most pairs wins!</p>
      <p>${name} watches every card, so remember where the snacks are. How good is ${name}'s memory today?</p>
      ${levelButtons()}
      <div class="row"><button class="btn primary" data-act="start">Let's play!</button></div>
    </div>`;
    overlay.querySelector('[data-act="start"]').focus();
  }

  function start() {
    clearTimers();
    overlay.innerHTML = '';
    g = { cards: [], turn: 'you', open: [], you: 0, pet: 0, seen: new Map(), busy: false };
    g.cards = deal();
    say(`Ready, ${state.settings.userName || 'friend'}? You go first!`, 2200);
    showTurn();
    board.querySelector('.card').focus();
  }

  async function finish() {
    clearTimers();
    const result = g.you > g.pet ? 'win' : g.you < g.pet ? 'lose' : 'draw';
    g.turn = null;
    update();
    turnEl.textContent = '';
    setHint('');
    buddy.classList.remove('thinking');
    let fx = [];
    try {
      const res = await api.dispatch({ type: 'game/memory', pairs: g.you, result });
      fx = (res && res.effects) || [];
    } catch (e) { fx = []; }
    const f = fx.find((x) => x.type === 'memory') || { xp: 0, treats: [] };
    const achievements = fx.filter((x) => x.type === 'achievement');
    const name = esc(petName());
    const title = result === 'win' ? 'You win!' : result === 'lose' ? `${name} wins!` : "It's a draw!";
    const line = esc(G.pick(result === 'win' ? G.LINES.memoryWin : result === 'lose' ? G.LINES.memoryLose : G.LINES.memoryDraw, state.settings.userName));
    face(result === 'lose' ? 'happy' : 'heart', 'open', 'paw');
    const got = [f.xp ? `+${f.xp} XP` : '', ...(f.treats || []).map((t) => `a ${G.TREATS[t].name.toLowerCase()}`)].filter(Boolean);
    overlay.innerHTML = `<div class="panel">
      <img src="${UI.petURL(state, 3, { eyes: result === 'lose' ? 'happy' : 'heart', pose: 'paw' })}" alt="">
      <h1>${title}</h1>
      <p>“${line}”</p>
      <ul>
        <li>${g.you} : ${g.pet} · you found ${g.you} pair${g.you === 1 ? '' : 's'}</li>
        ${got.length ? `<li class="got">You got ${esc(got.join(' and '))}</li>` : '<li>No more play XP today, but thanks for playing!</li>'}
        ${achievements.map((a) => `<li class="got">Achievement unlocked: ${esc(a.name)}! Pick your prize on the Trophy Shelf.</li>`).join('')}
      </ul>
      ${levelButtons()}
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
      case 'level':
        level = b.dataset.level;
        overlay.querySelectorAll('.level').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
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
