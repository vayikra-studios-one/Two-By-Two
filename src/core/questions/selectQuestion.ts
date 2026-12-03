import { randomInt } from '../rng';
import { DIFFICULTIES, type Difficulty, type Question } from '../types';

export const RECENT_HISTORY_LIMIT = 30;

/**
 * Questions at the requested difficulty; if there are none, the nearest
 * difficulty that has some (ties go to the easier one).
 */
export function poolFor(bank: readonly Question[], difficulty: Difficulty): Question[] {
  const target = DIFFICULTIES.indexOf(difficulty);
  const byDistance = [...DIFFICULTIES].sort((a, b) => {
    const da = Math.abs(DIFFICULTIES.indexOf(a) - target);
    const db = Math.abs(DIFFICULTIES.indexOf(b) - target);
    return da - db || DIFFICULTIES.indexOf(a) - DIFFICULTIES.indexOf(b);
  });
  for (const d of byDistance) {
    const pool = bank.filter((q) => q.difficulty === d);
    if (pool.length > 0) return pool;
  }
  return [];
}

/**
 * Picks a question not used recently. When every question in the pool has been
 * used, falls back to the least-recently-used one. Returns null for an empty bank.
 */
export function selectQuestion(
  bank: readonly Question[],
  difficulty: Difficulty,
  recent: readonly string[],
  rngState: number,
  anyDifficulty = false,
): { question: Question; rngState: number } | null {
  const pool = anyDifficulty ? [...bank] : poolFor(bank, difficulty);
  if (pool.length === 0) return null;

  const unused = pool.filter((q) => !recent.includes(q.id));
  if (unused.length > 0) {
    const r = randomInt(rngState, unused.length);
    return { question: unused[r.value]!, rngState: r.state };
  }

  // All used: choose the one whose most recent use is oldest.
  let best = pool[0]!;
  let bestIdx = Infinity;
  for (const q of pool) {
    const lastUse = recent.lastIndexOf(q.id);
    if (lastUse < bestIdx) {
      bestIdx = lastUse;
      best = q;
    }
  }
  return { question: best, rngState };
}

export function pushRecent(recent: readonly string[], id: string): string[] {
  const next = [...recent, id];
  return next.length > RECENT_HISTORY_LIMIT ? next.slice(next.length - RECENT_HISTORY_LIMIT) : next;
}
