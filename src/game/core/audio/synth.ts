/**
 * Procedural sound synthesis. Used for sounds where a good free sample was
 * not available (ball impacts, throws, referee whistle, net, posts, gym
 * ambience, menu music). Every function schedules nodes on the given context
 * and connects them to `out`; nodes clean themselves up when they stop.
 */

let noiseBuffer: AudioBuffer | null = null;

export function getNoise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  noiseBuffer = buf;
  return buf;
}

function env(g: GainNode, t: number, attack: number, peak: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

function noiseSource(ctx: BaseAudioContext, t: number, dur: number) {
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  src.loop = true;
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur);
  return src;
}

/** Sneaker rubber on a sealed wooden floor: short, wobbly high chirp. */
export function squeak(ctx: BaseAudioContext, out: AudioNode, intensity = 0.7) {
  const t = ctx.currentTime;
  const k = Math.min(1, Math.max(0.2, intensity));
  const dur = 0.07 + Math.random() * 0.09 + k * 0.05;
  const f0 = 1500 + Math.random() * 1100;
  const o = ctx.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(f0, t);
  o.frequency.linearRampToValueAtTime(f0 * (1.1 + Math.random() * 0.25), t + dur * 0.6);
  o.frequency.linearRampToValueAtTime(f0 * 0.92, t + dur);
  // Stick-slip judder.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 55 + Math.random() * 40;
  const lg = ctx.createGain();
  lg.gain.value = f0 * 0.06;
  lfo.connect(lg).connect(o.frequency);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = f0 * 1.4;
  bp.Q.value = 2.5;
  const g = ctx.createGain();
  env(g, t, 0.006, 0.09 * k, dur);
  o.connect(bp).connect(g).connect(out);
  o.start(t);
  lfo.start(t);
  o.stop(t + dur + 0.05);
  lfo.stop(t + dur + 0.05);
}

/** Leather ball on wooden floor: low thump + short slap. */
export function ballBounce(ctx: BaseAudioContext, out: AudioNode, intensity: number) {
  const t = ctx.currentTime;
  const k = Math.min(1, Math.max(0.05, intensity));
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(150 + 40 * k, t);
  osc.frequency.exponentialRampToValueAtTime(62, t + 0.09);
  const og = ctx.createGain();
  env(og, t, 0.002, 0.9 * k, 0.13);
  osc.connect(og).connect(out);
  osc.start(t);
  osc.stop(t + 0.2);

  const n = noiseSource(ctx, t, 0.06);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 900 + 700 * k;
  bp.Q.value = 0.9;
  const ng = ctx.createGain();
  env(ng, t, 0.001, 0.55 * k, 0.045);
  n.connect(bp).connect(ng).connect(out);
}

/** Hand catching the ball: muffled slap. */
export function ballCatch(ctx: BaseAudioContext, out: AudioNode, intensity = 0.7) {
  const t = ctx.currentTime;
  const n = noiseSource(ctx, t, 0.09);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1700;
  const ng = ctx.createGain();
  env(ng, t, 0.001, 0.85 * intensity, 0.07);
  n.connect(lp).connect(ng).connect(out);
  const osc = ctx.createOscillator();
  osc.frequency.setValueAtTime(220, t);
  osc.frequency.exponentialRampToValueAtTime(90, t + 0.06);
  const og = ctx.createGain();
  env(og, t, 0.001, 0.5 * intensity, 0.08);
  osc.connect(og).connect(out);
  osc.start(t);
  osc.stop(t + 0.12);
}

/** Air whoosh for throws; stronger and brighter with speed. */
export function throwWhoosh(ctx: BaseAudioContext, out: AudioNode, power: number) {
  const t = ctx.currentTime;
  const p = Math.min(1, Math.max(0.1, power));
  const dur = 0.18 + 0.12 * p;
  const n = noiseSource(ctx, t, dur + 0.05);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 1.4;
  bp.frequency.setValueAtTime(500, t);
  bp.frequency.exponentialRampToValueAtTime(1800 + 1800 * p, t + dur * 0.4);
  bp.frequency.exponentialRampToValueAtTime(700, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5 * p + 0.08, t + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(bp).connect(g).connect(out);
}

/** Ball hitting the metal goal frame: inharmonic ring. */
export function postHit(ctx: BaseAudioContext, out: AudioNode, intensity: number) {
  const t = ctx.currentTime;
  const k = Math.min(1, intensity);
  const partials = [523, 1187, 1873, 2649, 3519];
  partials.forEach((f, i) => {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.01);
    const g = ctx.createGain();
    env(g, t, 0.001, (0.35 * k) / (i + 1), 0.9 / (1 + i * 0.4));
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + 1.2);
  });
  ballBounce(ctx, out, k * 0.7);
}

