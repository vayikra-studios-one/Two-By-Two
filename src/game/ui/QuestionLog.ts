import { TESTING } from '../../env';
import type { Difficulty, Question } from '../../core';
import { audio } from '../audio/AudioEngine';
import { library } from './library';
import { matchesSearch, searchWords } from './logSearch';
import { questionHistory } from './history';
import { questionProgress, revealAllQuestions } from './progress';

type Filter = 'all' | Difficulty;
import { tapWord } from './deviceWords';
import { nearColour } from './colours';
/** Which questions to list: all, favourites, an automatic collection, or one of the player's (by id). */
type View = 'all' | 'favourites' | string;

/**
 * Automatic collections (v1.9): kept up to date by the game, not editable.
 * Their ids can't clash with the player's own (c1, c2, ...).
 */
interface SmartView {
  readonly id: string;
  readonly label: string;
  readonly has: (id: string) => boolean;
  readonly empty: string;
}
const SMART_VIEWS: readonly SmartView[] = [
  {
    id: 'undiscovered',
    label: 'Undiscovered',
    has: (id) => !questionProgress.isRevealed(id),
    empty: 'You have discovered every question here.',
  },
  {
    id: 'recent-wrong',
    label: 'Recently Incorrect',
    has: (id) => questionHistory.lastResult(id) === 'wrong',
    empty: 'Nothing here: every question you got wrong, you have since answered correctly.',
  },
  {
    id: 'recent-right',
    label: 'Recently Correct',
    has: (id) => questionHistory.lastResult(id) === 'correct',
    empty: 'Questions you answer correctly will appear here.',
  },
  {
    id: 'recent-played',
    label: 'Recently Played',
    has: (id) => questionHistory.recentlyPlayed(id),
    empty: 'Questions that come up in your last 10 runs will appear here.',
  },
];
const smartView = (id: string) => SMART_VIEWS.find((v) => v.id === id);
/** Testing build (v1.57): Recently Played comes first, between Favourites and Undiscovered. */
const SMART_ORDER: readonly SmartView[] = TESTING
  ? [smartView('recent-played')!, ...SMART_VIEWS.filter((v) => v.id !== 'recent-played')]
  : SMART_VIEWS;

/** Star spin (1.2 s), shrink back (0.3 s) and the bloom from the end of the spin (0.6 s). */
const STAR_BURST_MS = 1800;

const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/**
 * Question log: every question in the bank with its choices, the correct answer
 * in green, and the Bible passage it is based on. Questions stay hidden until the
 * player has answered them at a gate (or "Reveal all" is pressed for testing).
 *
 * v1.4: search (any word), difficulty filter, favourites (★ beside the verse) and
 * the player's own named collections of discovered questions.
 */
export class QuestionLog {
  private filter: Filter = 'all';
  private view: View = 'all';
  private words: string[] = [];
  /** The card whose collection picker is open. */
  private picking: string | null = null;
  /** Stars just favourited, and when, for their spin and bloom (v1.10). Several can play at once. */
  private readonly starBursts = new Map<string, number>();
  private readonly root = document.getElementById('log')!;
  private readonly list = document.getElementById('log-list')!;
  /** The log scrolls as a whole (v1.4). */
  private readonly panel = document.querySelector('#log .log-panel') as HTMLElement;
  private readonly count = document.getElementById('log-count')!;
  private readonly search = document.getElementById('log-search') as HTMLInputElement;
  private readonly newForm = document.getElementById('log-new') as HTMLFormElement;
  private readonly newName = document.getElementById('log-new-name') as HTMLInputElement;
  /** 'create' or the id of the collection being renamed. */
  private formMode: 'create' | string = 'create';

