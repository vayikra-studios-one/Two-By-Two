import type { Question } from '../../core';

/** The words typed in the question log's search box (lower case, letters and digits only). */
export function searchWords(text: string): string[] {
  return [...new Set(text.toLowerCase().split(/[^a-z0-9']+/).map((w) => w.replace(/^'+|'+$/g, '')).filter((w) => w.length > 0))];
}

/**
 * Does a question match the search? It does if it contains ANY of the words, in its
 * question, answers or verse reference. Undiscovered questions are hidden in the
 * log, so they never match a search (that would give away what they ask).
 */
export function matchesSearch(q: Question, words: readonly string[], revealed: boolean): boolean {
  if (words.length === 0) return true;
  if (!revealed) return false;
  const text = [q.prompt, ...q.choices, q.source ?? ''].join(' ').toLowerCase();
  return words.some((w) => text.includes(w));
}
