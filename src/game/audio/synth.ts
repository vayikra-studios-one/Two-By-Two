/**
 * Small synthesis toolkit on top of Web Audio. Every function takes a context and an
 * output node and schedules at an absolute time, so the same code plays live
 * (AudioContext) and renders offline for checks (OfflineAudioContext).
 */

export type Ctx = BaseAudioContext;
/** [time offset in seconds, value] */
export type Point = readonly [number, number];

const noiseCache = new WeakMap<Ctx, AudioBuffer>();

/** Two seconds of white noise, made once per context. */
export function noiseBuffer(ctx: Ctx): AudioBuffer {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, buf);
  }
  return buf;
}

/** Applies a piecewise-linear curve to a parameter, starting at time t. */
export function curve(param: AudioParam, t: number, points: readonly Point[]): void {
  const [first, ...rest] = points;
  if (!first) return;
  param.setValueAtTime(first[1], t + first[0]);
  for (const [dt, v] of rest) param.linearRampToValueAtTime(v, t + dt);
}

/** Attack–hold–release amplitude envelope; returns the end time. */
export function envelope(g: GainNode, t: number, peak: number, attack: number, hold: number, release: number): number {
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  // Exponential-style tail, then a hard zero so nothing lingers.
  g.gain.setTargetAtTime(0, t + attack + hold, release / 4);
  const end = t + attack + hold + release;
  g.gain.setValueAtTime(0, end);
  return end;
}

export interface VoiceSpec {
  /** Oscillator shape. */
  wave?: OscillatorType;
  /** Pitch curve in Hz over time. */
  pitch: readonly Point[];
  /** Total length of the sound in seconds (attack + hold + release). */
  dur: number;
  attack?: number;
  release?: number;
  /** Peak level (0–1). */
  gain: number;
  /** Vocal-tract style resonances: [centre Hz, Q, level] or a moving centre. */
  formants?: readonly (readonly [number | readonly Point[], number, number])[];
  /** Level of the unfiltered source mixed with the formants. */
  dry?: number;
  /** Low-pass cutoff curve (Hz). */
  lowpass?: number | readonly Point[];
  /** Pitch wobble: rate in Hz, depth as a fraction of pitch. */
  vibrato?: { rate: number; depth: number };
  /** Amplitude flutter (rough, growly or croaky voices). */
  tremolo?: { rate: number; depth: number };
  /** Breath noise mixed in, filtered around this centre. */
  breath?: { level: number; centre: number; q?: number };
  /** Gentle saturation for brassy or rough voices (1 = off). */
  drive?: number;
}

/** A pitched voice: oscillator → formants → low-pass → envelope. Returns end time. */
export function voice(ctx: Ctx, out: AudioNode, t: number, v: VoiceSpec): number {
  const attack = v.attack ?? 0.02;
  const release = v.release ?? Math.min(0.15, v.dur * 0.4);
  const hold = Math.max(0, v.dur - attack - release);

  const osc = ctx.createOscillator();
  osc.type = v.wave ?? 'sawtooth';
  curve(osc.frequency, t, v.pitch);

  if (v.vibrato) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = v.vibrato.rate;
    depth.gain.value = v.vibrato.depth * (v.pitch[0]?.[1] ?? 200);
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + v.dur + 0.05);
  }

  // Source (oscillator + optional breath) feeds a shaping chain.
  const src = ctx.createGain();
  osc.connect(src);
  if (v.breath) {
    const n = ctx.createBufferSource();
    n.buffer = noiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = v.breath.centre;
    bp.Q.value = v.breath.q ?? 1;
    const ng = ctx.createGain();
    ng.gain.value = v.breath.level;
    n.connect(bp).connect(ng).connect(src);
    n.start(t, Math.random());
    n.stop(t + v.dur + 0.05);
  }

  let shaped: AudioNode = src;
  if (v.drive && v.drive > 1) {
    const ws = ctx.createWaveShaper();
    ws.curve = driveCurve(v.drive);
    src.connect(ws);
    shaped = ws;
  }

  const sum = ctx.createGain();
  if (v.formants && v.formants.length > 0) {
    for (const [centre, q, level] of v.formants) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      if (typeof centre === 'number') bp.frequency.value = centre;
      else curve(bp.frequency, t, centre);
      bp.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = level;
      shaped.connect(bp).connect(g).connect(sum);
    }
    if (v.dry) {
      const d = ctx.createGain();
      d.gain.value = v.dry;
      shaped.connect(d).connect(sum);
    }
  } else {
    shaped.connect(sum);
  }

  let tail: AudioNode = sum;
  if (v.lowpass !== undefined) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.7;
    if (typeof v.lowpass === 'number') lp.frequency.value = v.lowpass;
    else curve(lp.frequency, t, v.lowpass);
    sum.connect(lp);
    tail = lp;
  }

  if (v.tremolo) {
    const trem = ctx.createGain();
    trem.gain.value = 1 - v.tremolo.depth / 2;
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = v.tremolo.rate;
    depth.gain.value = v.tremolo.depth / 2;
    lfo.connect(depth).connect(trem.gain);
    lfo.start(t);
    lfo.stop(t + v.dur + 0.05);
    tail.connect(trem);
    tail = trem;
  }

  const amp = ctx.createGain();
  const end = envelope(amp, t, v.gain, attack, hold, release);
  tail.connect(amp).connect(out);
  osc.start(t);
  osc.stop(end + 0.05);
  return end;
}

