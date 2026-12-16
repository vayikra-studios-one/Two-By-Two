import Phaser from 'phaser';
import { step, type Coord } from '../../core';
import { FX, HAND_TIP } from '../scenes/fx';
import { cellCenter, type BoardLayout } from '../view/layout';
import type { Hint } from './coach';
import { TESTING } from '../../env';
import { isTouchDevice } from '../ui/deviceWords';

/**
 * Draws the level 1 coach's hints (v1.14): a white cartoon hand acting out the
 * gesture, a word in big friendly letters, ripples where the finger touches and
 * a trail where it slides. Everything is placed each frame from the hint and a
 * looping phase, so it follows the board when the screen resizes.
 */
const PERIOD = { 'select-move': 2800, merge: 2400, go: 900 } as const;
const WORD = { 'select-move': 'Select, then move', merge: 'Merge', go: 'Go!' } as const;
/** Touch screens (v1.57, testing build): nothing to select first, so the hint just says "Move". */
const ONE_TOUCH_WORD = 'Move';

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => 0.5 - Math.cos(Math.PI * clamp01(t)) / 2;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Pt = { x: number; y: number };
const routeLength = (r: Pt[]) => r.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - r[i]!.x, p.y - r[i]!.y), 0);
/** The point a fraction `k` of the way along a walk of points (v1.56). */
function pointAlong(r: Pt[], k: number): Pt {
  let left = routeLength(r) * clamp01(k);
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1]!;
    const b = r[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len || i === r.length - 1) {
      const f = len === 0 ? 1 : Math.min(1, left / len);
      return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f) };
    }
    left -= len;
  }
  return r[r.length - 1]!;
}

/** The dotted line along a walk of square centres, drawn up to fraction `k` of its length (v1.56). */
function drawRouteTrail(g: Phaser.GameObjects.Graphics, route: Pt[], k: number, cell: number, dpr: number, alpha: number): void {
  const total = routeLength(route);
  const gap = cell * 0.16;
  g.fillStyle(0xffffff, 0.85 * alpha);
  for (let d = 0; d <= total * k + 0.001; d += gap) {
    const p = pointAlong(route, d / total);
    g.fillCircle(p.x, p.y, 3.5 * dpr);
  }
}

