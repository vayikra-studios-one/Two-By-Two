import type { Board, Coord } from '../../core';

export interface BoardLayout {
  cell: number; // cell size in canvas (device) pixels
  originX: number; // top-left of the board in canvas pixels
  originY: number;
  dpr: number;
}

/** Fits the board into the canvas, centred, with cells no larger than a comfortable maximum. */
export function computeLayout(board: Board, canvasW: number, canvasH: number, dpr: number): BoardLayout {
  const pad = 14 * dpr;
  const maxCell = 96 * dpr;
  const cell = Math.max(
    8,
    Math.floor(Math.min((canvasW - pad * 2) / board.width, (canvasH - pad * 2) / board.height, maxCell)),
  );
  return {
    cell,
    originX: Math.round((canvasW - cell * board.width) / 2),
    originY: Math.round((canvasH - cell * board.height) / 2),
    dpr,
  };
}

export function cellCenter(l: BoardLayout, c: Coord): { x: number; y: number } {
  return { x: l.originX + (c.x + 0.5) * l.cell, y: l.originY + (c.y + 0.5) * l.cell };
}

export function pointToCell(l: BoardLayout, x: number, y: number): Coord {
  return { x: Math.floor((x - l.originX) / l.cell), y: Math.floor((y - l.originY) / l.cell) };
}
