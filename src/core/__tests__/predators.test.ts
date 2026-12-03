import { describe, expect, it } from 'vitest';
import { applyAction } from '../engine/applyAction';
import { nextPatrolStep, patrolStepsTo, questionThreat } from '../engine/predators';
import { createGame } from '../level/parseLevel';
import { validateLevel } from '../level/validateLevel';
import type { GameState, LevelData, Predator } from '../types';
import { answerCorrectly, ctx, move, picture, start } from './helpers';

const tick = (s: GameState) => applyAction(s, { type: 'tick' }, ctx);

/** Corridor with a wolf patrolling x=1..3 on row 1. */
function patrol(map: string[] = ['l....', '.....', 'l...B']): LevelData {
  return picture(map, {
    predators: [{ id: 'wolf', at: { x: 1, y: 1 }, route: [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 3, y: 1 }] }],
  });
}

describe('stationary predator', () => {
  const level = picture(['lW.', '...', 'l.B']);

  it('an animal moved into it is eaten and the level is lost', () => {
    const r = move(start(level), 'p-l1', 'right');
    expect(r.events.map((e) => e.type)).toEqual(['moved', 'eaten', 'lost']);
    expect(r.events[1]).toMatchObject({ pieceId: 'p-l1', animals: ['l1'], predatorId: 'w1', at: { x: 1, y: 0 } });
    expect(r.state.status).toBe('lost');
    expect(r.state.pieces['p-l1']).toBeUndefined();
    expect(r.state.animalStatus.l1).toBe('eaten');
    expect(r.state.predators.w1!.pos).toEqual({ x: 1, y: 0 });
  });

  it('a pair is eaten whole', () => {
    let s = start(picture(['l..', 'lW.', '..B']));
    s = move(s, 'p-l1', 'down').state;
    const r = move(s, 'p-l1', 'right');
    expect(r.events[1]).toMatchObject({ type: 'eaten', animals: ['l1', 'l2'] });
    expect(r.state.status).toBe('lost');
  });

  it('never moves on a tick', () => {
    const s = start(level);
    const r = tick(s);
    expect(r.events).toEqual([]);
    expect(r.state.predators.w1!.pos).toEqual({ x: 1, y: 0 });
  });

  it('no actions are accepted after the level is lost', () => {
    const lost = move(start(level), 'p-l1', 'right').state;
    expect(move(lost, 'p-l2', 'up').events[0]).toMatchObject({ type: 'blocked', reason: 'levelOver' });
    expect(tick(lost).events).toEqual([]);
  });

  it('a move into a predator on a gate does not ask a question first', () => {
    const lvl: LevelData = {
      ...picture(['lW.', '...', 'l.B']),
      map: ['.G.', '...', '..B'],
      gates: [{ id: 'g', at: { x: 1, y: 0 }, check: 'enter' }],
    };
    const r = move(start(lvl), 'p-l1', 'right');
    expect(r.state.pending).toBeNull();
    expect(r.state.status).toBe('lost');
  });

  it('restarting rebuilds the level in its default state', () => {
    const lost = move(start(level), 'p-l1', 'right').state;
    expect(lost.status).toBe('lost');
    const fresh = start(level);
    expect(fresh.status).toBe('playing');
    expect(fresh.pieces['p-l1']!.pos).toEqual({ x: 0, y: 0 });
  });

  it('blocks a spawn point it stands on', () => {
    const lvl: LevelData = {
      id: 't', name: 't',
      map: ['S..', '...', '..B'],
      spawns: [{ id: 'a', at: { x: 0, y: 0 }, queue: ['l1', 'l2'] }],
      animals: [{ id: 'l1', species: 'lamb' }, { id: 'l2', species: 'lamb' }],
      predators: [{ id: 'w', at: { x: 0, y: 0 } }],
    };
    const { state, events } = createGame(lvl, { difficulty: 'easy' });
    expect(events).toEqual([]);
    expect(state.spawnQueues.a).toEqual(['l1', 'l2']);
  });
});

