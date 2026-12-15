import { cellAt, isPassable } from '../board';
import { coordKey, directionBetween, step } from '../coords';
import { poolFor } from '../questions/selectQuestion';
import { DIFFICULTIES, DIRECTIONS, type Board, type Coord, type LevelData, type Question } from '../types';
import { LEGEND, parseBoard } from './parseLevel';

/** Largest board that keeps cells tappable on a phone (see DESIGN.md §1, C4). */
export const MAX_BOARD = { width: 12, height: 16 } as const;

export interface ValidationResult {
  errors: string[];
  warnings: string[];
}

/** Catches authoring mistakes before they reach players. */
export function validateLevel(level: LevelData, questions: readonly Question[] = []): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (m: string) => errors.push(`${level.id}: ${m}`);
  const warn = (m: string) => warnings.push(`${level.id}: ${m}`);

  // --- map characters and size ---
  const height = level.map.length;
  const width = Math.max(0, ...level.map.map((r) => r.length));
  if (height === 0 || width === 0) err('map is empty');
  if (width > MAX_BOARD.width || height > MAX_BOARD.height)
    err(`board ${width}x${height} exceeds max ${MAX_BOARD.width}x${MAX_BOARD.height}`);

  const charAt = (c: Coord) => level.map[c.y]?.[c.x] ?? ' ';
  const positionsOf = (ch: string): Coord[] => {
    const out: Coord[] = [];
    level.map.forEach((row, y) => [...row].forEach((c, x) => c === ch && out.push({ x, y })));
    return out;
  };
  level.map.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (!(ch in LEGEND)) err(`unknown map character "${ch}" at ${x},${y}`);
    }),
  );

  // --- gates and spawns match their map characters one-to-one ---
  const gateDefs = level.gates ?? [];
  const spawnDefs = level.spawns ?? [];
  const checkDefs = (ch: string, label: string, defs: readonly { id: string; at: Coord }[]) => {
    const ids = new Set<string>();
    for (const d of defs) {
      if (ids.has(d.id)) err(`duplicate ${label} id "${d.id}"`);
      ids.add(d.id);
      if (charAt(d.at) !== ch) err(`${label} "${d.id}" at ${coordKey(d.at)} is not on a "${ch}"`);
    }
    for (const p of positionsOf(ch)) {
      const n = defs.filter((d) => d.at.x === p.x && d.at.y === p.y).length;
      if (n === 0) err(`"${ch}" at ${coordKey(p)} has no ${label} definition`);
      if (n > 1) err(`"${ch}" at ${coordKey(p)} has ${n} ${label} definitions`);
    }
  };
  checkDefs('G', 'gate', gateDefs);
  checkDefs('S', 'spawn', spawnDefs);

  if (errors.length > 0) return { errors, warnings }; // structure is broken; later checks would mislead

  const board = parseBoard(level);
  if (!board.cells.some((c) => c.kind === 'boarding')) err('no boarding cell');

  // --- every animal is placed exactly once ---
  const animalIds = new Set<string>();
  for (const a of level.animals) {
    if (animalIds.has(a.id)) err(`duplicate animal id "${a.id}"`);
    animalIds.add(a.id);
  }
  const placements = new Map<string, number>();
  const startPos = new Map<string, Coord>();
  for (const s of spawnDefs)
    for (const id of s.queue) {
      placements.set(id, (placements.get(id) ?? 0) + 1);
      startPos.set(id, s.at);
    }
  const occupied = new Set<string>();
  for (const ip of level.initialPieces ?? []) {
    placements.set(ip.animal, (placements.get(ip.animal) ?? 0) + 1);
    startPos.set(ip.animal, ip.at);
    const key = coordKey(ip.at);
    if (!isPassable(cellAt(board, ip.at))) err(`animal "${ip.animal}" starts on an impassable cell ${key}`);
    if (cellAt(board, ip.at).kind === 'boarding') err(`animal "${ip.animal}" starts on a boarding cell`);
    if (occupied.has(key)) err(`two animals start at ${key}`);
    occupied.add(key);
  }
  for (const a of level.animals) {
    const n = placements.get(a.id) ?? 0;
    if (n === 0) err(`animal "${a.id}" is never placed (not in a spawn queue or initialPieces)`);
    if (n > 1) err(`animal "${a.id}" is placed ${n} times`);
  }
  for (const id of placements.keys()) if (!animalIds.has(id)) err(`placement refers to unknown animal "${id}"`);

  // --- required species can be fully paired ---
  const counts = new Map<string, number>();
  for (const a of level.animals) counts.set(a.species, (counts.get(a.species) ?? 0) + 1);
  const required = level.requiredSpecies ?? [...counts.keys()];
  for (const sp of required) {
    const n = counts.get(sp) ?? 0;
    if (n === 0) err(`required species "${sp}" has no animals`);
    else if (n % 2 !== 0) err(`required species "${sp}" has an odd count (${n}) and can never fully board`);
  }

  // --- predators ---
  const predatorDefs = level.predators ?? [];
  const blocked = new Set<string>(); // stationary predators block paths
  const patrolled = new Map<string, string>(); // cell → predator id
  const predatorIds = new Set<string>();
  for (const p of predatorDefs) {
    if (predatorIds.has(p.id)) err(`duplicate predator id "${p.id}"`);
    predatorIds.add(p.id);
    const route = p.route && p.route.length > 0 ? p.route : [p.at];
    if (p.route && p.route.length > 0 && coordKey(p.route[0]!) !== coordKey(p.at))
      err(`predator "${p.id}" route must start at its position ${coordKey(p.at)}`);
    route.forEach((c, i) => {
      const key = coordKey(c);
      const cell = cellAt(board, c);
      if (!isPassable(cell)) err(`predator "${p.id}" uses impassable cell ${key}`);
      if (cell.kind === 'boarding') err(`predator "${p.id}" uses boarding cell ${key}`);
      if (occupied.has(key) && i === 0) err(`predator "${p.id}" starts on an animal at ${key}`);
      const other = patrolled.get(key);
      if (other && other !== p.id && !p.sharesRoute) err(`predators "${other}" and "${p.id}" share cell ${key}`);
      patrolled.set(key, p.id);
      const prev = route[i - 1];
      if (prev && !directionBetween(prev, c)) err(`predator "${p.id}" route jumps from ${coordKey(prev)} to ${key}`);
    });
    // A wolf that never moves blocks its cell, unless a shield on the board could get past it.
    if (route.length === 1 && !p.pursue && (level.shields ?? []).length === 0) blocked.add(coordKey(p.at));
  }

  // --- shield pickups ---
  const shieldIds = new Set<string>();
  for (const sh of level.shields ?? []) {
    const key = coordKey(sh.at);
    if (shieldIds.has(sh.id)) err(`duplicate shield id "${sh.id}"`);
    shieldIds.add(sh.id);
    const kind = cellAt(board, sh.at).kind;
    if (kind !== 'floor') err(`shield "${sh.id}" must be on a floor cell (found ${kind} at ${key})`);
    if (occupied.has(key)) err(`shield "${sh.id}" is under a starting animal at ${key}`);
    if (predatorDefs.some((p) => coordKey(p.at) === key)) err(`shield "${sh.id}" is under a predator at ${key}`);
  }

  if (level.patrolIntervalMs !== undefined && !(level.patrolIntervalMs >= 200 && level.patrolIntervalMs <= 5000))
    err(`patrolIntervalMs must be between 200 and 5000`);

  // --- every animal can reach a boarding cell (gates passable, stationary predators not) ---
  for (const [id, pos] of startPos) {
    if (!canReachBoarding(board, pos, blocked))
      err(`animal "${id}" cannot reach any boarding cell from ${coordKey(pos)}`);
  }

  // --- gates have questions available ---
  if (gateDefs.length > 0) {
    if (questions.length === 0) warn('level has gates but the question bank is empty; gates will open freely');
    for (const d of DIFFICULTIES) {
      const exact = questions.filter((q) => q.difficulty === d).length;
      if (questions.length > 0 && exact === 0)
        warn(`no "${d}" questions; falls back to ${poolFor(questions, d)[0]?.difficulty}`);
    }
  }

  return { errors, warnings };
}

function canReachBoarding(board: Board, start: Coord, blocked: ReadonlySet<string>): boolean {
  const seen = new Set<string>([coordKey(start)]);
  const queue: Coord[] = [start];
  while (queue.length > 0) {
    const c = queue.shift()!;
    if (cellAt(board, c).kind === 'boarding') return true;
    for (const d of DIRECTIONS) {
      const n = step(c, d);
      const k = coordKey(n);
      if (!seen.has(k) && !blocked.has(k) && isPassable(cellAt(board, n))) {
        seen.add(k);
        queue.push(n);
      }
    }
  }
  return false;
}

export function validateQuestions(questions: readonly Question[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const q of questions) {
    if (ids.has(q.id)) errors.push(`duplicate question id "${q.id}"`);
    ids.add(q.id);
    if (q.choices.length < 2 || q.choices.length > 4) errors.push(`${q.id}: needs 2–4 choices`);
    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.choices.length)
      errors.push(`${q.id}: correctIndex out of range`);
    if (!DIFFICULTIES.includes(q.difficulty)) errors.push(`${q.id}: unknown difficulty "${q.difficulty}"`);
    if (new Set(q.choices).size !== q.choices.length) errors.push(`${q.id}: duplicate choices`);
  }
  return errors;
}
