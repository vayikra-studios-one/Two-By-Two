import { MODES, type ModeRules, type PlayDifficulty, type Run } from '../../core';

/**
 * Saving the player's progress (v1.19).
 *
 * Everything the player earns has its own key in this browser's localStorage
 * (all start with "two-by-two"): unlocked levels, discovered questions,
 * favourites and collections, question history, Custom settings, sound
 * settings, and (new in v1.19) the run in progress and the chosen difficulty.
 * Updates to the game never clear these: every loader keeps what it can read
 * and fills in defaults for anything missing, and `migrate` is where a future
 * change of format would convert old data rather than drop it.
 *
 * localStorage belongs to one web address in one browser, so progress can't
 * follow a player to a different address or device by itself. A save code
 * (`exportProgress` / `importProgress`) carries it across.
 */
export const SAVE_VERSION = 1;
const PREFIX = 'two-by-two';
const VERSION_KEY = 'two-by-two:save-version';
const RUN_KEY = 'two-by-two:run';
const DIFFICULTY_KEY = 'two-by-two:difficulty';
const CODE_PREFIX = 'TWOBYTWO-SAVE-1:';

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function set(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: progress lasts for this visit only */
  }
}

/** Run once at start-up, before anything loads. Converts older saves; never deletes them. */
export function migrate(): void {
  const v = Number(get(VERSION_KEY) ?? 0);
  // v0 (before v1.19) used the same keys and formats as v1, so nothing to convert yet.
  if (v < SAVE_VERSION) set(VERSION_KEY, String(SAVE_VERSION));
}

/**
 * Asks the browser to keep this site's storage even when space runs low or the
 * site isn't visited for a while (some browsers, Safari especially, otherwise
 * clear it). Browsers may say no; nothing else depends on it.
 */
export function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.().catch(() => undefined);
  } catch {
    /* not supported */
  }
}

// ---------------------------------------------------------------- the run in progress

export interface SavedRun {
  readonly run: Run;
  /** A Custom run's question ids, fixed when it started. */
  readonly poolIds?: readonly string[];
}

const isMode = (m: unknown): m is PlayDifficulty => typeof m === 'string' && (m in MODES || m === 'custom');

function validRules(r: unknown): r is ModeRules {
  if (!r || typeof r !== 'object') return false;
  const x = r as Record<string, unknown>;
  return typeof x.label === 'string' && Number.isInteger(x.lives) && (x.lives as number) >= 1 && typeof x.predatorTimeFactor === 'number';
}

/** The saved run, if there is one that still fits this version of the game. */
export function loadRun(levelCount: number): SavedRun | null {
  try {
    const raw = JSON.parse(get(RUN_KEY) ?? 'null') as { run?: Partial<Run>; poolIds?: unknown } | null;
    const r = raw?.run;
    if (!r || !isMode(r.mode)) return null;
    if (!Number.isInteger(r.level) || r.level! < 1) return null;
    if (!Number.isInteger(r.lives) || r.lives! < 1) return null;
    if (r.mode === 'custom' && !validRules(r.custom)) return null;
    const maxLives = r.custom?.lives ?? MODES[r.mode as Exclude<PlayDifficulty, 'custom'>]?.lives ?? 99;
    const run: Run = {
      mode: r.mode,
      ...(r.custom ? { custom: r.custom } : {}),
      // If a level was removed in an update, carry on from the last one.
      level: Math.min(r.level!, levelCount),
      lives: Math.min(r.lives!, maxLives),
    };
    const poolIds = Array.isArray(raw.poolIds) ? raw.poolIds.filter((x): x is string => typeof x === 'string') : undefined;
    return { run, poolIds };
  } catch {
    return null;
  }
}

export function saveRun(saved: SavedRun | null): void {
  set(RUN_KEY, saved ? JSON.stringify(saved) : null);
}

// ---------------------------------------------------------------- the chosen difficulty

export function loadDifficulty(): PlayDifficulty | null {
  const d = get(DIFFICULTY_KEY);
  return isMode(d) ? d : null;
}

export function saveDifficulty(d: PlayDifficulty): void {
  set(DIFFICULTY_KEY, d);
}

// ---------------------------------------------------------------- save codes

/** Every saved key of this game, with its value. */
function allSaved(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) {
        const v = localStorage.getItem(k);
        if (v !== null) out[k] = v;
      }
    }
  } catch {
    /* nothing readable */
  }
  return out;
}

const toBase64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const fromBase64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

/** A code holding all of this player's progress, to paste into the game elsewhere. */
export function exportProgress(): string {
  return CODE_PREFIX + toBase64(JSON.stringify({ v: SAVE_VERSION, data: allSaved() }));
}

/**
 * Replaces this browser's progress with a save code's. Returns how many saved
 * items it restored, or an error message for a code that isn't one.
 */
export function importProgress(code: string): { ok: true; count: number } | { ok: false; error: string } {
  const text = code.trim().replace(/\s+/g, '');
  if (!text.startsWith(CODE_PREFIX)) return { ok: false, error: "That isn't a Two By Two save code." };
  let parsed: { v?: unknown; data?: unknown };
  try {
    parsed = JSON.parse(fromBase64(text.slice(CODE_PREFIX.length))) as typeof parsed;
  } catch {
    return { ok: false, error: 'That save code is incomplete. Copy the whole code and try again.' };
  }
  if (!parsed.data || typeof parsed.data !== 'object') return { ok: false, error: 'That save code has no progress in it.' };
  const entries = Object.entries(parsed.data as Record<string, unknown>).filter(
    (e): e is [string, string] => e[0].startsWith(PREFIX) && typeof e[1] === 'string',
  );
  if (entries.length === 0) return { ok: false, error: 'That save code has no progress in it.' };
  for (const k of Object.keys(allSaved())) set(k, null);
  for (const [k, v] of entries) set(k, v);
  migrate();
  return { ok: true, count: entries.length };
}