/** Ball into the net: soft rustle + rope swish. */
export function netRustle(ctx: BaseAudioContext, out: AudioNode, intensity: number) {
  const t = ctx.currentTime;
  const k = Math.min(1, intensity);
  const n = noiseSource(ctx, t, 0.5);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 1200;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(6000, t);
  lp.frequency.exponentialRampToValueAtTime(1500, t + 0.4);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.55 * k, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  n.connect(hp).connect(lp).connect(g).connect(out);
}

/** Pea-whistle: two detuned tones with a fast trill. */
export function whistle(ctx: BaseAudioContext, out: AudioNode, pattern: "short" | "long" | "double" | "final") {
  const blasts: Array<[number, number]> =
    pattern === "short"
      ? [[0, 0.28]]
      : pattern === "long"
        ? [[0, 0.75]]
        : pattern === "double"
          ? [[0, 0.18], [0.26, 0.5]]
          : [[0, 0.35], [0.5, 0.35], [1.0, 1.1]];
  const t0 = ctx.currentTime + 0.01;
  for (const [offset, dur] of blasts) {
    const t = t0 + offset;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.32, t + 0.02);
    g.gain.setValueAtTime(0.32, t + dur - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // Trill (the pea rattling) as amplitude + frequency modulation.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 28 + Math.random() * 6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 90;
    lfo.connect(lfoGain);
    const am = ctx.createGain();
    am.gain.value = 0.75;
    const amDepth = ctx.createGain();
    amDepth.gain.value = 0.25;
    lfo.connect(amDepth).connect(am.gain);
    for (const f of [2720, 2790]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      lfoGain.connect(o.frequency);
      o.connect(am);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
    // Breath noise
    const n = noiseSource(ctx, t, dur);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 2750;
    bp.Q.value = 3;
    const ng = ctx.createGain();
    ng.gain.value = 0.18;
    n.connect(bp).connect(ng).connect(am);
    am.connect(g).connect(out);
    lfo.start(t);
    lfo.stop(t + dur + 0.02);
  }
}

/** Soft rising chime for streaks / achievements. */
export function chime(ctx: BaseAudioContext, out: AudioNode, step = 0) {
  const t = ctx.currentTime;
  const base = 660 * Math.pow(2, (Math.min(step, 8) * 2) / 12);
  [1, 1.5, 2].forEach((m, i) => {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = base * m;
    const g = ctx.createGain();
    env(g, t + i * 0.05, 0.005, 0.12 / (i + 1), 0.5);
    o.connect(g).connect(out);
    o.start(t + i * 0.05);
    o.stop(t + 0.8);
  });
}

/** Low thump used for the charge-release and big UI moments. */
export function impactLow(ctx: BaseAudioContext, out: AudioNode, k = 1) {
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  const g = ctx.createGain();
  env(g, t, 0.003, 0.7 * k, 0.3);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.4);
}

/** Generates a stereo impulse response approximating a reflective sports hall. */
export function hallImpulse(ctx: BaseAudioContext, seconds = 2.1, decay = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const tt = i / len;
      // Early reflections cluster + exponential diffuse tail.
      const early = i < rate * 0.08 && Math.random() < 0.012 ? (Math.random() * 2 - 1) * 0.8 : 0;
      d[i] = early + (Math.random() * 2 - 1) * Math.pow(1 - tt, decay) * 0.55;
    }
  }
  return buf;
}

/**
 * Constant gym room tone: ventilation hum + very soft broadband air.
 * Returns a stop function.
 */
