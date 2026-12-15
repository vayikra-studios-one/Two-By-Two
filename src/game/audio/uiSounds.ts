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

/**
 * Choosing a difficulty (v1.35): a soft, bubbly pop with a little wet squish,
 * replacing the v0.8 hum-and-ding chord. Its pitch still steps down for harder
 * modes (DIFFICULTY_DING_HZ, an octave up). Returns the end time.
 */
export function difficultySound(ctx: Ctx, out: AudioNode, t: number, difficulty: string): number {
  const f = (DIFFICULTY_DING_HZ[difficulty] ?? 262) * 2;
  // The pop: a round blip that drops fast, like a bubble bursting.
  voice(ctx, out, t, { wave: 'sine', pitch: [[0, f * 2.2], [0.045, f], [0.09, f * 0.8]], dur: 0.1, attack: 0.002, release: 0.07, gain: 0.2 });
  // The squish: wet, filtered noise sweeping down, squeezed through a narrow band.
  noise(ctx, out, t + 0.012, { dur: 0.13, gain: 0.09, type: 'bandpass', freq: [[0, 2600], [0.13, 700]], q: 3.2, attack: 0.006 }); // (gain set for laptop speakers)
  // A tiny second bubble just after, rising.
  return voice(ctx, out, t + 0.06, { wave: 'sine', pitch: [[0, f * 1.3], [0.05, f * 1.75]], dur: 0.06, attack: 0.002, release: 0.04, gain: 0.07 });
}

/**
 * Closing with a pop (v1.45): the pop/squish run backwards, a bubble sucked
 * shut. The blip falls instead of rising and the squish sweeps up. Returns the end time.
 */
