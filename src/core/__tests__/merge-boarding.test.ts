import { describe, expect, it } from 'vitest';
import { move, picture, start } from './helpers';

describe('merging', () => {
  it('merges matching singles into one pair at the target cell', () => {
    const s = start(picture(['ll', 'B.']));
    const r = move(s, 'p-l1', 'right');
    expect(Object.keys(r.state.pieces)).toEqual(['p-l1']);
    expect(r.state.pieces['p-l1']).toEqual({ id: 'p-l1', pos: { x: 1, y: 0 }, members: ['l1', 'l2'] });
    expect(r.events.map((e) => e.type)).toEqual(['moved', 'merged']);
  });

  it('blocks different species', () => {
    const s = start(picture(['ls', 'B.', 'ls']));
    const r = move(s, 'p-l1', 'right');
    expect(r.events[0]).toMatchObject({ type: 'blocked', reason: 'speciesMismatch' });
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 0, y: 0 });
  });

  it('a pair is moved as one piece', () => {
    let s = start(picture(['ll.', '...', 'B..']));
    s = move(s, 'p-l1', 'right').state;
    s = move(s, 'p-l1', 'down').state;
    expect(s.pieces['p-l1']).toMatchObject({ pos: { x: 1, y: 1 }, members: ['l1', 'l2'] });
  });

  it('blocks a third animal joining a pair, and a pair moving onto a single', () => {
    let s = start(picture(['lll.', '....', 'B...', 'l...']));
    s = move(s, 'p-l1', 'right').state; // l1+l2 at (1,0)
    const r = move(s, 'p-l3', 'left');
    expect(r.events[0]).toMatchObject({ type: 'blocked', reason: 'pairFull' });
    const r2 = move(s, 'p-l1', 'right');
    expect(r2.events[0]).toMatchObject({ type: 'blocked', reason: 'pairFull' });
  });

  it('blocks a pair moving onto a pair', () => {
    let s = start(picture(['ll.', '...', 'ss.', 'B..']));
    s = move(s, 'p-l1', 'right').state; // lions (1,0)
    s = move(s, 'p-s1', 'right').state; // sheep (1,2)
    s = move(s, 'p-l1', 'down').state; // lions (1,1)
    const r = move(s, 'p-l1', 'down');
    expect(r.events[0]).toMatchObject({ type: 'blocked', reason: 'pairFull' });
  });
});

describe('boarding', () => {
  it('a pair entering a boarding cell boards and leaves play', () => {
    let s = start(picture(['ll', '.B', 'ss', '..']));
    s = move(s, 'p-l1', 'right').state;
    const r = move(s, 'p-l1', 'down');
    expect(r.state.pieces['p-l1']).toBeUndefined();
    expect(r.state.animalStatus).toMatchObject({ l1: 'boarded', l2: 'boarded' });
    expect(r.events.map((e) => e.type)).toEqual(['moved', 'boarded']);
  });

  it('a single on a boarding cell does not board and can leave again', () => {
    let s = start(picture(['l.', 'B.', '.l']));
    s = move(s, 'p-l1', 'down').state;
    expect(s.pieces['p-l1']!.pos).toEqual({ x: 0, y: 1 });
    expect(s.animalStatus.l1).toBe('active');
    s = move(s, 'p-l1', 'right').state;
    expect(s.pieces['p-l1']!.pos).toEqual({ x: 1, y: 1 });
  });

  it('a merge on a boarding cell boards immediately', () => {
    let s = start(picture(['l..', 'B..', '.l.']));
    s = move(s, 'p-l1', 'down').state; // l1 waits on the ramp
    s = move(s, 'p-l2', 'left').state; // (0,2)
    const r = move(s, 'p-l2', 'up');
    expect(r.events.map((e) => e.type)).toEqual(['moved', 'merged', 'boarded', 'won']);
    expect(r.state.status).toBe('won');
  });

  it('the boarding cell is free for the next pair', () => {
    let s = start(picture(['ll', '.B', 'ss']));
    s = move(s, 'p-l1', 'right').state;
    s = move(s, 'p-l1', 'down').state; // lions board
    s = move(s, 'p-s1', 'right').state; // sheep merge at (1,2)
    const r = move(s, 'p-s1', 'up');
    expect(r.events.map((e) => e.type)).toContain('boarded');
  });
});

describe('winning', () => {
  it('wins only when every required animal has boarded', () => {
    let s = start(picture(['ll', '.B', 'ss']));
    s = move(s, 'p-l1', 'right').state;
    s = move(s, 'p-l1', 'down').state;
    expect(s.status).toBe('playing');
    s = move(s, 'p-s1', 'right').state;
    const r = move(s, 'p-s1', 'up');
    expect(r.state.status).toBe('won');
    expect(r.events.at(-1)).toEqual({ type: 'won' });
  });

  it('ignores non-required species', () => {
    let s = start(picture(['ll', '.B', 's.'], { requiredSpecies: ['lamb'] }));
    s = move(s, 'p-l1', 'right').state;
    const r = move(s, 'p-l1', 'down');
    expect(r.state.status).toBe('won');
  });

  it('accepts no moves after the level is won', () => {
    let s = start(picture(['ll', '.B', 's.'], { requiredSpecies: ['lamb'] }));
    s = move(s, 'p-l1', 'right').state;
    s = move(s, 'p-l1', 'down').state;
    const r = move(s, 'p-s1', 'right');
    expect(r.events[0]).toMatchObject({ type: 'blocked', reason: 'levelOver' });
  });
});