  constructor(
    private readonly questions: readonly Question[],
    private readonly onClose: () => void,
  ) {
    document.getElementById('log-close')!.addEventListener('click', () => this.close());
    // Testing build only (v1.54: left out of the live build altogether).
    if (TESTING) {
      document.getElementById('log-reveal')!.addEventListener('click', () => revealAllQuestions(this.questions.map((q) => q.id)));
      document.getElementById('log-reset')!.addEventListener('click', () => {
        questionHistory.reset();
        questionProgress.reset();
      });
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-log-filter]').forEach((b) =>
      b.addEventListener('click', () => {
        this.filter = b.dataset.logFilter as Filter;
        this.root.querySelectorAll('[data-log-filter]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        this.render();
      }),
    );
    this.search.addEventListener('input', () => {
      this.words = searchWords(this.search.value);
      this.render();
    });
    // Collections: the chips above the list, and the create / rename form.
    document.getElementById('log-views')!.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.view === 'new') return this.openForm('create');
      this.view = b.dataset.view!;
      this.render();
    });
    this.newForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (this.formMode === 'create') this.view = library.create(this.newName.value).id;
      else library.rename(this.formMode, this.newName.value);
      this.closeForm();
    });
    document.getElementById('log-new-cancel')!.addEventListener('click', () => this.closeForm());
    document.getElementById('log-rename')!.addEventListener('click', () => this.openForm(this.view));
    document.getElementById('log-delete')!.addEventListener('click', () => {
      const c = library.get(this.view);
      if (!c) return;
      const btn = document.getElementById('log-delete')!;
      // Two taps to delete: the first asks to confirm (no browser dialog).
      if (btn.dataset.confirm !== c.id) {
        btn.dataset.confirm = c.id;
        btn.textContent = `${TESTING ? tapWord() : 'Tap'} again to delete "${c.name}"`;
        return;
      }
      delete btn.dataset.confirm;
      library.remove(c.id);
      this.view = 'all';
      this.render();
    });
    // Stars and collection pickers on the cards.
    this.list.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!b) return;
      const id = b.dataset.q!;
      if (b.dataset.act === 'star') {
        // Favouriting (not un-favouriting) plays the star's spin and bloom.
        if (!library.isFavourite(id)) {
          this.starBursts.set(id, performance.now());
          audio.twinkle(); // v1.37
        } else audio.popClose(); // v1.45
        if (library.isFavourite(id)) this.starBursts.delete(id);
        library.toggleFavourite(id);
      }
      else if (b.dataset.act === 'pick') {
        this.picking = this.picking === id ? null : id;
        this.render();
      } else if (b.dataset.act === 'collect') library.toggle(b.dataset.c!, id);
    });
    questionProgress.onChange(() => this.isOpen && this.render());
    library.onChange(() => this.isOpen && this.render());
    questionHistory.onChange(() => this.isOpen && this.render());
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    this.render();
    this.root.hidden = false;
    this.panel.scrollTop = 0;
  }

  close(): void {
    this.closeForm(false);
    this.root.hidden = true;
    this.onClose();
  }

  private openForm(mode: 'create' | string): void {
    this.formMode = mode;
    this.newName.value = mode === 'create' ? '' : (library.get(mode)?.name ?? '');
    (this.newForm.querySelector('button[type=submit]') as HTMLButtonElement).textContent = mode === 'create' ? 'Create' : 'Rename';
    this.newForm.hidden = false;
    this.newName.focus();
  }

  private closeForm(rerender = true): void {
    this.newForm.hidden = true;
    if (rerender) this.render();
  }

  /** Questions to list, after every filter. */
  private shown(): Question[] {
    const smart = smartView(this.view);
    const coll = this.view !== 'all' && this.view !== 'favourites' && !smart ? library.get(this.view) : undefined;
    if (this.view !== 'all' && this.view !== 'favourites' && !smart && !coll) this.view = 'all';
    return this.questions.filter((q) => {
      if (this.filter !== 'all' && q.difficulty !== this.filter) return false;
      if (this.view === 'favourites' && !library.isFavourite(q.id)) return false;
      if (smart && !smart.has(q.id)) return false;
      if (coll && !coll.ids.includes(q.id)) return false;
      return matchesSearch(q, this.words, questionProgress.isRevealed(q.id));
    });
  }

  private render(): void {
    this.renderViews();
    const scroll = this.panel.scrollTop;
    const shown = this.shown();
    const pool = this.questions.filter((q) => this.filter === 'all' || q.difficulty === this.filter);
    const found = pool.filter((q) => questionProgress.isRevealed(q.id)).length;
    const parts = [`${found} of ${pool.length} questions discovered`];
    if (this.words.length || this.view !== 'all') parts.push(`showing ${shown.length}`);
    this.count.textContent = parts.join(' · ');
    if (TESTING) {
      // v1.57: the count in bold, the number found coloured by how close it is to all
      // of them (orange, yellow, green), gold once every question is discovered.
      const strong = el('strong', 'log-count-main');
      const n = el('span', 'log-found', String(found));
      const all = found === pool.length && pool.length > 0;
      n.classList.toggle('gold', all);
      if (!all) n.style.color = nearColour(pool.length ? found / pool.length : 0);
      strong.append(n, ` of ${pool.length} questions discovered`);
      this.count.replaceChildren(strong);
      if (this.words.length || this.view !== 'all') this.count.append(` · showing ${shown.length}`);
    }

    const frag = document.createDocumentFragment();
    if (shown.length === 0) {
      const empty = el('li', 'log-empty');
      const smart = smartView(this.view);
      empty.textContent = smart
        ? this.words.length
          ? 'No discovered questions here match your search.'
          : smart.empty
        : this.view === 'favourites'
          ? `No favourites here yet. ${TESTING ? tapWord() : 'Tap'} the ☆ beside a verse to add one.`
          : this.view !== 'all'
            ? `This collection has no questions here yet. ${TESTING ? tapWord() : 'Tap'} "Add to collection" on a discovered question to add it.`
            : this.words.length
              ? 'No discovered questions match your search.'
              : 'No questions.';
      frag.appendChild(empty);
    }
    shown.forEach((q) => frag.appendChild(this.card(q, this.questions.indexOf(q) + 1)));
    this.list.replaceChildren(frag);
    this.panel.scrollTop = scroll;
  }

  private renderViews(): void {
    const views = document.getElementById('log-views')!;
    const chip = (view: string, label: string, n?: number) => {
      const b = el('button', 'view-chip');
      b.type = 'button';
      b.dataset.view = view;
      b.setAttribute('role', view === 'new' ? 'button' : 'radio');
      if (view !== 'new') b.setAttribute('aria-checked', String(this.view === view));
      b.textContent = n === undefined ? label : `${label} (${n})`;
      return b;
    };
    views.replaceChildren(
      chip('all', 'All questions'),
      chip('favourites', '★ Favourites', library.favourites().length),
      ...SMART_ORDER.map((v) => {
        const b = chip(v.id, v.label, this.questions.filter((q) => v.has(q.id)).length);
        b.classList.add('smart');
        b.title = 'Kept up to date automatically';
        return b;
      }),
      ...library.collections().map((c) => chip(c.id, c.name, c.ids.length)),
      chip('new', '+ New collection'),
    );
    // Testing build (v1.57): "+ New collection" is a green button.
    if (TESTING) views.querySelector('[data-view="new"]')?.classList.add('new-green');
    const isCollection = !!library.get(this.view);
    document.getElementById('log-view-tools')!.hidden = !isCollection;
    const del = document.getElementById('log-delete')!;
    if (del.dataset.confirm !== this.view) {
      delete del.dataset.confirm;
      del.textContent = 'Delete collection';
    }
  }

  private card(q: Question, n: number): HTMLElement {
    const revealed = questionProgress.isRevealed(q.id);
    const li = el('li', `log-card${revealed ? '' : ' hidden-q'}`);

    const head = el('div', 'log-head');
    head.append(el('span', 'log-num', `${n}`), el('span', `log-diff ${q.difficulty}`, DIFFICULTY_LABEL[q.difficulty]));
    if (revealed) {
      // Favourite star, just left of the verse.
      const fav = library.isFavourite(q.id);
      const star = el('button', `log-star${fav ? ' on' : ''}`);
      star.dataset.sfx = 'none'; // the log plays its own: a twinkle, or a soft click off (v1.37)
      star.appendChild(el('span', 'log-star-glyph', fav ? '★' : '☆'));
      const burstAt = this.starBursts.get(q.id);
      if (fav && burstAt !== undefined) {
        const elapsed = performance.now() - burstAt;
        if (elapsed < STAR_BURST_MS) {
          // A redraw mid-animation (such as favouriting another star) carries on from where it was.
          star.classList.add('burst');
          star.style.setProperty('--burst-delay', `${-elapsed}ms`);
        } else this.starBursts.delete(q.id);
      }
      star.type = 'button';
      star.dataset.act = 'star';
      star.dataset.q = q.id;
      star.dataset.sfx = 'none';
      star.setAttribute('aria-pressed', String(fav));
      star.setAttribute('aria-label', fav ? 'Remove from favourites' : 'Add to favourites');
      head.append(star, el('span', 'log-source', q.source ?? 'General knowledge'));
    }
    li.appendChild(head);

    if (!revealed) {
      const seen = questionHistory.recentlyPlayed(q.id);
      li.appendChild(
        el(
          'p',
          'log-prompt',
          // Testing build (v1.56, full stop v1.57): "Question not yet discovered."
          TESTING
            ? seen
              ? 'Question not yet discovered. It came up recently but wasn\'t answered.'
              : 'Question not yet discovered.'
            : seen
              ? 'This came up recently but wasn\'t answered. Answer it at a gate to add it to your log.'
              : 'Answer this question at a gate to add it to your log.',
        ),
      );
      return li;
    }
    li.appendChild(el('p', 'log-prompt', q.prompt));

    // Same look as the gate question, with the correct answer in green.
    const choices = el('div', 'choices log-choices');
    q.choices.forEach((text, i) => {
      const c = el('div', `choice${i === q.correctIndex ? ' correct' : ''}`);
      c.append(el('span', 'key', String(i + 1)), el('span', undefined, text));
      if (i === q.correctIndex) c.setAttribute('aria-label', `${text} (correct answer)`);
      choices.appendChild(c);
    });
    li.appendChild(choices);

    // Add to / remove from collections.
    const inCount = library.collections().filter((c) => c.ids.includes(q.id)).length;
    // v1.35: a real button; green once the question is in a collection.
    const pick = el(
      'button',
      `secondary-btn small-btn log-pick${inCount ? ' in' : ''}`,
      inCount ? `In ${inCount} collection${inCount === 1 ? '' : 's'} ▾` : 'Add to collection',
    );
    pick.type = 'button';
    pick.dataset.act = 'pick';
    pick.dataset.q = q.id;
    pick.setAttribute('aria-expanded', String(this.picking === q.id));
    li.appendChild(pick);
    if (this.picking === q.id) {
      const box = el('div', 'log-picker');
      const cols = library.collections();
      if (cols.length === 0) box.appendChild(el('p', 'log-picker-empty', 'No collections yet. Use "+ New collection" above.'));
      for (const c of cols) {
        const on = c.ids.includes(q.id);
        const b = el('button', `view-chip${on ? ' on' : ''}`, `${on ? '✓ ' : ''}${c.name}`);
        b.type = 'button';
        b.dataset.act = 'collect';
        b.dataset.q = q.id;
        b.dataset.c = c.id;
        b.setAttribute('aria-pressed', String(on));
        box.appendChild(b);
      }
      li.appendChild(box);
    }
    return li;
  }
}