export function popCloseSound(ctx: Ctx, out: AudioNode, t: number): number {
  const f = 588;
  voice(ctx, out, t, { wave: 'sine', pitch: [[0, f * 1.6], [0.07, f * 0.75]], dur: 0.1, attack: 0.002, release: 0.07, gain: 0.2 });
  noise(ctx, out, t + 0.01, { dur: 0.12, gain: 0.08, type: 'bandpass', freq: [[0, 700], [0.12, 2300]], q: 3.2, attack: 0.006 });
  return voice(ctx, out, t + 0.055, { wave: 'sine', pitch: [[0, f * 1.1], [0.05, f * 0.8]], dur: 0.06, attack: 0.002, release: 0.04, gain: 0.06 });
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

/**
 * An animal steps to the next square (v1.13, re-voiced v1.14): a soft padded
 * footfall. v1.13's was mostly a low thump (85–150 Hz) that laptop and desktop
 * speakers barely play, so it was nearly silent there; this one keeps a little
 * of that body but puts its weight in the low mids (a knock around 200–400 Hz
 * with harmonics, a grassy scuff and a woody tick), which every speaker plays.
 * Kept quiet, as it plays on every move. `pitch` (about 0.9–1.1) varies each step.
 */
export function stepSound(ctx: Ctx, out: AudioNode, t: number, pitch = 1): number {
  // Body: a short low sine (felt on phones and headphones).
  voice(ctx, out, t, { wave: 'sine', pitch: [[0, 150 * pitch], [0.07, 90 * pitch]], dur: 0.08, attack: 0.004, release: 0.06, gain: 0.1 });
  // The pad landing: a soft knock with harmonics, so small speakers hear it.
  voice(ctx, out, t, { wave: 'triangle', pitch: [[0, 380 * pitch], [0.05, 210 * pitch]], dur: 0.07, attack: 0.002, release: 0.05, gain: 0.1, lowpass: 1800 });
  // The scuff: a brief breath of filtered noise.
  noise(ctx, out, t + 0.004, { dur: 0.06, gain: 0.06, type: 'bandpass', freq: 1700 * pitch, q: 1, attack: 0.005 });
  // A faint woody tick on the ground, for definition.
  return voice(ctx, out, t, { wave: 'triangle', pitch: [[0, 900 * pitch], [0.025, 600 * pitch]], dur: 0.03, attack: 0.001, release: 0.025, gain: 0.035 });
}

/**
 * A sleeping wolf wakes and starts to chase (v1.13), with the red "!": a startled
 * snort, a low growl that rises, and a quick two-note alarm above it.
 */
export function wolfWakeSound(ctx: Ctx, out: AudioNode, t: number): number {
  // Snort: two quick sniffs of breath.
  noise(ctx, out, t, { dur: 0.05, gain: 0.42, type: 'bandpass', freq: 1300, q: 1.4, attack: 0.004 });
  noise(ctx, out, t + 0.08, { dur: 0.07, gain: 0.5, type: 'bandpass', freq: 1100, q: 1.4, attack: 0.004 });
  // Growl, rising as it comes awake.
  voice(ctx, out, t + 0.16, {
    pitch: [[0, 95], [0.3, 140], [0.5, 125]],
    dur: 0.52,
    attack: 0.06,
    release: 0.2,
    gain: 0.6,
    tremolo: { rate: 26, depth: 0.65 },
    formants: [[[[0, 420], [0.3, 700], [0.5, 560]], 3, 1.1], [1500, 5, 0.3]],
    dry: 0.1,
    breath: { level: 0.5, centre: 700, q: 0.8 },
    drive: 2.5,
  });
  // Alarm: a short, bright two-note "uh-oh" (a rising fourth), matching the "!".
  bell(ctx, out, t + 0.2, { freq: 880, gain: 0.16, decay: 0.25, partials: [[1, 1], [2, 0.3]] });
  return bell(ctx, out, t + 0.32, { freq: 1175, gain: 0.18, decay: 0.45, partials: [[1, 1], [2, 0.3]] });
}

/**
 * Favouriting a question (v1.37): a quick twinkle, four bright notes rising
 * (G6, C7, E7, G7) with a faint shimmer on top, about 0.6 s.
 */
export function twinkleSound(ctx: Ctx, out: AudioNode, t: number): number {
  const notes = [1568, 2093, 2637, 3136];
  let end = t;
  notes.forEach((f, i) => {
    end = bell(ctx, out, t + i * 0.055, { freq: f, gain: 0.07 - i * 0.008, decay: 0.32 + i * 0.06, partials: [[1, 1], [2.01, 0.18]] });
  });
  bell(ctx, out, t + 0.2, { freq: 4186, gain: 0.02, decay: 0.4 });
  return end;
}

/**
 * A wolf growling at an animal close by (v1.33): a low, rough, throaty growl
 * with a slow swell, about 0.8 s. Each one varies a little in pitch and length.
 */
export function growlSound(ctx: Ctx, out: AudioNode, t: number): number {
  const k = 0.9 + Math.random() * 0.2;
  const dur = 0.65 + Math.random() * 0.25;
  voice(ctx, out, t, {
    pitch: [[0, 92 * k], [dur * 0.4, 112 * k], [dur, 86 * k]],
    dur,
    attack: 0.12,
    release: 0.25,
    gain: 0.5,
    tremolo: { rate: 22 + Math.random() * 6, depth: 0.7 },
    formants: [[[[0, 380], [dur * 0.4, 520], [dur, 400]], 3, 1.1], [1300, 5, 0.25]],
    dry: 0.12,
    breath: { level: 0.45, centre: 600, q: 0.9 },
    drive: 2.8,
  });
  return t + dur;
}

/**
 * Two animals become a pair (v1.14): a bright two-note chime, a rising major
 * third, with a soft shimmer above it.
 */
export function pairChimeSound(ctx: Ctx, out: AudioNode, t: number): number {
  bell(ctx, out, t, { freq: 1047, gain: 0.14, decay: 0.5, partials: [[1, 1], [2, 0.25], [3, 0.06]] }); // C6
  const end = bell(ctx, out, t + 0.1, { freq: 1319, gain: 0.16, decay: 0.7, partials: [[1, 1], [2, 0.25], [3, 0.06]] }); // E6
  bell(ctx, out, t + 0.16, { freq: 2637, gain: 0.03, decay: 0.4 }); // shimmer
  return end;
}

/**
 * Walking into a wall or a blocked square (v1.14): a soft, dull thud. Its weight
 * is in the low mids so small speakers play it too.
 */
export function bumpSound(ctx: Ctx, out: AudioNode, t: number): number {
  voice(ctx, out, t, { wave: 'triangle', pitch: [[0, 260], [0.06, 140]], dur: 0.09, attack: 0.002, release: 0.07, gain: 0.2, lowpass: 900 });
  voice(ctx, out, t, { wave: 'sine', pitch: [[0, 120], [0.06, 80]], dur: 0.09, attack: 0.002, release: 0.07, gain: 0.12 });
  return noise(ctx, out, t, { dur: 0.05, gain: 0.08, type: 'lowpass', freq: 700, attack: 0.002 });
}

/**
 * Sparks at the ark door (v1.14): a quick glittering run of high bell notes.
 * The all-aboard version is a longer, fuller run up a major arpeggio with a
 * warm low note under it.
 */
export function sparkleSound(ctx: Ctx, out: AudioNode, t: number, grand = false): number {
  const notes = grand ? [1047, 1319, 1568, 2093, 2637, 3136, 2093, 2637, 3136, 4186] : [1568, 2093, 2637, 3136];
  const gap = grand ? 0.07 : 0.045;
  let end = t;
  notes.forEach((f, i) => {
    end = bell(ctx, out, t + i * gap + Math.random() * 0.01, { freq: f, gain: grand ? 0.07 : 0.05, decay: grand ? 0.7 : 0.35 });
  });
  if (grand) {
    for (const f of [262, 330, 392]) // a soft C major chord under the run
      voice(ctx, out, t, { wave: 'triangle', pitch: [[0, f], [1.6, f]], dur: 1.6, attack: 0.05, release: 0.9, gain: 0.07, lowpass: 1500 });
  }
  return end;
}

/**
 * Retrying a level (v1.16): a soft "rewind" whoosh that rises, then three light
 * plinks as the animals drop back into place.
 */
export function retrySound(ctx: Ctx, out: AudioNode, t: number): number {
  // Whoosh: filtered noise sweeping up.
  noise(ctx, out, t, { dur: 0.32, gain: 0.16, type: 'bandpass', freq: [[0, 500], [0.3, 2600]], q: 1.2, attack: 0.08 });
  voice(ctx, out, t, { wave: 'sine', pitch: [[0, 330], [0.3, 660]], dur: 0.3, attack: 0.05, release: 0.12, gain: 0.08 });
  let end = t;
  [784, 988, 1175].forEach((f, i) => {
    end = bell(ctx, out, t + 0.3 + i * 0.09, { freq: f, gain: 0.09, decay: 0.3, partials: [[1, 1], [2, 0.2]] });
  });
  return end;
}

/**
 * A question gate cleared (v1.17): the click of a latch, the clunk of the gate
 * swinging, and a bright rising arpeggio (G5, C6, E6, G6).
 */
export function gateClearSound(ctx: Ctx, out: AudioNode, t: number): number {
  // Latch: a short bright click.
  noise(ctx, out, t, { dur: 0.025, gain: 0.3, type: 'bandpass', freq: 3000, q: 2, attack: 0.001 });
  voice(ctx, out, t, { wave: 'triangle', pitch: [[0, 1400], [0.02, 900]], dur: 0.03, attack: 0.001, release: 0.02, gain: 0.12 });
  // Clunk: the gate swinging open.
  voice(ctx, out, t + 0.06, { wave: 'triangle', pitch: [[0, 300], [0.08, 180]], dur: 0.1, attack: 0.003, release: 0.08, gain: 0.14, lowpass: 1200 });
  let end = t;
  [784, 1047, 1319, 1568].forEach((f, i) => {
    end = bell(ctx, out, t + 0.1 + i * 0.065, { freq: f, gain: 0.11 + i * 0.01, decay: i === 3 ? 0.8 : 0.4, partials: [[1, 1], [2, 0.25], [3, 0.06]] });
  });
  return end;
}

/**
 * A difficulty unlocked mid-level (v1.18): a quick metallic "shing", a bright
 * ting with a shimmer sliding up behind it. Short, so it doesn't distract.
 */
export function unlockShingSound(ctx: Ctx, out: AudioNode, t: number): number {
  noise(ctx, out, t, { dur: 0.35, gain: 0.07, type: 'bandpass', freq: [[0, 4000], [0.3, 9000]], q: 3, attack: 0.01 });
  bell(ctx, out, t, { freq: 1760, gain: 0.12, decay: 0.9, partials: [[1, 1], [2.76, 0.3], [5.4, 0.1]] });
  return bell(ctx, out, t + 0.07, { freq: 2637, gain: 0.08, decay: 0.8, partials: [[1, 1], [2.76, 0.25]] });
}

/**
 * The celebration for a new difficulty (v1.18): a quick fanfare up a major
 * arpeggio to a held chord, with sparkle on top.
 */
export function unlockFanfareSound(ctx: Ctx, out: AudioNode, t: number): number {
  const run = [523, 659, 784, 1047];
  run.forEach((f, i) => bell(ctx, out, t + i * 0.09, { freq: f, gain: 0.13, decay: 0.5, partials: [[1, 1], [2, 0.3], [3, 0.08]] }));
  const hit = t + run.length * 0.09;
  for (const f of [523, 659, 784, 1047]) // the held chord
    voice(ctx, out, hit, { wave: 'triangle', pitch: [[0, f], [1.4, f]], dur: 1.4, attack: 0.02, release: 0.9, gain: 0.06, lowpass: 3000, vibrato: { rate: 5, depth: 0.003 } });
  let end = bell(ctx, out, hit, { freq: 1047, gain: 0.16, decay: 1.4, partials: [[1, 1], [2, 0.3], [3, 0.1]] });
  [2093, 2637, 3136, 4186].forEach((f, i) => {
    end = bell(ctx, out, hit + 0.12 + i * 0.07, { freq: f, gain: 0.04, decay: 0.6 });
  });
  return end;
}
