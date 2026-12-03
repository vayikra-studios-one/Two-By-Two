import { cellAt, inBounds, isPassable, pieceAt, speciesOf } from '../board';
import { step } from '../coords';
import type { BlockReason, Coord, Direction, GameState, Piece, Predator } from '../types';
import { predatorAt } from './predators';

export type MoveCheck =
  | { ok: true; piece: Piece; to: Coord; mergeWith: Piece | null; predator: Predator | null }
  | { ok: false; reason: BlockReason };

/**
 * Validates a move against the board, predators and other pieces, ignoring gate
 * questions. Occupancy is checked here, BEFORE any question is asked, so the player
 * is never quizzed for a move that would fail anyway. A move into a predator is
 * allowed (`predator` is set): the piece will be eaten.
 */
export function checkMove(state: GameState, pieceId: string, dir: Direction): MoveCheck {
  if (state.status !== 'playing') return { ok: false, reason: 'levelOver' };
  if (state.pending) return { ok: false, reason: 'awaitingAnswer' };
  const piece = state.pieces[pieceId];
  if (!piece) return { ok: false, reason: 'noSuchPiece' };

  const to = step(piece.pos, dir);
  if (!inBounds(state.board, to)) return { ok: false, reason: 'outOfBounds' };
  if (!isPassable(cellAt(state.board, to))) return { ok: false, reason: 'impassable' };

  const predator = predatorAt(state, to);
  if (predator) return { ok: true, piece, to, mergeWith: null, predator };

  const occupant = pieceAt(state, to);
  if (!occupant) return { ok: true, piece, to, mergeWith: null, predator: null };
  if (piece.members.length === 2 || occupant.members.length === 2) return { ok: false, reason: 'pairFull' };
  if (speciesOf(state, piece) !== speciesOf(state, occupant)) return { ok: false, reason: 'speciesMismatch' };
  return { ok: true, piece, to, mergeWith: occupant, predator: null };
}
