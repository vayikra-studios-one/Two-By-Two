import { cellAt, isPassable, pieceAt } from '../board';
import { coordEq, coordKey, step as stepCoord } from '../coords';
import {
  ALLY_SPECIES,
  DIRECTIONS,
  STRUGGLE_MS,
  STRUGGLE_PUSHES,
  type Coord,
  type GameEvent,
  type GameState,
  type Piece,
  type Predator,
} from '../types';

export function predatorAt(state: GameState, c: Coord): Predator | undefined {
  for (const id in state.predators) {
    const p = state.predators[id]!;
    if (coordEq(p.pos, c)) return p;
  }
  return undefined;
}

/** The piece (single or pair) is eaten: it leaves play and the level is lost. */
export function eatPiece(state: GameState, piece: Piece, predator: Predator, events: GameEvent[]): GameState {
  const { [piece.id]: _eaten, ...pieces } = state.pieces;
  const animalStatus = { ...state.animalStatus };
  for (const a of piece.members) animalStatus[a] = 'eaten';
  events.push({ type: 'eaten', pieceId: piece.id, animals: [...piece.members], predatorId: predator.id, at: predator.pos });
  events.push({ type: 'lost' });
  // Any open question is abandoned: the level is over.
  return { ...state, pieces, animalStatus, status: 'lost', pending: null };
}

/** True when every animal in the piece is a predator ally (lion, tiger). */
export function isAlly(state: GameState, piece: Piece): boolean {
  return piece.members.every((a) => ALLY_SPECIES.includes(state.animals[a]!.species));
}

/**
 * A predator and an animal meet (either one moved onto the other). A shield
 * absorbs the hit and breaks, and the two share the cell. A predator ally starts a
 * power struggle. Otherwise the animal is eaten.
 */
export function predatorContact(state: GameState, piece: Piece, predator: Predator, events: GameEvent[]): GameState {
  if ((piece.shieldMs ?? 0) > 0) {
    const { shieldMs: _s, ...unshielded } = piece;
    events.push({ type: 'shieldBlocked', pieceId: piece.id, predatorId: predator.id, at: predator.pos });
    return { ...state, pieces: { ...state.pieces, [piece.id]: unshielded } };
  }
  if (isAlly(state, piece)) {
    const needed = piece.members.length === 2 ? STRUGGLE_PUSHES.pair : STRUGGLE_PUSHES.single;
    // A question in progress is abandoned: the struggle takes over.
    if (state.pending) events.push({ type: 'questionCancelled' });
    events.push({ type: 'fightStarted', pieceId: piece.id, predatorId: predator.id, at: predator.pos, needed, ms: STRUGGLE_MS });
    return {
      ...state,
      pending: null,
      fight: { pieceId: piece.id, predatorId: predator.id, pushes: 0, needed, msLeft: STRUGGLE_MS, totalMs: STRUGGLE_MS },
    };
  }
  return eatPiece(state, piece, predator, events);
}

/** One push in a power struggle; enough pushes drive the wolf off the board. */
export function pushInFight(state: GameState, events: GameEvent[]): GameState {
  const f = state.fight;
  if (!f || state.status !== 'playing') return state;
  const pushes = f.pushes + 1;
  events.push({ type: 'pushed', pieceId: f.pieceId, pushes, needed: f.needed });
  if (pushes < f.needed) return { ...state, fight: { ...f, pushes } };
  const predator = state.predators[f.predatorId]!;
  const { [f.predatorId]: _gone, ...predators } = state.predators;
  events.push({ type: 'fightWon', pieceId: f.pieceId, predatorId: f.predatorId, at: predator.pos });
  return runSpotting({ ...state, predators, fight: null }, events);
}

/** Time runs in a power struggle; when it runs out, the wolf wins. */
export function fightTime(state: GameState, ms: number, events: GameEvent[]): GameState {
  const f = state.fight;
  if (!f || state.status !== 'playing') return state;
  const msLeft = f.msLeft - ms;
  if (msLeft > 0) return { ...state, fight: { ...f, msLeft } };
  return eatPiece({ ...state, fight: null }, state.pieces[f.pieceId]!, state.predators[f.predatorId]!, events);
}

