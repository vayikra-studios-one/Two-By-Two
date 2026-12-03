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
