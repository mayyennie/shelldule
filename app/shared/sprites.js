/*
 * Original pixel-art companions, drawn from simple shapes.
 * Shapes are filled on a 32x36 grid, then outlined and shaded automatically,
 * and the face (eyes, mouth, blush) is drawn on top so it can change expression.
 * Shared by the main process (require) and the windows (<script>, as window.LCSprites).
 */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else root.LCSprites = mod;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const W = 32;
  const H = 36;

  // ---------- shapes (pixel centres sit at +0.5) ----------
  const ellipse = (cx, cy, rx, ry, a = 0) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return (x, y) => {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const u = dx * c + dy * s;
      const v = -dx * s + dy * c;
      return (u / rx) ** 2 + (v / ry) ** 2 <= 1;
    };
  };
  const sideOf = (px, py, ax, ay, bx, by) => (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const tri = (ax, ay, bx, by, cx, cy) => (x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    const d1 = sideOf(px, py, ax, ay, bx, by);
    const d2 = sideOf(px, py, bx, by, cx, cy);
    const d3 = sideOf(px, py, cx, cy, ax, ay);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const dots = (list) => (x, y) => list.some(([px, py]) => px === x && py === y);
  const any = (...fs) => (x, y) => fs.some((f) => f(x, y));
  const mirror = (f) => (x, y) => f(W - 1 - x, y);
  const both = (f) => any(f, mirror(f));
  const within = (f, g) => (x, y) => f(x, y) && g(x, y);
  const path = (points, r) => any(...points.map(([x, y]) => ellipse(x, y, r, r)));

  // Shared body plan: a big round head on a small round body.
  const HEAD = ellipse(16, 17, 11.5, 9);
  const BODY = ellipse(16, 28, 7.5, 5);
  const BELLY = ellipse(16, 29.4, 4.3, 3.3);
  const FEET = both(ellipse(12, 32.6, 2.6, 1.7));
  const ARM_L = ellipse(11.4, 28.4, 2.1, 1.9);
  const ARM_R = mirror(ARM_L);
  const ARM_R_UP = ellipse(25.2, 22.6, 2.2, 2.1);

  // ---------- build: fill -> outline -> shade ----------
  function build(parts, pal) {
    const cell = Array.from({ length: H }, () => Array(W).fill(null));
    parts.forEach((p, i) => {
      const z = p.z == null ? i : p.z;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (p.shape(x, y)) cell[y][x] = { c: p.color, g: p.group || 'p' + i, z, flat: !!p.flat };
        }
      }
    });
    const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const at = (x, y) => (y >= 0 && y < H && x >= 0 && x < W ? cell[y][x] : null);
    const isLine = Array.from({ length: H }, () => Array(W).fill(false));
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = cell[y][x];
        if (!c) {
          isLine[y][x] = N4.some(([dx, dy]) => at(x + dx, y + dy));
        } else {
          isLine[y][x] = N4.some(([dx, dy]) => {
            const n = at(x + dx, y + dy);
            return n && n.g !== c.g && n.z > c.z;
          });
        }
      }
    }
    const line = (x, y) => y >= 0 && y < H && x >= 0 && x < W && isLine[y][x];
    const grid = Array.from({ length: H }, () => Array(W).fill(null));
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (isLine[y][x]) { grid[y][x] = pal.outline; continue; }
        const c = cell[y][x];
        if (!c) continue;
        const colors = pal[c.c] || ['#ff00ff'];
        const shaded = !c.flat && colors[1] && (line(x, y + 1) || (line(x + 1, y) && line(x + 1, y + 1)));
        grid[y][x] = shaded ? colors[1] : colors[0];
      }
    }
    return grid;
  }

  // ---------- the pets ----------
  // Each design: palette + options. Palette entries are [colour, shade].

  const DESIGNS = {
    cat: {
      peach: {
        label: 'Peach tabby',
        pal: { outline: '#7a4e3d', body: ['#ffe2c6', '#f7c6a0'], light: ['#fff7ee', '#f8e6d6'], inner: ['#ffb9c8'], mark: ['#f4a97c'], eye: '#3d2a26', blush: '#ffb0c0', nose: '#ff93aa' },
        opts: { marks: 'tabby' },
      },
      lilac: {
        label: 'Lilac',
        pal: { outline: '#5f4b7a', body: ['#e7e0fb', '#d1c5f1'], light: ['#fdfbff', '#ece6fb'], inner: ['#ffc4d8'], mark: ['#c8b8f0'], eye: '#3a2d4a', blush: '#ffb3cc', nose: '#ff9fbf' },
        opts: { marks: 'socks' },
      },
      calico: {
        label: 'Calico',
        pal: { outline: '#6e4a3a', body: ['#fffaf3', '#f1e4d6'], light: ['#fffaf3', '#f1e4d6'], inner: ['#ffbccb'], mark: ['#ffc28c', '#f2a96c'], mark2: ['#a9806a', '#94705c'], eye: '#3d2a26', blush: '#ffb0c0', nose: '#ff93aa' },
        opts: { marks: 'calico' },
      },
      // Special skins: earned with achievements.
      midnight: {
        label: 'Midnight',
        pal: { outline: '#27233a', body: ['#4b4566', '#3d3856'], light: ['#5e5880', '#514b70'], inner: ['#ffadc6'], eye: '#ffd95e', blush: '#ff8fb5', nose: '#ff93aa' },
        opts: {},
      },
      ginger: {
        label: 'Ginger',
        pal: { outline: '#7a4a30', body: ['#ffc58f', '#f5a96a'], light: ['#fff4e6', '#f8e2c8'], inner: ['#ffb9c8'], mark: ['#ee9152'], eye: '#3d2a26', blush: '#ffaab8', nose: '#ff93aa' },
        opts: { marks: 'tabby' },
      },
    },
    dog: {
      caramel: {
        label: 'Caramel pup',
        pal: { outline: '#6f4a36', body: ['#fdebd2', '#f3d3ad'], light: ['#fffaf2', '#f6e9d8'], ear: ['#e4a974', '#cf8f58'], eye: '#3a2a24', blush: '#ffb3b8', nose: '#4a3029' },
        opts: { ears: 'floppy' },
      },
      shiba: {
        label: 'Shiba',
        pal: { outline: '#7a4528', body: ['#f9c48d', '#eaa869'], light: ['#fff5e6', '#f5e2c8'], ear: ['#f9c48d', '#eaa869'], inner: ['#ffd9b8'], eye: '#3a2a24', blush: '#ffb0a8', nose: '#4a3029' },
        opts: { ears: 'pointy', mask: true },
      },
      choco: {
        label: 'Choco spot',
        pal: { outline: '#5e4033', body: ['#fffaf4', '#efe2d4'], light: ['#fffaf4', '#efe2d4'], ear: ['#a8775b', '#8f6249'], mark: ['#c99878', '#b58466'], eye: '#3a2a24', blush: '#ffb3b8', nose: '#4a3029' },
        opts: { ears: 'floppy', patch: true },
      },
      dalmatian: {
        label: 'Dalmatian',
        pal: { outline: '#3d3d4d', body: ['#ffffff', '#e9e9f1'], light: ['#ffffff', '#e9e9f1'], ear: ['#4a4a5c', '#3a3a4a'], mark: ['#4a4a5c'], eye: '#2a2a35', blush: '#ffb3c0', nose: '#2a2a35' },
        opts: { ears: 'floppy', spots: true },
      },
      husky: {
        label: 'Husky',
        pal: { outline: '#465066', body: ['#c3cada', '#aab3c7'], light: ['#ffffff', '#eef0f6'], ear: ['#c3cada', '#aab3c7'], inner: ['#ffd0dc'], eye: '#4f9fe0', blush: '#ffb8c8', nose: '#353a48' },
        opts: { ears: 'pointy', mask: true },
      },
    },
    rabbit: {
      cream: {
        label: 'Cream lop',
        pal: { outline: '#7a5a4a', body: ['#f6e8dc', '#e9d3c1'], light: ['#fffbf7', '#f4e9df'], inner: ['#ffc2cf'], eye: '#3d2b2b', blush: '#ffb5c5', nose: '#ff9db3' },
        opts: { ears: 'lop' },
      },
      sakura: {
        label: 'Sakura',
        pal: { outline: '#86566a', body: ['#ffe6ee', '#f8cddb'], light: ['#fffafc', '#fbe9f0'], inner: ['#ffb3c9'], eye: '#432b35', blush: '#ff9fbd', nose: '#ff86a8' },
        opts: { ears: 'up' },
      },
      dutch: {
        label: 'Grey & white',
        pal: { outline: '#4f5566', body: ['#d9dde9', '#c3c9da'], light: ['#fdfdff', '#eceef5'], inner: ['#ffc4d2'], eye: '#2f3340', blush: '#ffb8c8', nose: '#ff9db3' },
        opts: { ears: 'up', blaze: true },
      },
      cocoa: {
        label: 'Cocoa',
        pal: { outline: '#5e4033', body: ['#c9a189', '#b48a72'], light: ['#f8ece2', '#ecdccd'], inner: ['#ffc2cf'], eye: '#3a2a24', blush: '#ffaebd', nose: '#ff9db3' },
        opts: { ears: 'lop' },
      },
      snow: {
        label: 'Snowdrop',
        pal: { outline: '#66708c', body: ['#fbfbff', '#e6e9f5'], light: ['#ffffff', '#f2f4fa'], inner: ['#c4d6ff'], eye: '#46578a', blush: '#ffc0d3', nose: '#ffa3bb' },
        opts: { ears: 'up' },
      },
    },
    turtle: {
      mint: {
        label: 'Mint shell',
        pal: { outline: '#3f5e4f', body: ['#c9ecb6', '#a9da93'], light: ['#fff4c9', '#f3df9f'], shell: ['#86d3b8', '#66bb9f'], mark: ['#bdeedd'], eye: '#2e3b33', blush: '#ffb6b6' },
        opts: { shell: 'plates' },
      },
      strawberry: {
        label: 'Strawberry shell',
        pal: { outline: '#6b4250', body: ['#cdeebc', '#afdc9b'], light: ['#fff6d8', '#f4e2ad'], shell: ['#ffadc0', '#f38ea6'], mark: ['#fff1a8'], leaf: ['#8fd18a', '#74bb70'], eye: '#3a2b30', blush: '#ff9fb4' },
        opts: { shell: 'seeds' },
      },
      honey: {
        label: 'Honey shell',
        pal: { outline: '#664a2e', body: ['#dff0b0', '#c6df8e'], light: ['#fff7dc', '#f2e3b5'], shell: ['#f2c27a', '#dfa65a'], mark: ['#ffe2a8'], eye: '#3a2e24', blush: '#ffb19f' },
        opts: { shell: 'plates' },
      },
      galaxy: {
        label: 'Galaxy shell',
        pal: { outline: '#373066', body: ['#cdbaf6', '#b39fe6'], light: ['#f2edff', '#ddd3fa'], shell: ['#5b58ad', '#474494'], mark: ['#fff1a0'], eye: '#2b2647', blush: '#ff9fc4' },
        opts: { shell: 'stars' },
      },
      ocean: {
        label: 'Ocean shell',
        pal: { outline: '#2f4f66', body: ['#bfe9f0', '#9fd7e3'], light: ['#fff8e0', '#f3e6b8'], shell: ['#71b9e9', '#559ad0'], mark: ['#d8f2ff'], eye: '#25384a', blush: '#ffb3c0' },
        opts: { shell: 'plates' },
      },
    },
    penguin: {
      navy: {
        label: 'Classic',
        pal: { outline: '#2f3554', body: ['#5d6c99', '#4c5986'], light: ['#ffffff', '#e8ebf5'], beak: ['#ffc76b', '#f2a548'], eye: '#262b40', blush: '#ffb0c4' },
        opts: {},
      },
      sky: {
        label: 'Sky chick',
        pal: { outline: '#3e5677', body: ['#9fcaf1', '#83b3e2'], light: ['#ffffff', '#eaf3fb'], beak: ['#ffc76b', '#f2a548'], eye: '#26354a', blush: '#ffb0c4' },
        opts: { tuft: true },
      },
      rose: {
        label: 'Rose',
        pal: { outline: '#784460', body: ['#f4abc7', '#e78fb2'], light: ['#fffafc', '#fbe6ef'], beak: ['#ffc76b', '#f2a548'], eye: '#3a2532', blush: '#ff94b6' },
        opts: {},
      },
      emperor: {
        label: 'Emperor',
        pal: { outline: '#363b49', body: ['#737d92', '#606a7e'], light: ['#ffffff', '#eceef3'], beak: ['#ffb35c', '#ee923a'], mark: ['#ffd45e'], eye: '#252a36', blush: '#ffb0c0' },
        opts: { cheeks: true },
      },
      gold: {
        label: 'Golden',
        pal: { outline: '#7a5a1e', body: ['#f4cb52', '#e2b33c'], light: ['#fffbea', '#f8efcc'], beak: ['#ff9f5a', '#ef7f3f'], eye: '#3a2e1a', blush: '#ffb08f' },
        opts: { tuft: true },
      },
    },
  };

  const DEFAULT_DESIGN = { cat: 'calico', dog: 'caramel', rabbit: 'sakura', turtle: 'mint', penguin: 'navy' };

  // Face layout per animal: where the mouth sits, nose style, blush columns.
  const FACE = {
    cat: { mouth: 'cat', mouthRow: 20, nose: 'pink', blushX: 7 },
    dog: { mouth: 'smile', mouthRow: 21, nose: 'dog', blushX: 7 },
    rabbit: { mouth: 'smile', mouthRow: 20, nose: 'pink', blushX: 7 },
    turtle: { mouth: 'smile', mouthRow: 20, nose: null, blushX: 7 },
    penguin: { mouth: 'smile', mouthRow: 21, nose: 'beak', blushX: 7 },
  };

  // Where a click landed on the companion, in grid pixels: the nose, a paw (or flipper), or the rest of them.
  // The paw areas are a little bigger than the paws so they're easy to hit.
  const NOSE_SPOT = rect(13, 18, 18, 22);
  const PAW_SPOT = both(any(ellipse(11.4, 28.4, 2.8, 2.6), ellipse(9.3, 27.6, 1.9, 3.7, 0.45)));
  const PAW_UP_SPOT = ellipse(25.2, 22.6, 3.4, 3.3);
  function spot(x, y, pose) {
    if (pose === 'paw' && PAW_UP_SPOT(x, y)) return 'paw';
    if (NOSE_SPOT(x, y)) return 'nose';
    if (PAW_SPOT(x, y)) return 'paw';
    return 'body';
  }

  function arms(pose, color) {
    const list = [{ shape: ARM_L, color, group: 'armL', z: 6 }];
    if (pose === 'paw') list.push({ shape: ARM_R_UP, color, group: 'armR', z: 7 });
    else list.push({ shape: ARM_R, color, group: 'armR', z: 6 });
    return list;
  }

  function catParts(o, pose) {
    const earL = tri(4.2, 13.2, 6.4, 3.0, 13.6, 8.4);
    const innerL = tri(6.4, 10.6, 7.3, 5.4, 11.4, 8.6);
    const parts = [
      { shape: path([[22.6, 31.2], [24.4, 29.6], [25.6, 27.6], [26.0, 25.6], [25.6, 23.8]], 1.35), color: 'body', group: 'tail', z: 0 },
      { shape: both(earL), color: 'body', group: 'ears', z: 1 },
      { shape: both(innerL), color: 'inner', group: 'ears', z: 1, flat: true },
      { shape: BODY, color: 'body', group: 'body', z: 2 },
      { shape: BELLY, color: 'light', group: 'body', z: 2 },
      { shape: FEET, color: o.marks === 'socks' ? 'light' : 'body', group: 'feet', z: 3 },
      { shape: HEAD, color: 'body', group: 'head', z: 4 },
    ];
    if (o.marks === 'tabby') {
      parts.push({ shape: any(rect(15, 9, 16, 10), both(rect(12, 10, 12, 11))), color: 'mark', group: 'head', z: 4, flat: true });
      parts.push({ shape: both(dots([[5, 17], [5, 19]])), color: 'mark', group: 'head', z: 4, flat: true });
    }
    if (o.marks === 'socks') {
      parts.push({ shape: ellipse(16, 21.6, 5.2, 3.2), color: 'light', group: 'head', z: 4 });
    }
    if (o.marks === 'calico') {
      parts.splice(2, 0,
        { shape: within(earL, (x, y) => y > 5), color: 'mark', group: 'ears', z: 1 },
        { shape: within(mirror(earL), (x, y) => y > 5), color: 'mark2', group: 'ears', z: 1 });
      parts.push({ shape: within(HEAD, ellipse(8.5, 11.5, 5.5, 4.5)), color: 'mark', group: 'head', z: 4 });
      parts.push({ shape: within(HEAD, ellipse(24.5, 11, 4.5, 3.6)), color: 'mark2', group: 'head', z: 4 });
      parts.push({ shape: within(BODY, ellipse(10, 30, 3, 3)), color: 'mark', group: 'body', z: 2 });
    }
    return parts.concat(arms(pose, o.marks === 'socks' ? 'light' : 'body'));
  }

  function dogParts(o, pose) {
    const parts = [
      { shape: ellipse(24.4, 27.6, 1.5, 2.6, -0.5), color: o.patch ? 'ear' : 'body', group: 'tail', z: 0 },
      { shape: BODY, color: 'body', group: 'body', z: 2 },
      { shape: BELLY, color: 'light', group: 'body', z: 2 },
      { shape: FEET, color: 'body', group: 'feet', z: 3 },
      { shape: HEAD, color: 'body', group: 'head', z: 4 },
    ];
    if (o.ears === 'pointy') {
      const earL = tri(4.8, 13.4, 7.6, 3.4, 13.8, 8.8);
      parts.splice(1, 0,
        { shape: both(earL), color: 'ear', group: 'ears', z: 1 },
        { shape: both(tri(7.0, 10.6, 8.2, 5.8, 11.6, 8.8)), color: 'inner', group: 'ears', z: 1, flat: true });
    }
    if (o.mask) {
      parts.push({ shape: within(HEAD, any(ellipse(16, 21.8, 7.2, 3.6), both(dots([[11, 13], [12, 13]])))), color: 'light', group: 'head', z: 4 });
    } else {
      parts.push({ shape: ellipse(16, 21.2, 4.6, 3.1), color: 'light', group: 'head', z: 4 });
    }
    if (o.patch) parts.push({ shape: within(HEAD, ellipse(21.2, 16.4, 3.4, 3.2)), color: 'mark', group: 'head', z: 4 });
    if (o.spots) {
      parts.push({ shape: within(HEAD, any(ellipse(9, 11.5, 1.4, 1.3), ellipse(22.5, 10.5, 1.3, 1.2), ellipse(26, 18.5, 1.1, 1.3), ellipse(18.5, 9, 1, 1))), color: 'mark', group: 'head', z: 4, flat: true });
      parts.push({ shape: within(BODY, any(ellipse(11.5, 27, 1.2, 1.1), ellipse(20.5, 30.5, 1.3, 1.1))), color: 'mark', group: 'body', z: 2, flat: true });
    }
    if (o.ears === 'floppy') {
      parts.push({ shape: both(ellipse(5.6, 17.4, 3.1, 5.6, 0.18)), color: 'ear', group: 'ears', z: 5 });
    }
    return parts.concat(arms(pose, 'body'));
  }

  function rabbitParts(o, pose) {
    const earUp = ellipse(11.2, 6.4, 2.7, 6.2, -0.22);
    const innerUp = ellipse(11.3, 7.0, 1.1, 4.4, -0.22);
    const parts = [];
    if (o.ears === 'lop') {
      parts.push({ shape: earUp, color: 'body', group: 'earL', z: 1 });
      parts.push({ shape: innerUp, color: 'inner', group: 'earL', z: 1, flat: true });
    } else {
      parts.push({ shape: both(earUp), color: 'body', group: 'ears', z: 1 });
      parts.push({ shape: both(innerUp), color: 'inner', group: 'ears', z: 1, flat: true });
    }
    parts.push(
      { shape: BODY, color: 'body', group: 'body', z: 2 },
      { shape: BELLY, color: 'light', group: 'body', z: 2 },
      { shape: FEET, color: 'body', group: 'feet', z: 3 },
      { shape: ellipse(16, 17.2, 12, 8.8), color: 'body', group: 'head', z: 4 },
    );
    if (o.blaze) {
      parts.push({ shape: within(ellipse(16, 17.2, 12, 8.8), any(rect(15, 8, 16, 16), ellipse(16, 21.4, 5.6, 3.6))), color: 'light', group: 'head', z: 4 });
    } else {
      parts.push({ shape: ellipse(16, 21.4, 4.4, 2.8), color: 'light', group: 'head', z: 4 });
    }
    if (o.ears === 'lop') {
      parts.push({ shape: ellipse(25.0, 14.2, 2.7, 7.0, -0.62), color: 'body', group: 'earR', z: 5 });
      parts.push({ shape: ellipse(25.2, 14.8, 1.1, 5.0, -0.62), color: 'inner', group: 'earR', z: 5, flat: true });
    }
    return parts.concat(arms(pose, 'body'));
  }

  function turtleParts(o, pose) {
    const SHELL = ellipse(16, 25.6, 13.6, 8.6);
    const parts = [
      { shape: SHELL, color: 'shell', group: 'shell', z: 1 },
    ];
    if (o.shell === 'plates') {
      parts.push({ shape: within(SHELL, any(both(ellipse(5.4, 23.4, 1.8, 2.3)), both(ellipse(6.6, 29.2, 1.8, 1.9)), both(ellipse(9.6, 32.6, 1.7, 1.2)))), color: 'mark', group: 'shell', z: 1, flat: true });
    } else {
      parts.push({ shape: within(SHELL, both(dots([[4, 22], [6, 25], [4, 27], [7, 29], [5, 31], [9, 32], [7, 20]]))), color: 'mark', group: 'shell', z: 1, flat: true });
    }
    const PLASTRON = ellipse(16, 29, 6.6, 4.6);
    parts.push(
      { shape: PLASTRON, color: 'light', group: 'body', z: 2 },
      { shape: FEET, color: 'body', group: 'feet', z: 3 },
      { shape: HEAD, color: 'body', group: 'head', z: 4 },
    );
    if (o.shell === 'seeds') {
      parts.push({ shape: both(tri(9.5, 9.6, 13.8, 6.2, 15.8, 9.4)), color: 'leaf', group: 'leaf', z: 5 });
    }
    return parts.concat(arms(pose, 'body'));
  }

  function penguinParts(o, pose) {
    const MASK = within(HEAD, any(ellipse(11.2, 18.2, 5.4, 5.6), ellipse(20.8, 18.2, 5.4, 5.6), ellipse(16, 22.6, 6.6, 3.6)));
    const FLIP = ellipse(9.3, 27.6, 1.5, 3.3, 0.45);
    const parts = [
      { shape: BODY, color: 'body', group: 'body', z: 2 },
      { shape: ellipse(16, 29.2, 5.2, 3.9), color: 'light', group: 'body', z: 2 },
      { shape: FEET, color: 'beak', group: 'feet', z: 3 },
      { shape: HEAD, color: 'body', group: 'head', z: 4 },
      { shape: MASK, color: 'light', group: 'head', z: 4 },
    ];
    if (o.cheeks) parts.push({ shape: within(HEAD, both(ellipse(5.4, 16.4, 1.4, 3, 0.25))), color: 'mark', group: 'head', z: 4, flat: true });
    if (o.tuft) parts.unshift({ shape: any(ellipse(15, 7.4, 1.2, 2, -0.55), ellipse(17.6, 7.2, 1, 1.6, 0.6)), color: 'body', group: 'tuft', z: 3 });
    parts.push({ shape: FLIP, color: 'body', group: 'armL', z: 6 });
    parts.push(pose === 'paw' ? { shape: ARM_R_UP, color: 'body', group: 'armR', z: 7 } : { shape: mirror(FLIP), color: 'body', group: 'armR', z: 6 });
    return parts;
  }

  const BUILDERS = { cat: catParts, dog: dogParts, rabbit: rabbitParts, turtle: turtleParts, penguin: penguinParts };

  const baseCache = new Map();
  function base(pet, design, pose) {
    const key = `${pet}/${design}/${pose}`;
    if (!baseCache.has(key)) {
      const d = (DESIGNS[pet] || DESIGNS.cat)[design] || DESIGNS[pet][DEFAULT_DESIGN[pet]];
      const parts = BUILDERS[pet](d.opts, pose);
      // plastron lines on the turtle are drawn as shade
      const grid = build(parts, d.pal);
      if (pet === 'turtle') {
        for (let x = 10; x <= 21; x++) if (grid[29][x] === d.pal.light[0]) grid[29][x] = d.pal.light[1];
      }
      baseCache.set(key, grid);
    }
    return baseCache.get(key);
  }

  // ---------- face ----------
  const put = (g, x, y, c) => { if (y >= 0 && y < g.length && x >= 0 && x < g[0].length && c) g[y][x] = c; };
  const EYE_ROW = 16;
  const EYES = [10, 20];

  function drawEyes(g, kind, pal, look = 0) {
    const y = EYE_ROW;
    EYES.forEach((ex0, i) => {
      const ex = ex0 + look;
      const right = i === 1;
      const c = pal.eye;
      switch (kind) {
        case 'blink':
          for (let x = ex - 1; x <= ex + 2; x++) put(g, x, y + 2, c);
          break;
        case 'happy':
          put(g, ex, y, c); put(g, ex + 1, y, c); put(g, ex - 1, y + 1, c); put(g, ex + 2, y + 1, c);
          break;
        case 'sleep':
          put(g, ex - 1, y + 1, c); put(g, ex + 2, y + 1, c); put(g, ex, y + 2, c); put(g, ex + 1, y + 2, c);
          break;
        case 'squint':
          if (!right) { put(g, ex - 1, y, c); put(g, ex, y, c); put(g, ex + 1, y + 1, c); put(g, ex - 1, y + 2, c); put(g, ex, y + 2, c); }
          else { put(g, ex + 2, y, c); put(g, ex + 1, y, c); put(g, ex, y + 1, c); put(g, ex + 2, y + 2, c); put(g, ex + 1, y + 2, c); }
          break;
        case 'heart': {
          const hx = right ? ex - 1 : ex - 2;
          const pink = '#ff6f91';
          [[1, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [2, 3]].forEach(([dx, dy]) => put(g, hx + dx, y - 1 + dy, pink));
          break;
        }
        case 'open':
        default:
          for (let yy = y; yy < y + 3; yy++) { put(g, ex, yy, c); put(g, ex + 1, yy, c); }
          put(g, ex, y, '#ffffff');
      }
    });
  }

  function drawMouth(g, kind, pet, pal) {
    const f = FACE[pet];
    const r = f.mouthRow;
    const c = pal.outline;
    if (f.nose === 'pink') { put(g, 15, r - 1, pal.nose); put(g, 16, r - 1, pal.nose); }
    if (f.nose === 'beak') {
      for (let x = 14; x <= 17; x++) put(g, x, r - 2, pal.beak[0]);
      put(g, 15, r - 1, pal.beak[1]); put(g, 16, r - 1, pal.beak[1]);
    }
    if (f.nose === 'dog') {
      for (let x = 14; x <= 17; x++) put(g, x, r - 2, pal.nose);
      put(g, 15, r - 1, pal.nose); put(g, 16, r - 1, pal.nose);
      put(g, 14, r - 2, '#7a5a50');
    }
    switch (kind) {
      case 'open':
        for (let x = 14; x <= 17; x++) put(g, x, r, c);
        put(g, 14, r + 1, c); put(g, 15, r + 1, '#ff8fa3'); put(g, 16, r + 1, '#ff8fa3'); put(g, 17, r + 1, c);
        put(g, 15, r + 2, c); put(g, 16, r + 2, c);
        break;
      case 'o':
        put(g, 15, r, c); put(g, 16, r, c); put(g, 15, r + 1, c); put(g, 16, r + 1, c);
        break;
      case 'flat':
        put(g, 15, r, c); put(g, 16, r, c);
        break;
      case 'cat':
        put(g, 14, r, c); put(g, 15, r + 1, c); put(g, 16, r + 1, c); put(g, 17, r, c);
        put(g, 13, r - 1, c); put(g, 18, r - 1, c);
        break;
      case 'smile':
      default:
        put(g, 14, r, c); put(g, 17, r, c); put(g, 15, r + 1, c); put(g, 16, r + 1, c);
    }
  }

  function drawBlush(g, pet, pal) {
    const x0 = FACE[pet].blushX;
    for (let x = x0; x < x0 + 3; x++) { put(g, x, 20, pal.blush); put(g, W - 1 - x, 20, pal.blush); }
  }

  // ---------- small pictures from text rows ('.' is see-through) ----------
  function fromRows(rows, pal) {
    return rows.map((r) => Array.from(r).map((ch) => (ch === '.' || ch === ' ' ? null : pal[ch] || null)));
  }
  function overlay(g, pic, ox, oy) {
    for (let y = 0; y < pic.length; y++) {
      for (let x = 0; x < pic[y].length; x++) if (pic[y][x]) put(g, ox + x, oy + y, pic[y][x]);
    }
  }

  const INK = '#5b3f3a';

  // ---------- outfits: head, face and neck ----------
  function glasses(filled) {
    const lens = ['.oooo.', 'o....o', 'o....o', 'o....o', '.oooo.'];
    const rows = [];
    for (let r = 0; r < 5; r++) {
      let l = lens[r];
      if (filled) l = l.replace(/\.(?=.*o)/g, (m, i) => (i > 0 && i < 5 && r > 0 && r < 4 ? 'k' : m));
      const bridge = r === 1 ? 'oooo' : '....';
      const temple = r === 1 ? 'o' : '.';
      rows.push(temple + l + bridge + l + temple);
    }
    if (filled) rows[1] = rows[1].slice(0, 2) + 'w' + rows[1].slice(3, 12) + 'w' + rows[1].slice(13);
    return rows;
  }

  const OUTFIT_ART = {
    partyhat: { slot: 'head', x: 12, y: 1, pal: { o: INK, P: '#ff9fc4', W: '#fff7c2', Y: '#ffd76e' }, rows: [
      '...oo...', '..oYYo..', '...oo...', '..oPPo..', '..oWPo..', '.oPPWPo.', '.oWPPPo.', 'oPPPWPPo', 'oooooooo'] },
    crown: { slot: 'head', x: 11, y: 4, pal: { o: INK, Y: '#ffd76e', R: '#ff8fb1' }, rows: [
      '.o..oo..o.', 'oYooYYooYo', 'oYYYYYYYYo', 'oYRYYYYRYo', 'oYYYYYYYYo', 'oooooooooo'] },
    gradcap: { slot: 'head', x: 7, y: 3, pal: { o: INK, K: '#4b4a63', Y: '#ffd76e' }, rows: [
      '......oooooo......', '...oooKKKKKKooo...', 'ooKKKKKKKKKKKKKKoo', '..oooKKKKKKKKooY..', '....oKKKKKKKKo.Y..', '....oooooooooo.Y..', '..............oYo.'] },
    flowercrown: { slot: 'head', x: 8, y: 7, pal: { p: '#ffa8c5', y: '#ffe27a', g: '#8fd18a' }, rows: [
      '..p...p..p...p..', 'gpypgpyppypgpypg', '..p.g.p..p.g.p..'] },
    beanie: { slot: 'head', x: 8, y: 4, pal: { o: INK, W: '#fffaf0', B: '#c3b2ff', R: '#9d88ef' }, rows: [
      '.......oo.......', '......oWWo......', '....ooooooo.....'.replace('ooooooo.', 'oooooooo'), '..ooBBBBBBBBoo..', '.oBBBBBBBBBBBBo.', '.oBBBBBBBBBBBBo.', 'oRRRRRRRRRRRRRRo', 'oRBRBRBRBRBRBRRo', 'oooooooooooooooo'] },
    cap: { slot: 'head', x: 8, y: 5, pal: { o: INK, C: '#ffa3a3', w: '#ffffff', B: '#e57e8a' }, rows: [
      '.....oooooo.....', '...ooCCCCCCoo...', '..oCCCCwwCCCCo..', '.oCCCCCwwCCCCCo.', '.oCCCCCCCCCCCCo.', 'oBBBBBBBBBBBBBBo', '.oooooooooooooo.'] },
    wizardhat: { slot: 'head', x: 8, y: 0, pal: { o: INK, W: '#9b8cf0', S: '#ffe27a', B: '#7c6bd6' }, rows: [
      '..........oo....', '.........oWWo...', '........oWWo....', '.......oWWWo....', '......oWWSWWo...', '......oWWWWWo...', '.....oWSWWWWWo..', '....oWWWWWSWWo..', 'ooBBBBBBBBBBBBoo', '.oooooooooooooo.'] },
    flowerclip: { slot: 'head', x: 21, y: 7, pal: { o: INK, P: '#ff9fc4', Y: '#ffe27a' }, rows: [
      '..o..', '.oPo.', 'oPYPo', '.oPo.', '..o..'] },
    headphones: { slot: 'head', build: true },
    sweatband: { slot: 'head', x: 4, y: 9, pal: { o: INK, R: '#ff8f8f', W: '#ffffff' }, rows: [
      '....oooooooooooooooo....', '...oRRRRRRRRRRRRRRRRo...', '..oWWWWWWWWWWWWWWWWWWo..', '.oRRRRRRRRRRRRRRRRRRRRo.', 'oooooooooooooooooooooooo'] },
    roundglasses: { slot: 'face', x: 7, y: 15, pal: { o: INK }, rows: glasses(false) },
    sunglasses: { slot: 'face', x: 7, y: 15, pal: { o: INK, k: '#3a3550', w: '#ffffff' }, rows: glasses(true) },
    scarf: { slot: 'neck', x: 9, y: 23, pal: { o: INK, S: '#ff9a9a', s: '#fff1f1' }, rows: [
      '.oooooooooooo.', 'oSSsSSsSSsSSSo', '.oooooooSsSo..', '........oSSo..', '........osSo..', '........oSSo..', '........oooo..'] },
    bandana: { slot: 'neck', x: 9, y: 23, pal: { o: INK, B: '#8fc1ff', w: '#ffffff' }, rows: [
      'oooooooooooooo', 'oBBBBBBBBBBBBo', '.oBBwBBBBwBBo.', '..oBBBBBBBBo..', '...oBBwBBBo...'.replace('BBwBBB', 'BBBBBB'), '....oBBBBo....', '.....oooo.....'] },
    bowtie: { slot: 'neck', x: 12, y: 24, pal: { o: INK, R: '#ff7f9f', K: '#e0567a' }, rows: [
      'oo....oo', 'oRRooRRo', 'oRRKKRRo', 'oRRooRRo', 'oo....oo'] },
    tie: { slot: 'neck', x: 14, y: 26, pal: { o: INK, T: '#7fa8ff', t: '#5b86e0' }, rows: [
      'oooo', 'oTTo', '.oo.', 'oTTo', 'oTto', 'oTTo', 'otTo', '.oo.'] },
    // A ribbon bow, worn on one side of the head.
    // The right loop sits a little lower, so the bow follows the curve of the head.
    bow: { slot: 'head', x: 18, y: 4, pal: { o: INK, R: '#ff7fa6', r: '#e85d8a', w: '#ffd1df', K: '#e85d8a' }, rows: [
      '.ooo........', 'oRRRo.......', 'oRwRRo..ooo.', 'oRRRRoooRRRo', 'oRrRRKKRRwRo', 'oRrRoooRRRRo', '.ooo..oRRrRo', '.......oRrRo', '........ooo.'] },
  };

  let headphonesPic = null;
  function outfitPicture(id) {
    const a = OUTFIT_ART[id];
    if (!a) return null;
    if (a.build) {
      if (!headphonesPic) {
        const ring = (x, y) => ellipse(16, 17, 13.4, 10.8)(x, y) && !ellipse(16, 17, 12.3, 9.7)(x, y) && y < 16;
        headphonesPic = build([
          { shape: ring, color: 'band', group: 'band', z: 0 },
          { shape: both(ellipse(3.6, 17.6, 2.4, 3.4)), color: 'cup', group: 'cups', z: 1 },
          { shape: both(ellipse(3.9, 17.6, 1.0, 2.0)), color: 'pad', group: 'cups', z: 1, flat: true },
        ], { outline: INK, band: ['#8fd3c4', '#6fbcab'], cup: ['#ff9fbf', '#f07fa3'], pad: ['#ffd6e4'] });
      }
      return { pic: headphonesPic, x: 0, y: 0 };
    }
    if (!a.pic) a.pic = fromRows(a.rows, a.pal);
    return { pic: a.pic, x: a.x, y: a.y };
  }

  // ---------- treats (10x10) ----------
  const TREAT_ART = {
    cookie: { pal: { o: INK, C: '#f2c48d', c: '#e0a96b', d: '#7a4e3d' }, rows: [
      '...oooo...', '..oCCCCo..', '.oCdCCCCo.', 'oCCCCCdCCo', 'oCCdCCCCCo', 'oCCCCCCdCo', 'oCdCCCCCco', '.oCCCdCco.', '..occcco..', '...oooo...'] },
    strawberry: { pal: { o: INK, R: '#ff6f8f', r: '#e9557a', w: '#fff3a8', g: '#7fcf7a' }, rows: [
      '...g..g...', '..oggggo..', '.oRRggRRo.', 'oRRwRRRwRo', 'oRRRRwRRRo', 'oRwRRRRwRo', '.oRRRwRro.', '..oRwRro..', '...oRro...', '....oo....'] },
    carrot: { pal: { o: INK, C: '#ffa35c', c: '#e07f3c', g: '#7fcf7a' }, rows: [
      '...g..g...', '....gg.g..', '...oggo...', '..oCCCCo..', '..oCcCCo..', '...oCCCo..', '...oCCco..', '....oCo...', '....oCo...', '.....o....'] },
    fish: { pal: { o: INK, F: '#8fc8ff', f: '#6aaee8', k: '#3a2a2a', w: '#ffffff' }, rows: [
      '..........', '...oooo...', '..oFFFFo.o', '.oFFFFFFoo', 'oFkFFfFFFo', 'oFFFFfFFFo', '.oFFFFFFoo', '..oFFFFo.o', '...oooo...', '..........'] },
    bone: { pal: { o: INK, B: '#fff6e6', b: '#ead9bf' }, rows: [
      '..........', '.oo....oo.', 'oBBo..oBBo', 'oBBBooBBBo', '.oBBBBBBo.', '.oBBBBBbo.', 'oBBbooBBbo', 'oBbo..obbo', '.oo....oo.', '..........'] },
    onigiri: { pal: { o: INK, W: '#ffffff', w: '#eeeeee', N: '#3d4a45' }, rows: [
      '....oo....', '...oWWo...', '..oWWWWo..', '..oWWWWo..', '.oWWWWWWo.', '.oWWNNWWo.', 'oWWNNNNWWo', 'oWwNNNNwWo', 'oooooooooo', '..........'] },
    dango: { pal: { o: INK, P: '#ffb3c8', W: '#fffaf0', G: '#a8dc8f', s: '#c99a6b' }, rows: [
      '....s.....', '...oo.....', '..oPPo....', '..oPPo....', '...oWWo...', '...oWWo...', '....oGGo..', '....oGGo..', '.....oo...', '.....s....'] },
    cupcake: { pal: { o: INK, P: '#ffb3d1', p: '#ff93bb', C: '#e9b07a', c: '#cf9460', R: '#ff6f8f' }, rows: [
      '....oo....', '...oRRo...', '..oPPPPo..', '.oPPpPPPo.', 'oPPPPPpPPo', 'oooooooooo', '.oCcCcCco.', '.oCcCcCco.', '..oCcCco..', '...oooo...'] },
    boba: { pal: { o: INK, T: '#f3d9bd', t: '#e7c3a0', k: '#5a3d36', L: '#ffffff', s: '#ff9fbf' }, rows: [
      '......s...', '.....s....', '.oooosooo.', '.oLLLLLLo.', '.oTTTTTTo.', '.oTTTTTTo.', '..oTTTTo..', '..okTkTo..', '..oTkTko..', '...oooo...'] },
    cake: { pal: { o: INK, W: '#fffaf0', w: '#f1e5d8', P: '#ffb3c8', R: '#ff6f8f', g: '#7fcf7a' }, rows: [
      '....Rg....', '...oRRo...', '.oooooooo.', 'oWWWWWWWWo', 'oPPPPPPPPo', 'oWWWWWWWWo', 'oWWWWWWwwo', 'oPPPPPPPPo', 'oWWWWWwwwo', 'oooooooooo'] },
    orange: { pal: { o: INK, O: '#ffb04a', r: '#f08a2c', w: '#fff1cf', g: '#7fcf7a' }, rows: [
      '......gg..', '....ogg...', '..oooooo..', '.oOOOOOOo.', 'oOwOOOOOOo', 'oOOOOOOOOo', 'oOOOOOOOro', 'oOOOOOOrro', '.oOOOOrro.', '..oooooo..'] },
    icecream: { pal: { o: INK, M: '#b9f0d8', S: '#ffc4d6', C: '#f2c48d', c: '#d9a46a' }, rows: [
      '...oooo...', '..oSSSSo..', '.oSSSSSSo.', '.oMMMMMMo.', 'oMMMMMMMMo', '.oooooooo.', '..oCcCco..', '...oCco...', '...oCco...', '....oo....'] },
    taiyaki: { pal: { o: INK, T: '#f2bf6c', t: '#d9964b', k: '#5a3d36' }, rows: [
      '..........', '...oooo...', '..oTTTTo.o', '.oTtTtTToo', 'oTkTTtTtTo', 'oTTtTTtTTo', '.oTTtTtToo', '..oTTTTo.o', '...oooo...', '..........'] },
    pudding: { pal: { o: INK, R: '#ff6f8f', W: '#ffffff', C: '#a8622f', Y: '#ffe08a', y: '#f2c45c' }, rows: [
      '..........', '....RR....', '...oWWo...', '..oCCCCo..', '.oCCCCCCo.', '.oYCYYCYo.', 'oYYYYYYYYo', 'oYYYYYYyyo', 'oYYYYYyyyo', 'oooooooooo'] },
    donut: { pal: { o: INK, D: '#e9b07a', P: '#ff9fc4', b: '#8fc8ff', g: '#7fcf7a', y: '#ffe27a' }, rows: [
      '...oooo...', '.ooPPPPoo.', 'oPPbPPgPPo', 'oPyPooPPbo', 'oPPo..oPPo', 'oDPo..oPDo', 'oDPPooPgDo', 'oDDPPyPDDo', '.ooDDDDoo.', '...oooo...'] },
    macaron: { pal: { o: INK, M: '#cbb9ff', m: '#ac97ea', W: '#f3eeff', F: '#fff6e6' }, rows: [
      '..........', '..oooooo..', '.oMWWMMMo.', 'oMWMMMMMMo', 'ommmmmmmmo', 'oFFFFFFFFo', 'ommmmmmmmo', 'oMMMMMMMMo', '.oMMMMMMo.', '..oooooo..'] },
  };

  // ---------- effects and little icons ----------
  const FX_ART = {
    heart: { pal: { X: '#ff7fa6', w: '#ffd1df' }, rows: ['.XX.XX.', 'XwXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'] },
    star: { pal: { X: '#ffd76e', o: '#e6a93a' }, rows: ['...X...', '..XXX..', 'XXXXXXX', '.XXXXX.', '.XX.XX.', 'X.....X'] },
    sparkle: { pal: { X: '#ffffff', y: '#ffe9a8' }, rows: ['.y.', 'yXy', '.y.'] },
    note: { pal: { X: '#8f7ae6' }, rows: ['..XXX', '..X.X', '..X.X', 'XXX.X', 'XXXXX', 'XX...'] },
    z: { pal: { X: '#9fb4ff' }, rows: ['XXXX', '..X.', '.X..', 'XXXX'] },
    bang: { pal: { X: '#ff7f7f' }, rows: ['X', 'X', 'X', '.', 'X'] },
    crumb: { pal: { X: '#e0a96b' }, rows: ['X'] },
    ball: { pal: { o: INK, R: '#ff8f8f', W: '#ffffff', B: '#8fc1ff', Y: '#ffe27a' }, rows: [
      '..oooo..', '.oRRWWo.', 'oRRRWWBo', 'oRRWWBBo', 'oYYWWBBo', 'oYYYWBBo', '.oYYWBo.', '..oooo..'] },
    paw: { pal: { o: INK, P: '#ffe2c6', p: '#ffb3c4' }, rows: [
      '.oo.oo.', 'oPPoPPo', 'oPoooPo', 'oPPPPPo', 'oPpppPo', 'oPPPPPo', '.ooooo.'] },
    clock: { pal: { o: INK, W: '#fffaf0', R: '#ff8f8f' }, rows: [
      '..ooo..', '.oWWWo.', 'oWWoWWo', 'oWWoooo', 'oWWWWWo', '.oWWWo.', '..ooo..'] },
    list: { pal: { o: INK, W: '#fffaf0', g: '#7fcf7a', k: '#b99a8e' }, rows: [
      'ooooooo', 'oWWWWWo', 'ogWkkWo', 'oWWWWWo', 'ogWkkWo', 'oWWWWWo', 'ooooooo'] },
    book: { pal: { o: INK, P: '#ffb3c8', W: '#fffaf0' }, rows: [
      'oooooo.', 'oPPPPPo', 'oPWWWPo', 'oPPPPPo', 'oPPPPPo', 'oPPPPPo', 'oWWWWWo', '.oooooo'] },
    trophy: { pal: { o: INK, Y: '#ffd76e', y: '#f2b84b' }, rows: [
      'ooooooooo', 'oYoYYYoYo', 'oYoYYYoYo', '.ooYYYoo.', '..oYYyo..', '...oyo...', '...oyo...', '..ooooo..', '..oyyyo..', '..ooooo..'] },
    lock: { pal: { o: INK, G: '#d8d2e0', g: '#bdb4c8' }, rows: [
      '..ooo..', '.o...o.', '.o...o.', 'ooooooo', 'oGGgGGo', 'oGGgGGo', 'oGGGGGo', 'ooooooo'] },
    // A wrapped present: a surprise prize waiting for you.
    gift: { pal: { o: INK, R: '#ff8fb1', r: '#e8678f', Y: '#ffd76e', y: '#f2b84b' }, rows: [
      '.oo...oo.', 'oYYo.oYYo', '.oyYoYyo.', 'oooooYooo', 'oRRRRYRRo', 'ooooYyooo', '.oRRYyRo.', '.oRRYyRo.', '.orrYyro.', '.ooooooo.'] },
    // A padlock with a paw on it: locked mystery spots, and open ones you can click.
    pawlock: { pal: { o: INK, S: '#c9c2d4', B: '#d8d2e0', b: '#bdb4c8', P: '#a99cbb' }, rows: [
      '.............', '.............', '...ooooooo...', '..oSSSSSSSo..', '..oSoooooSo..', '..oSo...oSo..', '..oSo...oSo..', 'ooooooooooooo', 'oBBBBBBBBBBBo', 'oBBBBPBPBBBBo', 'oBBBBPBPBBBBo', 'oBBPBBBBBPBBo', 'oBBPBPPPBPBBo', 'oBBBPPPPPBBBo', 'oBBBPPPPPBBBo', 'oBBBBPPPBBBBo', 'obbbbbbbbbbbo', 'ooooooooooooo'] },
    pawopen: { pal: { o: INK, S: '#d8d2e0', B: '#ffd76e', b: '#f2b84b', P: '#ff8fb1' }, rows: [
      '...ooooooo...', '..oSSSSSSSo..', '..oSoooooSo..', '..oSo...oSo..', '..ooo...oSo..', '........oSo..', '........oSo..', 'ooooooooooooo', 'oBBBBBBBBBBBo', 'oBBBBPBPBBBBo', 'oBBBBPBPBBBBo', 'oBBPBBBBBPBBo', 'oBBPBPPPBPBBo', 'oBBBPPPPPBBBo', 'oBBBPPPPPBBBo', 'oBBBBPPPBBBBo', 'obbbbbbbbbbbo', 'ooooooooooooo'] },
    // A drop of water: logging a drink, and the water reminder.
    drop: { pal: { o: INK, B: '#9fd0ff', b: '#6fa8ec', W: '#ffffff' }, rows: [
      '...o...', '..oBo..', '..oBo..', '.oBBBo.', 'oBWBBBo', 'oBWBBbo', 'oBBBBbo', '.oBbbo.', '..ooo..'] },
    football: { pal: { o: INK, W: '#ffffff', w: '#e4e4ee', k: '#4a4560' }, rows: [
      '..oooo..', '.okWWko.', 'oWWkkWWo', 'oWkkkkWo', 'oWWkkWwo', 'okWWWwko', '.oWkkwo.', '..oooo..'] },
    gloves: { pal: { o: INK, G: '#7fd3a8', g: '#5fb88c', W: '#ffffff' }, rows: [
      '.o.o.o.......o.o.o.', 'oGoGoGo.....oGoGoGo', 'oGGGGGGo...oGGGGGGo', 'oGGGGGgo...ogGGGGGo', 'oGWWWGgo...ogGWWWGo', '.oGGGgo.....ogGGGo.', '..ooooo.....ooooo..'] },
  };

  // Little mood faces for the week view.
  const MOOD_ART = {
    happy: { pal: { o: INK, F: '#ffe27a', e: INK, m: INK, b: '#ff8fa8', r: '#ff6f86', t: '#6fb7ff', z: '#9fb4ff' }, rows: ['..ooooo..', '.oFFFFFo.', 'oFFFFFFFo', 'oFeFFFeFo', 'obFFFFFbo', 'oFmFFFmFo', 'oFFmmmFFo', '.oFFFFFo.', '..ooooo..'] },
    excited: { pal: { o: INK, F: '#ffbe7a', e: INK, m: INK, b: '#ff8fa8', r: '#ff6f86', t: '#6fb7ff', z: '#9fb4ff' }, rows: ['..ooooo..', '.oFFFFFo.', 'oFeFFFeFo', 'oFeFFFeFo', 'obFFFFFbo', 'oFmmmmmFo', 'oFFmrmFFo', '.oFFFFFo.', '..ooooo..'] },
    loved: { pal: { o: INK, F: '#ffc4d6', e: INK, m: INK, b: '#ff8fa8', r: '#ff6f86', t: '#6fb7ff', z: '#9fb4ff' }, rows: ['..ooooo..', '.oFFFFFo.', 'obFbFbFbo', 'oFbFFFbFo', 'oFFFFFFFo', 'oFmFFFmFo', 'oFFmmmFFo', '.oFFFFFo.', '..ooooo..'] },
    calm: { pal: { o: INK, F: '#b9f0d8', e: INK, m: INK, b: '#ff8fa8', r: '#ff6f86', t: '#6fb7ff', z: '#9fb4ff' }, rows: ['..ooooo..', '.oFFFFFo.', 'oFFFFFFFo', 'oFeeFeeFo', 'obFFFFFbo', 'oFFFFFFFo', 'oFFmmmFFo', '.oFFFFFo.', '..ooooo..'] },
    tired: { pal: { o: INK, F: '#d9ccf5', e: INK, m: INK, b: '#ff8fa8', r: '#ff6f86', t: '#6fb7ff', z: '#9fb4ff' }, rows: ['..ooooo.z', '.oFFFFFoz', 'oFFFFFFFo', 'oFeeFeeFo', 'oFFFFFFFo', 'oFFFFFFFo', 'oFFFmFFFo', '.oFFFFFo.', '..ooooo..'] },
    sad: { pal: { o: INK, F: '#a9d4ff', e: INK, m: INK, b: '#ff8fa8', r: '#ff6f86', t: '#6fb7ff', z: '#9fb4ff' }, rows: ['..ooooo..', '.oFFFFFo.', 'oFFFFFFFo', 'oFeFFFeFo', 'otFFFFFFo', 'oFFmmmFFo', 'oFmFFFmFo', '.oFFFFFo.', '..ooooo..'] },
    stressed: { pal: { o: INK, F: '#d6e3a3', e: INK, m: INK, b: '#ff8fa8', r: '#ff6f86', t: '#6fb7ff', z: '#9fb4ff' }, rows: ['..ooooo.t', '.oFFFFFot', 'oFFFFFFFo', 'oFeFFFeFo', 'oFFFFFFFo', 'oFmFmFmFo', 'oFFmFmFFo', '.oFFFFFo.', '..ooooo..'] },
    grumpy: { pal: { o: INK, F: '#ff9f8f', e: INK, m: INK, b: '#ff8fa8', r: '#ff6f86', t: '#6fb7ff', z: '#9fb4ff' }, rows: ['..ooooo..', '.oFFFFFo.', 'oeFFFFFeo', 'oFeFFFeFo', 'oFFFFFFFo', 'oFFmmmFFo', 'oFmFFFmFo', '.oFFFFFo.', '..ooooo..'] },
  };

  // Seats for the yard (the bench, and furniture you can win). The bottom row sits on the grass.
  const SEAT_ART = {
    bench: { pal: { o: '#7a5a4e', W: '#f2c79a', w: '#d99f70', H: '#ff8fb1', h: '#ffd0de' }, rows: [
      '.oooooooooooooooooooooooooooo.', '.oWWWWWWWWWWWWWWWWWWWWWWWWWWo.', '.owwwwwwwwwwwwwwwwwwwwwwwwwwo.', '.oooWooooooooooooooooooooWooo.', '...oWo......hH.HH.......oWo...', '...oWo.....HHHHHHH......oWo...', '...oWo......HHHHH.......oWo...', 'oWWoWo.......HHH........oWoWWo', 'ooooWo........H.........oWoooo', 'oooooooooooooooooooooooooooooo', 'oWWWWWWWWWWWWWWWWWWWWWWWWWWWWo', 'owwwwwwwwwwwwwwwwwwwwwwwwwwwwo', 'oooooooooooooooooooooooooooooo', '...owo..................owo...', '...owo..................owo...', '...owo..................owo...', '...ooo..................ooo...'] },
    stool: { pal: { o: '#7a4a52', R: '#ff8f9f', r: '#e8707f', D: '#fff6f0', S: '#fff1e0', s: '#ead2bd' }, rows: [
      '....oooooooooo....', '..ooRRRRRRRDDRoo..', '.oRRDDRRRRRDDRRRo.', '.oRRDDRRRRRRRRDDo.', 'oRDRRRRRDDRRRRRRRo', 'orrrrrrrrrrrrrrrro', 'oooooooooooooooooo', '.....oSSSSsso.....', '.....oSSSSsso.....', '.....oSSSSsso.....', '.....oSSSSsso.....', '.....oSSSSsso.....', '.....oSSSSsso.....', '....oooooooooo....'] },
    log: { pal: { o: '#5e4236', B: '#b07a52', b: '#91603d', L: '#c99268', R: '#f3d2a2', r: '#d8a978', G: '#8fd07a' }, rows: [
      '.oGGGoooooooooooooooo.', 'oLLLLLLLLLLLLLLLorRRRo', 'oBBBBBBBBBBBBBBBoRrrRo', 'oBBBbbbBBbbbBbbboRrrRo', 'oBBBBBBBBBBBBBBBoRRRRo', 'oBBBBBBBBBBBBBBBoRRRRo', 'oBBBBBBBBBBBBBBBoRrrRo', 'obbbbbbbbbbbbbbboRrrRo', 'obbbbbbbbbbbbbbboRRRro', '.oooooooooooooooooooo.'] },
    armchair: { pal: { o: '#7a5a4e', C: '#f7b7c9', c: '#ee9ab3', U: '#ffe3ec', u: '#f7c6d6', l: '#c48d69' }, rows: [
      '....oooooooooooooooooooo....', '...ooCCCCCCCCCCCCCCCCCCoo...', '...oCCCCCCCCCCCCCCCCCCCCo...', '...oCCCCCCCCCCCCCCCCCCCCo...', '...oCCCCCCCCCCCCCCCCCCCCo...', '...oCCCCCCCCCCCCCCCCCCCCo...', '...oCCCCCcCCCCCCCCcCCCCCo...', '...oCCCCCCCCCCCCCCCCCCCCo...', '...oCCCCCCCCCCCCCCCCCCCCo...', '...oCCCCCCCCCCCCCCCCCCCCo...', 'oooooCCCCCCCCCCCCCCCCCCooooo', 'oCCCoCCCCCCCCCCCCCCCCCCoCCCo', 'oCCCoccccccccccccccccccoCCCo', 'oCCCoccccccccccccccccccoCCCo', 'oCCCoccccccccccccccccccoCCCo', 'oCCCooooooooooooooooooooCCCo', 'oCCCoUUUUUUUUUUUUUUUUUUoCCCo', 'oCCCoUUUUUUUUUUUUUUUUUUoCCCo', 'oCCCoUUUUUUUUUUUUUUUUUUoCCCo', 'occcoUUUUUUUUUUUUUUUUUUoccco', 'occcouuuuuuuuuuuuuuuuuuoccco', 'oooooooooooooooooooooooooooo', '....ll................ll....', '....ll................ll....', '....ll................ll....'] },
    flowerbench: { pal: { o: '#8a6a74', W: '#fffaf6', w: '#eaddd8', K: '#ffc3d6', k: '#f4a6bf', P: '#ff8fb1', Y: '#ffd66e', M: '#fff3b0', V: '#8fd07a' }, rows: [
      '....P.....Y.....P.....Y....P....', '..oPMPoooYMYoooPMPoooYMYooPMPo..', '..oWWWWWWWWWWWWWWWWWWWWWWWWWWo..', '..owwwwwwwwwwwwwwwwwwwwwwwwwwo..', '..oooooooooooooooooooooooooooo..', '....Wo..V......Wo......V..Wo....', '....WoVVVVVVVVVWoVVVVVVVVVWo....', '....Wo......V..Wo..V......Wo....', 'ooo.Wo.........Wo.........Wo.ooo', 'oWo.Wo.........Wo.........Wo.oWo', 'oooooooooooooooooooooooooooooooo', 'oKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKo', 'oKKKKKKKkKKKKKKKkKKKKKKKkKKKKKKo', 'okkkkkkkkkkkkkkkkkkkkkkkkkkkkkko', 'oooooooooooooooooooooooooooooooo', '...oo......................oo...', '...oo......................oo...', '...oo......................oo...', '..oooo....................oooo..'] },
    cloud: { pal: { o: '#7c86b8', C: '#f4f7ff', c: '#d6e2ff', S: '#ffd66e', F: '#b9c6ff' }, rows: [
      '............oooCooo...........', '.....ooooo.ooCCCCCoo.ooooo....', '....oooCooooCCCSCCCooooCooo...', '...ooCCCCCooCCSSSCCooCCCCCoo..', '...ooCCCCCoCCSSSSSCCoCCCCCoo..', '...oCCCCCCCoCCSCSCCoCCCCCCCo..', '..oooCCCCCooCCCCCCCooCCCCCoo..', '.oCCCCCCCCCCCCCCCCCCCCCCCCCCo.', 'ooCCCCCCCCCCCCCCCCCCCCCCCCCCoo', 'oCCCCCccccccccccccccccccCCCCCo', 'ooCCCCCCCCCCCCCCCCCCCCCCCCCCoo', '.occcccccccccccccccccccccccco.', '.occcccccccccccccccccccccccco.', '.oooooooooooooooooooooooooooo.', '....oF..................oF....', '....oo..................oo....'] },
  };

  // Toys to play with in the yard and on the desktop.
  const TOY_ART = {
    // a little white ball with dark spots
    ball: { pal: { o: '#4a4560', W: '#ffffff' }, rows: [
      '..ooo..', '.oWWWo.', 'oWooWWo', 'oWooWWo', 'oWWWoWo', '.oWWWo.', '..ooo..'] },
    duck: { pal: { o: INK, Y: '#ffe27a', y: '#f2c045', O: '#ff9f5a', k: INK, w: '#fffbe0' }, rows: [
      '....ooo...', '...oYYYo..', '...oYkYOo.', '...oYYYOOo', '.oooYYYoo.', 'oYYYYYYYo.', 'oYwYYYYYYo', '.oYYYYYyo.', '..oooooo..'] },
    frisbee: { pal: { o: INK, P: '#8fe0c8', p: '#5fc4a8', w: '#ffffff' }, rows: [
      '...ooooo...', '.ooPwPPPoo.', 'oPPpppppPPo', 'oPpPPPPPpPo', 'oPPpppppPPo', '.ooPPPPPoo.', '...ooooo...'] },
    yarn: { pal: { o: INK, P: '#c3b2ff', p: '#9d88ef' }, rows: [
      '..ooooo..', '.oPpPPPo.', 'oPPPpPPPo', 'opPPPpPPo', 'oPpPPPpPo', 'oPPpPPPpo', 'oPPPpPPPo', '.oPPPpPo.', '..ooooo..'] },
    // The feather on its string (when you hold the wand) ...
    feather: { pal: { P: '#ff9fc4', p: '#d96b9a', y: '#ffe27a' }, rows: [
      '..P..', '.PPP.', '.PpP.', 'PPpPP', 'PPpPP', '.PpP.', '.yyy.', '..p..'] },
    // ... and the whole wand, lying on the grass or in the toy box.
    wand: { pal: { s: '#b98b6e', P: '#ff9fc4', p: '#d96b9a', y: '#ffe27a' }, rows: [
      '.......PP.', '......PPPP', '......PpPP', '.....yPpP.', '.....yyP..', '....s.....', '...s......', '..s.......', '.s........', 's.........'] },
    wandlie: { pal: { s: '#b98b6e', P: '#ff9fc4', p: '#d96b9a', y: '#ffe27a' }, rows: [
      '..........PPP..', '.........PPPPP.', 'sssssssssypppPP', '.........PPPPP.', '..........PPP..'] },
  };

  // ---------- the subject garden: one plant per subject, its flower in the subject's colour ----------
  // Flower heads use: P petal (the subject's colour), p its shade, h its highlight, y / Y a yellow middle,
  // d a brown middle, g / G green. Each kind has a bud, a small flower (for the side shoot of a full bloom
  // and for bouquets) and its flower. They're drawn from the bottom of the stem up.
  const FLOWER_ART = {
    daisy: {
      bud: ['.hP.', 'hPPp', '.gG.'],
      mini: ['.P.P.', 'PhyPP', '.PyP.', 'pP.Pp'],
      bloom: ['...P.P...', '.P.PhP.P.', '..PPPPP..', 'PPPyyyPPp', '.hPyYyPp.', 'pPPyyyPpp', '..pPPPp..', '.p.pPp.p.', '...p.p...'],
    },
    tulip: {
      bud: ['.h.', 'hPp', 'PPp', '.g.'],
      mini: ['P.P.P', 'PhPPp', 'PPPPp', '.pPp.'],
      bloom: ['P..P..P', 'Ph.P.Pp', 'PhPPPPp', 'PhPPPpp', 'PPPPPpp', '.PPPpp.', '..ppp..'],
    },
    bell: {
      bud: ['.g.', 'hPp', 'PPp', '.p.'],
      mini: ['..g..', '.hPp.', '.PPp.', 'PPPpp', 'p.y.p'],
      bloom: ['...gGg...', '..g...G..', '.hPp.hPp.', '.PPp.PPp.', 'hPPpphPPp', 'PPPppPPpp', 'p.y.pp.yp'],
    },
    star: {
      bud: ['.P.', 'hPp', 'pPp', '.g.'],
      mini: ['..P..', 'PPhPP', '.PyP.', 'Pp.pP'],
      bloom: ['....P....', '...hPp...', '...PPp...', 'PPPPyPPpp', '.hPyYyPp.', '..PPyPp..', '..PPpPp..', '.Pp...pp.', '.p.....p.'],
    },
    poppy: {
      bud: ['hPp', 'PPp', 'gGg'],
      mini: ['.hPp.', 'hPPPp', 'PPdPp', 'pPPpp', '.ppp.'],
      bloom: ['..hPPp...', '.hPPPPpp.', 'hPPhPPPpp', 'PPPPddPPp', 'PPPddddPp', 'pPPPddPpp', '.pPPPPpp.', '..ppPpp..'],
    },
    lavender: {
      bud: ['.h.', 'hP.', '.Pp', 'hP.', '.g.'],
      mini: ['.h.', 'hPp', '.P.', 'hPp', '.P.'],
      bloom: ['..h..', '.hP..', '.PPp.', 'hP.p.', '.PPp.', 'hP.Pp', '.PPp.', 'hPpPp', '.PPp.', '..P..'],
    },
    rose: {
      bud: ['.hP.', 'hPpp', 'gPpG', '.gG.'],
      mini: ['.hPp.', 'hPpPp', 'PpPPp', 'pPppp', '.ppp.'],
      bloom: ['..hPPp..', '.hPPPPp.', 'hPpppPPp', 'PPpPPpPp', 'PPpPpPPp', 'pPPpPPpp', '.pPPPpp.', 'g.pppp.G'],
    },
    sunny: {
      bud: ['P.P', 'PdP', 'gGg'],
      mini: ['.P.P.', 'PPdPP', '.ddd.', 'PPdPP', '.p.p.'],
      bloom: ['..P.P.P..', '.PhPPPPp.', 'PPPdddPPp', '.PddYddP.', 'PPdYddYPp', '.PdddddP.', 'pPPdddPpp', '.pPpppPp.', '..p.p.p..'],
    },
  };
  const FLOWERS = Object.keys(FLOWER_ART);
  const GREEN = { g: '#9be08f', G: '#5fb36a', s: '#4f9e5c', y: '#ffe27a', Y: '#f2a93b', d: '#8a5a3a', w: '#ffffff' };
  const SEED = { m: '#b98a66', M: '#9c6f4f', b: '#f6dcb0', B: '#d9a46c' };
  const PLANT_W = 13;
  const PLANT_H = 24;
  const STEM_AT = 6; // the stem's column
  const STEM_H = [0, 3, 8, 11, 13, 14]; // how tall the stem is at each stage
  function mixHex(a, b, t) {
    const x = hexToRgba(a);
    const y = hexToRgba(b);
    return '#' + [0, 1, 2].map((i) => Math.round(x[i] + (y[i] - x[i]) * t).toString(16).padStart(2, '0')).join('');
  }
  const okHex = (c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : '#ffb3c8');
  /** A flower's colours, from its subject's colour. */
  function flowerPal(color) {
    const c = okHex(color);
    return Object.assign({}, GREEN, { P: c, p: mixHex(c, '#5b3f3a', 0.28), h: mixHex(c, '#ffffff', 0.55) });
  }
  const LEAF_R = ['...gg', '.gggG', 'gGG..'];
  const LEAF_L = LEAF_R.map((r) => Array.from(r).reverse().join(''));
  const SPROUT = ['.gg...GG.', 'gggg.GGGG', '.ggg.GGG.', '...gsG...'];
  const TIP = ['g.G', '.s.'];
  const SEED_ROWS = ['.....bB....', '....bbBB...', '...mmmmmm..', '..mmMmmmMm.'];
  const gridOf = (w, h) => Array.from({ length: h }, () => Array(w).fill(null));
  /** Put text rows on a grid, with (x, y) as their top left. */
  function stamp(g, rows, x, y, pal) { overlay(g, fromRows(rows, pal), x, y); }
  /**
   * One subject's plant: kind is a flower kind, stage 0 (seed) to 5 (full bloom), color the subject's colour.
   * PLANT_W x PLANT_H; the bottom row stands on the soil.
   */
  function plant(kind, stage, color) {
    const art = FLOWER_ART[kind] || FLOWER_ART.daisy;
    const st = Math.max(0, Math.min(5, Math.round(stage) || 0));
    const pal = flowerPal(color);
    const g = gridOf(PLANT_W, PLANT_H);
    const B = PLANT_H - 1;
    if (st === 0) { stamp(g, SEED_ROWS, 1, PLANT_H - SEED_ROWS.length, SEED); return g; }
    const top = B - STEM_H[st] + 1; // the stem's top row
    for (let y = top; y <= B; y++) put(g, STEM_AT, y, GREEN.s);
    if (st === 1) { stamp(g, SPROUT, STEM_AT - 4, top - 3, pal); return g; }
    // leaves, low on the stem
    stamp(g, LEAF_L, STEM_AT - 5, B - 4, pal);
    stamp(g, LEAF_R, STEM_AT + 1, B - 7, pal);
    if (st === 4) stamp(g, LEAF_L, STEM_AT - 5, B - 10, pal);
    if (st === 2) { stamp(g, TIP, STEM_AT - 1, top - 1, pal); return g; }
    // full bloom: one more leaf, and a side shoot with a small flower
    if (st === 5) {
      stamp(g, LEAF_R, STEM_AT + 1, B - 11, pal);
      const sy = B - 6;
      put(g, STEM_AT - 1, sy, GREEN.s); put(g, STEM_AT - 2, sy - 1, GREEN.s); put(g, STEM_AT - 3, sy - 2, GREEN.s);
      const m = art.mini;
      stamp(g, m, STEM_AT - 4 - Math.floor(m[0].length / 2) + 1, sy - 2 - m.length, pal);
    }
    const head = st === 3 ? art.bud : art.bloom;
    stamp(g, head, STEM_AT - Math.floor(head[0].length / 2), top - head.length + 1, pal);
    if (st === 5) { put(g, 1, top + 1, GREEN.w); put(g, 11, top - 4, GREEN.w); }
    return g;
  }
  /** The tallest a plant gets at a stage (rows from the bottom with something in them). */
  function plantHeight(g) {
    const first = g.findIndex((row) => row.some(Boolean));
    return first < 0 ? 0 : g.length - first;
  }
  /**
   * A pressed bouquet: up to seven of a term's flowers (biggest first), tied with a ribbon, on a paper card.
   * flowers: [{ kind, color, stage }]
   */
  const BOUQUET_W = 30;
  const BOUQUET_H = 30;
  function bouquet(flowers) {
    const g = gridOf(BOUQUET_W, BOUQUET_H);
    const paper = { o: '#c9ad8a', c: '#fbf1e1', e: '#efe0c8' };
    for (let y = 0; y < BOUQUET_H; y++) {
      for (let x = 0; x < BOUQUET_W; x++) {
        const edge = x === 0 || y === 0 || x === BOUQUET_W - 1 || y === BOUQUET_H - 1;
        g[y][x] = edge ? paper.o : (x + y) % 9 === 0 ? paper.e : paper.c;
      }
    }
    const list = (flowers || []).slice().sort((a, b) => (b.stage || 0) - (a.stage || 0)).slice(0, 7);
    const tie = { x: 15, y: 21 };
    const spots = [[15, 7], [10, 9], [20, 9], [6, 13], [24, 13], [12, 4], [18, 4]].slice(0, Math.max(1, list.length));
    // stems first, gathered at the ribbon
    const stem = '#6aa86b';
    list.forEach((f, i) => {
      const [hx, hy] = spots[i];
      const n = Math.max(1, Math.abs(hx - tie.x), Math.abs(hy + 2 - tie.y));
      for (let k = 0; k <= n; k++) put(g, Math.round(hx + (tie.x - hx) * k / n), Math.round(hy + 2 + (tie.y - hy - 2) * k / n), stem);
    });
    for (let y = tie.y; y < BOUQUET_H - 2; y++) { put(g, tie.x - 1, y, stem); put(g, tie.x, y, stem); put(g, tie.x + 1, y, stem); }
    list.forEach((f, i) => {
      const [hx, hy] = spots[i];
      const pal = flowerPal(mixHex(okHex(f.color), '#f6ead8', 0.18)); // pressed: a touch faded
      const art = (FLOWER_ART[f.kind] || FLOWER_ART.daisy);
      const head = (f.stage || 0) >= 4 ? art.mini : art.bud;
      stamp(g, head, hx - Math.floor(head[0].length / 2), hy - Math.floor(head.length / 2), pal);
    });
    stamp(g, ['RR.RR', 'RrRrR', '.rRr.', 'R...R'], tie.x - 2, tie.y - 1, { R: '#ff8fb1', r: '#e8678f' });
    return g;
  }

  const picCache = new Map();
  function picture(kind, id) {
    const key = kind + ':' + id;
    if (!picCache.has(key)) {
      const src = (kind === 'treat' ? TREAT_ART : kind === 'mood' ? MOOD_ART : kind === 'seat' ? SEAT_ART : kind === 'toy' ? TOY_ART : FX_ART)[id];
      picCache.set(key, src ? fromRows(src.rows, src.pal) : null);
    }
    return picCache.get(key);
  }

  // ---------- study props: a desk with a laptop or a book, in front of the companion ----------
  // 32 wide, drawn at the bottom of the pet. o / p / P take the companion's own outline and paw colours.
  const PROP_ART = {
    // the same laptop for everyone, seen from behind, with a little shell on the lid
    laptop: {
      pal: { k: '#4a4466', L: '#d5cff2', h: '#f0ecff', d: '#b8aee0', g: '#8fd49a', G: '#5aa36b', n: '#8a5a3a', w: '#f2cf9c', W: '#d9a46c' },
      frames: [
        ['.......kkkkkkkkkkkkkkkkkk.......', '.......khhhhLLLLLLLLLLLdk.......', '.......khhLLLLLggLLLLLLdk.......', '.......kLLLLLgGggGgLLLLdk.......', '.......kLLLLLggGGggLLLLdk.......', '.......kLLLLLLGLLGLLLLLdk.......', '.......kLLLLLLLLLLLLLLLdk.......', '......kkkkkkkkkkkkkkkkkkkk......', '.nnnnnnnnnnnnnnnnnnnnnnnnnnnnnn.', '.nwwwwwwwwwwwwwwwwwwwwwwwwwwwwn.', '.nWWWWWWWWWWWWWWWWWWWWWWWWWWWWn.'],
      ],
    },
    // an open book held in both paws, pages towards the companion; now and then a page turns
    book: {
      pal: { q: '#2f5f6e', B: '#8fd0e0', b: '#c9eef6', S: '#5aa8bd', t: '#fff1c9', y: '#ffd76e', x: '#fffaf0', n: '#8a5a3a', w: '#f2cf9c', W: '#d9a46c' },
      frames: [
        ['................................', '................................', '........qqqqqq....qqqqqq........', '.......qxxxxxxq..qxxxxxxq.......', '......qBBBBBBBBqqBBBBBBBBq......', '....ooqbbbBBBBBSSBBttttBBqoo....', '...oppoBBBBBBBBSSBBttttBBoppo...', '...oPPoBBBBBBBBSSBBByyBBBoPPo...', '......qBBBBBBBBSSBBBBBBBBq......', '......qqqqqqqqqqqqqqqqqqqq......', '.nnnnnnnnnnnnnnnnnnnnnnnnnnnnnn.', '.nwwwwwwwwwwwwwwwwwwwwwwwwwwwwn.', '.nWWWWWWWWWWWWWWWWWWWWWWWWWWWWn.'],
        ['...............qqqq.............', '..............qxxxxq............', '........qqqqqqqxxxxqqqqq........', '.......qxxxxxxqxxxxxxxxxq.......', '......qBBBBBBBBqqBBBBBBBBq......', '....ooqbbbBBBBBSSBBttttBBqoo....', '...oppoBBBBBBBBSSBBttttBBoppo...', '...oPPoBBBBBBBBSSBBByyBBBoPPo...', '......qBBBBBBBBSSBBBBBBBBq......', '......qqqqqqqqqqqqqqqqqqqq......', '.nnnnnnnnnnnnnnnnnnnnnnnnnnnnnn.', '.nwwwwwwwwwwwwwwwwwwwwwwwwwwwwn.', '.nWWWWWWWWWWWWWWWWWWWWWWWWWWWWn.'],
      ],
    },
    // Call-only props (the study call): paws tapping a laptop, writing on a pad, reading, a warm drink on breaks.
    // Their desks reach the picture's edges, so the call can carry the desk on across the tile.
    typing: {
      pal: { k: '#4a4466', L: '#d5cff2', h: '#f0ecff', d: '#b8aee0', g: '#8fd49a', G: '#5aa36b', n: '#8a5a3a', w: '#f2cf9c', W: '#d9a46c' },
      frames: [
        ['.......kkkkkkkkkkkkkkkkkk.......', '.......khhhhLLLLLLLLLLLdk.......', '.......khhLLLLLggLLLLLLdk.......', '.......kLLLLLgGggGgLLLLdk.......', '....oo.kLLLLLggGGggLLLLdk.......', '...oppokLLLLLLGLLGLLLLLdk.oo....', '...oPPokLLLLLLLLLLLLLLLdkoppo...', '......kkkkkkkkkkkkkkkkkkkoPPo...', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
        ['.......kkkkkkkkkkkkkkkkkk.......', '.......khhhhLLLLLLLLLLLdk.......', '.......khhLLLLLggLLLLLLdk.......', '.......kLLLLLgGggGgLLLLdk.......', '.......kLLLLLggGGggLLLLdk.oo....', '....oo.kLLLLLLGLLGLLLLLdkoppo...', '...oppokLLLLLLLLLLLLLLLdkoPPo...', '...oPPokkkkkkkkkkkkkkkkkkk......', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
      ],
    },
    notes: {
      pal: { q: '#4a4466', x: '#fffaf0', s: '#8a8aa6', l: '#bcd3f0', i: '#5b6fa8', k: '#4a4466', t: '#f2cf9c', y: '#ffd76e', Y: '#e0a63a', e: '#ff9fb2', n: '#8a5a3a', w: '#f2cf9c', W: '#d9a46c' },
      frames: [
        ['...................ee...........', '..................yY............', '.................yY.............', '.....ooqqsqsqsqooYqsqsqqq.......', '....oppoxliilioppoliilixq.......', '....oPPoxllllloPPolllllxq.......', '.......qxxiixkxxxxxxxxxxq.......', '.......qqqqqqqqqqqqqqqqqq.......', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
        ['......................ee........', '.....................yY.........', '..................ooyY..........', '.....ooqqsqsqsqsqopposqqq.......', '....oppoxliiliilioPPolixq.......', '....oPPoxlllllllltlllllxq.......', '.......qxxiixiixkxxxxxxxq.......', '.......qqqqqqqqqqqqqqqqqq.......', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
        ['.........................ee.....', '........................yY......', '.......................yY.......', '.....ooqqsqsqsqsqsqsqooYq.......', '....oppoxliiliiliilioppoq.......', '....oPPoxllllllllllloPPoq.......', '.......qxxiixiixiixkxxxxq.......', '.......qqqqqqqqqqqqqqqqqq.......', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
      ],
    },
    mug: {
      pal: { q: '#5b3f3a', M: '#ff9fb2', m: '#ffd0da', c: '#8a5a3a', h: '#fffaf0', S: '#cfd8ea', n: '#8a5a3a', w: '#f2cf9c', W: '#d9a46c' },
      frames: [
        ['...............S.S..............', '..............S...S.............', '...............S................', '............qqqqqqqq............', '............qccccccq............', '..........ooqmMhMhMqoo..........', '.........oppomMhhhMoppo.........', '.........oPPomMMhMMoPPo.........', '............qqqqqqqq............', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
        ['..............S.................', '...............S..S.............', '..............S..S..............', '............qqqqqqqq............', '............qccccccq............', '..........ooqmMhMhMqoo..........', '.........oppomMhhhMoppo.........', '.........oPPomMMhMMoPPo.........', '............qqqqqqqq............', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
      ],
    },
    reading: {
      pal: { q: '#2f5f6e', B: '#8fd0e0', b: '#c9eef6', S: '#5aa8bd', t: '#fff1c9', y: '#ffd76e', x: '#fffaf0', n: '#8a5a3a', w: '#f2cf9c', W: '#d9a46c' },
      frames: [
        ['................................', '................................', '........qqqqqq....qqqqqq........', '.......qxxxxxxq..qxxxxxxq.......', '......qBBBBBBBBqqBBBBBBBBq......', '....ooqbbbBBBBBSSBBttttBBqoo....', '...oppoBBBBBBBBSSBBttttBBoppo...', '...oPPoBBBBBBBBSSBBByyBBBoPPo...', '......qBBBBBBBBSSBBBBBBBBq......', '......qqqqqqqqqqqqqqqqqqqq......', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
        ['...............qqqq.............', '..............qxxxxq............', '........qqqqqqqxxxxqqqqq........', '.......qxxxxxxqxxxxxxxxxq.......', '......qBBBBBBBBqqBBBBBBBBq......', '....ooqbbbBBBBBSSBBttttBBqoo....', '...oppoBBBBBBBBSSBBttttBBoppo...', '...oPPoBBBBBBBBSSBBByyBBBoPPo...', '......qBBBBBBBBSSBBBBBBBBq......', '......qqqqqqqqqqqqqqqqqqqq......', 'nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn', 'wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW'],
      ],
    },
  };
  const PROPS = ['laptop', 'book']; // the ones you can pick; the rest are for the study call

  /**
   * Compose a full pet picture.
   * opts: { pet, design, pose: 'idle'|'paw', eyes, mouth, blush: true, look: -1|0|1, outfit: {head, face, neck}, prop: 'laptop'|'book'|'typing'|'notes'|'reading'|'mug', propFrame }
   */
  function compose(opts) {
    const pet = DESIGNS[opts.pet] ? opts.pet : 'cat';
    const design = DESIGNS[pet][opts.design] ? opts.design : DEFAULT_DESIGN[pet];
    const pal = DESIGNS[pet][design].pal;
    const g = base(pet, design, opts.pose || 'idle').map((row) => row.slice());
    if (opts.blush !== false) drawBlush(g, pet, pal);
    drawEyes(g, opts.eyes || 'open', pal, opts.look || 0);
    drawMouth(g, opts.mouth || FACE[pet].mouth, pet, pal);
    const outfit = opts.outfit || {};
    for (const slot of ['neck', 'face', 'head']) {
      const o = outfit[slot] && outfitPicture(outfit[slot]);
      if (o) overlay(g, o.pic, o.x, o.y);
    }
    const pr = PROP_ART[opts.prop];
    if (pr) {
      const rows = pr.frames[(opts.propFrame || 0) % pr.frames.length];
      const pp = Object.assign({}, pr.pal, { o: pal.outline, p: pal.body[0], P: pal.body[1] || pal.body[0] });
      overlay(g, fromRows(rows, pp), 0, H - rows.length);
    }
    return g;
  }

  function hexToRgba(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length > 6 ? parseInt(h.slice(6, 8), 16) : 255];
  }

  /** Draw a colour grid on a 2D canvas context. */
  function drawGrid(ctx, grid, ox, oy, scale) {
    for (let y = 0; y < grid.length; y++) {
      for (let x = 0; x < grid[y].length; x++) {
        const c = grid[y][x];
        if (!c) continue;
        ctx.fillStyle = c;
        ctx.fillRect((ox + x) * scale, (oy + y) * scale, scale, scale);
      }
    }
  }

  /** Grid -> RGBA bytes at a whole-number scale (for PNG icons in Node). */
  function toRGBA(grid, scale = 1, pad = 0) {
    const w = (grid[0].length + pad * 2) * scale;
    const h = (grid.length + pad * 2) * scale;
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < grid.length; y++) {
      for (let x = 0; x < grid[y].length; x++) {
        const c = grid[y][x];
        if (!c) continue;
        const [r, gg, b, a] = hexToRgba(c);
        for (let sy = 0; sy < scale; sy++) {
          for (let sx = 0; sx < scale; sx++) {
            const i = (((y + pad) * scale + sy) * w + (x + pad) * scale + sx) * 4;
            out[i] = r; out[i + 1] = gg; out[i + 2] = b; out[i + 3] = a;
          }
        }
      }
    }
    return { width: w, height: h, data: out };
  }

  return { W, H, DESIGNS, DEFAULT_DESIGN, FACE, OUTFIT_ART, TREAT_ART, FX_ART, PROPS, compose, spot, picture, outfitPicture, drawGrid, toRGBA, hexToRgba, build, fromRows,
    FLOWERS, PLANT_W, PLANT_H, BOUQUET_W, BOUQUET_H, plant, plantHeight, bouquet, mixHex };
});