/** Filtered noise burst (snorts, hisses, clicks, breaths). Returns end time. */
export function noise(
  ctx: Ctx,
  out: AudioNode,
  t: number,
  o: { dur: number; gain: number; type?: BiquadFilterType; freq: number | readonly Point[]; q?: number; attack?: number },
): number {
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  if (typeof o.freq === 'number') f.frequency.value = o.freq;
  else curve(f.frequency, t, o.freq);
  f.Q.value = o.q ?? 1;
  const amp = ctx.createGain();
  const attack = o.attack ?? 0.005;
  const end = envelope(amp, t, o.gain, attack, Math.max(0, o.dur * 0.3 - attack), o.dur * 0.7);
  n.connect(f).connect(amp).connect(out);
  n.start(t, Math.random());
  n.stop(end + 0.05);
  return end;
}

/**
 * A struck bell or chime: inharmonic sine partials with their own decays.
 * `glide` bends the whole bell from `freq` to `glide.to` over `glide.time` seconds.
 */
export function bell(
  ctx: Ctx,
  out: AudioNode,
  t: number,
  o: {
    freq: number;
    gain: number;
    decay: number;
    partials?: readonly (readonly [number, number])[];
    glide?: { to: number; time: number };
  },
): number {
  const partials = o.partials ?? [
    [1, 1],
    [2.0, 0.45],
    [2.76, 0.3],
    [5.4, 0.12],
  ];
  const end = t + o.decay * 1.6;
  for (const [ratio, level] of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(o.freq * ratio, t);
    if (o.glide) osc.frequency.exponentialRampToValueAtTime(o.glide.to * ratio, t + o.glide.time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(o.gain * level, t + 0.004);
    // Higher partials die away sooner, as on a real bell.
    g.gain.setTargetAtTime(0, t + 0.004, (o.decay / Math.sqrt(ratio)) / 3);
    g.gain.setValueAtTime(0, end);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(end + 0.05);
  }
  return end;
}

/**
 * A soft piano-like note: a few harmonic partials that decay at different rates,
 * through a low-pass that closes as the note fades (bright strike, mellow tail).
 */
export function pianoNote(ctx: Ctx, out: AudioNode, t: number, midi: number, velocity: number, length = 3): number {
  const f = midiToHz(midi);
  // Low notes ring longer than high ones.
  const sustain = Math.max(0.9, Math.min(4, 2.6 * Math.pow(261.6 / f, 0.5)));
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.5;
  lp.frequency.setValueAtTime(Math.min(9000, f * (4 + velocity * 4)), t);
  lp.frequency.setTargetAtTime(Math.min(6000, f * 1.6), t + 0.02, sustain / 3);
  lp.connect(out);
  const end = t + Math.min(length, sustain * 1.5);
  const partials: readonly (readonly [number, number])[] = [
    [1, 1],
    [2, 0.35],
    [3, 0.12],
    [4, 0.05],
  ];
  for (const [k, level] of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    // A hair of inharmonicity (stiff strings) keeps it from sounding like an organ.
    osc.frequency.value = f * k * (1 + 0.0004 * k * k);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(velocity * level, t + 0.006);
    g.gain.setTargetAtTime(0, t + 0.006, sustain / (2 + k));
    g.gain.setValueAtTime(0, end);
    osc.connect(g).connect(lp);
    osc.start(t);
    osc.stop(end + 0.05);
  }
  return end;
}

export function midiToHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function driveCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const c = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return c;
}

/** A soft hall reverb: a stereo impulse of decaying noise. */
export function reverbImpulse(ctx: Ctx, seconds = 2.8, decay = 3): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}
