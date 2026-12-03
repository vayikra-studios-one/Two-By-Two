import { pieceAt } from '../board';
import { predatorAt } from './predators';
import type { GameEvent, GameState, Piece } from '../types';

/**
 * Each spawn point whose cell is empty (no animal, no predator) releases the next animal in its queue.
 * Spawn points are processed in id order so results are deterministic.
 */
export function runSpawns(state: GameState, events: GameEvent[]): GameState {
  let s = state;
  for (const spawnId of Object.keys(s.spawnQueues).sort()) {
    const queue = s.spawnQueues[spawnId]!;
    const at = s.spawnAt[spawnId]!;
    if (queue.length === 0 || pieceAt(s, at) || predatorAt(s, at)) continue;
    const [animal, ...rest] = queue as [string, ...string[]];
    const piece: Piece = { id: `p-${animal}`, pos: at, members: [animal] };
    s = {
      ...s,
      pieces: { ...s.pieces, [piece.id]: piece },
      animalStatus: { ...s.animalStatus, [animal]: 'active' },
      spawnQueues: { ...s.spawnQueues, [spawnId]: rest },
    };
    events.push({ type: 'spawned', pieceId: piece.id, animal, at });
  }
  return s;
}
