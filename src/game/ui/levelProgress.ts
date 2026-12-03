/**
 * Level unlocks and the testing "bypass locks" switch, kept in this browser's
 * localStorage. Guarded like question progress: without storage the game still
 * works, and unlocks last until the page is reloaded.
 */
const KEY = 'two-by-two:levels';

interface Saved {
  highest: number; // highest level number reached (1-based)
  bypass: boolean;
}

let saved: Saved = load();

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    return {
      highest: Number.isInteger(raw.highest) && raw.highest! >= 1 ? raw.highest! : 1,
      bypass: raw.bypass === true,
    };
  } catch {
    return { highest: 1, bypass: false };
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
    saved = { ...saved, highest: 1 };
    save();
  },
};
