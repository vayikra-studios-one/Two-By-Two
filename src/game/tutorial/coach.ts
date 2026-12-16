import {
  cellAt,
  checkMove,
  DIRECTIONS,
  isPassable,
  step,
  type Coord,
  type Direction,
  type GameEvent,
  type GameState,
  type Piece,
  type PieceId,
} from '../../core';
import { TESTING } from '../../env';

/**
 * Level 1's coach (v1.14): instead of a popup, it watches what the player does
 * and, when they seem stuck, shows a hand gesture with a short word.
 *
 * - **Select, then move:** nothing has moved 5 s into the level, or (after the
 *   first move) nothing has been selected for 5 s. The hand taps an animal
 *   (the left-most monkey while there are single monkeys), lifts, then touches
 *   down and swipes one square. It loops until any animal is moved.
 * - **Merge:** 5 s without making a pair (counted from the first move or the
 *   last pair) while a single animal is selected. The hand touches the selected
 *   animal and draws a line to its match. If the shortest way to the match goes
 *   through a question gate, it shows "Go!" pointing at that gate instead (v1.35). If the match is still waiting at the
 *   arrival point, it shows "Select, then move" on whichever animal is standing
 *   on the arrival square, to make room for it.
 * - **Go!:** a pair has been on the board for 5 s without boarding, and then
 *   either the next move doesn't bring any pair closer to the ark, or 3 s pass
 *   with no move and no new pair. The hand bobs, pointing diagonally down at the
 *   ark. It goes 2.5 s after a pair boards or moves closer; then the 5 s start again.
 *
 * Time is play time (the caller only advances it while the level is live).
 * This file has no Phaser or DOM, so it can be tested directly.
 */
export const START_IDLE_MS = 5000; // v1.24: was 8 s
export const DESELECTED_MS = 5000;
export const MERGE_IDLE_MS = 5000; // v1.24: was 8 s
export const PAIR_IDLE_MS = 5000; // v1.24: was 8 s
export const PAIR_STALL_MS = 3000;
/** "Go!" stays at least this long after the player does what it asks (v1.24). */
export const GO_LINGER_MS = 2500;

export type Hint =
  | { readonly kind: 'select-move'; readonly target: PieceId; readonly at: Coord; readonly dir: Direction }
  /** `path` (testing build, v1.56): the walk to the match in single steps, `from` to `to`. */
  | { readonly kind: 'merge'; readonly from: Coord; readonly to: Coord; readonly path?: readonly Coord[] }
  /** "Go!" pointing at `ark`: the ark, or (v1.35) a question gate on the way to a match. */
  | { readonly kind: 'go'; readonly ark: Coord };

export class TutorialCoach {
  private moved = false;
  private selectMoveShowing = false;
  private deselectedSince: number | null = null;
  private mergeClock: number | null = null;
  /** When the pair timer started (last pair made, or last progress towards the ark). */
  private pairClock: number | null = null;
  /** The pair rule's 3 s stall timer, once the 5 s have passed. */
  private stallFrom: number | null = null;
  private goShowing = false;
  /** Play time until which "Go!" keeps showing after it was answered (v1.24). */
  private goLingerUntil = -Infinity;
  private pairDistances = new Map<PieceId, number>();
  private readonly dist: Map<string, number>;

  constructor(state: GameState) {
    this.dist = distancesToArk(state);
    this.pairDistances = this.pairDist(state);
  }

  /** Call after every change with the new state and its events, at play time `now`. */
  onEvents(state: GameState, events: readonly GameEvent[], now: number): void {
    const moved = events.some((e) => e.type === 'moved');
    const merged = events.some((e) => e.type === 'merged');
    const boarded = events.some((e) => e.type === 'boarded');
    const before = this.pairDistances;
    const after = this.pairDist(state);
    this.pairDistances = after;

    if (moved) {
      if (!this.moved) this.mergeClock = now;
      this.moved = true;
      this.selectMoveShowing = false;
    }
    const goWasShowing = this.goShowing;
    if (merged) {
      this.mergeClock = now;
      this.pairClock = now;
      this.stallFrom = null;
      this.goShowing = false;
    }
    // Progress towards the ark: some pair is now closer than it was.
    let closer = false;
    for (const [id, d] of after) if (before.has(id) && d < before.get(id)!) closer = true;
    if (boarded || closer) {
      this.goShowing = false;
      this.stallFrom = null;
      this.pairClock = after.size > 0 ? now : null;
    } else if (moved && this.stallFrom !== null && after.size > 0) {
      // The 5 s had passed and this move didn't help any pair: "Go!".
      this.goShowing = true;
    }
    if (after.size === 0) {
      this.pairClock = null;
      this.stallFrom = null;
      this.goShowing = false;
    }
    // Once "Go!" is answered (a pair boards or moves closer), it lingers a moment
    // rather than vanishing mid-move.
    if (goWasShowing && !this.goShowing) this.goLingerUntil = now + GO_LINGER_MS;
    if ((moved || merged) && this.stallFrom !== null) this.stallFrom = now;
  }

