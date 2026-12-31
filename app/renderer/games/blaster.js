// Snack Blaster: grumpy gloomies drift toward your house, raining on the yard.
// Aim with the mouse and click (or hold) to throw snacks: one snack cheers a gloomy right up.
// Your companion helps by sending heart sparkles at gloomies that come close.
// Every cheer fills the team meter; when it's full, press Space (or click your companion) for a Team Blast.
(async function () {
  const api = window.companion;
  const G = window.LCGame;
  const A = window.LCActions;
  const S = window.LCSprites;
  const { esc } = window.UI;

  const canvas = document.getElementById('pitch');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const banner = $('banner');
  const overlay = $('overlay');
  const hint = $('hint');
  const sayEl = $('say');
  const teamBtn = $('team');

  let state = await api.getState();
  const petName = () => state.settings.petNames[state.settings.activePet];
  const userName = () => state.settings.userName || '';

  // ---------- the yard (canvas pixels, 200 x 120) ----------
  const W = 200;
  const H = 120;
  const GROUND = 100;
  const HOUSE_EDGE = 30; // a gloomy that floats past this reaches the house
  const PET = { x: 30, y: GROUND - 36 }; // sprite top-left
  const PAW = { x: 54, y: 80 }; // where snacks fly from
  const WAVES = A.BLASTER_WAVES;
  const HEARTS = 3;
  const TEAM_MAX = 10;
  const PET_EVERY = 1400; // ms between your companion's heart sparkles
  const PET_RANGE = 78;
  const THROW_EVERY = 230; // ms between snacks while you hold the mouse

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ---------- pictures ----------
  const INK = '#4a3b47';
  function fromRows(rows, pal) {
    return rows.map((row) => [...row].map((ch) => (ch === '.' ? null : pal[ch] || null)));
  }
  function toCanvas(grid, scale = 1) {
    const c = document.createElement('canvas');
    c.width = grid[0].length * scale;
    c.height = grid.length * scale;
    S.drawGrid(c.getContext('2d'), grid, 0, 0, scale);
    return c;
  }
  // A grumpy little rain cloud, and the same cloud once it's cheered up.
  const GRUMPY = [
    '....oooo.oo...',
    '..ooGGGGoGGo..',
    '.oGGGGGGGGGGo.',
    'oGGbGGGGGGbGGo',
    'oGGGbbGGGbbGGo',
    'oGGGeGGGGeGGGo',
    'oGGGGGGGGGGGGo',
    'oGGGGGmmmGGGGo',
    '.oGGGmGGGmGGo.',
    '..oggggggggo..',
    '...oooooooo...',
  ];
  const HAPPY = [
    '....oooo.oo...',
    '..ooCCCCoCCo..',
    '.oCCCCCCCCCCo.',
    'oCCCCCCCCCCCCo',
    'oCCCeCCCCeCCCo',
    'oCCeCeCCeCeCCo',
    'oCpCCCCCCCCpCo',
    'oCCCCmCCmCCCCo',
    '.oCCCCmmCCCCo.',
    '..occccccco..',
    '...oooooooo...',
  ].map((r) => (r.length < 14 ? r + '.'.repeat(14 - r.length) : r));
  const gloomPal = { o: '#5a5370', G: '#a39dbf', g: '#8a84a8', b: '#2e2840', e: '#2e2840', m: '#2e2840' };
  const flashPal = { o: '#5a5370', G: '#ffffff', g: '#eeeaff', b: '#2e2840', e: '#2e2840', m: '#2e2840' };
  const HAPPY_COLORS = [['#ffc4d6', '#f3a6bf'], ['#bfe0ff', '#9fcaf5'], ['#c6f0dc', '#a6dcc2'], ['#fff0a8', '#f2dc7e'], ['#e2d4ff', '#c9b6f5']];
  const ART = {
    grumpy: toCanvas(fromRows(GRUMPY, gloomPal)),
    grumpyBig: toCanvas(fromRows(GRUMPY, gloomPal), 2),
    flash: toCanvas(fromRows(GRUMPY, flashPal)),
    flashBig: toCanvas(fromRows(GRUMPY, flashPal), 2),
    happy: HAPPY_COLORS.map(([C, c]) => toCanvas(fromRows(HAPPY, { o: '#7a6a80', C, c, e: INK, m: INK, p: '#ff8fa8' }))),
    happyBig: HAPPY_COLORS.map(([C, c]) => toCanvas(fromRows(HAPPY, { o: '#7a6a80', C, c, e: INK, m: INK, p: '#ff8fa8' }), 2)),
    heart: toCanvas(fromRows(['.hh.hh.', 'hHHhHHh', 'hHHHHHh', '.hHHHh.', '..hHh..', '...h...'], { h: '#e0557e', H: '#ff8fb1' })),
  };
  const snackPics = new Map();
  function snackPic(id) {
    if (!snackPics.has(id)) {
      const g = S.picture('treat', id);
      snackPics.set(id, g ? toCanvas(g) : null);
    }
    return snackPics.get(id);
  }
  const petCache = new Map();
  function petSprite(o) {
    const s = state.settings;
    const opts = { pet: s.activePet, design: s.petDesigns[s.activePet], outfit: A.activeOutfit(state, s.activePet), eyes: o.eyes || 'open', mouth: o.mouth, look: o.look || 0, pose: o.pose || 'idle' };
    const key = JSON.stringify(opts);
    if (!petCache.has(key)) {
      if (petCache.size > 40) petCache.clear();
      petCache.set(key, toCanvas(S.compose(opts)));
    }
    return petCache.get(key);
  }

  // ---------- game state ----------
  let phase = 'intro'; // intro | play | between | end
  let g = null;
  let aim = { x: 110, y: 50 };
  let firing = false;
  let lastThrow = 0;
  let lastFrame = 0;
  let petFace = null; // { eyes, mouth, pose, until }
  let shake = 0;
  let timers = [];
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  function waveSetup(n) {
    return {
      count: 4 + n * 3,
      speed: 10 + n * 3,
      gap: Math.max(480, 1550 - n * 210),
      big: n >= 3 ? 0.14 + (n - 3) * 0.08 : 0,
      zig: n >= 2 ? 0.2 + (n - 2) * 0.12 : 0,
    };
  }

  function newGame() {
    return { wave: 0, cleared: 0, hearts: HEARTS, cheered: 0, team: 0, toSpawn: 0, spawnAt: 0, setup: null, gloomies: [], snacks: [], sparkles: [], parts: [], petShotAt: 0, streak: 0 };
  }

  // ---------- talking ----------
  let sayTimer = null;
  function say(text, ms = 2200) {
    sayEl.textContent = text;
    sayEl.hidden = false;
    sayEl.style.animation = 'none';
    void sayEl.offsetWidth;
    sayEl.style.animation = '';
    clearTimeout(sayTimer);
    sayTimer = setTimeout(() => { sayEl.hidden = true; }, ms);
  }
  const you = () => (userName() ? `, ${userName()}` : '');
  const LINES = {
    start: () => ["Let's cheer them up together!", 'Snacks ready? Here they come!', "Gloomies ahead! Let's share some snacks!"],
    nice: () => ['Nice throw!', `Great aim${you()}!`, 'Yum, they love it!', 'Got one!', "You're so good at this!"],
    help: () => ['Heart sparkle!', 'I got this one!', 'Pew pew, hearts!'],
    ouch: () => ['Oh no, one got through!', 'Brr, gloomy rain on the roof!', "Eep! Let's get the next one!"],
    ready: () => [`Team Blast is ready! Press Space or click me!`],
    blast: () => ['TEAM BLAST! Everyone smile!', 'Together! Sunshine for all!'],
  };
  const line = (k) => pick(LINES[k]());

  function setFace(face, ms) { petFace = Object.assign({}, face, { until: performance.now() + ms }); }
  function showBanner(text, kind, ms = 1100) {
    banner.textContent = text;
    banner.className = kind || '';
    banner.hidden = false;
    banner.style.animation = 'none';
    void banner.offsetWidth;
    banner.style.animation = '';
    later(ms, () => { banner.hidden = true; });
  }

  // ---------- header and footer ----------
  function renderHud() {
    $('pet-name').textContent = petName();
    $('wave').textContent = `${g ? Math.max(1, Math.min(WAVES, g.wave || 1)) : 1} / ${WAVES}`;
    $('score').textContent = g ? g.cheered : 0;
    const left = g ? g.hearts : HEARTS;
    $('hearts').innerHTML = Array.from({ length: HEARTS }, (_, i) => `<i class="${i < left ? '' : 'gone'}"></i>`).join('');
    const team = g ? g.team : 0;
    $('team-fill').style.width = `${(team / TEAM_MAX) * 100}%`;
    const ready = !!g && phase === 'play' && team >= TEAM_MAX;
    teamBtn.classList.toggle('ready', ready);
    teamBtn.disabled = !ready;
    teamBtn.querySelector('.label').textContent = ready ? 'Team Blast! (Space)' : 'Team Blast';
  }
  function setHint(html) { hint.innerHTML = html; }

  // ---------- waves ----------
  function startWave() {
    g.wave++;
    g.setup = waveSetup(g.wave);
    g.toSpawn = g.setup.count;
    g.spawnAt = performance.now() + 900;
    phase = 'play';
    renderHud();
    showBanner(g.wave === WAVES ? 'LAST WAVE!' : `WAVE ${g.wave}`, 'good');
    if (g.wave === 1) later(500, () => say(line('start')));
    else if (g.wave === 3) later(700, () => say('Big gloomies need a few snacks!', 2600));
  }
  function spawn(now) {
    const st = g.setup;
    const big = Math.random() < st.big;
    const w = big ? 28 : 14;
    const h = big ? 22 : 11;
    const y = rand(8, GROUND - h - 16);
    g.gloomies.push({
      x: W + 4, y, baseY: y, w, h, big, hp: big ? 3 : 1, speed: st.speed * (big ? 0.7 : rand(0.85, 1.2)),
      zig: !big && Math.random() < st.zig, t: rand(0, 6), flash: 0, mood: 'grumpy', color: 0, life: 0,
    });
    g.toSpawn--;
    g.spawnAt = now + st.gap * rand(0.7, 1.3);
  }
  function waveDone() {
    if (g.toSpawn > 0) return false;
    return !g.gloomies.some((x) => x.mood === 'grumpy');
  }
  function clearWave() {
    phase = 'between';
    g.cleared = g.wave;
    firing = false;
    renderHud();
    if (g.wave >= WAVES) {
      showBanner('YARD SAVED!', 'good', 1600);
      later(1500, () => finish('win'));
      return;
    }
    showBanner('WAVE CLEARED!', 'good', 1300);
    setFace({ eyes: 'happy', mouth: 'open', pose: 'paw' }, 1200);
    say(pick([`Wave ${g.wave} done! Ready for more?`, 'Yay! The sun is peeking out!', 'Woohoo! Next wave!']));
    later(1900, startWave);
  }

  // ---------- actions ----------
  function throwSnack(now) {
    if (phase !== 'play' || now - lastThrow < THROW_EVERY) return;
    lastThrow = now;
    const dx = aim.x - PAW.x;
    const dy = aim.y - PAW.y;
    const d = Math.hypot(dx, dy) || 1;
    const speed = 170;
    const treats = state.unlocked.treats && state.unlocked.treats.length ? state.unlocked.treats : ['cookie'];
    g.snacks.push({ x: PAW.x, y: PAW.y, vx: (dx / d) * speed, vy: (dy / d) * speed, pic: pick(treats), spin: 0 });
    setFace({ pose: 'paw', eyes: 'open', mouth: 'open', look: dx > 0 ? 1 : -1 }, 160);
  }
  function cheerUp(gl, by) {
    gl.mood = 'happy';
    gl.color = Math.floor(Math.random() * HAPPY_COLORS.length);
    gl.life = 0;
    g.cheered++;
    g.team = Math.min(TEAM_MAX, g.team + 1);
    const cx = gl.x + gl.w / 2;
    const cy = gl.y + gl.h / 2;
    for (let i = 0; i < (gl.big ? 12 : 7); i++) {
      const a = rand(0, Math.PI * 2);
      g.parts.push({ x: cx, y: cy, vx: Math.cos(a) * rand(14, 34), vy: Math.sin(a) * rand(14, 34) - 8, life: 0, max: rand(0.45, 0.8), c: pick(['#ffd66e', '#ff8fb1', '#9fe3c6', '#a9cdff', '#ffffff']) });
    }
    if (by === 'you') {
      g.streak++;
      if (g.streak % 5 === 0) say(line('nice'), 1600);
    }
    if (g.team === TEAM_MAX && by !== 'blast') say(line('ready'), 2600);
    renderHud();
  }
  // Only gloomies all the way inside the box can be cheered up.
  const inBox = (gl) => gl.x >= 0 && gl.x + gl.w <= W && gl.y >= 0;
  function hit(gl, by) {
    if (gl.mood !== 'grumpy' || !inBox(gl)) return;
    gl.hp--;
    gl.flash = 0.12;
    if (gl.hp <= 0) cheerUp(gl, by);
  }
  function teamBlast() {
    if (phase !== 'play' || !g || g.team < TEAM_MAX) return;
    g.team = 0;
    showBanner('TEAM BLAST!', 'good', 1200);
    say(line('blast'), 2000);
    setFace({ eyes: 'happy', mouth: 'open', pose: 'paw' }, 1400);
    shake = 0.25;
    const cx = PET.x + 16;
    const cy = PET.y + 14;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      g.parts.push({ x: cx, y: cy, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, life: 0, max: 0.9, c: i % 2 ? '#ff8fb1' : '#ffd66e', big: true });
    }
    for (const gl of g.gloomies) if (gl.mood === 'grumpy' && inBox(gl)) { gl.hp = 1; hit(gl, 'blast'); }
    renderHud();
  }
  function petHelp(now) {
    if (now - g.petShotAt < PET_EVERY) return;
    const cx = PET.x + 16;
    const cy = PET.y + 12;
    let best = null;
    let bestD = PET_RANGE;
    for (const gl of g.gloomies) {
      if (gl.mood !== 'grumpy' || !inBox(gl) || g.sparkles.some((s) => s.target === gl)) continue;
      const d = Math.hypot(gl.x + gl.w / 2 - cx, gl.y + gl.h / 2 - cy);
      if (d < bestD) { best = gl; bestD = d; }
    }
    if (!best) return;
    g.petShotAt = now;
    g.sparkles.push({ x: cx, y: cy, target: best });
    setFace({ eyes: 'happy', mouth: 'cat', pose: 'paw' }, 280);
    if (Math.random() < 0.18) say(line('help'), 1300);
  }

  // ---------- update ----------
  function update(now, dt) {
    if (phase === 'play') {
      if (g.toSpawn > 0 && now >= g.spawnAt) spawn(now);
      if (firing) throwSnack(now);
      petHelp(now);
    }
    if (!g) return;
    for (const gl of g.gloomies) {
      gl.t += dt;
      if (gl.flash > 0) gl.flash -= dt;
      if (gl.mood === 'grumpy') {
        gl.x -= gl.speed * dt;
        gl.y = gl.baseY + Math.sin(gl.t * (gl.zig ? 2.4 : 1.6)) * (gl.zig ? 12 : 2);
        gl.y = clamp(gl.y, 2, GROUND - gl.h - 6);
        if (gl.x < HOUSE_EDGE - gl.w / 2 && phase === 'play') {
          gl.mood = 'gone';
          g.hearts--;
          g.streak = 0;
          shake = 0.3;
          for (let i = 0; i < 10; i++) g.parts.push({ x: gl.x + gl.w / 2, y: gl.y + gl.h, vx: rand(-20, 10), vy: rand(-10, 30), life: 0, max: rand(0.4, 0.8), c: pick(['#8a84a8', '#a39dbf', '#7fb2e6']) });
          setFace({ eyes: 'squint', mouth: 'o' }, 900);
          renderHud();
          if (g.hearts <= 0) {
            phase = 'end';
            firing = false;
            showBanner('OH NO!', 'bad', 1400);
            later(1400, () => finish('lose'));
          } else say(line('ouch'), 1800);
        }
      } else if (gl.mood === 'happy') {
        gl.life += dt;
        gl.y -= 16 * dt;
        gl.x += 6 * dt;
      }
    }
    g.gloomies = g.gloomies.filter((gl) => gl.mood === 'grumpy' || (gl.mood === 'happy' && gl.life < 1.4));

    for (const sn of g.snacks) {
      sn.x += sn.vx * dt;
      sn.y += sn.vy * dt;
      sn.spin += dt;
      for (const gl of g.gloomies) {
        if (gl.mood !== 'grumpy' || !inBox(gl)) continue;
        if (sn.x > gl.x - 2 && sn.x < gl.x + gl.w + 2 && sn.y > gl.y - 2 && sn.y < gl.y + gl.h + 2) {
          hit(gl, 'you');
          sn.done = true;
          break;
        }
      }
    }
    g.snacks = g.snacks.filter((sn) => !sn.done && sn.x > -10 && sn.x < W + 10 && sn.y > -10 && sn.y < H + 10);

    for (const sp of g.sparkles) {
      const t = sp.target;
      if (!t || t.mood !== 'grumpy') { sp.done = true; continue; }
      const tx = t.x + t.w / 2;
      const ty = t.y + t.h / 2;
      const d = Math.hypot(tx - sp.x, ty - sp.y);
      if (d < 4) { hit(t, 'pet'); sp.done = true; continue; }
      sp.x += ((tx - sp.x) / d) * 120 * dt;
      sp.y += ((ty - sp.y) / d) * 120 * dt;
    }
    g.sparkles = g.sparkles.filter((sp) => !sp.done);

    for (const p of g.parts) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 40 * dt;
    }
    g.parts = g.parts.filter((p) => p.life < p.max);

    if (phase === 'play' && waveDone()) clearWave();
  }

  // ---------- drawing ----------
  function px(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }
  function drawScene(now) {
    const dark = document.documentElement.dataset.mode === 'dark';
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, dark ? '#120f24' : '#ffe6ee');
    sky.addColorStop(1, dark ? '#2a2148' : '#fff4ec');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, GROUND);
    // the sun peeks out more with every wave you clear
    const sunY = 30 - (g ? g.cleared : 0) * 4;
    if (dark) {
      // a crescent moon and a few stars at night
      // a pixel crescent: a disc with a smaller one cut out of its right side
      for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) {
        const out = (i - 6.5) ** 2 + (j - 6.5) ** 2 <= 42;
        const cut = (i - 10) ** 2 + (j - 5) ** 2 <= 30;
        if (out && !cut) px(W - 32 + i, sunY - 2 + j, 1, 1, '#fff1a8');
      }
      for (const [sx, sy] of [[20, 14], [48, 8], [76, 20], [104, 10], [150, 46], [66, 40], [128, 24], [186, 58]]) px(sx, sy, 1, 1, (Math.floor(now / 600) + sx) % 5 ? '#d7d0ff' : '#ffffff');
    } else {
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
        if ((i - 7.5) ** 2 + (j - 7.5) ** 2 <= 60) px(W - 33 + i, sunY - 1 + j, 1, 1, '#ffe38a');
      }
    }
    // hills
    for (let x = 0; x < W; x += 2) {
      const h = 10 + Math.round(Math.sin(x / 17) * 4 + Math.sin(x / 7) * 1.5);
      px(x, GROUND - h, 2, h, dark ? '#1c1735' : '#f7d9cf');
    }
    // grass and soil
    px(0, GROUND, W, H - GROUND, dark ? '#0d0b18' : '#ead2b6');
    px(0, GROUND, W, 4, dark ? '#0f2a24' : '#a8df8e');
    px(0, GROUND, W, 1, dark ? '#2dfcb0' : '#8fcf74');
    for (let x = 3; x < W; x += 7) px(x, GROUND - 1, 1, 1, dark ? '#1f5a4a' : '#7fbf66');
    // the house
    const top = GROUND - 26;
    px(1, top - 1, 26, 27, '#7a5a4e');
    px(2, top, 24, 26, dark ? '#2b2350' : '#fff4e6');
    for (let i = 0; i < 9; i++) px(14 - 3 - i * 1.5, top - 10 + i, 6 + i * 3, 1, i % 3 === 2 ? '#e48aa8' : '#f4a6bf');
    px(0, top - 1, 28, 1, '#7a5a4e');
    px(5, top + 6, 7, 6, '#7a5a4e');
    px(6, top + 7, 5, 4, dark ? '#ffe39a' : '#a9d8ff');
    px(15, GROUND - 13, 7, 13, '#7a5a4e');
    px(16, GROUND - 12, 5, 12, '#c98f62');
    px(20, GROUND - 7, 1, 1, '#ffd66e');
  }
  function drawGloomy(gl) {
    let pic;
    if (gl.mood === 'happy') pic = (gl.big ? ART.happyBig : ART.happy)[gl.color];
    else pic = gl.flash > 0 ? (gl.big ? ART.flashBig : ART.flash) : (gl.big ? ART.grumpyBig : ART.grumpy);
    if (gl.mood === 'happy') ctx.globalAlpha = Math.max(0, 1 - gl.life / 1.4);
    ctx.drawImage(pic, Math.round(gl.x), Math.round(gl.y));
    ctx.globalAlpha = 1;
    if (gl.mood === 'grumpy') {
      // gloomy rain
      const drops = gl.big ? 5 : 3;
      for (let i = 0; i < drops; i++) {
        const dy = (gl.t * 26 + i * 5) % 9;
        px(gl.x + 3 + i * (gl.w - 6) / Math.max(1, drops - 1), gl.y + gl.h + dy, 1, 2, '#7fb2e6');
      }
      if (gl.big && gl.hp < 3) for (let i = 0; i < 3; i++) px(gl.x + 8 + i * 5, gl.y - 4, 3, 2, i < gl.hp ? '#5a5370' : '#d6d0e6');
    }
  }
  function drawPet(now) {
    const f = petFace && now < petFace.until ? petFace : null;
    const idleBob = phase === 'play' ? 0 : Math.round(Math.sin(now / 300));
    const look = f && f.look != null ? f.look : (aim.x > PET.x + 16 ? 1 : -1);
    const sprite = petSprite(f ? { eyes: f.eyes, mouth: f.mouth, pose: f.pose, look } : { eyes: 'open', mouth: g && g.hearts < HEARTS ? 'smile' : 'cat', look });
    ctx.drawImage(sprite, PET.x, PET.y + idleBob);
  }
  function drawAim() {
    if (phase !== 'play') return;
    const dx = aim.x - PAW.x;
    const dy = aim.y - PAW.y;
    const d = Math.hypot(dx, dy) || 1;
    for (let i = 1; i <= 4; i++) px(PAW.x + (dx / d) * i * 7, PAW.y + (dy / d) * i * 7, 1, 1, 'rgba(122, 90, 78, 0.55)');
    px(aim.x - 3, aim.y, 2, 1, '#c2577c');
    px(aim.x + 2, aim.y, 2, 1, '#c2577c');
    px(aim.x, aim.y - 3, 1, 2, '#c2577c');
    px(aim.x, aim.y + 2, 1, 2, '#c2577c');
  }
  function frame(now) {
    const dt = Math.min(0.05, lastFrame ? (now - lastFrame) / 1000 : 0);
    lastFrame = now;
    update(now, dt);
    ctx.save();
    if (shake > 0) {
      shake -= dt;
      ctx.translate(Math.round(rand(-1.5, 1.5)), Math.round(rand(-1, 1)));
    }
    drawScene(now);
    if (g) {
      for (const gl of g.gloomies) drawGloomy(gl);
      drawPet(now);
      for (const sn of g.snacks) {
        const pic = snackPic(sn.pic);
        if (pic) ctx.drawImage(pic, Math.round(sn.x - 5), Math.round(sn.y - 5));
      }
      for (const sp of g.sparkles) ctx.drawImage(ART.heart, Math.round(sp.x - 3), Math.round(sp.y - 3));
      for (const p of g.parts) {
        ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
        px(p.x, p.y, p.big ? 2 : 1, p.big ? 2 : 1, p.c);
      }
      ctx.globalAlpha = 1;
      drawAim();
    } else {
      drawPet(now);
    }
    ctx.restore();
    requestAnimationFrame(frame);
  }

  // ---------- start and finish ----------
  function intro() {
    clearTimers();
    phase = 'intro';
    g = null;
    banner.hidden = true;
    sayEl.hidden = true;
    renderHud();
    setHint('');
    const name = esc(petName());
    overlay.innerHTML = `<div class="panel">
      <img src="${UI.petURL(state, 3, { eyes: 'happy', pose: 'paw' })}" alt="">
      <h1>Snack Blaster</h1>
      <p>Grumpy gloomies are floating toward your house! Cheer them up with snacks.</p>
      <ul>
        <li><b>You:</b> aim with your mouse, click or hold to throw snacks.</li>
        <li><b>${name}:</b> sends heart sparkles at gloomies that come close.</li>
        <li><b>Together:</b> fill the team meter, then press <kbd>Space</kbd> or click ${name} for a Team Blast!</li>
        <li>Clear ${WAVES} waves to win. Don't let ${HEARTS} gloomies reach the house.</li>
      </ul>
      <div class="row"><button class="btn primary" data-act="start">Let's go!</button></div>
    </div>`;
    overlay.querySelector('[data-act="start"]').focus();
  }

  function start() {
    clearTimers();
    overlay.innerHTML = '';
    g = newGame();
    lastThrow = 0;
    setHint('Click or hold to throw snacks <span class="keys">· <kbd>Space</kbd> for a Team Blast</span>');
    startWave();
  }

  async function finish(result) {
    phase = 'end';
    firing = false;
    setHint('');
    renderHud();
    const waves = result === 'win' ? WAVES : g.cleared;
    let fx = [];
    try {
      const res = await api.dispatch({ type: 'game/blaster', waves, cheered: g.cheered, result });
      fx = (res && res.effects) || [];
    } catch (e) { fx = []; }
    const f = fx.find((x) => x.type === 'blaster') || { xp: 0, treats: [] };
    const achievements = fx.filter((x) => x.type === 'achievement');
    const won = result === 'win';
    const got = [f.xp ? `+${f.xp} XP` : '', ...(f.treats || []).map((t) => `a ${G.TREATS[t].name.toLowerCase()}`)].filter(Boolean);
    overlay.innerHTML = `<div class="panel">
      <img src="${UI.petURL(state, 3, { eyes: won ? 'heart' : 'happy', pose: 'paw' })}" alt="">
      <h1>${won ? 'Yard saved!' : 'Good try!'}</h1>
      <p>“${esc(G.pick(won ? G.LINES.blasterWin : G.LINES.blasterLose, userName()))}”</p>
      <ul>
        <li>${g.cheered} gloomies cheered up · ${waves} of ${WAVES} waves cleared</li>
        ${got.length ? `<li class="got">You got ${esc(got.join(' and '))}</li>` : '<li>No more play XP today, but thanks for playing!</li>'}
        ${achievements.map((a) => `<li class="got">Achievement unlocked: ${esc(a.name)}! Pick your prize on the Trophy Shelf.</li>`).join('')}
      </ul>
      <div class="row"><button class="btn primary" data-act="start">Play again</button><button class="btn" data-act="close">Done</button></div>
    </div>`;
    overlay.querySelector('[data-act="start"]').focus();
  }

  // ---------- input ----------
  const toYard = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };
  const onPet = (p) => p.x >= PET.x + 4 && p.x <= PET.x + 28 && p.y >= PET.y + 2 && p.y <= GROUND;
  canvas.addEventListener('pointermove', (e) => { aim = toYard(e); });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const p = toYard(e);
    aim = p;
    if (phase !== 'play') return;
    if (onPet(p) && g.team >= TEAM_MAX) { teamBlast(); return; }
    canvas.setPointerCapture(e.pointerId);
    firing = true;
    throwSnack(performance.now());
  });
  const stop = () => { firing = false; };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  teamBtn.addEventListener('click', teamBlast);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'start') start();
    else if (b.dataset.act === 'close') api.command('closeGame');
  });
  document.addEventListener('keydown', (e) => {
    const onButton = e.target.closest && e.target.closest('button');
    if (e.key === ' ' || e.key === 'Enter') {
      if (onButton && phase !== 'play') return; // the button handles it
      e.preventDefault();
      if (phase === 'play' && e.key === ' ') teamBlast();
      else if (overlay.querySelector('[data-act="start"]')) start(); // the intro or end panel is showing
    }
  });
  window.addEventListener('blur', stop);

  api.onState((s) => { state = s; UI.applyTheme(state); if (phase === 'intro') renderHud(); });
  UI.applyTheme(state);
  intro();
  requestAnimationFrame(frame);
})();