describe('patrolling predator', () => {
  it('walks its route one cell per tick, back and forth', () => {
    let s = start(patrol());
    const xs: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = tick(s);
      expect(r.events[0]).toMatchObject({ type: 'predatorMoved', predatorId: 'wolf' });
      s = r.state;
      xs.push(s.predators.wolf!.pos.x);
    }
    expect(xs).toEqual([2, 3, 2, 1, 2, 3]);
  });

  it('eats an animal it steps onto', () => {
    let s = start(patrol());
    s = move(s, 'p-l1', 'right').state; // (1,0)
    s = move(s, 'p-l1', 'right').state; // (2,0)
    s = move(s, 'p-l1', 'down').state; // (2,1), wolf at (1,1)
    expect(s.status).toBe('playing');
    const r = tick(s);
    expect(r.events.map((e) => e.type)).toEqual(['predatorMoved', 'eaten', 'lost']);
    expect(r.state.status).toBe('lost');
  });

  it('an animal can wait beside the route and cross behind the predator', () => {
    let s = start(patrol());
    s = move(s, 'p-l1', 'right').state;
    s = move(s, 'p-l1', 'right').state; // (2,0), above the route
    s = tick(s).state; // wolf (2,1)
    s = tick(s).state; // wolf (3,1)
    s = move(s, 'p-l1', 'down').state; // (2,1) behind the wolf
    s = move(s, 'p-l1', 'down').state; // (2,2)
    expect(s.status).toBe('playing');
    s = tick(s).state; // wolf back to (2,1): animal already gone
    expect(s.status).toBe('playing');
  });

  it('freezes while a question is pending', () => {
    const lvl = patrol(['lG...', '.....', 'l...B']);
    const withGate: LevelData = { ...lvl, gates: [{ id: 'g', at: { x: 1, y: 0 }, check: 'enter' }] };
    const asked = move(start(withGate), 'p-l1', 'right').state;
    expect(asked.pending).not.toBeNull();
    const r = tick(asked);
    expect(r.events).toEqual([]);
    expect(r.state).toBe(asked);
    expect(answerCorrectly(asked).state.pending).toBeNull();
  });

  it('walks through a question gate without being asked anything', () => {
    const lvl: LevelData = {
      ...patrol(),
      map: ['.....', '.G...', '....B'],
      gates: [{ id: 'g', at: { x: 1, y: 1 }, check: 'both' }],
      initialPieces: [
        { animal: 'l1', at: { x: 0, y: 0 } },
        { animal: 'l2', at: { x: 0, y: 2 } },
      ],
    };
    expect(validateLevel(lvl).errors).toEqual([]);
    let s = start(lvl); // wolf starts on the gate at (1,1)
    for (const x of [2, 3, 2, 1, 2]) {
      const r = tick(s);
      expect(r.state.pending).toBeNull();
      expect(r.events.map((e) => e.type)).toEqual(['predatorMoved']);
      s = r.state;
      expect(s.predators.wolf!.pos.x).toBe(x);
    }
  });

  it('keeps moving during a question when the level allows it, and catches the waiting animal', () => {
    // l1 waits at (1,0) to enter the gate at (2,0); the wolf climbs column x=1 towards it.
    const base = picture(['l.G.B', '.....', 'l....'], {
      gates: [{ id: 'g', at: { x: 2, y: 0 }, check: 'enter' }],
      predators: [{ id: 'wolf', at: { x: 1, y: 2 }, route: [{ x: 1, y: 2 }, { x: 1, y: 1 }, { x: 1, y: 0 }] }],
    });
    const ask = (lvl: LevelData) => {
      let s = start(lvl);
      s = move(s, 'p-l1', 'right').state; // (1,0)
      s = move(s, 'p-l1', 'right').state; // gate question
      expect(s.pending).not.toBeNull();
      return s;
    };

    // Default: the patrol freezes while the question is open.
    const frozen = ask(base);
    expect(tick(frozen).state).toBe(frozen);

    // patrolDuringQuestions: the wolf keeps coming.
    let s = ask({ ...base, patrolDuringQuestions: true });
    s = tick(s).state; // wolf (1,1)
    expect(s.pending).not.toBeNull();
    const r = tick(s); // wolf (1,0): catches l1
    expect(r.events.map((e) => e.type)).toEqual(['predatorMoved', 'eaten', 'lost']);
    expect(r.state.status).toBe('lost');
    expect(r.state.pending).toBeNull();
  });

  it('a one-cell route behaves as stationary', () => {
    const p: Predator = { id: 'p', pos: { x: 0, y: 0 }, route: [{ x: 0, y: 0 }], routeIndex: 0, heading: 1, pursue: false, pursuing: false };
    expect(nextPatrolStep(p)).toEqual({ routeIndex: 0, heading: 1 });
  });
});

describe('predator validation', () => {
  it('accepts a valid patrol', () => {
    expect(validateLevel(patrol()).errors).toEqual([]);
  });

  it('rejects routes that jump, leave the board, or do not start at the predator', () => {
    const bad = (route: { x: number; y: number }[]) =>
      validateLevel(picture(['l....', '.....', 'l...B'], { predators: [{ id: 'w', at: { x: 1, y: 1 }, route }] })).errors.join();
    expect(bad([{ x: 1, y: 1 }, { x: 3, y: 1 }])).toMatch(/jumps/);
    expect(bad([{ x: 2, y: 1 }, { x: 3, y: 1 }])).toMatch(/must start/);
    expect(bad([{ x: 1, y: 1 }, { x: 1, y: 2 }, { x: 1, y: 3 }])).toMatch(/impassable/);
  });

  it('rejects a predator on a boarding cell or on an animal', () => {
    expect(validateLevel(picture(['ll.', '..B'], { predators: [{ id: 'w', at: { x: 2, y: 1 } }] })).errors.join()).toMatch(/boarding/);
    expect(validateLevel(picture(['ll.', '..B'], { predators: [{ id: 'w', at: { x: 0, y: 0 } }] })).errors.join()).toMatch(/starts on an animal/);
  });

  it('treats a stationary predator as a wall when checking that animals can reach the ark', () => {
    expect(validateLevel(picture(['l.W.B', 'l####'])).errors.join()).toMatch(/cannot reach/);
  });
});

