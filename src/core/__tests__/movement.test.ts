import { describe, expect, it } from 'vitest';
import { pieceAt } from '../board';
import { move, picture, start } from './helpers';

describe('movement', () => {
  const level = picture([
    '#####',
    '#l..#',
    '#.#.#',
    '#..l#',
    '##B##',
  ]);

  it('moves one orthogonal cell', () => {
    const r = move(start(level), 'p-l1', 'right');
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 2, y: 1 });
    expect(r.events[0]).toEqual({ type: 'moved', pieceId: 'p-l1', from: { x: 1, y: 1 }, to: { x: 2, y: 1 } });
    expect(pieceAt(r.state, { x: 1, y: 1 })).toBeUndefined();
  });

  it('blocks walls', () => {
    const s0 = start(level);
    const r = move(s0, 'p-l1', 'up');
    expect(r.events).toEqual([{ type: 'blocked', pieceId: 'p-l1', reason: 'impassable' }]);
    expect(r.state).toBe(s0); // blocked moves return the same state object
  });

  it('blocks interior walls', () => {
    let s = start(level);
    s = move(s, 'p-l1', 'down').state; // (1,2)
    const r = move(s, 'p-l1', 'right'); // (2,2) is '#'
    expect(r.events[0]).toMatchObject({ type: 'blocked', reason: 'impassable' });
  });

  it('blocks leaving the grid', () => {
    const edge = picture(['l.', '.l', 'B.']);
    const r = move(start(edge), 'p-l1', 'up');
    expect(r.events[0]).toMatchObject({ type: 'blocked', reason: 'outOfBounds' });
    const r2 = move(start(edge), 'p-l1', 'left');
    expect(r2.events[0]).toMatchObject({ type: 'blocked', reason: 'outOfBounds' });
  });

  it('treats void cells inside the bounding box as impassable (hole in an O)', () => {
    const o = picture([
      'l...',
      '.  .',
      '...l',
      'B...',
    ]);
    const r = move(start(o), 'p-l1', 'down');
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 0, y: 1 });
    const r2 = move(r.state, 'p-l1', 'right'); // (1,1) is void
    expect(r2.events[0]).toMatchObject({ type: 'blocked', reason: 'impassable' });
  });

  it('rejects unknown pieces', () => {
    const r = move(start(level), 'nope', 'up');
    expect(r.events[0]).toMatchObject({ type: 'blocked', reason: 'noSuchPiece' });
  });

  it('does not mutate the previous state', () => {
    const s = start(level);
    const snapshot = JSON.stringify(s);
    move(s, 'p-l1', 'right');
    expect(JSON.stringify(s)).toBe(snapshot);
  });

  it('counts committed moves only', () => {
    let s = start(level);
    s = move(s, 'p-l1', 'up').state; // blocked
    expect(s.moveCount).toBe(0);
    s = move(s, 'p-l1', 'right').state;
    expect(s.moveCount).toBe(1);
  });
});