/**
 * Shortest walking route for a chasing predator: through any passable cell except
 * the ark's boarding cells (the ark is safe) and cells held by other predators.
 * Returns the distance to every reachable cell and the first step towards it.
 */
function chaseMap(state: GameState, from: Predator): Map<string, { dist: number; first: Coord | null }> {
  // (Also used to walk a hunter home after it gives up, v1.33.)
  const blocked = new Set(
    Object.values(state.predators)
      .filter((o) => o.id !== from.id)
      .map((o) => coordKey(o.pos)),
  );
  const out = new Map<string, { dist: number; first: Coord | null }>([[coordKey(from.pos), { dist: 0, first: null }]]);
  const queue: Coord[] = [from.pos];
  while (queue.length > 0) {
    const c = queue.shift()!;
    const here = out.get(coordKey(c))!;
    for (const d of DIRECTIONS) {
      const n = stepCoord(c, d);
      const k = coordKey(n);
      if (out.has(k) || blocked.has(k)) continue;
      const cell = cellAt(state.board, n);
      if (!isPassable(cell) || cell.kind === 'boarding') continue;
      out.set(k, { dist: here.dist + 1, first: here.first ?? n });
      queue.push(n);
    }
  }
  return out;
}

/** Walking distance from a chasing predator to a cell, or null if it can't get there. */
export function chaseDistance(state: GameState, p: Predator, c: Coord): number | null {
  return chaseMap(state, p).get(coordKey(c))?.dist ?? null;
}

/**
 * How far a hunter will chase (v1.33): it only hunts animals within this many
 * walking steps, and gives up when none is left that close.
 */
export const CHASE_RANGE = 5;

/**
 * Animals standing on an arrival point or on the ark are safe from hunters
 * (v1.33): hunters neither wake for them nor chase them.
 */
export function safeFromHunters(state: GameState, c: Coord): boolean {
  const kind = cellAt(state.board, c).kind;
  return kind === 'spawn' || kind === 'boarding';
}

/** The nearest animal a hunter could chase: in range, not safe. null if none. */
function chaseTarget(state: GameState, p: Predator): { dist: number; first: Coord | null } | null {
  const map = chaseMap(state, p);
  let best: { dist: number; first: Coord | null } | null = null;
  for (const piece of Object.values(state.pieces)) {
    if (safeFromHunters(state, piece.pos)) continue;
    const r = map.get(coordKey(piece.pos));
    if (r && r.dist <= CHASE_RANGE && (!best || r.dist < best.dist)) best = r;
  }
  return best;
}

/** True when `a` and `b` share a row or column with no wall or void between them. */
export function inSight(state: GameState, a: Coord, b: Coord): boolean {
  if (a.x !== b.x && a.y !== b.y) return false;
  const dx = Math.sign(b.x - a.x);
  const dy = Math.sign(b.y - a.y);
  let x = a.x + dx;
  let y = a.y + dy;
  while (x !== b.x || y !== b.y) {
    if (!isPassable(cellAt(state.board, { x, y }))) return false;
    x += dx;
    y += dy;
  }
  return true;
}

/**
 * Pursuers that can see an animal along a row or column start chasing, as long
 * as it's within chasing range and not safe on an arrival point or the ark (v1.33).
 */
export function runSpotting(state: GameState, events: GameEvent[]): GameState {
  let s = state;
  for (const id of Object.keys(s.predators).sort()) {
    const p = s.predators[id]!;
    if (!p.pursue || p.pursuing) continue;
    const seen = Object.values(s.pieces).find((piece) => {
      if (safeFromHunters(s, piece.pos) || !inSight(s, p.pos, piece.pos)) return false;
      const d = chaseDistance(s, p, piece.pos);
      return d !== null && d <= CHASE_RANGE;
    });
    if (!seen) continue;
    s = { ...s, predators: { ...s.predators, [id]: { ...p, pursuing: true } } };
    events.push({ type: 'predatorSpotted', predatorId: id, pieceId: seen.id });
  }
  return s;
}

/**
 * Patrol steps until predator `p` next stands on cell `c`, following its current
 * heading and turning at the route ends. null if `c` is not on its route.
 */
