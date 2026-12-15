/**
 * Which questions the player has discovered (seen the correct answer for).
 * Kept in this browser's localStorage. Storage can be missing or throw (private
 * windows, blocked site data), so every access is guarded and the game works
 * without it: progress then lasts only until the page is reloaded.
 */
const KEY = 'two-by-two:revealed-questions';

let revealed: Set<string> = load();
const listeners: (() => void)[] = [];

function load(): Set<string> {
  try {
    const raw = localStorage.getItem(KEY);
    const ids = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...revealed]));
  } catch {
    /* progress stays in memory only */
  }
  for (const l of listeners) l();
}

export const questionProgress = {
  isRevealed: (id: string): boolean => revealed.has(id),
  count: (): number => revealed.size,
  reveal(id: string): void {
    if (revealed.has(id)) return;
    revealed.add(id);
    save();
  },
  reset(): void {
    revealed = new Set();
    save();
  },
  onChange(fn: () => void): void {
    listeners.push(fn);
  },
};

/** The testing build's "Reveal all" (v1.54: a separate function, so the live build drops it). */
export function revealAllQuestions(ids: readonly string[]): void {
  revealed = new Set(ids);
  save();
}
