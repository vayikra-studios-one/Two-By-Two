import { noise, voice, type Ctx } from './synth';

/**
 * Short, stylised calls for each species, all under about 0.7 s so repeated taps
 * don't wear thin. `p` is a small random pitch factor (about ±6%) so the same
 * animal never sounds exactly the same twice. Each returns its end time.
 */
export type AnimalCall = (ctx: Ctx, out: AudioNode, t: number, p: number) => number;

/**
 * Loudness balance, measured by rendering each call offline (see DESIGN.md, "Sound and music"):
 * brings quiet calls (the frog) up and loud ones (the owl) down to a similar level.
 * High, piercing calls are set a little lower again, as the ear hears them louder.
 */
export const CALL_LEVEL: Readonly<Record<string, number>> = {
  cow: 1.09, sheep: 1.77, goat: 2.4, cat: 0.99, dog: 1.11, pig: 2.3, horse: 1.4, elephant: 1.2,
  bear: 1.21, tiger: 1.25, monkey: 0.56, owl: 0.57, frog: 4.5, penguin: 2.0, rabbit: 0.63, deer: 1.6,
  giraffe: 0.87, zebra: 2.5, kangaroo: 1.07, hippopotamus: 1.77, rhinoceros: 0.98, lion: 1.0,
  eagle: 1.0, raven: 1.6, crocodile: 0.69,
};

