import type { Difficulty } from './types';

/**
 * Run rules: lives, checkpoints and predator speed for each play difficulty.
 * Pure data and functions, so the game layer only applies the outcome.
 */
export type PlayDifficulty = Difficulty | 'expert' | 'scholar' | 'custom';
export const PLAY_DIFFICULTIES: readonly PlayDifficulty[] = ['easy', 'medium', 'hard', 'expert', 'scholar', 'custom'];

export interface ModeRules {
  readonly label: string;
  readonly lives: number;
  /** Checkpoints are level 1 plus every multiple of this. null = level 1 only (no checkpoints). */
  readonly checkpointEvery: number | null;
  /** Custom checkpoints (v1.4): exactly these levels (level 1 is always one). Overrides checkpointEvery. */
  readonly checkpointLevels?: readonly number[];
  /** Multiplier on the time a predator takes per tile (0.9 = 10% less time). */
  readonly predatorTimeFactor: number;
  /** Which question pool the gates draw from ('custom' = the player's chosen pool). */
  readonly questions: Difficulty | 'custom';
  /** Must start at level 1, and the difficulty can't change during the run. */
  readonly fixedRun: boolean;
}

/** Checkpoint choices for Custom (v1.4): the presets match the built-in modes. */
export type CheckpointChoice =
  | { readonly kind: 'every5' }
  | { readonly kind: 'every10' }
  | { readonly kind: 'none' }
  | { readonly kind: 'levels'; readonly levels: readonly number[] };

/** The player's Custom settings that affect run rules (the question pool lives in the game layer). */
export interface CustomRules {
  readonly lives: number;
  readonly checkpoints: CheckpointChoice;
  readonly predatorTimeFactor: number;
}

export const CUSTOM_LIVES = { min: 1, max: 99 } as const;
export const DEFAULT_CUSTOM: CustomRules = { lives: 5, checkpoints: { kind: 'every5' }, predatorTimeFactor: 1 };

/** Rules for a Custom run. Lives are kept within 1–99. */
export function customRules(c: CustomRules): ModeRules {
  const lives = Math.min(CUSTOM_LIVES.max, Math.max(CUSTOM_LIVES.min, Math.round(c.lives) || CUSTOM_LIVES.min));
  const cp = c.checkpoints;
  return {
    label: 'Custom',
    lives,
    checkpointEvery: cp.kind === 'every5' ? 5 : cp.kind === 'every10' ? 10 : null,
    ...(cp.kind === 'levels' ? { checkpointLevels: [...new Set([1, ...cp.levels])].sort((a, b) => a - b) } : {}),
    predatorTimeFactor: c.predatorTimeFactor,
    questions: 'custom',
    fixedRun: false,
  };
}

export const MODES: Readonly<Record<PlayDifficulty, ModeRules>> = {
  easy: { label: 'Easy', lives: 5, checkpointEvery: 5, predatorTimeFactor: 1, questions: 'easy', fixedRun: false },
  medium: { label: 'Medium', lives: 5, checkpointEvery: 5, predatorTimeFactor: 1, questions: 'medium', fixedRun: false },
  hard: { label: 'Hard', lives: 5, checkpointEvery: 5, predatorTimeFactor: 1, questions: 'hard', fixedRun: false },
  expert: { label: 'Expert', lives: 3, checkpointEvery: 10, predatorTimeFactor: 0.9, questions: 'hard', fixedRun: true },
  scholar: { label: 'Scholar', lives: 1, checkpointEvery: null, predatorTimeFactor: 0.8, questions: 'hard', fixedRun: true },
  custom: customRules(DEFAULT_CUSTOM),
};

/** A mode name, or a full set of rules (a Custom run carries its own). */
type RulesLike = PlayDifficulty | ModeRules;
const rulesOf = (m: RulesLike): ModeRules => (typeof m === 'string' ? MODES[m] : m);

/**
 * The checkpoint (a 1-based level number) a player returns to from `level`.
 * Preset checkpoints (every 5th or 10th level) never include the final level
 * (v1.15): pass the game's `levelCount` so the last level isn't one. Custom
 * chosen levels are kept exactly as chosen.
 */
export function checkpointFor(level: number, mode: RulesLike, levelCount = Infinity): number {
  const r = rulesOf(mode);
  if (r.checkpointLevels) return Math.max(1, ...r.checkpointLevels.filter((n) => n <= level));
  const every = r.checkpointEvery;
  if (!every) return 1;
  let cp = Math.floor(level / every) * every;
  if (cp >= levelCount) cp -= every;
  return Math.max(1, cp);
}

/** All checkpoint level numbers up to `levelCount`, for display (presets stop short of the last level). */
export function checkpointsUpTo(levelCount: number, mode: RulesLike): number[] {
  const r = rulesOf(mode);
  if (r.checkpointLevels) return [...new Set([1, ...r.checkpointLevels.filter((n) => n <= levelCount)])].sort((a, b) => a - b);
  const out = new Set<number>([1]);
  const every = r.checkpointEvery;
  if (every) for (let n = every; n < levelCount; n += every) out.add(n);
  return [...out];
}

export interface Run {
  readonly mode: PlayDifficulty;
  /** A Custom run's rules, fixed when the run starts (v1.4). */
  readonly custom?: ModeRules;
  /** 1-based level number being played. */
  readonly level: number;
  readonly lives: number;
}

/** The rules a run plays by. */
export function runRules(run: Pick<Run, 'mode' | 'custom'>): ModeRules {
  return run.custom ?? MODES[run.mode];
}

export function newRun(mode: PlayDifficulty, level: number, custom?: ModeRules): Run {
  const r = custom ?? MODES[mode];
  return { mode, ...(custom ? { custom } : {}), level: r.fixedRun ? 1 : level, lives: r.lives };
}

/**
 * An animal was caught. With lives left the level restarts; with none left the run
 * goes back to the last checkpoint with full lives.
 */
export function loseLife(run: Run, levelCount = Infinity): { run: Run; outcome: 'retry' | 'checkpoint' } {
  const lives = run.lives - 1;
  if (lives > 0) return { run: { ...run, lives }, outcome: 'retry' };
  return {
    run: { ...run, lives: runRules(run).lives, level: checkpointFor(run.level, runRules(run), levelCount) },
    outcome: 'checkpoint',
  };
}

/** Level cleared: carry the remaining lives on to the next level. */
export function nextLevel(run: Run): Run {
  return { ...run, level: run.level + 1 };
}