export function patrolStepsTo(p: Predator, c: Coord): number | null {
  if (p.route.length < 2 || !p.route.some((r) => coordEq(r, c))) return null;
  let cur: Pick<Predator, 'routeIndex' | 'heading'> = p;
  for (let steps = 1; steps <= p.route.length * 2; steps++) {
    cur = nextPatrolStep({ ...p, ...cur });
    if (coordEq(p.route[cur.routeIndex]!, c)) return steps;
  }
  return null;
}

/**
 * The patrolling predator that will reach the animal answering a gate question
 * soonest, and how many patrol steps away it is. Only meaningful while the
 * predators keep moving during questions: otherwise, and when the waiting animal
 * is outside every patrol zone, returns null.
 */
export function questionThreat(state: GameState): { predatorId: string; steps: number } | null {
  if (!state.pending) return null;
  return threatTo(state, state.pending.move.pieceId);
}

/**
 * Same as questionThreat for a given piece, without needing an open question: used
 * while the player looks at the correct answer after a wrong one.
 */
export function threatTo(state: GameState, pieceId: string): { predatorId: string; steps: number } | null {
  if (state.status !== 'playing' || !state.patrolDuringQuestions) return null;
  const piece = state.pieces[pieceId];
  if (!piece) return null;
  let best: { predatorId: string; steps: number } | null = null;
  for (const p of Object.values(state.predators)) {
    // A chasing wolf roams freely: count its walking distance instead of a patrol route.
    const steps = p.pursuing ? chaseDistance(state, p, piece.pos) : patrolStepsTo(p, piece.pos);
    if (steps !== null && (!best || steps < best.steps)) best = { predatorId: p.id, steps };
  }
  return best;
}

/** Next position on a ping-pong patrol: walk the route forwards, then back. */
export function nextPatrolStep(p: Predator): Pick<Predator, 'routeIndex' | 'heading'> {
  if (p.route.length < 2) return { routeIndex: p.routeIndex, heading: p.heading };
  let heading = p.heading;
  let next = p.routeIndex + heading;
  if (next < 0 || next >= p.route.length) {
    heading = (heading * -1) as 1 | -1;
    next = p.routeIndex + heading;
  }
  return { routeIndex: next, heading };
}

/**
 * One step for every moving predator (in id order): patrollers follow their route,
 * chasers step towards the nearest animal in range (or give up if there's none). A predator stepping onto an animal
 * eats it unless the animal's shield blocks the hit. Predators ignore cell types: they walk through question
 * gates and spawn points without stopping. Ignored once the level is over, and
 * while a question is pending unless the level sets patrolDuringQuestions.
 */
export function runPredatorTick(state: GameState, events: GameEvent[]): GameState {
  if (state.status !== 'playing' || state.fight) return state;
  if (state.pending && !state.patrolDuringQuestions) return state;
  let s = state;
  for (const id of Object.keys(s.predators).sort()) {
    const p = s.predators[id]!;
    let moved: Predator;
    if (p.pursuing) {
      const target = chaseTarget(s, p);
      if (!target) {
        // Nothing left to hunt nearby: it gives up and heads home to sleep (v1.33).
        s = { ...s, predators: { ...s.predators, [id]: { ...p, pursuing: false } } };
        events.push({ type: 'predatorGaveUp', predatorId: id });
        continue;
      }
      if (target.dist === 0 || !target.first) continue;
      moved = { ...p, pos: target.first };
    } else if (p.pursue && p.home && !coordEq(p.pos, p.home)) {
      // A hunter that gave up walks back to its den, one step a tick, and sleeps there.
      const first = chaseMap(s, p).get(coordKey(p.home))?.first;
      if (!first || pieceAt(s, first)) continue; // never walks into an animal on the way home
      moved = { ...p, pos: first };
    } else if (p.route.length >= 2) {
      const step = nextPatrolStep(p);
      moved = { ...p, ...step, pos: p.route[step.routeIndex]! };
    } else {
      continue;
    }
    s = { ...s, predators: { ...s.predators, [id]: moved } };
    events.push({ type: 'predatorMoved', predatorId: id, from: p.pos, to: moved.pos });
    const victim = pieceAt(s, moved.pos);
    if (victim) {
      s = predatorContact(s, victim, moved, events);
      if (s.status === 'lost' || s.fight) return s;
    }
  }
  return runSpotting(s, events);
}
