import type { Difficulty, Question } from '../types';

/**
 * The question pool for a Custom run (v1.4): every question in the chosen preset
 * difficulties and collections. A question in several of them is still in the
 * pool once, so it is no more likely to come up than any other.
 */
export function customPool(
  bank: readonly Question[],
  presets: readonly Difficulty[],
  collections: readonly (readonly string[])[],
): Question[] {
  const ids = new Set<string>();
  for (const q of bank) if (presets.includes(q.difficulty)) ids.add(q.id);
  for (const c of collections) for (const id of c) ids.add(id);
  return bank.filter((q) => ids.has(q.id));
}
