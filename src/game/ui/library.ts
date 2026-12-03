/**
 * The player's favourites and named collections of questions (v1.4). Kept in this
 * browser's localStorage, guarded like the rest of progress: without storage they
 * last until the page is reloaded.
 */
export interface Collection {
  readonly id: string;
  readonly name: string;
  readonly ids: readonly string[];
}
interface Saved {
  favourites: string[];
  collections: Collection[];
}

const KEY = 'two-by-two:library';
export const MAX_COLLECTION_NAME = 40;

let data: Saved = load();
const listeners: (() => void)[] = [];

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>;
    const favourites = Array.isArray(raw.favourites) ? raw.favourites.filter((x) => typeof x === 'string') : [];
    const collections = Array.isArray(raw.collections)
      ? raw.collections
          .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && Array.isArray(c.ids))
          .map((c) => ({ id: c.id, name: c.name, ids: c.ids.filter((x) => typeof x === 'string') }))
      : [];
    return { favourites, collections };
  } catch {
    return { favourites: [], collections: [] };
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

const cleanName = (name: string, fallback: string) => name.replace(/\s+/g, ' ').trim().slice(0, MAX_COLLECTION_NAME) || fallback;

export const library = {
  isFavourite: (id: string): boolean => data.favourites.includes(id),
  favourites: (): readonly string[] => data.favourites,
  toggleFavourite(id: string): void {
    data = {
      ...data,
      favourites: data.favourites.includes(id) ? data.favourites.filter((x) => x !== id) : [...data.favourites, id],
    };
    save();
  },

  collections: (): readonly Collection[] => data.collections,
  get: (id: string): Collection | undefined => data.collections.find((c) => c.id === id),
  create(name: string): Collection {
    let n = 1;
    while (data.collections.some((c) => c.id === `c${n}`)) n++;
    const c: Collection = { id: `c${n}`, name: cleanName(name, `Collection ${data.collections.length + 1}`), ids: [] };
    data = { ...data, collections: [...data.collections, c] };
    save();
    return c;
  },
  rename(id: string, name: string): void {
    data = { ...data, collections: data.collections.map((c) => (c.id === id ? { ...c, name: cleanName(name, c.name) } : c)) };
    save();
  },
  remove(id: string): void {
    data = { ...data, collections: data.collections.filter((c) => c.id !== id) };
    save();
  },
  has: (collectionId: string, questionId: string): boolean =>
    !!data.collections.find((c) => c.id === collectionId)?.ids.includes(questionId),
  toggle(collectionId: string, questionId: string): void {
    data = {
      ...data,
      collections: data.collections.map((c) =>
        c.id !== collectionId
          ? c
          : { ...c, ids: c.ids.includes(questionId) ? c.ids.filter((x) => x !== questionId) : [...c.ids, questionId] },
      ),
    };
    save();
  },
  onChange(fn: () => void): void {
    listeners.push(fn);
  },
  /** For tests. */
  _reset(): void {
    data = { favourites: [], collections: [] };
  },
};
