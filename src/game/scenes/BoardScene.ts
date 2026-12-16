import { audio } from '../audio/AudioEngine';
import Phaser from 'phaser';
import {
  cellAt,
  checkMove,
  DIRECTIONS,
  pieceAt,
  step,
  type Coord,
  type Direction,
  type GameEvent,
  type GameState,
  type Piece,
  type PieceId,
  type PredatorId,
  SHIELD_MS,
  SHIELD_WARN_MS,
} from '../../core';
import animalsAtlasUrl from '../../assets/animals.png';
import { ICON_FRAME_SIZE, PREDATOR_ASLEEP_FRAME, PREDATOR_FRAME, speciesDisplay } from '../../data/species';
import type { ChangeInfo, GameController } from '../GameController';
import { cellCenter, computeLayout, pointToCell, type BoardLayout } from '../view/layout';
import { FIGHT_MS, FLY_AWAY_DELAY_MS, FLY_AWAY_MS, FLY_AWAY_SPECIES, MOVE_MS, PREDATOR_SLIDE_MS } from '../view/timing';
import { squashAt } from '../view/squash';
import { arkSparks, FX, gateClear, selectSparks, landingDust, makeFxTextures, pairBurst, pawPrint, sleepyZ } from './fx';
import { TutorialCoach } from '../tutorial/coach';
import { CoachView } from '../tutorial/CoachView';
import { TESTING } from '../../env';

/** Ally and wolf shrink a little so both fit in the one cell they share. */
const CLASH_SCALE = 0.8;
const UI_FONT = 'Fredoka, ui-rounded, system-ui, sans-serif';
const ATLAS = 'animals';

const COLORS = {
  floorA: 0xf6e7c8,
  floorB: 0xefdcb6,
  grid: 0x000000,
  wall: 0x5c4433,
  wallTop: 0x7a5c46,
  wallBottom: 0x46321f,
  wood: 0xb57a43,
  woodLine: 0x8a5a2e,
  gate: 0x7b5cc4,
  gateEdge: 0x5a3fa0,
  spawn: 0x6dbb7c,
  spawnEdge: 0x4a9a5b,
  ring: 0xffe36e,
  pairEdge: 0xf4b942,
  shadow: 0x000000,
  danger: 0xd64034,
  thorn: 0x3f6b2a,
  thornDark: 0x2a4a1b,
  thornSpike: 0x8fbf5a,
  shield: 0x5aa9e6,
  shieldEdge: 0x1f6fb2,
};

interface PieceView {
  container: Phaser.GameObjects.Container;
  ring: Phaser.GameObjects.Graphics;
  memberCount: number;
  /** Shield bubble; redrawn every frame so it can drain and blink. */
  shield: Phaser.GameObjects.Graphics;
  /** Thorn badge with the struggles left. */
  trap: Phaser.GameObjects.Container;
  trapText: Phaser.GameObjects.Text;
  /** The animal's picture, its normal scale, and how far below its centre it stands. */
  icon: Phaser.GameObjects.Image;
  iconScale: number;
  iconFoot: number;
  /** Game time the animal lands from its last step (for the landing squash), v1.14. */
  landAt?: number;
  /** Idle life (v1.14): the current little hop or wiggle, and when the next one is due. */
  idleKind?: 'hop' | 'wiggle';
  /** The whitish-yellow glow around a selected animal (v1.29). */
  glow?: Phaser.FX.Glow;
  /** Fallback for browsers without WebGL: a soft halo behind the animal. */
  halo?: Phaser.GameObjects.Image;
  idleAt?: number;
  nextIdle?: number;
}

/** Landing squash: quick, small, back to rest within this time. */
const LAND_MS = 220;
const IDLE_HOP_MS = 460;
const IDLE_WIGGLE_MS = 620;

/**
 * Renders the board, pieces and predators from GameState and turns core events
 * into animations. Contains no game rules: input goes to GameController.
 */
/** Wolves growl at animals this many tiles away or closer, at most once per cooldown each (v1.33). */
const GROWL_TILES = 3;
const GROWL_COOLDOWN_MS = 3000;

/** Wooden wall colours (v1.33): warm timber rather than dark brown blocks. */
const WOOD = { plank: 0x9a6a3e, seam: 0x4a2c15, nail: 0x3b2a1e };

