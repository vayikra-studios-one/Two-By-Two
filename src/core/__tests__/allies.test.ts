import { describe, expect, it } from 'vitest';
import { applyAction } from '../engine/applyAction';
import { ALLY_SPECIES, STRUGGLE_MS, STRUGGLE_PUSHES, type GameState } from '../types';
import { ctx, move, picture, start } from './helpers';

const push = (s: GameState) => applyAction(s, { type: 'push' }, ctx);
const elapse = (s: GameState, ms: number) => applyAction(s, { type: 'elapse', ms }, ctx);
const pushTimes = (s: GameState, n: number) => {
  for (let i = 0; i < n; i++) s = push(s).state;
  return s;
};

describe('predator allies: power struggle', () => {
  it('lions and tigers are the allies', () => {
    expect([...ALLY_SPECIES].sort()).toEqual(['lion', 'tiger']);
  });

  it('an ally walking into a wolf starts a struggle instead of being caught', () => {
    const r = move(start(picture(['tW.', '..B', 't..'])), 'p-t1', 'right');
    expect(r.state.status).toBe('playing');
    expect(r.state.pieces['p-t1']!.pos).toEqual({ x: 1, y: 0 }); // sharing the wolf's cell
    expect(r.state.fight).toMatchObject({ pieceId: 'p-t1', predatorId: 'w1', pushes: 0, needed: STRUGGLE_PUSHES.single, msLeft: STRUGGLE_MS });
    expect(r.events.some((e) => e.type === 'fightStarted')).toBe(true);
  });

  it('enough pushes in time drive the wolf off the board', () => {
    let s = move(start(picture(['tW.', '..B', 't..'])), 'p-t1', 'right').state;
    s = pushTimes(s, STRUGGLE_PUSHES.single - 1);
    s = elapse(s, STRUGGLE_MS - 100).state; // still in time
    const r = push(s);
    expect(r.events.map((e) => e.type)).toEqual(['pushed', 'fightWon']);
    expect(r.state.fight).toBeNull();
    expect(r.state.predators['w1']).toBeUndefined();
    expect(r.state.pieces['p-t1']).toBeDefined();
    // Play goes on.
    expect(move(r.state, 'p-t1', 'right').state.pieces['p-t1']!.pos).toEqual({ x: 2, y: 0 });
  });

  it('running out of time loses the struggle: the ally is caught', () => {
    let s = move(start(picture(['tW.', '..B', 't..'])), 'p-t1', 'right').state;
    s = pushTimes(s, STRUGGLE_PUSHES.single - 1);
    const r = elapse(s, STRUGGLE_MS);
    expect(r.state.status).toBe('lost');
    expect(r.state.fight).toBeNull();
    expect(r.events.map((e) => e.type)).toEqual(['eaten', 'lost']);
  });

  it('a pair needs fewer pushes', () => {
    let s = start(picture(['tt.', 'W.B']));
    s = move(s, 'p-t1', 'right').state; // merge
    s = move(s, 'p-t1', 'left').state;
    s = move(s, 'p-t1', 'down').state; // into the wolf
    expect(s.fight?.needed).toBe(STRUGGLE_PUSHES.pair);
    expect(pushTimes(s, STRUGGLE_PUSHES.pair).predators['w1']).toBeUndefined();
  });

  it('a patrolling wolf stepping onto an ally starts a struggle', () => {
    const level = picture(['t..B', '....'], {
      predators: [{ id: 'p', at: { x: 2, y: 0 }, route: [{ x: 2, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }] }],
    });
    let s = start(level);
    s = applyAction(s, { type: 'tick' }, ctx).state;
    s = applyAction(s, { type: 'tick' }, ctx).state;
    expect(s.fight?.predatorId).toBe('p');
    expect(s.status).toBe('playing');
  });

  it('during a struggle, moves, ticks and other actions do nothing', () => {
    const s = move(start(picture(['tW.', '..B', 't..'])), 'p-t1', 'right').state;
    expect(move(s, 'p-t2', 'right').state).toBe(s);
    expect(applyAction(s, { type: 'tick' }, ctx).state).toBe(s);
  });

  it('a shield still takes the hit first; non-allies are still caught', () => {
    expect(move(start(picture(['lW.', '..B', 'l..'])), 'p-l1', 'right').state.status).toBe('lost');
    const level = picture(['t.W', '..B', 't..'], { shields: [{ id: 's', at: { x: 1, y: 0 } }] });
    let s = move(start(level), 'p-t1', 'right').state; // picks up the shield
    s = move(s, 'p-t1', 'right').state;
    expect(s.fight).toBeNull();
    expect(s.pieces['p-t1']!.shieldMs).toBeUndefined(); // shield used up
  });

  it('a struggle that starts while a question is open closes the question', () => {
    const level = picture(['t.G.B', '.....', 't....'], {
      gates: [{ id: 'g', at: { x: 2, y: 0 }, check: 'enter' }],
      predators: [{ id: 'p', at: { x: 3, y: 1 }, route: [{ x: 3, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 0 }] }],
      patrolDuringQuestions: true,
    });
    let s = move(start(level), 'p-t1', 'right').state; // (1,0)
    s = move(s, 'p-t1', 'right').state; // question for the gate
    expect(s.pending).not.toBeNull();
    for (let i = 0; i < 3; i++) s = applyAction(s, { type: 'tick' }, ctx).state;
    expect(s.fight?.pieceId).toBe('p-t1');
    expect(s.pending).toBeNull();
  });
});
