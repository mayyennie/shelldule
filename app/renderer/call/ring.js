// The little calling pop-up before the study call opens, like a phone call.
// '#dial': you're calling your study group. Your friends pick up one by one, then the call opens.
// '#ring': your study group is calling you, because a planned study session is starting. Answer starts
// the focus timer (for that session's subject, so it grows that subject's plant) and opens the call.
(async function () {
  const api = window.companion;
  const G = window.LCGame;
  const { esc, icon } = window.UI;

  const root = document.getElementById('app');
  let state = await api.getState();
  const mode = location.hash === '#ring' ? 'ring' : 'dial';
  const q = new URLSearchParams(location.search);
  const info = { title: q.get('title') || '', tagId: q.get('tag') || null, when: q.get('when') || '' };
  let joined = 0; // how many friends have picked up while you dial
  let popped = false; // the newest one to pick up gets a little pop, once
  let over = false; // answered, hung up or missed: no more buttons
  let first = true; // the card slides in once

  const RING_MS = 45000; // how long it rings before it counts as missed
  const WALLS = { cat: '#ffc9a8', dog: '#ffe09a', rabbit: '#ffc2d8', turtle: '#bde8c6', penguin: '#bcd5f7' }; // as in the call
  const st = () => state.settings;

  /** Everyone else in the study group: the same friends as in the call. */
  function friends() {
    const s = st();
    return state.unlocked.pets.concat(G.PET_ORDER)
      .filter((p, i, all) => p !== s.activePet && G.PETS[p] && all.indexOf(p) === i)
      .map((p) => ({ pet: p, name: s.petNames[p] || G.PETS[p].name }));
  }

  function html() {
    const s = st();
    const list = friends();
    const ring = mode === 'ring';
    const all = joined >= list.length;
    const me = s.petNames[s.activePet] || G.PETS[s.activePet].name;
    const faces = list.map((p, i) => {
      const on = ring || i < joined;
      return `<span class="face ${on ? '' : 'wait'} ${popped && i === joined - 1 ? 'new' : ''}" style="--tint:${WALLS[p.pet] || '#e8dcf5'}" title="${esc(p.name)}">
        <img src="${UI.petURL(state, 2, { pet: p.pet, eyes: on ? 'happy' : 'open' })}" alt=""></span>`;
    }).join('');
    const title = ring ? 'Your friends are calling' : all ? 'Joining the call' : 'Calling your friends';
    const sub = ring ? `${info.title ? `<b>${esc(info.title)}</b> · ` : ''}${s.focus.work} min focus`
      : all ? 'Everyone\'s here!'
        : joined ? `<b>${esc(list[joined - 1].name)}</b> picked up · ${joined} of ${list.length}`
          : `You join as <b>${esc(me)}</b>`;
    const btns = ring
      ? `<button class="pill no" data-act="decline">${icon('phone')}<span>Not now</span></button>
         <button class="pill yes" data-act="answer">${icon('phone')}<span>Answer</span></button>`
      : `<button class="pill no" data-act="hangup">${icon('phone')}<span>Hang up</span></button>`;
    return `<div class="pop ${mode} ${first ? 'enter' : ''}" role="${ring ? 'alertdialog' : 'dialog'}" aria-label="${title}">
      <p class="kicker">${icon('video')} Focus call</p>
      <div class="faces">${faces}</div>
      <p class="title">${title}<i class="dots" aria-hidden="true"><s></s><s></s><s></s></i></p>
      <p class="sub" aria-live="polite">${sub}</p>
      <div class="btns">${btns}</div>
    </div>`;
  }

  function render() {
    UI.applyTheme(state);
    root.innerHTML = html();
    popped = false;
    first = false;
    document.title = mode === 'ring' ? 'Your friends are calling' : 'Calling your friends';
    // The window is as tall as the card (the words can take a line more on some computers).
    const card = root.querySelector('.pop');
    if (card && !api.preview) api.command('ringFit', { height: Math.ceil(card.getBoundingClientRect().height) + 24 });
  }

  // ---------- a soft ringtone, made with Web Audio ----------
  let ctx = null;
  function tone(freq, t, dur, gain) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  /** Ding-dong (they're calling you) or a quiet beep-beep (you're calling them), at the study call's volume. */
  function chime() {
    const snd = st().callSounds;
    if (over || !snd.on || snd.volume <= 0) return;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    const gain = 0.22 * Math.pow(snd.volume / 100, 1.2);
    ctx.resume().then(() => {
      if (ctx.state !== 'running') return;
      const t = ctx.currentTime + 0.02;
      if (mode === 'ring') [[659, 0], [523, 0.42], [659, 1.1], [523, 1.52]].forEach(([f, d]) => tone(f, t + d, 0.55, gain));
      else [[587, 0], [587, 0.3]].forEach(([f, d]) => tone(f, t + d, 0.22, gain * 0.6));
    }).catch(() => { /* a browser tab waits for a click */ });
  }

  // ---------- picking up ----------
  function dial() {
    const n = friends().length;
    setTimeout(function next() {
      if (over) return;
      if (joined < n) {
        joined++;
        popped = true;
        render();
        setTimeout(next, 650);
        return;
      }
      setTimeout(() => {
        if (over) return;
        over = true;
        api.command('joinCall');
      }, 800);
    }, 1300);
  }

  async function act(what) {
    if (over) return;
    over = true;
    if (what === 'answer') {
      if (state.focus.phase === 'idle') await api.dispatch({ type: 'focus/start', tagId: info.tagId });
      api.command('joinCall');
    } else api.command('closeRing');
  }

  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el) act(el.dataset.act);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') act(mode === 'ring' ? 'decline' : 'hangup');
  });
  api.onState((s) => { state = s; render(); });

  if (api.preview) document.documentElement.classList.add('page'); // a browser tab: the card sits in the middle
  render();
  chime();
  const tune = setInterval(() => (over ? clearInterval(tune) : chime()), mode === 'ring' ? 3000 : 2400);
  if (mode === 'dial') dial();
  else {
    // No answer: it stops ringing, and the pet reminds you instead.
    setTimeout(() => {
      if (over) return;
      over = true;
      api.command('callMissed', info);
    }, RING_MS);
  }
})();
