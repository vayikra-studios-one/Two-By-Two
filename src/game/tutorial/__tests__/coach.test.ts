import { describe, expect, it } from 'vitest';
import { applyAction, createGame, type Direction, type GameState } from '../../../core';
import { ctx, picture } from '../../../core/__tests__/helpers';
import arrivals from '../../../data/levels/01-arrivals.json';
import type { LevelData } from '../../../core';
import {
  DESELECTED_MS,
  GO_LINGER_MS,
  MERGE_IDLE_MS,
  PAIR_IDLE_MS,
  PAIR_STALL_MS,
  START_IDLE_MS,
  TutorialCoach,
  firstGateOnPath,
  walkPath,
} from '../coach';

function setup() {
  let state = createGame(arrivals as unknown as LevelData, { difficulty: 'easy', seed: 1 }).state;
  const coach = new TutorialCoach(state);
  const move = (pieceId: string, dir: Direction, now: number) => {
    const r = applyAction(state, { type: 'move', pieceId, dir }, ctx);
    state = r.state;
    coach.onEvents(state, r.events, now);
    return r.events;
  };
  return { coach, move, get state(): GameState { return state; } };
}

describe('level 1 coach', () => {
  it('uses the v1.24 timings: 5 s for each hint, 2.5 s for "Go!" to linger', () => {
    expect([START_IDLE_MS, MERGE_IDLE_MS, PAIR_IDLE_MS, DESELECTED_MS, PAIR_STALL_MS, GO_LINGER_MS]).toEqual([5000, 5000, 5000, 5000, 3000, 2500]);
  });

  it('shows "Select, then move" on the left-most monkey after 5 s with no move, until something moves', () => {
    const t = setup();
    expect(t.coach.tick(t.state, null, START_IDLE_MS - 100)).toBeNull();
    const h = t.coach.tick(t.state, null, START_IDLE_MS);
    expect(h).toMatchObject({ kind: 'select-move', target: 'p-monkey1', at: { x: 1, y: 3 } });
    // Selecting alone doesn't stop it; moving does.
    expect(t.coach.tick(t.state, 'p-monkey1', START_IDLE_MS + 1000)?.kind).toBe('select-move');
    t.move('p-monkey1', 'right', START_IDLE_MS + 1500);
    expect(t.coach.tick(t.state, 'p-monkey1', START_IDLE_MS + 1600)).toBeNull();
  });

  it('asks again after 5 s with nothing selected', () => {
    const t = setup();
    t.move('p-monkey1', 'right', 1000);
    expect(t.coach.tick(t.state, null, 2000)).toBeNull();
    expect(t.coach.tick(t.state, null, 2000 + DESELECTED_MS - 100)).toBeNull();
    expect(t.coach.tick(t.state, null, 2000 + DESELECTED_MS)?.kind).toBe('select-move');
  });

  it('shows "Merge" from a selected monkey to the other after 5 s without a pair', () => {
    const t = setup();
    t.move('p-monkey1', 'right', 1000); // monkey1 now at (2,3)
    expect(t.coach.tick(t.state, 'p-monkey1', 1000 + MERGE_IDLE_MS - 100)).toBeNull();
    const h = t.coach.tick(t.state, 'p-monkey1', 1000 + MERGE_IDLE_MS);
    expect(h).toMatchObject({ kind: 'merge', from: { x: 2, y: 3 }, to: { x: 5, y: 5 } });
    // v1.56 (testing build, which the tests run as): the line walks the squares.
    if (h?.kind !== 'merge') return;
    expect(h.path).toEqual(walkPath(t.state, { x: 2, y: 3 }, { x: 5, y: 5 }));
  });

  it('for a giraffe whose match is still waiting, asks to move whatever stands on the arrival square', () => {
    const t = setup();
    // giraffe1 arrived at the top (3,0); giraffe2 waits behind it.
    t.move('p-monkey1', 'right', 1000);
    const at = 1000 + MERGE_IDLE_MS;
    const h = t.coach.tick(t.state, 'p-giraffe1', at);
    expect(h).toMatchObject({ kind: 'select-move', target: 'p-giraffe1', at: { x: 3, y: 0 }, dir: 'down' });
    t.move('p-giraffe1', 'down', at + 500); // giraffe2 arrives
    expect(t.coach.tick(t.state, 'p-giraffe1', at + 600)).toMatchObject({ kind: 'merge', from: { x: 3, y: 1 }, to: { x: 3, y: 0 } });
  });

  it('shows "Go!" 5 s after a pair forms and then 3 s of nothing; it lingers 2.5 s after the pair moves closer', () => {
    const t = setup();
    // Bring giraffe1 down, giraffe2 joins it: a pair at (3,1).
    t.move('p-giraffe1', 'down', 1000);
    t.move('p-giraffe2', 'down', 2000);
    const pair = Object.values(t.state.pieces).find((p) => p.members.length === 2)!.id;
    const ready = 2000 + PAIR_IDLE_MS;
    expect(t.coach.tick(t.state, pair, ready - 100)).toBeNull();
    expect(t.coach.tick(t.state, pair, ready)).toBeNull(); // the 5 s are up; now the 3 s stall
    expect(t.coach.tick(t.state, pair, ready + PAIR_STALL_MS - 100)).toBeNull();
    const shown = ready + PAIR_STALL_MS;
    expect(t.coach.tick(t.state, pair, shown)).toEqual({ kind: 'go', ark: { x: 3, y: 6 } });
    t.move(pair, 'down', shown + 500); // doing what it asks
    expect(t.coach.tick(t.state, pair, shown + 600)?.kind).toBe('go'); // still lingering
    expect(t.coach.tick(t.state, pair, shown + 500 + GO_LINGER_MS - 10)?.kind).toBe('go');
    expect(t.coach.tick(t.state, pair, shown + 500 + GO_LINGER_MS)).toBeNull();
  });

  it('lingers after a pair boards, too', () => {
    const t = setup();
    t.move('p-giraffe1', 'down', 1000);
    t.move('p-giraffe2', 'down', 2000);
    const pair = Object.values(t.state.pieces).find((p) => p.members.length === 2)!.id;
    t.coach.tick(t.state, pair, 2000 + PAIR_IDLE_MS);
    const shown = 2000 + PAIR_IDLE_MS + PAIR_STALL_MS;
    expect(t.coach.tick(t.state, pair, shown)?.kind).toBe('go');
    // Walk it in with no pauses long enough to matter: each step is progress.
    for (let i = 0; i < 5; i++) t.move(pair, 'down', shown + 100 * (i + 1));
    expect(t.state.pieces[pair]).toBeUndefined(); // aboard
    expect(t.coach.tick(t.state, null, shown + 600)?.kind).toBe('go');
    expect(t.coach.tick(t.state, null, shown + 500 + GO_LINGER_MS)).toBeNull();
  });

  it('after the 5 s, a move that brings no pair closer shows "Go!" at once', () => {
    const t = setup();
    t.move('p-giraffe1', 'down', 1000);
    t.move('p-giraffe2', 'down', 2000);
    t.coach.tick(t.state, null, 2000 + PAIR_IDLE_MS + 100); // 5 s since the pair
    t.move('p-monkey1', 'right', 2000 + PAIR_IDLE_MS + 500);
    expect(t.coach.tick(t.state, 'p-monkey1', 2000 + PAIR_IDLE_MS + 600)?.kind).toBe('go');
  });
});

