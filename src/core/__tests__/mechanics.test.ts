import { describe, expect, it } from 'vitest';
import { applyAction } from '../engine/applyAction';
import { questionThreat } from '../engine/predators';
import { createGame } from '../level/parseLevel';
import { validateLevel } from '../level/validateLevel';
import { SHIELD_MS, THORN_STRUGGLES, type GameState, type LevelData } from '../types';
import { ctx, move, picture, start } from './helpers';

const tick = (s: GameState) => applyAction(s, { type: 'tick' }, ctx);
const elapse = (s: GameState, ms: number) => applyAction(s, { type: 'elapse', ms }, ctx);
const types = (r: { events: readonly { type: string }[] }) => r.events.map((e) => e.type);

describe('shields', () => {
  // l1 at (0,0); shield pickup at (1,0); stationary wolf at (3,0) blocks the corridor to the ark.
  const corridor = (): LevelData =>
    picture(['l..W.B', 'l#####'], { shields: [{ id: 'sh', at: { x: 1, y: 0 } }] });

  it('is picked up by walking onto it, and the pickup disappears', () => {
    const r = move(start(corridor()), 'p-l1', 'right');
    expect(types(r)).toEqual(['moved', 'shieldPicked']);
    expect(r.state.pieces['p-l1']!.shieldMs).toBe(SHIELD_MS);
    expect(r.state.shields).toEqual({});
  });

  it('lets an animal walk through a wolf once, then breaks', () => {
    let s = start(corridor());
    s = move(s, 'p-l1', 'right').state; // pickup
    s = move(s, 'p-l1', 'right').state;
    const r = move(s, 'p-l1', 'right'); // into the wolf
    expect(types(r)).toEqual(['moved', 'shieldBlocked']);
    expect(r.state.status).toBe('playing');
    expect(r.state.pieces['p-l1']).toMatchObject({ pos: { x: 3, y: 0 } });
    expect(r.state.pieces['p-l1']!.shieldMs).toBeUndefined();
    s = move(r.state, 'p-l1', 'right').state; // off the wolf, onwards
    expect(s.pieces['p-l1']!.pos).toEqual({ x: 4, y: 0 });
    const back = move(s, 'p-l1', 'left'); // no shield now
    expect(back.state.status).toBe('lost');
  });

  it('counts down in real time and expires after 8 seconds', () => {
    let s = move(start(corridor()), 'p-l1', 'right').state;
    s = elapse(s, 5000).state;
    expect(s.pieces['p-l1']!.shieldMs).toBe(SHIELD_MS - 5000);
    const r = elapse(s, 3000);
    expect(types(r)).toEqual(['shieldExpired']);
    expect(r.state.pieces['p-l1']!.shieldMs).toBeUndefined();
    s = move(r.state, 'p-l1', 'right').state;
    expect(move(s, 'p-l1', 'right').state.status).toBe('lost');
  });

  it('ignores elapsed time when nobody has a shield', () => {
    const s = start(corridor());
    expect(elapse(s, 1000).state).toBe(s);
  });

  it('also blocks a patrolling wolf that steps onto the animal', () => {
    const lvl = picture(['l...B', '.....', 'l....'], {
      shields: [{ id: 'sh', at: { x: 1, y: 0 } }],
      predators: [{ id: 'wolf', at: { x: 1, y: 2 }, route: [{ x: 1, y: 2 }, { x: 1, y: 1 }, { x: 1, y: 0 }] }],
    });
    let s = start(lvl);
    s = move(s, 'p-l1', 'right').state; // pickup at (1,0)
    s = tick(s).state; // wolf (1,1)
    const r = tick(s); // wolf (1,0): onto the shielded lion
    expect(types(r)).toEqual(['predatorMoved', 'shieldBlocked']);
    expect(r.state.status).toBe('playing');
  });

  it('a pair keeps the longer shield when two animals merge', () => {
    const lvl = picture(['l.l', '..B'], { shields: [{ id: 'sh', at: { x: 1, y: 0 } }] });
    let s = start(lvl);
    s = move(s, 'p-l1', 'right').state; // shield
    s = elapse(s, 2000).state;
    const r = move(s, 'p-l1', 'right'); // merge with l2
    expect(r.state.pieces['p-l1']).toMatchObject({ members: ['l1', 'l2'], shieldMs: SHIELD_MS - 2000 });
  });

  it('timers wait while a question is open, unless wolves keep moving in that level', () => {
    const base = picture(['lG.B', 'l...'], {
      gates: [{ id: 'g', at: { x: 1, y: 0 }, check: 'enter' }],
      shields: [{ id: 'sh', at: { x: 0, y: 1 } }],
    });
    const ask = (lvl: LevelData) => {
      let s = start(lvl);
      s = move(s, 'p-l2', 'right').state; // l2 off the pickup cell's neighbour
      s = move(s, 'p-l2', 'left').state; // l2 back onto (0,1): picks up the shield
      return move(s, 'p-l1', 'right').state; // question
    };
    const frozen = ask(base);
    expect(frozen.pending).not.toBeNull();
    expect(elapse(frozen, 1000).state).toBe(frozen);
    const live = ask({ ...base, patrolDuringQuestions: true });
    expect(elapse(live, 1000).state.pieces['p-l2']!.shieldMs).toBe(SHIELD_MS - 1000);
  });

  it('validator: a shield makes a stationary wolf passable; shields must sit on plain floor', () => {
    const blockedNoShield = picture(['l..W.B', 'l#####']);
    expect(validateLevel(blockedNoShield).errors.join()).toMatch(/cannot reach/);
    expect(validateLevel(corridor()).errors).toEqual([]);
    const bad = picture(['l..W.B', 'l#####'], { shields: [{ id: 'sh', at: { x: 5, y: 0 } }] });
    expect(validateLevel(bad).errors.join()).toMatch(/must be on a floor cell/);
  });
});