export function startRoomTone(ctx: AudioContext, out: AudioNode): () => void {
  const n = ctx.createBufferSource();
  n.buffer = getNoise(ctx);
  n.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 420;
  const g = ctx.createGain();
  g.gain.value = 0.09;
  n.connect(lp).connect(g).connect(out);
  const hum = ctx.createOscillator();
  hum.frequency.value = 100;
  const hg = ctx.createGain();
  hg.gain.value = 0.012;
  hum.connect(hg).connect(out);
  // Slow "breathing" of the ventilation.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lg = ctx.createGain();
  lg.gain.value = 0.03;
  lfo.connect(lg).connect(g.gain);
  n.start();
  hum.start();
  lfo.start();
  return () => {
    const t = ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, 0.2);
    hg.gain.setTargetAtTime(0, t, 0.2);
    setTimeout(() => {
      try {
        n.stop();
        hum.stop();
        lfo.stop();
      } catch {
        /* already stopped */
      }
    }, 1200);
  };
}

/**
 * Small generative menu track: warm pad chords, a soft pulse and hats.
 * Returns a stop function.
 */
export function startMenuMusic(ctx: AudioContext, out: AudioNode): () => void {
  const bpm = 92;
  const beat = 60 / bpm;
  const chords = [
    [57, 60, 64, 67, 71], // Am9-ish
    [53, 57, 60, 64, 67], // Fmaj9
    [48, 55, 60, 64, 67], // Cadd9
    [55, 59, 62, 66, 69], // G6/9-ish
  ];
  const master = ctx.createGain();
  master.gain.value = 0.0001;
  master.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 2.5);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1400;
  lp.Q.value = 0.4;
  master.connect(out);
  lp.connect(master);
  const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

  let bar = 0;
  let nextTime = ctx.currentTime + 0.1;
  let stopped = false;

  const scheduleBar = (t: number) => {
    const chord = chords[bar % chords.length];
    const barLen = beat * 4;
    // Pad
    chord.forEach((m, i) => {
      for (const det of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = mtof(m);
        o.detune.value = det + i;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.018, t + 0.8);
        g.gain.setValueAtTime(0.018, t + barLen - 0.4);
        g.gain.exponentialRampToValueAtTime(0.0001, t + barLen + 0.6);
        o.connect(g).connect(lp);
        o.start(t);
        o.stop(t + barLen + 0.7);
      }
    });
    // Sub pulse on beats 1 and 3
    for (const b of [0, 2]) {
      const tt = t + b * beat;
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(mtof(chord[0] - 12) * 2, tt);
      o.frequency.exponentialRampToValueAtTime(mtof(chord[0] - 12), tt + 0.12);
      const g = ctx.createGain();
      env(g, tt, 0.005, 0.22, 0.35);
      o.connect(g).connect(master);
      o.start(tt);
      o.stop(tt + 0.45);
    }
    // Hats on off-beats
    for (let i = 0; i < 8; i++) {
      if (i % 2 === 0 && Math.random() < 0.7) continue;
      const tt = t + i * (beat / 2);
      const n = ctx.createBufferSource();
      n.buffer = getNoise(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 7500;
      const g = ctx.createGain();
      env(g, tt, 0.001, 0.05, 0.04);
      n.connect(hp).connect(g).connect(master);
      n.start(tt, Math.random());
      n.stop(tt + 0.06);
    }
    // Sparse lead plucks
    if (bar % 2 === 1) {
      const notes = chord.slice(2);
      for (let i = 0; i < 3; i++) {
        const tt = t + (i * 3 + 1) * (beat / 2);
        const o = ctx.createOscillator();
        o.type = "triangle";
        o.frequency.value = mtof(notes[(i + bar) % notes.length] + 12);
        const g = ctx.createGain();
        env(g, tt, 0.004, 0.05, 0.5);
        o.connect(g).connect(master);
        o.start(tt);
        o.stop(tt + 0.6);
      }
    }
    bar++;
  };

  const timer = setInterval(() => {
    if (stopped) return;
    while (nextTime < ctx.currentTime + 1.0) {
      scheduleBar(nextTime);
      nextTime += beat * 4;
    }
  }, 200);

  return () => {
    stopped = true;
    clearInterval(timer);
    const t = ctx.currentTime;
    master.gain.cancelScheduledValues(t);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t);
    master.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    setTimeout(() => master.disconnect(), 6000);
  };
}