  /** The hint to show now, or null. Call every frame with play time `now`. */
  tick(state: GameState, selected: PieceId | null, now: number): Hint | null {
    if (state.status !== 'playing' || state.pending || state.fight) return null;
    const sel = selected ? state.pieces[selected] : undefined;

    // Timers that depend on what's selected.
    if (sel || !this.moved) this.deselectedSince = null;
    else if (this.deselectedSince === null) this.deselectedSince = now;

    // Pairs: the 5 s, then the 3 s stall.
    if (this.pairClock !== null && this.stallFrom === null && now - this.pairClock >= PAIR_IDLE_MS) this.stallFrom = now;
    if (this.stallFrom !== null && now - this.stallFrom >= PAIR_STALL_MS) this.goShowing = true;
    if (this.goShowing || now < this.goLingerUntil) {
      const ark = this.arkFor(state);
      if (ark) return { kind: 'go', ark };
    }

    // Select, then move: at the start, after a long deselection, or still looping.
    if (
      this.selectMoveShowing ||
      (!this.moved && now >= START_IDLE_MS) ||
      (this.deselectedSince !== null && now - this.deselectedSince >= DESELECTED_MS)
    ) {
      const h = this.selectMoveHint(state);
      this.selectMoveShowing = h !== null;
      if (h) return h;
    }

    // Merge: a single selected for a while without a new pair.
    if (sel && sel.members.length === 1 && this.mergeClock !== null && now - this.mergeClock >= MERGE_IDLE_MS)
      return this.mergeHint(state, sel);
    return null;
  }

  private selectMoveHint(state: GameState, prefer?: Piece): Hint | null {
    const singles = Object.values(state.pieces).filter((p) => p.members.length === 1);
    const monkeys = singles.filter((p) => species(state, p) === 'monkey');
    const pool = prefer ? [prefer] : monkeys.length ? monkeys : singles.length ? singles : Object.values(state.pieces);
    const target = [...pool].sort((a, b) => a.pos.x - b.pos.x || a.pos.y - b.pos.y)[0];
    if (!target) return null;
    const dir = this.demoDirection(state, target);
    return dir ? { kind: 'select-move', target: target.id, at: target.pos, dir } : null;
  }

  private mergeHint(state: GameState, sel: Piece): Hint | null {
    const kind = species(state, sel);
    const partner = Object.values(state.pieces).find((p) => p.id !== sel.id && p.members.length === 1 && species(state, p) === kind);
    if (partner) {
      // A question gate on the way (v1.35): point "Go!" at the gate instead.
      const gate = firstGateOnPath(state, sel.pos, partner.pos);
      if (gate) return { kind: 'go', ark: gate };
      // Testing build (v1.56): the line follows the walk, square by square, instead of a straight line.
      return TESTING
        ? { kind: 'merge', from: sel.pos, to: partner.pos, path: walkPath(state, sel.pos, partner.pos) }
        : { kind: 'merge', from: sel.pos, to: partner.pos };
    }
    // The match is still waiting to arrive: clear the arrival square for it.
    const waiting = Object.entries(state.animalStatus).some(
      ([id, st]) => st === 'queued' && state.animals[id]?.species === kind,
    );
    if (!waiting) return null;
    for (const at of Object.values(state.spawnAt)) {
      const blocker = Object.values(state.pieces).find((p) => p.pos.x === at.x && p.pos.y === at.y);
      if (blocker) return this.selectMoveHint(state, blocker);
    }
    return null;
  }

  /** A direction the demo swipe can actually go: towards a match, else towards the ark. */
  private demoDirection(state: GameState, piece: Piece): Direction | null {
    const kind = species(state, piece);
    const partner =
      piece.members.length === 1
        ? Object.values(state.pieces).find((p) => p.id !== piece.id && p.members.length === 1 && species(state, p) === kind)
        : undefined;
    const score = (c: Coord) =>
      partner ? Math.abs(c.x - partner.pos.x) + Math.abs(c.y - partner.pos.y) : (this.dist.get(key(c)) ?? 99);
    let best: Direction | null = null;
    let bestScore = Infinity;
    for (const d of DIRECTIONS) {
      const check = checkMove(state, piece.id, d);
      if (!check.ok || check.predator) continue;
      const s = score(step(piece.pos, d));
      if (s < bestScore) {
        bestScore = s;
        best = d;
      }
    }
    return best;
  }

