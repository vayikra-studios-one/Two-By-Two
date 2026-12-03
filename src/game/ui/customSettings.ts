import { customPool, customRules, DEFAULT_CUSTOM, type CheckpointChoice, type Difficulty, type ModeRules, type Question } from '../../core';
import { library } from './library';

/**
 * The player's Custom difficulty settings (v1.4), kept in localStorage.
 * Question sources: the Easy / Medium / Hard banks as presets, favourites, and
 * any of the player's collections. Wolf speed is fixed at normal for now.
 */
export const FAVOURITES = 'favourites';

export interface CustomSettings {
  presets: Difficulty[];
  /** Collection ids, and/or FAVOURITES. */
  sources: string[];
  lives: number;
  checkpoints: CheckpointChoice;
}

const KEY = 'two-by-two:custom';
const DEFAULTS: CustomSettings = { presets: ['easy', 'medium', 'hard'], sources: [], lives: DEFAULT_CUSTOM.lives, checkpoints: DEFAULT_CUSTOM.checkpoints };

let settings: CustomSettings = load();
const listeners: (() => void)[] = [];

function load(): CustomSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<CustomSettings> | null;
    if (!raw) return { ...DEFAULTS };
    const cp = raw.checkpoints;
    const checkpoints: CheckpointChoice =
      cp && (cp.kind === 'every5' || cp.kind === 'every10' || cp.kind === 'none')
        ? { kind: cp.kind }
        : cp && cp.kind === 'levels' && Array.isArray(cp.levels)
          ? { kind: 'levels', levels: cp.levels.filter((n) => Number.isInteger(n)) }
          : DEFAULTS.checkpoints;
    return {
      presets: Array.isArray(raw.presets) ? raw.presets.filter((d): d is Difficulty => ['easy', 'medium', 'hard'].includes(d)) : DEFAULTS.presets,
      sources: Array.isArray(raw.sources) ? raw.sources.filter((x) => typeof x === 'string') : [],
      lives: typeof raw.lives === 'number' ? raw.lives : DEFAULTS.lives,
      checkpoints,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export const custom = {
  get: (): CustomSettings => settings,
  set(patch: Partial<CustomSettings>): void {
    settings = { ...settings, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      /* kept in memory only */
    }
    for (const l of listeners) l();
  },
  onChange(fn: () => void): void {
    listeners.push(fn);
  },
  /** The run rules these settings give. */
  rules(): ModeRules {
    return customRules({ lives: settings.lives, checkpoints: settings.checkpoints, predatorTimeFactor: 1 });
  },
  /** The question pool these settings give (each question once, however many sources hold it). */
  pool(bank: readonly Question[]): Question[] {
    const sources = settings.sources
      .map((s) => (s === FAVOURITES ? library.favourites() : library.get(s)?.ids))
      .filter((ids): ids is readonly string[] => !!ids);
    return customPool(bank, settings.presets, sources);
  },
};
