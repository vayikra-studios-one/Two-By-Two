// Core game types. This folder (src/core) must never import Phaser or the DOM.

// ---------- primitives ----------
/** x increases to the right, y increases downward, (0,0) is the top-left cell. */
export interface Coord {
  readonly x: number;
  readonly y: number;
}
export type Direction = 'up' | 'down' | 'left' | 'right';
export const DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

export type Difficulty = 'easy' | 'medium' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];

export type SpeciesId = string;
export type AnimalId = string;
export type PieceId = string;
export type GateId = string;
export type SpawnId = string;

// ---------- cells ----------
export type Cell =
  | { readonly kind: 'void' } // outside the board shape: not drawn, impassable
  | { readonly kind: 'wall' } // inside the shape: drawn, impassable
  | { readonly kind: 'floor' }
  | { readonly kind: 'boarding' }
  | { readonly kind: 'gate'; readonly gateId: GateId }
  | { readonly kind: 'spawn'; readonly spawnId: SpawnId }
  /** Thorn bush: passable, but an animal entering it is trapped (see THORN_STRUGGLES). */
  | { readonly kind: 'thorn' };

/** A shield lasts this long once picked up (real time; paused when the game is paused). */
export const SHIELD_MS = 8000;
/** The shield blinks for this long before it runs out. */
export const SHIELD_WARN_MS = 3000;
/** Move inputs needed to break free of a thorn bush. The freeing input does not move the animal. */
export const THORN_STRUGGLES = 4;

/**
 * Predator allies (v1.0): animals that are predators themselves. When one meets a
 * wolf it isn't simply caught: a power struggle starts, and the player must make
 * enough pushes before time runs out to drive the wolf off.
 */
export const ALLY_SPECIES: readonly string[] = ['lion', 'tiger'];
/** Time allowed for a power struggle, in milliseconds of play time. */
export const STRUGGLE_MS = 3500;
/** Pushes needed to win a power struggle: a pair is stronger than a single. */
export const STRUGGLE_PUSHES = { single: 14, pair: 10 } as const;

/** A power struggle in progress between a predator ally and a wolf (sharing one cell). */
export interface Fight {
  readonly pieceId: PieceId;
  readonly predatorId: PredatorId;
  readonly pushes: number;
  readonly needed: number;
  readonly msLeft: number;
  readonly totalMs: number;
}

export type CellKind = Cell['kind'];

export interface Board {
  readonly width: number;
  readonly height: number;
  /** Row-major: index = y * width + x */
  readonly cells: readonly Cell[];
}

// ---------- animals & pieces ----------
export interface Animal {
  readonly id: AnimalId;
  readonly species: SpeciesId;
}

export type AnimalStatus = 'queued' | 'active' | 'boarded' | 'eaten';

/** The thing that occupies a cell and moves: one animal (single) or two (pair). */
export interface Piece {
  readonly id: PieceId;
  readonly pos: Coord;
  readonly members: readonly [AnimalId] | readonly [AnimalId, AnimalId];
  /** Milliseconds of shield left. Absent = no shield. */
  readonly shieldMs?: number;
  /** Struggles left to break free of a thorn bush. Absent or 0 = free. */
  readonly trapped?: number;
}

// ---------- predators ----------
export type PredatorId = string;

/**
 * A predator foe. It cannot be selected or moved by the player. Any animal that
 * moves into it, or that it moves into, is eaten and the level is lost.
 * With a route it patrols back and forth (ping-pong) one cell per tick.
 */
export interface Predator {
  readonly id: PredatorId;
  readonly pos: Coord;
  /** Cells walked in order, then in reverse. Empty = stationary. route[0] is the start. */
  readonly route: readonly Coord[];
  readonly routeIndex: number;
  readonly heading: 1 | -1;
  /** Starts chasing once an animal is lined up with it (same row or column, clear sight). */
  readonly pursue: boolean;
  /**
   * True once a pursuer has spotted an animal. Since v1.33 it gives up (false again)
   * when no animal off the arrival points and the ark is within CHASE_RANGE steps.
   */
  readonly pursuing: boolean;
  /** Where it started: a hunter that gives up walks back here to sleep (v1.33). */
  readonly home?: Coord;
}

