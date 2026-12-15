import type { PlayDifficulty, Question } from '../../core';

/**
 * Difficulties after Hard are hidden until the player has discovered enough
 * questions (v1.4). Discovering a question = answering it at a gate, right or wrong.
 */
export const UNLOCKS: Partial<Record<PlayDifficulty, { readonly need: number; readonly hardOnly: boolean }>> = {
  expert: { need: 100, hardOnly: false },
  scholar: { need: 100, hardOnly: true },
  custom: { need: 250, hardOnly: false },
};

export interface UnlockStatus {
  readonly unlocked: boolean;
  /** How many more are needed (0 when unlocked). */
  readonly remaining: number;
  /** Shown on a locked difficulty, e.g. "Discover 12 more hard questions". */
  readonly message: string;
}

export function unlockStatus(
  mode: PlayDifficulty,
  bank: readonly Question[],
  isRevealed: (id: string) => boolean,
): UnlockStatus {
  const rule = UNLOCKS[mode];
  if (!rule) return { unlocked: true, remaining: 0, message: '' };
  const have = bank.filter((q) => (!rule.hardOnly || q.difficulty === 'hard') && isRevealed(q.id)).length;
  const remaining = Math.max(0, rule.need - have);
  const kind = rule.hardOnly ? 'hard question' : 'question';
  return {
    unlocked: remaining === 0,
    remaining,
    message: remaining === 0 ? '' : `Discover ${remaining} more ${kind}${remaining === 1 ? '' : 's'}`,
  };
}

/** How many of the questions that count towards `mode` are discovered, out of how many needed (v1.18). */
export function unlockProgress(
  mode: PlayDifficulty,
  bank: readonly Question[],
  isRevealed: (id: string) => boolean,
): { have: number; need: number } | null {
  const rule = UNLOCKS[mode];
  if (!rule) return null;
  const have = bank.filter((q) => (!rule.hardOnly || q.difficulty === 'hard') && isRevealed(q.id)).length;
  return { have: Math.min(have, rule.need), need: rule.need };
}

/** The difficulties still locked, closest to unlocking first (fewest still needed). */
export function lockedByCloseness(bank: readonly Question[], isRevealed: (id: string) => boolean): PlayDifficulty[] {
  return (Object.keys(UNLOCKS) as PlayDifficulty[])
    .map((mode) => ({ mode, p: unlockProgress(mode, bank, isRevealed)! }))
    .filter(({ p }) => p.have < p.need)
    .sort((a, b) => a.p.need - a.p.have - (b.p.need - b.p.have))
    .map(({ mode }) => mode);
}

/** Difficulties unlocked in `after` that weren't in `before`. */
export function newlyUnlocked(
  before: ReadonlySet<PlayDifficulty>,
  bank: readonly Question[],
  isRevealed: (id: string) => boolean,
): PlayDifficulty[] {
  return (Object.keys(UNLOCKS) as PlayDifficulty[]).filter((m) => !before.has(m) && unlockStatus(m, bank, isRevealed).unlocked);
}

/** The difficulties unlocked right now. */
export function unlockedSet(bank: readonly Question[], isRevealed: (id: string) => boolean): Set<PlayDifficulty> {
  return new Set((Object.keys(UNLOCKS) as PlayDifficulty[]).filter((m) => unlockStatus(m, bank, isRevealed).unlocked));
}
