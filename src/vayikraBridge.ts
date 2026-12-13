/**
 * Keeps this game's progress with the player's VAYIKRa account when it is played inside the
 * VAYIKRa app (app.vayikramedia.com and the phone apps). Played on its own, this does nothing.
 *
 * The app and the game talk by window.postMessage (the app's docs/studio-games.md):
 *   game → app  { vayikra: 1, type: 'ready' }
 *   app → game  { vayikra: 1, type: 'load', state, updatedAt }   what the account has kept
 *   game → app  { vayikra: 1, type: 'save', total, completed, state, updatedAt }
 *
 * "state" is every localStorage value whose name starts with PREFIX, so whatever the game saves is
 * carried to the player's other devices. When the account's copy is newer than this browser's, it
 * replaces this browser's and the game starts again with it.
 */
const PREFIX = 'two-by-two:';
const STAMP = `${PREFIX}vayikra-updated`;
/** The VAYIKRa app's own addresses: the only ones this game listens to or tells its progress. */
const APP = /^(https:\/\/(app\.)?vayikramedia\.com|https:\/\/[a-z0-9-]+-vayikra-media\.vercel\.app|capacitor:\/\/localhost|https?:\/\/localhost(:\d+)?)$/;

export function startVayikraBridge(opts: { total: number; completed: () => number[] }): void {
  if (window.parent === window) return; // not inside the app
  let app: string | null = null;
  let timer = 0;

  const collect = (): Record<string, string> => {
    const out: Record<string, string> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(PREFIX) && k !== STAMP) out[k] = localStorage.getItem(k) ?? '';
      }
    } catch {
      /* no storage */
    }
    return out;
  };
  const stamp = (): string | null => {
    try {
      return localStorage.getItem(STAMP);
    } catch {
      return null;
    }
  };
  const send = (): void => {
    if (!app) return;
    window.parent.postMessage(
      { vayikra: 1, type: 'save', total: opts.total, completed: opts.completed(), state: collect(), updatedAt: stamp() ?? new Date(0).toISOString() },
      app,
    );
  };

  // Every save the game makes is stamped and, a moment later, sent to the app.
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
    setItem.call(this, key, value);
    if (this === localStorage && key.startsWith(PREFIX) && key !== STAMP) {
      try {
        setItem.call(localStorage, STAMP, new Date().toISOString());
      } catch {
        /* no storage */
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(send, 400);
    }
  };

  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window.parent || !APP.test(e.origin)) return;
    const m = e.data as { vayikra?: number; type?: string; state?: unknown; updatedAt?: unknown } | null;
    if (!m || m.vayikra !== 1 || m.type !== 'load') return;
    app = e.origin;
    const theirs = typeof m.updatedAt === 'string' ? Date.parse(m.updatedAt) : NaN;
    const mine = Date.parse(stamp() ?? '');
    if (m.state && typeof m.state === 'object' && !Number.isNaN(theirs) && (Number.isNaN(mine) || theirs > mine)) {
      // The account has newer progress (from another device): use it, and start again with it.
      try {
        for (const k of Object.keys(collect())) localStorage.removeItem(k);
        for (const [k, v] of Object.entries(m.state as Record<string, unknown>)) if (k.startsWith(PREFIX) && typeof v === 'string') setItem.call(localStorage, k, v);
        setItem.call(localStorage, STAMP, new Date(theirs).toISOString());
        location.reload();
        return;
      } catch {
        /* no storage: carry on with what's here */
      }
    }
    send(); // tell the app (and the account) what this browser has
  });

  window.parent.postMessage({ vayikra: 1, type: 'ready' }, '*');
}