describe('question threat (hurry warning)', () => {
  // l1 waits at (1,0) for the gate at (2,0). The wolf's zone is column x=1, rows 0..3.
  const level = (extra: Partial<LevelData> = {}): LevelData =>
    picture(['l.G.B', '.....', '.....', 'l....'], {
      patrolDuringQuestions: true,
      gates: [{ id: 'g', at: { x: 2, y: 0 }, check: 'enter' }],
      predators: [
        { id: 'wolf', at: { x: 1, y: 3 }, route: [{ x: 1, y: 3 }, { x: 1, y: 2 }, { x: 1, y: 1 }, { x: 1, y: 0 }] },
      ],
      ...extra,
    });
  const ask = (lvl: LevelData) => {
    let s = start(lvl);
    s = move(s, 'p-l1', 'right').state; // (1,0): inside the zone
    return move(s, 'p-l1', 'right').state; // question
  };

  it('counts the patrol steps until the wolf reaches the waiting animal, live', () => {
    let s = ask(level());
    expect(questionThreat(s)).toEqual({ predatorId: 'wolf', steps: 3 });
    s = tick(s).state;
    expect(questionThreat(s)).toEqual({ predatorId: 'wolf', steps: 2 });
  });

  it('follows the patrol direction: a wolf walking away must turn back first', () => {
    const wolf: Predator = {
      id: 'w',
      pos: { x: 2, y: 0 },
      route: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }],
      routeIndex: 2,
      heading: 1,
      pursue: false,
      pursuing: false,
    };
    expect(patrolStepsTo(wolf, { x: 1, y: 0 })).toBe(3); // 3, then back 2, then 1
    expect(patrolStepsTo({ ...wolf, heading: -1 }, { x: 1, y: 0 })).toBe(1);
    expect(patrolStepsTo(wolf, { x: 5, y: 5 })).toBeNull();
  });

  it('picks the nearest of several wolves', () => {
    const lvl = level();
    const two = level({
      predators: [
        ...lvl.predators!,
        { id: 'near', at: { x: 0, y: 1 }, route: [{ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }] },
      ],
    });
    // "near" reaches (1,0) in 2 steps; "wolf" needs 3.
    const s = ask(two);
    expect(questionThreat(s)).toEqual({ predatorId: 'near', steps: 2 });
  });

  it('is hidden when the waiting animal is outside every patrol zone', () => {
    const lvl = level({
      predators: [{ id: 'wolf', at: { x: 3, y: 3 }, route: [{ x: 3, y: 3 }, { x: 3, y: 2 }] }],
    });
    expect(questionThreat(ask(lvl))).toBeNull();
  });

  it('is hidden when patrols freeze during questions, and when no question is open', () => {
    expect(questionThreat(ask(level({ patrolDuringQuestions: false })))).toBeNull();
    expect(questionThreat(start(level()))).toBeNull();
  });

  it('counts down from 10 in The Narrow Way when the pair reaches the gate straight away', () => {
    const lvl: LevelData = {
      id: 'nw',
      name: 'nw',
      map: ['###', ...Array(11).fill('#.#'), '#G#', '#.#', '#B#', '###'],
      gates: [{ id: 'gate', at: { x: 1, y: 12 }, check: 'enter' }],
      predators: [{ id: 'wolf', at: { x: 1, y: 1 }, route: Array.from({ length: 13 }, (_, i) => ({ x: 1, y: i + 1 })) }],
      patrolDuringQuestions: true,
      animals: [
        { id: 'd1', species: 'deer' },
        { id: 'd2', species: 'deer' },
      ],
      initialPieces: [
        { animal: 'd1', at: { x: 1, y: 7 } },
        { animal: 'd2', at: { x: 1, y: 9 } },
      ],
    };
    let s = start(lvl);
    for (let i = 0; i < 4; i++) s = move(s, 'p-d1', 'down').state; // merge, then down to y11
    s = move(s, 'p-d1', 'down').state; // question at the gate
    expect(questionThreat(s)).toEqual({ predatorId: 'wolf', steps: 10 });
  });
});
