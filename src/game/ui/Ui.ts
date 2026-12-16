import { audio } from '../audio/AudioEngine';
import { nearColour } from './colours';
import {
  boardedCount,
  checkpointsUpTo,
  loseLife,
  MODES,
  newRun,
  nextLevel,
  PLAY_DIFFICULTIES,
  questionThreat,
  runRules,
  type ModeRules,
  type Question,
  threatTo,
  type Direction,
  type GameEvent,
  type GameState,
  type PieceId,
  type PlayDifficulty,
  type Run,
} from '../../core';
import { QUESTIONS } from '../../data';
import { PREDATOR_NAME, speciesDisplay } from '../../data/species';
import { FIGHT_MS, FLY_AWAY_DELAY_MS, FLY_AWAY_MS, FLY_AWAY_SPECIES, MOVE_MS, PREDATOR_SLIDE_MS } from '../view/timing';
import type { ChangeInfo, GameController } from '../GameController';
import { questionHistory } from './history';
import { questionProgress } from './progress';
import { QuestionLog } from './QuestionLog';
import { Ambience } from './ambience';
import { irisBusy, irisSwap, randomAnimal, type IrisShape } from './iris';
import { icon, type IconName } from './icons';
import { levelProgress, setLevelBypass } from './levelProgress';
import { TESTING } from '../../env';
import { mountTestingControls } from './testingControls';
import { custom, FAVOURITES, UNDISCOVERED, type WolfSpeed } from './customSettings';
import { library } from './library';
import { loadDifficulty, loadRun, saveDifficulty, saveRun } from './saveGame';
import { lockedByCloseness, newlyUnlocked, UNLOCKS, unlockedSet, unlockProgress, unlockStatus } from './unlocks';

/** Length of the hearts' animation cycle: pulse, glint, then rest (matches styles.css). */
const HEART_CYCLE_MS = 6000;

/** A heart for the lives display (v1.4): pink and shining when there, dark when lost. */
function heart(full: boolean, i = 0): HTMLElement {
  const wrap = document.createElement('span');
  wrap.className = `heart-wrap${full ? '' : ' lost'}`;
  const h = document.createElement('span');
  h.className = `heart ${full ? 'full' : 'empty'}`;
  // All hearts follow one shared 6 s clock (v1.5), whenever they were drawn, so
  // redrawing the lives never restarts the animation. A small offset per heart
  // makes them pulse one after another, like a ripple.
  const delay = `${(i * 70 - (performance.now() % HEART_CYCLE_MS)) / 1000}s`;
  h.style.animationDelay = delay;
  h.style.setProperty('--glint-delay', delay);
  wrap.appendChild(h);
  return wrap;
}

/** Hearts for a lives count. Past 10 lives: one heart and the number. */
function hearts(lives: number, max: number): HTMLElement[] {
  if (max > 10) {
    const n = document.createElement('span');
    n.className = 'hearts-count';
    n.textContent = `× ${lives}`;
    return [heart(lives > 0), n];
  }
  return [...Array(max)].map((_, i) => heart(i < lives, i));
}

const MODE_BLURB: Record<PlayDifficulty, string> = {
  easy: 'Easy question set.',
  medium: 'Medium question set.',
  hard: 'Hard question set.',
  expert: 'Hard question set.',
  scholar: 'Hard question set.',
  custom: 'Your own custom rules.',
};

/**
 * How many checkpoints a mode has, in words (v1.35; capitalised, and "sparse"
 * for one or two, since v1.38): level 1 isn't counted (a
 * run always restarts there at worst).
 */
function checkpointWords(checkpoints: readonly number[]): string {
  const n = checkpoints.filter((c) => c !== 1).length;
  return n >= 5 ? 'Many checkpoints' : n >= 3 ? 'Several checkpoints' : n >= 1 ? 'Sparse checkpoints' : 'No checkpoints';
}

/** Wolf speed in words (v1.35): Expert "faster wolves", Scholar "swift wolves" (v1.37). */
function wolfWords(rules: ModeRules): string | null {
  const f = rules.predatorTimeFactor; // time per tile, relative to Easy
  if (f > 1) return 'Slow wolves'; // Custom Slow (v1.50)
  if (f === 1) return null;
  if (f <= 0.4) return 'Unreal wolves'; // Custom Unreal, 3×
  if (f <= 0.6) return 'Fast wolves'; // Custom Fast, 2×
  return f <= 0.8 ? 'Swift wolves' : 'Faster wolves'; // Scholar, Expert
}

/** "5 lives ♥♥♥♥♥ · several checkpoints · faster wolves" as DOM, with live hearts (v1.35). */
function modeLine(rules: ModeRules, checkpoints: readonly number[]): (Node | string)[] {
  const row = document.createElement('span');
  row.className = 'lives-hearts';
  row.setAttribute('aria-hidden', 'true');
  row.append(...hearts(rules.lives, rules.lives));
  const rest = [checkpointWords(checkpoints), wolfWords(rules)].filter(Boolean).join(' · ');
  return [`${rules.lives} ${rules.lives === 1 ? 'life' : 'lives'}`, row, ` · ${rest}`];
}