describe('thorn bushes', () => {
  const lvl = () => picture(['lT..B', 'l....']);

  it('trap an animal that walks in', () => {
    const r = move(start(lvl()), 'p-l1', 'right');
    expect(types(r)).toEqual(['moved', 'trapped']);
    expect(r.state.pieces['p-l1']).toMatchObject({ pos: { x: 1, y: 0 }, trapped: THORN_STRUGGLES });
  });

  it('take 4 inputs to escape; the freeing input does not move the animal; the next one does', () => {
    let s = move(start(lvl()), 'p-l1', 'right').state;
    const seen: string[] = [];
    for (const dir of ['right', 'up', 'left', 'down'] as const) {
      // Any direction counts, even into a wall or off the board.
      const r = move(s, 'p-l1', dir);
      seen.push(...types(r));
      s = r.state;
      expect(s.pieces['p-l1']!.pos).toEqual({ x: 1, y: 0 });
    }
    expect(seen).toEqual(['struggled', 'struggled', 'struggled', 'freed']);
    expect(s.pieces['p-l1']!.trapped).toBeUndefined();
    const r = move(s, 'p-l1', 'right');
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 2, y: 0 });
  });

  it('struggles count as moves', () => {
    let s = move(start(lvl()), 'p-l1', 'right').state;
    s = move(s, 'p-l1', 'up').state;
    expect(s.moveCount).toBe(2);
  });

  it('a trapped animal can still be caught by a wolf', () => {
    const l = picture(['lT..B', 'l....'], {
      predators: [{ id: 'wolf', at: { x: 3, y: 0 }, route: [{ x: 3, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 0 }] }],
    });
    let s = move(start(l), 'p-l1', 'right').state; // trapped at (1,0)
    s = tick(s).state;
    expect(tick(s).state.status).toBe('lost');
  });

  it('merging onto an animal in a bush traps the new pair', () => {
    const l = picture(['.T..B', '.l...', '.l...']);
    let s = start(l);
    s = move(s, 'p-l1', 'up').state; // l1 into the bush at (1,0)
    const r = move(s, 'p-l2', 'up'); // l2 to (1,1)
    s = move(r.state, 'p-l2', 'up').state; // merge in the bush
    expect(s.pieces['p-l2']).toMatchObject({ members: ['l2', 'l1'], trapped: THORN_STRUGGLES });
  });
});

