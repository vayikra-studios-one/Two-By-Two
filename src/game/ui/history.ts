/**
 * What happened to each question (v1.9), for the log's automatic collections:
 * - the result of the last time it was answered (right or wrong), and
 * - the play session it last came up in, answered or not.
 * A play session starts each time the player starts a run from the level list
 * (choosing the level and difficulty they set out with). "Recently played" is the
 * last 10 sessions.
 * Kept in this browser's localStorage, guarded like the rest of progress.
 */
export type LastResult = 'correct' | 'wrong';
interface Saved {
  session: number;
  results: Record<string, LastResult>;
  played: Record<string, number>;
}

const KEY = 'two-by-two:question-history';
export const RECENT_SESSIONS = 10;

let data: Saved = load();
const listeners: (() => void)[] = [];

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const session = Number.isInteger(raw.session) && raw.session! > 0 ? raw.session! : 1;
    const results: Record<string, LastResult> = {};
    for (const [id, r] of Object.entries(raw.results ?? {})) if (r === 'correct' || r === 'wrong') results[id] = r;
    const played: Record<string, number> = {};
    for (const [id, s] of Object.entries(raw.played ?? {})) if (Number.isInteger(s)) played[id] = s as number;
    return { session, results, played };
  } catch {
    return { session: 1, results: {}, played: {} };
  }
}

function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* kept in memory only */
  }
  for (const l of listeners) l();
}

export const questionHistory = {
  /** A new run was started from the level list. */
  startSession(): void {
    data = { ...data, session: data.session + 1 };
    save();
  },
  /** A question came up at a gate. */
  asked(id: string): void {
    if (data.played[id] === data.session) return;
    data = { ...data, played: { ...data.played, [id]: data.session } };
    save();
  },
  /** A question was answered: its last result replaces any earlier one. */
  answered(id: string, correct: boolean): void {
    data = {
      ...data,
      results: { ...data.results, [id]: correct ? 'correct' : 'wrong' },
      played: { ...data.played, [id]: data.session },
    };
    save();
  },
  lastResult: (id: string): LastResult | undefined => data.results[id],
  /** Came up in this session or one of the 9 before it. */
  recentlyPlayed: (id: string): boolean => {
    const s = data.played[id];
    return s !== undefined && s > data.session - RECENT_SESSIONS;
  },
  reset(): void {
    data = { session: 1, results: {}, played: {} };
    save();
  },
  onChange(fn: () => void): void {
    listeners.push(fn);
  },
};
