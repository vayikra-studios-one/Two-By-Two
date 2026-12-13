import { audio } from '../audio/AudioEngine';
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
import { levelProgress } from './levelProgress';
import { custom, FAVOURITES } from './customSettings';
import { library } from './library';
import { unlockStatus } from './unlocks';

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
  easy: 'Easy questions.',
  medium: 'Medium questions.',
  hard: 'Hard questions.',
  expert: 'Hard questions, faster wolves, fewer lives. Starts at level 1.',
  scholar: 'Hard questions, the fastest wolves and a single life. Starts at level 1.',
  custom: 'Your own mix of questions, lives and checkpoints.',
};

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
  /** The run in progress: difficulty, level number and lives left. */
  private run: Run | null = null;
  private lostOutcome: 'retry' | 'checkpoint' = 'retry';
  /** Level number just won, so "Play again" can replay it after the run has moved on. */
  private wonLevel = 0;
  /** A Custom run's question pool, fixed when the run starts. */
  private runPool: readonly Question[] | null = null;

  constructor(private readonly controller: GameController) {
    this.buildMenu();
    this.bindButtons();
    this.bindKeyboard();
    this.bindSounds();
    this.bindStruggle();
    this.bindPause();
    this.bindDifficultyMenu();
    questionProgress.onChange(() => !$('menu').hidden && this.refreshMenu());
    controller.subscribe((info) => this.onChange(info));
  }

  showMenu(): void {
    this.controller.paused = true;
    $('pause').hidden = true;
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
    this.startLevel(this.run.level - 1);
  }

  private startLevel(index: number): void {
    this.controller.paused = false;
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
    const count = this.controller.levels.length;
    const checkpoints = checkpointsUpTo(count, rules);
    const bypass = levelProgress.bypass();

    const cp =
      checkpoints.length === 1
        ? 'no checkpoints: running out sends you back to level 1'
        : `checkpoints at levels ${checkpoints.join(', ')}`;
    const lives = `${rules.lives} ${rules.lives === 1 ? 'life' : 'lives'}`;
    const speed =
      rules.predatorTimeFactor < 1
        ? ` · wolves take ${Math.round((1 - rules.predatorTimeFactor) * 100)}% less time per tile`
        : '';
    const fixed = rules.fixedRun ? ' · starts at level 1, difficulty fixed for the run' : '';
    const pool = mode === 'custom' ? custom.pool(QUESTIONS).length : null;
    const poolText = pool === null ? '' : pool === 0 ? ' · no questions chosen yet' : ` · ${pool} question${pool === 1 ? '' : 's'}`;
    $('mode-info').textContent = `${lives} · ${cp}${speed}${fixed}${poolText}.`;

    $('level-list')
      .querySelectorAll<HTMLButtonElement>('button')
      .forEach((btn, i) => {
        const n = i + 1;
        const lockedByProgress = !levelProgress.isUnlocked(n);
        const lockedByMode = rules.fixedRun && n !== 1 && !bypass;
        btn.disabled = lockedByProgress || lockedByMode;
        const tag = btn.querySelector('.level-tag')!;
        tag.className = 'level-tag';
        if (lockedByProgress) tag.textContent = '🔒';
        else if (lockedByMode) tag.textContent = 'Start at 1';
        else if (checkpoints.includes(n)) {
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

    const bypassBtn = $('btn-bypass');
    bypassBtn.setAttribute('aria-pressed', String(bypass));
    bypassBtn.textContent = bypass ? 'Level locks: Off (bypassed)' : 'Level locks: On';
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
    $('btn-menu').addEventListener('click', () => this.showMenu());
    $('btn-difficulty').addEventListener('click', () => this.openDifficultyMenu());
    $('btn-log').addEventListener('click', () => this.log.open());
    $('btn-continue').addEventListener('click', () => this.playRun());
    $('btn-bypass').addEventListener('click', () => {
      levelProgress.setBypass(!levelProgress.bypass());
      this.refreshMenu();
    });
    $('btn-reset-levels').addEventListener('click', () => {
      levelProgress.reset();
      this.run = null;
      this.refreshMenu();
    });
    $('btn-restart').addEventListener('click', () => {
      $('win').hidden = true;
      this.controller.restart();
    });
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
      const picker = b.closest('[data-difficulty-picker]');
      if (picker && b.dataset.difficulty) audio.difficulty(b.dataset.difficulty);
      else if (b.dataset.sfx === 'close') audio.button('down');
      else if (b.dataset.sfx !== 'none') audio.button('up');
    });
    const music = $('btn-music') as HTMLButtonElement;
    const sfx = $('btn-sfx') as HTMLButtonElement;
    const render = () => {
      music.textContent = `Music: ${audio.settings.music ? 'On' : 'Off'}`;
      music.setAttribute('aria-pressed', String(audio.settings.music));
      sfx.textContent = `Sound effects: ${audio.settings.sfx ? 'On' : 'Off'}`;
      sfx.setAttribute('aria-pressed', String(audio.settings.sfx));
    };
    audio.onChange(render);
    render();
    music.addEventListener('click', () => {
      audio.setMusic(!audio.settings.music);
      audio.button(audio.settings.music ? 'up' : 'down');
    });
    sfx.addEventListener('click', () => {
      // Turning off: the falling sound plays first. Turning on: the rising sound plays after.
      if (audio.settings.sfx) audio.button('down');
      audio.setSfx(!audio.settings.sfx);
      if (audio.settings.sfx) audio.button('up');
    });
  }

  // ---------------------------------------------------------------- difficulty menu (v1.4)

  private modeSummary(rules: ModeRules): string {
    const count = this.controller.levels.length;
    const cps = checkpointsUpTo(count, rules);
    const cp =
      cps.length === 1
        ? 'no checkpoints'
        : rules.checkpointEvery && !rules.checkpointLevels
          ? `checkpoints every ${rules.checkpointEvery} levels`
          : `checkpoints at ${cps.join(', ')}`;
    const wolves = rules.predatorTimeFactor < 1 ? ` · wolves ${Math.round((1 - rules.predatorTimeFactor) * 100)}% quicker` : '';
    return `${rules.lives} ${rules.lives === 1 ? 'life' : 'lives'} · ${cp}${wolves}`;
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
        sum.textContent = lock.unlocked ? `${this.modeSummary(rules)}. ${MODE_BLURB[d]}` : `🔒 ${lock.message} to unlock.`;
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
      ...library.collections().map((c) => chip(c.id, c.name, c.ids.length, st.sources.includes(c.id))),
    );
    const pool = custom.pool(QUESTIONS).length;
    $('dm-pool').textContent =
      pool === 0
        ? 'Choose at least one set of questions. Collections and favourites are made in the question log.'
        : `${pool} question${pool === 1 ? '' : 's'} in the pool. A question in more than one set still counts once.`;
    $('dm-pool').classList.toggle('warn', pool === 0);
    ($('dm-lives') as HTMLInputElement).value = String(custom.rules().lives);
    $('dm-checkpoints')
      .querySelectorAll<HTMLButtonElement>('[data-cp]')
      .forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cp === st.checkpoints.kind)));
    const levels = $('dm-levels');
    levels.hidden = st.checkpoints.kind !== 'levels';
    const chosen = checkpointsUpTo(this.controller.levels.length, custom.rules());
    levels.replaceChildren(
      ...this.controller.levels.map((_, i) => {
        const n = i + 1;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `dm-level${chosen.includes(n) ? ' on' : ''}`;
        b.dataset.level = String(n);
        b.textContent = String(n);
        b.setAttribute('aria-pressed', String(chosen.includes(n)));
        b.setAttribute('aria-label', `Level ${n}${n === 1 ? ' (always a checkpoint)' : ''}`);
        if (n === 1) b.disabled = true; // a run always restarts from level 1 at worst
        return b;
      }),
    );
    $('dm-cp-note').textContent =
      chosen.length === 1 ? 'No checkpoints: running out of lives sends you back to level 1.' : `Checkpoints at levels ${chosen.join(', ')}.`;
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
    $('dm-lives-down').addEventListener('click', () => setLives(custom.rules().lives - 1));
    $('dm-lives-up').addEventListener('click', () => setLives(custom.rules().lives + 1));
    $('dm-checkpoints').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cp]');
      if (!b) return;
      const kind = b.dataset.cp as 'every5' | 'every10' | 'none' | 'levels';
      if (kind === 'levels') {
        // Start from whatever checkpoints are showing now, then let the player tap levels.
        const now = checkpointsUpTo(this.controller.levels.length, custom.rules());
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
      if (!$('difficulty-menu').hidden) this.renderCustomSettings();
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
    audio.button('up');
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
        const look = speciesDisplay(species);
        const who = piece.members.length === 2 ? `Your ${look.plural.toLowerCase()}` : `Your ${look.name.toLowerCase()}`;
        $('struggle-text').textContent = `${who} ${piece.members.length === 2 ? 'are' : 'is'} wrestling a wolf. Push fast to drive it off!`;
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
    ($('struggle-fill') as HTMLElement).style.width = `${(100 * f.pushes) / f.needed}%`;
    // The time bar follows the controller's clock between state changes.
    cancelAnimationFrame(this.struggleFrame);
    const draw = () => {
      const now = this.controller.state.fight;
      if (!now) return;
      ($('struggle-time') as HTMLElement).style.width = `${Math.max(0, (100 * now.msLeft) / now.totalMs)}%`;
      this.struggleFrame = requestAnimationFrame(draw);
    };
    draw();
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (this.log.isOpen) {
        if (e.key === 'Escape') {
          audio.button('down');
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
        this.controller.restart();
      }
    });
  }

  // ---------------------------------------------------------------- state sync

  private onChange({ state, events, reset }: ChangeInfo): void {
    const { boarded, required } = boardedCount(state);
    $('hud-level').textContent = `${this.controller.levelIndex + 1}. ${this.controller.level.name}`;
    $('hud-count').textContent = `${boarded} of ${required} animals aboard`;
    this.renderLives();

    if (reset || state.status !== 'playing') this.endReview();
    if (reset) {
      this.endContinue();
      this.winWaiting = false;
    }

    if (reset) {
      clearTimeout(this.winTimer);
      clearTimeout(this.lostTimer);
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
        const r = loseLife(this.run);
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
      this.winAfter = performance.now() + (ravens ? FLY_AWAY_DELAY_MS + FLY_AWAY_MS + 150 : 650);
      // If the winning move came through a gate, wait until the player closes the card.
      if (this.continuing) this.winWaiting = true;
      else this.winTimer = window.setTimeout(() => this.showWin(), this.winAfter - performance.now());
    }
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
    if (question) questionProgress.reveal(question.id); // the player now sees its answer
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
    document.querySelector('.question-panel')!.classList.add('reviewing');
    // In levels where wolves freeze during questions, they also wait while the player reads.
    if (!this.controller.state.patrolDuringQuestions) this.controller.paused = true;
    this.updateHurry();
  }

  private endReview(): void {
    if (!this.review) return;
    this.review = null;
    $('question-next').hidden = true;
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

  private showLost(victim: string): void {
    const wolf = PREDATOR_NAME.toLowerCase();
    const run = this.run;
    const lives = $('lost-lives');
    lives.innerHTML = '';
    if (run && this.lostOutcome === 'retry') {
      lives.replaceChildren(...hearts(run.lives, runRules(run).lives));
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
    levelProgress.won(this.controller.levelIndex + 1);
    if (this.controller.hasNextLevel) levelProgress.reach(this.controller.levelIndex + 2);
    // The run moves on now, so "Continue" on the start screen resumes at the next level.
    if (this.run) {
      this.wonLevel = this.run.level;
      if (this.controller.hasNextLevel) this.run = nextLevel(this.run);
    }
    // Expert and Scholar keep their difficulty for the whole run.
    const fixed = !!this.run && (runRules(this.run).fixedRun || this.run.mode === 'custom');
    $('win-difficulty-wrap').hidden = !this.controller.hasNextLevel || fixed;
    $('win').hidden = false;
    ($(this.controller.hasNextLevel ? 'win-next' : 'win-replay') as HTMLButtonElement).focus({ preventScroll: true });
  }
}
