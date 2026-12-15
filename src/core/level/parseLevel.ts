import { coordKey } from '../coords';
import { runSpotting } from '../engine/predators';
import { runSpawns } from '../engine/spawning';
import type {
  Animal,
  AnimalId,
  AnimalStatus,
  Board,
  Cell,
  Coord,
  Difficulty,
  GameEvent,
  GameState,
  GateDef,
  LevelData,
  Piece,
  Predator,
} from '../types';

/** ASCII map legend. Gates and spawns are tied to their definitions by coordinate. */
export const LEGEND = {
  ' ': 'void',
  '#': 'wall',
  '.': 'floor',
  B: 'boarding',
  G: 'gate',
  S: 'spawn',
  T: 'thorn',
} as const;

export type LegendChar = keyof typeof LEGEND;

export class LevelParseError extends Error {}

export function parseBoard(level: LevelData): Board {
  const height = level.map.length;
  const width = Math.max(0, ...level.map.map((r) => r.length));
  const gateByPos = new Map((level.gates ?? []).map((g) => [coordKey(g.at), g.id]));
  const spawnByPos = new Map((level.spawns ?? []).map((s) => [coordKey(s.at), s.id]));

  const cells: Cell[] = [];
  for (let y = 0; y < height; y++) {
    const row = level.map[y]!;
    for (let x = 0; x < width; x++) {
      const ch = row[x] ?? ' '; // ragged rows are padded with void
      const kind = LEGEND[ch as LegendChar];
      if (!kind) throw new LevelParseError(`Level ${level.id}: unknown map character "${ch}" at ${x},${y}`);
      const key = coordKey({ x, y });
      if (kind === 'gate') {
        const gateId = gateByPos.get(key);
        if (!gateId) throw new LevelParseError(`Level ${level.id}: gate at ${key} has no definition`);
        cells.push({ kind: 'gate', gateId });
      } else if (kind === 'spawn') {
        const spawnId = spawnByPos.get(key);
        if (!spawnId) throw new LevelParseError(`Level ${level.id}: spawn at ${key} has no definition`);
        cells.push({ kind: 'spawn', spawnId });
      } else {
        cells.push({ kind });
      }
    }
  }
  return { width, height, cells };
}

export interface NewGameOptions {
  difficulty: Difficulty;
  seed?: number;
}

/**
 * Builds the initial GameState and runs the first spawn step.
 * Restart = call this again with the same level.
 */
export function createGame(level: LevelData, opts: NewGameOptions): { state: GameState; events: GameEvent[] } {
  const board = parseBoard(level);

  const animals: Record<AnimalId, Animal> = {};
  const animalStatus: Record<AnimalId, AnimalStatus> = {};
  for (const a of level.animals) {
    animals[a.id] = a;
    animalStatus[a.id] = 'queued';
  }

  const pieces: Record<string, Piece> = {};
  for (const ip of level.initialPieces ?? []) {
    const id = `p-${ip.animal}`;
    pieces[id] = { id, pos: ip.at, members: [ip.animal] };
    animalStatus[ip.animal] = 'active';
  }

  const gates: Record<string, GateDef> = {};
  for (const g of level.gates ?? []) {
    gates[g.id] = { id: g.id, check: g.check, ...(g.difficulty ? { difficulty: g.difficulty } : {}) };
  }

  const predators: Record<string, Predator> = {};
  for (const p of level.predators ?? []) {
    predators[p.id] = {
      id: p.id,
      pos: p.at,
      route: p.route ? [...p.route] : [],
      routeIndex: 0,
      heading: 1,
      pursue: p.pursue ?? false,
      pursuing: false,
      home: p.at,
    };
  }

  const spawnQueues: Record<string, readonly AnimalId[]> = {};
  const spawnAt: Record<string, Coord> = {};
  for (const s of level.spawns ?? []) {
    spawnQueues[s.id] = [...s.queue];
    spawnAt[s.id] = s.at;
  }

  const requiredSpecies = new Set(level.requiredSpecies ?? level.animals.map((a) => a.species));
  const required = level.animals.filter((a) => requiredSpecies.has(a.species)).map((a) => a.id);

  const initial: GameState = {
    levelId: level.id,
    board,
    gates,
    animals,
    animalStatus,
    pieces,
    predators,
    shields: Object.fromEntries((level.shields ?? []).map((sh) => [sh.id, sh.at])),
    patrolDuringQuestions: level.patrolDuringQuestions ?? false,
    spawnQueues,
    spawnAt,
    required,
    difficulty: opts.difficulty,
    pending: null,
    fight: null,
    recentQuestionIds: [],
    rngState: opts.seed ?? 1,
    moveCount: 0,
    status: 'playing',
  };

  const events: GameEvent[] = [];
  const state = runSpotting(runSpawns(initial, events), events);
  return { state, events };
}