describe('chasing wolves', () => {
  // Wolf at (4,2) waits; l1 walks along row 0. A wall at (4,1) blocks the column view.
  // Wolf at (4,2) waits; l2 at (0,2) shares its row with nothing in between.
  const field = (): LevelData => ({
    ...picture(['l......', '....#..', 'l......', '......B']),
    predators: [{ id: 'wolf', at: { x: 4, y: 2 }, pursue: true }],
  });

  it('wait until an animal lines up with them in clear sight', () => {
    const l: LevelData = {
      ...picture(['l......', '....#..', '.......', 'l.....B']),
      predators: [{ id: 'wolf', at: { x: 4, y: 2 }, pursue: true }],
    };
    let s = start(l);
    expect(s.predators.wolf!.pursuing).toBe(false);
    // Lion at (4,0) is in the wolf's column, but the wall at (4,1) blocks sight.
    for (let i = 0; i < 4; i++) s = move(s, 'p-l1', 'right').state;
    expect(s.predators.wolf!.pursuing).toBe(false);
    expect(tick(s).events).toEqual([]); // it doesn't move yet
    // l2 steps up into row 2: clear sight.
    const r = move(s, 'p-l2', 'up');
    expect(types(r)).toContain('predatorSpotted');
    expect(r.state.predators.wolf!.pursuing).toBe(true);
  });

  it('chase along the shortest path, one step per tick, and catch the animal', () => {
    let s = start(field()); // l2 at (0,2) is in the wolf's row: spotted at once
    expect(s.predators.wolf!.pursuing).toBe(true);
    const xs: number[] = [];
    for (let i = 0; i < 3; i++) {
      s = tick(s).state;
      xs.push(s.predators.wolf!.pos.x);
    }
    expect(xs).toEqual([3, 2, 1]);
    expect(tick(s).state.status).toBe('lost');
  });

  it('never step onto the ark', () => {
    const l: LevelData = {
      ...picture(['lB..', 'l...']),
      predators: [{ id: 'wolf', at: { x: 3, y: 0 }, pursue: true }],
    };
    let s = start(l); // l1 at (0,0) in the wolf's row, 5 steps round; the ark at (1,0) sits between
    expect(s.predators.wolf!.pursuing).toBe(true);
    for (let i = 0; i < 6 && s.status === 'playing'; i++) {
      s = tick(s).state;
      expect(s.predators.wolf!.pos).not.toEqual({ x: 1, y: 0 });
    }
  });

  it('only wake for animals within chasing range (v1.33)', () => {
    // l1 at (0,0) is in clear sight 6 steps away: too far. One step closer and it wakes.
    const wide: LevelData = { ...picture(['l......', '......B']), predators: [{ id: 'wolf', at: { x: 6, y: 0 }, pursue: true }] };
    let s = start(wide);
    expect(s.predators.wolf!.pursuing).toBe(false);
    const r = move(s, 'p-l1', 'right');
    expect(types(r)).toContain('predatorSpotted');
    s = r.state;
    expect(s.predators.wolf!.pursuing).toBe(true);
  });

  it('give up and sleep when no animal is left within range (v1.33)', () => {
    const l: LevelData = { ...picture(['l......', '......B']), predators: [{ id: 'wolf', at: { x: 4, y: 0 }, pursue: true }] };
    let s = start(l); // 4 steps away: chasing
    expect(s.predators.wolf!.pursuing).toBe(true);
    // Put the wolf and the lamb 7 steps apart by hand.
    s = { ...s, pieces: { ...s.pieces, 'p-l1': { ...s.pieces['p-l1']!, pos: { x: 0, y: 1 } } }, predators: { ...s.predators, wolf: { ...s.predators.wolf!, pos: { x: 6, y: 0 } } } };
    const r = tick(s); // (6,0) to (0,1) is 7 steps
    expect(types(r)).toContain('predatorGaveUp');
    expect(r.state.predators.wolf!.pursuing).toBe(false);
    expect(r.state.predators.wolf!.pos).toEqual({ x: 6, y: 0 });
    // Then it walks home to its den at (4,0), one step a tick, and stays there.
    let t = tick(r.state).state;
    expect(t.predators.wolf!.pos).toEqual({ x: 5, y: 0 });
    t = tick(tick(t).state).state;
    expect(t.predators.wolf!.pos).toEqual({ x: 4, y: 0 });
    expect(t.predators.wolf!.pursuing).toBe(false);
  });

  it('ignore animals on an arrival point or the ark (v1.33)', () => {
    const l: LevelData = {
      ...picture(['S...', '...B']),
      spawns: [{ id: 's', at: { x: 0, y: 0 }, queue: ['l1'] }],
      animals: [{ id: 'l1', species: 'lamb' }, { id: 'l2', species: 'lamb' }],
      initialPieces: [{ animal: 'l2', at: { x: 3, y: 1 } }],
      predators: [{ id: 'wolf', at: { x: 3, y: 0 }, pursue: true }],
    };
    let s = start(l); // l1 on the arrival point in the wolf's row, l2 on the ark under it
    expect(s.predators.wolf!.pursuing).toBe(false);
    s = move(s, 'p-l1', 'right').state; // off the arrival point: spotted
    expect(s.predators.wolf!.pursuing).toBe(true);
    s = move(s, 'p-l1', 'left').state; // back on it: the wolf gives up at its next step
    const r = tick(s);
    expect(types(r)).toContain('predatorGaveUp');
  });

  it('the hurry warning counts a chasing wolf by walking distance', () => {
    const l: LevelData = {
      ...picture(['l.G.B', '.....', 'l....']),
      gates: [{ id: 'g', at: { x: 2, y: 0 }, check: 'enter' }],
      predators: [{ id: 'wolf', at: { x: 4, y: 2 }, pursue: true }],
      patrolDuringQuestions: true,
    };
    let s = start(l); // l2 at (0,2) shares the wolf's row: chasing
    s = move(s, 'p-l1', 'right').state; // (1,0)
    s = move(s, 'p-l1', 'right').state; // question for the gate
    expect(s.pending).not.toBeNull();
    expect(questionThreat(s)).toEqual({ predatorId: 'wolf', steps: 5 }); // (4,2)→(1,0)
  });

  it('createGame spots at the start', () => {
    const { state, events } = createGame(field(), { difficulty: 'easy' });
    expect(events.map((e) => e.type)).toContain('predatorSpotted');
    expect(state.predators.wolf!.pursuing).toBe(true);
  });
});