/** A bold padlock in the game's style (v1.35), in place of the 🔒 emoji. */
function lockIcon(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 22');
  svg.setAttribute('class', 'lock-icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML =
    '<path d="M5.5 10 V7 a4.5 4.5 0 0 1 9 0 V10" fill="none" stroke="#6e4524" stroke-width="3" stroke-linecap="round"/>' +
    '<rect x="2" y="9" width="16" height="12" rx="3" fill="#d9a441" stroke="#6e4524" stroke-width="2"/>' +
    '<rect x="2" y="9" width="16" height="3.2" rx="1.5" fill="#f3cf72"/>' +
    '<circle cx="10" cy="14.6" r="1.9" fill="#4e2f16"/><rect x="9.1" y="15" width="1.8" height="3.6" rx="0.9" fill="#4e2f16"/>';
  return svg;
}

/**
 * "Discover 32 more hard questions to unlock." with the number coloured by how
 * close the goal is and "hard" in bold orange (v1.35).
 */
function unlockLine(mode: PlayDifficulty): (Node | string)[] {
  const p = unlockProgress(mode, QUESTIONS, questionProgress.isRevealed);
  if (!p) return [];
  const left = p.need - p.have;
  const hardOnly = UNLOCKS[mode]!.hardOnly;
  const n = document.createElement('b');
  n.className = 'wu-num';
  n.textContent = String(left);
  n.style.color = nearColour(p.have / p.need);
  const out: (Node | string)[] = [lockIcon(), ' Discover ', n, ' more '];
  if (hardOnly) {
    const h = document.createElement('b');
    h.className = 'hard-word';
    h.textContent = 'hard';
    out.push(h, ' ');
  }
  out.push(`question${left === 1 ? '' : 's'} to unlock.`);
  return out;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const KEY_DIRS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
};

/** DOM overlays: menu, HUD, question dialog, win dialog, intro hint, keyboard input. */
export class Ui {
  private questionLocked = false;
  private shownQuestionId: string | null = null;
  private winTimer = 0;
  private lostTimer = 0;
  /**
   * Set after a wrong answer: the question stays open showing the right answer.
   * The card asks again for the same move; outside the card closes it.
   */
  private review: { pieceId: PieceId; dir: Direction } | null = null;
  /** Set after a correct answer: the card stays until the player taps or presses Space. */
  private continuing = false;
  private winWaiting = false;
  private readonly log = new QuestionLog(QUESTIONS, () => undefined);
  /** The run in progress: difficulty, level number and lives left. Saved on every change (v1.19). */
  private currentRun: Run | null = null;
  private get run(): Run | null {
    return this.currentRun;
  }
  private set run(r: Run | null) {
    this.currentRun = r;
    saveRun(r ? { run: r, poolIds: r.mode === 'custom' ? this.runPool?.map((q) => q.id) : undefined } : null);
  }
  private lostOutcome: 'retry' | 'checkpoint' = 'retry';
  /** Level number just won, so "Play again" can replay it after the run has moved on. */
  private wonLevel = 0;
  /** A Custom run's question pool, fixed when the run starts. */
  private runPool: readonly Question[] | null = null;

  constructor(private readonly controller: GameController) {
    this.restoreSaved();
    this.buildMenu();
    this.bindButtons();
    this.bindKeyboard();
    this.bindSounds();
    this.bindStruggle();
    this.bindPause();
    this.bindDifficultyMenu();
    questionProgress.onChange(() => !$('menu').hidden && this.refreshMenu());
    controller.subscribe((info) => this.onChange(info));
    // Thunder and calm-level sounds (v1.31), only while a level is being played.
    new Ambience(() => $('menu').hidden && $('pause').hidden && !!this.controller.state).start();
  }

  /** Picks up where the player left off: their run in progress and chosen difficulty (v1.19). */
  private restoreSaved(): void {
    const d = loadDifficulty();
    if (d) this.controller.difficulty = d;
    const saved = loadRun(this.controller.levels.length);
    if (!saved) return;
    if (saved.run.mode === 'custom') {
      const ids = new Set(saved.poolIds ?? []);
      const pool = QUESTIONS.filter((q) => ids.has(q.id));
      if (pool.length === 0) return saveRun(null); // its questions are gone: start afresh
      this.runPool = pool;
    }
    this.currentRun = saved.run;
    this.controller.difficulty = saved.run.mode;
  }

  showMenu(): void {
    // From a level (v1.38): iris out on one of its animals, then in on the ark.
    if ($('menu').hidden && this.controller.state) {
      if (irisBusy()) return;
      this.controller.paused = true;
      void irisSwap(this.currentAnimal(), { kind: 'ark' }, () => this.openMenu());
      return;
    }
    this.openMenu();
  }

  private wheelPaused = false;

  private toggleWheel(): void {
    if ($('quick-wheel').hidden) this.openWheel();
    else this.closeWheel(true);
  }

  /** Opens the quick wheel; the level waits while it's open. */
  private openWheel(): void {
    if (irisBusy()) return;
    audio.pop();
    this.wheelPaused = !this.controller.paused;
    this.controller.paused = true;
    const wheel = $('quick-wheel');
    wheel.hidden = false;
    wheel.classList.remove('open');
    void wheel.offsetWidth;
    wheel.classList.add('open');
    $('btn-menu').setAttribute('aria-expanded', 'true');
    document.body.classList.add('wheel-open');
    $('btn-menu').innerHTML = icon('close');
  }

  private closeWheel(resume: boolean): void {
    if ($('quick-wheel').hidden) return;
    if (resume) audio.popClose();
    $('quick-wheel').hidden = true;
    $('quick-wheel').classList.remove('open');
    $('btn-menu').setAttribute('aria-expanded', 'false');
    document.body.classList.remove('wheel-open');
    $('btn-menu').innerHTML = icon('burger');
    if (resume && this.wheelPaused) this.controller.paused = false;
    this.wheelPaused = false;
  }

  /** A Custom player who picked level 1 as a checkpoint sees it labelled (v1.47). */
  private customPicksLevel1(mode: PlayDifficulty): boolean {
    const cp = custom.get().checkpoints;
    return mode === 'custom' && cp.kind === 'levels' && cp.levels.includes(1);
  }

  private openMenu(): void {
    this.closeWheel(false);
    this.controller.paused = true;
    $('level-list').querySelectorAll('button.lit').forEach((x) => x.classList.remove('lit'));
    $('pause').hidden = true;
    // v1.37: the start screen has its own scene (the ark afloat in light rain),
    // and the last level's board doesn't linger behind it.
    $('scenery').dataset.theme = 'home';
    $('game').style.visibility = 'hidden';
    this.refreshMenu();
    $('menu').hidden = false;
    // Always come back to the top, where Continue is.
    $('menu').scrollTop = 0;
    (document.querySelector('#menu .menu-panel') as HTMLElement).scrollTop = 0;
    $('lost').hidden = true;
    $('hud').hidden = true;
    $('intro').hidden = true;
    $('win').hidden = true;
    $('question').hidden = true;
    this.endReview();
    this.endContinue();
    clearTimeout(this.winTimer);
    clearTimeout(this.lostTimer);
  }

  /** Plays the run's current level. */
  private playRun(): void {
    if (!this.run) return;
    this.controller.difficulty = this.run.mode;
    this.controller.rules = runRules(this.run);
    this.controller.pool = this.run.mode === 'custom' ? this.runPool : null;
    // Undiscovered questions come up twice as often (v1.33): always, except in a
    // Custom run that doesn't draw on the Undiscovered collection.
    const favourNew = this.run.mode !== 'custom' || custom.get().sources.includes(UNDISCOVERED);
    this.controller.isNew = favourNew ? (id) => !questionProgress.isRevealed(id) : null;
    this.startLevel(this.run.level - 1);
  }

  private startLevel(index: number): void {
    if (irisBusy()) return;
    const into = randomAnimal((this.controller.levels[index]?.animals ?? []).map((a) => a.species));
    // A slow, 1.5 s iris in (v1.42) from the start screen, or into a level never played before.
    const firstTime = !levelProgress.seen(index + 1);
    levelProgress.markSeen(index + 1);
    // From the start screen (v1.38): iris out on the ark, then in on one of the level's animals.
    if (!$('menu').hidden) {
      void irisSwap({ kind: 'ark' }, into, () => this.beginLevel(index), { slowIn: true, slowOut: true });
      return;
    }
    // From a level (v1.39: next level, play again, try again): out on one of this level's animals.
    if (this.controller.state) {
      this.controller.paused = true;
      void irisSwap(this.currentAnimal(), into, () => this.beginLevel(index), { slowIn: firstTime });
      return;
    }
    this.beginLevel(index);
  }

  /** One of the animals of the level on screen, for an iris shape. */
  private currentAnimal(): IrisShape {
    return randomAnimal(Object.values(this.controller.state?.animals ?? {}).map((a) => a.species));
  }

  /** ↻ or R (v1.39): restart this level behind an animal-shaped iris instead of the ripple. */
  private restartLevel(): void {
    if (this.catching || irisBusy()) return; // let the "caught" animation finish (v1.15)
    this.controller.paused = true;
    const shape = () => this.currentAnimal();
    void irisSwap(shape(), shape(), () => {
      $('win').hidden = true;
      this.controller.paused = false;
      this.controller.restart();
    });
  }

  private beginLevel(index: number): void {
    this.controller.paused = false;
    $('game').style.visibility = '';
    $('menu').hidden = true;
    $('lost').hidden = true;
    $('win').hidden = true;
    $('hud').hidden = false;
    this.controller.startLevel(index);
  }

  // ---------------------------------------------------------------- menu

  private buildMenu(): void {
    const list = $('level-list');
    list.innerHTML = '';
    this.controller.levels.forEach((level, i) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.innerHTML = `<span class="level-num">${i + 1}</span><span class="level-name"></span><span class="level-tag"></span>`;
      btn.querySelector('.level-name')!.textContent = level.name;
      btn.addEventListener('click', () => {
        // The chosen level lights up (v1.44) while the iris closes.
        list.querySelectorAll('button.lit').forEach((x) => x.classList.remove('lit'));
        btn.classList.add('lit');
        // Starting from the level list always begins a new run with full lives.
        const mode = this.controller.difficulty;
        let rules: ModeRules | undefined;
        if (mode === 'custom') {
          const pool = custom.pool(QUESTIONS);
          if (pool.length === 0) return this.openDifficultyMenu(); // nothing to ask: choose questions first
          this.runPool = pool;
          rules = custom.rules();
        }
        const run = newRun(mode, i + 1, rules);
        this.run = levelProgress.bypass() ? { ...run, level: i + 1 } : run;
        questionHistory.startSession(); // a new play session, for 'Recently played'
        this.playRun();
      });
      li.appendChild(btn);
      list.appendChild(li);
    });

    // Every difficulty picker (start screen and win screen) shares one setting.
    document.querySelectorAll<HTMLButtonElement>('[data-difficulty-picker] button').forEach((b) => {
      b.addEventListener('click', () => this.setDifficulty(b.dataset.difficulty as PlayDifficulty));
    });
    this.setDifficulty(this.controller.difficulty);
  }

  private setDifficulty(d: PlayDifficulty): void {
    if (!this.modeUnlocked(d)) return;
    const onStartScreen = !$('menu').hidden;
    // Expert and Scholar runs can't change difficulty: changing it on the start screen ends the run.
    if (onStartScreen && this.run && this.run.mode !== d) this.run = null;
    if (!onStartScreen && this.run) {
      if (runRules(this.run).fixedRun || MODES[d].fixedRun) return;
      if (this.run.mode === 'custom' || d === 'custom') return;
      this.run = { ...this.run, mode: d };
    }
    this.controller.difficulty = d;
    saveDifficulty(d);
    document.querySelectorAll<HTMLButtonElement>('[data-difficulty-picker] button').forEach((x) => {
      x.setAttribute('aria-checked', String(x.dataset.difficulty === d));
    });
    this.refreshMenu();
  }

  /** Locks, checkpoint flags, the continue button and the difficulty description. */
  private refreshMenu(): void {
    // If the chosen difficulty has become locked again (progress reset), fall back to Easy.
    if (!this.modeUnlocked(this.controller.difficulty)) this.setDifficulty('easy');
    const mode = this.controller.difficulty;
    const rules = mode === 'custom' ? custom.rules() : MODES[mode];
    $('difficulty-name').textContent = rules.label;
    $('btn-difficulty').dataset.difficulty = mode; // its colour (v1.35)
    const count = this.controller.levels.length;
    const checkpoints = checkpointsUpTo(count, rules);
    const bypass = levelProgress.bypass();

    // v1.35: lives with their hearts, checkpoints and wolf speed in words.
    const pool = mode === 'custom' ? custom.pool(QUESTIONS).length : null;
    const poolText = pool === null ? '' : pool === 0 ? ' · No questions chosen yet' : ` · ${pool} question${pool === 1 ? '' : 's'}`;
    $('mode-info').replaceChildren(...modeLine(rules, checkpoints), `${poolText}.`);

    $('level-list')
      .querySelectorAll<HTMLButtonElement>('button')
      .forEach((btn, i) => {
        const n = i + 1;
        const lockedByProgress = !levelProgress.isUnlocked(n);
        const lockedByMode = rules.fixedRun && n !== 1 && !bypass;
        btn.disabled = lockedByProgress || lockedByMode;
        const tag = btn.querySelector('.level-tag')!;
        tag.className = 'level-tag';
        if (lockedByProgress || lockedByMode) tag.replaceChildren(lockIcon());
        else if (checkpoints.includes(n) && (n !== 1 || this.customPicksLevel1(mode))) {
          // Level 1 still works as a checkpoint, it just isn't labelled (v1.35),
          // unless a Custom player picked it as one (v1.47).
          tag.textContent = '⚑ Checkpoint';
          tag.classList.add('checkpoint');
        } else tag.textContent = '';
        btn.setAttribute(
          'aria-label',
          `Level ${n}: ${this.controller.levels[i]!.name}${btn.disabled ? ' (locked)' : ''}`,
        );
      });

    const cont = $('btn-continue') as HTMLButtonElement;
    cont.hidden = !this.run;
    if (this.run) {
      // "Continue · Level 7 Hard · ♥ 3"
      cont.replaceChildren(`Continue · Level ${this.run.level} ${runRules(this.run).label} · `, heart(true), ` ${this.run.lives}`);
      cont.setAttribute('aria-label', `Continue: level ${this.run.level}, ${runRules(this.run).label}, ${this.run.lives} ${this.run.lives === 1 ? 'life' : 'lives'} left`);
    }

    if (TESTING) {
      const bypassBtn = $('btn-bypass');
      bypassBtn.setAttribute('aria-pressed', String(bypass));
      bypassBtn.textContent = bypass ? 'Level locks: Off (bypassed)' : 'Level locks: On';
    }
  }

  private renderLives(): void {
    const el = $('hud-lives');
    if (!this.run) {
      delete el.dataset.key;
      return void (el.textContent = '');
    }
    const max = runRules(this.run).lives;
    // Only redraw when the count changes (the board updates many times a second).
    const key = `${this.run.lives}/${max}`;
    if (el.dataset.key === key && el.childElementCount > 0) return;
    el.dataset.key = key;
    el.replaceChildren(...hearts(this.run.lives, max));
    el.setAttribute('aria-label', `${this.run.lives} of ${max} lives · ${runRules(this.run).label}`);
  }

  private bindButtons(): void {
    // The quick wheel (v1.46): ☰ fans out music, sound and back-to-menu round the top-left corner.
    document.querySelectorAll<HTMLElement>('[data-icon]').forEach((b) => (b.innerHTML = icon(b.dataset.icon as IconName)));
    $('btn-menu').addEventListener('click', () => this.toggleWheel());
    $('wheel-exit').addEventListener('click', () => {
      this.closeWheel(false);
      this.showMenu();
    });
    // Testing build (v1.57): the question card's ✕.
    if (TESTING) mountTestingControls({ closeReview: () => this.closeReview() });
    document.addEventListener('pointerdown', (e) => {
      if ($('quick-wheel').hidden) return;
      const t = e.target as HTMLElement;
      if (!t.closest('#quick-wheel') && !t.closest('#btn-menu')) this.closeWheel(true);
    });
    $('btn-difficulty').addEventListener('click', () => this.openDifficultyMenu());
    $('btn-log').addEventListener('click', () => this.log.open());
    $('btn-continue').addEventListener('click', () => this.playRun());
    if (TESTING)
      $('btn-bypass').addEventListener('click', () => {
        setLevelBypass(!levelProgress.bypass());
        this.refreshMenu();
      });
    // Reset progress asks first (v1.31): an in-page dialog, since a browser
    // confirm() is blocked when the game is embedded.
    $('btn-reset-levels').addEventListener('click', () => this.openResetConfirm());
    $('btn-reset-cancel').addEventListener('click', () => this.closeResetConfirm());
    $('reset-confirm').addEventListener('click', (e) => {
      if (e.target === $('reset-confirm')) this.closeResetConfirm();
    });
    $('btn-reset-confirm').addEventListener('click', () => {
      levelProgress.reset();
      // Also forgets which questions were discovered, and their history (v1.30),
      // as "Hide all / reset progress" in the question log does.
      questionHistory.reset();
      questionProgress.reset();
      this.run = null;
      this.closeResetConfirm(false);
      this.refreshMenu();
    });
    $('btn-restart').addEventListener('click', () => this.restartLevel());
    $('intro-close').addEventListener('click', () => ($('intro').hidden = true));
    $('question-cancel').addEventListener('click', () => {
      if (!this.questionLocked) this.controller.cancelQuestion();
    });
    // After a wrong answer: the card gives a new question, the area outside closes it.
    $('question').addEventListener('click', (e) => {
      if (this.continuing) return this.finishContinue();
      if (!this.review) return;
      const insideCard = (e.target as HTMLElement).closest('.question-panel');
      if (insideCard) this.askAgain();
      else {
        audio.button('down');
        this.closeReview();
      }
    });
    $('win-next').addEventListener('click', () => this.playRun());
    $('win-replay').addEventListener('click', () => {
      if (this.run && this.wonLevel) this.run = { ...this.run, level: this.wonLevel };
      this.playRun();
    });
    $('win-menu').addEventListener('click', () => this.showMenu());
    $('lost-restart').addEventListener('click', () => this.playRun());
    $('lost-menu').addEventListener('click', () => this.showMenu());
  }

  /**
   * Button sounds for the whole interface, from one listener: the difficulty
   * pickers hum and ding, buttons marked data-sfx="close" fall in pitch, buttons
   * marked data-sfx="none" handle their own sound, and every other button rises.
   */
  private bindSounds(): void {
    document.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (!b || b.disabled) return;
      // Choosing a difficulty (v1.35): a pop, and the chosen button pops too. The
      // difficulty menu redraws on click, so this goes by the button, not its list.
      if (b.dataset.difficulty && b.id !== 'btn-difficulty') {
        audio.difficulty(b.dataset.difficulty);
        requestAnimationFrame(() =>
          document.querySelectorAll<HTMLElement>(`[data-difficulty-picker] [data-difficulty="${b.dataset.difficulty}"], #btn-difficulty`).forEach((x) => {
            x.classList.remove('diff-pop');
            void x.offsetWidth;
            x.classList.add('diff-pop');
          }),
        );
      }
      else if (b.dataset.sfx === 'close') audio.button('down');
      else if (b.dataset.sfx === 'pop-close') audio.popClose(); // the question log's ✕ (v1.45)
      else if (b.dataset.sfx !== 'none') audio.pop(); // v1.44: was the rising click
    });
    // Music and sound switches (v1.46): square wooden buttons on the start screen
    // and in the quick wheel, all kept in step.
    const render = () => {
      document.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((b) => {
        const music = b.dataset.toggle === 'music';
        const on = music ? audio.settings.music : audio.settings.sfx;
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', `${music ? 'Music' : 'Sound effects'}: ${on ? 'on' : 'off'}`);
        b.classList.toggle('off', !on);
        b.innerHTML = icon(music ? (on ? 'music' : 'music-off') : on ? 'sound' : 'sound-off');
      });
    };
    audio.onChange(render);
    render();
    document.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-toggle]');
      if (!b) return;
      if (b.dataset.toggle === 'music') {
        audio.setMusic(!audio.settings.music);
        if (audio.settings.music) audio.pop();
        else audio.popClose();
      } else {
        // Turning off: the closing pop plays first. Turning on: the pop plays after.
        if (audio.settings.sfx) audio.popClose();
        audio.setSfx(!audio.settings.sfx);
        if (audio.settings.sfx) audio.pop();
      }
    });
  }

  // ---------------------------------------------------------------- difficulty menu (v1.4)

  private modeSummary(rules: ModeRules): (Node | string)[] {
    return modeLine(rules, checkpointsUpTo(this.controller.levels.length, rules));
  }

  /** Expert, Scholar and Custom unlock with discoveries; the level-lock testing toggle opens them all (v1.5). */
  private modeUnlocked(d: PlayDifficulty): boolean {
    return levelProgress.bypass() || unlockStatus(d, QUESTIONS, questionProgress.isRevealed).unlocked;
  }

  private openDifficultyMenu(): void {
    this.renderDifficultyMenu();
    $('difficulty-menu').hidden = false;
  }

  private closeDifficultyMenu(): void {
    $('difficulty-menu').hidden = true;
    this.refreshMenu();
  }

  private renderDifficultyMenu(): void {
    const current = this.controller.difficulty;
    const list = $('dm-list');
    list.replaceChildren(
      ...PLAY_DIFFICULTIES.map((d) => {
        const lock = levelProgress.bypass() ? { unlocked: true, message: '' } : unlockStatus(d, QUESTIONS, questionProgress.isRevealed);
        const rules = d === 'custom' ? custom.rules() : MODES[d];
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `dm-mode${lock.unlocked ? '' : ' locked'}`;
        b.dataset.difficulty = d;
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(d === current));
        b.disabled = !lock.unlocked;
        const name = document.createElement('span');
        name.className = 'dm-name';
        name.textContent = rules.label;
        const sum = document.createElement('span');
        sum.className = 'dm-sum';
        if (lock.unlocked) sum.replaceChildren(...this.modeSummary(rules), `. ${MODE_BLURB[d]}`);
        else sum.replaceChildren(...unlockLine(d));
        b.append(name, sum);
        return b;
      }),
    );
    $('dm-custom').hidden = current !== 'custom';
    if (current === 'custom') this.renderCustomSettings();
  }

  private renderCustomSettings(): void {
    const st = custom.get();
    const chip = (key: string, label: string, n: number, on: boolean) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `view-chip${on ? ' on' : ''}`;
      b.dataset.source = key;
      b.setAttribute('aria-pressed', String(on));
      b.textContent = `${on ? '✓ ' : ''}${label} (${n})`;
      return b;
    };
    const count = (d: string) => QUESTIONS.filter((q) => q.difficulty === d).length;
    $('dm-sources').replaceChildren(
      ...(['easy', 'medium', 'hard'] as const).map((d) => chip(`preset:${d}`, MODES[d].label, count(d), st.presets.includes(d))),
      chip(FAVOURITES, '★ Favourites', library.favourites().length, st.sources.includes(FAVOURITES)),
      chip(UNDISCOVERED, 'Undiscovered', QUESTIONS.filter((q) => !questionProgress.isRevealed(q.id)).length, st.sources.includes(UNDISCOVERED)),
      ...library.collections().map((c) => chip(c.id, c.name, c.ids.length, st.sources.includes(c.id))),
    );
    const pool = custom.pool(QUESTIONS).length;
    $('dm-pool').textContent =
      pool === 0
        ? 'Choose at least one set of questions. Collections and favourites are made in Questions.'
        : `${pool} question${pool === 1 ? '' : 's'} in the pool. A question in more than one collection still counts once.`;
    $('dm-pool').classList.toggle('warn', pool === 0);
    ($('dm-lives') as HTMLInputElement).value = String(custom.rules().lives);
    $('dm-wolf')
      .querySelectorAll<HTMLButtonElement>('[data-wolf]')
      .forEach((b) => b.setAttribute('aria-checked', String(b.dataset.wolf === st.wolfSpeed)));
    $('dm-checkpoints')
      .querySelectorAll<HTMLButtonElement>('[data-cp]')
      .forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cp === st.checkpoints.kind)));
    const levels = $('dm-levels');
    levels.hidden = st.checkpoints.kind !== 'levels';
    const picked1 = this.customPicksLevel1('custom');
    // Level 1 is always where a run restarts at worst; since v1.47 it can also be
    // picked (and so shown) as a checkpoint.
    const chosen = checkpointsUpTo(this.controller.levels.length, custom.rules()).filter((n) => n !== 1 || picked1);
    levels.replaceChildren(
      ...this.controller.levels.map((_, i) => {
        const n = i + 1;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `dm-level${chosen.includes(n) ? ' on' : ''}`;
        b.dataset.level = String(n);
        b.textContent = String(n);
        b.setAttribute('aria-pressed', String(chosen.includes(n)));
        b.setAttribute('aria-label', `Level ${n}`);
        return b;
      }),
    );
    $('dm-cp-note').textContent =
      chosen.length === 0
        ? 'No checkpoints: running out of lives sends you back to level 1.'
        : `Checkpoint${chosen.length === 1 ? '' : 's'} at level${chosen.length === 1 ? '' : 's'} ${chosen.join(', ')}.`;
  }

  private bindDifficultyMenu(): void {
    $('dm-list').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-difficulty]');
      if (!b || b.disabled) return;
      this.setDifficulty(b.dataset.difficulty as PlayDifficulty);
      this.renderDifficultyMenu();
    });
    $('dm-sources').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-source]');
      if (!b) return;
      const st = custom.get();
      const key = b.dataset.source!;
      if (key.startsWith('preset:')) {
        const d = key.slice(7) as 'easy' | 'medium' | 'hard';
        custom.set({ presets: st.presets.includes(d) ? st.presets.filter((x) => x !== d) : [...st.presets, d] });
      } else custom.set({ sources: st.sources.includes(key) ? st.sources.filter((x) => x !== key) : [...st.sources, key] });
    });
    const setLives = (n: number) => custom.set({ lives: Math.min(99, Math.max(1, Math.round(n) || 1)) });
    $('dm-lives').addEventListener('change', () => setLives(Number(($('dm-lives') as HTMLInputElement).value)));
    // − and + (v1.47): a tap steps once; held for 0.6 s (v1.49) they run at 10 a second for
    // a second, then 20 a second (v1.48; was 5 and 10), until let go.
    const holdStep = (id: string, step: number) => {
      const btn = $(id);
      let timer = 0;
      const stop = () => {
        window.clearTimeout(timer);
        timer = 0;
      };
      const run = (startedAt: number) => {
        setLives(custom.rules().lives + step);
        const held = performance.now() - startedAt;
        timer = window.setTimeout(() => run(startedAt), held < 1600 ? 100 : 50);
      };
      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        setLives(custom.rules().lives + step);
        const t0 = performance.now();
        stop();
        timer = window.setTimeout(() => run(t0), 600); // v1.49: was 1 s
      });
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) btn.addEventListener(ev, stop);
      // Keyboard (Enter or Space) still steps once.
      btn.addEventListener('click', (e) => {
        if ((e as MouseEvent).detail === 0) setLives(custom.rules().lives + step);
      });
    };
    holdStep('dm-lives-down', -1);
    holdStep('dm-lives-up', 1);
    $('dm-wolf').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-wolf]');
      if (!b) return;
      custom.set({ wolfSpeed: b.dataset.wolf as WolfSpeed });
      requestAnimationFrame(() => {
        const now = $('dm-wolf').querySelector<HTMLElement>(`[data-wolf="${b.dataset.wolf}"]`);
        now?.classList.remove('diff-pop');
        void now?.offsetWidth;
        now?.classList.add('diff-pop');
      });
    });
    $('dm-checkpoints').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cp]');
      if (!b) return;
      const kind = b.dataset.cp as 'every5' | 'every10' | 'none' | 'levels';
      if (kind === 'levels') {
        // Start from whatever checkpoints are showing now, then let the player tap levels.
        // Level 1 starts unpicked (v1.47): picking it is what shows it as a checkpoint.
        const now = checkpointsUpTo(this.controller.levels.length, custom.rules()).filter((n) => n !== 1);
        custom.set({ checkpoints: { kind, levels: now } });
      } else custom.set({ checkpoints: { kind } });
    });
    $('dm-levels').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-level]');
      const cp = custom.get().checkpoints;
      if (!b || b.disabled || cp.kind !== 'levels') return;
      const n = Number(b.dataset.level);
      custom.set({ checkpoints: { kind: 'levels', levels: cp.levels.includes(n) ? cp.levels.filter((x) => x !== n) : [...cp.levels, n] } });
    });
    custom.onChange(() => {
      // The whole menu, so Custom's summary line (lives, checkpoints, wolves) keeps up too (v1.50).
      if (!$('difficulty-menu').hidden) this.renderDifficultyMenu();
      // Custom settings are part of the run: a Custom run in progress keeps the rules it started with.
    });
    library.onChange(() => !$('difficulty-menu').hidden && this.renderDifficultyMenu());
    $('dm-close').addEventListener('click', () => this.closeDifficultyMenu());
    $('dm-done').addEventListener('click', () => this.closeDifficultyMenu());
    window.addEventListener('keydown', (e) => {
      if ($('difficulty-menu').hidden || e.key !== 'Escape') return;
      audio.button('down');
      this.closeDifficultyMenu();
    });
  }

  // ---------------------------------------------------------------- pause (v1.3)

  /** Freezes the level (wolves, shields and any power struggle) and shows the pause card. */
  private pause(): void {
    if (this.controller.state.status !== 'playing' || !$('menu').hidden || !$('win').hidden || !$('lost').hidden) return;
    audio.pop(); // v1.44: was the rising click
    this.controller.paused = true;
    $('pause').hidden = false;
  }

  private resume(): void {
    if ($('pause').hidden) return;
    audio.button('down');
    $('pause').hidden = true;
    this.controller.paused = false;
  }

  private bindPause(): void {
    // P toggles the pause card (v1.6; was Esc). Listened for first (capture phase) and on
    // `key` or `code`, so nothing else on the page can swallow
    // the P that resumes. (The card doesn't move keyboard focus.)
    window.addEventListener(
      'keydown',
      (e) => {
        if ($('pause').hidden) return;
        if (e.key === 'p' || e.key === 'P' || e.code === 'KeyP') {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) this.resume();
        }
      },
      true,
    );
    // Resume plays its own falling sound (data-sfx="close" on the button).
    $('btn-resume').addEventListener('click', () => {
      $('pause').hidden = true;
      this.controller.paused = false;
    });
    $('btn-pause-levels').addEventListener('click', () => this.showMenu());
  }

  // ---------------------------------------------------------------- power struggle (v1.0)

  private struggleFrame = 0;
  /** When the win screen may appear (after any raven has flown away). */
  private winAfter = 0;

  private bindStruggle(): void {
    // Any tap or click on the struggle layer is a push.
    $('struggle').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.controller.push();
    });
  }

  private syncStruggle(state: GameState, events: readonly GameEvent[]): void {
    const f = state.fight;
    for (const e of events) {
      if (e.type === 'fightStarted') {
        const piece = state.pieces[e.pieceId]!;
        const species = state.animals[piece.members[0]]!.species;
        $('struggle-needed').textContent = String(e.needed);
        audio.animal(species);
      } else if (e.type === 'pushed') {
        audio.push(e.pushes / e.needed);
        const panel = $('struggle').querySelector('.struggle-panel')!;
        panel.classList.remove('pulse');
        void (panel as HTMLElement).offsetWidth; // restart the animation
        panel.classList.add('pulse');
      } else if (e.type === 'fightWon') {
        audio.struggleWon();
      }
    }
    const show = !!f && state.status === 'playing';
    $('struggle').hidden = !show;
    if (!show || !f) {
      cancelAnimationFrame(this.struggleFrame);
      return;
    }
    $('struggle-count').textContent = String(f.pushes);
    const done = Math.min(1, f.pushes / f.needed);
    const fill = $('struggle-fill') as HTMLElement;
    fill.style.width = `${100 * done}%`;
    // Red at the start, through orange and yellow, to green when nearly free (v1.33).
    fill.style.backgroundColor = `hsl(${Math.round(120 * done)} 78% ${52 - 8 * done}%)`;
    // The time bar follows the controller's clock between state changes.
    cancelAnimationFrame(this.struggleFrame);
    const draw = () => {
      const now = this.controller.state.fight;
      if (!now) return;
      ($('struggle-time') as HTMLElement).style.width = `${Math.max(0, (100 * now.msLeft) / now.totalMs)}%`;
      $('struggle-secs').textContent = `${(Math.max(0, now.msLeft) / 1000).toFixed(1)}s`;
      this.struggleFrame = requestAnimationFrame(draw);
    };
    draw();
  }

  private openResetConfirm(): void {
    $('reset-confirm').hidden = false;
    ($('btn-reset-cancel') as HTMLButtonElement).focus(); // the safe choice has focus
  }

  private closeResetConfirm(refocus = true): void {
    $('reset-confirm').hidden = true;
    if (refocus) ($('btn-reset-levels') as HTMLButtonElement).focus();
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (!$('reset-confirm').hidden) {
        if (e.key === 'Escape') {
          e.preventDefault();
          this.closeResetConfirm();
        }
        return;
      }
      if (this.log.isOpen) {
        if (e.key === 'Escape') {
          audio.popClose(); // v1.45
          this.log.close();
        }
        return;
      }
      if (!$('menu').hidden || !this.controller.state) return;

      if (!$('question').hidden && this.continuing) {
        if (e.key === ' ' || e.code === 'Space' || e.key === 'Enter') {
          e.preventDefault();
          this.finishContinue();
        }
        return;
      }

      // Paused: P resumes; nothing else reaches the game.
      if (!$('pause').hidden) {
        if ((e.key === 'p' || e.key === 'P') && !e.repeat) this.resume();
        e.preventDefault();
        return;
      }

      if (this.controller.state.fight) {
        const pushKeys = ['ArrowLeft', 'ArrowRight', 'a', 'A', 'd', 'D', ' '];
        if (pushKeys.includes(e.key)) {
          e.preventDefault();
          if (!e.repeat) this.controller.push(); // holding a key down doesn't count
        }
        return;
      }

      if (!$('question').hidden && this.review) {
        if (e.key === ' ' || e.code === 'Space') {
          e.preventDefault();
          this.askAgain();
        } else if (e.key === 'Escape') {
          audio.button('down');
          this.closeReview();
        }
        return;
      }
      if (!$('question').hidden) {
        const n = Number(e.key);
        if (n >= 1 && n <= 4) this.chooseAnswer(n - 1);
        if (e.key === 'Escape' && !this.questionLocked) {
          audio.button('down');
          this.controller.cancelQuestion();
        }
        return;
      }
      if (!$('win').hidden) return;
      if (!$('lost').hidden) {
        if (e.key === 'Enter' || e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          this.playRun();
        }
        return;
      }

      const dir = KEY_DIRS[e.key] ?? KEY_DIRS[e.key.toLowerCase()];
      if (dir) {
        e.preventDefault();
        this.controller.moveSelected(dir);
      } else if (e.key === 'p' || e.key === 'P') {
        // P pauses the level (v1.6). It was Esc, but when the game is embedded in
        // another page that page takes Esc and focus leaves the game, so the next
        // press never arrives. Ignore a held key.
        if (!e.repeat) this.pause();
      } else if (e.key === 'r' || e.key === 'R') {
        this.restartLevel(); // not mid-"caught" animation (v1.15); behind the iris (v1.39)
      }
    });
  }

  // ---------------------------------------------------------------- state sync

  private onChange({ state, events, reset }: ChangeInfo): void {
    const { boarded, required } = boardedCount(state);
    $('hud-level').textContent = `${this.controller.levelIndex + 1}. ${this.controller.level.name}`;
    if (reset) $('scenery').dataset.theme = this.controller.level.theme ?? 'sea';
    this.renderAboard(boarded, required, reset);
    this.renderLives();

    if (reset || state.status !== 'playing') this.endReview();
    if (reset) {
      this.endContinue();
      this.winWaiting = false;
    }

    if (reset) {
      clearTimeout(this.winTimer);
      clearTimeout(this.lostTimer);
      $('unlocked').hidden = true;
      this.snapshotUnlockProgress(); // for the "+x" on the win card (v1.18)
      $('win').hidden = true;
      $('lost').hidden = true;
      $('question').hidden = true;
      this.shownQuestionId = null;
      this.questionLocked = false;
      const intro = this.controller.level.intro;
      $('intro-text').textContent = intro ?? '';
      $('intro').hidden = !intro;
    } else if (events.some((e) => e.type === 'moved')) {
      $('intro').hidden = true; // the hint gets out of the way once the player starts moving
    }

    if (!$('question').hidden) this.updateHurry(); // count down as the wolf moves

    this.syncStruggle(state, events);

    if (state.pending && !this.questionLocked && state.pending.questionId !== this.shownQuestionId) {
      questionHistory.asked(state.pending.questionId);
      this.renderQuestion();
    } else if (!state.pending && !this.questionLocked && !this.review && !this.continuing) {
      $('question').hidden = true;
      this.shownQuestionId = null;
    }

    const eaten = events.find((e) => e.type === 'eaten');
    if (eaten?.type === 'eaten') {
      // Let the step or glide land, then the full fight cloud, then prompt to restart.
      const lead = events.some((e) => e.type === 'predatorMoved') ? PREDATOR_SLIDE_MS : MOVE_MS;
      const look = speciesDisplay(state.animals[eaten.animals[0]!]!.species);
      const victim = eaten.animals.length === 2 ? `pair of ${look.plural.toLowerCase()}` : look.name.toLowerCase();
      // Being caught costs a life.
      if (this.run) {
        const r = loseLife(this.run, this.controller.levels.length);
        this.run = r.run;
        this.lostOutcome = r.outcome;
      }
      this.lostTimer = window.setTimeout(() => this.showLost(victim), lead + FIGHT_MS);
    }

    if (events.some((e) => e.type === 'won')) {
      // A raven left on the board flies away first (v1.0).
      const ravens = Object.values(state.pieces).some(
        (p) => p.members.length === 1 && FLY_AWAY_SPECIES.includes(state.animals[p.members[0]]!.species),
      );
      // Long enough to enjoy the all-aboard sparks (v1.14), or for a raven to fly off.
      this.winAfter = performance.now() + (ravens ? FLY_AWAY_DELAY_MS + FLY_AWAY_MS + 150 : 1700);
      // If the winning move came through a gate, wait until the player closes the card.
      if (this.continuing) this.winWaiting = true;
      else this.winTimer = window.setTimeout(() => this.showWin(), this.winAfter - performance.now());
    }
  }

  /**
   * "x of y animals aboard" (v1.14): when more animals board, the new number
   * appears several times bigger, faded, and eases down into place over the old
   * one, which it then replaces.
   */
  private aboardShown = -1;
  private renderAboard(boarded: number, required: number, reset: boolean): void {
    const el = $('hud-count');
    let num = el.querySelector<HTMLElement>('.hud-n');
    let rest = el.querySelector<HTMLElement>('.hud-rest');
    if (!num || !rest) {
      el.replaceChildren();
      num = document.createElement('span');
      num.className = 'hud-n';
      rest = document.createElement('span');
      rest.className = 'hud-rest';
      el.append(num, rest);
    }
    rest.textContent = ` of ${required} animals aboard`;
    const grew = !reset && this.aboardShown >= 0 && boarded > this.aboardShown;
    this.aboardShown = boarded;
    if (!grew || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      el.querySelectorAll('.hud-n-ghost').forEach((g) => g.remove());
      num.classList.remove('leaving');
      num.textContent = String(boarded);
      return;
    }
    const ghost = document.createElement('span');
    ghost.className = 'hud-n-ghost';
    ghost.textContent = String(boarded);
    ghost.setAttribute('aria-hidden', 'true');
    num.appendChild(ghost);
    const target = num;
    ghost.addEventListener('animationend', () => {
      if (!ghost.isConnected) return;
      ghost.remove();
      if (target.firstChild) target.firstChild.textContent = String(boarded);
      if (!target.querySelector('.hud-n-ghost')) target.classList.remove('leaving');
    });
    // The old number fades out underneath as the new one lands.
    target.classList.remove('leaving');
    void target.offsetWidth;
    target.classList.add('leaving');
  }

  // ---------------------------------------------------------------- question

  /**
   * "Hurry!" warning: only while the animal answering is inside a patrol zone and
   * the patrol keeps moving during questions. Counts down to the nearest wolf.
   */
  private updateHurry(): void {
    const hurry = $('question-hurry');
    const state = this.controller.state;
    const threat = this.review ? threatTo(state, this.review.pieceId) : questionThreat(state);
    hurry.hidden = !threat;
    if (threat) {
      const unit = threat.steps === 1 ? 'step' : 'steps';
      hurry.textContent = `Hurry! The ${PREDATOR_NAME.toLowerCase()} is still coming! ${threat.steps} ${unit} away!`;
    }
  }

  private renderQuestion(): void {
    const pending = this.controller.state.pending;
    if (!pending) return;
    const q = QUESTIONS.find((x) => x.id === pending.questionId);
    if (!q) return;
    this.shownQuestionId = q.id;
    this.endReview();

    $('question-context').textContent = pending.phase === 'enter' ? 'To enter the gate…' : 'To leave the gate…';
    this.updateHurry();
    $('question-prompt').textContent = q.prompt;
    const fb = $('question-feedback');
    fb.textContent = '';
    fb.className = 'feedback';
    const choices = $('question-choices');
    choices.innerHTML = '';
    q.choices.forEach((text, i) => {
      const b = document.createElement('button');
      b.innerHTML = `<span class="key">${i + 1}</span><span></span>`;
      b.lastElementChild!.textContent = text;
      b.addEventListener('click', (e) => {
        e.stopPropagation(); // the answering click must not also count as "tap the card"
        this.chooseAnswer(i);
      });
      choices.appendChild(b);
    });
    $('question-cancel').hidden = false;
    $('question').hidden = false;
    choices.querySelector('button')?.focus({ preventScroll: true });
  }

  private chooseAnswer(index: number): void {
    if (this.questionLocked || !this.controller.state.pending) return;
    const buttons = [...$('question-choices').querySelectorAll('button')];
    if (index >= buttons.length) return;

    const pending = this.controller.state.pending;
    const question = QUESTIONS.find((q) => q.id === pending.questionId);
    const unlockedBefore = unlockedSet(QUESTIONS, questionProgress.isRevealed);
    if (question) questionProgress.reveal(question.id); // the player now sees its answer
    // A difficulty unlocked just now (v1.18): a small notice now, a celebration after the level.
    for (const mode of newlyUnlocked(unlockedBefore, QUESTIONS, questionProgress.isRevealed)) {
      this.showUnlockToast(mode);
      if (!this.celebrations.includes(mode)) this.celebrations.push(mode);
    }
    this.questionLocked = true;
    const events: readonly GameEvent[] = this.controller.answer(index);
    const answered = events.find((e) => e.type === 'questionAnswered');
    const correct = answered?.type === 'questionAnswered' && answered.correct;
    if (question) questionHistory.answered(question.id, correct);

    buttons.forEach((b) => (b.disabled = true));
    buttons[index]!.classList.add(correct ? 'correct' : 'wrong');
    $('question-cancel').hidden = true;
    const fb = $('question-feedback');

    if (correct) {
      fb.textContent = 'Correct! The gate opens.';
      fb.className = 'feedback good big';
      this.questionLocked = false;
      this.startContinue();
      return;
    }

    // Wrong: show the right answer and wait for the player to choose what's next.
    if (question) buttons[question.correctIndex]?.classList.add('correct');
    fb.textContent = 'Not quite. The right answer is shown in green.';
    fb.className = 'feedback bad';
    this.questionLocked = false;
    this.startReview(pending.move.pieceId, pending.move.dir);
  }

  /** Card stays up after a correct answer; wolves wait, since the player can't act. */
  private startContinue(): void {
    this.continuing = true;
    $('question-continue').hidden = false;
    $('question').classList.add('continuing');
    this.controller.paused = true;
  }

  private endContinue(): void {
    if (!this.continuing) return;
    this.continuing = false;
    $('question-continue').hidden = true;
    $('question').classList.remove('continuing');
    if ($('menu').hidden) this.controller.paused = false;
  }

  private finishContinue(): void {
    this.endContinue();
    if (this.controller.state.pending) {
      this.renderQuestion(); // second gate in the same step
      return;
    }
    $('question').hidden = true;
    this.shownQuestionId = null;
    if (this.winWaiting) {
      this.winWaiting = false;
      this.winTimer = window.setTimeout(() => this.showWin(), Math.max(250, this.winAfter - performance.now()));
    }
  }

  private startReview(pieceId: PieceId, dir: Direction): void {
    this.review = { pieceId, dir };
    this.shownQuestionId = null; // the next question renders even if it repeats
    $('question-next').hidden = false;
    if (TESTING) $('question-close').hidden = false;
    document.querySelector('.question-panel')!.classList.add('reviewing');
    // In levels where wolves freeze during questions, they also wait while the player reads.
    if (!this.controller.state.patrolDuringQuestions) this.controller.paused = true;
    this.updateHurry();
  }

  private endReview(): void {
    if (!this.review) return;
    this.review = null;
    $('question-next').hidden = true;
    if (TESTING) $('question-close').hidden = true;
    document.querySelector('.question-panel')!.classList.remove('reviewing');
    if ($('menu').hidden) this.controller.paused = false;
  }

  /** New question for the same move. Closes the card if the move is no longer possible. */
  private askAgain(): void {
    const review = this.review;
    if (!review) return;
    this.controller.retryMove(review.pieceId, review.dir);
    // No new question: the move was blocked (a wolf may stand in the way now) or went through.
    if (!this.controller.state.pending) this.closeReview();
  }

  private closeReview(): void {
    const pieceId = this.review?.pieceId;
    this.endReview();
    if (pieceId) this.controller.regainControl(pieceId);
    $('question').hidden = true;
    this.shownQuestionId = null;
  }

  // ---------------------------------------------------------------- lost

  /**
   * An animal has just been caught and the fight cloud is still playing (the
   * "Caught!" card isn't up yet). Retry input waits for it, so the animation
   * isn't skipped (v1.15).
   */
  private get catching(): boolean {
    return this.controller.state?.status === 'lost' && ($('lost') as HTMLElement).hidden === true;
  }

  private showLost(victim: string): void {
    const wolf = PREDATOR_NAME.toLowerCase();
    const run = this.run;
    const lives = $('lost-lives');
    lives.innerHTML = '';
    if (run && this.lostOutcome === 'retry') {
      lives.replaceChildren(...hearts(run.lives, runRules(run).lives));
      // The life just lost falls out of its place, spinning, and fades (v1.15).
      const gone = lives.children[run.lives];
      if (runRules(run).lives <= 10 && gone instanceof HTMLElement) {
        const falling = document.createElement('span');
        falling.className = 'heart full heart-falling';
        falling.style.setProperty('--spin', `${Math.random() < 0.5 ? -1 : 1}`);
        gone.appendChild(falling);
        falling.addEventListener('animationend', () => falling.remove());
      }
      $('lost-title').textContent = 'Caught!';
      $('lost-text').textContent = `The ${wolf} caught your ${victim}. ${run.lives} ${run.lives === 1 ? 'life' : 'lives'} left.`;
      $('lost-restart').textContent = 'Try again';
    } else if (run) {
      const back = run.level;
      $('lost-title').textContent = 'Out of lives';
      $('lost-text').textContent =
        `The ${wolf} caught your ${victim}. ` +
        (back === 1
          ? 'Your run starts again from level 1.'
          : `Back to the checkpoint at level ${back} with full lives.`);
      $('lost-restart').textContent = `Restart from level ${back}`;
    } else {
      $('lost-title').textContent = 'Caught!';
      $('lost-text').textContent = `The ${wolf} caught your ${victim}.`;
      $('lost-restart').textContent = 'Try again';
    }
    $('lost').hidden = false;
    ($('lost-restart') as HTMLButtonElement).focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- win

  private showWin(): void {
    const { required } = boardedCount(this.controller.state);
    $('win-text').textContent = `All ${required} animals are safely aboard the ark.`;
    $('win-next').hidden = !this.controller.hasNextLevel;
    levelProgress.complete(this.controller.levelIndex + 1); // v1.55: every win, the last level too
    if (this.controller.hasNextLevel) levelProgress.reach(this.controller.levelIndex + 2);
    // The run moves on now, so "Continue" on the start screen resumes at the next level.
    if (this.run) {
      this.wonLevel = this.run.level;
      if (this.controller.hasNextLevel) this.run = nextLevel(this.run);
    }
    // Expert and Scholar keep their difficulty for the whole run.
    const fixed = !!this.run && (runRules(this.run).fixedRun || this.run.mode === 'custom');
    $('win-difficulty-wrap').hidden = !this.controller.hasNextLevel || fixed;
    // Difficulties unlocked during this level are celebrated first, then the win card (v1.18).
    if (this.celebrations.length > 0) this.showCelebration(() => this.revealWinCard());
    else this.revealWinCard();
  }

  private revealWinCard(): void {
    $('win').hidden = false;
    this.renderUnlockProgress();
    ($(this.controller.hasNextLevel ? 'win-next' : 'win-replay') as HTMLButtonElement).focus({ preventScroll: true });
  }

  // (Save codes, v1.19–1.37: the "Move your progress" panel was removed in v1.38; saveGame.ts still has them.)

  // ---------------------------------------------------------------- unlocking difficulties (v1.18)

  /** Discoveries counting towards each locked difficulty when the level started. */
  private unlockBase = new Map<PlayDifficulty, number>();
  /** Difficulties unlocked since the last cleared level, waiting for their celebration. */
  private celebrations: PlayDifficulty[] = [];
  private toastTimer = 0;

  private snapshotUnlockProgress(): void {
    this.unlockBase.clear();
    for (const mode of Object.keys(UNLOCKS) as PlayDifficulty[])
      this.unlockBase.set(mode, unlockProgress(mode, QUESTIONS, questionProgress.isRevealed)!.have);
  }

  private static modeName(mode: PlayDifficulty): string {
    return mode === 'custom' ? 'Custom' : MODES[mode].label;
  }

  /**
   * The win card's progress meters. Normally one: the difficulty unlocked this
   * level (full, gold), otherwise the locked one closest to unlocking. Since
   * v1.37, when a level moved both the any-question count (Expert, Custom) and
   * the hard-question count (Scholar), it shows one meter for each. Each fills
   * from where it stood when the level started, the count ticks up, "Discover n
   * more" counts down, and the gain floats up as "+x".
   */
  private renderUnlockProgress(): void {
    const wrap = $('win-unlock');
    const now = (m: PlayDifficulty) => unlockProgress(m, QUESTIONS, questionProgress.isRevealed)!;
    const before = (m: PlayDifficulty) => Math.min(this.unlockBase.get(m) ?? now(m).have, now(m).have);
    const justDone = (m: PlayDifficulty) => before(m) < now(m).need && now(m).have >= now(m).need;
    const locked = lockedByCloseness(QUESTIONS, questionProgress.isRevealed);
    const pick = (hard: boolean): PlayDifficulty | undefined => {
      const ofKind = (m: PlayDifficulty) => UNLOCKS[m]!.hardOnly === hard;
      return (Object.keys(UNLOCKS) as PlayDifficulty[]).filter(ofKind).find(justDone) ?? locked.find(ofKind);
    };
    const moved = [pick(false), pick(true)].filter((m): m is PlayDifficulty => !!m && now(m).have > before(m));
    const modes =
      moved.length > 0 ? moved : [(Object.keys(UNLOCKS) as PlayDifficulty[]).find(justDone) ?? locked[0]].filter((m): m is PlayDifficulty => !!m);
    if (modes.length === 0) {
      wrap.hidden = true;
      return;
    }
    wrap.replaceChildren(...modes.map((m) => this.unlockMeter(m, before(m), now(m).have, now(m).need)));
    wrap.hidden = false;
  }

  /** One progress meter for `mode`, animating from `from` to `have` out of `need`. */
  private unlockMeter(mode: PlayDifficulty, from: number, have: number, need: number): HTMLElement {
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) => {
      const e = document.createElement(tag);
      e.className = cls;
      return e;
    };
    const kind = UNLOCKS[mode]!.hardOnly ? 'hard questions' : 'questions';
    const name = `${Ui.modeName(mode)} mode`;
    const left = need - have;
    const gain = have - from;
    const meter = make('div', 'wu-meter');
    // Label: "Unlock Expert mode" … "68 / 100 questions".
    const label = make('div', 'wu-label');
    const title = make('span', 'wu-name');
    title.textContent = left === 0 ? `${name} unlocked!` : `Unlock ${name}`;
    const count = make('span', 'wu-count');
    const haveEl = make('b', 'wu-num');
    const needEl = make('strong', 'wu-need');
    needEl.textContent = `${need} ${kind}`;
    haveEl.classList.toggle('gold', left === 0);
    needEl.classList.toggle('gold', left === 0);
    count.append(haveEl, ' / ', needEl);
    label.append(title, count);
    // Track.
    const track = make('div', 'wu-track');
    const fill = make('div', 'wu-fill');
    const gainEl = make('span', 'wu-gain');
    const sparks = make('span', 'wu-sparks');
    gainEl.setAttribute('aria-hidden', 'true');
    sparks.setAttribute('aria-hidden', 'true');
    track.append(fill, gainEl, sparks);
    // "Discover 32 more questions at the gates to unlock Expert mode." (hidden at the goal).
    const note = make('p', 'wu-note');
    const leftEl = make('b', 'wu-num');
    note.hidden = left === 0;
    note.append('Discover ', leftEl, ` more ${left === 1 ? kind.replace(/s$/, '') : kind} at the gates to unlock ${name}.`);
    meter.append(label, track, note);

    // The numbers count: "have" up from where the level began, "left" down (v1.37).
    const show = (v: number) => {
      haveEl.textContent = String(v);
      leftEl.textContent = String(need - v);
      const c = need - v === 0 ? '' : nearColour(v / need);
      haveEl.style.color = c;
      leftEl.style.color = c;
    };
    show(from);
    if (gain > 0) {
      const start = performance.now() + 250;
      const dur = Math.min(1200, 300 + gain * 60);
      const tick = () => {
        const t = Math.max(0, Math.min(1, (performance.now() - start) / dur));
        show(Math.round(from + gain * (1 - Math.pow(1 - t, 3))));
        if (t < 1 && meter.isConnected) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
    if (left === 0 && gain > 0) window.setTimeout(() => this.milestoneSparks(sparks), 900);
    fill.classList.toggle('done', left === 0);
    // Start where the level began, then grow to now.
    fill.style.transition = 'none';
    fill.style.width = `${(from / need) * 100}%`;
    window.setTimeout(() => {
      fill.style.transition = '';
      fill.style.width = `${(have / need) * 100}%`;
    }, 250);
    gainEl.textContent = gain > 0 ? `+${gain}` : '';
    gainEl.style.left = `${Math.max(4, Math.min(96, (have / need) * 100))}%`;
    if (gain > 0) gainEl.classList.add('go');
    return meter;
  }

  /** A grand burst of gold sparks from the full progress bar (v1.33). */
  private milestoneSparks(host: HTMLElement): void {
    host.replaceChildren();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (let i = 0; i < 28; i++) {
      const s = document.createElement('i');
      const a = Math.random() * Math.PI * 2;
      const r = 30 + Math.random() * 60;
      s.style.left = `${Math.random() * 100}%`;
      s.style.setProperty('--dx', `${Math.cos(a) * r}px`);
      s.style.setProperty('--dy', `${Math.sin(a) * r * 0.7 - 10}px`);
      s.style.animationDelay = `${Math.random() * 0.35}s`;
      host.append(s);
    }
    window.setTimeout(() => host.replaceChildren(), 1600);
  }

  /** Mid-level: a small sparkling notice at the top middle, with a quick "shing". */
  private showUnlockToast(mode: PlayDifficulty): void {
    const toast = $('unlock-toast');
    $('unlock-toast-text').textContent = `${Ui.modeName(mode)} unlocked!`;
    toast.hidden = true;
    void toast.offsetWidth;
    toast.hidden = false; // restarts its animation
    audio.unlockShing();
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (toast.hidden = true), 3300);
  }

  /** After the level: the celebration card, one per newly unlocked difficulty, then `done`. */
  private showCelebration(done: () => void): void {
    const mode = this.celebrations.shift();
    if (!mode) {
      done();
      return;
    }
    const rules = mode === 'custom' ? null : MODES[mode];
    $('unlocked-title').textContent = Ui.modeName(mode);
    $('unlocked-text').textContent =
      mode === 'custom'
        ? 'Make your own rules: pick the questions, lives and checkpoints. Find it under Difficulty on the level list.'
        : `${this.modeSummary(rules!)}. Find it under Difficulty on the level list.`;
    this.throwConfetti();
    $('unlocked').hidden = false;
    audio.unlockFanfare();
    const ok = $('unlocked-ok') as HTMLButtonElement;
    ok.focus({ preventScroll: true });
    ok.onclick = () => {
      $('unlocked').hidden = true;
      this.showCelebration(done);
    };
  }

  private throwConfetti(): void {
    const box = $('unlocked-confetti');
    box.replaceChildren();
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#f2b33d', '#ffd86b', '#7b5cc4', '#ff8fb1', '#4caf6e', '#5fb3e0', '#ffffff'];
    for (let i = 0; i < 70; i++) {
      const c = document.createElement('i');
      c.style.left = `${Math.random() * 100}%`;
      c.style.background = colors[i % colors.length]!;
      c.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
      c.style.setProperty('--rot', `${(Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540)}deg`);
      c.style.setProperty('--dur', `${2 + Math.random() * 1.6}s`);
      c.style.setProperty('--delay', `${Math.random() * 0.6}s`);
      if (i % 3 === 0) c.style.borderRadius = '50%';
      box.appendChild(c);
    }
  }
}