import gate from '../../../data/levels/02-the-gate.json';
import heart from '../../../data/levels/03-heart.json';
import ararat from '../../../data/levels/04-ararat.json';

describe('the coach in levels 2 to 4 (v1.28)', () => {
  for (const [name, data] of [['The Question Gate', gate], ['A Heart for Every Kind', heart], ['Mount Ararat', ararat]] as const) {
    it(`${name}: uses the coach instead of an intro, and its first hint is a move that works`, () => {
      const level = data as unknown as LevelData;
      expect(level.tutorial).toBe('basics');
      expect(level.intro).toBeUndefined();
      let state = createGame(level, { difficulty: 'easy', seed: 1 }).state;
      const coach = new TutorialCoach(state);
      expect(coach.tick(state, null, START_IDLE_MS - 1)).toBeNull();
      const h = coach.tick(state, null, START_IDLE_MS);
      expect(h?.kind).toBe('select-move');
      if (h?.kind !== 'select-move') return;
      // Doing what the hand shows moves the animal (or asks a gate's question).
      const r = applyAction(state, { type: 'move', pieceId: h.target, dir: h.dir }, ctx);
      expect(r.events.some((e) => e.type === 'moved' || e.type === 'questionAsked')).toBe(true);
      state = r.state;
    });
  }
});

describe('a question gate on the way to the match (v1.35)', () => {
  it('points "Go!" at the gate instead of drawing the merge line, then merges once through', () => {
    // Two lambs either side of a wall, with a gate in it.
    const pic = picture(['#####', '#l#l#', '#.G.#', '#.#.#', '#.B.#', '#####'], { gates: [{ id: 'g', at: { x: 2, y: 2 }, check: 'enter' }] });
    let state = createGame(pic, { difficulty: 'easy', seed: 1 }).state;
    expect(firstGateOnPath(state, { x: 1, y: 1 }, { x: 3, y: 1 })).toEqual({ x: 2, y: 2 });
    const coach = new TutorialCoach(state);
    const sel = Object.values(state.pieces).find((p) => p.pos.x === 1)!;
    state = applyAction(state, { type: 'move', pieceId: sel.id, dir: 'down' }, ctx).state; // (1,2)
    coach.onEvents(state, [{ type: 'moved', pieceId: sel.id, from: { x: 1, y: 1 }, to: { x: 1, y: 2 } }] as never, 100);
    const h = coach.tick(state, sel.id, 100 + MERGE_IDLE_MS + 10);
    expect(h).toEqual({ kind: 'go', ark: { x: 2, y: 2 } });
  });
});


describe('the merge line walks the squares (v1.56, testing build)', () => {
  const pic = picture(['#######', '#l....#', '####..#', '#l....#', '#B#####', '#######']);
  const state = createGame(pic, { difficulty: 'easy', seed: 1 }).state;

  it('goes round walls one orthogonal step at a time, by the shortest way with the fewest turns', () => {
    const path = walkPath(state, { x: 1, y: 1 }, { x: 1, y: 3 });
    expect(path[0]).toEqual({ x: 1, y: 1 });
    expect(path[path.length - 1]).toEqual({ x: 1, y: 3 });
    for (let i = 1; i < path.length; i++) expect(Math.abs(path[i]!.x - path[i - 1]!.x) + Math.abs(path[i]!.y - path[i - 1]!.y)).toBe(1);
    expect(path.length - 1).toBe(8); // 3 across, 2 down, 3 back
    const turns = path.slice(2).filter((c, i) => c.x - path[i + 1]!.x !== path[i + 1]!.x - path[i]!.x).length;
    expect(turns).toBe(2);
  });

  it('falls back to an L when there is no way through', () => {
    const shut = createGame(picture(['#####', '#l#l#', '#B###', '#####']), { difficulty: 'easy', seed: 1 }).state;
    expect(walkPath(shut, { x: 1, y: 1 }, { x: 3, y: 1 })).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }]);
  });
});