export const ANIMAL_CALLS: Readonly<Record<string, AnimalCall>> = {
  // "Mooo": a low buzzy voice whose mouth opens from "m" to "oo".
  cow: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 118 * p], [0.15, 132 * p], [0.55, 112 * p], [0.7, 100 * p]],
      dur: 0.7,
      attack: 0.08,
      release: 0.2,
      gain: 0.55,
      formants: [[[[0, 250], [0.2, 420], [0.7, 380]], 4, 1.4], [[[0, 600], [0.25, 820]], 5, 0.6]],
      dry: 0.08,
      lowpass: [[0, 500], [0.25, 1100], [0.7, 700]],
    }),

  // "Baa": bright "aa" with the bleating wobble.
  sheep: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 330 * p], [0.1, 360 * p], [0.5, 320 * p]],
      dur: 0.5,
      attack: 0.03,
      gain: 0.45,
      vibrato: { rate: 9, depth: 0.05 },
      tremolo: { rate: 18, depth: 0.5 },
      formants: [[750, 6, 1.2], [1250, 7, 0.7], [2600, 8, 0.2]],
      dry: 0.06,
    }),

  // "Meh": thinner and higher than the sheep, more nasal.
  goat: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 430 * p], [0.08, 470 * p], [0.45, 420 * p]],
      dur: 0.45,
      attack: 0.02,
      gain: 0.4,
      vibrato: { rate: 11, depth: 0.07 },
      tremolo: { rate: 22, depth: 0.6 },
      formants: [[550, 7, 1], [1800, 8, 0.8], [2800, 9, 0.3]],
      dry: 0.05,
    }),

  // "Mee-ow": the vowel glides from "ee" to "ow" while the pitch rises and falls.
  cat: (c, o, t, p) =>
    voice(c, o, t, {
      wave: 'sawtooth',
      pitch: [[0, 560 * p], [0.18, 780 * p], [0.5, 520 * p]],
      dur: 0.5,
      attack: 0.04,
      release: 0.15,
      gain: 0.4,
      formants: [[[[0, 400], [0.2, 800], [0.5, 650]], 6, 1.1], [[[0, 2300], [0.2, 1500], [0.5, 1000]], 7, 0.7]],
      dry: 0.04,
      lowpass: 3500,
    }),

  // "Woof woof": two short, dropping barks with a breathy edge.
  dog: (c, o, t, p) => {
    const bark = (s: number) => {
      voice(c, o, s, {
        pitch: [[0, 300 * p], [0.04, 340 * p], [0.15, 180 * p]],
        dur: 0.15,
        attack: 0.005,
        release: 0.08,
        gain: 0.55,
        formants: [[[[0, 900], [0.15, 500]], 3, 1.2], [1800, 5, 0.3]],
        dry: 0.1,
        breath: { level: 0.4, centre: 900, q: 1 },
        drive: 2,
      });
      return s + 0.15;
    };
    bark(t);
    return bark(t + 0.2);
  },

  // "Oink oink": short nasal grunts with a rough flutter.
  pig: (c, o, t, p) => {
    const grunt = (s: number) =>
      voice(c, o, s, {
        pitch: [[0, 170 * p], [0.05, 230 * p], [0.16, 150 * p]],
        dur: 0.16,
        attack: 0.01,
        release: 0.06,
        gain: 0.55,
        tremolo: { rate: 45, depth: 0.8 },
        formants: [[1000, 5, 1.2], [2200, 6, 0.4]],
        dry: 0.1,
        drive: 2.5,
      });
    grunt(t);
    return grunt(t + 0.2);
  },

  // A short whinny: high, fast vibrato, falling.
  horse: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 950 * p], [0.1, 1050 * p], [0.45, 700 * p], [0.65, 450 * p]],
      dur: 0.65,
      attack: 0.02,
      release: 0.2,
      gain: 0.32,
      vibrato: { rate: 14, depth: 0.09 },
      tremolo: { rate: 14, depth: 0.5 },
      formants: [[1100, 4, 1], [2500, 6, 0.4]],
      dry: 0.08,
      breath: { level: 0.25, centre: 2500, q: 0.8 },
    }),

  // A trumpet call: brassy, bright, slightly overdriven.
  elephant: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 380 * p], [0.08, 520 * p], [0.45, 500 * p], [0.6, 430 * p]],
      dur: 0.6,
      attack: 0.04,
      release: 0.18,
      gain: 0.35,
      vibrato: { rate: 6, depth: 0.03 },
      formants: [[1200, 3, 1], [2600, 4, 0.6]],
      dry: 0.2,
      breath: { level: 0.3, centre: 1500, q: 1 },
      drive: 3,
    }),

  // A low growl with rumble.
  bear: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 85 * p], [0.25, 100 * p], [0.55, 80 * p]],
      dur: 0.55,
      attack: 0.06,
      release: 0.2,
      gain: 0.6,
      tremolo: { rate: 28, depth: 0.7 },
      formants: [[350, 3, 1.2], [800, 4, 0.5]],
      dry: 0.15,
      lowpass: 900,
      breath: { level: 0.5, centre: 400, q: 0.8 },
      drive: 2.5,
    }),

  // A short roar: louder and more open than the bear.
  tiger: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 120 * p], [0.15, 165 * p], [0.6, 105 * p]],
      dur: 0.6,
      attack: 0.05,
      release: 0.22,
      gain: 0.55,
      tremolo: { rate: 22, depth: 0.5 },
      formants: [[[[0, 500], [0.15, 850], [0.6, 600]], 3, 1.2], [1600, 5, 0.4]],
      dry: 0.15,
      lowpass: [[0, 1200], [0.15, 2500], [0.6, 900]],
      breath: { level: 0.6, centre: 700, q: 0.7 },
      drive: 3,
    }),

  // "Ooh-ooh-ah-ah": four quick hoots, rising.
  monkey: (c, o, t, p) => {
    let end = t;
    [0, 0.11, 0.24, 0.36].forEach((dt, i) => {
      const base = (i < 2 ? 520 : 680) * p;
      end = voice(c, o, t + dt, {
        wave: 'triangle',
        pitch: [[0, base], [0.05, base * 1.35], [0.09, base * 1.1]],
        dur: 0.09,
        attack: 0.01,
        release: 0.04,
        gain: 0.4,
        formants: [[i < 2 ? 500 : 900, 3, 1.2]],
        dry: 0.5,
      });
    });
    return end;
  },

  // "Hoo-hoo": two soft, breathy hoots.
  owl: (c, o, t, p) => {
    const hoot = (s: number, f: number, d: number) =>
      voice(c, o, s, {
        wave: 'sine',
        pitch: [[0, f * p], [d, f * 0.94 * p]],
        dur: d,
        attack: 0.05,
        release: 0.12,
        gain: 0.45,
        breath: { level: 0.08, centre: 450, q: 2 },
      });
    hoot(t, 390, 0.2);
    return hoot(t + 0.3, 370, 0.3);
  },

  // "Ribbit": two croaky bursts.
  frog: (c, o, t, p) => {
    const croak = (s: number, d: number) =>
      voice(c, o, s, {
        wave: 'square',
        pitch: [[0, 220 * p], [d, 260 * p]],
        dur: d,
        attack: 0.005,
        release: 0.04,
        gain: 0.35,
        tremolo: { rate: 32, depth: 1 },
        formants: [[900, 5, 1], [1800, 6, 0.4]],
        dry: 0.05,
      });
    croak(t, 0.1);
    return croak(t + 0.14, 0.16);
  },

  // A braying honk, twice.
  penguin: (c, o, t, p) => {
    const honk = (s: number, f: number) =>
      voice(c, o, s, {
        pitch: [[0, f * p], [0.08, f * 1.15 * p], [0.16, f * p]],
        dur: 0.16,
        attack: 0.01,
        release: 0.05,
        gain: 0.4,
        tremolo: { rate: 30, depth: 0.5 },
        formants: [[1100, 6, 1.1], [2400, 7, 0.4]],
        dry: 0.06,
        drive: 2,
      });
    honk(t, 480);
    return honk(t + 0.22, 560);
  },

  // Rabbits are mostly quiet: a soft squeak and a foot thump.
  rabbit: (c, o, t, p) => {
    voice(c, o, t, {
      wave: 'sine',
      pitch: [[0, 1700 * p], [0.08, 2100 * p], [0.12, 1900 * p]],
      dur: 0.12,
      attack: 0.01,
      release: 0.05,
      gain: 0.2,
    });
    return voice(c, o, t + 0.16, {
      wave: 'sine',
      pitch: [[0, 120], [0.08, 55]],
      dur: 0.1,
      attack: 0.002,
      release: 0.07,
      gain: 0.6,
    });
  },

  // A short nasal bleat.
  deer: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 700 * p], [0.06, 820 * p], [0.3, 560 * p]],
      dur: 0.3,
      attack: 0.015,
      release: 0.1,
      gain: 0.35,
      formants: [[900, 6, 1.1], [2300, 7, 0.5]],
      dry: 0.05,
      breath: { level: 0.15, centre: 1500 },
    }),

  // Giraffes are near-silent: a low hum and a soft snort.
  giraffe: (c, o, t, p) => {
    voice(c, o, t, {
      wave: 'triangle',
      pitch: [[0, 95 * p], [0.35, 90 * p]],
      dur: 0.35,
      attack: 0.06,
      release: 0.15,
      gain: 0.35,
      lowpass: 400,
    });
    return noise(c, o, t + 0.3, { dur: 0.2, gain: 0.35, freq: [[0, 900], [0.2, 500]], q: 1.2 });
  },

  // A barking "kwa-ha".
  zebra: (c, o, t, p) => {
    voice(c, o, t, {
      pitch: [[0, 700 * p], [0.12, 760 * p]],
      dur: 0.14,
      attack: 0.01,
      release: 0.05,
      gain: 0.35,
      tremolo: { rate: 24, depth: 0.6 },
      formants: [[1000, 5, 1], [2200, 6, 0.4]],
      dry: 0.08,
      drive: 2,
    });
    return voice(c, o, t + 0.18, {
      pitch: [[0, 480 * p], [0.3, 380 * p]],
      dur: 0.3,
      attack: 0.02,
      release: 0.12,
      gain: 0.4,
      tremolo: { rate: 18, depth: 0.5 },
      formants: [[800, 5, 1], [1700, 6, 0.4]],
      breath: { level: 0.3, centre: 1200 },
      dry: 0.08,
    });
  },

  // A couple of soft chuffs (kangaroos cough and cluck rather than call).
  kangaroo: (c, o, t, p) => {
    noise(c, o, t, { dur: 0.1, gain: 0.5, freq: 700 * p, q: 1.5 });
    noise(c, o, t + 0.15, { dur: 0.1, gain: 0.45, freq: 600 * p, q: 1.5 });
    return voice(c, o, t + 0.15, {
      wave: 'triangle',
      pitch: [[0, 140 * p], [0.1, 110 * p]],
      dur: 0.12,
      attack: 0.005,
      release: 0.06,
      gain: 0.35,
      lowpass: 600,
    });
  },

  // A deep wheeze-honk, three times.
  hippopotamus: (c, o, t, p) => {
    let end = t;
    [0, 0.17, 0.34].forEach((dt, i) => {
      end = voice(c, o, t + dt, {
        pitch: [[0, (150 - i * 8) * p], [0.07, (175 - i * 8) * p], [0.14, (140 - i * 8) * p]],
        dur: 0.14,
        attack: 0.01,
        release: 0.05,
        gain: 0.5,
        tremolo: { rate: 35, depth: 0.6 },
        formants: [[500, 4, 1.2], [1100, 5, 0.4]],
        dry: 0.1,
        breath: { level: 0.3, centre: 800 },
        drive: 2,
      });
    });
    return end;
  },

  // A huffing snort with a low grunt underneath.
  rhinoceros: (c, o, t, p) => {
    noise(c, o, t, { dur: 0.3, gain: 0.55, freq: [[0, 500 * p], [0.3, 300 * p]], q: 1.4 });
    return voice(c, o, t, {
      pitch: [[0, 95 * p], [0.3, 80 * p]],
      dur: 0.3,
      attack: 0.02,
      release: 0.12,
      gain: 0.4,
      tremolo: { rate: 25, depth: 0.6 },
      lowpass: 500,
    });
  },

  // A deep roar, bigger and longer than the tiger's.
  lion: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 110 * p], [0.2, 175 * p], [0.7, 95 * p]],
      dur: 0.7,
      attack: 0.06,
      release: 0.25,
      gain: 0.6,
      tremolo: { rate: 20, depth: 0.45 },
      formants: [[[[0, 450], [0.2, 800], [0.7, 500]], 3, 1.3], [1400, 5, 0.4]],
      dry: 0.15,
      lowpass: [[0, 1000], [0.2, 2200], [0.7, 800]],
      breath: { level: 0.6, centre: 600, q: 0.7 },
      drive: 3.5,
    }),

  // A thin, high "kee-kee-kee".
  eagle: (c, o, t, p) => {
    let end = t;
    [0, 0.1, 0.2].forEach((dt, i) => {
      end = voice(c, o, t + dt, {
        wave: 'triangle',
        pitch: [[0, (2300 - i * 120) * p], [0.07, (1900 - i * 120) * p]],
        dur: 0.07,
        attack: 0.005,
        release: 0.03,
        gain: 0.22,
        vibrato: { rate: 40, depth: 0.03 },
      });
    });
    return end;
  },

  // A hoarse "kraa".
  raven: (c, o, t, p) =>
    voice(c, o, t, {
      pitch: [[0, 520 * p], [0.08, 560 * p], [0.3, 440 * p]],
      dur: 0.3,
      attack: 0.01,
      release: 0.1,
      gain: 0.4,
      tremolo: { rate: 55, depth: 0.7 },
      formants: [[900, 4, 1.1], [1700, 5, 0.6]],
      dry: 0.1,
      breath: { level: 0.4, centre: 1500, q: 1 },
      drive: 3,
    }),

  // A low hissing rumble.
  crocodile: (c, o, t, p) => {
    noise(c, o, t, { dur: 0.45, gain: 0.3, type: 'highpass', freq: 3000, q: 0.5, attack: 0.05 });
    return voice(c, o, t, {
      pitch: [[0, 65 * p], [0.45, 58 * p]],
      dur: 0.45,
      attack: 0.06,
      release: 0.18,
      gain: 0.5,
      tremolo: { rate: 18, depth: 0.7 },
      lowpass: 350,
    });
  },
};
