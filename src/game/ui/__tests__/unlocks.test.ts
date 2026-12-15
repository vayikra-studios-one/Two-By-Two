import { describe, expect, it } from 'vitest';
import type { Question } from '../../../core';
import { lockedByCloseness, newlyUnlocked, unlockedSet, unlockProgress } from '../unlocks';

const q = (id: string, difficulty: Question['difficulty']): Question => ({
  id, difficulty, prompt: id, choices: ['a', 'b', 'c', 'd'], correctIndex: 0, source: 'Genesis 1:1',
});
// Every third question is hard.
const bank = [...Array(600)].map((_, i) => q(`q${i}`, i % 3 === 0 ? 'hard' : 'easy'));
const revealedFirst = (n: number) => (id: string) => Number(id.slice(1)) < n;

describe('unlock progress for the win card and notifications (v1.18)', () => {
  it('counts towards each difficulty, capped at what is needed', () => {
    expect(unlockProgress('expert', bank, revealedFirst(60))).toEqual({ have: 60, need: 100 });
    expect(unlockProgress('scholar', bank, revealedFirst(60))).toEqual({ have: 20, need: 100 });
    expect(unlockProgress('expert', bank, revealedFirst(500))).toEqual({ have: 100, need: 100 });
    expect(unlockProgress('easy', bank, revealedFirst(60))).toBeNull();
  });

  it('orders the locked difficulties by how few questions they still need', () => {
    expect(lockedByCloseness(bank, revealedFirst(60))).toEqual(['expert', 'scholar', 'custom']); // 40, 80, 190 to go
    expect(lockedByCloseness(bank, revealedFirst(120))).toEqual(['scholar', 'custom']); // 60 hard, 130 to go
    expect(lockedByCloseness(bank, revealedFirst(600))).toEqual([]);
  });

  it('spots a difficulty that has just unlocked', () => {
    const before = unlockedSet(bank, revealedFirst(99));
    expect(before.has('expert')).toBe(false);
    expect(newlyUnlocked(before, bank, revealedFirst(100))).toEqual(['expert']);
    expect(newlyUnlocked(unlockedSet(bank, revealedFirst(100)), bank, revealedFirst(101))).toEqual([]);
  });
});
