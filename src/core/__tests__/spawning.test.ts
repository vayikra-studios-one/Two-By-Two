import { describe, expect, it } from 'vitest';
import { createGame } from '../level/parseLevel';
import type { LevelData } from '../types';
import { move } from './helpers';

const level = (queueA: string[], queueB: string[] = []): LevelData => ({
  id: 'spawn-test',
  name: 'spawn-test',
  map: ['S.S', '...', '.B.'],
  spawns: [
    { id: 'a', at: { x: 0, y: 0 }, queue: queueA },
    { id: 'b', at: { x: 2, y: 0 }, queue: queueB },
  ],
  animals: [...queueA, ...queueB].map((id) => ({ id, species: id.replace(/\d+$/, '') })),
});

describe('spawning', () => {
  it('releases the first animal of each queue at level start', () => {
    const { state, events } = createGame(level(['lion1', 'lion2'], ['sheep1', 'sheep2']), { difficulty: 'easy' });
    expect(events.map((e) => e.type)).toEqual(['spawned', 'spawned']);
    expect(state.pieces['p-lion1']!.pos).toEqual({ x: 0, y: 0 });
    expect(state.pieces['p-sheep1']!.pos).toEqual({ x: 2, y: 0 });
    expect(state.animalStatus).toMatchObject({ lion1: 'active', lion2: 'queued' });
  });

  it('waits while the spawn cell is occupied, then releases after the move that clears it', () => {
    let s = createGame(level(['lion1', 'lion2'], ['sheep1', 'sheep2']), { difficulty: 'easy' }).state;
    // Move the sheep: lion1 still sits on spawn a, so lion2 stays queued.
    let r = move(s, 'p-sheep1', 'down');
    expect(r.state.pieces['p-lion2']).toBeUndefined();
    expect(r.events.filter((e) => e.type === 'spawned').map((e) => (e as { animal: string }).animal)).toEqual([
      'sheep2',
    ]);
    s = r.state;
    r = move(s, 'p-lion1', 'down');
    expect(r.state.pieces['p-lion2']!.pos).toEqual({ x: 0, y: 0 });
  });

  it('an empty queue never spawns', () => {
    let s = createGame(level(['lion1']), { difficulty: 'easy' }).state;
    const r = move(s, 'p-lion1', 'down');
    expect(r.events.some((e) => e.type === 'spawned')).toBe(false);
    s = r.state;
    expect(s.spawnQueues.a).toEqual([]);
  });

  it('spawn cells are walkable and an animal parked there pauses the queue', () => {
    let s = createGame(level(['lion1', 'lion2'], ['sheep1', 'sheep2']), { difficulty: 'easy' }).state;
    s = move(s, 'p-lion1', 'down').state; // lion2 spawns at a
    s = move(s, 'p-lion2', 'right').state; // lion2 moves to (1,0); a is empty but queue a is empty too
    s = move(s, 'p-lion2', 'right').state; // blocked by sheep1 on spawn b (different species)
    expect(s.pieces['p-lion2']!.pos).toEqual({ x: 1, y: 0 });
    s = move(s, 'p-lion1', 'up').state; // lion1 walks back onto spawn a
    expect(s.pieces['p-lion1']!.pos).toEqual({ x: 0, y: 0 });
  });

  it('queued animals are not boarded, so the level cannot be won early', () => {
    let s = createGame(level(['lion1', 'lion2', 'lion3', 'lion4']), { difficulty: 'easy' }).state;
    s = move(s, 'p-lion1', 'down').state; // (0,1), lion2 spawns
    s = move(s, 'p-lion2', 'down').state; // merge at (0,1), lion3 spawns
    s = move(s, 'p-lion2', 'down').state; // (0,2)
    s = move(s, 'p-lion2', 'right').state; // boards at (1,2)
    expect(s.animalStatus).toMatchObject({ lion1: 'boarded', lion2: 'boarded', lion4: 'queued' });
    expect(s.status).toBe('playing');
  });
});
