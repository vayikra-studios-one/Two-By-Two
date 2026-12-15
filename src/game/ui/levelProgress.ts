/**
 * Level unlocks and the testing "bypass locks" switch, kept in this browser's
 * localStorage. Guarded like question progress: without storage the game still
 * works, and unlocks last until the page is reloaded.
 */
const KEY = 'two-by-two:levels';

interface Saved {
  highest: number; // highest level number reached (1-based)
  bypass: boolean;
  done: number[]; // level numbers won (1-based), for the VAYIKRa app's Game record
}

let saved: Saved = load();

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    return {
      highest: Number.isInteger(raw.highest) && raw.highest! >= 1 ? raw.highest! : 1,
      bypass: raw.bypass === true,
      done: Array.isArray(raw.done) ? raw.done.filter((n): n is number => Number.isInteger(n) && n >= 1) : [],
    };
  } catch {
    return { highest: 1, bypass: false, done: [] };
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
  bypass: (): boolean => saved.bypass,
  isUnlocked: (level: number): boolean => saved.bypass || level <= saved.highest,
  /** Levels won: every level before the highest reached, and any won since (the last one too). */
  // (read from storage, so it is also right just after the VAYIKRa app hands back saved progress)
  completed: (): number[] => {
    const now = load();
    return [...new Set([...Array.from({ length: now.highest - 1 }, (_, i) => i + 1), ...now.done])].sort((a, b) => a - b);
  },
  won(level: number): void {
    if (saved.done.includes(level)) return;
    saved = { ...saved, done: [...saved.done, level] };
    save();
  },
  reach(level: number): void {
    if (level <= saved.highest) return;
    saved = { ...saved, highest: level };
    save();
  },
  setBypass(on: boolean): void {
    saved = { ...saved, bypass: on };
    save();
  },
  reset(): void {
    saved = { ...saved, highest: 1, done: [] };
    save();
  },
};
