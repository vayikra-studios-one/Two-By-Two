import { describe, expect, it } from 'vitest';
import { poolFor, pushRecent, RECENT_HISTORY_LIMIT, selectQuestion } from '../questions/selectQuestion';
import type { Question } from '../types';
import { Q } from './helpers';

describe('question selection', () => {
  it('only picks questions at the requested difficulty', () => {
    for (let seed = 1; seed < 50; seed++) {
      expect(selectQuestion(Q, 'easy', [], seed)!.question.difficulty).toBe('easy');
    }
    expect(selectQuestion(Q, 'hard', [], 7)!.question.id).toBe('h1');
  });

  it('avoids recently used questions until the pool runs out', () => {
    const first = selectQuestion(Q, 'easy', [], 3)!;
    const second = selectQuestion(Q, 'easy', [first.question.id], first.rngState)!;
    expect(second.question.id).not.toBe(first.question.id);
  });

  it('when every question was used, reuses the least recently used one', () => {
    expect(selectQuestion(Q, 'easy', ['e2', 'e1'], 1)!.question.id).toBe('e2');
    expect(selectQuestion(Q, 'easy', ['e1', 'e2'], 1)!.question.id).toBe('e1');
    expect(selectQuestion(Q, 'easy', ['e1', 'e2', 'e1'], 1)!.question.id).toBe('e2');
  });

  it('falls back to the nearest difficulty when a pool is empty', () => {
    const noMedium: Question[] = Q.filter((q) => q.difficulty !== 'medium');
    expect(poolFor(noMedium, 'medium').map((q) => q.difficulty)).toEqual(['easy', 'easy']); // tie → easier
    const onlyHard = Q.filter((q) => q.difficulty === 'hard');
    expect(poolFor(onlyHard, 'easy').map((q) => q.id)).toEqual(['h1']);
  });

  it('returns null for an empty bank', () => {
    expect(selectQuestion([], 'easy', [], 1)).toBeNull();
  });

  it('the same seed produces the same sequence', () => {
    const run = (seed: number) => {
      const ids: string[] = [];
      let recent: string[] = [];
      let rng = seed;
      for (let i = 0; i < 6; i++) {
        const r = selectQuestion(Q, 'easy', recent, rng)!;
        ids.push(r.question.id);
        recent = pushRecent(recent, r.question.id);
        rng = r.rngState;
      }
      return ids;
    };
    expect(run(42)).toEqual(run(42));
  });

  it('caps the recent-question history', () => {
    let recent: string[] = [];
    for (let i = 0; i < RECENT_HISTORY_LIMIT + 5; i++) recent = pushRecent(recent, `q${i}`);
    expect(recent).toHaveLength(RECENT_HISTORY_LIMIT);
    expect(recent.at(-1)).toBe(`q${RECENT_HISTORY_LIMIT + 4}`);
  });
});

describe('undiscovered questions (v1.33)', () => {
  it('come up about twice as often as ones already seen', () => {
    const bank = Array.from({ length: 10 }, (_, i) => ({ id: `q${i}`, difficulty: 'easy' as const, prompt: `p${i}`, choices: ['a', 'b'], correctIndex: 0 }));
    const isNew = (id: string) => Number(id.slice(1)) < 5; // q0–q4 new
    let rng = 7;
    let fresh = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) {
      const r = selectQuestion(bank, 'easy', [], rng, false, isNew)!;
      rng = r.rngState;
      if (isNew(r.question.id)) fresh++;
    }
    expect(fresh / N).toBeGreaterThan(0.64); // 10 / 15 = 0.667
    expect(fresh / N).toBeLessThan(0.69);
  });

  it('still avoid recent questions first', () => {
    const bank = ['a', 'b'].map((id) => ({ id, difficulty: 'easy' as const, prompt: id, choices: ['x', 'y'], correctIndex: 0 }));
    const r = selectQuestion(bank, 'easy', ['a'], 3, false, (id) => id === 'a')!;
    expect(r.question.id).toBe('b');
  });
});

