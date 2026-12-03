import { beforeEach, describe, expect, it } from 'vitest';
import { questionHistory as h, RECENT_SESSIONS } from '../history';

describe('question history for the automatic collections (v1.9)', () => {
  beforeEach(() => h.reset());

  it('keeps only the last result: right and wrong swap collections', () => {
    expect(h.lastResult('a')).toBeUndefined();
    h.answered('a', false);
    expect(h.lastResult('a')).toBe('wrong');
    h.answered('a', true);
    expect(h.lastResult('a')).toBe('correct');
    h.answered('a', false);
    expect(h.lastResult('a')).toBe('wrong');
  });

  it('counts a question as recently played when it came up, answered or not', () => {
    h.asked('seen');
    h.answered('right', true);
    expect(h.recentlyPlayed('seen')).toBe(true);
    expect(h.recentlyPlayed('right')).toBe(true);
    expect(h.recentlyPlayed('never')).toBe(false);
    expect(h.lastResult('seen')).toBeUndefined();
  });

  it('forgets "recently played" after 10 more runs, but keeps the last result', () => {
    h.answered('old', false);
    for (let i = 0; i < RECENT_SESSIONS - 1; i++) h.startSession();
    expect(h.recentlyPlayed('old')).toBe(true); // still within the last 10 runs
    h.startSession();
    expect(h.recentlyPlayed('old')).toBe(false);
    expect(h.lastResult('old')).toBe('wrong');
    h.asked('old');
    expect(h.recentlyPlayed('old')).toBe(true);
  });
});
