import { curve, noiseBuffer, voice, type Ctx, type Point } from './synth';

/**
 * Background ambience (v1.31): thunder for the storm levels and birdsong, wind
 * and rustling leaves for the calm ones. Every call varies a little, so no two
 * sound quite the same. Each returns its end time.
 *
 * Laptop speakers give almost nothing below ~150 Hz, so the thunder's weight is
 * pitched in the 150–600 Hz range rather than as a sub-bass rumble.
 */

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** Looping noise from a random point, so long sounds never run off the buffer. */
function noiseSource(ctx: Ctx, t: number, dur: number): AudioBufferSourceNode {
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx);
  n.loop = true;
  n.start(t, Math.random() * 1.9);
  n.stop(t + dur + 0.1);
  return n;
}

/** A gain node shaped by a list of [time, level] points, ending at zero. */
function shaped(ctx: Ctx, t: number, points: readonly Point[]): GainNode {
  const g = ctx.createGain();
  g.gain.value = 0;
  curve(g.gain, t, points);
  return g;
}

/**
 * Thunder, timed to the lightning: a sharp crack with the first flash, a second
 * smaller crack with the second, then a rolling rumble that swells and fades
 * over three to four seconds.
 */
export function thunderSound(ctx: Ctx, out: AudioNode, t: number, secondFlash = 0.27): number {
  const size = 0.55 * rand(0.8, 1.15); // some strikes are closer than others; kept under the game's own sounds

  // The crack: bright, splintering noise, with a smaller one for the second flash.
  for (const [at, g] of [[0, 0.32], [secondFlash, 0.18]] as const) {
    const src = noiseSource(ctx, t + at, 0.5);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    curve(f.frequency, t + at, [[0, rand(2200, 3200)], [0.25, 700]]);
    f.Q.value = 0.7;
    const amp = shaped(ctx, t + at, [[0, 0], [0.006, g * size], [0.05, g * size * 0.45], [0.12, g * size * 0.6], [0.45, 0]]);
    src.connect(f).connect(amp).connect(out);
  }

  // The rumble: low noise whose filter sinks as it rolls away, in a few uneven swells.
  const dur = rand(3, 4.2);
  const src = noiseSource(ctx, t, dur);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  curve(lp.frequency, t, [[0, 1400], [0.4, 700], [dur, 260]]);
  lp.Q.value = 0.9;
  const body = ctx.createBiquadFilter(); // lift the part laptop speakers can play
  body.type = 'peaking';
  body.frequency.value = 260;
  body.gain.value = 8;
  body.Q.value = 0.8;
  const pts: Point[] = [[0, 0], [0.05, 0.55 * size]];
  let at = 0.05;
  let level = 0.55 * size;
  while (at < dur - 0.9) {
    at += rand(0.35, 0.8);
    level *= rand(0.72, 1.05); // each roll a little quieter, give or take
    pts.push([at - 0.15, level * rand(0.45, 0.7)], [at, level]);
  }
  pts.push([dur, 0]);
  const amp = shaped(ctx, t, pts);
  src.connect(lp).connect(body).connect(amp).connect(out);
  return t + dur;
}

/** A small bird: two to five quick whistled notes, each a fast pitch sweep. */
export function chirpSound(ctx: Ctx, out: AudioNode, t: number): number {
  const notes = 2 + Math.floor(Math.random() * 4);
  const base = rand(2600, 3800);
  const kind = Math.floor(Math.random() * 3); // 0 rising, 1 falling, 2 trill
  const gap = kind === 2 ? rand(0.05, 0.07) : rand(0.09, 0.15);
  let end = t;
  for (let i = 0; i < notes; i++) {
    const s = t + i * gap;
    const f = base * rand(0.94, 1.06) * (kind === 1 ? 1 - i * 0.04 : 1);
    const len = kind === 2 ? 0.04 : rand(0.05, 0.08);
    const sweep: Point[] =
      kind === 1 ? [[0, f * 1.25], [len, f * 0.85]] : kind === 2 ? [[0, f], [len * 0.5, f * 1.12], [len, f]] : [[0, f * 0.8], [len, f * 1.2]];
    end = voice(ctx, out, s, { wave: 'sine', pitch: sweep, dur: len, attack: 0.004, release: 0.025, gain: rand(0.035, 0.05) });
  }
  return end;
}

/** A gust of wind: soft noise that swells and fades, its pitch rising and falling with it. */
export function windSound(ctx: Ctx, out: AudioNode, t: number): number {
  const dur = rand(2.4, 3.6);
  const src = noiseSource(ctx, t, dur);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  const peak = rand(650, 950);
  curve(f.frequency, t, [[0, peak * 0.45], [dur * 0.45, peak], [dur, peak * 0.5]]);
  f.Q.value = rand(1.2, 2);
  const g = rand(0.16, 0.22);
  const amp = shaped(ctx, t, [[0, 0], [dur * 0.4, g], [dur * 0.55, g * 0.8], [dur * 0.7, g * 0.9], [dur, 0]]);
  src.connect(f).connect(amp).connect(out);
  return t + dur;
}

/** Leaves rustling: a light hiss with a scatter of tiny bright ticks over a second or so. */
export function rustleSound(ctx: Ctx, out: AudioNode, t: number): number {
  const dur = rand(0.9, 1.5);
  const src = noiseSource(ctx, t, dur);
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = rand(2500, 3500);
  const g = rand(0.03, 0.045);
  const amp = shaped(ctx, t, [[0, 0], [dur * 0.3, g], [dur * 0.6, g * 0.7], [dur, 0]]);
  src.connect(f).connect(amp).connect(out);
  // The ticks: leaves brushing each other.
  const ticks = 10 + Math.floor(Math.random() * 10);
  for (let i = 0; i < ticks; i++) {
    const s = t + Math.random() * dur * 0.85;
    const n = noiseSource(ctx, s, 0.03);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = rand(3000, 7000);
    bp.Q.value = 2;
    const tg = rand(0.04, 0.1) * Math.sin(Math.PI * ((s - t) / dur)); // busiest in the middle
    n.connect(bp).connect(shaped(ctx, s, [[0, 0], [0.002, tg], [0.025, 0]])).connect(out);
  }
  return t + dur;
}