// ---------- gates ----------
export type GateCheck = 'enter' | 'exit' | 'both';

export interface GateDef {
  readonly id: GateId;
  readonly check: GateCheck;
  /** Optional override of the player's difficulty setting. */
  readonly difficulty?: Difficulty;
}

// ---------- questions ----------
export interface Question {
  readonly id: string;
  readonly difficulty: Difficulty;
  readonly prompt: string;
  readonly choices: readonly string[]; // 2–4
  readonly correctIndex: number;
  /** Where the answer can be checked, e.g. "Genesis 8:11". Not shown in game. */
  readonly source?: string;
}

export type GatePhase = 'exit' | 'enter';

export interface PendingQuestion {
  readonly questionId: string;
  readonly gateId: GateId;
  readonly phase: GatePhase;
  readonly move: { readonly pieceId: PieceId; readonly dir: Direction };
  /** Gate checks still to pass after this one (adjacent-gates case). */
  readonly remaining: readonly GatePhase[];
}

// ---------- level (authoring format, JSON) ----------
export interface LevelData {
  readonly id: string;
  readonly name: string;
  /** Optional one-line hint shown when the level starts. */
  readonly intro?: string;
  /** Backdrop behind the board (v1.14): meadow, mountain, forest, bramble, savanna, storm or flood. */
  readonly theme?: string;
  /** A coach that shows hand-gesture hints instead of an intro popup (v1.14). */
  readonly tutorial?: 'basics';
  /** ASCII rows. See LEGEND in level/parseLevel.ts. */
  readonly map: readonly string[];
  readonly gates?: readonly (GateDef & { readonly at: Coord })[];
  readonly spawns?: readonly { readonly id: SpawnId; readonly at: Coord; readonly queue: readonly AnimalId[] }[];
  readonly animals: readonly Animal[];
  readonly initialPieces?: readonly { readonly animal: AnimalId; readonly at: Coord }[];
  /** Predator foes. `route` (optional) must start at `at`; consecutive cells must be adjacent. */
  readonly predators?: readonly {
    readonly id: PredatorId;
    readonly at: Coord;
    readonly route?: readonly Coord[];
    /** Chase animals once one lines up with this predator. */
    readonly pursue?: boolean;
    /**
     * Walks the same cells as another predator on purpose (v1.51), e.g. a mirror
     * image of it on the same row: the validator allows the shared route.
     */
    readonly sharesRoute?: boolean;
  }[];
  /** Shield pickups lying on the board. */
  readonly shields?: readonly { readonly id: string; readonly at: Coord }[];
  /** Patrols keep moving while a gate question is open (default false: they freeze). */
  readonly patrolDuringQuestions?: boolean;
  /** Milliseconds per patrol step for this level (game layer only; default 900). */
  readonly patrolIntervalMs?: number;
  /** Default: every species present in the level. */
  readonly requiredSpecies?: readonly SpeciesId[];
}

// ---------- runtime state ----------
export interface GameState {
  readonly levelId: string;
  readonly board: Board;
  readonly gates: Readonly<Record<GateId, GateDef>>;
  readonly animals: Readonly<Record<AnimalId, Animal>>;
  readonly animalStatus: Readonly<Record<AnimalId, AnimalStatus>>;
  readonly pieces: Readonly<Record<PieceId, Piece>>;
  readonly predators: Readonly<Record<PredatorId, Predator>>;
  readonly patrolDuringQuestions: boolean;
  /** Shield pickups still on the board. */
  readonly shields: Readonly<Record<string, Coord>>;
  readonly spawnQueues: Readonly<Record<SpawnId, readonly AnimalId[]>>;
  readonly spawnAt: Readonly<Record<SpawnId, Coord>>;
  readonly required: readonly AnimalId[];
  readonly difficulty: Difficulty;
  readonly pending: PendingQuestion | null;
  readonly recentQuestionIds: readonly string[];
  /** Seeded RNG state, so question selection is deterministic and testable. */
  readonly rngState: number;
  readonly moveCount: number;
  readonly status: 'playing' | 'won' | 'lost';
  /** A power struggle in progress (v1.0). While set, only pushes and time count. */
  readonly fight: Fight | null;
}

