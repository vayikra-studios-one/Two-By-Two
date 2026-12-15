import { audio } from '../audio/AudioEngine';

/**
 * Background sound for the scenery (v1.31).
 *
 * Storm levels: thunder on every lightning flash. The flash is a CSS animation
 * (sc-flash, 11 s, brightest at 94% and again at 96.5%), so rather than run a
 * second clock that could drift, this reads the animation's own currentTime and
 * schedules the thunder to land on the flash.
 *
 * Calm levels: every 4–8 s a bird, a gust of wind or rustling leaves, sometimes
 * followed by a second sound as a combo. Which sounds a theme has depends on
 * what's in its picture: open water has no leaves, the night forest no birds.
 *
 * Nothing plays unless a level is on screen and running (not the menu, not
 * paused, not a hidden tab).
 */

const FLASH_CYCLE_MS = 11000;
const FLASH_AT_MS = 0.94 * FLASH_CYCLE_MS - 20; // just as the first flash peaks
const SECOND_FLASH_S = (0.965 - 0.94) * (FLASH_CYCLE_MS / 1000);
const LOOKAHEAD_MS = 300;

const GAP_MS: readonly [number, number] = [4000, 8000];
const COMBO_CHANCE = 0.35;
const COMBO_DELAY_S: readonly [number, number] = [0.3, 1.2];

type Kind = 'chirp' | 'wind' | 'rustle';
/** Each calm theme's sounds and how often each comes up. */
const POOLS: Record<string, readonly (readonly [Kind, number])[]> = {
  meadow: [['chirp', 5], ['wind', 3], ['rustle', 3]],
  mountain: [['chirp', 3], ['wind', 5], ['rustle', 2]],
  bramble: [['chirp', 4], ['wind', 2], ['rustle', 5]],
  savanna: [['chirp', 4], ['wind', 4], ['rustle', 3]],
  flood: [['chirp', 4], ['wind', 5]],
  forest: [['wind', 4], ['rustle', 5]],
};

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

function pick(pool: readonly (readonly [Kind, number])[], not?: Kind): Kind | null {
  const options = pool.filter(([k]) => k !== not);
  const total = options.reduce((sum, [, w]) => sum + w, 0);
  let r = Math.random() * total;
  for (const [k, w] of options) if ((r -= w) < 0) return k;
  return options[0]?.[0] ?? null;
}

export class Ambience {
  private flash: Animation | null = null;
  private thunderCycle = -1;
  private nextCalm = 0;
  private wasLive = false;

  constructor(private readonly isLive: () => boolean) {}

  start(): void {
    window.setInterval(() => this.tick(), 100);
  }

  private tick(): void {
    const live = this.isLive() && document.visibilityState === 'visible';
    const theme = document.getElementById('scenery')?.dataset.theme ?? 'sea';
    const now = performance.now();
    if (!live) {
      this.wasLive = false;
      return;
    }
    if (!this.wasLive) {
      // A level has just started or resumed: the first calm sound comes after a full gap.
      this.wasLive = true;
      this.nextCalm = now + rand(GAP_MS[0], GAP_MS[1]);
      this.flash = null;
    }
    if (theme === 'storm') this.thunder();
    else this.calm(theme, now);
  }

  private thunder(): void {
    if (!this.flash || this.flash.playState !== 'running') {
      // The flash runs on a pseudo-element, which document.getAnimations() includes.
      this.flash =
        document.getAnimations().find((a) => (a as CSSAnimation).animationName === 'sc-flash' && a.playState === 'running') ?? null;
      if (!this.flash) return; // e.g. reduced motion: no flash, so no thunder
    }
    const ct = Number(this.flash.currentTime ?? 0);
    const cycle = Math.floor(ct / FLASH_CYCLE_MS);
    const untilFlash = cycle * FLASH_CYCLE_MS + FLASH_AT_MS - ct;
    if (untilFlash >= 0 && untilFlash < LOOKAHEAD_MS && this.thunderCycle !== cycle) {
      this.thunderCycle = cycle;
      audio.thunder(untilFlash / 1000, SECOND_FLASH_S);
    }
  }

  private calm(theme: string, now: number): void {
    const pool = POOLS[theme];
    if (!pool || now < this.nextCalm) return;
    this.nextCalm = now + rand(GAP_MS[0], GAP_MS[1]);
    const first = pick(pool);
    if (!first) return;
    audio.ambient(first);
    if (Math.random() < COMBO_CHANCE) {
      // A second sound joins in: usually a different one, though a bird may answer a bird.
      const second = first === 'chirp' && Math.random() < 0.5 ? 'chirp' : pick(pool, first);
      if (second) audio.ambient(second, rand(COMBO_DELAY_S[0], COMBO_DELAY_S[1]));
    }
  }
}
