// Penalty shootout: take turns shooting and saving with your companion.
// You aim with the mouse, left or right and high or low (it wobbles a little), and click to shoot; your companion dives to save.
// Then your companion shoots and you slide your gloves with the mouse, even after the kick. Their eyes might give it away...
(async function () {
  const api = window.companion;
  const G = window.LCGame;
  const A = window.LCActions;
  const S = window.LCSprites;
  const { esc } = window.UI;

  const canvas = document.getElementById('pitch');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const scoreEl = $('score');
  const banner = $('banner');
  const overlay = $('overlay');
  const hint = $('hint');

  let state = await api.getState();
  const petName = () => state.settings.petNames[state.settings.activePet];

  // ---------- the pitch (canvas pixels, 160 x 120) ----------
  const W = 160;
  const H = 120;
  const GOAL = { left: 30, right: 130, top: 26, line: 72 };
  const SPOT = { x: 80, y: 104 };
  const zoneX = (z) => 80 + z * 32; // -1 left, 0 middle, 1 right
  const ROUNDS = 5;
  const MAX_ROUNDS = 8;

  // A little crowd in the stands.
  const PASTELS = ['#ffb3c8', '#a8e6cf', '#c3b2ff', '#ffd3a1', '#9fd3ff', '#ffe27a', '#ffb7a1'];
  const crowd = [];
  for (const [row, y] of [[0, 15], [1, 19]]) {
    for (let x = 3 + row * 2; x < W - 2; x += 4) crowd.push({ x, y, c: PASTELS[(x * 7 + row * 3) % PASTELS.length] });
  }

  // ---------- match state ----------
  let m = null; // { you: [], pet: [], saves, turn }
  let phase = 'intro'; // intro | aim | flight | runup | save | end
  let aimStart = 0;
  let aimT = 0.5;
  let aimGoal = 0.5; // where you're pointing, from the mouse or arrow keys
  // How high: 0 is just under the bar, 1 is along the ground; below 0 goes over the bar.
  let aimV = 0.55;
  let aimVGoal = 0.55;
  const AIM_V_MIN = -0.3;
  const goalY = (v) => GOAL.top + 3 + v * (GOAL.line - GOAL.top - 6);
  let lastFrame = 0;
  let keeper = null; // { from, to, start, dur, eyes, mouth, look }
  let shooter = null; // { start, dur, zone, look, kicked, eyes, mouth }
  let gloves = null; // { from, to, start, dur, aim, shot }
  const GLOVE_SPEED = 130; // how fast your gloves slide, in pitch pixels a second
  const REACH = 12; // how close the gloves must be to the ball to stop it
  const REACH_CORNER = 10; // a little less up in the top corners
  let ball = null; // { segs: [...], start }
  let cheerUntil = 0;
  let timers = [];
  const later = (ms, fn) => timers.push(setTimeout(fn, ms));
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  const goals = (list) => list.filter((k) => k === 'goal').length;
  const rand = (a, b) => a + Math.random() * (b - a);
  const ease = (p) => 1 - (1 - p) * (1 - p);
  const clamp01 = (p) => Math.max(0, Math.min(1, p));
  function weighted(pairs) {
    let r = Math.random() * pairs.reduce((n, p) => n + p[1], 0);
    for (const [v, w] of pairs) { r -= w; if (r <= 0) return v; }
    return pairs[pairs.length - 1][0];
  }

  // ---------- drawing ----------
  const petCache = new Map();
  function petSprite(o) {
    const s = state.settings;
    const opts = { pet: s.activePet, design: s.petDesigns[s.activePet], outfit: A.activeOutfit(state, s.activePet), eyes: o.eyes || 'open', mouth: o.mouth, look: o.look || 0, pose: o.pose || 'idle' };
    const key = JSON.stringify(opts);
    if (!petCache.has(key)) {
      const c = document.createElement('canvas');
      c.width = S.W || 32;
      c.height = S.H || 36;
      S.drawGrid(c.getContext('2d'), S.compose(opts), 0, 0, 1);
      if (petCache.size > 60) petCache.clear();
      petCache.set(key, c);
    }
    return petCache.get(key);
  }
  const glovesPic = S.picture('fx', 'gloves');

  function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }

  function drawScene(now) {
    rect(0, 0, W, 12, '#cdeaff');
    rect(0, 12, W, 18, '#f7dce8');
    const bounce = now < cheerUntil;
    crowd.forEach((p, i) => {
      const up = bounce && (Math.floor(now / 140) + i) % 2 === 0 ? 1 : 0;
      rect(p.x, p.y - up, 2, 2, p.c);
      rect(p.x, p.y + 2 - up, 2, 1, '#e9c4d4');
    });
    rect(0, 28, W, 2, '#e3b9cc');
    for (let y = 30, i = 0; y < H; y += 8, i++) rect(0, y, W, 8, i % 2 ? '#9fd78b' : '#acdf98');
    // lines
    rect(6, GOAL.line, W - 12, 1, '#ffffff');
    rect(46, GOAL.line, 1, 12, '#ffffff');
    rect(113, GOAL.line, 1, 12, '#ffffff');
    rect(46, GOAL.line + 12, 68, 1, '#ffffff');
    rect(SPOT.x - 1, SPOT.y + 3, 2, 1, '#ffffff');
    // net
    rect(GOAL.left, GOAL.top, GOAL.right - GOAL.left, GOAL.line - GOAL.top, '#eef4fb');
    for (let x = GOAL.left + 3; x < GOAL.right; x += 4) rect(x, GOAL.top, 1, GOAL.line - GOAL.top, '#d5dfeb');
    for (let y = GOAL.top + 3; y < GOAL.line; y += 4) rect(GOAL.left, y, GOAL.right - GOAL.left, 1, '#d5dfeb');
    // posts and crossbar, with an outline
    rect(GOAL.left - 4, GOAL.top - 4, GOAL.right - GOAL.left + 8, 5, '#6f6a86');
    rect(GOAL.left - 4, GOAL.top - 4, 5, GOAL.line - GOAL.top + 5, '#6f6a86');
    rect(GOAL.right - 1, GOAL.top - 4, 5, GOAL.line - GOAL.top + 5, '#6f6a86');
    rect(GOAL.left - 3, GOAL.top - 3, GOAL.right - GOAL.left + 6, 3, '#ffffff');
    rect(GOAL.left - 3, GOAL.top - 3, 3, GOAL.line - GOAL.top + 3, '#ffffff');
    rect(GOAL.right, GOAL.top - 3, 3, GOAL.line - GOAL.top + 3, '#ffffff');
  }

  function drawBall(x, y, r, groundY) {
    const cx = Math.round(x);
    const cy = Math.round(y);
    if (groundY != null) {
      ctx.fillStyle = 'rgba(40, 80, 40, 0.25)';
      ctx.fillRect(Math.round(x - r), Math.round(groundY), Math.max(2, Math.round(r * 2)), 1);
    }
    const R = Math.ceil(r) + 1;
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const d = Math.hypot(dx + 0.5 - 0.5, dy);
        if (d <= r - 0.6) rect(cx + dx, cy + dy, 1, 1, '#ffffff');
        else if (d <= r + 0.4) rect(cx + dx, cy + dy, 1, 1, '#4a4560');
      }
    }
    if (r >= 2.5) rect(cx - 1, cy - 1, 2, 2, '#4a4560');
    if (r >= 3.5) { rect(cx - 3, cy + 1, 1, 1, '#4a4560'); rect(cx + 2, cy + 1, 1, 1, '#4a4560'); }
  }

  function ballPos(now) {
    if (!ball) return null;
    let t = now - ball.start;
    for (const s of ball.segs) {
      if (t <= s.dur) {
        const p = clamp01(t / s.dur);
        const e = s.linear ? p : ease(p);
        return {
          x: s.from.x + (s.to.x - s.from.x) * e,
          y: s.from.y + (s.to.y - s.from.y) * e - Math.sin(p * Math.PI) * (s.arc || 0),
          r: s.from.r + (s.to.r - s.from.r) * p,
          ground: s.ground ? s.ground[0] + (s.ground[1] - s.ground[0]) * p : null,
        };
      }
      t -= s.dur;
    }
    const last = ball.segs[ball.segs.length - 1];
    return { x: last.to.x, y: last.to.y, r: last.to.r, ground: last.ground ? last.ground[1] : null };
  }

  function draw(now) {
    drawScene(now);

    // The keeper: your companion in goal, or your gloves.
    if (m && m.turn === 'you' && keeper) {
      const p = keeper.start ? clamp01((now - keeper.start) / keeper.dur) : 0;
      const x = keeper.from + (keeper.to - keeper.from) * ease(p);
      const lift = keeper.start ? Math.sin(p * Math.PI) * (keeper.to === keeper.from ? 9 : 6) : Math.round(Math.sin(now / 260));
      let look = keeper.look;
      if (phase === 'aim') look = aimT < 0.38 ? -1 : aimT > 0.62 ? 1 : 0;
      ctx.drawImage(petSprite({ eyes: keeper.eyes, mouth: keeper.mouth, look, pose: keeper.start ? 'paw' : 'idle' }), Math.round(x - 16), Math.round(GOAL.line - 35 - lift));
    }
    if (m && m.turn === 'pet' && gloves && glovesPic) {
      const p = gloves.start ? clamp01((now - gloves.start) / gloves.dur) : 1;
      const x = gloves.from.x + (gloves.to.x - gloves.from.x) * ease(p);
      const y = gloves.from.y + (gloves.to.y - gloves.from.y) * ease(p);
      S.drawGrid(ctx, glovesPic, Math.round(x - 9), Math.round(y), 1);
    }

    // Where you're aiming: a little target in the goal, and dots from the ball to it.
    if (phase === 'aim') {
      const x = Math.round(GOAL.left + aimT * (GOAL.right - GOAL.left));
      const y = Math.round(goalY(aimV));
      const off = aimT < 0 || aimT > 1 || aimV < 0;
      const c = off ? '#ec6a6a' : '#ff6f9f';
      ctx.fillStyle = off ? 'rgba(236, 106, 106, 0.45)' : 'rgba(255, 111, 159, 0.45)';
      for (let i = 2; i < 9; i++) {
        const k = i / 10;
        ctx.fillRect(Math.round(SPOT.x + (x - SPOT.x) * k), Math.round(SPOT.y + (y - SPOT.y) * k), 1, 1);
      }
      rect(x - 4, y, 3, 1, c);
      rect(x + 2, y, 3, 1, c);
      rect(x, y - 4, 1, 3, c);
      rect(x, y + 2, 1, 3, c);
      rect(x, y, 1, 1, c);
    }

    // The shooter (your companion) next to the ball.
    if (m && m.turn === 'pet' && shooter) {
      const p = clamp01((now - shooter.start) / shooter.dur);
      const x = 30 + p * 20;
      const hop = shooter.kicked ? 0 : Math.abs(Math.sin(p * Math.PI * 3)) * 2;
      ctx.drawImage(petSprite({ eyes: shooter.eyes, mouth: shooter.mouth, look: shooter.kicked ? 0 : shooter.look, pose: shooter.kicked ? 'paw' : 'idle' }), Math.round(x), Math.round(84 - hop));
    }

    const b = ballPos(now) || (phase !== 'intro' && phase !== 'end' ? { x: SPOT.x, y: SPOT.y, r: 4, ground: SPOT.y + 4 } : null);
    if (b) drawBall(b.x, b.y, b.r, b.ground);
  }

  // Your aim follows the mouse, with a nervous little wobble (side to side and up and down) that grows each kick.
  function updateAim(now) {
    const amp = Math.min(0.08, 0.035 + m.you.length * 0.006);
    const k = (now - aimStart) / 1000;
    const wobble = Math.sin(k * 5.3) * amp + Math.sin(k * 11.7 + 1) * amp * 0.45;
    aimT = Math.max(-0.2, Math.min(1.2, aimGoal + wobble));
    const wobbleV = Math.sin(k * 4.1 + 2) * amp * 1.2 + Math.sin(k * 9.3) * amp * 0.5;
    aimV = Math.max(AIM_V_MIN, Math.min(1, aimVGoal + wobbleV));
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - (lastFrame || now)) / 1000);
    lastFrame = now;
    if (phase === 'aim') updateAim(now);
    if ((phase === 'runup' || phase === 'save') && gloves) {
      // Your gloves follow the mouse (or arrow keys) until the ball gets there.
      const d = (gloves.aim != null ? gloves.aim : gloves.to.x) - gloves.to.x;
      gloves.to.x += Math.sign(d) * Math.min(Math.abs(d), dt * GLOVE_SPEED);
      // As the ball comes, they rise or dip to meet it.
      if (gloves.shot) gloves.to.y = 44 + (gloves.shot.ty - 3 - 44) * ease(clamp01((now - gloves.shot.start) / gloves.shot.dur));
      gloves.from = gloves.to;
      gloves.start = 0;
    }
    draw(now);
    requestAnimationFrame(frame);
  }

  // ---------- the scoreboard ----------
  function renderScore() {
    const slots = Math.max(ROUNDS, m ? Math.max(m.you.length, m.pet.length) : 0);
    const dots = (list) => Array.from({ length: slots }, (_, i) => {
      const k = list[i];
      return `<span class="dot-k ${k || ''}" title="${k === 'goal' ? 'Goal' : k === 'miss' ? 'Missed' : 'To come'}">${k === 'goal' ? '✓' : k === 'miss' ? '✕' : ''}</span>`;
    }).join('');
    $('dots-you').innerHTML = dots(m ? m.you : []);
    $('dots-pet').innerHTML = dots(m ? m.pet : []);
    $('pet-name').textContent = petName();
    scoreEl.textContent = m ? `${goals(m.you)} : ${goals(m.pet)}` : '0 : 0';
  }

  function setHint(html) {
    hint.innerHTML = html || '';
    canvas.style.cursor = phase === 'aim' ? 'crosshair' : phase === 'runup' || phase === 'save' ? 'ew-resize' : '';
  }

  function showBanner(text, kind) {
    banner.textContent = text;
    banner.className = kind || '';
    banner.hidden = false;
    // restart the pop animation
    banner.style.animation = 'none';
    void banner.offsetWidth;
    banner.style.animation = '';
  }
  const hideBanner = () => { banner.hidden = true; };

  // ---------- turns ----------
  function verdict() {
    const yk = m.you.length;
    const pk = m.pet.length;
    const yg = goals(m.you);
    const pg = goals(m.pet);
    if (yk <= ROUNDS && pk <= ROUNDS) {
      if (yg > pg + (ROUNDS - pk)) return 'win';
      if (pg > yg + (ROUNDS - yk)) return 'lose';
      return null;
    }
    if (yk === pk) {
      if (yg !== pg) return yg > pg ? 'win' : 'lose';
      if (yk >= MAX_ROUNDS) return 'draw';
    }
    return null;
  }

  function nextKick() {
    hideBanner();
    const v = verdict();
    if (v) return finish(v);
    if (m.you.length > m.pet.length) startPetShot();
    else startYourShot();
  }

  function startYourShot() {
    m.turn = 'you';
    phase = 'aim';
    aimStart = performance.now();
    ball = null;
    aimGoal = 0.5;
    aimVGoal = 0.55;
    keeper = { from: 80, to: 80, start: 0, dur: 380, eyes: 'open', look: 0 };
    renderScore();
    const sudden = m.you.length >= ROUNDS ? ' Sudden death!' : '';
    setHint(`Your kick.${sudden} Aim high or low with your mouse and click to shoot <span class="keys">(or <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> and <kbd>Space</kbd>)</span>`);
  }

  function shoot() {
    if (phase !== 'aim') return;
    phase = 'flight';
    setHint('');
    const t = aimT;
    const v = aimV;
    const over = v < 0; // over the bar
    const wide = t < 0 || t > 1 || over;
    const zone = t < 1 / 3 ? -1 : t < 2 / 3 ? 0 : 1;
    // The keeper reads you a little: they lean towards where you were aiming.
    const aimed = aimGoal < 1 / 3 ? -1 : aimGoal < 2 / 3 ? 0 : 1;
    const dive = weighted([[-1, 0.38], [0, 0.24], [1, 0.38]].map(([z, w]) => [z, w + (z === aimed ? 0.1 : 0)]));
    const nearPost = t < 0.09 || t > 0.91;
    // High shots are harder to reach, most of all in the top corners.
    const high = v < 0.3;
    const reach = (nearPost ? 0.35 : 0.7) * (high ? (zone === 0 ? 0.85 : 0.6) : 1);
    const saved = !wide && dive === zone && Math.random() < reach;
    const tx = GOAL.left + t * (GOAL.right - GOAL.left);
    const ty = over ? GOAL.top - 12 : goalY(v);
    const now = performance.now();
    const start = { x: SPOT.x, y: SPOT.y, r: 4 };
    const segs = [];
    if (saved) {
      const hx = zoneX(dive) + (tx - zoneX(dive)) * 0.4;
      segs.push({ from: start, to: { x: hx, y: ty, r: 2.6 }, dur: 470, arc: 6, ground: [SPOT.y + 4, GOAL.line + 1] });
      const away = dive === 0 ? (Math.random() < 0.5 ? -1 : 1) : dive;
      segs.push({ from: { x: hx, y: ty, r: 2.6 }, to: { x: hx + away * 30, y: GOAL.line + 10, r: 3.2 }, dur: 520, arc: 12, ground: [GOAL.line + 1, GOAL.line + 13] });
    } else {
      segs.push({ from: start, to: { x: tx, y: ty, r: over ? 2.2 : 2.5 }, dur: 470, arc: 6, ground: [SPOT.y + 4, GOAL.line + 1] });
      if (!wide) {
        // It stays in the net for a moment, where you put it, then drops.
        segs.push({ from: { x: tx, y: ty, r: 2.5 }, to: { x: tx, y: ty, r: 2.4 }, dur: 380, linear: true, ground: [GOAL.line - 1, GOAL.line - 1] });
        segs.push({ from: { x: tx, y: ty, r: 2.4 }, to: { x: tx, y: GOAL.line - 3, r: 2.5 }, dur: 260 + (GOAL.line - ty) * 4, linear: true, ground: [GOAL.line - 1, GOAL.line - 1] });
      }
    }
    ball = { segs, start: now };
    keeper = { from: 80, to: zoneX(dive), start: now + 70, dur: 380, eyes: 'squint', look: 0 };
    later(560, () => {
      if (wide) {
        m.you.push('miss');
        keeper.eyes = 'happy';
        keeper.mouth = 'smile';
        showBanner(over ? 'OVER THE BAR!' : 'WIDE!', 'bad');
      } else if (saved) {
        m.you.push('miss');
        keeper.eyes = 'happy';
        keeper.mouth = 'open';
        showBanner('SAVED!', 'bad');
      } else {
        m.you.push('goal');
        keeper.eyes = 'squint';
        keeper.mouth = 'o';
        cheerUntil = performance.now() + 1100;
        showBanner('GOAL!', 'good');
      }
      renderScore();
      later(1300, nextKick);
    });
  }

  function startPetShot() {
    m.turn = 'pet';
    phase = 'runup';
    ball = null;
    const zone = weighted([[-1, 0.4], [0, 0.2], [1, 0.4]]);
    const honest = Math.random() < 0.65;
    const others = [-1, 0, 1].filter((z) => z !== zone);
    const look = honest ? zone : others[Math.floor(Math.random() * others.length)];
    const dur = Math.max(1150, 1700 - m.pet.length * 80);
    shooter = { start: performance.now(), dur, zone, look, kicked: false, eyes: 'open', mouth: 'smile' };
    const start = { x: 80, y: 44 };
    gloves = { from: start, to: { ...start }, start: 0, dur: 1, aim: null, shot: null };
    renderScore();
    const sudden = m.pet.length >= ROUNDS ? ' Sudden death!' : '';
    setHint(`${esc(petName())} shoots!${sudden} Slide your gloves with the mouse and catch the ball <span class="keys">(or <kbd>←</kbd> <kbd>↓</kbd> <kbd>→</kbd>)</span>`);
    later(dur, petKick);
  }

  const glovesAt = (x) => Math.max(GOAL.left + 8, Math.min(GOAL.right - 8, x));

  // The kick: the ball flies at the goal, and you can still move while it does.
  function petKick() {
    if (phase !== 'runup') return;
    phase = 'save';
    const zone = shooter.zone;
    const miss = Math.random();
    const over = miss < 0.04; // skied over the bar
    const wide = miss < 0.1;
    // Side shots lean towards the corner.
    let tx = zoneX(zone) + (zone ? zone * rand(-6, 13) : rand(-9, 9));
    if (wide && !over) tx = zone <= 0 ? rand(14, 24) : rand(136, 146);
    // High, in the middle, or low along the ground.
    const height = weighted([['high', 0.36], ['mid', 0.28], ['low', 0.36]]);
    const v = height === 'high' ? rand(0.02, 0.28) : height === 'mid' ? rand(0.36, 0.64) : rand(0.74, 1);
    const ty = over ? GOAL.top - 12 : goalY(v);
    const now = performance.now();
    const fly = Math.max(470, 620 - m.pet.length * 25); // a little quicker each round
    shooter.kicked = true;
    ball = { segs: [{ from: { x: SPOT.x, y: SPOT.y, r: 4 }, to: { x: tx, y: ty, r: over ? 2.2 : 2.6 }, dur: fly, arc: 6, ground: [SPOT.y + 4, GOAL.line + 1] }], start: now };
    gloves.shot = { ty: Math.max(goalY(0), ty), start: now, dur: fly };
    // Top corners are the hardest to reach.
    const reach = zone !== 0 && height === 'high' ? REACH_CORNER : REACH;
    later(fly, () => land(wide, over, zone, tx, ty, reach));
  }

  // The ball gets there: did your gloves reach it?
  function land(wide, over, zone, tx, ty, reach) {
    if (phase !== 'save') return;
    phase = 'flight';
    setHint('');
    const gx = gloves.to.x;
    const saved = !wide && Math.abs(gx - tx) <= reach;
    if (saved) {
      const away = Math.abs(gx - tx) > 2 ? Math.sign(tx - gx) : zone === 0 ? (Math.random() < 0.5 ? -1 : 1) : zone;
      ball.segs.push({ from: { x: tx, y: ty, r: 2.6 }, to: { x: tx + away * 28, y: GOAL.line + 10, r: 3.2 }, dur: 520, arc: 12, ground: [GOAL.line + 1, GOAL.line + 13] });
      gloves.from = { x: gx, y: gloves.to.y };
      gloves.to = { x: tx, y: ty - 3 };
    } else {
      if (!wide) {
        // It stays in the net for a moment, where it went in, then drops.
        ball.segs.push({ from: { x: tx, y: ty, r: 2.6 }, to: { x: tx, y: ty, r: 2.5 }, dur: 380, linear: true, ground: [GOAL.line - 1, GOAL.line - 1] });
        ball.segs.push({ from: { x: tx, y: ty, r: 2.5 }, to: { x: tx, y: GOAL.line - 3, r: 2.5 }, dur: 260 + (GOAL.line - ty) * 4, linear: true, ground: [GOAL.line - 1, GOAL.line - 1] });
      }
      // A dive that just misses.
      gloves.from = { x: gx, y: gloves.to.y };
      gloves.to = { x: glovesAt(gx + Math.sign(tx - gx || 1) * 8), y: gloves.to.y + 4 };
    }
    // Keep the ball moving from where it is now.
    ball.start = performance.now() - ball.segs[0].dur;
    gloves.start = performance.now();
    gloves.dur = 160;
    later(90, () => {
      if (wide) {
        m.pet.push('miss');
        shooter.mouth = 'o';
        shooter.eyes = 'squint';
        showBanner(over ? 'OVER THE BAR!' : 'WIDE!', 'good');
      } else if (saved) {
        m.pet.push('miss');
        m.saves++;
        shooter.mouth = 'o';
        cheerUntil = performance.now() + 1100;
        showBanner('SAVED!', 'good');
      } else {
        m.pet.push('goal');
        shooter.eyes = 'happy';
        shooter.mouth = 'open';
        showBanner('GOAL!', 'bad');
      }
      renderScore();
      later(1300, nextKick);
    });
  }

  // ---------- start and finish ----------
  function intro() {
    clearTimers();
    phase = 'intro';
    m = null;
    hideBanner();
    renderScore();
    setHint('');
    const name = esc(petName());
    overlay.innerHTML = `<div class="panel">
      <img src="${UI.petURL(state, 3, { eyes: 'happy', pose: 'paw' })}" alt="">
      <h1>Penalty shootout</h1>
      <p>You and ${name} take ${ROUNDS} kicks each.</p>
      <ul>
        <li><b>Your kick:</b> aim anywhere in the goal with your mouse, high or low, and click to shoot. Top corners are the hardest to save, but don't miss!</li>
        <li><b>${name}'s kick:</b> it can go high or low. Slide your gloves to catch it, even after the kick (they reach up or down by themselves). Watch ${name}'s eyes...</li>
      </ul>
      <div class="row"><button class="btn primary" data-act="start">Kick off!</button></div>
    </div>`;
    overlay.querySelector('[data-act="start"]').focus();
  }

  function start() {
    clearTimers();
    overlay.innerHTML = '';
    m = { you: [], pet: [], saves: 0, turn: 'you' };
    startYourShot();
  }

  async function finish(result) {
    phase = 'end';
    m.turn = null;
    ball = null;
    setHint('');
    renderScore();
    const yg = goals(m.you);
    let fx = [];
    try {
      const res = await api.dispatch({ type: 'game/football', goals: yg, saves: m.saves, result });
      fx = (res && res.effects) || [];
    } catch (e) { fx = []; }
    const f = fx.find((x) => x.type === 'football') || { xp: 0, treats: [] };
    const achievements = fx.filter((x) => x.type === 'achievement');
    const name = esc(petName());
    const title = result === 'win' ? 'You win!' : result === 'lose' ? `${name} wins!` : "It's a draw!";
    const line = esc(G.pick(result === 'win' ? G.LINES.footballWin : result === 'lose' ? G.LINES.footballLose : G.LINES.footballDraw, state.settings.userName));
    const got = [
      f.xp ? `+${f.xp} XP` : '',
      ...(f.treats || []).map((t) => `a ${G.TREATS[t].name.toLowerCase()}`),
    ].filter(Boolean);
    overlay.innerHTML = `<div class="panel">
      <img src="${UI.petURL(state, 3, { eyes: result === 'lose' ? 'happy' : 'heart', pose: 'paw' })}" alt="">
      <h1>${title}</h1>
      <p>“${line}”</p>
      <ul>
        <li>${yg} : ${goals(m.pet)} · you scored ${yg} and saved ${m.saves}</li>
        ${got.length ? `<li class="got">You got ${esc(got.join(' and '))}</li>` : '<li>No more play XP today, but thanks for playing!</li>'}
        ${achievements.map((a) => `<li class="got">Achievement unlocked: ${esc(a.name)}! Pick your prize on the Trophy Shelf.</li>`).join('')}
      </ul>
      <div class="row"><button class="btn primary" data-act="start">Play again</button><button class="btn" data-act="close">Done</button></div>
    </div>`;
    overlay.querySelector('[data-act="start"]').focus();
  }

  // ---------- input ----------
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    switch (b.dataset.act) {
      case 'start': start(); break;
      case 'close': api.command('closeGame'); break;
      default: break;
    }
  });
  const pitchX = (e) => {
    const r = canvas.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * W;
  };
  const pitchY = (e) => {
    const r = canvas.getBoundingClientRect();
    return ((e.clientY - r.top) / r.height) * H;
  };
  const aimAt = (e) => {
    aimGoal = Math.max(-0.2, Math.min(1.2, (pitchX(e) - GOAL.left) / (GOAL.right - GOAL.left)));
    aimVGoal = Math.max(AIM_V_MIN, Math.min(1, (pitchY(e) - GOAL.top - 3) / (GOAL.line - GOAL.top - 6)));
  };
  canvas.addEventListener('pointermove', (e) => {
    const x = pitchX(e);
    if (phase === 'aim') aimAt(e);
    else if ((phase === 'runup' || phase === 'save') && gloves) gloves.aim = glovesAt(x);
  });
  canvas.addEventListener('click', (e) => {
    if (phase === 'aim') { aimAt(e); updateAim(performance.now()); shoot(); } // a tap aims and shoots at once
    else if ((phase === 'runup' || phase === 'save') && gloves) gloves.aim = glovesAt(pitchX(e));
  });
  document.addEventListener('keydown', (e) => {
    const onButton = e.target.closest && e.target.closest('button');
    if (e.key === ' ' || e.key === 'Enter') {
      if (onButton) return; // the button handles it
      e.preventDefault();
      if (phase === 'aim') shoot();
      else if (phase === 'intro' || phase === 'end') start();
    }
    // Up and down aim high or low on your kick.
    const up = { ArrowUp: -1, w: -1, ArrowDown: 1, s: 1 }[e.key];
    if (phase === 'aim' && up) { e.preventDefault(); aimVGoal = Math.max(AIM_V_MIN, Math.min(1, aimVGoal + up * 0.1)); return; }
    const dir = { ArrowLeft: -1, a: -1, ArrowDown: 0, s: 0, ArrowUp: 0, w: 0, ArrowRight: 1, d: 1 }[e.key];
    if (dir === undefined) return;
    if ((phase === 'runup' || phase === 'save') && gloves) { e.preventDefault(); gloves.aim = zoneX(dir); }
    else if (phase === 'aim' && dir) { e.preventDefault(); aimGoal = Math.max(-0.2, Math.min(1.2, aimGoal + dir * 0.08)); }
  });

  api.onState((s) => { state = s; UI.applyTheme(state); if (phase === 'intro') renderScore(); });
  UI.applyTheme(state);
  intro();
  requestAnimationFrame(frame);
})();
