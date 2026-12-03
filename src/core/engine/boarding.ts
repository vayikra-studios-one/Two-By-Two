import { cellAt } from '../board';
import type { GameEvent, GameState } from '../types';

/** A pair standing on a boarding cell boards immediately and leaves play. Singles never board. */
export function runBoarding(state: GameState, pieceId: string, events: GameEvent[]): GameState {
  const piece = state.pieces[pieceId];
  if (!piece || piece.members.length !== 2) return state;
  if (cellAt(state.board, piece.pos).kind !== 'boarding') return state;

  const { [pieceId]: _removed, ...pieces } = state.pieces;
  const animalStatus = { ...state.animalStatus };
  for (const a of piece.members) animalStatus[a] = 'boarded';
  events.push({ type: 'boarded', pieceId, animals: [...piece.members], at: piece.pos });
  return { ...state, pieces, animalStatus };
}
