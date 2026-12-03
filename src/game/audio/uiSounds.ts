import { bell, noise, voice, type Ctx } from './synth';

/**
 * Menu button: a soft click plus a bright "ting" that bends upward (opening,
 * choosing) or downward (closing). Returns the end time.
 */
export function buttonSound(ctx: Ctx, out: AudioNode, t: number, direction: 'up' | 'down'): number {
  // The click: a very short, bright tick.
  noise(ctx, out, t, { dur: 0.018, gain: 0.35, type: 'bandpass', freq: 3200, q: 1.5, attack: 0.001 });
  voice(ctx, out, t, { wave: 'sine', pitch: [[0, 1800], [0.012, 1400]], dur: 0.014, attack: 0.001, release: 0.01, gain: 0.25 });
  // The ting, gliding a fifth: G5 → D6 rising, D6 → G5 falling.
  const [from, to] = direction === 'up' ? [784, 1175] : [1175, 784];
  return bell(ctx, out, t + 0.008, {
    freq: from,
    gain: 0.16,
    decay: 0.32,
    partials: [
      [1, 1],
      [2.0, 0.3],
      [3.0, 0.08],
    ],
    glide: { to, time: 0.14 },
  });
}

/** Ding pitch for each difficulty: harder settings ring lower. */
export const DIFFICULTY_DING_HZ: Readonly<Record<string, number>> = {
  easy: 330, // E4
  medium: 294, // D4
  hard: 262, // C4
  expert: 220, // A3
  scholar: 196, // G3
  custom: 247, // B3: not a step on the ladder, its own note
};

/** Choosing a difficulty: a warm hum under a low, round "ding". Returns the end time. */
export function difficultySound(ctx: Ctx, out: AudioNode, t: number, difficulty: string): number {
  const ding = DIFFICULTY_DING_HZ[difficulty] ?? 262;
  const hum = ding / 2;
  // The hum: two slightly detuned soft voices an octave below the ding, swelling in and out.
  for (const detune of [1, 1.006]) {
    voice(ctx, out, t, {
      wave: 'triangle',
      pitch: [[0, hum * detune], [0.8, hum * detune]],
      dur: 0.8,
      attack: 0.08,
      release: 0.45,
      gain: 0.16,
      lowpass: 700,
      vibrato: { rate: 5, depth: 0.004 },
    });
  }
  return bell(ctx, out, t + 0.02, {
    freq: ding,
    gain: 0.3,
    decay: 1.1,
    partials: [
      [1, 1],
      [2.0, 0.35],
      [3.0, 0.12],
      [4.2, 0.05],
    ],
  });
}

/** One push in a power struggle: a low thump with a tick that climbs as the push count rises. */
export function pushSound(ctx: Ctx, out: AudioNode, t: number, progress: number): number {
  voice(ctx, out, t, { wave: 'sine', pitch: [[0, 95], [0.1, 55]], dur: 0.12, attack: 0.003, release: 0.08, gain: 0.5 });
  noise(ctx, out, t, { dur: 0.06, gain: 0.25, type: 'lowpass', freq: 600, attack: 0.002 });
  const f = 330 * Math.pow(2, progress); // up an octave from first push to last
  return bell(ctx, out, t + 0.005, { freq: f, gain: 0.08, decay: 0.15, partials: [[1, 1], [2, 0.25]] });
}

/** A won power struggle: four quick rising bell notes. */
export function struggleWonSound(ctx: Ctx, out: AudioNode, t: number): number {
  let end = t;
  [523, 659, 784, 1047].forEach((f, i) => {
    end = bell(ctx, out, t + i * 0.07, { freq: f, gain: 0.16, decay: 0.6 });
  });
  return end;
}

/** A wolf catching an animal: a short rising snarl, then the snap of its jaws. */
export function wolfCatchSound(ctx: Ctx, out: AudioNode, t: number): number {
  voice(ctx, out, t, {
    pitch: [[0, 150], [0.18, 230], [0.32, 170]],
    dur: 0.34,
    attack: 0.03,
    release: 0.1,
    gain: 0.5,
    tremolo: { rate: 32, depth: 0.7 },
    formants: [[[[0, 500], [0.18, 900], [0.32, 600]], 3, 1.2], [1800, 5, 0.35]],
    dry: 0.12,
    breath: { level: 0.55, centre: 900, q: 0.8 },
    drive: 3,
  });
  // Jaws: a sharp, bright click with a little body.
  noise(ctx, out, t + 0.3, { dur: 0.05, gain: 0.7, type: 'bandpass', freq: 2200, q: 1.2, attack: 0.001 });
  return voice(ctx, out, t + 0.3, { wave: 'triangle', pitch: [[0, 420], [0.05, 160]], dur: 0.06, attack: 0.001, release: 0.04, gain: 0.45 });
}
