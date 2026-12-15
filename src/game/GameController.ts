import {
  applyAction,
  checkMove,
  createGame,
  directionBetween,
  pieceAt,
  type Action,
  type Coord,
  MODES,
  type PlayDifficulty,
  type ModeRules,
  type Question,
  type Direction,
  type EngineContext,
  type GameEvent,
  type GameState,
  type LevelData,
  type PieceId,
} from '../core';
import { PATROL_INTERVAL_MS } from './view/timing';

export interface ChangeInfo {
  state: GameState;
  events: readonly GameEvent[];
  /** True when a new level was loaded or restarted: views should rebuild, not animate. */
  reset: boolean;
}

type Listener = (info: ChangeInfo) => void;

/**
 * The bridge between input, core rules and views. Holds the current GameState and
 * UI-only state (which piece is selected). All rule decisions are made by core.
 */
export class GameController {
  state!: GameState;
  level!: LevelData;
  levelIndex = 0;
  selected: PieceId | null = null;
  difficulty: PlayDifficulty = 'easy';
  /** Rules for the level being played (set from the run; a Custom run brings its own). */
  rules: ModeRules = MODES.easy;
  /** A Custom run's question pool (any difficulty); null = the rules' difficulty from the full bank. */
  pool: readonly Question[] | null = null;
  /** Which questions are still undiscovered, to favour them at gates (v1.33); null = no preference. */
  isNew: ((id: string) => boolean) | null = null;

  /** Called when the player taps an animal to select or deselect it (for its call). */
  onAnimalTap: ((species: string) => void) | null = null;

  /** Set by the UI while a menu or dialog covers the board: patrols wait. */
  paused = false;

  /** The last level start was a retry of the same level, for its animation (v1.16). */
  retrying = false;
  /** Direction of the last move tried, for the bump animation (v1.14). */
  lastMoveDir: Direction = 'down';
  private listeners: Listener[] = [];
  private patrolTimer = 0;
  private lastBeat = 0;
  private patrolAcc = 0;

  constructor(
    readonly levels: readonly LevelData[],
    private readonly ctx: EngineContext,
  ) {}

