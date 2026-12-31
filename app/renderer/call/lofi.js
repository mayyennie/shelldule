// Calm lofi music for the study call, made on the spot with Web Audio: no songs, so nothing to license.
// A slow, swung beat; warm electric-piano chords that drift a little out of tune, like an old tape;
// a round bass; a few bell notes with an echo; and a soft vinyl crackle under it all.
// It's planned a couple of seconds ahead, a bar at a time, and it changes a little every time round.
(function () {
  const Snd = window.LCStudySounds;
  const BPM = 72;
  const BEAT = 60 / BPM;
  const BAR = BEAT * 4;
  const SWING = 0.62; // the second eighth of each beat comes a little late: the lazy lofi feel
  const AHEAD = 2.6; // seconds of music planned ahead
  const LEVEL = 0.75; // the music, next to the study sounds

  // Eight bars of soft jazz chords (MIDI notes), each over its bass note.
  const CHORDS = [
    { notes: [53, 57, 60, 64], bass: 38 }, // Dm9
    { notes: [53, 59, 64, 69], bass: 43 }, // G13
    { notes: [52, 55, 59, 62], bass: 36 }, // Cmaj9
    { notes: [55, 60, 64, 71], bass: 45 }, // Am9
    { notes: [52, 57, 60, 67], bass: 41 }, // Fmaj9
    { notes: [50, 55, 59, 66], bass: 40 }, // Em9
    { notes: [48, 53, 57, 64], bass: 38 }, // Dm9
    { notes: [53, 57, 60, 64], bass: 43 }, // G13sus
  ];
  const BELLS = [69, 72, 74, 76, 79, 81]; // a soft pentatonic tune on top

  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const rand = (a, b) => a + Math.random() * (b - a);
  const chance = (p) => Math.random() < p;
  /** When an eighth note lands in the bar, swung. */
  const eighth = (e) => (Math.floor(e / 2) + (e % 2 ? SWING : 0)) * BEAT;

  let ctx = null;
  let noise = null;
  let s = null; // what's playing now

  function noiseBuffer() {
    if (noise) return noise;
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noise;
  }
  function filter(type, freq, q = 0.7) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    return f;
  }
  function gain(v) {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  }
  function lfo(rate, depth, target) {
    const o = ctx.createOscillator();
    o.frequency.value = rate;
    const g = gain(depth);
    o.connect(g);
    if (target) g.connect(target);
    o.start();
    return { osc: o, out: g };
  }

  /** Everything for one play-through: the mix, the instruments' buses, and the vinyl under it. */
  function session(dest) {
    const bus = gain(0.0001);
    const tone = filter('lowpass', 5200, 0.5);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -32;
    comp.ratio.value = 4;
    comp.attack.value = 0.02;
    comp.release.value = 0.3;
    const level = gain(LEVEL);
    bus.connect(tone).connect(comp).connect(level).connect(dest);

    const piano = gain(0.5);
    piano.connect(filter('lowpass', 2300, 0.6)).connect(bus);
    const trem = lfo(3.1, 0.07, piano.gain); // a gentle wobble in the piano's level
    const wobble = lfo(0.37, 7); // and in its tuning, like an old tape (cents)

    const drums = gain(0.8);
    drums.connect(filter('lowpass', 2600, 0.5)).connect(bus);
    const hats = gain(1);
    hats.connect(bus);

    const bass = gain(1);
    bass.connect(filter('lowpass', 320, 0.6)).connect(bus);
    const pad = gain(1);
    pad.connect(filter('lowpass', 900, 0.5)).connect(bus);

    // the bells ring through a soft echo
    const bells = gain(1);
    const echo = ctx.createDelay(2);
    echo.delayTime.value = BEAT * 0.75;
    const back = gain(0.32);
    const dull = filter('lowpass', 1800, 0.5);
    bells.connect(bus);
    bells.connect(echo);
    echo.connect(dull).connect(back).connect(echo);
    dull.connect(gain(0.5)).connect(bus);

    // vinyl: a quiet hiss, and little crackles now and then
    const vinyl = ctx.createBufferSource();
    vinyl.buffer = noiseBuffer();
    vinyl.loop = true;
    vinyl.connect(filter('bandpass', 1100, 0.4)).connect(gain(0.03)).connect(bus);
    vinyl.start();
    const crackle = filter('highpass', 1800, 0.7);
    crackle.connect(bus);

    bus.gain.setValueAtTime(0.0001, ctx.currentTime);
    bus.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 2.5); // fade in

    return { bus, piano, wobble, drums, hats, bass, pad, bells, crackle, vinyl, lfos: [trem.osc, wobble.osc], next: 0, bar: 0, crackleAt: 0, timer: null };
  }

  // ---------- the instruments ----------
  /** An electric-piano note: a warm bell at first that mellows as it rings. */
  function epiano(t, m, dur, vel) {
    const f = hz(m);
    const car = ctx.createOscillator();
    car.frequency.value = f;
    car.detune.value = rand(-6, 6);
    s.wobble.out.connect(car.detune);
    const mod = ctx.createOscillator();
    mod.frequency.value = f;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(f * 1.3, t);
    depth.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.6);
    mod.connect(depth).connect(car.frequency);
    const g = ctx.createGain();
    // a soft strike, then it rings on gently until the next chord
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.015);
    g.gain.exponentialRampToValueAtTime(vel * 0.5, t + 0.6);
    g.gain.exponentialRampToValueAtTime(vel * 0.28, t + Math.max(0.7, dur - 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    car.connect(g).connect(s.piano);
    car.start(t);
    mod.start(t);
    car.stop(t + dur + 0.05);
    mod.stop(t + dur + 0.05);
  }
  function chord(t, c, dur, vel) {
    c.notes.forEach((m, i) => epiano(t + i * rand(0.008, 0.02), m, dur, vel * rand(0.85, 1)));
  }
  /** A warm, quiet pad under the chord, so the music never drops away to nothing. */
  function pad(t, c, dur) {
    c.notes.slice(0, 3).forEach((m) => {
      for (const d of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = hz(m);
        o.detune.value = d;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.014, t + 0.9);
        g.gain.setValueAtTime(0.014, t + dur - 0.6);
        g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.3);
        o.connect(g).connect(s.pad);
        o.start(t);
        o.stop(t + dur + 0.4);
      }
    });
  }
  function bassNote(t, m, dur, vel) {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = hz(m);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.03);
    g.gain.exponentialRampToValueAtTime(vel * 0.6, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(s.bass);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function bell(t, m, vel) {
    const o = ctx.createOscillator();
    o.frequency.value = hz(m);
    const o2 = ctx.createOscillator();
    o2.frequency.value = hz(m) * 2.01;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    const g2 = gain(0.18);
    o.connect(g);
    o2.connect(g2).connect(g);
    g.connect(s.bells);
    o.start(t);
    o2.start(t);
    o.stop(t + 1.2);
    o2.stop(t + 1.2);
  }
  function kick(t, vel) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(105, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.13);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    o.connect(g).connect(s.drums);
    o.start(t);
    o.stop(t + 0.4);
  }
  function hit(t, o) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    const f = filter(o.type, o.freq, o.q || 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.vel, t + (o.attack || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f).connect(g).connect(o.dest);
    src.start(t, Math.random() * 1.5, o.dur + 0.05);
  }
  /** A soft, brushed snare. */
  function snare(t, vel) {
    hit(t, { type: 'bandpass', freq: 1700, q: 0.6, vel, dur: 0.17, dest: s.drums });
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(190, t);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.07);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel * 0.6, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(g).connect(s.drums);
    o.start(t);
    o.stop(t + 0.1);
  }
  function hat(t, vel, open) {
    hit(t, { type: 'bandpass', freq: 6200, q: 0.9, vel, dur: open ? 0.22 : 0.045, dest: s.hats });
  }

  // ---------- one bar at a time ----------
  const RHYTHMS = [
    [[0, 7.5]], // one long chord
    [[0, 3], [3, 5]], // on one, and again just after two
    [[0, 5.5], [6, 2]], // and a little push before the next bar
    [[0, 2], [3, 1.5], [5, 3]],
  ];
  function bar(n, t) {
    const c = CHORDS[n % CHORDS.length];
    const rhythm = RHYTHMS[n % 8 === 0 ? 0 : Math.floor(Math.random() * RHYTHMS.length)];
    for (const [e, len] of rhythm) chord(t + eighth(e), c, len * BEAT * 0.5 + 0.4, e ? 0.055 : 0.075);
    pad(t, c, BAR);
    bassNote(t, c.bass, BEAT * 1.8, 0.5);
    if (chance(0.6)) bassNote(t + eighth(5), c.bass + (chance(0.5) ? 7 : 12), BEAT * 1.2, 0.34);
    if (n < 2) return; // the beat comes in after two bars
    kick(t, 0.85);
    kick(t + eighth(chance(0.5) ? 3 : 5), 0.6);
    if (chance(0.2)) kick(t + eighth(7), 0.4);
    snare(t + eighth(2), 0.4);
    snare(t + eighth(6), 0.4);
    for (let e = 0; e < 8; e++) if (chance(0.88)) hat(t + eighth(e) + rand(0, 0.01), e % 2 ? 0.07 : 0.1, e === 7 && chance(0.15));
    // now and then, a few bell notes
    if (n % 2 === 1 && chance(0.65)) {
      let e = [1, 2, 3][Math.floor(Math.random() * 3)];
      let i = Math.floor(Math.random() * BELLS.length);
      while (e < 8) {
        bell(t + eighth(e), BELLS[i], rand(0.05, 0.075));
        e += 1 + Math.floor(Math.random() * 3);
        i = Math.max(0, Math.min(BELLS.length - 1, i + [-2, -1, 1, 2][Math.floor(Math.random() * 4)]));
      }
    }
  }
  function crackles(from, to) {
    let t = from;
    for (;;) {
      t += -Math.log(1 - Math.random()) / 5; // about five a second, at random
      if (t >= to) return t;
      hit(t, { type: 'highpass', freq: 2500, vel: rand(0.04, 0.12) * (chance(0.08) ? 2.2 : 1), attack: 0.0008, dur: rand(0.003, 0.008), dest: s.crackle });
    }
  }

  function plan() {
    if (!s) return;
    const now = ctx.currentTime;
    if (ctx.state !== 'running') return;
    if (s.next < now) s.next = now + 0.05; // fell behind (a sleepy tab): carry on from here, don't rush
    const until = now + AHEAD;
    while (s.next < until) {
      bar(s.bar, s.next);
      s.bar++;
      s.next += BAR;
    }
    s.crackleAt = crackles(Math.max(s.crackleAt, now), until);
  }

  function start() {
    if (s) return;
    const a = Snd.audio();
    if (!a) return;
    ctx = a.ctx;
    s = session(a.out);
    s.next = ctx.currentTime + 0.1;
    s.crackleAt = ctx.currentTime;
    plan();
    s.timer = setInterval(plan, 400);
  }
  function stop() {
    if (!s) return;
    const old = s;
    s = null;
    clearInterval(old.timer);
    const now = ctx.currentTime;
    old.bus.gain.cancelScheduledValues(now);
    old.bus.gain.setValueAtTime(Math.max(0.0001, old.bus.gain.value), now);
    old.bus.gain.exponentialRampToValueAtTime(0.0001, now + 1.2); // fade out
    setTimeout(() => {
      try { old.vinyl.stop(); old.lfos.forEach((o) => o.stop()); old.bus.disconnect(); } catch (e) { /* already gone */ }
    }, (AHEAD + 1.5) * 1000);
  }

  window.LCLofi = {
    /** Play the music (it fades in) or stop it (it fades out). */
    set(on) { if (on) start(); else stop(); },
    playing: () => !!s,
  };
})();
