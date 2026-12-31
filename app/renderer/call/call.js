// The study call: you and your companions, studying together like a video call.
// Each companion has a tile of its own and studies in its own way (typing, reading,
// writing notes), with the soft sound of pages turning and calm lofi music if you like. On breaks it's cocoa and stretches.
// The tiles come from a list of people, so friends could join one day; for now it's
// you and your companions, all on this computer.
(async function () {
  const api = window.companion;
  const G = window.LCGame;
  const A = window.LCActions;
  const Snd = window.LCStudySounds;
  const Lofi = window.LCLofi;
  const Scenes = window.LCCallScenes;
  const { esc, icon } = window.UI;

  const root = document.getElementById('app');
  let state = await api.getState();
  let crew = [];
  let pop = ''; // the pop-up open above the call bar: 'mixer', 'scene' or none
  let talk = null; // { id, line, until }: who's talking right now
  let talkTimer = null;
  let hop = '';
  const mem = { last: Date.now() }; // when the last cheer was (see UI.focusCheerDue)
  const anim = new Map(); // what each companion is doing this moment

  const ACTS = {
    typing: { prop: 'typing', doing: 'is typing', sound: '' }, // typing is quiet
    reading: { prop: 'reading', doing: 'is reading', sound: 'pages' },
    writing: { prop: 'notes', doing: 'is writing notes', sound: '' }, // writing is quiet
  };
  // What they chat about in the call: what they're doing, a cheer for you, or a word to a friend.
  // {name} is you, {friend} another companion in the call.
  const CHAT = {
    typing: ['Typing up my notes. Clack clack!', 'Just finished a whole paragraph!', 'My essay is coming along nicely.', 'Oops, a typo. Fixed it!', 'Almost done with this page!', 'Saving my work. Safety first!'],
    reading: ['This chapter is really good.', 'Just turned another page!', 'Learning so much from this book.', 'Hmm, let me read that bit again.', 'Only a few pages left in this chapter!', 'Ooh, I didn\'t know that!'],
    writing: ['Writing it all down so I remember.', 'My notes are looking so neat!', 'Just drew a little diagram.', 'Underlining the important bits!', 'One more page of notes to go.', 'Colour coding my notes. So pretty!'],
    cheer: ['You\'re doing great, {name}!', 'Keep going, {name}. We\'re right here.', 'So proud of how hard you\'re working!', 'Look at us, all studying together!', 'You\'ve got this!', 'Little steps add up, {name}!', 'Nice and steady. You\'re doing so well.'],
    friend: ['{friend}, can I borrow a pencil?', 'Hey {friend}, you\'re working so hard!', '{friend}, want to swap notes later?', 'How\'s it going, {friend}?', '{friend}, you\'re so focused today!'],
    mug: ['Mmm, this cocoa is so warm.', 'Cocoa break! The best kind of break.', 'Careful, {name}, it\'s hot!', 'A little sip, then back to work.'],
    stretch: ['Big stretch! Ahh, that\'s better.', 'Stretch with me, {name}!', 'Reach up high! Now wiggle!', 'My back says thank you.'],
    rest: ['Good work, {name}! Enjoy your break.', 'Rest your eyes a little.', 'Grab some water, {name}!', 'That was a great round!'],
    idle: ['Hi {name}! Ready when you are.', 'Press start and we\'ll study together!', 'I brought my notes!', 'What are we studying today, {name}?', 'Snacks ready, books open!'],
    paused: ['I\'ll wait right here for you.', 'Take your time, {name}.', 'No rush. We\'ll be here!'],
  };
  const TURNS = ['writing', 'reading', 'typing'];
  const PLACES = ['cafe', 'library', 'bedroom', 'plain'];
  const PET_PLACE = { cat: 'cafe', dog: 'library', rabbit: 'bedroom', turtle: 'bedroom', penguin: 'plain' }; // where each likes to study
  const SWITCH_MS = 7 * 60000; // the others swap what they're studying every few minutes
  const SOUNDS = [['music', 'Lofi music', 'music'], ['pages', 'Pages', 'book']];

  const st = () => state.settings;
  const rand = (a, b) => a + Math.random() * (b - a);
  const working = () => state.focus.phase === 'work' && !state.focus.paused;
  const resting = () => (state.focus.phase === 'short' || state.focus.phase === 'long') && !state.focus.paused;

  /** Everyone in the call: you first, on camera as the companion you're with, then everyone else. Friends who
   *  haven't moved in yet come too (after the ones who have), so the call never feels empty. */
  function people() {
    const s = st();
    const others = state.unlocked.pets.concat(G.PET_ORDER).filter((p, i, all) => p !== s.activePet && G.PETS[p] && all.indexOf(p) === i);
    const turn = Math.floor(Date.now() / SWITCH_MS);
    // Each friend studies in their own favourite place. One who'd be in the same place as you goes somewhere else:
    // wherever the fewest people are.
    const homes = others.map((p) => PET_PLACE[p] || 'plain');
    const count = (x) => [s.callScene].concat(homes).filter((h) => h === x).length;
    const places = homes.map((h) => (h === s.callScene && h !== 'plain'
      ? PLACES.filter((x) => x !== s.callScene).sort((a, b) => count(a) - count(b))[0] : h));
    // you study the way you picked in Study mode; the others take turns
    return [{ id: 'you', kind: 'you', pet: s.activePet, name: s.userName || 'You', act: s.studyProp === 'book' ? 'reading' : 'typing', scene: s.callScene }]
      .concat(others.map((p, i) => ({
        id: p, kind: 'pet', pet: p, name: s.petNames[p] || G.PETS[p].name, act: TURNS[(i + turn) % TURNS.length], scene: places[i],
      })));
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
  /** The class and style for a tile's background: a place (café, library, bedroom), or a plain wall in its colour. */
  /** Your wall: the colour you picked, or your companion's. */
  const myWall = () => st().callWall || tint(st().activePet);
  function place(p) {
    const wall = p.kind === 'you' ? myWall() : tint(p.pet);
    const bg = Scenes.url(p.scene, { night: UI.modeOf(state) === 'dark', tint: wall });
    return { cls: bg ? 'scene' : '', style: `--tint:${wall}${bg ? `;--scene:url(${bg})` : ''}` };
  }
  const WALL_NAMES = ['Mint', 'Sky blue', 'Pink', 'Butter', 'Peach', 'Lilac', 'Aqua', 'Oat'];

  function tileHTML(p) {
    const a = anim.get(p.id);
    const bg = place(p);
    if (p.kind === 'you') {
      // your camera: the companion you're with, studying along with you
      return `<div class="tile pet you ${bg.cls}" data-tile="you" style="${bg.style}" role="group" aria-label="${esc(p.name)} (you), ${youDoing()}">
        <img class="pet-img" src="${a && a.src ? a.src : frameSrc(p, Date.now())}" alt="">
        <span class="tag"><b>${esc(p.name)}</b><span data-doing>${st().userName ? '(you) · ' : ''}${youDoing()}</span></span>
      </div>`;
    }
    const talking = talk && talk.id === p.id;
    return `<button type="button" class="tile pet ${bg.cls} ${talking ? 'talking' : ''} ${hop === p.id ? 'hop' : ''}" data-tile="${p.id}" data-act="cheer" style="${bg.style}" aria-label="${esc(p.name)} ${doing(p)}. Click for a cheer.">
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
    const blocked = snd.on && (working() || (resting() && snd.music)) && Snd.blocked();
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
      ${blocked ? `<button class="wake" data-act="wake">${icon('sound')} Tap to hear the ${snd.music ? 'music' : 'study sounds'}</button>` : ''}
      <footer class="bar">
        <div class="ctrls">
          <button class="cbtn ${snd.on ? '' : 'off'}" data-act="sound" aria-pressed="${snd.on}" aria-label="Study sounds ${snd.on ? 'on' : 'off'}" title="Study sounds (M)">${icon(snd.on ? 'sound' : 'mute')}<span>${snd.on ? 'Sound' : 'Muted'}</span></button>
          <button class="cbtn ${pop === 'mixer' ? 'open' : ''}" data-act="mixer" aria-expanded="${pop === 'mixer'}" aria-controls="mixer" title="Choose the sounds">${icon('sliders')}<span>Mixer</span></button>
          <button class="cbtn ${pop === 'scene' ? 'open' : ''}" data-act="scenes" aria-expanded="${pop === 'scene'}" aria-controls="scenes" title="Choose your background">${icon('image')}<span>Background</span></button>
          ${ctrls}
        </div>
        <button class="leave" data-act="leave" title="${idle ? 'Close the call' : 'Leave the call and stop the timer'}">${icon('phone')}<span>Leave</span></button>
        ${pop === 'mixer' ? mixerHTML() : pop === 'scene' ? scenesHTML() : ''}
      </footer>
    </div>`;
  }

  function mixerHTML() {
    const snd = st().callSounds;
    return `<div class="mixer" id="mixer" role="group" aria-label="Music and study sounds">
      <div class="mix-head"><b>Music and sounds</b><span>While you focus</span></div>
      ${SOUNDS.map(([k, l, ic]) => `<label class="mix-row ${snd[k] ? 'on' : ''}">${icon(ic)}<span>${l}</span>
        <input type="checkbox" class="toggle" data-snd="${k}" ${snd[k] ? 'checked' : ''}><i aria-hidden="true"></i></label>`).join('')}
      <label class="mix-vol">${icon('sound')}<span class="sr">Volume</span>
        <input type="range" id="call-vol" min="0" max="100" step="5" value="${snd.volume}" data-vol aria-label="Volume"></label>
    </div>`;
  }

  function scenesHTML() {
    const s = st();
    const night = UI.modeOf(state) === 'dark';
    return `<div class="mixer scenes" id="scenes" role="group" aria-label="Your background">
      <div class="mix-head"><b>Your background</b></div>
      <div class="scene-grid">${A.CALL_SCENES.map((id) => {
        const on = s.callScene === id;
        const bg = Scenes.url(id, { night, tint: myWall() });
        return `<button type="button" class="scene-opt ${on ? 'on' : ''}" data-act="scene" data-scene="${id}" aria-pressed="${on}">
          <span class="scene-pic" style="--tint:${myWall()}${bg ? `;background-image:url(${bg})` : ''}"></span><span>${esc(Scenes.NAMES[id])}</span></button>`;
      }).join('')}</div>
      ${s.callScene === 'plain' || s.callScene === 'bedroom' ? `<div class="walls"><span>Wall colour</span>
        <div class="swatches">${A.CALL_WALLS.map((c, i) => {
          const on = c === myWall();
          return `<button type="button" class="swatch ${on ? 'on' : ''}" data-act="wall" data-wall="${c}" style="--c:${c}" aria-pressed="${on}" aria-label="${WALL_NAMES[i]}" title="${WALL_NAMES[i]}"></button>`;
        }).join('')}</div></div>` : ''}
    </div>`;
  }

  function render() {
    crew = people();
    UI.applyTheme(state);
    UI.keepInputs(root, () => { root.innerHTML = html(); });
    layout();
    document.title = state.focus.phase === 'idle' ? 'Shelldule: study call' : `${UI.mmss(left())} · Study call`;
    music();
  }

  /** The lofi music plays while you focus and on breaks (it fades in and out), if it's on. */
  function music() {
    const snd = st().callSounds;
    Lofi.set(snd.on && snd.music && (working() || resting()));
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
    return { act: '', frame: 0, next: now + rand(300, 1500), run: 0, thinking: false, word: 0, blinkAt: now + rand(1000, 5000), blinkTill: 0, rest: '', restUntil: 0, seed: rand(0, 4000), src: '' };
  }

  /** Where a tile sits, from -1 (left) to 1 (right), so its sounds come from there. */
  function panOf(id) {
    const el = root.querySelector(`[data-tile="${id}"]`);
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    return ((r.left + r.width / 2) / window.innerWidth * 2 - 1) * 0.7;
  }

  /** The next little move: a key, a pen stroke, a page. Plays its sound if it has one (only pages do) and it's on. */
  function advance(a, p, now) {
    const snd = st().callSounds;
    const kind = ACTS[p.act].sound;
    const loud = !!kind && snd.on && snd[kind];
    // The tiles only move every 50 ms, so each sound is timed to when its move was due: the rhythm stays smooth.
    const due = now - a.next > 250 ? now : a.next;
    const at = Math.max(0, (due - now) / 1000 + 0.05);
    if (p.act === 'reading') {
      if (a.frame === 1) { a.frame = 0; a.next = due + rand(8000, 20000); return; }
      a.frame = 1;
      a.next = due + 700;
      if (loud) Snd.play('pages', panOf(p.id), false, at);
      return;
    }
    // Typing flows on in long runs with short pauses (and a longer think now and then); writing comes in little bursts.
    if (a.run <= 0) {
      if (!a.thinking) {
        a.thinking = true;
        a.next = due + (p.act === 'typing' ? (Math.random() < 0.15 ? rand(1600, 3200) : rand(500, 1100)) : rand(900, 3200));
        return;
      }
      a.thinking = false;
      a.run = p.act === 'typing' ? 16 + Math.floor(rand(0, 30)) : 4 + Math.floor(rand(0, 9));
    }
    a.run--;
    if (p.act === 'typing') {
      a.frame = a.frame ? 0 : 1;
      // a word, then the space bar
      a.word = (a.word || 0) - 1;
      const space = a.word < 0;
      if (space) a.word = 2 + Math.floor(rand(0, 6));
      a.next = due + (space ? rand(300, 420) : Math.random() < 0.15 ? rand(150, 200) : rand(230, 350)); // steady and unhurried
    } else {
      a.frame = (a.frame + 1) % 3;
      a.next = due + rand(160, 340);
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
    nextChat = Date.now() + 6000 + chatGap();
  }

  // ---------- chatting: every so often someone says something ----------
  let nextChat = Date.now() + 3000;
  /** How long until someone chats again: now and then while you focus, more often on breaks. */
  function chatGap() {
    if (state.focus.paused) return rand(30000, 50000);
    if (working()) return rand(20000, 40000);
    if (resting()) return rand(8000, 15000);
    return rand(7000, 12000);
  }
  /** One of them says what they're doing, cheers you on, or has a word with a friend. */
  function chat() {
    const pets = crew.filter((p) => p.kind === 'pet');
    if (!pets.length) return;
    const p = pets[Math.floor(Math.random() * pets.length)];
    const friends = pets.filter((x) => x !== p);
    let list = CHAT.idle;
    if (state.focus.paused) list = CHAT.paused;
    else if (working()) {
      const r = Math.random();
      list = r < 0.5 ? CHAT[p.act] : r < 0.82 || !friends.length ? CHAT.cheer : CHAT.friend;
    } else if (resting()) {
      const a = anim.get(p.id);
      list = Math.random() < 0.7 ? CHAT[a && a.rest === 'stretch' ? 'stretch' : 'mug'] : CHAT.rest;
    }
    let line = G.pick(list, st().userName);
    if (line.includes('{friend}')) line = line.replace(/\{friend\}/g, friends.length ? friends[Math.floor(Math.random() * friends.length)].name : 'friend');
    cheer(line, p.id);
  }

  // ---------- buttons ----------
  function sounds(patch) {
    api.dispatch({ type: 'settings/update', patch: { callSounds: patch } });
  }
  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    Snd.wake().then((ok) => { if (ok && root.querySelector('.wake')) render(); });
    if (!el) {
      if (pop && !e.target.closest('.mixer')) { pop = ''; render(); }
      return;
    }
    switch (el.dataset.act) {
      case 'start': api.dispatch({ type: 'focus/start' }); break;
      case 'pause': api.dispatch({ type: 'focus/pause' }); break;
      case 'resume': api.dispatch({ type: 'focus/resume' }); break;
      case 'skip': api.dispatch({ type: 'focus/skip' }); break;
      case 'sound': sounds({ on: !st().callSounds.on }); break;
      case 'mixer': pop = pop === 'mixer' ? '' : 'mixer'; render(); break;
      case 'scenes': pop = pop === 'scene' ? '' : 'scene'; render(); break;
      case 'scene': api.dispatch({ type: 'settings/update', patch: { callScene: el.dataset.scene } }); break;
      case 'wall': api.dispatch({ type: 'settings/update', patch: { callWall: el.dataset.wall } }); break;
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
      if (t.checked && t.dataset.snd !== 'music') Snd.wake().then(() => Snd.play(t.dataset.snd, 0)); // a little sample of it
    } else if ('vol' in t.dataset) {
      sounds({ volume: Number(t.value) });
      if (!Lofi.playing()) Snd.wake().then(() => Snd.play('pages', 0)); // with the music on, you can already hear it
    }
  });
  // The volume follows the slider while you drag it (it's saved when you let go).
  root.addEventListener('input', (e) => { if ('vol' in e.target.dataset) Snd.setVolume(Number(e.target.value) / 100); });
  document.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    if (e.key === 'Escape' && pop) { pop = ''; render(); }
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
    else if (!talk && Date.now() >= nextChat) chat();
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
