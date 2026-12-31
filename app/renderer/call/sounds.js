// Study sounds for the study call, made on the spot with Web Audio (no sound files):
// a pencil scratching, keys tapping, and pages turning. Each sound comes from where
// that companion sits in the call, a little to the left or right.
(function () {
  let ctx = null;
  let master = null;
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
    master.connect(ctx.destination);
    ctx.onstatechange = () => watchers.forEach((fn) => fn(ctx.state));
    ctx.resume().catch(() => { /* waits for a click in a browser tab */ });
    // Two seconds of soft noise to shape into every sound.
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }

  // Quiet at the low end of the slider, so small steps still matter.
  const level = (v) => Math.pow(Math.max(0, Math.min(1, v)), 1.6) * 2.2;
  const rand = (a, b) => a + Math.random() * (b - a);

  /** Where a sound sits, from -1 (left) to 1 (right). */
  function out(pan) {
    if (!ctx.createStereoPanner) return master;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    p.connect(master);
    return p;
  }

  /** A short burst of filtered noise with a quick rise and a fall. */
  function hiss(t, o) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.freq, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur);
    f.Q.value = o.q || 1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + (o.attack || 0.004));
    if (o.hold) g.gain.setValueAtTime(o.gain, t + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f).connect(g).connect(o.dest);
    src.start(t, Math.random() * 1.5, o.dur + 0.05);
  }

  /** A soft knock, for the bottom of a key press. */
  function knock(t, freq, gain, dur, dest) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.6, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  const SOUNDS = {
    /** One key: a click, and a little thock under it. big = the space bar or Enter. */
    keys(t, dest, big) {
      hiss(t, { type: 'highpass', freq: rand(2600, 4200), q: 0.7, gain: big ? 0.22 : rand(0.12, 0.2), dur: rand(0.025, 0.045), dest });
      knock(t + 0.004, big ? rand(110, 130) : rand(150, 210), big ? 0.22 : 0.12, big ? 0.07 : 0.045, dest);
    },
    /** One pencil stroke: a dry scratch that wobbles as the lead moves. */
    pencil(t, dest) {
      const dur = rand(0.12, 0.28);
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(rand(3200, 4800), t);
      f.frequency.linearRampToValueAtTime(rand(2600, 5200), t + dur);
      f.Q.value = 1.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      // grainy: the pressure goes up and down a few times through the stroke
      const steps = 5 + Math.floor(Math.random() * 4);
      for (let i = 1; i <= steps; i++) g.gain.linearRampToValueAtTime(rand(0.05, 0.16), t + (dur * i) / (steps + 1));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.03);
      src.connect(f).connect(g).connect(dest);
      src.start(t, Math.random() * 1.5, dur + 0.08);
    },
    /** A page turning: a swish that rises, then the page settles with a soft flap. */
    pages(t, dest) {
      hiss(t, { freq: 700, to: rand(2600, 3400), q: 0.6, gain: 0.3, attack: 0.09, hold: 0.16, dur: 0.38, dest });
      hiss(t + 0.3, { type: 'lowpass', freq: 520, q: 0.5, gain: 0.36, attack: 0.01, dur: 0.12, dest });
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
    /** Play one sound: 'keys', 'pencil' or 'pages', from pan -1 (left) to 1 (right). */
    play(kind, pan, big) {
      if (!SOUNDS[kind] || !ready() || ctx.state !== 'running' || volume <= 0) return;
      SOUNDS[kind](ctx.currentTime + 0.01, out(pan), big);
    },
  };
})();
