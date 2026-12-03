import { beforeEach, describe, expect, it } from 'vitest';
import type { Question } from '../../../core';
import { library } from '../library';
import { matchesSearch, searchWords } from '../logSearch';
import { unlockStatus } from '../unlocks';

const q = (id: string, difficulty: Question['difficulty'], prompt = id, source = 'Genesis 1:1'): Question => ({
  id, difficulty, prompt, choices: ['Light', 'Water', 'Dust', 'Stars'], correctIndex: 0, source,
});

describe('question log search (v1.4)', () => {
  it('splits into words, ignoring case and punctuation', () => {
    expect(searchWords('  Noah, ARK?  noah ')).toEqual(['noah', 'ark']);
    expect(searchWords('')).toEqual([]);
  });
  it('matches questions containing any of the words; hidden questions never match', () => {
    const a = q('a', 'easy', 'Who built the ark?');
    const b = q('b', 'easy', 'What did God make first?', 'Genesis 1:3');
    expect(matchesSearch(a, searchWords('ark raven'), true)).toBe(true);
    expect(matchesSearch(b, searchWords('ark raven'), true)).toBe(false);
    expect(matchesSearch(b, searchWords('light'), true)).toBe(true); // an answer
    expect(matchesSearch(b, searchWords('1:3'), true)).toBe(true); // the verse
    expect(matchesSearch(a, searchWords('ark'), false)).toBe(false);
    expect(matchesSearch(a, [], false)).toBe(true);
  });
});

describe('difficulty unlocks (v1.4)', () => {
  const bank = [...Array(300)].map((_, i) => q(`q${i}`, i % 3 === 0 ? 'hard' : 'easy'));
  const revealedFirst = (n: number) => (id: string) => Number(id.slice(1)) < n;
  it('Expert needs 100 questions, Custom 250', () => {
    expect(unlockStatus('expert', bank, revealedFirst(88))).toEqual({ unlocked: false, remaining: 12, message: 'Discover 12 more questions' });
    expect(unlockStatus('expert', bank, revealedFirst(100)).unlocked).toBe(true);
    expect(unlockStatus('custom', bank, revealedFirst(249)).message).toBe('Discover 1 more question');
    expect(unlockStatus('custom', bank, revealedFirst(250)).unlocked).toBe(true);
  });
  it('Scholar needs 100 hard questions', () => {
    // the first 150 include 50 hard ones
    expect(unlockStatus('scholar', bank, revealedFirst(150)).message).toBe('Discover 50 more hard questions');
    expect(unlockStatus('scholar', bank, revealedFirst(300)).unlocked).toBe(true);
  });
  it('Easy to Hard are always open', () => {
    expect(unlockStatus('hard', bank, () => false).unlocked).toBe(true);
  });
});

describe('favourites and collections (v1.4)', () => {
  beforeEach(() => library._reset());
  it('toggles favourites', () => {
    library.toggleFavourite('q1');
    expect(library.isFavourite('q1')).toBe(true);
    library.toggleFavourite('q1');
    expect(library.isFavourite('q1')).toBe(false);
  });
  it('creates, fills, renames and removes collections', () => {
    const c = library.create('  Flood   stories ');
    expect(c.name).toBe('Flood stories');
    library.toggle(c.id, 'q1');
    library.toggle(c.id, 'q2');
    library.toggle(c.id, 'q1');
    expect(library.get(c.id)!.ids).toEqual(['q2']);
    library.rename(c.id, 'Noah');
    expect(library.get(c.id)!.name).toBe('Noah');
    const d = library.create('');
    expect(d.name).toBe('Collection 2');
    expect(d.id).not.toBe(c.id);
    library.remove(c.id);
    expect(library.collections().map((x) => x.id)).toEqual([d.id]);
  });
});
