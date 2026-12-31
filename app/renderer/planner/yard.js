// The Home page's little yard: a pixel house with plants, a path, a toy and the subject flower bed.
// Your companion walks out of the house and wanders about. Play with the mouse:
// rub to pat, click to boop, drag them onto the bench (or click the bench) to sit,
// throw the toy (they catch it, carry it back and toss it to you), wave a snack about
// (they follow it, jump for it or nibble it from your hand), click the flower bed to see your subject garden.
(function () {
  const S = window.LCSprites;
  const G = window.LCGame;
  const A = window.LCActions;

  const H = 96; // height in pixels; the canvas is drawn 2x or 3x bigger
  const GROUND = 82; // feet stand on the row above this
  const HX = 8; // the house's left edge
  const DOOR = { x: HX + 28, w: 10, h: 17 };
  const PET_IN = DOOR.x + DOOR.w / 2 - 16; // sprite x when standing in the doorway
  const PET_OUT = HX + 46;
  const WALK = 20; // pixels a second
  const RUN = 52;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function rgb(str) {
    const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(str || '');
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [200, 200, 200];
  }
  const css = (c) => `rgb(${c.map((v) => Math.round(v)).join(',')})`;
  const mix = (a, b, t) => css(a.map((v, i) => v + (b[i] - v) * t));

  function create(hooks) {
    const wrap = document.createElement('div');
    wrap.className = 'yard';
    const canvas = document.createElement('canvas');
    canvas.className = 'yard-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    const bubble = document.createElement('div');
    bubble.className = 'yard-bubble';
    bubble.hidden = true;
    bubble.setAttribute('aria-live', 'polite');
    const probe = document.createElement('span');
    probe.hidden = true;
    // Small pop-up tips that point at things in the yard.
    const coachEl = document.createElement('div');
    coachEl.className = 'yard-coach';
    coachEl.hidden = true;
    coachEl.setAttribute('role', 'status');
    coachEl.innerHTML = '<button type="button" class="yc-x" aria-label="Close tip"><svg viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M0 0h2v1h1v1h2V1h1V0h2v2H7v1H6v2h1v1h1v2H6V7H5V6H3v1H2v1H0V6h1V5h1V3H1V2H0z"/></svg></button><div class="yc-text"></div><div class="yc-step"></div>';
    const coachText = coachEl.querySelector('.yc-text');
    const coachStep = coachEl.querySelector('.yc-step');
    wrap.append(canvas, bubble, coachEl, probe);
    const ctx = canvas.getContext('2d');

    let W = 240;
    let scale = 3;
    let colors = null;
    let colorKey = '';
    let running = false;
    let last = 0;
    let stars = [];
    let clouds = [];

    // jumping / jv: a hop up (for a toy, a snack or a feather). pawUntil: reaching out with a paw.
    const pet = { x: PET_IN, mode: 'inside', until: 0, target: null, look: 0, face: null, faceUntil: 0, blinkAt: 0, wokeUntil: 0, lift: 0, vy: 0, seated: false, jumping: false, jv: 0, pawUntil: 0, nextJump: 0, begging: false };
    let drag = null; // dragging your companion: { started }
    const door = { open: false, closeAt: 0 };
    // The toy out in the yard. carried: in your companion's mouth. from: where you threw it (they bring it back there).
    // The feather wand is a stick in your hand, like its picture in the toy box: hx, hy is your hand, x, y the feather at its tip.
    const toy = { kind: null, x: 0, y: GROUND - 3, vx: 0, vy: 0, held: false, thrown: false, moving: false, carried: false, from: null, bats: 0, batsWanted: 2, hx: 0, hy: 0, swats: 0, lastSwat: 0, lastCount: 0, jiggle: 0 };
    // How each toy moves: r (half its size), bounce, roll (how quickly it stops on the grass), glide (floats while flying fast).
    const TOY_PHYS = {
      ball: { r: 3, bounce: 0.5, roll: 3.2 },
      duck: { r: 4, bounce: 0.3, roll: 4.5 },
      frisbee: { r: 4, bounce: 0.15, roll: 6, glide: true },
      yarn: { r: 3, bounce: 0.25, roll: 1.4 },
      feather: { r: 2, bounce: 0.1, roll: 8 },
    };
    const phys = () => TOY_PHYS[toy.kind] || TOY_PHYS.ball;
    const WAND_TIP = { x: 7, y: 7, h: 9 }; // the feather, from the end of the stick (the wand picture is 10 x 10)
    const toyInfo = () => G.TOYS[toy.kind] || G.TOYS.ball;
    let food = null; // { id, x, y, vy }
    let lure = null; // a snack you're holding over the yard: { id, x, y, near, still, noticed, begged }
    let parts = [];
    let bubbleUntil = 0;
    let lastBumpAsk = Date.now();
    let lastPat = 0;
    let lastBoop = 0;
    let rub = { ext: null, sign: 0, flips: [] };
    let press = null; // { on, lx, ly, at }
    let samples = [];
    let special = null;
    let coach = null; // { text, target, step, total, onClose, yay }
    let coachReady = false;

    const state = () => hooks.getState();
    const name = () => hooks.petName();
    const you = () => (state().settings.userName || '').trim(); // what your companion calls you
    const night = () => { const h = new Date().getHours(); return h < 6; }; // the pet's bedtime
    // The sky follows the clock on this computer (its own time zone), not light or dark mode:
    // sun from 6 am, moon and stars from 7 pm.
    const daytime = () => { const h = new Date().getHours(); return h >= 6 && h < 19; };

    // ---------- size and colours ----------
    function resize() {
      const cw = wrap.clientWidth || 720;
      scale = cw >= 640 ? 3 : 2;
      W = Math.max(150, Math.floor(cw / scale));
      canvas.width = W;
      canvas.height = H;
      canvas.style.width = `${W * scale}px`;
      canvas.style.height = `${H * scale}px`;
      wrap.style.height = `${H * scale}px`;
      if (!toy.x || toy.x > W - 8) { toy.x = W - 50; toy.y = GROUND - phys().r; }
      pet.x = clamp(pet.x, PET_IN, W - 40);
      let seed = 7;
      const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      stars = Array.from({ length: Math.round(W / 9) }, () => ({ x: Math.floor(rnd() * W), y: Math.floor(rnd() * (GROUND - 30)), t: rnd() * 6, big: rnd() < 0.2 }));
      clouds = [{ x: W * 0.25, y: 10, w: 22 }, { x: W * 0.62, y: 20, w: 16 }];
    }

    function readColors() {
      const root = document.documentElement;
      const day = daytime();
      const key = root.dataset.theme + root.dataset.mode + (day ? 'day' : 'night');
      if (key === colorKey && colors) return;
      colorKey = key;
      const v = (name) => { probe.style.color = `var(${name})`; return rgb(getComputedStyle(probe).color); };
      const c = { bg: v('--bg'), card: v('--card'), soft: v('--soft'), accent: v('--accent'), accent2: v('--accent-2'), ink: v('--accent-ink'), ok: v('--ok') };
      const dark = root.dataset.mode === 'dark';
      const night0 = [11, 9, 24];
      colors = dark ? {
        dark, skyTop: night0, skyBottom: rgb(mix(c.accent, [14, 12, 24], 0.82)),
        hill: '#161229', hill2: '#1c1735', hillEdge: mix(c.accent, [28, 23, 53], 0.55),
        grass: '#0f2a24', grassEdge: css(c.accent), tuft: mix(c.ok, [15, 42, 36], 0.35), soil: '#0d0b18', soilDot: '#18142a',
        wall: '#241e40', wallShade: '#1b1631', line: css(c.accent), roof: '#2b2350', roofShade: '#221c40',
        door: '#2e2550', doorDark: '#221b3d', knob: css(c.accent2), inside: '#07060d', mat: css(c.accent),
        win: '#ffe39a', winGlow: 'rgba(255, 227, 154, 0.22)', frame: css(c.accent),
        leaf: css(c.ok), leafDark: mix(c.ok, [10, 30, 25], 0.55), pot: '#3a2350', potDark: '#2a1a3d',
        stone: '#272044', stoneDark: '#1d1836',
        moon: '#fff3b0', star: '#ffffff', star2: css(c.ink), smoke: 'rgba(200, 190, 255, 0.25)',
      } : {
        dark, skyTop: rgb(mix(c.soft, c.accent, 0.12)), skyBottom: c.bg,
        hill: mix(c.accent2, c.bg, 0.55), hill2: mix(c.accent2, c.bg, 0.3), hillEdge: mix(c.accent2, c.bg, 0.15),
        grass: '#c3e9ab', grassEdge: '#9fd68e', tuft: '#8cc97f', soil: '#f4dcc6', soilDot: '#e8c7a8',
        wall: '#fff6ea', wallShade: '#f5e3cf', line: '#7a5a4e', roof: css(c.accent), roofShade: mix(c.accent, c.ink, 0.3),
        door: '#dca684', doorDark: '#c48d69', knob: '#ffe39a', inside: '#5a3f3a', mat: css(c.accent2),
        win: '#d6ecff', winGlow: null, frame: '#7a5a4e',
        leaf: '#8fd48a', leafDark: '#69b66b', pot: '#f0a989', potDark: '#d9876a',
        stone: '#efe1d3', stoneDark: '#dcc8b5',
        sun: '#ffe39a', sunRim: '#ffcf6a', cloud: '#ffffff', cloudShade: '#f1ecf4', smoke: 'rgba(255, 255, 255, 0.7)',
      };
      colors.night = !day;
      // Daytime in dark mode: a clear morning-blue sky with the sun and clouds; the yard keeps its dark-mode colours.
      if (dark && day) {
        Object.assign(colors, {
          skyTop: rgb(mix([92, 138, 206], c.accent, 0.08)), skyBottom: rgb(mix([172, 204, 238], c.accent2, 0.1)),
          sun: '#ffe39a', sunRim: '#ffcf6a', cloud: '#ffffff', cloudShade: '#dfe6f6', win: '#a9c6ea', winGlow: null,
        });
      }
      // Night in light mode: a soft navy sky with the moon and stars, and the windows lit.
      if (!dark && !day) {
        Object.assign(colors, {
          skyTop: rgb(mix([44, 48, 94], c.accent, 0.15)), skyBottom: rgb(mix([110, 106, 166], c.accent2, 0.2)),
          moon: '#fff3b0', star: '#ffffff', star2: css(c.accent2), win: '#ffe39a', winGlow: 'rgba(255, 227, 154, 0.22)',
        });
      }
    }

    // ---------- drawing ----------
    function px(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }
    function disc(cx, cy, r, c) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r + r * 0.8) px(cx + dx, cy + dy, 1, 1, c);
    }

    function drawSky(now) {
      const C = colors;
      const bands = 8;
      const bh = Math.ceil((GROUND - 6) / bands);
      for (let i = 0; i < bands; i++) px(0, i * bh, W, bh, mix(C.skyTop, C.skyBottom, i / (bands - 1)));
      if (C.night) {
        stars.forEach((s) => {
          const on = Math.sin(now / 700 + s.t) > -0.6;
          if (!on) return;
          px(s.x, s.y, 1, 1, s.big ? C.star2 : C.star);
          if (s.big) { px(s.x - 1, s.y, 1, 1, C.star2); px(s.x + 1, s.y, 1, 1, C.star2); px(s.x, s.y - 1, 1, 1, C.star2); px(s.x, s.y + 1, 1, 1, C.star2); }
        });
        disc(W - 28, 15, 6, C.moon);
        disc(W - 25, 13, 5, mix(C.skyTop, C.skyBottom, 0.15));
      } else {
        disc(W - 28, 15, 7, C.sunRim);
        disc(W - 28, 15, 6, C.sun);
        clouds.forEach((cl) => {
          cl.x += 0.004 * (now - (cl.t || now));
          cl.t = now;
          if (cl.x > W + 30) cl.x = -30;
          px(cl.x, cl.y + 2, cl.w, 4, C.cloud);
          px(cl.x + 3, cl.y, cl.w - 8, 3, C.cloud);
          px(cl.x + 1, cl.y + 5, cl.w - 2, 1, C.cloudShade);
        });
      }
    }

    function drawHills() {
      const C = colors;
      for (let x = 0; x < W; x++) {
        const h1 = Math.round(16 + 6 * Math.sin(x * 0.045 + 1) + 3 * Math.sin(x * 0.12));
        px(x, GROUND - h1, 1, h1, C.hill);
        const h2 = Math.round(8 + 4 * Math.sin(x * 0.07 + 3) + 2 * Math.sin(x * 0.19 + 1));
        px(x, GROUND - h2, 1, h2, C.hill2);
        px(x, GROUND - h2, 1, 1, C.hillEdge);
      }
    }

    function drawGround() {
      const C = colors;
      px(0, GROUND, W, H - GROUND, C.soil);
      px(0, GROUND, W, 4, C.grass);
      px(0, GROUND, W, 1, C.grassEdge);
      for (let x = 3; x < W; x += 7) {
        px(x, GROUND - 1, 1, 1, C.tuft);
        if (x % 3 === 0) px(x + 1, GROUND - 2, 1, 2, C.tuft);
      }
      for (let x = 5, i = 0; x < W; x += 11, i++) px(x, GROUND + 7 + (i % 3) * 2, 2, 1, C.soilDot);
      // stepping stones from the door
      for (let x = DOOR.x - 1; x < W - 40; x += 10) {
        px(x, GROUND + 4, 7, 2, C.stone);
        px(x + 1, GROUND + 6, 5, 1, C.stoneDark);
      }
    }

    function drawHouse(now) {
      const C = colors;
      const top = GROUND - 30;
      // chimney and a puff of smoke
      px(HX + 34, top - 17, 7, 12, C.line);
      px(HX + 35, top - 16, 5, 11, C.wallShade);
      const puff = Math.floor(now / 400) % 6;
      px(HX + 36 + (puff % 2), top - 20 - puff * 2, 3, 2, C.smoke);
      // walls
      px(HX - 1, top - 1, 48, 31, C.line);
      px(HX, top, 46, 30, C.wall);
      px(HX, top, 46, 2, C.wallShade);
      for (let y = top + 6; y < GROUND; y += 6) px(HX, y, 46, 1, C.wallShade);
      // roof: stepped, with eaves
      for (let i = 0; i < 15; i++) {
        const half = 3 + i * 2;
        const cx = HX + 23;
        px(cx - half - 1, top - 15 + i, half * 2 + 2, 1, C.line);
        px(cx - half, top - 15 + i, half * 2, 1, i % 3 === 2 ? C.roofShade : C.roof);
      }
      px(HX - 7, top - 1, 60, 1, C.line);
      // window
      const wx = HX + 7;
      const wy = top + 8;
      if (C.winGlow) px(wx - 3, wy - 3, 18, 16, C.winGlow);
      px(wx - 1, wy - 1, 14, 12, C.frame);
      px(wx, wy, 12, 10, C.win);
      px(wx + 5, wy, 2, 10, C.frame);
      px(wx, wy + 4, 12, 2, C.frame);
      if (!C.dark) { px(wx + 1, wy + 1, 2, 2, '#ffffff'); px(wx + 8, wy + 6, 2, 2, '#ffffff'); }
      px(wx - 2, wy + 10, 16, 2, C.line);
      // door
      const dy = GROUND - DOOR.h;
      px(DOOR.x - 1, dy - 1, DOOR.w + 2, DOOR.h + 1, C.line);
      if (door.open) {
        px(DOOR.x, dy, DOOR.w, DOOR.h, C.inside);
        px(DOOR.x, dy, 2, DOOR.h, C.door);
      } else {
        px(DOOR.x, dy, DOOR.w, DOOR.h, C.door);
        px(DOOR.x + 2, dy + 2, DOOR.w - 4, 5, C.doorDark);
        px(DOOR.x + 2, dy + 9, DOOR.w - 4, 5, C.doorDark);
        px(DOOR.x + DOOR.w - 3, dy + 9, 1, 2, C.knob);
      }
      px(DOOR.x - 2, GROUND - 1, DOOR.w + 4, 1, C.mat);
    }

    function drawPlants(now) {
      const C = colors;
      const sway = Math.floor(now / 900) % 2;
      // potted plant by the house
      const p1 = HX + 50;
      px(p1, GROUND - 6, 8, 6, C.pot);
      px(p1 - 1, GROUND - 7, 10, 2, C.potDark);
      px(p1 + 3, GROUND - 12, 2, 5, C.leafDark);
      px(p1 - 1 + sway, GROUND - 13, 4, 3, C.leaf);
      px(p1 + 5 - sway, GROUND - 15, 4, 3, C.leaf);
      px(p1 + 2, GROUND - 17, 3, 3, C.leaf);
      // bush at the left edge
      px(HX - 7, GROUND - 6, 6, 6, C.leafDark);
      px(HX - 8, GROUND - 4, 3, 4, C.leaf);
    }

    // The seat beside the plants: a garden bench, or furniture you've won. Click it (or drag your companion onto it) to sit.
    const seatId = () => (G.SEATS[state().settings.seat] ? state().settings.seat : 'bench');
    const seatPic = () => S.picture('seat', seatId()) || S.picture('seat', 'bench');
    const seatW = () => seatPic()[0].length;
    const seatH = () => seatPic().length;
    const seatX = () => HX + 61; // next to the potted plant by the house
    const seatPetX = () => seatX() + Math.round(seatW() / 2) - 16;
    const seatLift = () => G.SEATS[seatId()].lift;
    const seatWord = () => G.SEATS[seatId()].short;
    function drawSeat() {
      const g = seatPic();
      const x0 = seatX();
      const y0 = GROUND - g.length;
      for (let j = 0; j < g.length; j++) for (let i = 0; i < g[j].length; i++) if (g[j][i]) px(x0 + i, y0 + j, 1, 1, g[j][i]);
    }

    // The subject garden's flower bed: a wooden planter on the right, one plant for each subject.
    // Click it (or one of its plants) to open the garden. Plants only ever grow.
    const BED = { h: 6, pad: 4, gap: 12, minGap: 9, sign: 9 }; // gap: room for each plant
    const WOOD = { line: '#7a5a4e', top: '#5a3f3a', wood: '#f2c79a', woodDark: '#d99f70', soil: '#8a5a3a', soilDark: '#6e4634' };
    /** Where the bed and its plants are: { x0, x1, plants: [{ tagId, name, x, stage, kind, color }], more }. */
    function bedLayout() {
      const bed = A.gardenPlants(state());
      const right = W - 5;
      const room = right - (seatX() + seatW() + 12) - BED.sign - BED.pad * 2;
      const fit = Math.max(1, Math.floor(room / BED.minGap));
      // No room for them all: the most grown ones, still in your subjects' order.
      const shown = bed.length <= fit ? bed : bed.map((p, i) => ({ p, i })).sort((a, b) => b.p.points - a.p.points || a.i - b.i).slice(0, fit).sort((a, b) => a.i - b.i).map((x) => x.p);
      const gap = shown.length ? Math.max(BED.minGap, Math.min(BED.gap, Math.floor(room / shown.length))) : 0;
      const width = BED.sign + BED.pad * 2 + Math.max(shown.length * gap, 14);
      const x0 = right - width;
      const first = x0 + BED.sign + BED.pad + Math.floor(gap / 2);
      return {
        x0, x1: right,
        plants: shown.map((p, i) => ({ tagId: p.tag.id, name: p.tag.name, x: first + i * gap, stage: p.stage, stageName: p.stageName, kind: p.plant.kind, color: p.tag.color })),
        more: bed.length - shown.length,
      };
    }
    const plantCache = new Map();
    function plantPic(kind, stage, color) {
      const key = `${kind}:${stage}:${color}`;
      if (!plantCache.has(key)) {
        const c = document.createElement('canvas');
        c.width = S.PLANT_W;
        c.height = S.PLANT_H;
        S.drawGrid(c.getContext('2d'), S.plant(kind, stage, color), 0, 0, 1);
        if (plantCache.size > 120) plantCache.clear();
        plantCache.set(key, c);
      }
      return plantCache.get(key);
    }
    let bedNow = null; // this frame's bed, for clicks and tips
    function drawBed(now) {
      const L = bedNow = bedLayout();
      const soilY = GROUND - BED.h + 1; // the row the plants stand on
      const x0 = L.x0;
      const w = L.x1 - x0;
      // the soil inside, then the plants, then the planks in front of their stems
      px(x0 + BED.sign, soilY - 1, w - BED.sign, 2, WOOD.soilDark);
      px(x0 + BED.sign + 1, soilY, w - BED.sign - 2, 1, WOOD.soil);
      const sway = Math.floor(now / 1100) % 2;
      L.plants.forEach((p, i) => {
        const pic = plantPic(p.kind, p.stage, p.color);
        const lean = p.stage >= 4 && (i + sway) % 2 ? 1 : 0; // a gentle nod in the breeze
        ctx.drawImage(pic, p.x - S.PLANT_W / 2 + 0.5 + lean | 0, soilY - S.PLANT_H + 1);
      });
      px(x0 + BED.sign, GROUND - BED.h + 2, w - BED.sign, BED.h - 2, WOOD.line);
      px(x0 + BED.sign + 1, GROUND - BED.h + 3, w - BED.sign - 2, BED.h - 4, WOOD.wood);
      px(x0 + BED.sign + 1, GROUND - 2, w - BED.sign - 2, 1, WOOD.woodDark);
      for (let x = x0 + BED.sign + 12; x < L.x1 - 4; x += 12) px(x, GROUND - BED.h + 3, 1, BED.h - 4, WOOD.woodDark);
      // a little sign at the end, with a flower on it (and how many more are in the garden, if they don't all fit)
      const sx = x0;
      px(sx + 3, GROUND - 8, 1, 8, WOOD.line);
      px(sx, GROUND - 15, 8, 7, WOOD.line);
      px(sx + 1, GROUND - 14, 6, 5, WOOD.wood);
      if (L.more > 0) {
        px(sx + 2, GROUND - 12, 1, 1, WOOD.line); px(sx + 1, GROUND - 12, 1, 1, WOOD.line); px(sx + 2, GROUND - 13, 1, 1, WOOD.line); px(sx + 2, GROUND - 11, 1, 1, WOOD.line);
        px(sx + 4, GROUND - 13, 1, 3, WOOD.line); px(sx + 5, GROUND - 13, 1, 3, WOOD.line);
      } else {
        px(sx + 3, GROUND - 13, 2, 1, '#ff8fb1'); px(sx + 2, GROUND - 12, 4, 1, '#ff8fb1'); px(sx + 3, GROUND - 12, 2, 1, '#ffd76e'); px(sx + 3, GROUND - 11, 2, 1, '#ff8fb1');
      }
    }
    const bedSpot = () => bedNow || (bedNow = bedLayout()); // (before the first frame, work it out)
    const onBed = (p) => { const L = bedSpot(); return p.x >= L.x0 - 1 && p.x <= L.x1 + 1 && p.y >= GROUND - 30 && p.y <= GROUND + 1; };
    /** The plant under the cursor, if any. */
    function plantAt(p) {
      if (!onBed(p)) return null;
      const tall = [5, 7, 12, 15, 19, 22]; // about how tall each stage stands
      return bedSpot().plants.find((q) => Math.abs(p.x - q.x) <= 5 && p.y >= GROUND - BED.h - 2 - tall[q.stage]) || null;
    }

    function line(x0, y0, x1, y1, c) {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      const dx = Math.abs(x1 - x0);
      const dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1;
      const sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      for (let i = 0; i < 300; i++) {
        px(x0, y0, 1, 1, c);
        if (x0 === x1 && y0 === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x0 += sx; }
        if (e2 <= dx) { err += dx; y0 += sy; }
      }
    }
    // When they run off with the wand, they hold it up in their raised paw by the stick, like a fairy wand.
    const WAND_GRIP = { x: 2, y: 7 }; // where their paw holds the stick, in the wand picture (10 x 10)
    const PAW_UP = { x: 25, y: 23 }; // their raised paw, in the pet picture (the same for every pet)
    const wandUp = () => toy.kind === 'feather' && toy.carried;
    const HOLDS_WAND = ['carry', 'idle', 'walk', 'sit', 'tochair', 'watch', 'pat', 'react', 'bump']; // they keep it while doing these
    function wandInPaw() {
      const d = pet.drawn || { x: Math.round(pet.x), y: petY() };
      return { x: d.x + PAW_UP.x - WAND_GRIP.x, y: d.y + PAW_UP.y - WAND_GRIP.y };
    }
    // Where the toy is, for grabbing it and for tips: the middle of the wand while it's in their paw.
    function toyAt() {
      if (!wandUp()) return { x: toy.x, y: toy.y };
      const w = wandInPaw();
      return { x: w.x + 5, y: w.y + 5 };
    }
    function drawToy() {
      const k = toy.kind;
      const cx = Math.round(toy.x);
      const cy = Math.round(toy.y);
      const shadow = colors.dark ? '#07060d' : 'rgba(80, 120, 70, 0.35)';
      if (k === 'feather') {
        if (toy.held) {
          // the wand in your hand, held by the end of the stick (it jiggles when they swat it)
          const jig = performance.now() < toy.jiggle ? (Math.floor(performance.now() / 70) % 2 ? 1 : -1) : 0;
          S.drawGrid(ctx, S.picture('toy', 'wand'), toy.hx + jig, toy.hy - WAND_TIP.h, 1);
        } else if (toy.carried) {
          // up in their raised paw, held by the stick, the feather at the top
          const w = wandInPaw();
          S.drawGrid(ctx, S.picture('toy', 'wand'), w.x, w.y, 1);
        } else {
          px(cx - 6, GROUND, 13, 1, shadow);
          S.drawGrid(ctx, S.picture('toy', 'wandlie'), cx - 7, cy - 2, 1);
        }
        return;
      }
      if (!toy.held && !toy.carried) px(cx - 2, GROUND, 5, 1, shadow);
      const pic = S.picture('toy', k || 'ball');
      if (pic) S.drawGrid(ctx, pic, cx - Math.floor(pic[0].length / 2), cy - Math.floor(pic.length / 2), 1);
    }
    // The snack you're holding over the yard.
    function drawLure() {
      if (!lure) return;
      const pic = S.picture('treat', lure.id);
      if (pic) S.drawGrid(ctx, pic, Math.round(lure.x - 5), Math.round(lure.y - 5), 1);
    }

    const spriteCache = new Map();
    function sprite(o) {
      const s = state();
      const pt = s.settings.activePet;
      const outfit = Object.assign({}, A.activeOutfit(s, pt));
      if (special && !outfit.head) {
        if (['birthday', 'nye', 'newyear', 'lunar'].includes(special.id)) outfit.head = 'partyhat';
        else if (special.id === 'halloween') outfit.head = 'wizardhat';
        else if (special.id === 'xmas' || special.id === 'xmaseve') { outfit.head = 'beanie'; if (!outfit.neck) outfit.neck = 'scarf'; }
      }
      const opts = { pet: pt, design: s.settings.petDesigns[pt], outfit, eyes: o.eyes || 'open', mouth: o.mouth, look: o.look || 0, pose: o.pose || 'idle' };
      const key = JSON.stringify(opts);
      if (!spriteCache.has(key)) {
        const c = document.createElement('canvas');
        c.width = S.W;
        c.height = S.H;
        S.drawGrid(c.getContext('2d'), S.compose(opts), 0, 0, 1);
        if (spriteCache.size > 80) spriteCache.clear();
        spriteCache.set(key, c);
      }
      return spriteCache.get(key);
    }

    function petLook(now) {
      if (pet.face && now < pet.faceUntil) return pet.face;
      const m = pet.mode;
      if (m === 'sleep') return { eyes: 'sleep', mouth: 'flat' };
      if (m === 'bump') return { pose: 'paw', mouth: 'open' };
      const paw = now < pet.pawUntil ? 'paw' : 'idle';
      const toward = (x) => (x > pet.x + 18 ? 1 : x < pet.x + 14 ? -1 : 0);
      if (m === 'watch') return { mouth: 'o', look: toward(toy.x) };
      if (m === 'chase') return { mouth: 'open', look: pet.target > pet.x ? 1 : -1, pose: paw };
      // Holding the toy in their mouth, then tossing it back to you.
      // (The feather wand they hold up in a paw instead, so their mouth is free.)
      if (m === 'carry') return { eyes: 'happy', mouth: wandUp() ? 'cat' : 'flat', look: pet.target > pet.x ? 1 : pet.target < pet.x ? -1 : 0 };
      if (m === 'toss') return { eyes: 'happy', mouth: 'flat' };
      if (m === 'pounce') return { mouth: 'open', look: toward(toy.x), pose: pet.jumping ? 'paw' : paw };
      if (m === 'beg') {
        if (pet.begging) return { eyes: 'happy', mouth: 'cat', pose: 'paw' };
        return { mouth: 'open', look: lure ? toward(lure.x) : 0, pose: pet.jumping ? 'paw' : 'idle' };
      }
      if (m === 'eat') return { eyes: 'happy', mouth: Math.floor(now / 140) % 2 ? 'open' : 'cat' };
      if (m === 'held') return { eyes: 'happy', mouth: 'open' };
      if (m === 'fall') return { eyes: 'open', mouth: 'o' };
      const blink = now > pet.blinkAt && now < pet.blinkAt + 140;
      if (now > pet.blinkAt + 140) pet.blinkAt = now + rand(2500, 5000);
      const look = m === 'walk' || m === 'exit' || m === 'home' || m === 'tochair' ? (pet.target > pet.x ? 1 : -1) : 0;
      const hap = G.happiness(state().pet, Date.now());
      return { eyes: blink ? 'blink' : hap < 30 ? 'squint' : 'open', mouth: hap >= 70 ? 'cat' : hap < 30 ? 'flat' : 'smile', look };
    }

    const petY = () => GROUND - 35 - Math.round(pet.lift);
    function drawPet(now) {
      if (pet.mode === 'inside') return;
      const m = pet.mode;
      const trotting = (m === 'beg' || m === 'pounce' || m === 'carry') && Math.abs(pet.target - pet.x) > 1;
      const moving = m === 'walk' || m === 'exit' || m === 'home' || m === 'chase' || m === 'tochair' || trotting;
      const step = m === 'chase' || m === 'pounce' ? 90 : m === 'carry' || m === 'beg' ? 120 : 160;
      let bob = moving && Math.floor(now / step) % 2 ? -1 : 0;
      if (m === 'watch' || (pet.face && now < pet.faceUntil && pet.face.hop)) bob = Math.floor(now / 120) % 2 ? -2 : 0;
      if (m === 'held') bob = Math.floor(now / 160) % 2 ? -1 : 0;
      if (pet.jumping) bob = 0;
      let look = petLook(now);
      if (wandUp()) look = Object.assign({}, look, { pose: 'paw' }); // holding the wand up
      const img = sprite(look);
      const x = Math.round(pet.x);
      const y = petY() + bob;
      pet.drawn = { x, y, pose: look.pose || 'idle' };
      const inDoor = (pet.mode === 'exit' || pet.mode === 'home') && pet.x < PET_OUT - 6;
      if (inDoor) { ctx.save(); ctx.beginPath(); ctx.rect(DOOR.x, 0, W, H); ctx.clip(); }
      ctx.drawImage(img, x, y);
      if (inDoor) ctx.restore();
    }

    function drawFood() {
      if (!food) return;
      const pic = S.picture('treat', food.id);
      if (pic) S.drawGrid(ctx, pic, Math.round(food.x - 5), Math.round(food.y - 9), 1);
    }

    function particle(kind, x, y, o = {}) {
      parts.push(Object.assign({ pic: S.picture(o.treat ? 'treat' : 'fx', kind), x, y, vx: rand(-8, 8), vy: -rand(18, 30), g: 0, life: 0, max: 1.3 }, o));
    }
    function drawParts(dt) {
      parts = parts.filter((p) => (p.life += dt) < p.max);
      for (const p of parts) {
        p.vy += p.g * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (!p.pic) continue;
        ctx.globalAlpha = clamp(1.4 - p.life / p.max * 1.4 + 0.4, 0, 1);
        S.drawGrid(ctx, p.pic, Math.round(p.x), Math.round(p.y), 1);
      }
      ctx.globalAlpha = 1;
    }

    // ---------- speech ----------
    function say(text, ms = 3800) {
      bubble.textContent = text;
      bubble.hidden = false;
      bubble.classList.remove('pop');
      void bubble.offsetWidth;
      bubble.classList.add('pop');
      bubbleUntil = performance.now() + ms;
    }
    function placeBubble(now) {
      if (bubble.hidden) return;
      if (now > bubbleUntil || pet.mode === 'inside') { bubble.hidden = true; return; }
      const w = bubble.offsetWidth;
      const cx = clamp((pet.x + 16) * scale, w / 2 + 4, W * scale - w / 2 - 4);
      bubble.style.left = `${cx}px`;
      bubble.style.bottom = `${(H - petY() - 2) * scale}px`;
    }

    /** Where a tip points: a spot in the yard (logical pixels) or an element on the page. */
    function coachTarget() {
      const t = coach.target;
      if (t === 'pet') return { x: pet.x + 16, y: petY() + 20, hw: 13 };
      if (t === 'ball') { const c = toyAt(); return { x: c.x, y: c.y, hw: (toy.kind === 'feather' && !toy.held ? 7 : phys().r) + 2 }; }
      if (t === 'garden') { const L = bedSpot(); return { x: (L.x0 + L.x1) / 2, y: GROUND - 10, hw: (L.x1 - L.x0) / 2 + 2 }; }
      if (t === 'chair') return { x: seatX() + seatW() / 2, y: GROUND - Math.round(seatH() / 2), hw: seatW() / 2 + 3 };
      if (typeof t === 'function') {
        const el = t();
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const w = wrap.getBoundingClientRect();
        return { below: true, cx: r.left + r.width / 2 - w.left, top: r.top - w.top };
      }
      return null;
    }
    function placeCoach() {
      if (!coach) { coachEl.hidden = true; return; }
      // Wait until your companion is out and has said hello.
      if (!coachReady) {
        if (pet.mode === 'inside' || pet.mode === 'exit' || !bubble.hidden) { coachEl.hidden = true; return; }
        coachReady = true;
      }
      const tg = coachTarget();
      if (!tg) { coachEl.hidden = true; return; }
      coachEl.hidden = false;
      const ww = W * scale;
      const hh = H * scale;
      const cw = coachEl.offsetWidth;
      const ch = coachEl.offsetHeight;
      let left;
      let top;
      let side;
      if (tg.below) {
        side = 'down';
        left = clamp(tg.cx - cw / 2, 8, ww - cw - 8);
        top = clamp(tg.top - ch - 14, 8, hh - ch / 2);
        coachEl.style.setProperty('--ax', `${clamp(tg.cx - left, 16, cw - 16)}px`);
      } else {
        const tx = tg.x * scale;
        const ty = tg.y * scale;
        const gap = tg.hw * scale + 14;
        side = tx + gap + cw + 8 <= ww ? 'left' : 'right';
        left = side === 'left' ? tx + gap : tx - gap - cw;
        top = clamp(ty - ch / 2, 8, hh - ch - 8);
        coachEl.style.setProperty('--ay', `${clamp(ty - top, 14, ch - 14)}px`);
      }
      coachEl.dataset.side = side;
      coachEl.style.left = `${Math.round(left)}px`;
      coachEl.style.top = `${Math.round(top)}px`;
    }

    // ---------- behaviour ----------
    function setFace(face, ms) { pet.face = face; pet.faceUntil = performance.now() + ms; }
    function idle(now, ms) { pet.mode = pet.seated ? 'sit' : 'idle'; pet.until = now + (ms || rand(3000, 7000)); }
    function standUp() { pet.seated = false; pet.lift = 0; }
    function sitDown(now) {
      pet.x = seatPetX();
      pet.seated = true;
      pet.lift = seatLift();
      pet.vy = 0;
      idle(now);
      setFace({ eyes: 'happy', mouth: 'cat' }, 1200);
      say(G.pick(['Ahh, comfy!', `Nice ${seatWord()}!`, 'I could sit here all day.', 'Best seat in the yard!']), 2600);
      hooks.onTip('sit');
    }
    /** Every so often your companion asks for a fist bump. */
    function maybeBump(now) {
      if (Date.now() - lastBumpAsk < 50000 || Math.random() >= 0.35) return false;
      lastBumpAsk = Date.now();
      pet.mode = 'bump';
      pet.until = now + 6500;
      say(`${G.pick(G.LINES.bumpAsk, you())} Click my paw!`, 6500);
      return true;
    }
    function walkTo(x, mode = 'walk') { pet.target = clamp(x, PET_OUT - 4, W - 44); pet.mode = mode; }
    function moveToward(target, speed, dt) {
      const d = target - pet.x;
      const stepPx = speed * dt;
      if (Math.abs(d) <= stepPx) { pet.x = target; return true; }
      pet.x += Math.sign(d) * stepPx;
      return false;
    }

    /** A hop up into the air (to catch a toy, snatch a snack or swat a feather). */
    function jump(power) {
      if (pet.jumping || pet.lift > 0 || pet.seated) return;
      pet.jumping = true;
      pet.jv = power;
    }
    const mouth = () => ({ x: pet.x + 16, y: petY() + 22 });
    function squeak() {
      particle('note', toy.x - 2, toy.y - 9, { vx: rand(-6, 6), vy: -16, max: 0.9 });
    }
    /** The toy you picked in the toy box. A new one drops into the yard. */
    function syncToy(now) {
      const want = state().settings.toy;
      const k = TOY_PHYS[want] ? want : 'ball';
      if (toy.kind === k) return;
      const first = !toy.kind;
      toy.kind = k;
      Object.assign(toy, { held: false, carried: false, thrown: false, from: null, vx: 0, vy: 0, bats: 0, swats: 0 });
      if (['chase', 'carry', 'toss', 'pounce', 'watch'].includes(pet.mode) && !food) idle(now, 1200);
      if (first) { toy.y = GROUND - phys().r; return; }
      toy.x = clamp(pet.mode === 'inside' ? W - 50 : pet.x + (pet.x < W / 2 ? 48 : -16), 10, W - 12);
      toy.y = 6;
      if (pet.mode !== 'inside' && pet.mode !== 'sleep') {
        say(`Ooh, the ${toyInfo().name.toLowerCase()}! ${toyInfo().tip}`, 4200);
        setFace({ eyes: 'happy', mouth: 'open', hop: true }, 900);
      }
    }

    function update(now, dt) {
      syncToy(now);
      // Busy with something else? Then they drop the toy. (The wand they keep while they potter about.)
      if (toy.carried && !(wandUp() ? HOLDS_WAND : ['carry', 'toss']).includes(pet.mode)) { toy.carried = false; toy.vy = -40; toy.moving = true; }
      // A little sparkle now and then from the wand in their paw.
      if (wandUp() && Math.random() < dt * 0.7) { const w = wandInPaw(); particle('sparkle', w.x + 7, w.y + 1, { vy: -8, max: 0.7 }); }
      // the toy
      if (toy.kind === 'feather' && toy.held) {
        // The feather sits at the tip of the stick, wherever your hand goes.
        toy.vx = 0;
        toy.vy = 0;
        toy.x = toy.hx + WAND_TIP.x;
        toy.y = toy.hy - WAND_TIP.y;
      } else if (toy.carried) {
        const mo = wandUp() ? toyAt() : mouth(); // the wand is up in their paw
        toy.x = mo.x;
        toy.y = mo.y + (toy.kind === 'feather' ? 0 : 1);
      } else if (!toy.held) {
        const P = phys();
        const floor = GROUND - P.r;
        if (toy.y < floor || toy.vy < 0 || Math.abs(toy.vx) > 0.5) {
          // A flying disc floats down slowly while it's flying fast.
          let g = 420;
          if (P.glide && toy.y < floor && Math.abs(toy.vx) > 35) {
            toy.vx *= 1 - Math.min(1, 0.35 * dt);
            if (toy.vy > 0) g = 110;
          }
          toy.vy += g * dt;
          toy.x += toy.vx * dt;
          toy.y += toy.vy * dt;
          if (toy.y >= floor) {
            const hit = toy.vy;
            toy.y = floor;
            toy.vy = Math.abs(toy.vy) > 40 ? -toy.vy * P.bounce : 0;
            toy.vx *= toy.vy ? 0.8 : 1 - Math.min(1, P.roll * dt);
            if (toyInfo().squeak && hit > 90) squeak();
          }
          if (toy.x < P.r) { toy.x = P.r; toy.vx = Math.abs(toy.vx) * 0.6; }
          if (toy.x > W - P.r) { toy.x = W - P.r; toy.vx = -Math.abs(toy.vx) * 0.6; }
          if (Math.abs(toy.vx) < 2 && toy.y >= floor && !toy.vy) toy.vx = 0;
          toy.moving = !(toy.vx === 0 && toy.vy === 0 && toy.y >= floor);
        } else toy.moving = false;
      }
      // a snack falling to the ground
      if (food) {
        food.vy += 400 * dt;
        food.y = Math.min(GROUND, food.y + food.vy * dt);
      }
      if (door.open && door.closeAt && now > door.closeAt) { door.open = false; door.closeAt = 0; }
      // a hop in the air
      if (pet.jumping) {
        pet.jv -= 420 * dt;
        pet.lift = Math.max(0, pet.lift + pet.jv * dt);
        if (pet.lift <= 0 && pet.jv < 0) { pet.jumping = false; pet.jv = 0; pet.lift = 0; }
      }
      // A snack held over the yard: they come over for it (unless they're busy).
      if (lure && !food && ['idle', 'walk', 'sit', 'watch', 'pat', 'react', 'bump', 'chase', 'pounce', 'sleep'].includes(pet.mode)) {
        wake(now);
        if (toy.carried) { toy.carried = false; toy.vy = -40; }
        pet.mode = 'beg';
        pet.begging = false;
        if (!lure.noticed) { lure.noticed = true; say(G.pick(['Ooh, a snack!', 'Is that for me?', 'Yummy! Over here!', '*sniff sniff*']), 1800); }
      }

      const m = pet.mode;
      if (pet.seated && !['sit', 'pat', 'react', 'bump', 'sleep', 'watch', 'eat'].includes(m)) standUp();
      if (m === 'inside') {
        if (now > pet.until) {
          door.open = true;
          door.closeAt = 0;
          pet.x = PET_IN;
          walkTo(PET_OUT + 6, 'exit');
        }
      } else if (m === 'exit') {
        if (moveToward(pet.target, WALK, dt)) {
          door.closeAt = now + 700;
          if (pet.greet) { say(pet.greet, 5200); pet.greet = null; setFace({ eyes: 'happy', mouth: 'open', hop: true }, 1200); }
          if (special) confetti();
          if (night()) pet.wokeUntil = now + 8000;
          idle(now, 2600);
        }
      } else if (m === 'idle') {
        if (now > pet.until) {
          if (night() && now > pet.wokeUntil) { pet.mode = 'sleep'; return; }
          if (!maybeBump(now)) walkTo(rand(PET_OUT, W - 46));
        }
      } else if (m === 'sit') {
        // Sitting still on the seat, so you can pat them easily. (Keep up if the seat was swapped.)
        pet.x = seatPetX();
        pet.lift = seatLift();
        if (now > pet.until) {
          if (night() && now > pet.wokeUntil) { pet.mode = 'sleep'; return; }
          if (!maybeBump(now)) pet.until = now + rand(4000, 8000);
        }
      } else if (m === 'tochair') {
        if (moveToward(pet.target, WALK * 1.5, dt)) sitDown(now);
      } else if (m === 'fall') {
        pet.vy += 420 * dt;
        pet.lift = Math.max(0, pet.lift - pet.vy * dt);
        if (!pet.lift) {
          pet.vy = 0;
          setFace({ eyes: 'squint', mouth: 'o' }, 500);
          idle(now, 2500);
        }
      } else if (m === 'walk') {
        if (moveToward(pet.target, WALK, dt)) idle(now);
      } else if (m === 'home') {
        if (moveToward(PET_IN, WALK, dt)) {
          pet.mode = 'inside';
          pet.until = now + 2600;
          pet.greet = "I'm back!";
          door.closeAt = now + 250;
        }
      } else if (m === 'chase') {
        if (food) chaseFood(now, dt);
        else if (toy.held || toy.kind === 'feather') idle(now, 1500);
        else chaseToy(now, dt);
      } else if (m === 'carry') {
        // Trot back to where you threw it from, then toss it to you.
        if (moveToward(pet.target, RUN * 0.7, dt) && !pet.jumping) {
          if (wandUp()) { idle(now); say(G.pick(['Look, a magic wand!', "It's mine now. Hehe!", 'Abracadabra!']), 2000); } // they keep the wand
          else { pet.mode = 'toss'; pet.until = now + 600; }
        }
      } else if (m === 'toss') {
        if (now > pet.until) tossBack(now);
      } else if (m === 'watch') {
        // Waiting for you to throw it again.
        if (!toy.held && pet.until && now > pet.until) idle(now);
      } else if (m === 'pounce') {
        pounce(now, dt);
      } else if (m === 'beg') {
        beg(now, dt);
      } else if (m === 'pat' || m === 'eatdone' || m === 'react') {
        if (now > pet.until) idle(now);
      } else if (m === 'eat') {
        if (now > pet.until) idle(now, 1500);
      } else if (m === 'bump') {
        if (now > pet.until) {
          say(G.pick(G.LINES.bumpMiss, you()));
          setFace({ eyes: 'squint', mouth: 'flat' }, 900);
          idle(now);
        }
      } else if (m === 'sleep') {
        if (Math.random() < dt * 0.8) particle('z', pet.x + 22, petY() + 6, { vx: rand(2, 6), vy: -10, max: 1.6 });
        if (!night()) idle(now);
      }
    }

    // ---------- fetch ----------
    function chaseToy(now, dt) {
      const P = phys();
      const mo = mouth();
      pet.target = clamp(toy.x - 16, HX - 6, W - 36);
      const there = moveToward(pet.target, RUN, dt);
      const air = toy.y < GROUND - P.r - 1;
      const dx = toy.x - mo.x;
      // Leap for it as it comes down near them.
      if (air && Math.abs(dx) < 10 && toy.y < mo.y - 3 && toy.y > mo.y - 24 && toy.vy > -30) jump(toy.y < mo.y - 12 ? 125 : 95);
      if (air && Math.hypot(dx, toy.y - mo.y) <= P.r + 3) { grab(now, true); return; }
      if (air || Math.abs(dx) > 6) { if (!(there && !toy.moving)) return; }
      // Yarn gets a pounce and a swat or two before they bring it back.
      if (toyInfo().play === 'bat' && toy.bats < toy.batsWanted) batToy(now);
      else grab(now, false);
    }
    function grab(now, caught) {
      Object.assign(toy, { carried: true, held: false, moving: false, vx: 0, vy: 0 });
      if (toyInfo().squeak) squeak();
      if (caught) {
        say(G.pick(['Nice catch!', 'Got it!', 'Caught it!', 'Mid-air!']), 1600);
        particle('star', pet.x + 12, petY() - 2);
      }
      pet.mode = 'carry';
      // Back to where you threw it from (the middle, if it just rolled away).
      const back = toy.from != null ? toy.from : W / 2;
      pet.target = clamp(back - 16, PET_OUT - 4, W - 44);
    }
    function tossBack(now) {
      const mo = mouth();
      toy.carried = false;
      toy.x = mo.x;
      toy.y = mo.y;
      toy.vx = (toy.x < W / 2 ? 1 : -1) * rand(18, 40);
      toy.vy = -rand(120, 150);
      toy.moving = true;
      toy.from = null;
      jump(70);
      setFace({ eyes: 'happy', mouth: 'open' }, 900);
      if (toyInfo().squeak) squeak();
      if (toy.thrown) {
        toy.thrown = false;
        say(G.pick(['Again! Again!', 'Your turn!', 'Throw it again!', ...G.LINES.ballYes], you()), 2400);
        particle('heart', pet.x + 10, petY() + 2);
        hooks.onInteract('ball');
        hooks.onTip('ball');
      }
      pet.mode = 'watch';
      pet.until = now + 5000;
    }
    function batToy(now) {
      toy.vx = (Math.random() < 0.5 ? -1 : 1) * rand(45, 85);
      toy.vy = -rand(30, 70);
      toy.moving = true;
      toy.bats++;
      pet.pawUntil = now + 380;
      jump(70);
      particle('sparkle', toy.x - 1, toy.y - 4, { vy: -8 });
      if (toy.bats === 1) say(G.pick(['Pounce!', 'Swat swat!', 'Gotcha! ...nope!', 'Hehe, it rolls!']), 1500);
    }
    // The feather wand: they follow the feather, jump for it and swat it.
    function pounce(now, dt) {
      if (!(toy.kind === 'feather' && toy.held)) { idle(now, 1500); return; }
      pet.target = clamp(toy.x - 16, HX - 6, W - 36);
      if (!pet.jumping) moveToward(pet.target, RUN * 0.8, dt);
      const pw = { x: pet.x + 16, y: petY() + 16 };
      const dx = toy.x - pw.x;
      if (Math.abs(dx) < 9 && toy.y < pw.y && toy.y > pw.y - 26 && now > pet.nextJump) {
        jump(toy.y < pw.y - 10 ? 125 : 85);
        pet.nextJump = now + rand(600, 900);
        pet.pawUntil = now + 400;
      }
      // They swat it at paw height, or down by their feet.
      if (Math.abs(dx) < 8 && toy.y > pw.y - 8 && toy.y < pw.y + 16 && now - toy.lastSwat > 450) {
        toy.lastSwat = now;
        toy.swats++;
        toy.jiggle = now + 280;
        pet.pawUntil = now + 350;
        particle('sparkle', toy.x - 1, toy.y - 2, { vy: -10, max: 0.8 });
        if (toy.swats % 3 === 0 && now - toy.lastCount > 8000) { toy.lastCount = now; hooks.onInteract('ball'); hooks.onTip('ball'); }
        // After a few swats they catch it, and run off holding the wand up in a paw.
        if ((toy.swats >= 3 && Math.random() < 0.4) || toy.swats >= 6) { snatchWand(now); return; }
        if (toy.swats % 2 === 0) say(G.pick(['Swat!', 'Almost!', 'Hehe, so floaty!', 'Gonna get it!']), 1400);
      }
    }
    /** You hand them the wand: they hold it up in a paw. */
    function giveWand(now) {
      Object.assign(toy, { held: false, carried: true, moving: false, vx: 0, vy: 0, from: null, thrown: false, swats: 0 });
      idle(now, rand(3000, 6000));
      setFace({ eyes: 'happy', mouth: 'open' }, 1000);
      say(G.pick(['For me? Thank you!', 'Ooh, a magic wand!', "I'll keep it safe!", 'Abracadabra!']), 2000);
      particle('heart', pet.x + 12, petY() + 2);
      if (now - toy.lastCount > 8000) { toy.lastCount = now; hooks.onInteract('ball'); }
    }
    function snatchWand(now) {
      Object.assign(toy, { held: false, carried: true, moving: false, vx: 0, vy: 0, from: null, thrown: false });
      canvas.style.cursor = 'grab';
      pet.mode = 'carry';
      pet.target = clamp(pet.x + (pet.x < W / 2 ? 44 : -44), PET_OUT - 4, W - 44);
      setFace({ eyes: 'happy', mouth: 'open' }, 900);
      say(G.pick(['Got it! Mine!', 'Hehe, I caught it!', 'Gotcha!', 'Mine now! Hehe.']), 1800);
      particle('star', pet.x + 12, petY() - 2);
      particle('heart', pet.x + 12, petY() + 2);
    }

    // ---------- snacks ----------
    // A snack in your hand: they follow it about, jump for it, sit up and beg, or nibble it from your hand.
    function beg(now, dt) {
      if (!lure) { pet.begging = false; idle(now, 1500); return; }
      const mo = mouth();
      pet.target = clamp(lure.x - 16, HX - 6, W - 36);
      const there = pet.jumping ? false : moveToward(pet.target, RUN * 0.75, dt);
      const dx = lure.x - mo.x;
      if (Math.hypot(dx, lure.y - mo.y) < 7) {
        // Right at their mouth: a quick snatch in mid-jump, or a nibble once it's held there a moment.
        if (!lure.near) lure.near = now;
        if (pet.jumping || now - lure.near > 300) { handFeed(now, pet.jumping); return; }
      } else lure.near = 0;
      const above = lure.y < mo.y - 3;
      const reach = above && Math.abs(dx) < 10;
      // Held still above them: sit up and beg. Waved about within reach: jump for it.
      pet.begging = there && reach && now - lure.still > 700;
      if (there && reach && lure.y > mo.y - 26 && now - lure.still < 1500 && now > pet.nextJump) {
        jump(lure.y < mo.y - 14 ? 125 : 95);
        pet.nextJump = now + rand(700, 1100);
      }
      if (pet.begging && !lure.begged) { lure.begged = true; say(G.pick(['Pretty please?', '*sits nicely*', "I'll be good!", 'Pleeease?']), 2000); }
    }
    function handFeed(now, snatched) {
      const id = lure.id;
      lure = null;
      pet.begging = false;
      if (hooks.onHandFed) hooks.onHandFed();
      food = { id, x: mouth().x, y: GROUND, vy: 0 };
      eat(now, snatched ? 'Snatched it! Hehe.' : 'Nom! Right from your hand!');
    }
    // A snack you dropped: they run under it and catch it if they can.
    function chaseFood(now, dt) {
      const mo = mouth();
      pet.target = clamp(food.x - 16, HX - 6, W - 36);
      const there = moveToward(pet.target, RUN, dt);
      const air = food.y < GROUND;
      const fy = food.y - 4;
      if (air && Math.hypot(food.x - mo.x, fy - mo.y) < 7) { eat(now, 'Caught it!'); return; }
      if (air && Math.abs(food.x - mo.x) < 8 && fy < mo.y - 3 && fy > mo.y - 24) jump(110);
      if (there && !air) eat(now);
    }

    async function eat(now, line) {
      const id = food.id;
      food = null;
      pet.mode = 'eat';
      pet.until = now + 1300;
      for (let i = 0; i < 3; i++) particle('crumb', pet.x + 16, petY() + 24, { vy: -rand(10, 20), vx: rand(-14, 14), g: 60, max: 0.8 });
      const fx = await hooks.onFeed(id);
      if (!fx) { say(`No ${G.TREATS[id].name.toLowerCase()} left!`); return; }
      say(fx.favorite ? G.pick(G.LINES.favorite, you()) : line || G.pick(G.LINES.fed, you()));
      for (let i = 0; i < (fx.favorite ? 3 : 1); i++) particle('heart', pet.x + 10 + i * 5, petY() + 4);
      hooks.onTip('feed');
    }

    function confetti() {
      for (let i = 0; i < 14; i++) {
        particle(i % 3 ? 'sparkle' : 'star', rand(0, W), rand(-10, 10), { vx: rand(-6, 6), vy: rand(10, 24), g: 6, max: 3.2 });
      }
    }

    // ---------- input ----------
    function toLocal(e) {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
    }
    const onPet = (p) => pet.mode !== 'inside' && p.x >= pet.x + 2 && p.x <= pet.x + 30 && p.y >= petY() + 3 && p.y <= petY() + 36;
    /** Which bit of them you clicked: 'nose', 'paw' or 'body'. */
    const spotOn = (p) => (pet.drawn ? S.spot(Math.floor(p.x - pet.drawn.x), Math.floor(p.y - pet.drawn.y), pet.drawn.pose) : 'body');
    const onChair = (p) => p.x >= seatX() - 2 && p.x <= seatX() + seatW() + 2 && p.y >= GROUND - seatH() - 1 && p.y <= GROUND;
    const onToy = (p) => {
      if (wandUp()) { const c = toyAt(); return Math.abs(p.x - c.x) <= 7 && Math.abs(p.y - c.y) <= 7; }
      return toy.kind === 'feather' && !toy.held
        ? Math.abs(p.x - toy.x) <= 9 && Math.abs(p.y - toy.y) <= 5
        : Math.hypot(p.x - toy.x, p.y - toy.y) <= phys().r + 4;
    };
    const onHouse = (p) => p.x >= HX - 1 && p.x <= HX + 47 && p.y >= GROUND - 46 && p.y <= GROUND;

    /** Asleep? Wake up and stay up for a minute. Returns true if this woke them. */
    function wake(now, tip) {
      if (pet.mode !== 'sleep') return false;
      pet.wokeUntil = now + 60000;
      idle(now, 1600);
      setFace({ eyes: 'squint', mouth: 'o' }, 1400);
      say('*yawn* Oh, hi! It\'s late, you know.');
      if (tip) hooks.onTip(tip);
      return true;
    }

    function patCheck(p, now) {
      // A rub is a real back-and-forth: each turn counts once the cursor has gone 3 pixels the other way.
      if (pet.mode === 'bump') return; // they're waiting for a fist bump, not pats
      if (rub.ext == null) { rub.ext = p.x; rub.sign = 0; return; }
      const d = p.x - rub.ext;
      if (!rub.sign) {
        if (Math.abs(d) >= 2) { rub.sign = Math.sign(d); rub.ext = p.x; rub.flips.push(now); }
      } else if (Math.sign(d) === rub.sign) rub.ext = p.x;
      else if (Math.abs(d) >= 3) { rub.sign = -rub.sign; rub.ext = p.x; rub.flips.push(now); }
      rub.flips = rub.flips.filter((t) => now - t < 1300);
      if (rub.flips.length >= 3 && now - lastPat > 1100) {
        rub.flips = [];
        lastPat = now;
        if (wake(now, 'pat')) return;
        if (['chase', 'eat', 'held', 'fall', 'tochair', 'carry', 'toss', 'beg', 'pounce'].includes(pet.mode)) return;
        pet.mode = 'pat';
        pet.until = now + 1300;
        setFace({ eyes: 'happy', mouth: 'open' }, 1300);
        particle('heart', pet.x + 8, petY() + 6);
        particle('heart', pet.x + 18, petY() + 4);
        say(G.pick(G.LINES.pat, you()), 2600);
        hooks.onInteract('pat');
        hooks.onTip('pat');
      }
    }

    canvas.addEventListener('pointermove', (e) => {
      const p = toLocal(e);
      const now = performance.now();
      if (toy.held) {
        if (toy.kind === 'feather') {
          toy.hx = clamp(p.x, 0, W - 11);
          toy.hy = clamp(p.y, WAND_TIP.h, GROUND);
          return;
        }
        const r = phys().r;
        toy.x = clamp(p.x, r, W - r);
        toy.y = clamp(p.y, 4, GROUND - r);
        samples.push({ x: toy.x, y: toy.y, t: now });
        samples = samples.filter((s) => now - s.t < 110);
        return;
      }
      // Dragging your companion around (onto the bench, maybe).
      if (press && press.pet && (e.buttons & 1) && !drag && Math.hypot(p.x - press.x, p.y - press.y) > 3 && !['inside', 'exit', 'home', 'bump'].includes(pet.mode)) {
        wake(now);
        standUp();
        pet.jumping = false;
        pet.jv = 0;
        if (toy.carried) { toy.carried = false; toy.vy = -40; }
        drag = { dx: p.x - pet.x };
        pet.mode = 'held';
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
        say(onChair(p) ? 'Wheee!' : `Wheee! Put me on the ${seatWord()}?`, 1800);
      }
      if (drag) {
        pet.x = clamp(p.x - 16, HX - 6, W - 36);
        pet.lift = clamp(GROUND - 21 - p.y, 0, GROUND - 40);
        return;
      }
      const over = onPet(p);
      if (over) {
        patCheck(p, now);
        // Hold still while you're saying hi.
        if (pet.mode === 'walk') idle(now, 2500);
        else if (pet.mode === 'idle' || pet.mode === 'sit' || pet.mode === 'bump') pet.until = Math.max(pet.until, now + 1500);
      } else rub = { ext: null, sign: 0, flips: [] };
      const nm = name();
      if (onToy(p)) { canvas.style.cursor = 'grab'; }
      else if (over) { canvas.style.cursor = 'grab'; }
      else if (onChair(p)) { canvas.style.cursor = 'pointer'; }
      else if (onBed(p)) { canvas.style.cursor = 'pointer'; const pl = plantAt(p); canvas.title = pl ? `${pl.name}: ${pl.stageName.toLowerCase()}` : 'Subject garden'; }
      else if (onHouse(p)) { canvas.style.cursor = 'pointer'; }
      else { canvas.style.cursor = ''; }
      if (!onBed(p) && canvas.title) canvas.title = '';
    });

    canvas.addEventListener('pointerdown', (e) => {
      const p = toLocal(e);
      const now = performance.now();
      if (onToy(p)) {
        const tug = toy.carried;
        toy.held = true;
        toy.carried = false;
        toy.vx = 0;
        toy.vy = 0;
        samples = [{ x: toy.x, y: toy.y, t: now }];
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
        const busy = ['inside', 'exit', 'home', 'eat', 'held', 'fall', 'beg'].includes(pet.mode);
        if (toy.kind === 'feather') {
          // Pick up the wand by the end of its stick.
          toy.hx = clamp(p.x, 0, W - 11);
          toy.hy = clamp(p.y, WAND_TIP.h, GROUND);
          toy.x = toy.hx + WAND_TIP.x;
          toy.y = toy.hy - WAND_TIP.y;
          toy.swats = 0;
          if (!busy) {
            wake(now);
            pet.mode = 'pounce';
            say(G.pick(['Ooh, the feather!', "I'm gonna get it!", '*wiggles*']), 1800);
          }
        } else if (!busy) {
          wake(now);
          pet.mode = 'watch';
          pet.until = 0;
          say(tug ? G.pick(['Hey! Hehe.', 'Tug of war!', 'Okay, okay, throw it!']) : G.pick(['Throw it! Throw it!', 'Ready!', "I'm ready!"]), 2000);
        }
        e.preventDefault();
        return;
      }
      // While they hold out a paw, a click anywhere near them is a fist bump.
      const isPet = onPet(p) || (pet.mode === 'bump' && Math.abs(p.x - (pet.x + 16)) < 22 && p.y > petY() - 4 && p.y < GROUND + 2);
      press = { pet: isPet, chair: !isPet && onChair(p), bed: !isPet && onBed(p), plant: !isPet && plantAt(p), house: onHouse(p), x: p.x, y: p.y, at: now };
    });

    canvas.addEventListener('pointerup', (e) => {
      const p = toLocal(e);
      const now = performance.now();
      if (toy.held) {
        toy.held = false;
        canvas.style.cursor = 'grab';
        if (toy.kind === 'feather') {
          // Let go of it next to them and they take it and hold it. Anywhere else, it drops onto the grass.
          const near = (x, y) => x >= pet.x && x <= pet.x + 32 && y >= petY() - 4 && y <= GROUND;
          if (!['inside', 'exit', 'home', 'sleep', 'held', 'fall', 'eat', 'beg'].includes(pet.mode) && (near(toy.hx, toy.hy) || near(toy.x, toy.y))) { giveWand(now); return; }
          toy.moving = true;
          if (pet.mode === 'pounce') {
            idle(now, 2000);
            if (toy.swats >= 3) { say(G.pick(['That was fun!', 'Again later?', '*pant pant* Fun!']), 2000); setFace({ eyes: 'happy', mouth: 'cat' }, 1200); }
          }
          return;
        }
        const first = samples[0];
        const lastS = samples[samples.length - 1];
        const dt = Math.max(0.016, (lastS.t - first.t) / 1000);
        toy.vx = clamp((lastS.x - first.x) / dt, -320, 320);
        toy.vy = clamp((lastS.y - first.y) / dt, -320, 320);
        toy.moving = true;
        toy.thrown = true;
        toy.from = clamp(first.x, PET_OUT, W - 20);
        toy.bats = 0;
        toy.batsWanted = 1 + Math.floor(Math.random() * 3);
        if (['watch', 'idle', 'walk', 'pat', 'react', 'bump', 'sit'].includes(pet.mode)) pet.mode = 'chase';
        return;
      }
      const pr = press;
      press = null;
      if (drag) {
        drag = null;
        canvas.style.cursor = 'grab';
        if (Math.abs(pet.x - seatPetX()) <= 14) sitDown(now);
        else { pet.mode = 'fall'; pet.vy = 0; }
        return;
      }
      if (!pr || Math.hypot(p.x - pr.x, p.y - pr.y) > 6 || now - pr.at > 900) return;
      if (pr.pet) {
        if (wake(now, 'boop')) return;
        if (pet.mode === 'bump') {
          pet.mode = 'react';
          pet.until = now + 1200;
          setFace({ eyes: 'happy', mouth: 'open', pose: 'paw', hop: true }, 1200);
          say(G.pick(G.LINES.bumpYes, you()));
          for (let i = 0; i < 3; i++) particle('star', pet.x + 6 + i * 8, petY() + 6);
          hooks.onInteract('fistbump');
          return;
        }
        if (now - lastBoop < 600) return;
        lastBoop = now;
        const at = spotOn(p);
        if (at === 'nose') {
          setFace({ eyes: 'squint', mouth: 'o' }, 800);
          particle('sparkle', pet.x + 15, petY() + 16, { vy: -12 });
          say(G.pick(Math.random() < 0.3 ? G.LINES.cheer : G.LINES.boop, you()), 2200);
        } else if (at === 'paw') {
          // A paw: they wave it back.
          setFace({ eyes: 'happy', mouth: 'open', pose: 'paw' }, 900);
          particle('sparkle', pet.x + 25, petY() + 18, { vy: -12 });
          say(G.pick(G.LINES.paw, you()), 2200);
        } else {
          setFace({ eyes: 'happy', mouth: 'cat' }, 800);
          particle('heart', pet.x + 15, petY() + 6, { vy: -14 });
          say(G.pick(Math.random() < 0.3 ? G.LINES.cheer : G.LINES.poke, you()), 2200);
        }
        hooks.onInteract('boop');
        hooks.onTip('boop');
      } else if (pr.chair) {
        if (['inside', 'exit', 'home', 'held', 'fall'].includes(pet.mode)) return;
        if (pet.seated) {
          standUp();
          idle(now, 2500);
          setFace({ eyes: 'happy', mouth: 'open', hop: true }, 700);
          say('*stretch* Back on my feet!', 2000);
          return;
        }
        wake(now);
        walkTo(seatPetX(), 'tochair');
        say('Coming!', 1400);
      } else if (pr.bed) {
        hooks.onTip('garden');
        hooks.onGarden(pr.plant ? pr.plant.tagId : null);
      } else if (pr.house) {
        if (['inside', 'home', 'exit', 'held', 'fall'].includes(pet.mode)) return;
        door.open = true;
        door.closeAt = 0;
        pet.target = PET_IN;
        pet.mode = 'home';
        say('Be right back!', 1800);
      }
    });
    coachEl.querySelector('.yc-x').addEventListener('click', (e) => {
      e.stopPropagation();
      const c = coach;
      if (c && c.onClose) c.onClose(); else coachEl.hidden = true;
    });
    canvas.addEventListener('pointerleave', () => { rub = { ext: null, sign: 0, flips: [] }; });
    canvas.addEventListener('pointercancel', () => {
      if (drag) { drag = null; pet.mode = 'fall'; pet.vy = 0; }
      if (toy.held) { toy.held = false; toy.moving = true; toy.vx = 0; toy.vy = 0; }
      press = null;
    });
    canvas.addEventListener('keydown', (e) => {
      const now = performance.now();
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (pet.mode === 'inside') return;
        if (wake(now)) return;
        pet.mode = 'pat';
        pet.until = now + 1300;
        setFace({ eyes: 'happy', mouth: 'open' }, 1300);
        particle('heart', pet.x + 12, petY() + 6);
        say(G.pick(G.LINES.pat, you()), 2600);
        hooks.onInteract('pat');
        hooks.onTip('pat');
      }
    });

    // ---------- loop ----------
    function frame(t) {
      if (!running) return;
      if (!wrap.isConnected) { running = false; return; }
      const dt = Math.min(0.05, (t - (last || t)) / 1000);
      last = t;
      readColors();
      update(t, dt);
      drawSky(t);
      drawHills();
      drawGround();
      drawHouse(t);
      drawPlants(t);
      drawBed(t);
      drawSeat();
      drawFood();
      drawPet(t);
      drawToy();
      drawLure();
      drawParts(dt);
      placeBubble(t);
      placeCoach();
      requestAnimationFrame(frame);
    }

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => resize()) : null;
    if (ro) ro.observe(wrap);

    return {
      el: wrap,
      /** Put the yard into a placeholder on the page and keep it running. */
      mount(slot) {
        if (wrap.parentNode !== slot) slot.appendChild(wrap);
        canvas.setAttribute('aria-label', `${name()}'s yard. Rub ${name()} to pat, click to boop, click the ${seatWord()} to sit, throw the toy to play fetch, hold a snack out for them, or click the flower bed to see your subject garden.`);
        if (!ro) resize();
        if (!running) { running = true; last = 0; requestAnimationFrame(frame); }
      },
      /** Back inside; walk out again and say hello. */
      reset(greet, sp) {
        special = sp || null;
        pet.mode = 'inside';
        pet.until = performance.now() + 700;
        pet.x = PET_IN;
        pet.greet = greet;
        pet.seated = false;
        pet.lift = 0;
        pet.jumping = false;
        pet.begging = false;
        drag = null;
        door.open = false;
        food = null;
        lure = null;
        toy.carried = false;
        toy.held = false;
        bubble.hidden = true;
        coachReady = false;
        resize();
      },
      setSpecial(sp) { special = sp || null; },
      /** What's going on in the yard right now (for checking things by hand). */
      peek() { return { mode: pet.mode, x: Math.round(pet.x), lift: Math.round(pet.lift), jumping: pet.jumping, begging: pet.begging, toy: { kind: toy.kind, x: Math.round(toy.x), y: Math.round(toy.y), held: toy.held, carried: toy.carried, moving: toy.moving }, lure: !!lure, food: !!food, W }; },
      /** A subject's plant grew: a little sparkle over it, and a happy word from your companion. */
      grew(tagId, text) {
        const L = bedSpot();
        const p = L.plants.find((q) => q.tagId === tagId);
        const x = p ? p.x : (L.x0 + L.x1) / 2;
        for (let i = 0; i < 4; i++) particle(i % 2 ? 'sparkle' : 'heart', x - 3 + rand(-4, 4), GROUND - 18 - rand(0, 8), { vy: -rand(8, 16), max: 1.4 });
        if (text && pet.mode !== 'inside' && pet.mode !== 'sleep') { say(text, 3600); setFace({ eyes: 'happy', mouth: 'open', hop: true }, 1000); }
      },
      /** Show a pop-up tip ({ text, target: 'pet'|'ball'|'garden'|'chair'|() => element, step, total, onClose, yay }), or null to hide it. */
      coach(c) {
        const fresh = !coach || !c || coach.text !== c.text;
        coach = c || null;
        if (!coach) { coachEl.hidden = true; return; }
        coachText.textContent = coach.text;
        coachStep.textContent = coach.yay ? '' : `Tip ${coach.step} of ${coach.total}`;
        coachStep.hidden = !!coach.yay;
        coachEl.classList.toggle('yay', !!coach.yay);
        if (fresh) { coachEl.classList.remove('pop'); void coachEl.offsetWidth; coachEl.classList.add('pop'); }
      },
      say,
      /**
       * A snack held over the yard while you drag it from the tray: they follow it about.
       * Returns true while it's over the yard (the yard draws it then). Call with no id when the drag ends.
       */
      lure(id, clientX, clientY) {
        const r = canvas.getBoundingClientRect();
        if (!id || clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) { lure = null; return false; }
        const now = performance.now();
        const x = clamp((clientX - r.left) / scale, 4, W - 4);
        const y = clamp((clientY - r.top) / scale, 4, GROUND - 4);
        if (!lure || lure.id !== id) lure = { id, x, y, near: 0, still: now, noticed: false, begged: false };
        if (Math.hypot(x - lure.x, y - lure.y) > 1.5) { lure.still = now; lure.begged = false; }
        lure.x = x;
        lure.y = y;
        return true;
      },
      /** A snack dropped at a point on screen (or tossed next to the companion). Returns false if it missed the yard. */
      dropTreat(id, clientX, clientY) {
        const now = performance.now();
        lure = null;
        if (pet.mode === 'inside') { say('Wait for me!'); return true; }
        if (food) { say('One at a time!'); return true; }
        let x = pet.x + 16 + rand(-10, 10);
        let y = 8;
        if (clientX != null) {
          const r = canvas.getBoundingClientRect();
          if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return false;
          x = (clientX - r.left) / scale;
          y = Math.min(GROUND, (clientY - r.top) / scale + 5);
        }
        food = { id, x: clamp(x, HX + 12, W - 22), y, vy: 0 };
        wake(now);
        if (onPet({ x: food.x, y: food.y })) { food.y = GROUND; eat(now); return true; }
        if (pet.mode !== 'eat') pet.mode = 'chase';
        return true;
      },
    };
  }

  window.Yard = { create };
})();