export class CoachView {
  private readonly layer: Phaser.GameObjects.Container;
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly hand: Phaser.GameObjects.Image;
  private readonly word: Phaser.GameObjects.Text;
  private hintKey = '';
  private startedAt = 0;
  private fade = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    font: string,
  ) {
    this.marks = scene.add.graphics();
    this.hand = scene.add.image(0, 0, FX.hand).setOrigin(HAND_TIP.x, HAND_TIP.y);
    this.word = scene.add.text(0, 0, '', {
      fontFamily: font,
      fontStyle: 'bold',
      color: '#fffbe9',
      stroke: '#6e4524',
      align: 'center',
    });
    this.word.setOrigin(0.5);
    this.layer = scene.add.container(0, 0, [this.marks, this.hand, this.word]).setDepth(50).setVisible(false);
  }

  destroy(): void {
    this.layer.destroy(true);
  }

  /** Draw `hint` (or fade out when null) at play time `now`. */
  render(hint: Hint | null, now: number, layout: BoardLayout, boardWidth: number, view: { width: number; height: number }): void {
    // Touch screens (testing build, v1.57; every touch screen since v1.58): a swipe
    // can start on the animal itself, so the first hint is "Move" with no tap first.
    const oneTouch = TESTING && isTouchDevice();
    const dpr = layout.dpr;
    const key = hint ? JSON.stringify(hint) : '';
    if (key !== this.hintKey) {
      // A new hint restarts its animation; the same hint keeps looping.
      if (hint && (!this.hintKey || JSON.parse(this.hintKey).kind !== hint.kind)) this.startedAt = now;
      this.hintKey = key;
    }
    this.fade = clamp01(this.fade + (hint ? 0.08 : -0.12));
    if (!hint && this.fade === 0) {
      this.layer.setVisible(false);
      return;
    }
    if (!hint) {
      this.layer.setAlpha(this.fade);
      return; // fading out where it was
    }
    this.layer.setVisible(true).setAlpha(this.fade);
    const { cell } = layout;
    const t = ((now - this.startedAt) % PERIOD[hint.kind]) / PERIOD[hint.kind];
    const handSize = cell * 0.95;
    this.hand.setDisplaySize(handSize, handSize);
    const base = this.hand.scale;
    const g = this.marks.clear();
    const ripple = (c: { x: number; y: number }, age: number) => {
      if (age < 0 || age > 1) return;
      g.lineStyle(3 * dpr, 0xffffff, 0.85 * (1 - age)).strokeCircle(c.x, c.y, cell * (0.18 + 0.32 * age));
    };

    let wordAt: Coord;
    if (hint.kind === 'go') {
      const ark = cellCenter(layout, hint.ark);
      // Point from up-left (or up-right if the ark is on the left half) down at the ark.
      const fromLeft = hint.ark.x >= boardWidth / 2;
      const dir = { x: fromLeft ? 1 : -1, y: 1 };
      const n = Math.SQRT2;
      const bob = cell * (0.62 + 0.12 * Math.sin(t * Math.PI * 2));
      const tip = { x: ark.x - (dir.x / n) * bob, y: ark.y - (dir.y / n) * bob };
      this.hand.setPosition(tip.x, tip.y).setScale(base).setAlpha(1);
      this.hand.setRotation(Math.atan2(dir.y, dir.x) + Math.PI / 2);
      wordAt = { x: tip.x - dir.x * cell * 0.9, y: tip.y - cell * 1.25 };
    } else {
      const from = cellCenter(layout, hint.kind === 'merge' ? hint.from : hint.at);
      const to = hint.kind === 'merge' ? cellCenter(layout, hint.to) : cellCenter(layout, step(hint.at, hint.dir));
      const lifted = { x: cell * 0.32, y: cell * 0.55 };
      // Testing build (v1.56): the merge line walks the squares, turning at corners.
      const route = TESTING && hint.kind === 'merge' && hint.path && hint.path.length > 1 ? hint.path.map((c) => cellCenter(layout, c)) : null;
      let x: number;
      let y: number;
      let s = 1;
      let a = 1;
      let trail = 0;
      if (TESTING && oneTouch && hint.kind === 'select-move') {
        // Touch screens (v1.57): touch the animal and swipe it one square, no tap first.
        if (t < 0.22) {
          const k = ease(t / 0.22);
          x = lerp(from.x + lifted.x, from.x, k);
          y = lerp(from.y + lifted.y, from.y, k);
          s = lerp(1.15, 0.94, k);
          a = clamp01(t / 0.07);
        } else if (t < 0.3) {
          x = from.x;
          y = from.y;
          s = 0.94;
        } else if (t < 0.62) {
          const k = ease((t - 0.3) / 0.32);
          x = lerp(from.x, to.x, k);
          y = lerp(from.y, to.y, k);
          s = 0.94;
          trail = k;
        } else {
          const k = ease(Math.min(1, (t - 0.62) / 0.18));
          x = lerp(to.x, to.x + lifted.x * 0.5, k);
          y = lerp(to.y, to.y + lifted.y * 0.5, k);
          s = lerp(0.94, 1.15, k);
          a = 1 - k;
          trail = 1;
        }
        ripple(from, (t - 0.22) / 0.3);
        if (trail > 0) this.drawTrail(g, from, to, trail, cell, dpr, t < 0.62 ? 1 : 1 - ease(Math.min(1, (t - 0.62) / 0.18)));
      } else if (hint.kind === 'select-move') {
        // Tap, lift, touch down again and swipe one square.
        if (t < 0.18) {
          const k = ease(t / 0.18);
          x = lerp(from.x + lifted.x, from.x, k);
          y = lerp(from.y + lifted.y, from.y, k);
          s = lerp(1.15, 1, k);
          a = clamp01(t / 0.06);
        } else if (t < 0.25) {
          x = from.x;
          y = from.y;
          s = 0.92;
        } else if (t < 0.4) {
          const k = ease((t - 0.25) / 0.15);
          x = lerp(from.x, from.x + lifted.x * 0.6, k);
          y = lerp(from.y, from.y + lifted.y * 0.6, k);
          s = lerp(0.92, 1.12, k);
        } else if (t < 0.5) {
          const k = ease((t - 0.4) / 0.1);
          x = lerp(from.x + lifted.x * 0.6, from.x, k);
          y = lerp(from.y + lifted.y * 0.6, from.y, k);
          s = lerp(1.12, 0.94, k);
        } else if (t < 0.76) {
          const k = ease((t - 0.5) / 0.26);
          x = lerp(from.x, to.x, k);
          y = lerp(from.y, to.y, k);
          s = 0.94;
          trail = k;
        } else {
          const k = ease((t - 0.76) / 0.16);
          x = lerp(to.x, to.x + lifted.x * 0.5, k);
          y = lerp(to.y, to.y + lifted.y * 0.5, k);
          s = lerp(0.94, 1.15, k);
          a = 1 - k;
          trail = 1;
        }
        ripple(from, (t - 0.18) / 0.3);
        ripple(from, (t - 0.5) / 0.3);
        if (trail > 0) this.drawTrail(g, from, to, trail, cell, dpr, t < 0.76 ? 1 : 1 - ease((t - 0.76) / 0.16));
      } else {
        // Touch the selected animal and draw a line to its match.
        if (t < 0.15) {
          const k = ease(t / 0.15);
          x = lerp(from.x + lifted.x, from.x, k);
          y = lerp(from.y + lifted.y, from.y, k);
          s = lerp(1.15, 0.94, k);
          a = clamp01(t / 0.05);
        } else if (t < 0.2) {
          x = from.x;
          y = from.y;
          s = 0.94;
        } else if (t < 0.75) {
          const k = ease((t - 0.2) / 0.55);
          ({ x, y } = TESTING && route ? pointAlong(route, k) : { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k) });
          s = 0.94;
          trail = k;
        } else {
          const k = ease((t - 0.75) / 0.17);
          x = lerp(to.x, to.x + lifted.x * 0.5, k);
          y = lerp(to.y, to.y + lifted.y * 0.5, k);
          s = lerp(0.94, 1.15, k);
          a = 1 - k;
          trail = 1;
        }
        ripple(from, (t - 0.15) / 0.3);
        ripple(to, (t - 0.75) / 0.25);
        const trailAlpha = t < 0.75 ? 1 : 1 - ease((t - 0.75) / 0.17);
        if (trail > 0) {
          if (TESTING && route) drawRouteTrail(g, route, trail, cell, dpr, trailAlpha);
          else this.drawTrail(g, from, to, trail, cell, dpr, trailAlpha);
        }
      }
      this.hand.setPosition(x, y).setScale(base * s).setAlpha(a).setRotation(-0.25);
      wordAt = { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - cell * 0.95 };
    }

    // The word: big, friendly, gently pulsing, kept on screen.
    const size = Math.round(cell * 0.42);
    const wordText = TESTING && oneTouch && hint.kind === 'select-move' ? ONE_TOUCH_WORD : WORD[hint.kind];
    if (this.word.text !== wordText) this.word.setText(wordText);
    this.word.setFontSize(size).setStroke('#6e4524', Math.max(4, size * 0.2));
    this.word.setShadow(0, 3 * dpr, 'rgba(0,0,0,0.35)', 4 * dpr, true, true);
    this.word.setScale(1 + 0.04 * Math.sin((now / 600) * Math.PI));
    const halfW = this.word.width / 2 + 8 * dpr;
    const halfH = this.word.height / 2 + 4 * dpr;
    this.word.setPosition(
      Math.max(halfW, Math.min(view.width - halfW, wordAt.x)),
      Math.max(halfH, Math.min(view.height - halfH, wordAt.y)),
    );
  }

  private drawTrail(
    g: Phaser.GameObjects.Graphics,
    from: { x: number; y: number },
    to: { x: number; y: number },
    k: number,
    cell: number,
    dpr: number,
    alpha: number,
  ): void {
    // A dotted line behind the finger.
    const x2 = lerp(from.x, to.x, k);
    const y2 = lerp(from.y, to.y, k);
    const len = Math.hypot(x2 - from.x, y2 - from.y);
    const n = Math.floor(len / (cell * 0.16));
    g.fillStyle(0xffffff, 0.85 * alpha);
    for (let i = 0; i <= n; i++) {
      const f = n === 0 ? 0 : i / n;
      g.fillCircle(lerp(from.x, x2, f), lerp(from.y, y2, f), 3.5 * dpr);
    }
  }
}

