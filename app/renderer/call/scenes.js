// Backgrounds for the study call: little pixel-art places to study in. Each is 80 x 60 pixels, drawn
// once and kept, and shown big with crisp pixels. The bottom of the picture is behind the desk and the
// middle behind whoever is in the tile, so the details sit round the sides and along the top.
// At night (dark mode) the rooms are dim, the windows show the stars, and the lights still glow.
(function () {
  const W = 80;
  const H = 60;
  const NAMES = { bedroom: 'Bedroom', cafe: 'Café', library: 'Library', plain: 'Plain' };
  const cache = new Map();

  const rgb = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  /** Part way from one colour to another. */
  function mix(a, b, t) {
    const A = rgb(a);
    const B = rgb(b);
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  /** The same "random" every time, so a shelf of books never changes. */
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function painter(ctx, night) {
    const dim = (c) => (night ? mix(c, '#1c1730', 0.58) : c);
    return {
      /** A block of colour. `lit` ones (sky, lights) keep their colour at night. */
      box(x, y, w, h, col, lit) { ctx.fillStyle = lit ? col : dim(col); ctx.fillRect(x, y, w, h); },
      /** A soft glow round a light, only at night. */
      glow(x, y, r, col) {
        if (!night) return;
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = col;
        for (let i = 1; i <= r; i++) ctx.fillRect(x - i, y - i, i * 2 + 1, i * 2 + 1);
        ctx.globalAlpha = 1;
      },
      night,
    };
  }

  /** A window: day sky with a cloud, or night sky with a moon and stars. */
  function sky(p, x, y, w, h) {
    if (p.night) {
      p.box(x, y, w, h, '#2b3160', true);
      p.box(x, y + h - 3, w, 3, '#353b70', true);
      const mx = x + w - 6; // a crescent moon
      p.box(mx + 1, y + 2, 2, 1, '#fff3c2', true);
      p.box(mx, y + 3, 1, 2, '#fff3c2', true);
      p.box(mx + 1, y + 5, 2, 1, '#fff3c2', true);
      for (const [sx, sy] of [[2, 3], [5, 7], [9, 2], [3, 11], [11, 9]]) if (sx < w - 1 && sy < h - 1) p.box(x + sx, y + sy, 1, 1, '#fff6d8', true);
    } else {
      p.box(x, y, w, h, '#bfe6ff', true);
      p.box(x, y + h - 4, w, 4, '#d6f0ff', true);
      p.box(x + 3, y + 4, 6, 2, '#ffffff', true);
      p.box(x + 5, y + 3, 3, 1, '#ffffff', true);
    }
  }

  // ---------- your room ----------
  function bedroom(p, tint) {
    const wall = mix(tint, '#ffffff', 0.3);
    p.box(0, 0, W, H, wall);
    // dotty wallpaper
    const dot = mix(tint, '#7a5a6e', 0.18);
    for (let y = 2; y < H; y += 6) for (let x = (y / 6) % 2 ? 1 : 4; x < W; x += 6) p.box(x, y, 1, 1, dot);
    // a window with curtains, on the left
    p.box(5, 11, 18, 20, '#ffffff');
    sky(p, 6, 12, 16, 18);
    p.box(13, 12, 2, 18, '#ffffff');
    p.box(6, 20, 16, 1, '#ffffff');
    p.box(3, 9, 22, 2, '#9b6a45'); // the rail
    for (const x of [3, 20]) {
      const c = mix(tint, '#c2577c', 0.45);
      p.box(x, 10, 5, 23, c);
      p.box(x + 1, 10, 1, 23, mix(c, '#ffffff', 0.25));
      p.box(x + 3, 10, 1, 23, mix(c, '#000000', 0.12));
    }
    // a picture, and a shelf with a plant and books, on the right
    p.box(60, 9, 14, 12, '#9b6a45');
    p.box(61, 10, 12, 10, '#fff8ec');
    p.box(62, 15, 10, 4, '#a8e6cf');
    p.box(64, 13, 4, 2, '#7fcf9a');
    p.box(69, 11, 2, 2, '#ffcf6e');
    p.box(57, 30, 20, 2, '#c8915c');
    p.box(57, 32, 20, 1, '#9b6a45');
    p.box(59, 26, 4, 4, '#e07a5f'); // the pot
    p.box(58, 22, 2, 4, '#7fcf9a');
    p.box(61, 21, 2, 5, '#6bbf8a');
    p.box(63, 23, 2, 3, '#7fcf9a');
    const books = ['#8bb8e8', '#f2b5c4', '#f5cd6e', '#b9a0e0'];
    books.forEach((c, i) => p.box(66 + i * 2, 23 + (i % 2), 2, 7 - (i % 2), c));
    p.box(74, 25, 2, 5, '#9ccfb6');
    // fairy lights along the top
    for (let x = 0; x < W; x++) p.box(x, 3 + Math.round(Math.sin(x / 6.5) * 1.2 + 1.2), 1, 1, '#8a6a5a');
    const bulbs = ['#ffd36e', '#ff9ec7', '#9fd3ff', '#b5f0a8'];
    for (let x = 3, i = 0; x < W; x += 7, i++) {
      const y = 4 + Math.round(Math.sin(x / 6.5) * 1.2 + 1.2);
      p.glow(x, y, 2, bulbs[i % 4]);
      p.box(x, y, 2, 2, bulbs[i % 4], true);
    }
  }

  // ---------- a café ----------
  function cafe(p) {
    // a soft brick wall
    p.box(0, 0, W, H, '#fbe3d0');
    const bricks = ['#f0b393', '#eaa887', '#f4bf9f'];
    const r = seeded(7);
    for (let row = 0, y = 0; y < H; row++, y += 5) {
      for (let x = row % 2 ? -5 : 0; x < W; x += 10) p.box(x, y, 9, 4, bricks[Math.floor(r() * 3)]);
    }
    // a big window with a striped awning, on the left
    p.box(3, 13, 22, 22, '#5a4036');
    sky(p, 5, 15, 18, 18);
    p.box(13, 15, 2, 18, '#5a4036');
    p.box(5, 23, 18, 2, '#5a4036');
    for (let x = 1, i = 0; x < 27; x += 3, i++) p.box(x, 9, 3, 4, i % 2 ? '#ffffff' : '#e46f6f');
    for (let x = 1, i = 0; x < 27; x += 3, i++) p.box(x + 1, 13, 1, 1, i % 2 ? '#ffffff' : '#e46f6f');
    // the menu board, on the right
    p.box(55, 9, 22, 24, '#a8744f');
    p.box(56, 10, 20, 22, '#3d4b45');
    const chalk = (x, y, w) => p.box(x, y, w, 1, '#e9f0ea', true);
    chalk(60, 12, 12);
    chalk(61, 13, 10);
    for (const [y, w] of [[17, 9], [20, 11], [23, 8], [26, 10]]) { chalk(58, y, w); chalk(72, y, 2); }
    p.box(66, 28, 4, 3, '#e9f0ea', true); // a little cup, drawn in chalk
    p.box(70, 29, 1, 1, '#e9f0ea', true);
    // lamps hanging over the tables
    for (const x of [33, 46]) {
      p.box(x + 2, 0, 1, 5, '#5a4036');
      p.box(x, 5, 5, 2, '#2f6b5e');
      p.box(x - 1, 7, 7, 1, '#2f6b5e');
      p.glow(x + 2, 9, 4, '#ffe9a8');
      p.box(x + 1, 8, 3, 1, '#fff1b8', true);
    }
    // a plant on a little shelf
    p.box(28, 30, 9, 1, '#9b6a45');
    p.box(30, 26, 5, 4, '#f4efe6');
    p.box(29, 22, 2, 4, '#7fcf9a');
    p.box(31, 20, 2, 6, '#6bbf8a');
    p.box(33, 22, 2, 4, '#7fcf9a');
  }

  // ---------- the library ----------
  function library(p) {
    p.box(0, 0, W, H, '#9b6a45'); // the bookcase
    const spines = ['#e88b8b', '#8bb8e8', '#a8d08d', '#b9a0e0', '#f5cd6e', '#f0a27a', '#7fa7c9', '#9ccfb6', '#f2b5c4', '#c7a17a'];
    const r = seeded(11);
    for (let top = 2; top < H; top += 13) {
      p.box(0, top, W, 11, '#74503a'); // the back of the shelf
      for (let col = 0; col < W; col += 20) {
        let x = col + 1;
        while (x < col + 19) {
          const w = 2 + Math.floor(r() * 2);
          if (x + w > col + 19) break;
          if (r() < 0.07) { x += w; continue; } // a gap, where a book's been borrowed
          const h = 7 + Math.floor(r() * 4);
          const c = spines[Math.floor(r() * spines.length)];
          p.box(x, top + 11 - h, w, h, c);
          p.box(x, top + 11 - h + 2, w, 1, mix(c, '#ffffff', 0.45)); // a band on the spine
          x += w;
        }
        p.box(col, top, 1, 11, '#a8744f');
      }
      p.box(0, top + 11, W, 2, '#b98559'); // the shelf
    }
    // a reading lamp on each side
    for (const x of [9, 68]) {
      p.glow(x + 1, 5, 4, '#ffe7a0');
      p.box(x - 1, 0, 5, 3, '#3f7a5a');
      p.box(x, 3, 3, 1, '#fff0b5', true);
    }
  }

  const DRAW = { bedroom, cafe, library };

  /** A data: URL of a place's picture (or '' for a plain wall). */
  function url(scene, opts = {}) {
    if (!DRAW[scene]) return '';
    const night = !!opts.night;
    const tint = /^#[0-9a-f]{6}$/i.test(opts.tint || '') ? opts.tint : '#e8dcf5';
    const key = `${scene}|${night}|${scene === 'bedroom' ? tint : ''}`;
    if (cache.has(key)) return cache.get(key);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    DRAW[scene](painter(ctx, night), tint);
    const out = c.toDataURL('image/png');
    cache.set(key, out);
    return out;
  }

  window.LCCallScenes = { NAMES, url };
})();