// ---------- actions & events ----------
export type Action =
  | { readonly type: 'move'; readonly pieceId: PieceId; readonly dir: Direction }
  | { readonly type: 'answer'; readonly choiceIndex: number }
  | { readonly type: 'cancelQuestion' }
  /** Advances patrolling predators one step. Dispatched on a timer by the game layer. */
  | { readonly type: 'tick' }
  /** Real time passing, for shield timers. Dispatched by the game layer while playing. */
  | { readonly type: 'elapse'; readonly ms: number }
  /** One push in a power struggle (a tap, or ←/→). */
  | { readonly type: 'push' };

export type BlockReason =
  | 'noSuchPiece'
  | 'outOfBounds'
  | 'impassable'
  | 'pairFull'
  | 'speciesMismatch'
  | 'awaitingAnswer'
  | 'levelOver';

export type GameEvent =
  | { readonly type: 'moved'; readonly pieceId: PieceId; readonly from: Coord; readonly to: Coord }
  | { readonly type: 'blocked'; readonly pieceId: PieceId; readonly reason: BlockReason }
  | { readonly type: 'merged'; readonly into: PieceId; readonly absorbed: PieceId; readonly at: Coord }
  | { readonly type: 'boarded'; readonly pieceId: PieceId; readonly animals: readonly AnimalId[]; readonly at: Coord }
  | { readonly type: 'spawned'; readonly pieceId: PieceId; readonly animal: AnimalId; readonly at: Coord }
  | { readonly type: 'questionAsked'; readonly questionId: string; readonly gateId: GateId; readonly phase: GatePhase }
  | { readonly type: 'questionAnswered'; readonly questionId: string; readonly correct: boolean; readonly gateId: GateId }
  | { readonly type: 'questionCancelled' }
  | { readonly type: 'predatorMoved'; readonly predatorId: PredatorId; readonly from: Coord; readonly to: Coord }
  | { readonly type: 'eaten'; readonly pieceId: PieceId; readonly animals: readonly AnimalId[]; readonly predatorId: PredatorId; readonly at: Coord }
  | { readonly type: 'shieldPicked'; readonly pieceId: PieceId; readonly shieldId: string; readonly at: Coord }
  | { readonly type: 'shieldBlocked'; readonly pieceId: PieceId; readonly predatorId: PredatorId; readonly at: Coord }
  | { readonly type: 'shieldExpired'; readonly pieceId: PieceId }
  | { readonly type: 'trapped'; readonly pieceId: PieceId; readonly at: Coord }
  | { readonly type: 'struggled'; readonly pieceId: PieceId; readonly remaining: number }
  | { readonly type: 'freed'; readonly pieceId: PieceId }
  | { readonly type: 'predatorSpotted'; readonly predatorId: PredatorId; readonly pieceId: PieceId }
  /** A hunter with nothing in range stops chasing and goes back to sleep (v1.33). */
  | { readonly type: 'predatorGaveUp'; readonly predatorId: PredatorId }
  | { readonly type: 'fightStarted'; readonly pieceId: PieceId; readonly predatorId: PredatorId; readonly at: Coord; readonly needed: number; readonly ms: number }
  | { readonly type: 'pushed'; readonly pieceId: PieceId; readonly pushes: number; readonly needed: number }
  | { readonly type: 'fightWon'; readonly pieceId: PieceId; readonly predatorId: PredatorId; readonly at: Coord }
  | { readonly type: 'lost' }
  | { readonly type: 'won' };

export interface EngineContext {
  readonly questions: readonly Question[];
  /** Custom runs (v1.4): draw from all of `questions`, whatever their difficulty. */
  readonly anyDifficulty?: boolean;
  /** Undiscovered questions (v1.33): picked twice as often as ones already seen. */
  readonly isNew?: (questionId: string) => boolean;
}

export interface StepResult {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
}