  subscribe(fn: Listener): () => void {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((l) => l !== fn));
  }

  startLevel(index: number): void {
    // Playing the same level again (Try again, Restart, R, Play again) is a retry (v1.16).
    this.retrying = this.state !== undefined && index === this.levelIndex;
    this.levelIndex = index;
    this.level = this.levels[index]!;
    // A fresh seed each play keeps questions varied; tests use fixed seeds.
    const seed = (Math.random() * 2 ** 31) | 0;
    const q = this.rules.questions;
    const { state, events } = createGame(this.level, { difficulty: q === 'custom' ? 'easy' : q, seed });
    this.state = state;
    this.selected = null;
    this.emit({ state, events, reset: true });
    this.startPatrol();
  }

  /**
   * Patrolling predators move on a steady beat in real time. The beat waits for the
   * player's first move (so they can read the level first), and skips while paused
   * or the tab is hidden. Whether it runs during questions is the level's choice.
   */
  private startPatrol(): void {
    window.clearInterval(this.patrolTimer);
    this.patrolAcc = 0;
    this.lastBeat = performance.now();
    // One clock drives predator steps and shield timers. Time only counts while the
    // game is live: not paused, tab visible, after the first move, and (unless the
    // level says otherwise) not while a question is open.
    this.patrolTimer = window.setInterval(() => {
      const now = performance.now();
      const dt = now - this.lastBeat;
      this.lastBeat = now;
      const s = this.state;
      if (s.status !== 'playing') return window.clearInterval(this.patrolTimer);
      if (this.paused || document.hidden) return;
      // A power struggle: only its clock runs (wolves and shields wait).
      if (s.fight) {
        this.dispatch({ type: 'elapse', ms: dt });
        return;
      }
      if (s.moveCount === 0 && !s.pending) return;
      if (s.pending && !s.patrolDuringQuestions) return;

      if (Object.values(s.pieces).some((p) => p.shieldMs !== undefined)) this.dispatch({ type: 'elapse', ms: dt });
      if (!Object.values(this.state.predators).some((p) => p.route.length > 1 || p.pursuing)) return;
      this.patrolAcc += dt;
      if (this.patrolAcc >= this.stepMs) {
        this.patrolAcc -= this.stepMs;
        this.dispatch({ type: 'tick' });
      }
    }, 50);
  }

  /** Time a predator takes per tile on this level, after the difficulty's speed-up. */
  get stepMs(): number {
    return (this.level.patrolIntervalMs ?? PATROL_INTERVAL_MS) * this.rules.predatorTimeFactor;
  }

  stop(): void {
    window.clearInterval(this.patrolTimer);
  }

  restart(): void {
    this.startLevel(this.levelIndex);
  }

  get hasNextLevel(): boolean {
    return this.levelIndex + 1 < this.levels.length;
  }

  select(pieceId: PieceId | null): void {
    if (this.state.pending || this.state.status !== 'playing') return;
    this.selected = pieceId && this.state.pieces[pieceId] ? pieceId : null;
    this.emit({ state: this.state, events: [], reset: false });
  }

  /**
   * Tap/click on a board cell:
   *  - adjacent to the selected piece and empty, or holding a matching single → move there
   *  - on another piece → select it (tap the selected piece again to deselect)
   *  - elsewhere → deselect
   */
  tapCell(c: Coord): void {
    if (this.state.pending || this.state.status !== 'playing') return;
    const tapped = pieceAt(this.state, c);
    const sel = this.selected ? this.state.pieces[this.selected] : undefined;

    if (sel) {
      const dir = directionBetween(sel.pos, c);
      if (dir) {
        const check = checkMove(this.state, sel.id, dir);
        const isMergeTarget = check.ok && check.mergeWith !== null;
        if (!tapped || isMergeTarget) {
          this.moveSelected(dir);
          return;
        }
      }
      if (tapped && tapped.id === sel.id) {
        this.animalTapped(tapped.members[0]);
        this.select(null);
        return;
      }
    }
    if (tapped) this.animalTapped(tapped.members[0]);
    this.select(tapped ? tapped.id : null);
  }

  /**
   * Touch screens (v1.12): a tap only selects. Tap an animal to select it, tap it
   * again to let go. Tapping anywhere else does nothing, except while the selected
   * animal is stuck in a thorn bush: then any tap that isn't on another animal is
   * a struggle (as a move would be). Moving is by swiping (see `swipe`).
   */
  touchTap(c: Coord): void {
    if (this.state.pending || this.state.status !== 'playing' || this.state.fight) return;
    const tapped = pieceAt(this.state, c);
    const sel = this.selected ? this.state.pieces[this.selected] : undefined;
    if (tapped && tapped.id !== sel?.id) {
      this.animalTapped(tapped.members[0]);
      this.select(tapped.id);
      return;
    }
    if (sel?.trapped) {
      this.moveSelected('up'); // a struggle: the direction doesn't matter
      return;
    }
    if (tapped) {
      this.animalTapped(tapped.members[0]);
      this.select(null);
    }
  }

  /**
   * Touch screens (v1.12): a swipe anywhere moves the selected animal one square
   * that way. With nothing selected, a swipe that starts on an animal picks it up
   * and moves it.
   */
  swipe(dir: Direction, from: Coord): void {
    if (this.state.pending || this.state.status !== 'playing' || this.state.fight) return;
    if (!this.selected || !this.state.pieces[this.selected]) {
      const start = pieceAt(this.state, from);
      if (!start) return;
      this.select(start.id);
    }
    this.moveSelected(dir);
  }

  private animalTapped(animalId: string): void {
    const species = this.state.animals[animalId]?.species;
    if (species) this.onAnimalTap?.(species);
  }

  /** Tries a move again, e.g. to get a new question after a wrong answer. */
  retryMove(pieceId: PieceId, dir: Direction): readonly GameEvent[] {
    if (!this.state.pieces[pieceId]) return [];
    return this.dispatch({ type: 'move', pieceId, dir });
  }

  moveSelected(dir: Direction): void {
    if (!this.selected) return;
    this.dispatch({ type: 'move', pieceId: this.selected, dir });
  }

  answer(choiceIndex: number): readonly GameEvent[] {
    return this.dispatch({ type: 'answer', choiceIndex });
  }

  /** One push in a power struggle. */
  push(): void {
    if (this.state.fight) this.dispatch({ type: 'push' });
  }

  /** Closes the question without moving; the animal stays selected and ready to move. */
  cancelQuestion(): void {
    const pieceId = this.state.pending?.move.pieceId;
    this.dispatch({ type: 'cancelQuestion' });
    if (pieceId) this.regainControl(pieceId);
  }

  /**
   * After a question card closes without the move (cancelled, or a wrong answer
   * dismissed), hand control straight back: that animal is selected, and the
   * board forgets any touch that was in progress when the card covered it.
   */
  regainControl(pieceId: PieceId): void {
    if (this.state.pending || this.state.status !== 'playing' || !this.state.pieces[pieceId]) return;
    this.selected = pieceId;
    this.emit({ state: this.state, events: [{ type: 'questionCancelled' }], reset: false });
  }

  private dispatch(action: Action): readonly GameEvent[] {
    const base = this.pool ? { questions: this.pool, anyDifficulty: true } : this.ctx;
    const ctx = this.isNew ? { ...base, isNew: this.isNew } : base;
    if (action.type === 'move') this.lastMoveDir = action.dir; // so a bump can lean the right way
    const { state, events } = applyAction(this.state, action, ctx);
    if (state === this.state && events.length === 0) return events; // e.g. a tick with nothing to move
    this.state = state;
    // Selection follows the piece; it clears when the piece boards or the level ends.
    if (this.selected && !state.pieces[this.selected]) this.selected = null;
    if (state.status !== 'playing') this.selected = null;
    this.emit({ state, events, reset: false });
    return events;
  }

  private emit(info: ChangeInfo): void {
    for (const l of this.listeners) l(info);
  }
}
