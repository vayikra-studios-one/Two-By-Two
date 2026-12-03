import { coordEq } from './coords';
import type { Board, Cell, Coord, GameState, Piece } from './types';

const VOID: Cell = { kind: 'void' };

export function inBounds(board: Board, c: Coord): boolean {
  return c.x >= 0 && c.y >= 0 && c.x < board.width && c.y < board.height;
}

/** Out-of-bounds coordinates read as void, so callers never need a bounds check first. */
export function cellAt(board: Board, c: Coord): Cell {
  if (!inBounds(board, c)) return VOID;
  return board.cells[c.y * board.width + c.x] ?? VOID;
}

export function isPassable(cell: Cell): boolean {
  return cell.kind !== 'void' && cell.kind !== 'wall';
}

/** Occupancy is derived from pieces rather than stored, so it can never drift out of sync. */
export function pieceAt(state: GameState, c: Coord): Piece | undefined {
  for (const id in state.pieces) {
    const p = state.pieces[id]!;
    if (coordEq(p.pos, c)) return p;
  }
  return undefined;
}

export function speciesOf(state: GameState, piece: Piece): string {
  return state.animals[piece.members[0]]!.species;
}