/** Scales a colour's brightness (f > 1 lighter, < 1 darker). */
function shade(color: number, f: number): number {
  const ch = (shift: number) => Math.max(0, Math.min(255, Math.round(((color >> shift) & 0xff) * f)));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * The v1.16 retry animation (water ripple, animals dropping back in, rewind
 * sound). Since v1.39 restarts happen behind the iris transition instead, so this
 * is off; the code stays in place (playRetry, retrySound) to be reused.
 */
const RIPPLE_RETRY = false;

export class BoardScene extends Phaser.Scene {
  private controller!: GameController;
  private layout!: BoardLayout;
  private boardG!: Phaser.GameObjects.Graphics;
  private labels!: Phaser.GameObjects.Container;
  private hintsG!: Phaser.GameObjects.Graphics;
  private badges!: Phaser.GameObjects.Container;
  private pieceLayer!: Phaser.GameObjects.Container;
  private predatorLayer!: Phaser.GameObjects.Container;
  private effectsLayer!: Phaser.GameObjects.Container;
  /** Marks on the ground under the animals: paw prints (v1.14). */
  private groundFx!: Phaser.GameObjects.Container;
  /** When each sleeping wolf next breathes out a "z" (v1.14). */
  private nextZ = new Map<PredatorId, number>();
  /** When each wolf last growled (v1.33). */
  private lastGrowl = new Map<PredatorId, number>();
  /** "Stuck!" labels over animals caught in thorns (v1.33). */
  private stuckLabels = new Map<PieceId, Phaser.GameObjects.Text>();
  private pawSide = 1;
  /** Gates just cleared, waiting for the question card to close before their effect plays (v1.17). */
  private gateFx: Coord[] = [];
  /** Level 1's coach (v1.14) and its drawing; play time counts only while the level is live. */
  private coach: TutorialCoach | null = null;
  private coachView: CoachView | null = null;
  private playClock = 0;
  private views = new Map<PieceId, PieceView>();
  private predatorViews = new Map<PredatorId, Phaser.GameObjects.Container>();
  private ringTween?: Phaser.Tweens.Tween;
  /** Where a touch began, to tell a tap from a swipe when it ends. */
  private touchStart: { id: number; x: number; y: number } | null = null;
  /** Where a mouse press began, and whether the click itself already moved an animal. */
  /** `held` (testing build, v1.58): the press was on the selected animal; click or drag is decided on release. */
  private mouseStart: { id: number; x: number; y: number; moved: boolean; held?: Coord } | null = null;
  /** Which piece is selected, and when it was, for its squash and stretch. */
  private squashId: PieceId | null = null;
  private squashFrom = 0;
  private readonly reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  constructor() {
    super('board');
  }

  init(data: { controller: GameController }): void {
    this.controller = data.controller;
  }

  preload(): void {
    this.load.spritesheet(ATLAS, animalsAtlasUrl, { frameWidth: ICON_FRAME_SIZE, frameHeight: ICON_FRAME_SIZE });
  }

  create(): void {
    this.textures.get(ATLAS).setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.boardG = this.add.graphics();
    this.labels = this.add.container();
    this.hintsG = this.add.graphics();
    this.groundFx = this.add.container();
    makeFxTextures(this);
    this.badges = this.add.container();
    this.pieceLayer = this.add.container();
    this.predatorLayer = this.add.container();
    this.effectsLayer = this.add.container();

    const unsubscribe = this.controller.subscribe((info) => this.onChange(info));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.rebuild());

    // Mouse: click an animal, then a square next to it. Touch (v1.12): tap an
    // animal to select it, then swipe anywhere to move it; a short touch is a tap.
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (!this.controller.state) return;
      if (isTouch(p)) this.touchStart = { id: p.id, x: p.x, y: p.y };
      else {
        // Mouse: a click works as before; a drag also moves, like a swipe (v1.14),
        // so the level 1 hand gesture works with a mouse too.
        const moves = this.controller.state.moveCount;
        const cell = pointToCell(this.layout, p.x, p.y);
        // Testing build (v1.58): a press on the selected animal, or on an empty square
        // away from it, waits for the release: a click does what it always did, a drag
        // just moves (so dragging the same animal again doesn't deselect it or call).
        if (TESTING && holdMousePress(this.controller, cell)) {
          this.mouseStart = { id: p.id, x: p.x, y: p.y, moved: false, held: cell };
          return;
        }
        this.controller.tapCell(cell);
        this.mouseStart = { id: p.id, x: p.x, y: p.y, moved: this.controller.state.moveCount !== moves };
      }
    });
    const touchEnd = (p: Phaser.Input.Pointer) => {
      if (!this.layout) return; // a release over the menus before any level is drawn
      const min = Math.max(16 * this.dpr, Math.min(this.layout.cell * 0.4, 36 * this.dpr));
      const swipeDir = (dx: number, dy: number) =>
        Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      // Testing build (v1.58): a swipe that starts on an animal moves that animal,
      // selected or not; one that starts anywhere else moves the selected animal.
      const swipeFrom = (dir: Direction, from: Coord) => {
        const start = pieceAt(this.controller.state, from);
        if (start && start.id !== this.controller.selected && !this.controller.state.pending) {
          this.controller.select(null);
          // v1.60: an animal swiped without being selected first calls, as a tap would.
          const species = this.controller.state.animals[start.members[0]]?.species;
          if (species && this.controller.state.status === 'playing' && !this.controller.state.fight) this.controller.onAnimalTap?.(species);
        }
        this.controller.swipe(dir, from);
      };
      const mouse = this.mouseStart;
      if (mouse && mouse.id === p.id) {
        this.mouseStart = null;
        const dx = p.x - mouse.x;
        const dy = p.y - mouse.y;
        if (TESTING && mouse.held) {
          if (Math.hypot(dx, dy) >= min) swipeFrom(swipeDir(dx, dy), mouse.held);
          else this.controller.tapCell(mouse.held);
          return;
        }
        if (!mouse.moved && this.controller.state && Math.hypot(dx, dy) >= min) {
          if (TESTING) swipeFrom(swipeDir(dx, dy), pointToCell(this.layout, mouse.x, mouse.y));
          else this.controller.swipe(swipeDir(dx, dy), pointToCell(this.layout, mouse.x, mouse.y));
        }
        return;
      }
      const start = this.touchStart;
      if (!start || start.id !== p.id || !this.controller.state) return;
      this.touchStart = null;
      const dx = p.x - start.x;
      const dy = p.y - start.y;
      const from = pointToCell(this.layout, start.x, start.y);
      if (Math.hypot(dx, dy) < min) this.controller.touchTap(from);
      else if (TESTING) swipeFrom(swipeDir(dx, dy), from);
      else this.controller.swipe(swipeDir(dx, dy), from);
    };
    this.input.on(Phaser.Input.Events.POINTER_UP, touchEnd);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, touchEnd);

    if (this.controller.state) this.rebuild();
  }

  /** Per-frame: shield bubbles drain, and blink during their last 3 seconds. */
  update(time: number, delta: number): void {
    const state = this.controller.state;
    if (!state || !this.layout) return;
    // "Stuck!" labels follow their animal and tremble while it's caught (v1.33).
    for (const [id, label] of this.stuckLabels) {
      const v = this.views.get(id);
      if (!v || !(state.pieces[id]?.trapped ?? 0) || state.status !== 'playing') {
        this.clearStuck(id);
        continue;
      }
      const j = this.reduceMotion ? 0 : 1.6 * this.dpr;
      label.setPosition(v.container.x + Math.sin(time / 23) * j, v.container.y - this.layout.cell * 0.52 + Math.cos(time / 31) * j * 0.6);
    }
    // Cleared gates light up once the card that covered the board has gone (v1.17).
    if (this.gateFx.length > 0 && document.getElementById('question')?.hidden !== false) {
      for (const at of this.gateFx) {
        const p = cellCenter(this.layout, at);
        gateClear(this, this.effectsLayer, p.x, p.y, this.layout.cell, this.dpr, UI_FONT);
      }
      this.gateFx = [];
    }
    // Level 1's coach (v1.14): its clock runs only while the level is live.
    if (this.coach && this.coachView) {
      // Time spent answering a question doesn't count (v1.28: gates in levels 2–4).
      const live = !this.controller.paused && !document.hidden && state.status === 'playing' && !state.pending;
      if (live) this.playClock += Math.min(delta, 250);
      const hint = live ? this.coach.tick(state, this.controller.selected, this.playClock) : null;
      this.coachView.render(hint, this.playClock, this.layout, state.board.width, { width: this.scale.width, height: this.scale.height });
    }
    const { cell } = this.layout;
    const d = this.dpr;
    // Each animal's picture: the selected one squashes and stretches, an animal
    // that just stepped squashes as it lands, and idle ones hop or wiggle now and
    // then (v1.14). All of it stands on the badge's bottom edge.
    const still = this.reduceMotion;
    for (const [id, v] of this.views) {
      if (!v.icon?.active) continue;
      let sx = 1;
      let sy = 1;
      let lift = 0;
      let angle = 0;
      if (!still) {
        const selected = id === this.squashId;
        if (selected) [sx, sy] = squashAt(time - this.squashFrom);
        if (v.landAt !== undefined) {
          const t = (time - v.landAt) / LAND_MS;
          if (t >= 0 && t < 1) {
            const k = Math.sin(Math.PI * t) * (1 - t * 0.4);
            sx *= 1 + 0.14 * k;
            sy *= 1 - 0.14 * k;
          } else if (t >= 1) v.landAt = undefined;
        }
        // Idle life: only when not selected, not moving and nothing else is going on.
        if (v.nextIdle === undefined) v.nextIdle = time + 2000 + Math.random() * 6000;
        if (selected || v.landAt !== undefined || state.fight || state.status !== 'playing') {
          if (v.idleKind === undefined) v.nextIdle = Math.max(v.nextIdle, time + 1500);
        } else if (v.idleKind === undefined && time >= v.nextIdle) {
          v.idleKind = Math.random() < 0.55 ? 'hop' : 'wiggle';
          v.idleAt = time;
        }
        if (v.idleKind !== undefined) {
          const len = v.idleKind === 'hop' ? IDLE_HOP_MS : IDLE_WIGGLE_MS;
          const t = (time - v.idleAt!) / len;
          if (t >= 1) {
            v.idleKind = undefined;
            v.nextIdle = time + 4000 + Math.random() * 7000;
          } else if (v.idleKind === 'hop') {
            // Crouch, spring up, land with a small squash.
            lift = t > 0.15 && t < 0.8 ? Math.sin((Math.PI * (t - 0.15)) / 0.65) * this.layout.cell * 0.1 : 0;
            const crouch = t < 0.15 ? Math.sin((Math.PI * t) / 0.15) : t > 0.8 ? Math.sin((Math.PI * (t - 0.8)) / 0.2) : 0;
            sx *= 1 + 0.08 * crouch;
            sy *= 1 - 0.08 * crouch;
          } else {
            angle = 7 * Math.sin(t * Math.PI * 4) * (1 - t);
          }
        }
      }
      const y = v.iconFoot * (1 - sy) - lift;
      if (v.icon.scaleX === v.iconScale * sx && v.icon.scaleY === v.iconScale * sy && v.icon.y === y && v.icon.angle === angle) continue;
      v.icon.setScale(v.iconScale * sx, v.iconScale * sy);
      v.icon.y = y;
      v.icon.angle = angle;
    }
    // The selected animal's glow breathes gently (v1.29).
    const sv = this.squashId ? this.views.get(this.squashId) : undefined;
    if (sv) {
      const k = this.reduceMotion ? 0.5 : 0.5 + 0.5 * Math.sin((time / 1100) * Math.PI * 2);
      if (sv.glow) sv.glow.outerStrength = 4 + 3 * k;
      if (sv.halo) sv.halo.setAlpha(0.5 + 0.3 * k);
    }
    // Sleeping wolves breathe out a drifting "z" every so often (v1.14).
    if (!this.reduceMotion && state.status === 'playing') {
      for (const [id, view] of this.predatorViews) {
        const p = state.predators[id];
        if (!p?.pursue || p.pursuing) continue;
        if (p.home && (p.home.x !== p.pos.x || p.home.y !== p.pos.y)) continue; // still walking home (v1.33)
        const due = this.nextZ.get(id);
        if (due === undefined) this.nextZ.set(id, time + 300 + Math.random() * 900);
        else if (time >= due) {
          // A burst of three, each a little bigger: z, z, Z (v1.20).
          for (let k = 0; k < 3; k++)
            this.time.delayedCall(k * 280, () => {
              const p = this.controller.state.predators[id];
              if (p?.pursue && !p.pursuing && view.active) sleepyZ(this, this.effectsLayer, view.x, view.y, this.layout.cell, this.dpr, UI_FONT, k);
            });
          this.nextZ.set(id, time + 2600 + Math.random() * 700);
        }
      }
    }
    for (const [id, v] of this.views) {
      const ms = state.pieces[id]?.shieldMs;
      const g = v.shield.clear();
      if (ms === undefined || ms <= 0) continue;
      const blinking = ms <= SHIELD_WARN_MS;
      // Blink faster as the shield runs out.
      const rate = blinking ? 140 + (ms / SHIELD_WARN_MS) * 160 : 0;
      if (blinking && Math.floor(time / rate) % 2 === 1) continue;
      const r = cell * (state.pieces[id]!.members.length === 2 ? 0.54 : 0.48);
      g.fillStyle(COLORS.shield, blinking ? 0.16 : 0.22).fillCircle(0, 0, r);
      g.lineStyle(2 * d, COLORS.shield, 0.55).strokeCircle(0, 0, r);
      // Remaining time as a ring that empties clockwise.
      const frac = Math.max(0, Math.min(1, ms / SHIELD_MS));
      g.lineStyle(4 * d, blinking ? COLORS.danger : COLORS.shieldEdge, 0.95);
      g.beginPath();
      g.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2, false);
      g.strokePath();
    }
  }

  // ---------------------------------------------------------------- state sync

  private onChange(info: ChangeInfo): void {
    if (info.reset) {
      this.lastGrowl.clear();
      this.rebuild(info.events);
      return;
    }
    this.animate(info.state, info.events);
    this.drawOverlays(info.state);
    this.growlIfClose(info.state);
  }

  /**
   * Wolves growl at animals within 3 tiles (v1.33). Each wolf growls at most once
   * every 3 s, and only one growls per update (the closest), so a field of wolves
   * doesn't stack up. Sleeping hunters don't growl, nor wolves on their way home.
   */
  private growlIfClose(state: GameState): void {
    if (state.status !== 'playing' || state.fight) return;
    const now = this.time.now;
    let best: { id: PredatorId; d: number } | null = null;
    for (const p of Object.values(state.predators)) {
      if (p.pursue && !p.pursuing) continue;
      if (now - (this.lastGrowl.get(p.id) ?? -Infinity) < GROWL_COOLDOWN_MS) continue;
      for (const piece of Object.values(state.pieces)) {
        const d = Math.abs(piece.pos.x - p.pos.x) + Math.abs(piece.pos.y - p.pos.y);
        if (d <= GROWL_TILES && (!best || d < best.d)) best = { id: p.id, d };
      }
    }
    if (!best) return;
    this.lastGrowl.set(best.id, now);
    audio.growl();
  }

  /** Full redraw without movement animation: level load, restart, resize. */
  private rebuild(loaded?: readonly GameEvent[]): void {
    const events = loaded ?? [];
    const state = this.controller.state;
    if (!state) return;
    this.tweens.killAll();
    this.time.removeAllEvents();
    this.effectsLayer.removeAll(true);
    this.groundFx.removeAll(true);
    if (loaded !== undefined) this.gateFx = [];
    this.layout = computeLayout(state.board, this.scale.width, this.scale.height, this.dpr);
    this.drawBoard(state);

    // Clear everything on the board, including animals still mid-animation (for
    // example one being caught when the screen resizes), so nothing is left behind.
    this.pieceLayer.removeAll(true);
    this.predatorLayer.removeAll(true);
    this.views.clear();
    for (const id of [...this.stuckLabels.keys()]) this.clearStuck(id);
    const spawnedNow = new Set(events.filter((e) => e.type === 'spawned').map((e) => e.pieceId));
    if (events.some((e) => e.type === 'predatorSpotted')) audio.wolfWake(); // spotted at level start
    const retry = loaded !== undefined && this.controller.retrying;
    // A new level (not a retry) opens with two of its animals calling (v1.35).
    if (loaded !== undefined && !retry && state.moveCount === 0) {
      const kinds = [...new Set(Object.values(state.animals).map((a) => a.species))].sort(() => Math.random() - 0.5);
      const picks = kinds.length >= 2 ? kinds.slice(0, 2) : [kinds[0], kinds[0]];
      picks.forEach((k, i) => k && window.setTimeout(() => audio.animal(k), 250 + i * 650));
    }
    for (const piece of Object.values(state.pieces)) {
      const v = this.createView(piece, state);
      if (spawnedNow.has(piece.id) && !(retry && RIPPLE_RETRY)) this.popIn(v.container);
    }

    this.predatorViews.clear();
    for (const p of Object.values(state.predators)) this.createPredatorView(p.id, p.pos);
    for (const piece of Object.values(state.pieces)) if (piece.trapped) this.showStuck(piece.id, false);
    this.nextZ.clear();
    if (retry && RIPPLE_RETRY) this.playRetry(state); // dormant since v1.39: the iris covers restarts

    // A new level or a restart starts the coach afresh; a resize keeps it.
    if (loaded !== undefined || !this.coach !== !this.controller.level.tutorial) {
      this.coachView?.destroy();
      this.coach = this.controller.level.tutorial ? new TutorialCoach(state) : null;
      this.coachView = this.coach ? new CoachView(this, UI_FONT) : null;
      this.playClock = 0;
    }
    if (state.fight) this.startClash(state.fight.pieceId, state.fight.predatorId, 0);

    this.drawOverlays(state);
  }

  private animate(state: GameState, events: readonly GameEvent[]): void {
    this.coach?.onEvents(state, events, this.playClock);
    const boardedAt = new Map<PieceId, Coord>();
    const absorbed = new Set<PieceId>();
    const blocked = new Set<PieceId>();
    const spawned = new Set<PieceId>();
    const eaten = new Map<PieceId, { at: Coord; predatorId: PredatorId; animals: readonly string[] }>();
    const predatorMoves = new Set<PredatorId>();
    for (const e of events) {
      if (e.type === 'boarded') boardedAt.set(e.pieceId, e.at);
      if (e.type === 'merged') absorbed.add(e.absorbed);
      if (e.type === 'blocked') blocked.add(e.pieceId);
      if (e.type === 'spawned') spawned.add(e.pieceId);
      if (e.type === 'eaten') eaten.set(e.pieceId, { at: e.at, predatorId: e.predatorId, animals: e.animals });
      if (e.type === 'predatorMoved') predatorMoves.add(e.predatorId);
    }

    // An animal stepping to a new square (v1.13), landing with a puff of dust (v1.14).
    if (events.some((e) => e.type === 'moved')) audio.step();
    const now = this.game.loop.time;
    const { cell } = this.layout;
    for (const e of events) {
      if (e.type === 'moved' && !boardedAt.has(e.pieceId)) {
        const v = this.views.get(e.pieceId);
        if (v) {
          v.landAt = now + MOVE_MS;
          v.idleKind = undefined;
        }
        const p = cellCenter(this.layout, e.to);
        if (!this.reduceMotion) landingDust(this, this.groundFx, p.x, p.y, cell, { x: e.to.x - e.from.x, y: e.to.y - e.from.y }, MOVE_MS);
      } else if (e.type === 'questionAnswered' && e.correct) {
        // The gate opens (v1.17): a latch and chime at once; the gold flash, tick and
        // sparks play on the board once the question card (which covers it) closes.
        const at = gateCell(state, e.gateId);
        if (at && !this.reduceMotion) this.gateFx.push(at);
        audio.gateClear();
      } else if (e.type === 'merged') {
        // Hearts for a new pair (v1.14).
        const p = cellCenter(this.layout, e.at);
        if (!this.reduceMotion) pairBurst(this, this.effectsLayer, p.x, p.y, cell, MOVE_MS);
        this.time.delayedCall(MOVE_MS, () => audio.pairChime());
      } else if (e.type === 'boarded') {
        // Sparks at the ark door (v1.14); the grand version when everyone is aboard.
        const won = events.some((x) => x.type === 'won');
        const p = cellCenter(this.layout, e.at);
        if (!this.reduceMotion) {
          arkSparks(this, this.effectsLayer, p.x, p.y, cell, MOVE_MS, won);
          if (won)
            for (const b of boardingCells(state)) {
              if (b.x === e.at.x && b.y === e.at.y) continue;
              const q = cellCenter(this.layout, b);
              arkSparks(this, this.effectsLayer, q.x, q.y, cell, MOVE_MS + 200);
            }
        }
        this.time.delayedCall(MOVE_MS + 60, () => audio.sparkle(won));
      } else if (e.type === 'predatorMoved' && state.predators[e.predatorId]?.pursuing && !this.reduceMotion) {
        // A chasing wolf leaves fading paw prints (v1.14).
        const p = cellCenter(this.layout, e.from);
        this.pawSide = -this.pawSide;
        pawPrint(this, this.groundFx, p.x, p.y + cell * 0.12, cell, { x: e.to.x - e.from.x, y: e.to.y - e.from.y }, this.pawSide);
      }
    }

    // New mechanics: shields, thorns and wolves that start chasing.
    let wolfWoke = false;
    for (const e of events) {
      if (e.type === 'shieldPicked') {
        const p = cellCenter(this.layout, e.at);
        this.floatText('Shield!', p.x, p.y - this.layout.cell * 0.35, MOVE_MS, '#bfe3ff');
      } else if (e.type === 'shieldBlocked') {
        const p = cellCenter(this.layout, e.at);
        const delay = predatorMoves.has(e.predatorId) ? PREDATOR_SLIDE_MS : MOVE_MS;
        this.time.delayedCall(delay, () => this.shieldBurst(p.x, p.y));
      } else if (e.type === 'trapped') {
        // "Stuck!" stays over the animal, trembling, until it breaks free (v1.33).
        this.time.delayedCall(MOVE_MS, () => this.showStuck(e.pieceId, true));
      } else if (e.type === 'struggled' || e.type === 'freed') {
        const v = this.views.get(e.pieceId);
        const piece = state.pieces[e.pieceId];
        if (v && piece) this.shake(v.container, piece);
        if (e.type === 'struggled') this.jolt(this.stuckLabels.get(e.pieceId));
        if (e.type === 'freed' && piece) {
          this.clearStuck(e.pieceId);
          const p = cellCenter(this.layout, piece.pos);
          // Bigger and slower than other pop-up words (v1.33).
          this.floatText('Free!', p.x, p.y - this.layout.cell * 0.35, 0, '#d8ff9e', { size: 0.4, hold: 450, duration: 1300 });
        }
      } else if (e.type === 'predatorGaveUp') {
        const view = this.predatorViews.get(e.predatorId);
        if (view) this.settleToSleep(view);
      } else if (e.type === 'predatorSpotted') {
        const view = this.predatorViews.get(e.predatorId);
        if (view) this.markChasing(view, true);
        if (!wolfWoke) audio.wolfWake(); // once, even if two wake together
        wolfWoke = true;
      } else if (e.type === 'fightStarted') {
        const lead = predatorMoves.has(e.predatorId) ? PREDATOR_SLIDE_MS : MOVE_MS;
        this.startClash(e.pieceId, e.predatorId, lead);
        const p = cellCenter(this.layout, e.at);
        this.floatText('BREAK FREE!', p.x, p.y - this.layout.cell * 0.5, lead, '#ffd27a', { size: 0.36, hold: 500, duration: 900 });
      } else if (e.type === 'pushed') {
        const v = this.views.get(e.pieceId);
        if (v) this.tweens.add({ targets: v.container, scale: { from: CLASH_SCALE * 1.15, to: CLASH_SCALE }, duration: 110 });
      } else if (e.type === 'fightWon') {
        this.endClash();
        this.driveOff(e.predatorId, e.at);
        const v = this.views.get(e.pieceId);
        const p = cellCenter(this.layout, e.at);
        if (v) this.tweens.add({ targets: v.container, x: p.x, y: p.y, duration: 160, ease: 'Quad.easeOut' });
        this.floatText('Driven off!', p.x, p.y - this.layout.cell * 0.45, 0, '#ffd27a');
      } else if (e.type === 'questionCancelled') {
        // A touch that began on the board before the card covered it must not linger.
        this.input.resetPointers();
        this.touchStart = null;
      } else if (e.type === 'eaten') {
        this.endClash();
        // The wolf's snarl and snap land with the fight cloud.
        const lead = predatorMoves.has(e.predatorId) ? PREDATOR_SLIDE_MS : MOVE_MS;
        this.time.delayedCall(lead, () => audio.wolfCatch());
      } else if (e.type === 'won') {
        this.flyAwayRavens(state);
      }
    }

    // Predators glide to their new tile.
    for (const id of predatorMoves) {
      const view = this.predatorViews.get(id);
      const p = state.predators[id];
      if (!view || !p) continue;
      const target = cellCenter(this.layout, p.pos);
      this.tweens.killTweensOf(view);
      this.tweens.add({ targets: view, x: target.x, y: target.y, duration: PREDATOR_SLIDE_MS, ease: 'Sine.easeInOut' });
    }

    // Pieces that left play.
    for (const [id, v] of this.views) {
      if (state.pieces[id]) continue;
      this.views.delete(id);
      const c = v.container;
      this.tweens.killTweensOf(c);
      const at = boardedAt.get(id);
      const caught = eaten.get(id);
      if (caught) {
        // Player walked into the predator: the animal steps in. Predator walked onto
        // the animal: wait for its glide. Then the fight cloud hides both.
        const p = cellCenter(this.layout, caught.at);
        const lead = predatorMoves.has(caught.predatorId) ? PREDATOR_SLIDE_MS : MOVE_MS;
        if (!predatorMoves.has(caught.predatorId))
          this.tweens.add({ targets: c, x: p.x, y: p.y, duration: MOVE_MS, ease: 'Quad.easeOut' });
        const victimLook = speciesDisplay(state.animals[caught.animals[0]!]!.species);
        const victimFrame = caught.animals.length === 2 ? victimLook.pairFrame : victimLook.soloFrame;
        this.time.delayedCall(lead, () =>
          this.fightCloud(p.x, p.y, c, victimFrame, this.predatorViews.get(caught.predatorId)),
        );
      } else if (at) {
        const p = cellCenter(this.layout, at);
        this.tweens.chain({
          targets: c,
          tweens: [
            { x: p.x, y: p.y, duration: MOVE_MS, ease: 'Quad.easeOut' },
            { y: p.y + this.layout.cell * 0.35, scale: 0.2, alpha: 0, duration: 380, ease: 'Back.easeIn' },
          ],
          onComplete: () => c.destroy(),
        });
        this.floatText('+2', p.x, p.y - this.layout.cell * 0.4, MOVE_MS);
      } else if (absorbed.has(id)) {
        this.tweens.add({ targets: c, scale: 0.5, alpha: 0, duration: MOVE_MS, delay: 40, onComplete: () => c.destroy() });
      } else {
        c.destroy();
      }
    }

    // Pieces in play: create, update, move.
    for (const piece of Object.values(state.pieces)) {
      let v = this.views.get(piece.id);
      if (!v) {
        v = this.createView(piece, state);
        if (spawned.has(piece.id)) this.popIn(v.container);
        continue;
      }
      const target = cellCenter(this.layout, piece.pos);
      const c = v.container;
      // Held off-centre by the struggle animation, or flying away after a win.
      const animating = state.fight?.pieceId === piece.id || state.status === 'won';
      if (!animating && (c.x !== target.x || c.y !== target.y)) {
        this.tweens.killTweensOf(c);
        c.setScale(1).setAlpha(1);
        this.tweens.add({ targets: c, x: target.x, y: target.y, duration: MOVE_MS, ease: 'Quad.easeOut' });
      }
      if (v.memberCount !== piece.members.length) {
        this.renderPieceContent(v, piece, state);
        this.tweens.add({ targets: c, scale: { from: 1, to: 1.18 }, duration: 120, delay: MOVE_MS, yoyo: true });
      }
      this.syncTrap(v, piece);
    }

    // Bump (v1.14): lean into the way it tried to go, bounce back, and a soft thud.
    for (const id of blocked) {
      const v = this.views.get(id);
      if (v) this.bump(v.container, state.pieces[id]!);
    }
    if (blocked.size > 0) audio.bump();
  }

  // ---------------------------------------------------------------- board

  private drawBoard(state: GameState): void {
    const { cell, originX, originY } = this.layout;
    const g = this.boardG.clear();
    this.labels.removeAll(true);
    const board = state.board;
    const d = this.dpr;

    // Soft shadow under the whole shape.
    g.fillStyle(COLORS.shadow, 0.28);
    for (let y = 0; y < board.height; y++)
      for (let x = 0; x < board.width; x++)
        if (cellAt(board, { x, y }).kind !== 'void')
          g.fillRect(originX + x * cell + 3 * d, originY + y * cell + 6 * d, cell, cell);

    for (let y = 0; y < board.height; y++) {
      for (let x = 0; x < board.width; x++) {
        const c = cellAt(board, { x, y });
        const px = originX + x * cell;
        const py = originY + y * cell;
        const cx = px + cell / 2;
        const cy = py + cell / 2;
        const inset = cell * 0.1;

        if (c.kind === 'void') continue;

        if (c.kind === 'wall') {
          this.drawWall(g, px, py, cell, x, y);
          continue;
        }

        g.fillStyle((x + y) % 2 === 0 ? COLORS.floorA : COLORS.floorB).fillRect(px, py, cell, cell);
        if (c.kind === 'thorn') this.drawThorn(g, px, py, cell, x * 31 + y * 17);
        // Patrol route: a red-tinted track so players can read where the predator walks.
        if (Object.values(state.predators).some((p) => p.route.length > 1 && p.route.some((r) => r.x === x && r.y === y)))
          g.fillStyle(COLORS.danger, 0.16).fillRect(px, py, cell, cell);
        g.lineStyle(Math.max(1, d), COLORS.grid, 0.07).strokeRect(px + 0.5, py + 0.5, cell - 1, cell - 1);

        if (c.kind === 'boarding') {
          g.fillStyle(COLORS.wood).fillRect(px, py, cell, cell);
          g.lineStyle(Math.max(1, 1.5 * d), COLORS.woodLine, 1);
          for (let i = 1; i < 4; i++) g.lineBetween(px, py + (cell * i) / 4, px + cell, py + (cell * i) / 4);
          g.lineStyle(Math.max(1, 2 * d), COLORS.pairEdge, 0.9).strokeRect(px + d, py + d, cell - 2 * d, cell - 2 * d);
          this.label(cx, cy, 'ARK', cell * 0.26, '#fff6df', true);
        } else if (c.kind === 'gate') {
          g.fillStyle(COLORS.gate).fillRoundedRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
          g.lineStyle(Math.max(1, 2 * d), COLORS.gateEdge).strokeRoundedRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
          // Just a gate (v1.35): no IN/OUT label, and a bigger question mark.
          this.label(cx, cy, '?', cell * 0.54, '#ffffff', true);
        } else if (c.kind === 'spawn') {
          g.fillStyle(COLORS.spawn, 0.9).fillRoundedRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
          g.lineStyle(Math.max(1, 2 * d), COLORS.spawnEdge).strokeRoundedRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
          this.label(cx, cy, '▼', cell * 0.34, '#ffffff', true);
        }
      }
    }
  }

  /**
   * A wooden wall tile (v1.33): three horizontal planks of warm, slightly varied
   * timber with grain lines, dark seams, staggered butt joints with nail heads,
   * and the odd knot. Joints are placed along each plank row across the whole
   * board, so planks run on from one wall tile to the next instead of every tile
   * looking like a separate block.
   */
  private drawWall(g: Phaser.GameObjects.Graphics, px: number, py: number, cell: number, x: number, y: number): void {
    const d = this.dpr;
    const PLANKS = 3;
    const ph = cell / PLANKS;
    const hash = (a: number, b: number) => ((Math.sin(a * 127.1 + b * 311.7) * 43758.5453) % 1 + 1) % 1;
    const LEN = 1.75; // average plank length, in tiles
    for (let i = 0; i < PLANKS; i++) {
      const row = y * PLANKS + i;
      const top = py + i * ph;
      const offset = hash(row, 7) * LEN;
      // Plank pieces crossing this tile: from the joint before x to the one after x + 1.
      const firstK = Math.floor((x - offset) / LEN);
      for (let k = firstK; k * LEN + offset < x + 1; k++) {
        const u0 = Math.max(x, k * LEN + offset);
        const u1 = Math.min(x + 1, (k + 1) * LEN + offset);
        const x0 = px + (u0 - x) * cell;
        const w = (u1 - u0) * cell;
        const tone = 0.86 + hash(row, k) * 0.26; // each plank its own shade
        g.fillStyle(shade(WOOD.plank, tone), 1).fillRect(x0, top, w, ph);
        // A lighter top edge and a darker lower half give each plank some roundness.
        g.fillStyle(shade(WOOD.plank, tone * 1.16), 1).fillRect(x0, top, w, Math.max(1, ph * 0.14));
        g.fillStyle(shade(WOOD.plank, tone * 0.9), 1).fillRect(x0, top + ph * 0.62, w, ph * 0.38);
        // Grain: two thin wavy lines along the plank.
        g.lineStyle(Math.max(1, 0.8 * d), shade(WOOD.plank, tone * 0.72), 0.55);
        for (let gline = 0; gline < 2; gline++) {
          const gy = top + ph * (0.32 + gline * 0.3 + (hash(row, k + gline * 13) - 0.5) * 0.12);
          const amp = ph * 0.05;
          const phase = hash(row + gline, k) * 6.28;
          g.beginPath();
          const steps = Math.max(2, Math.round(w / (cell * 0.12)));
          for (let s = 0; s <= steps; s++) {
            const xx = x0 + (w * s) / steps;
            const yy = gy + Math.sin(phase + ((xx - px) / cell + x) * 5.2) * amp;
            if (s === 0) g.moveTo(xx, yy);
            else g.lineTo(xx, yy);
          }
          g.strokePath();
        }
        // The odd knot.
        const kh = hash(row * 3 + 1, k * 5 + 2);
        if (kh < 0.22) {
          const kx = x0 + w * (0.25 + 0.5 * hash(row, k + 40));
          const ky = top + ph * 0.5;
          g.fillStyle(shade(WOOD.plank, tone * 0.62), 1).fillEllipse(kx, ky, ph * 0.42, ph * 0.26);
          g.lineStyle(Math.max(1, 0.8 * d), shade(WOOD.plank, tone * 1.12), 0.6).strokeEllipse(kx, ky, ph * 0.6, ph * 0.38);
        }
        // A butt joint where this plank starts inside the tile, with two nail heads either side.
        const jointX = px + (k * LEN + offset - x) * cell;
        if (k * LEN + offset > x && k * LEN + offset < x + 1) {
          g.fillStyle(WOOD.seam, 1).fillRect(jointX - 0.75 * d, top, 1.5 * d, ph);
          g.fillStyle(WOOD.nail, 1);
          for (const side of [-1, 1]) g.fillCircle(jointX + side * ph * 0.22, top + ph * 0.5, Math.max(1.2 * d, ph * 0.07));
        }
      }
      // Seam between planks.
      g.fillStyle(WOOD.seam, 1).fillRect(px, top + ph - 1 * d, cell, 1.5 * d);
    }
  }

  /** A bramble: dark leafy clump with pale spikes. `seed` varies the shape per tile. */
  private drawThorn(g: Phaser.GameObjects.Graphics, px: number, py: number, cell: number, seed: number): void {
    const cx = px + cell / 2;
    const cy = py + cell / 2;
    const rnd = (i: number) => ((Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453) % 1 + 1) % 1;
    g.fillStyle(COLORS.thornDark, 1).fillCircle(cx, cy + cell * 0.04, cell * 0.4);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rnd(i);
      g.fillStyle(COLORS.thorn, 1).fillCircle(cx + Math.cos(a) * cell * 0.2, cy + Math.sin(a) * cell * 0.18, cell * (0.17 + rnd(i + 9) * 0.05));
    }
    g.lineStyle(Math.max(1, 2 * this.dpr), COLORS.thornSpike, 1);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + rnd(i + 20) * 0.4;
      const r1 = cell * 0.3;
      const r2 = cell * (0.44 + rnd(i + 30) * 0.05);
      g.lineBetween(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    }
  }

  private label(x: number, y: number, text: string, size: number, color: string, bold = false): void {
    const t = this.add
      .text(x, y, text, { fontFamily: UI_FONT, fontSize: `${Math.round(size)}px`, color, fontStyle: bold ? 'bold' : 'normal' })
      .setOrigin(0.5);
    this.labels.add(t);
  }

  /** Selection hints and spawn-queue badges: redrawn after every change. */
  private drawOverlays(state: GameState): void {
    const { cell } = this.layout;
    const d = this.dpr;
    const sel = this.controller.selected;

    for (const [id, v] of this.views) v.ring.setVisible(id === sel);
    if ((sel ?? null) !== this.squashId) {
      const before = this.squashId ? this.views.get(this.squashId) : undefined;
      if (before) this.setGlow(before, false);
      this.squashId = sel ?? null;
      this.squashFrom = this.game.loop.time; // start the squash at once on selecting
      const now = sel ? this.views.get(sel) : undefined;
      if (now) {
        // Selected (v1.29): a burst of sparks, then a glow for as long as it stays selected.
        this.setGlow(now, true);
        if (!this.reduceMotion) selectSparks(this, this.effectsLayer, now.container.x, now.container.y, this.layout.cell);
      }
    } else if (sel) {
      // Same selection, but its view may have been rebuilt (a merge, a resize).
      const v = this.views.get(sel);
      if (v && !v.glow && !v.halo) this.setGlow(v, true);
    }
    this.ringTween?.stop();
    const selView = sel ? this.views.get(sel) : undefined;
    if (selView) {
      selView.ring.setAlpha(1);
      this.ringTween = this.tweens.add({ targets: selView.ring, alpha: 0.45, duration: 600, yoyo: true, repeat: -1 });
    }

    const g = this.hintsG.clear();
    const piece = sel ? state.pieces[sel] : undefined;
    if (piece && state.status === 'playing' && !state.pending && !(piece.trapped ?? 0)) {
      for (const dir of DIRECTIONS) {
        const check = checkMove(state, piece.id, dir);
        if (!check.ok) continue;
        const p = cellCenter(this.layout, step(piece.pos, dir));
        if (check.predator) {
          // Only a shielded animal may walk into a wolf: mark it in shield blue.
          if ((piece.shieldMs ?? 0) > 0) g.lineStyle(3 * d, COLORS.shield, 1).strokeCircle(p.x, p.y, cell * 0.46);
          continue;
        }
        if (check.mergeWith) {
          g.lineStyle(3 * d, COLORS.ring, 1).strokeCircle(p.x, p.y, cell * 0.46);
        } else if (!TESTING) {
          // Testing build (v1.60): no dots on the empty squares round the selected animal.
          g.fillStyle(0xffffff, 0.75).fillCircle(p.x, p.y, cell * 0.11);
          g.lineStyle(Math.max(1, 1.5 * d), 0x8a6a4a, 0.6).strokeCircle(p.x, p.y, cell * 0.11);
        }
      }
    }

    this.badges.removeAll(true);
    // Shield pickups lying on the board.
    for (const at of Object.values(state.shields)) {
      const p = cellCenter(this.layout, at);
      const sg = this.add.graphics();
      this.drawShieldIcon(sg, p.x, p.y, cell * 0.3);
      this.badges.add(sg);
    }
    for (const [spawnId, queue] of Object.entries(state.spawnQueues)) {
      if (queue.length === 0) continue;
      const at = state.spawnAt[spawnId]!;
      const r = cell * 0.17;
      const x = this.layout.originX + (at.x + 1) * cell - r * 0.8;
      const y = this.layout.originY + at.y * cell + r * 0.8;
      const circle = this.add.graphics();
      circle.fillStyle(0xffffff, 1).fillCircle(x, y, r).lineStyle(2 * d, COLORS.spawnEdge).strokeCircle(x, y, r);
      const t = this.add
        .text(x, y, String(queue.length), { fontFamily: UI_FONT, fontSize: `${Math.round(r * 1.3)}px`, color: '#2f6b3b', fontStyle: 'bold' })
        .setOrigin(0.5);
      this.badges.add([circle, t]);
    }
  }

  // ---------------------------------------------------------------- pieces

  /** Heater-shield shape: blue with a white cross, used for pickups. */
  private drawShieldIcon(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number): void {
    const d = this.dpr;
    g.fillStyle(COLORS.shield, 0.28).fillCircle(x, y, s * 1.35);
    const pts = [
      new Phaser.Geom.Point(x - s, y - s * 0.9),
      new Phaser.Geom.Point(x + s, y - s * 0.9),
      new Phaser.Geom.Point(x + s, y - s * 0.1),
      new Phaser.Geom.Point(x, y + s * 1.05),
      new Phaser.Geom.Point(x - s, y - s * 0.1),
    ];
    g.fillStyle(COLORS.shield, 1).fillPoints(pts, true);
    g.lineStyle(2.5 * d, COLORS.shieldEdge, 1).strokePoints(pts, true);
    g.lineStyle(3 * d, 0xffffff, 0.95);
    g.lineBetween(x, y - s * 0.65, x, y + s * 0.55);
    g.lineBetween(x - s * 0.6, y - s * 0.25, x + s * 0.6, y - s * 0.25);
  }

  private createView(piece: Piece, state: GameState): PieceView {
    const p = cellCenter(this.layout, piece.pos);
    const container = this.add.container(p.x, p.y);
    this.pieceLayer.add(container);
    const v = {
      container,
      ring: this.add.graphics(),
      memberCount: 0,
    } as PieceView;
    this.renderPieceContent(v, piece, state);
    this.views.set(piece.id, v);
    return v;
  }

  private renderPieceContent(v: PieceView, piece: Piece, state: GameState): void {
    const { cell } = this.layout;
    const d = this.dpr;
    const c = v.container;
    c.removeAll(true);
    const look = speciesDisplay(state.animals[piece.members[0]]!.species);
    const isPair = piece.members.length === 2;

    // Geometry matches the baked icons in scripts/generate_icons.py.
    const shadow = this.add.graphics();
    shadow.fillStyle(COLORS.shadow, 0.22).fillEllipse(0, cell * 0.34, cell * (isPair ? 0.84 : 0.7), cell * 0.2);

    const ring = this.add.graphics();
    if (isPair) {
      const w = cell * 0.92 + 10 * d;
      const h = cell * 0.62 + 10 * d;
      ring.lineStyle(4 * d, COLORS.ring).strokeRoundedRect(-w / 2, -h / 2 + cell * 0.03, w, h, h / 2);
    } else {
      ring.lineStyle(4 * d, COLORS.ring).strokeCircle(0, 0, cell * 0.38 + 6 * d);
    }

    const icon = this.add.image(0, 0, ATLAS, isPair ? look.pairFrame : look.soloFrame).setDisplaySize(cell, cell);
    v.icon = icon;
    v.iconScale = icon.scaleX;
    v.iconFoot = cell * (isPair ? 0.31 : 0.38); // bottom edge of the badge

    // Thorn badge: small bramble disc with the struggles left.
    const badgeX = cell * (isPair ? 0.36 : 0.3);
    const badgeY = -cell * 0.3;
    const br = cell * 0.17;
    const bg = this.add.graphics();
    bg.fillStyle(COLORS.thornDark, 1).fillCircle(badgeX, badgeY, br);
    bg.lineStyle(2 * d, COLORS.thornSpike, 1).strokeCircle(badgeX, badgeY, br);
    const trapText = this.add
      .text(badgeX, badgeY, '', { fontFamily: UI_FONT, fontSize: `${Math.round(br * 1.3)}px`, color: '#e8ffd0', fontStyle: 'bold' })
      .setOrigin(0.5);
    const trap = this.add.container(0, 0, [bg, trapText]);
    const shield = this.add.graphics();
    c.add([shadow, ring, shield, icon, trap]);
    v.shield = shield;
    v.trap = trap;
    v.trapText = trapText;
    this.syncTrap(v, piece);

    v.ring.destroy();
    v.ring = ring;
    ring.setVisible(this.controller.selected === piece.id);
    v.memberCount = piece.members.length;
  }

  private syncTrap(v: PieceView, piece: Piece): void {
    const n = piece.trapped ?? 0;
    v.trap.setVisible(n > 0);
    v.trapText.setText(String(n));
  }

  /** A chasing wolf gets a red alert ring and a "!" so the player knows it's coming. */
  private markChasing(view: Phaser.GameObjects.Container, announce: boolean): void {
    const alert = view.getByName('alert') as Phaser.GameObjects.Container | null;
    if (!alert || alert.visible) return;
    alert.setVisible(true);
    // Eyes open (v1.20): swap to the awake face with a quick startled pop.
    const icon = view.getByName('wolf-icon') as Phaser.GameObjects.Image | null;
    if (icon && String(icon.frame.name) !== String(PREDATOR_FRAME)) {
      icon.setFrame(PREDATOR_FRAME);
      if (announce && !this.reduceMotion)
        this.tweens.add({ targets: view, scale: { from: 1.25, to: 1 }, duration: 300, ease: 'Back.easeOut' });
    }
    if (announce) {
      alert.setScale(0.2);
      this.tweens.add({ targets: alert, scale: 1, duration: 260, ease: 'Back.easeOut' });
    }
  }

  /** A hunter that gave up (v1.33): the "!" goes, its eyes close, and the z's start again. */
  private settleToSleep(view: Phaser.GameObjects.Container): void {
    const alert = view.getByName('alert') as Phaser.GameObjects.Container | null;
    if (alert?.visible) {
      this.tweens.add({ targets: alert, scale: 0.2, duration: 220, ease: 'Back.easeIn', onComplete: () => alert.setVisible(false).setScale(1) });
    }
    const icon = view.getByName('wolf-icon') as Phaser.GameObjects.Image | null;
    icon?.setFrame(PREDATOR_ASLEEP_FRAME);
  }

  private shieldBurst(x: number, y: number): void {
    const { cell } = this.layout;
    const ring = this.add.circle(x, y, cell * 0.3, COLORS.shield, 0.35).setStrokeStyle(4 * this.dpr, 0xffffff, 0.95);
    this.effectsLayer.add(ring);
    this.tweens.add({ targets: ring, scale: 2.4, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => ring.destroy() });
    this.floatText('Blocked!', x, y - cell * 0.4, 0, '#bfe3ff');
  }

  private createPredatorView(id: PredatorId, pos: Coord): void {
    const { cell } = this.layout;
    const d = this.dpr;
    const p = cellCenter(this.layout, pos);
    const shadow = this.add.graphics();
    shadow.fillStyle(COLORS.shadow, 0.28).fillEllipse(0, cell * 0.36, cell * 0.74, cell * 0.2);
    const pred = this.controller.state.predators[id];
    const asleep = !!pred?.pursue && !pred.pursuing;
    // A sleeping hunter has its eyes shut (v1.20); they open when it spots an animal.
    const icon = this.add.image(0, 0, ATLAS, asleep ? PREDATOR_ASLEEP_FRAME : PREDATOR_FRAME).setDisplaySize(cell * 1.04, cell * 1.04).setName('wolf-icon');
    // Alert marker, shown once this wolf is chasing.
    const ag = this.add.graphics();
    ag.lineStyle(3 * d, COLORS.danger, 0.9).strokeCircle(0, 0, cell * 0.52);
    ag.fillStyle(COLORS.danger, 1).fillCircle(0, -cell * 0.52, cell * 0.16);
    const mark = this.add
      .text(0, -cell * 0.52, '!', { fontFamily: UI_FONT, fontSize: `${Math.round(cell * 0.24)}px`, color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5);
    const alert = this.add.container(0, 0, [ag, mark]).setName('alert').setVisible(false);
    // Sleeping hunters breathe out "z z Z" in bursts (see update, v1.20).
    const c = this.add.container(p.x, p.y, [shadow, icon, alert]);
    if (pred?.pursuing) this.markChasing(c, false);
    this.predatorLayer.add(c);
    this.predatorViews.set(id, c);
    // A slow breathing pulse makes the predator read as alive and dangerous even when still.
    this.tweens.add({ targets: icon, scale: { from: icon.scale, to: icon.scale * 1.06 }, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  // ---------------------------------------------------------------- power struggle (v1.0)

  private clashTweens: Phaser.Tweens.Tween[] = [];

  /** Ally and wolf share a cell: pull them apart a little and shake them against each other. */
  private startClash(pieceId: string, predatorId: string, delay: number): void {
    this.endClash();
    const v = this.views.get(pieceId);
    const w = this.predatorViews.get(predatorId);
    const piece = this.controller.state.pieces[pieceId];
    if (!v || !w || !piece) return;
    const { cell } = this.layout;
    const p = cellCenter(this.layout, piece.pos);
    const off = cell * 0.3;
    this.time.delayedCall(delay, () => {
      this.tweens.killTweensOf(v.container);
      this.tweens.killTweensOf(w);
      v.container.setPosition(p.x - off, p.y).setScale(CLASH_SCALE);
      w.setPosition(p.x + off, p.y).setScale(CLASH_SCALE);
      this.clashTweens = [
        this.tweens.add({ targets: v.container, x: p.x - off + cell * 0.06, duration: 80, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }),
        this.tweens.add({ targets: w, x: p.x + off - cell * 0.06, duration: 80, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: 40 }),
        this.tweens.add({ targets: [v.container, w], angle: { from: -4, to: 4 }, duration: 120, yoyo: true, repeat: -1 }),
      ];
    });
  }

  private endClash(): void {
    for (const t of this.clashTweens) t.stop();
    this.clashTweens = [];
    for (const c of [...this.views.values()].map((v) => v.container)) c.setAngle(0).setScale(1);
    for (const c of this.predatorViews.values()) c.setAngle(0).setScale(1);
  }

  /** The beaten wolf tumbles away off the board. */
  private driveOff(predatorId: string, at: Coord): void {
    const w = this.predatorViews.get(predatorId);
    if (!w) return;
    this.predatorViews.delete(predatorId);
    this.tweens.killTweensOf(w);
    const p = cellCenter(this.layout, at);
    const { cell } = this.layout;
    this.tweens.add({
      targets: w,
      x: p.x + cell * 1.6,
      y: p.y - cell * 1.2,
      angle: 540,
      scale: 0.3,
      alpha: 0,
      duration: 650,
      ease: 'Quad.easeIn',
      onComplete: () => w.destroy(),
    });
  }

  /** On a win, any raven still on the board (a decoy single) flies away. */
  private flyAwayRavens(state: GameState): void {
    const { cell } = this.layout;
    for (const piece of Object.values(state.pieces)) {
      if (piece.members.length !== 1) continue;
      if (!FLY_AWAY_SPECIES.includes(state.animals[piece.members[0]]!.species)) continue;
      const v = this.views.get(piece.id);
      if (!v) continue;
      const c = v.container;
      this.tweens.killTweensOf(c);
      const flap = this.tweens.add({ targets: c, scaleY: { from: 1, to: 0.78 }, duration: 110, yoyo: true, repeat: -1, delay: FLY_AWAY_DELAY_MS });
      // It calls as it takes off.
      const species = state.animals[piece.members[0]]!.species;
      this.time.delayedCall(FLY_AWAY_DELAY_MS, () => audio.animal(species));
      // A little hop, then up and away over the top of the board.
      const home = cellCenter(this.layout, piece.pos);
      c.setPosition(home.x, home.y);
      this.tweens.add({
        targets: c,
        y: home.y - cell * 0.3,
        duration: 180,
        delay: FLY_AWAY_DELAY_MS,
        ease: 'Quad.easeOut',
        onComplete: () =>
          this.tweens.add({
            targets: c,
            x: home.x + cell * 2.2,
            y: -cell * 1.5,
            scaleX: 0.55,
            alpha: 0,
            duration: FLY_AWAY_MS - 180,
            ease: 'Sine.easeIn',
            onComplete: () => {
              flap.stop();
              c.destroy();
              this.views.delete(piece.id);
            },
          }),
      });
    }
  }

  // ---------------------------------------------------------------- effects

  /**
   * Cartoon fight cloud for FIGHT_MS: puffs churn, stars and dust fly out. The
   * animal never comes back; the predator reappears when the dust settles.
   */
  private fightCloud(
    x: number,
    y: number,
    victim: Phaser.GameObjects.Container,
    victimFrame: number,
    predator?: Phaser.GameObjects.Container,
  ): void {
    const { cell } = this.layout;
    const d = this.dpr;
    victim.setVisible(false);
    predator?.setVisible(false);

    // The cloud spills over neighbouring tiles so it reads clearly on a phone.
    const cloud = this.add.container(x, y);
    this.effectsLayer.add(cloud);
    const puffs: Phaser.GameObjects.Arc[] = [];
    for (let i = 0; i < 11; i++) {
      const puff = this.add.circle(0, 0, cell * (0.3 + (i % 3) * 0.05), i % 2 ? 0xf6f0e6 : 0xe2d8c8);
      puff.setStrokeStyle(2.5 * d, 0x8f826e, 0.9);
      puffs.push(puff);
    }
    const core = this.add.circle(0, 0, cell * 0.44, 0xffffff).setStrokeStyle(2.5 * d, 0x8f826e, 0.7);
    const limbs = this.add.container(0, 0);
    cloud.add([...puffs, core, limbs]);
    const scatter = () =>
      puffs.forEach((p, i) => {
        const a = (i / puffs.length) * Math.PI * 2 + Math.random() * 0.5;
        p.setPosition(Math.cos(a) * cell * (0.36 + Math.random() * 0.12), Math.sin(a) * cell * (0.26 + Math.random() * 0.1));
        p.setScale(0.85 + Math.random() * 0.35);
      });
    scatter();
    cloud.setScale(0.3);
    this.tweens.add({ targets: cloud, scale: 1, duration: 170, ease: 'Back.easeOut' });

    // Churn: puffs jiggle and the whole cloud wobbles.
    const churn = this.time.addEvent({
      delay: 70,
      loop: true,
      callback: () => {
        scatter();
        cloud.setAngle(Phaser.Math.Between(-7, 7));
      },
    });

    // Glimpses of the wolf and its victim poking out of the scuffle.
    let turn = 0;
    const glimpses = this.time.addEvent({
      delay: 190,
      repeat: Math.floor((FIGHT_MS - 400) / 190),
      callback: () => {
        const a = Math.random() * Math.PI * 2;
        const frame = turn++ % 2 === 0 ? PREDATOR_FRAME : victimFrame;
        const img = this.add.image(Math.cos(a) * cell * 0.3, Math.sin(a) * cell * 0.22, ATLAS, frame);
        img.setDisplaySize(cell * 0.55, cell * 0.55).setAngle(Phaser.Math.Between(-30, 30));
        limbs.add(img);
        this.tweens.add({
          targets: img,
          x: Math.cos(a) * cell * 0.62,
          y: Math.sin(a) * cell * 0.48,
          duration: 150,
          yoyo: true,
          ease: 'Quad.easeOut',
          onComplete: () => img.destroy(),
        });
      },
    });

    // Stars and exclamation marks flying out.
    const bits = ['★', '✦', '!', '★', '✸', '!'];
    const sparks = this.time.addEvent({
      delay: 110,
      repeat: Math.floor((FIGHT_MS - 300) / 110),
      callback: () => {
        const a = Math.random() * Math.PI * 2;
        const ch = bits[Phaser.Math.Between(0, bits.length - 1)]!;
        const t = this.add
          .text(Math.cos(a) * cell * 0.3, Math.sin(a) * cell * 0.25, ch, {
            fontFamily: UI_FONT,
            fontSize: `${Math.round(cell * (0.3 + Math.random() * 0.15))}px`,
            color: ch === '!' ? '#d64034' : '#ffd23f',
            fontStyle: 'bold',
            stroke: '#6e4524',
            strokeThickness: 3 * d,
          })
          .setOrigin(0.5);
        cloud.add(t);
        this.tweens.add({
          targets: t,
          x: Math.cos(a) * cell * 0.95,
          y: Math.sin(a) * cell * 0.75,
          angle: Phaser.Math.Between(-90, 90),
          alpha: { from: 1, to: 0 },
          duration: 450,
          ease: 'Quad.easeOut',
          onComplete: () => t.destroy(),
        });
      },
    });

    this.time.delayedCall(FIGHT_MS - 180, () => {
      churn.remove();
      glimpses.remove();
      sparks.remove();
      this.tweens.add({ targets: cloud, scale: 1.3, alpha: 0, duration: 180, onComplete: () => cloud.destroy() });
      victim.destroy();
      if (predator) {
        predator.setVisible(true).setScale(0.7);
        this.tweens.add({ targets: predator, scale: 1, duration: 220, ease: 'Back.easeOut' });
      }
    });
  }

  /**
   * Retry (v1.16): a ripple washes out across the board from its centre, the
   * animals drop back into their starting squares one after another (each landing
   * with a squash and a puff of dust), and the wolves fade back in last.
   */
  private playRetry(state: GameState): void {
    audio.retry();
    if (this.reduceMotion) return;
    const { cell } = this.layout;
    const mid = cellCenter(this.layout, { x: (state.board.width - 1) / 2, y: (state.board.height - 1) / 2 });
    const reach = (Math.hypot(state.board.width, state.board.height) / 2) * cell;
    // The ripple: two rings, water-blue and white.
    const g = this.add.graphics();
    this.effectsLayer.add(g);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 650,
      ease: 'Quad.easeOut',
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 0;
        g.clear();
        g.lineStyle(cell * 0.22 * (1 - k) + 2 * this.dpr, 0x8fd3e0, 0.55 * (1 - k)).strokeCircle(mid.x, mid.y, reach * k);
        g.lineStyle(3 * this.dpr, 0xffffff, 0.7 * (1 - k)).strokeCircle(mid.x, mid.y, reach * k * 0.86);
      },
      onComplete: () => g.destroy(),
    });
    // Animals drop back in, top row first.
    const views = [...this.views.entries()]
      .map(([id, v]) => ({ v, pos: state.pieces[id]!.pos }))
      .sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x);
    views.forEach(({ v, pos }, i) => {
      const home = cellCenter(this.layout, pos);
      v.container.setAlpha(0).setY(home.y - cell * 0.9);
      this.tweens.add({
        targets: v.container,
        y: home.y,
        alpha: 1,
        duration: 380,
        delay: 150 + i * 60,
        ease: 'Back.easeOut',
        onComplete: () => {
          v.landAt = this.game.loop.time;
          landingDust(this, this.groundFx, home.x, home.y, cell, { x: 0, y: 1 }, 0);
        },
      });
    });
    // Wolves last: they swell back in.
    let k = 0;
    for (const c of this.predatorViews.values()) {
      c.setAlpha(0).setScale(1.3);
      this.tweens.add({ targets: c, alpha: 1, scale: 1, duration: 360, delay: 260 + views.length * 60 + k++ * 70, ease: 'Quad.easeOut' });
    }
  }

  private popIn(c: Phaser.GameObjects.Container): void {
    c.setScale(0);
    this.tweens.add({ targets: c, scale: 1, duration: 260, ease: 'Back.easeOut', delay: MOVE_MS });
  }

  /** Turns a selected animal's whitish-yellow glow on or off (v1.29). */
  private setGlow(v: PieceView, on: boolean): void {
    if (!v.icon?.active) return;
    if (!on) {
      if (v.glow) v.icon.preFX?.remove(v.glow);
      v.glow = undefined;
      v.halo?.destroy();
      v.halo = undefined;
      return;
    }
    if (v.glow || v.halo) return;
    const fx = v.icon.preFX;
    if (fx && this.game.renderer.type === Phaser.WEBGL) {
      fx.setPadding(Math.round(this.layout.cell * 0.25));
      v.glow = fx.addGlow(0xfff3b0, 5, 0, false, 0.1, 12);
    } else {
      const size = this.layout.cell * 1.25;
      v.halo = this.add.image(0, 0, FX.dot).setTint(0xfff3b0).setDisplaySize(size, size).setAlpha(0.7);
      v.container.addAt(v.halo, 0);
    }
  }

  private bump(c: Phaser.GameObjects.Container, piece: Piece): void {
    const home = cellCenter(this.layout, piece.pos);
    const dir = step({ x: 0, y: 0 }, this.controller.lastMoveDir);
    const reach = this.layout.cell * 0.16;
    this.tweens.killTweensOf(c);
    c.setPosition(home.x, home.y).setScale(1).setAlpha(1);
    if (this.reduceMotion) return;
    this.tweens.chain({
      targets: c,
      tweens: [
        { x: home.x + dir.x * reach, y: home.y + dir.y * reach, duration: 70, ease: 'Quad.easeOut' },
        { x: home.x, y: home.y, duration: 240, ease: 'Back.easeOut' },
      ],
    });
  }

  private shake(c: Phaser.GameObjects.Container, piece: Piece): void {
    const home = cellCenter(this.layout, piece.pos);
    this.tweens.killTweensOf(c);
    c.setPosition(home.x, home.y).setScale(1).setAlpha(1);
    this.tweens.add({
      targets: c,
      x: home.x + 5 * this.dpr,
      duration: 45,
      yoyo: true,
      repeat: 2,
      onComplete: () => c.setPosition(home.x, home.y),
    });
  }

  private floatText(
    text: string,
    x: number,
    y: number,
    delay: number,
    color = '#ffe36e',
    opts: { size?: number; hold?: number; duration?: number } = {},
  ): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: UI_FONT,
        fontSize: `${Math.round(this.layout.cell * (opts.size ?? 0.3))}px`,
        color,
        fontStyle: 'bold',
        stroke: '#6e4524',
        strokeThickness: (opts.size ? 5 : 4) * this.dpr,
      })
      .setOrigin(0.5)
      .setAlpha(0);
    if (opts.hold) {
      // Pop in and stay fully visible for a moment before drifting off.
      t.setScale(0.6);
      this.tweens.add({ targets: t, alpha: 1, scale: 1, duration: 160, delay, ease: 'Back.easeOut' });
      delay += 160 + opts.hold;
    }
    this.tweens.add({
      targets: t,
      y: y - this.layout.cell * 0.5,
      alpha: { from: 1, to: 0 },
      duration: opts.duration ?? 800,
      delay,
      ease: 'Quad.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  /** "Stuck!" over an animal caught in thorns (v1.33): stays, trembling, until it's free. */
  private showStuck(pieceId: PieceId, pop: boolean): void {
    const v = this.views.get(pieceId);
    if (!v || this.stuckLabels.has(pieceId) || !(this.controller.state.pieces[pieceId]?.trapped ?? 0)) return;
    const { cell } = this.layout;
    const t = this.add
      .text(v.container.x, v.container.y - cell * 0.52, 'Stuck!', {
        fontFamily: UI_FONT,
        fontSize: `${Math.round(cell * 0.32)}px`,
        color: '#d8ff9e',
        fontStyle: 'bold',
        stroke: '#4f3018',
        strokeThickness: 5 * this.dpr,
      })
      .setOrigin(0.5)
      .setDepth(50);
    this.stuckLabels.set(pieceId, t);
    if (pop) {
      t.setScale(0.4);
      this.tweens.add({ targets: t, scale: 1, duration: 220, ease: 'Back.easeOut' });
    }
  }

  private clearStuck(pieceId: PieceId): void {
    this.stuckLabels.get(pieceId)?.destroy();
    this.stuckLabels.delete(pieceId);
  }

  /** A harder shake of the "Stuck!" label on each struggle. */
  private jolt(label: Phaser.GameObjects.Text | undefined): void {
    if (!label || this.reduceMotion) return;
    this.tweens.add({ targets: label, angle: { from: -9, to: 0 }, scale: { from: 1.18, to: 1 }, duration: 260, ease: 'Elastic.easeOut' });
  }

  private get dpr(): number {
    return 1 / this.scale.zoom;
  }
}

/** A finger (or pen) rather than a mouse. */
function isTouch(p: Phaser.Input.Pointer): boolean {
  const type = (p.event as PointerEvent | undefined)?.pointerType;
  return p.wasTouch || type === 'touch' || type === 'pen';
}

/** Every boarding (ark) cell on the board. */
function boardingCells(state: GameState): Coord[] {
  const out: Coord[] = [];
  for (let y = 0; y < state.board.height; y++)
    for (let x = 0; x < state.board.width; x++) if (cellAt(state.board, { x, y }).kind === 'boarding') out.push({ x, y });
  return out;
}

/** Where a question gate is on the board. */
function gateCell(state: GameState, gateId: string): Coord | null {
  for (let y = 0; y < state.board.height; y++)
    for (let x = 0; x < state.board.width; x++) {
      const c = cellAt(state.board, { x, y });
      if (c.kind === 'gate' && c.gateId === gateId) return { x, y };
    }
  return null;
}

/**
 * Testing build (v1.58): whether a mouse press should wait for the release before
 * counting as a click. It does on the selected animal, and on an empty square that
 * isn't next to it (a click there would only deselect), so a drag from either moves
 * the selected animal instead.
 */
function holdMousePress(controller: GameController, cell: Coord): boolean {
  const state = controller.state;
  const sel = controller.selected ? state.pieces[controller.selected] : undefined;
  if (!sel || state.pending || state.status !== 'playing') return false;
  const on = pieceAt(state, cell);
  if (on) return on.id === sel.id;
  return Math.abs(cell.x - sel.pos.x) + Math.abs(cell.y - sel.pos.y) !== 1;
}
