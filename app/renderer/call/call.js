// The study call: you and your companions, studying together like a video call.
// Each companion has a tile of its own and studies in its own way (typing, reading,
// writing notes), with soft study sounds to match. On breaks it's cocoa and stretches.
// The tiles come from a list of people, so friends could join one day; for now it's
// you and your companions, all on this computer.
(async function () {
  const api = window.companion;
  const G = window.LCGame;
  const Snd = window.LCStudySounds;
  const { esc, icon } = window.UI;

  const root = document.getElementById('app');
  let state = await api.getState();
  let crew = [];
  let mixerOpen = false;
  let talk = null; // { id, line, until }: who's talking right now
  let talkTimer = null;
  let hop = '';
  const mem = { last: Date.now() }; // when the last cheer was (see UI.focusCheerDue)
  const anim = new Map(); // what each companion is doing this moment

  const ACTS = {
    typing: { prop: 'typing', doing: 'is typing', sound: 'keys' },
    reading: { prop: 'reading', doing: 'is reading', sound: 'pages' },
    writing: { prop: 'notes', doing: 'is writing notes', sound: 'pencil' },
  };
  const TURNS = ['writing', 'reading', 'typing'];
  const SWITCH_MS = 7 * 60000; // the others swap what they're studying every few minutes
  const SOUNDS = [['pencil', 'Pencil', 'edit'], ['keys', 'Keyboard', 'monitor'], ['pages', 'Pages', 'book']];

  const st = () => state.settings;
  const rand = (a, b) => a + Math.random() * (b - a);
  const working = () => state.focus.phase === 'work' && !state.focus.paused;
  const resting = () => (state.focus.phase === 'short' || state.focus.phase === 'long') && !state.focus.paused;

  /** Everyone in the call: you first, on camera as the companion you're with, then the other friends you've unlocked. */
  function people() {
    const s = st();
    const others = state.unlocked.pets.filter((p, i, all) => p !== s.activePet && G.PETS[p] && all.indexOf(p) === i);
    const turn = Math.floor(Date.now() / SWITCH_MS);
    // you study the way you picked in Study mode; the others take turns
    return [{ id: 'you', kind: 'you', pet: s.activePet, name: s.userName || 'You', act: s.studyProp === 'book' ? 'reading' : 'typing' }]
      .concat(others.map((p, i) => ({ id: p, kind: 'pet', pet: p, name: s.petNames[p] || G.PETS[p].name, act: TURNS[(i + turn) % TURNS.length] })));
  }

  function left() {
    const f = state.focus;
    return f.phase === 'idle' ? st().focus.work * 60000 : UI.focusLeft(state);
  }
  function pct() {
    const f = state.focus;
    if (f.phase === 'idle') return 0;
    const total = (f.minutes || st().focus.work) * 60000;
    return Math.max(0, Math.min(100, Math.round((1 - left() / total) * 100)));
  }
  function phaseLabel() {
    const f = state.focus;
    if (f.phase === 'idle') return f.round ? `Ready for round ${f.round + 1}` : 'Ready to focus';
    if (f.paused) return 'Paused';
    if (f.phase === 'work') return `Focus · round ${(f.round || 0) + 1}`;
    return f.phase === 'long' ? 'Long break' : 'Short break';
  }

  /** What a companion is up to, for its name tag. */
  function doing(p) {
    const f = state.focus;
    if (f.phase === 'idle') return 'is here';
    if (f.paused) return 'is waiting';
    if (f.phase === 'work') return ACTS[p.act].doing;
    const a = anim.get(p.id);
    return a && a.rest === 'stretch' ? 'is stretching' : 'is having cocoa';
  }
  function youDoing() {
    const f = state.focus;
    return f.phase === 'idle' ? 'here' : f.paused ? 'paused' : f.phase === 'work' ? 'focusing' : 'on a break';
  }

  // Each companion's corner has a wall colour of its own.
  const WALLS = { cat: '#ffc9a8', dog: '#ffe09a', rabbit: '#ffc2d8', turtle: '#bde8c6', penguin: '#bcd5f7' };
  const tint = (pet) => WALLS[pet] || '#e8dcf5';

  function tileHTML(p) {
    const a = anim.get(p.id);
    if (p.kind === 'you') {
      // your camera: the companion you're with, studying along with you
      return `<div class="tile pet you" data-tile="you" style="--tint:${tint(p.pet)}" role="group" aria-label="${esc(p.name)} (you), ${youDoing()}">
        <img class="pet-img" src="${a && a.src ? a.src : frameSrc(p, Date.now())}" alt="">
        <span class="tag"><b>${esc(p.name)}</b><span data-doing>${st().userName ? '(you) · ' : ''}${youDoing()}</span></span>
      </div>`;
    }
    const talking = talk && talk.id === p.id;
    return `<button type="button" class="tile pet ${talking ? 'talking' : ''} ${hop === p.id ? 'hop' : ''}" data-tile="${p.id}" data-act="cheer" style="--tint:${tint(p.pet)}" aria-label="${esc(p.name)} ${doing(p)}. Click for a cheer.">
        <img class="pet-img" src="${a && a.src ? a.src : frameSrc(p, Date.now())}" alt="">
        <span class="bubble ${talking ? 'on' : ''}" aria-live="polite">${talking ? esc(talk.line) : ''}</span>
        <span class="tag"><b>${esc(p.name)}</b><span data-doing>${doing(p)}</span>${talking ? `<i class="wave" aria-hidden="true"><s></s><s></s><s></s></i>` : ''}</span>
      </button>`;
  }

  function html() {
    const s = st();
    const f = state.focus;
    const snd = s.callSounds;
    const idle = f.phase === 'idle';
    const work = f.phase === 'work';
    const pets = crew.length - 1;
    const blocked = snd.on && working() && Snd.blocked();
    const ctrls = idle
      ? `<button class="cbtn go" data-act="start">${icon('play')}<span>Start ${s.focus.work} min</span></button>`
      : `${f.paused ? `<button class="cbtn" data-act="resume" aria-label="Resume">${icon('play')}<span>Resume</span></button>` : `<button class="cbtn" data-act="pause" aria-label="Pause">${icon('pause')}<span>Pause</span></button>`}
         <button class="cbtn" data-act="skip" aria-label="${work ? 'Skip to break' : 'End break'}">${icon('skip')}<span>${work ? 'Break' : 'End break'}</span></button>`;
    return `<div class="call ${idle ? 'idle' : work ? 'work' : 'rest'} ${f.paused ? 'paused' : ''}">
      <header class="top">
        <div class="title">${icon('video')}<b>Study call</b><span class="count">${pets === 0 ? 'Just you' : pets === 1 ? `You and ${esc(crew[1].name)}` : `You and ${pets} friends`}</span></div>
        <div class="when"><span class="phase">${esc(phaseLabel())}</span><b class="clock" data-clock>${UI.mmss(left())}</b></div>
      </header>
      <div class="progress" aria-hidden="true"><span data-bar style="width:${pct()}%"></span></div>
      <main class="grid" data-grid style="--n:${crew.length}">${crew.map(tileHTML).join('')}</main>
      ${blocked ? `<button class="wake" data-act="wake">${icon('sound')} Tap to hear the study sounds</button>` : ''}
      <footer class="bar">
        <div class="ctrls">
          <button class="cbtn ${snd.on ? '' : 'off'}" data-act="sound" aria-pressed="${snd.on}" aria-label="Study sounds ${snd.on ? 'on' : 'off'}" title="Study sounds (M)">${icon(snd.on ? 'sound' : 'mute')}<span>${snd.on ? 'Sound' : 'Muted'}</span></button>
          <button class="cbtn ${mixerOpen ? 'open' : ''}" data-act="mixer" aria-expanded="${mixerOpen}" aria-controls="mixer" title="Choose the sounds">${icon('sliders')}<span>Mixer</span></button>
          ${ctrls}
        </div>
        <button class="leave" data-act="leave" title="${idle ? 'Close the call' : 'Leave the call and stop the timer'}">${icon('phone')}<span>Leave</span></button>
        ${mixerOpen ? mixerHTML() : ''}
      </footer>
    </div>`;
  }

  function mixerHTML() {
    const snd = st().callSounds;
    return `<div class="mixer" id="mixer" role="group" aria-label="Study sounds">
      <div class="mix-head"><b>Study sounds</b><span>While you focus</span></div>
      ${SOUNDS.map(([k, l, ic]) => `<label class="mix-row ${snd[k] ? 'on' : ''}">${icon(ic)}<span>${l}</span>
        <input type="checkbox" class="toggle" data-snd="${k}" ${snd[k] ? 'checked' : ''}><i aria-hidden="true"></i></label>`).join('')}
      <label class="mix-vol">${icon('sound')}<span class="sr">Volume</span>
        <input type="range" id="call-vol" min="0" max="100" step="5" value="${snd.volume}" data-vol aria-label="Volume"></label>
    </div>`;
  }

  function render() {
    crew = people();
    UI.applyTheme(state);
    UI.keepInputs(root, () => { root.innerHTML = html(); });
    layout();
    document.title = state.focus.phase === 'idle' ? 'Shelldule: study call' : `${UI.mmss(left())} · Study call`;
  }

  /** Size the tiles so they all fit, as big as they can be: 4:3 like a video call, or square on a tall phone screen. */
  function layout() {
    const grid = root.querySelector('[data-grid]');
    if (!grid) return;
    const n = crew.length;
    const cs = getComputedStyle(grid);
    const gap = parseFloat(cs.gap) || 10;
    const W = grid.clientWidth - parseFloat(cs.paddingLeft) * 2;
    const H = grid.clientHeight - parseFloat(cs.paddingTop) * 2;
    const ratio = H > W * 1.15 ? 1 : 4 / 3;
    let best = 0;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const w = Math.min((W - gap * (cols - 1)) / cols, ((H - gap * (rows - 1)) / rows) * ratio);
      best = Math.max(best, w);
    }
    grid.style.setProperty('--tw', Math.max(120, Math.floor(best)) + 'px');
    grid.style.setProperty('--ta', ratio === 1 ? '1' : '4 / 3');
    grid.classList.toggle('square', ratio === 1);
  }
  window.addEventListener('resize', layout);

  // ---------- the companions, moving (and making their little sounds) ----------
  function fresh(now) {
    return { act: '', frame: 0, next: now + rand(300, 1500), run: 0, thinking: false, blinkAt: now + rand(1000, 5000), blinkTill: 0, rest: '', restUntil: 0, seed: rand(0, 4000), src: '' };
  }

  /** Where a tile sits, from -1 (left) to 1 (right), so its sounds come from there. */
  function panOf(id) {
    const el = root.querySelector(`[data-tile="${id}"]`);
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return ((r.left + r.width / 2) / window.innerWidth * 2 - 1) * 0.7;
  }

  /** The next little move: a key, a pencil stroke, a page. Plays its sound if that one is on. */
  function advance(a, p, now) {
    const snd = st().callSounds;
    const kind = ACTS[p.act].sound;
    const loud = snd.on && snd[kind];
    if (p.act === 'reading') {
      if (a.frame === 1) { a.frame = 0; a.next = now + rand(8000, 20000); return; }
      a.frame = 1;
      a.next = now + 700;
      if (loud) Snd.play('pages', panOf(p.id));
      return;
    }
    // Typing and writing come in bursts, with a little pause to think in between.
    if (a.run <= 0) {
      if (!a.thinking) { a.thinking = true; a.next = now + (p.act === 'typing' ? rand(700, 2600) : rand(900, 3200)); return; }
      a.thinking = false;
      a.run = p.act === 'typing' ? 6 + Math.floor(rand(0, 20)) : 3 + Math.floor(rand(0, 8));
    }
    a.run--;
    if (p.act === 'typing') {
      a.frame = a.frame ? 0 : 1;
      a.next = now + rand(90, 170);
      if (loud) Snd.play('keys', panOf(p.id), a.run === 0 && Math.random() < 0.6);
    } else {
      a.frame = (a.frame + 1) % 3;
      a.next = now + rand(230, 420);
      if (loud) Snd.play('pencil', panOf(p.id));
    }
  }

  function frameSrc(p, now) {
    let a = anim.get(p.id);
    if (!a) { a = fresh(now); anim.set(p.id, a); }
    if (a.act !== p.act) Object.assign(a, { act: p.act, frame: 0, run: 0, thinking: false, next: now + (p.act === 'reading' ? rand(2000, 9000) : rand(300, 1500)) });
    let eyes = 'open';
    let look = 0;
    let pose = 'idle';
    let prop = '';
    let frame = 0;
    if (working()) {
      prop = ACTS[p.act].prop;
      if (now >= a.next) advance(a, p, now);
      frame = a.frame;
      if (p.act === 'reading') look = Math.floor((now + a.seed) / 1300) % 2 ? 1 : -1; // eyes follow the lines
    } else if (resting()) {
      // a warm drink, or a big stretch
      if (!a.rest || now >= a.restUntil) { a.rest = Math.random() < 0.65 ? 'mug' : 'stretch'; a.restUntil = now + rand(9000, 18000); }
      eyes = 'happy';
      if (a.rest === 'mug') { prop = 'mug'; frame = Math.floor((now + a.seed) / 700) % 2; } else pose = Math.floor((now + a.seed) / 800) % 2 ? 'paw' : 'idle';
    } else if (state.focus.paused) {
      prop = ACTS[p.act].prop; // still at the desk, waiting for you
    } else {
      // before you start: a wave hello now and then
      const t = (now + a.seed) % 5000;
      pose = t < 1800 && Math.floor(t / 300) % 2 ? 'paw' : 'idle';
    }
    if (eyes === 'open') {
      if (now >= a.blinkAt) { a.blinkTill = now + 150; a.blinkAt = now + rand(2500, 6500); }
      if (now < a.blinkTill) eyes = 'blink';
    }
    if (talk && talk.id === p.id) eyes = 'happy';
    a.src = UI.petURL(state, 4, { pet: p.pet, eyes, look: eyes === 'open' ? look : 0, pose, prop, propFrame: frame });
    return a.src;
  }

  function step() {
    const now = Date.now();
    for (const p of crew) {
      const before = anim.get(p.id) && anim.get(p.id).src;
      const src = frameSrc(p, now);
      if (src !== before) {
        const img = root.querySelector(`[data-tile="${p.id}"] .pet-img`);
        if (img) img.src = src;
      }
    }
  }
  setInterval(step, 50);

  // ---------- talking ----------
  function paintTalk() {
    for (const p of crew) {
      if (p.kind !== 'pet') continue;
      const el = root.querySelector(`[data-tile="${p.id}"]`);
      if (!el) continue;
      const on = !!talk && talk.id === p.id;
      el.classList.toggle('talking', on);
      const b = el.querySelector('.bubble');
      b.classList.toggle('on', on);
      b.textContent = on ? talk.line : '';
      const tag = el.querySelector('.tag');
      const w = tag.querySelector('.wave');
      if (on && !w) tag.insertAdjacentHTML('beforeend', '<i class="wave" aria-hidden="true"><s></s><s></s><s></s></i>');
      if (!on && w) w.remove();
    }
  }
  /** Someone says something kind, and does a little hop. Your own companion, unless `who` says otherwise. */
  function cheer(text, who) {
    const pets = crew.filter((p) => p.kind === 'pet');
    if (!pets.length) return;
    const p = pets.find((x) => x.id === who) || (text ? pets[0] : pets[Math.floor(Math.random() * pets.length)]);
    const list = resting() ? G.LINES.breakCheer : G.LINES.focusCheer;
    talk = { id: p.id, line: text || G.pick(list, st().userName) };
    mem.last = Date.now();
    hop = p.id;
    paintTalk();
    const el = root.querySelector(`[data-tile="${p.id}"]`);
    if (el) { el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop'); }
    setTimeout(() => { hop = ''; const e = root.querySelector(`[data-tile="${p.id}"]`); if (e) e.classList.remove('hop'); }, 600);
    clearTimeout(talkTimer);
    talkTimer = setTimeout(() => { talk = null; paintTalk(); }, 6000);
  }

  // ---------- buttons ----------
  function sounds(patch) {
    api.dispatch({ type: 'settings/update', patch: { callSounds: patch } });
  }
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    Snd.wake().then((ok) => { if (ok && root.querySelector('.wake')) render(); });
    if (!el) {
      if (mixerOpen && !e.target.closest('.mixer')) { mixerOpen = false; render(); }
      return;
    }
    switch (el.dataset.act) {
      case 'start': api.dispatch({ type: 'focus/start' }); break;
      case 'pause': api.dispatch({ type: 'focus/pause' }); break;
      case 'resume': api.dispatch({ type: 'focus/resume' }); break;
      case 'skip': api.dispatch({ type: 'focus/skip' }); break;
      case 'sound': sounds({ on: !st().callSounds.on }); break;
      case 'mixer': mixerOpen = !mixerOpen; render(); break;
      case 'wake': break;
      case 'cheer': cheer('', el.dataset.tile); break;
      case 'leave':
        if (state.focus.phase !== 'idle') api.dispatch({ type: 'focus/stop' });
        api.command('closeCall');
        break;
      default: break;
    }
  });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.snd) {
      sounds({ [t.dataset.snd]: t.checked });
      if (t.checked) Snd.wake().then(() => Snd.play(t.dataset.snd, 0)); // a little sample of it
    } else if ('vol' in t.dataset) {
      sounds({ volume: Number(t.value) });
      Snd.wake().then(() => Snd.play('keys', 0));
    }
  });
  // The volume follows the slider while you drag it (it's saved when you let go).
  root.addEventListener('input', (e) => { if ('vol' in e.target.dataset) Snd.setVolume(Number(e.target.value) / 100); });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    if (e.key === 'Escape' && mixerOpen) { mixerOpen = false; render(); }
    if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) sounds({ on: !st().callSounds.on });
  });

  // ---------- keeping up with the timer ----------
  api.onState((s) => {
    const was = state.focus.phase;
    state = s;
    Snd.setVolume(st().callSounds.volume / 100);
    render();
    if (was !== s.focus.phase) {
      if (s.focus.phase === 'work') cheer("Let's do this! We're all here with you.");
      else if (s.focus.phase === 'idle') cheer(was === 'work' ? 'Great session! Rest up.' : `Ready for round ${(s.focus.round || 0) + 1}?`);
      else cheer();
    }
  });
  setInterval(() => {
    const c = root.querySelector('[data-clock]');
    if (c) c.textContent = UI.mmss(left());
    const b = root.querySelector('[data-bar]');
    if (b) b.style.width = pct() + '%';
    if (state.focus.phase !== 'idle') document.title = `${UI.mmss(left())} · Study call`;
    // Encouragement halfway, near the end, and every 5 minutes while you focus, from anyone in the call.
    const due = UI.focusCheerDue(state, mem);
    if (due) cheer(due, G.pick(crew.filter((p) => p.kind === 'pet').map((p) => p.id)));
    // The others swap what they're studying now and then.
    const now = people();
    if (now.length !== crew.length || now.some((p, i) => crew[i].id !== p.id || crew[i].act !== p.act)) render();
    else {
      for (const p of crew) {
        const el = root.querySelector(`[data-tile="${p.id}"] [data-doing]`);
        const text = p.kind === 'pet' ? doing(p) : null;
        if (el && text && el.textContent !== text) el.textContent = text;
      }
    }
  }, 1000);
  // In the browser there's no app in the background to move the timer on, so the call does it.
  if (api.preview) {
    setInterval(() => {
      const f = state.focus;
      if (f.phase !== 'idle' && !f.paused && f.endsAt && Date.now() >= f.endsAt - 500) api.dispatch({ type: 'focus/tick' });
    }, 1000);
  }

  Snd.setVolume(st().callSounds.volume / 100);
  Snd.onChange(() => render()); // the sound started (or stopped): show or hide the "tap to hear" note
  render();
  if (state.focus.phase === 'work') setTimeout(() => cheer("Hi! We're all studying with you."), 400);
})();
