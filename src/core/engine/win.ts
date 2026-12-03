import type { GameEvent, GameState } from '../types';

/** Won when every required animal has boarded (queued animals count as not boarded). */
export function runWinCheck(state: GameState, events: GameEvent[]): GameState {
  if (state.status === 'won') return state;
  const allBoarded = state.required.every((id) => state.animalStatus[id] === 'boarded');
  if (!allBoarded) return state;
  events.push({ type: 'won' });
  return { ...state, status: 'won' };
}

export function boardedCount(state: GameState): { boarded: number; required: number } {
  return {
    boarded: state.required.filter((id) => state.animalStatus[id] === 'boarded').length,
    required: state.required.length,
  };
}
