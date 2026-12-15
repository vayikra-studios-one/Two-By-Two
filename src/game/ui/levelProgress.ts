import { TESTING } from '../../env';
/**
 * Level unlocks and the testing "bypass locks" switch, kept in this browser's
 * localStorage. Guarded like question progress: without storage the game still
 * works, and unlocks last until the page is reloaded.
 */
const KEY = 'two-by-two:levels';

interface Saved {
  highest: number; // highest level number reached (1-based)
  bypass: boolean;
  /** Levels that have been played at least once (v1.42), for the slow first entrance. */
  seen: number[];
  /** Every level (1-based) that has been won (v1.55), for the VAYIKRa app's game record. */
  done: number[];
}

const levelList = (x: unknown): number[] => (Array.isArray(x) ? x.filter((n): n is number => Number.isInteger(n) && n >= 1) : []);
/** Older saves only kept the highest level reached: every level below it was won to get there. */
const below = (highest: number): number[] => Array.from({ length: Math.max(0, highest - 1) }, (_, i) => i + 1);

let saved: Saved = load();

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const highest = Number.isInteger(raw.highest) && raw.highest! >= 1 ? raw.highest! : 1;
    return {
      highest,
      bypass: raw.bypass === true,
      seen: Array.isArray(raw.seen) ? raw.seen.filter((n) => Number.isInteger(n)) : [],
      done: Array.isArray(raw.done) ? levelList(raw.done) : below(highest),
    };
  } catch {
    return { highest: 1, bypass: false, seen: [], done: [] };
  }
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    /* memory only */
  }
}

export const levelProgress = {
  highest: (): number => saved.highest,
  // The bypass is a testing tool: never on in the live build (v1.34), even from a pasted save code.
  bypass: (): boolean => TESTING && saved.bypass,
  isUnlocked: (level: number): boolean => (TESTING && saved.bypass) || level <= saved.highest,
  reach(level: number): void {
    if (level <= saved.highest) return;
    saved = { ...saved, highest: level };
    save();
  },
  /** Has this level (1-based) been played before? */
  seen: (level: number): boolean => saved.seen.includes(level),
  /** Records that a level has been played (v1.42). */
  markSeen(level: number): void {
    if (saved.seen.includes(level)) return;
    saved = { ...saved, seen: [...saved.seen, level] };
    save();
  },
  /** Records that a level (1-based) has been won (v1.55). */
  complete(level: number): void {
    if (saved.done.includes(level)) return;
    saved = { ...saved, done: [...saved.done, level].sort((a, b) => a - b) };
    save();
  },
  reset(): void {
    saved = { ...saved, highest: 1, seen: [], done: [] };
    save();
  },
};

/** The testing build's "Level locks" switch (v1.54: a separate function, so the live build drops it). */
export function setLevelBypass(on: boolean): void {
  saved = { ...saved, bypass: on };
  save();
}

/**
 * The levels won so far (v1.55), read afresh from storage each time: the VAYIKRa
 * bridge may replace the saved data, so this never trusts what is held in memory.
 */
export function completedLevels(): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const highest = Number.isInteger(raw.highest) && raw.highest! >= 1 ? raw.highest! : 1;
    const done = Array.isArray(raw.done) ? levelList(raw.done) : below(highest);
    return [...new Set(done)].sort((a, b) => a - b).slice(0, 500);
  } catch {
    return [];
  }
}
