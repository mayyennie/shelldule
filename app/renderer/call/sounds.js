// Study sounds for the study call, made on the spot with Web Audio (no sound files):
// pages turning. They're gentle and close up, like ASMR:
// rounded off at the top so nothing is sharp, with a touch of room around them.
// Each sound comes from where that companion sits in the call, a little to the left or right.
// The lofi music (lofi.js) plays through the same volume.
(function () {
  let ctx = null;
  let master = null;
  let fx = null; // where the study sounds go: softened, with a little room
  let noise = null;
  let volume = 0.3;
  const watchers = [];

  function ready() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = level(volume);
    // a gentle limiter at the very end, so nothing ever crackles, even with the volume right up
    const safe = ctx.createDynamicsCompressor();
    safe.threshold.value = -6;
    safe.knee.value = 4;
    safe.ratio.value = 20;
    safe.attack.value = 0.003;
    safe.release.value = 0.25;
    master.connect(safe).connect(ctx.destination);
    ctx.onstatechange = () => watchers.forEach((fn) => fn(ctx.state));
    ctx.resume().catch(() => { /* waits for a click in a browser tab */ });
    // Two seconds of soft noise to shape into every sound.
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // The study sounds: nothing sharp (a gentle roll-off up top), and a small, soft room.
    fx = ctx.createGain();
    fx.gain.value = 1.8;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 4200;
    soft.Q.value = 0.5;
    const warm = ctx.createBiquadFilter();
    warm.type = 'lowshelf';
    warm.frequency.value = 300;
    warm.gain.value = 3;
    fx.connect(soft).connect(warm).connect(master);
    const room = ctx.createConvolver();
    room.buffer = roomSound(0.9);
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    fx.connect(room).connect(wet).connect(master);
    return ctx;
  }

  /** A small, soft room: a short tail of quiet noise that fades away. */
  function roomSound(secs) {
    const n = Math.floor(ctx.sampleRate * secs);
    const b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2) * 0.5;
    }
    return b;
  }

  // Quiet at the low end of the slider, so small steps still matter.
  const level = (v) => Math.pow(Math.max(0, Math.min(1, v)), 1.6) * 2.2;
  const rand = (a, b) => a + Math.random() * (b - a);

  /** Where a sound sits, from -1 (left) to 1 (right). */
  function out(pan) {
    if (!ctx.createStereoPanner) return fx;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    p.connect(fx);
    return p;
  }

  /** A short breath of filtered noise with a rise and a fall. */
  function hiss(t, o) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.freq, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
    f.Q.value = o.q || 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + (o.attack || 0.004));
    if (o.hold) g.gain.setValueAtTime(o.gain, t + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f).connect(g).connect(o.dest);
    src.start(t, Math.random() * 1.5, o.dur + 0.05);
  }

  const SOUNDS = {
    /** A page turning: a slow, papery swish with a few tiny crinkles, then it settles with a soft flap. */
    pages(t, dest) {
      hiss(t, { freq: 600, to: rand(1600, 2100), q: 0.5, gain: 0.09, attack: 0.14, hold: 0.22, dur: 0.5, dest });
      for (let i = 0; i < 3; i++) hiss(t + rand(0.08, 0.36), { type: 'highpass', freq: 2400, q: 0.7, gain: rand(0.012, 0.024), attack: 0.002, dur: 0.012, dest });
      hiss(t + 0.42, { type: 'lowpass', freq: 380, q: 0.5, gain: 0.12, attack: 0.012, dur: 0.16, dest });
    },
  };

  window.LCStudySounds = {
    /** Is the browser letting us play yet? (It waits for a click in a plain browser tab.) */
    blocked() {
      return !ready() || ctx.state !== 'running';
    },
    /** Try to start the sound; call it from a click. */
    wake() {
      if (!ready()) return Promise.resolve(false);
      return ctx.state === 'running' ? Promise.resolve(true) : ctx.resume().then(() => ctx.state === 'running').catch(() => false);
    },
    /** Hear when the sound starts or stops being allowed. */
    onChange(fn) { watchers.push(fn); },
    /** 0 to 1. */
    setVolume(v) {
      volume = v;
      if (master) master.gain.setTargetAtTime(level(v), ctx.currentTime, 0.05);
    },
    /** Play one sound ('pages'), from pan -1 (left) to 1 (right), in a moment (seconds). */
    play(kind, pan, big, delay) {
      if (!SOUNDS[kind] || !ready() || ctx.state !== 'running' || volume <= 0) return;
      SOUNDS[kind](ctx.currentTime + 0.01 + Math.max(0, delay || 0), out(pan), big);
    },
    /** The sound system and its volume, for the music to play through. */
    audio() {
      return ready() ? { ctx, out: master } : null;
    },
  };
})();
