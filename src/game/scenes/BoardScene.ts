import { audio } from '../audio/AudioEngine';
import Phaser from 'phaser';
import {
  cellAt,
  checkMove,
  DIRECTIONS,
  step,
  type Coord,
  type GameEvent,
  type GameState,
  type Piece,
  type PieceId,
  type PredatorId,
  SHIELD_MS,
  SHIELD_WARN_MS,
} from '../../core';
import animalsAtlasUrl from '../../assets/animals.png';
import { ICON_FRAME_SIZE, PREDATOR_FRAME, speciesDisplay } from '../../data/species';
import type { ChangeInfo, GameController } from '../GameController';
import { cellCenter, computeLayout, pointToCell, type BoardLayout } from '../view/layout';
import { FIGHT_MS, FLY_AWAY_DELAY_MS, FLY_AWAY_MS, FLY_AWAY_SPECIES, MOVE_MS, PREDATOR_SLIDE_MS } from '../view/timing';
import { squashAt } from '../view/squash';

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
}

/**
 * Renders the board, pieces and predators from GameState and turns core events
 * into animations. Contains no game rules: input goes to GameController.
 */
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
  private views = new Map<PieceId, PieceView>();
  private predatorViews = new Map<PredatorId, Phaser.GameObjects.Container>();
  private ringTween?: Phaser.Tweens.Tween;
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
    this.badges = this.add.container();
    this.pieceLayer = this.add.container();
    this.predatorLayer = this.add.container();
    this.effectsLayer = this.add.container();

    const unsubscribe = this.controller.subscribe((info) => this.onChange(info));
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
    this.scale.on(Phaser.Scale.Events.RESIZE, () => this.rebuild());

    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      if (!this.controller.state) return;
      this.controller.tapCell(pointToCell(this.layout, p.x, p.y));
    });

    if (this.controller.state) this.rebuild();
  }

  /** Per-frame: shield bubbles drain, and blink during their last 3 seconds. */
  update(time: number): void {
    const state = this.controller.state;
    if (!state || !this.layout) return;
    const { cell } = this.layout;
    const d = this.dpr;
    // The selected animal squashes and stretches, standing on its bottom edge.
    for (const [id, v] of this.views) {
      if (!v.icon?.active) continue;
      const [sx, sy] = id === this.squashId && !this.reduceMotion ? squashAt(time - this.squashFrom) : [1, 1];
      if (v.icon.scaleX === v.iconScale * sx && v.icon.scaleY === v.iconScale * sy) continue;
      v.icon.setScale(v.iconScale * sx, v.iconScale * sy);
      v.icon.y = v.iconFoot * (1 - sy);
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
      this.rebuild(info.events);
      return;
    }
    this.animate(info.state, info.events);
    this.drawOverlays(info.state);
  }

  /** Full redraw without movement animation: level load, restart, resize. */
  private rebuild(events: readonly GameEvent[] = []): void {
    const state = this.controller.state;
    if (!state) return;
    this.tweens.killAll();
    this.time.removeAllEvents();
    this.effectsLayer.removeAll(true);
    this.layout = computeLayout(state.board, this.scale.width, this.scale.height, this.dpr);
    this.drawBoard(state);

    // Clear everything on the board, including animals still mid-animation (for
    // example one being caught when the screen resizes), so nothing is left behind.
    this.pieceLayer.removeAll(true);
    this.predatorLayer.removeAll(true);
    this.views.clear();
    const spawnedNow = new Set(events.filter((e) => e.type === 'spawned').map((e) => e.pieceId));
    for (const piece of Object.values(state.pieces)) {
      const v = this.createView(piece, state);
      if (spawnedNow.has(piece.id)) this.popIn(v.container);
    }

    this.predatorViews.clear();
    for (const p of Object.values(state.predators)) this.createPredatorView(p.id, p.pos);
    if (state.fight) this.startClash(state.fight.pieceId, state.fight.predatorId, 0);

    this.drawOverlays(state);
  }

  private animate(state: GameState, events: readonly GameEvent[]): void {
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

    // New mechanics: shields, thorns and wolves that start chasing.
    for (const e of events) {
      if (e.type === 'shieldPicked') {
        const p = cellCenter(this.layout, e.at);
        this.floatText('Shield!', p.x, p.y - this.layout.cell * 0.35, MOVE_MS, '#bfe3ff');
      } else if (e.type === 'shieldBlocked') {
        const p = cellCenter(this.layout, e.at);
        const delay = predatorMoves.has(e.predatorId) ? PREDATOR_SLIDE_MS : MOVE_MS;
        this.time.delayedCall(delay, () => this.shieldBurst(p.x, p.y));
      } else if (e.type === 'trapped') {
        const p = cellCenter(this.layout, e.at);
        this.floatText('Stuck!', p.x, p.y - this.layout.cell * 0.35, MOVE_MS, '#c8f08f');
      } else if (e.type === 'struggled' || e.type === 'freed') {
        const v = this.views.get(e.pieceId);
        const piece = state.pieces[e.pieceId];
        if (v && piece) this.shake(v.container, piece);
        if (e.type === 'freed' && piece) {
          const p = cellCenter(this.layout, piece.pos);
          this.floatText('Free!', p.x, p.y - this.layout.cell * 0.35, 0, '#c8f08f');
        }
      } else if (e.type === 'predatorSpotted') {
        const view = this.predatorViews.get(e.predatorId);
        if (view) this.markChasing(view, true);
      } else if (e.type === 'fightStarted') {
        const lead = predatorMoves.has(e.predatorId) ? PREDATOR_SLIDE_MS : MOVE_MS;
        this.startClash(e.pieceId, e.predatorId, lead);
        const p = cellCenter(this.layout, e.at);
        this.floatText('Power struggle!', p.x, p.y - this.layout.cell * 0.5, lead, '#ffd27a');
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

    for (const id of blocked) {
      const v = this.views.get(id);
      if (v) this.shake(v.container, state.pieces[id]!);
    }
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
          g.fillStyle(COLORS.wall).fillRect(px, py, cell, cell);
          g.fillStyle(COLORS.wallTop).fillRect(px, py, cell, cell * 0.16);
          g.fillStyle(COLORS.wallBottom).fillRect(px, py + cell * 0.88, cell, cell * 0.12);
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
          const gate = state.gates[c.gateId];
          g.fillStyle(COLORS.gate).fillRoundedRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
          g.lineStyle(Math.max(1, 2 * d), COLORS.gateEdge).strokeRoundedRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
          this.label(cx, cy - cell * 0.06, '?', cell * 0.44, '#ffffff', true);
          const tag = gate?.check === 'enter' ? 'IN' : gate?.check === 'exit' ? 'OUT' : 'IN·OUT';
          this.label(cx, py + cell - inset - cell * 0.12, tag, cell * 0.17, '#e9e0ff', true);
        } else if (c.kind === 'spawn') {
          g.fillStyle(COLORS.spawn, 0.9).fillRoundedRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
          g.lineStyle(Math.max(1, 2 * d), COLORS.spawnEdge).strokeRoundedRect(px + inset, py + inset, cell - inset * 2, cell - inset * 2, cell * 0.16);
          this.label(cx, cy, '▼', cell * 0.34, '#ffffff', true);
        }
      }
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
      this.squashId = sel ?? null;
      this.squashFrom = this.game.loop.time; // start the squash at once on selecting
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
        } else {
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
    (view.getByName('zzz') as Phaser.GameObjects.Text | null)?.setVisible(false);
    if (announce) {
      alert.setScale(0.2);
      this.tweens.add({ targets: alert, scale: 1, duration: 260, ease: 'Back.easeOut' });
    }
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
    const icon = this.add.image(0, 0, ATLAS, PREDATOR_FRAME).setDisplaySize(cell * 1.04, cell * 1.04);
    // Alert marker, shown once this wolf is chasing.
    const ag = this.add.graphics();
    ag.lineStyle(3 * d, COLORS.danger, 0.9).strokeCircle(0, 0, cell * 0.52);
    ag.fillStyle(COLORS.danger, 1).fillCircle(0, -cell * 0.52, cell * 0.16);
    const mark = this.add
      .text(0, -cell * 0.52, '!', { fontFamily: UI_FONT, fontSize: `${Math.round(cell * 0.24)}px`, color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5);
    const alert = this.add.container(0, 0, [ag, mark]).setName('alert').setVisible(false);
    const pred = this.controller.state.predators[id];
    if (pred?.pursue && !pred.pursuing) {
      // A sleeping hunter: small "z" so players know this one wakes up.
      const z = this.add
        .text(cell * 0.32, -cell * 0.36, 'z', { fontFamily: UI_FONT, fontSize: `${Math.round(cell * 0.22)}px`, color: '#ffffff', fontStyle: 'bold', stroke: '#7a2e2e', strokeThickness: 3 * d })
        .setOrigin(0.5)
        .setName('zzz');
      this.tweens.add({ targets: z, y: z.y - cell * 0.08, alpha: 0.5, duration: 900, yoyo: true, repeat: -1 });
      icon.setData('z', z);
    }
    const c = this.add.container(p.x, p.y, [shadow, icon, alert]);
    const z = icon.getData('z') as Phaser.GameObjects.Text | undefined;
    if (z) c.add(z);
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

  private popIn(c: Phaser.GameObjects.Container): void {
    c.setScale(0);
    this.tweens.add({ targets: c, scale: 1, duration: 260, ease: 'Back.easeOut', delay: MOVE_MS });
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

  private floatText(text: string, x: number, y: number, delay: number, color = '#ffe36e'): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: UI_FONT,
        fontSize: `${Math.round(this.layout.cell * 0.3)}px`,
        color,
        fontStyle: 'bold',
        stroke: '#6e4524',
        strokeThickness: 4 * this.dpr,
      })
      .setOrigin(0.5)
      .setAlpha(0);
    this.tweens.add({
      targets: t,
      y: y - this.layout.cell * 0.5,
      alpha: { from: 1, to: 0 },
      duration: 800,
      delay,
      ease: 'Quad.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  private get dpr(): number {
    return 1 / this.scale.zoom;
  }
}