  private arkFor(state: GameState): Coord | null {
    let best: Coord | null = null;
    for (let y = 0; y < state.board.height; y++)
      for (let x = 0; x < state.board.width; x++) if (cellAt(state.board, { x, y }).kind === 'boarding') best ??= { x, y };
    return best;
  }

  private pairDist(state: GameState): Map<PieceId, number> {
    const m = new Map<PieceId, number>();
    for (const p of Object.values(state.pieces)) if (p.members.length === 2) m.set(p.id, this.dist?.get(key(p.pos)) ?? 99);
    return m;
  }
}

const key = (c: Coord) => `${c.x},${c.y}`;

/**
 * The first question gate on the shortest walk from `from` to `to` (animals
 * ignored), or null if that walk crosses no gate (v1.35).
 */
export function firstGateOnPath(state: GameState, from: Coord, to: Coord): Coord | null {
  const prev = new Map<string, Coord | null>([[key(from), null]]);
  const queue: Coord[] = [from];
  for (let i = 0; i < queue.length && !prev.has(key(to)); i++) {
    const c = queue[i]!;
    for (const d of DIRECTIONS) {
      const n = step(c, d);
      if (prev.has(key(n)) || !isPassable(cellAt(state.board, n))) continue;
      prev.set(key(n), c);
      queue.push(n);
    }
  }
  if (!prev.has(key(to))) return null;
  const path: Coord[] = [];
  for (let c: Coord | null = to; c && key(c) !== key(from); c = prev.get(key(c)) ?? null) path.unshift(c);
  return path.find((c) => cellAt(state.board, c).kind === 'gate') ?? null;
}
const species = (state: GameState, p: Piece) => state.animals[p.members[0]]!.species;

/** Walking distance from every passable cell to the nearest ark cell (ignoring animals). */
export function distancesToArk(state: GameState): Map<string, number> {
  const dist = new Map<string, number>();
  const queue: Coord[] = [];
  for (let y = 0; y < state.board.height; y++)
    for (let x = 0; x < state.board.width; x++)
      if (cellAt(state.board, { x, y }).kind === 'boarding') {
        dist.set(key({ x, y }), 0);
        queue.push({ x, y });
      }
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i]!;
    for (const d of DIRECTIONS) {
      const n = step(c, d);
      if (dist.has(key(n)) || !isPassable(cellAt(state.board, n))) continue;
      dist.set(key(n), dist.get(key(c))! + 1);
      queue.push(n);
    }
  }
  return dist;
}

/**
 * The walk from `from` to `to` in single orthogonal steps (v1.56, testing build),
 * both ends included: the shortest one over passable cells (animals ignored),
 * and among those the one with the fewest turns, so the coach's line reads
 * cleanly. If there is no walk, an L: across, then down or up.
 */
export function walkPath(state: GameState, from: Coord, to: Coord): Coord[] {
  // Dijkstra over (cell, heading): each step costs 1000, each turn 1 more.
  type Node = { c: Coord; d: number; cost: number };
  const best = new Map<string, number>();
  const prev = new Map<string, string | null>();
  const nodeKey = (c: Coord, d: number) => `${c.x},${c.y},${d}`;
  const open: Node[] = [{ c: from, d: -1, cost: 0 }];
  best.set(nodeKey(from, -1), 0);
  prev.set(nodeKey(from, -1), null);
  let end: string | null = null;
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const n = open.shift()!;
    const nk = nodeKey(n.c, n.d);
    if (n.cost > (best.get(nk) ?? Infinity)) continue;
    if (n.c.x === to.x && n.c.y === to.y) {
      end = nk;
      break;
    }
    DIRECTIONS.forEach((dir, d) => {
      const c = step(n.c, dir);
      const isEnd = c.x === to.x && c.y === to.y;
      if (!isEnd && !isPassable(cellAt(state.board, c))) return;
      const cost = n.cost + 1000 + (n.d !== -1 && n.d !== d ? 1 : 0);
      const k = nodeKey(c, d);
      if (cost >= (best.get(k) ?? Infinity)) return;
      best.set(k, cost);
      prev.set(k, nk);
      open.push({ c, d, cost });
    });
  }
  if (!end) {
    const path: Coord[] = [];
    const sx = Math.sign(to.x - from.x);
    const sy = Math.sign(to.y - from.y);
    let c = { ...from };
    path.push(c);
    while (c.x !== to.x) path.push((c = { x: c.x + sx, y: c.y }));
    while (c.y !== to.y) path.push((c = { x: c.x, y: c.y + sy }));
    return path;
  }
  const path: Coord[] = [];
  for (let k: string | null = end; k; k = prev.get(k) ?? null) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    path.unshift({ x, y });
  }
  return path;
}
