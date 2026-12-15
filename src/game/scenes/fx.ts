import Phaser from 'phaser';

/**
 * Board effects (v1.14): pairing hearts, landing dust, ark sparks, paw prints and
 * sleepy "z"s. Each effect is a handful of small images moved by tweens and
 * destroyed when done, so nothing builds up over a level. Textures are drawn once
 * at start-up (white or neutral, tinted per use).
 */
export const FX = {
  heart: 'fx-heart',
  dot: 'fx-dot',
  spark: 'fx-spark',
  paw: 'fx-paw',
  hand: 'fx-hand',
} as const;

/** The tutorial hand's texture is this big, with its fingertip at HAND_TIP. */
export const HAND_TEX = 128;
export const HAND_TIP = { x: 51 / HAND_TEX, y: 5 / HAND_TEX };

const TEX = 64; // texture size in pixels; images are scaled to the board

export function makeFxTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists(FX.heart)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // Heart: two lobes and a point.
  g.fillStyle(0xffffff, 1);
  g.fillCircle(TEX * 0.3, TEX * 0.36, TEX * 0.22);
  g.fillCircle(TEX * 0.7, TEX * 0.36, TEX * 0.22);
  g.fillTriangle(TEX * 0.1, TEX * 0.44, TEX * 0.9, TEX * 0.44, TEX * 0.5, TEX * 0.92);
  g.generateTexture(FX.heart, TEX, TEX);
  g.clear();
  // Soft dot: rings of falling alpha.
  for (let i = 8; i >= 1; i--) {
    g.fillStyle(0xffffff, 0.14 + (8 - i) * 0.1);
    g.fillCircle(TEX / 2, TEX / 2, (TEX / 2) * (i / 8));
  }
  g.generateTexture(FX.dot, TEX, TEX);
  g.clear();
  // Spark: a four-pointed star with a bright core.
  const c = TEX / 2;
  g.fillStyle(0xffffff, 1);
  g.fillPoints(
    [
      { x: c, y: 0 },
      { x: c + TEX * 0.1, y: c - TEX * 0.1 },
      { x: TEX, y: c },
      { x: c + TEX * 0.1, y: c + TEX * 0.1 },
      { x: c, y: TEX },
      { x: c - TEX * 0.1, y: c + TEX * 0.1 },
      { x: 0, y: c },
      { x: c - TEX * 0.1, y: c - TEX * 0.1 },
    ],
    true,
  );
  g.fillCircle(c, c, TEX * 0.12);
  g.generateTexture(FX.spark, TEX, TEX);
  g.clear();
  // Paw print: a pad and four toes, pointing up.
  g.fillStyle(0xffffff, 1);
  g.fillEllipse(c, TEX * 0.66, TEX * 0.42, TEX * 0.34);
  for (const [x, y] of [
    [0.24, 0.4],
    [0.4, 0.26],
    [0.6, 0.26],
    [0.76, 0.4],
  ] as const)
    g.fillEllipse(TEX * x, TEX * y, TEX * 0.15, TEX * 0.19);
  g.generateTexture(FX.paw, TEX, TEX);
  g.clear();
  // Tutorial hand (v1.14): a white cartoon glove pointing up, with a dark outline.
  const shapes = (grow: number) => {
    g.fillRoundedRect(40 - grow, 4 - grow, 22 + grow * 2, 74 + grow * 2, 11 + grow); // index finger
    g.fillRoundedRect(30 - grow, 54 - grow, 66 + grow * 2, 62 + grow * 2, 18 + grow); // palm
    g.fillCircle(71, 62, 11 + grow); // curled fingers
    g.fillCircle(87, 66, 10 + grow);
    g.fillEllipse(30, 86, 22 + grow * 2, 36 + grow * 2); // thumb
    g.fillRoundedRect(36 - grow, 108 - grow, 56 + grow * 2, 18 + grow * 2, 5 + grow); // cuff
  };
  g.fillStyle(0x3a2a1e, 1);
  shapes(4);
  g.fillStyle(0xffffff, 1);
  shapes(0);
  g.fillStyle(0xd9e4ef, 1).fillRoundedRect(36, 108, 56, 18, 5); // cuff shade
  g.lineStyle(3, 0x3a2a1e, 0.55);
  g.lineBetween(62, 60, 62, 76); // finger crease
  g.lineBetween(78, 70, 78, 82);
  g.generateTexture(FX.hand, HAND_TEX, HAND_TEX);
  g.destroy();
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Hearts burst out of a new pair, with a soft pink ring. */
export function pairBurst(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, x: number, y: number, cell: number, delay: number): void {
  const ring = scene.add.image(x, y, FX.dot).setTint(0xff9fc4).setAlpha(0).setDisplaySize(cell * 0.6, cell * 0.6);
  layer.add(ring);
  const s0 = ring.scale;
  scene.tweens.add({
    targets: ring,
    alpha: { from: 0.7, to: 0 },
    scale: { from: s0, to: s0 * 2.6 },
    duration: 520,
    delay,
    ease: 'Quad.easeOut',
    onComplete: () => ring.destroy(),
  });
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.25, 0.25) - Math.PI / 2;
    const dist = cell * rand(0.55, 0.95);
    const size = cell * rand(0.16, 0.26);
    const h = scene.add
      .image(x, y, FX.heart)
      .setTint(i % 3 === 0 ? 0xff6f9e : i % 3 === 1 ? 0xff9fc4 : 0xffd0e1)
      .setDisplaySize(size, size)
      .setAlpha(0)
      .setAngle(rand(-20, 20));
    layer.add(h);
    const sc = h.scale;
    h.setScale(sc * 0.3);
    scene.tweens.add({
      targets: h,
      x: x + Math.cos(a) * dist,
      y: y + Math.sin(a) * dist - cell * 0.15,
      scale: sc,
      alpha: { from: 1, to: 0 },
      angle: h.angle + rand(-30, 30),
      duration: rand(620, 820),
      delay: delay + rand(0, 60),
      ease: 'Cubic.easeOut',
      onComplete: () => h.destroy(),
    });
  }
}

/** A puff of dust at an animal's feet as it lands, drifting away from the way it came. */
export function landingDust(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  cell: number,
  dir: { x: number; y: number },
  delay: number,
): void {
  for (let i = 0; i < 4; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const size = cell * rand(0.14, 0.22);
    const p = scene.add
      .image(x + side * cell * 0.18, y + cell * 0.3, FX.dot)
      .setTint(0xe9d3a6)
      .setDisplaySize(size, size)
      .setAlpha(0);
    layer.add(p);
    scene.tweens.add({
      targets: p,
      // Out to the sides, a little up, and back against the direction of travel.
      x: p.x + side * cell * rand(0.12, 0.24) - dir.x * cell * 0.12,
      y: p.y - cell * rand(0.04, 0.12) - dir.y * cell * 0.08,
      scale: p.scale * 1.7,
      alpha: { from: 0.75, to: 0 },
      duration: rand(300, 420),
      delay,
      ease: 'Quad.easeOut',
      onComplete: () => p.destroy(),
    });
  }
}

/**
 * Sparks flying up from the ark door as an animal or pair boards. `grand` is the
 * all-aboard version: more and bigger sparks, in three waves, rising higher.
 */
export function arkSparks(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  cell: number,
  delay: number,
  grand = false,
): void {
  const waves = grand ? 3 : 1;
  const colors = [0xffe36e, 0xfff3c0, 0xffb347, 0xffffff];
  for (let w = 0; w < waves; w++) {
    const n = grand ? 22 : 12;
    const flash = scene.add.image(x, y, FX.dot).setTint(0xfff1b0).setAlpha(0).setDisplaySize(cell, cell);
    layer.add(flash);
    const fs = flash.scale;
    scene.tweens.add({
      targets: flash,
      alpha: { from: grand ? 0.9 : 0.65, to: 0 },
      scale: { from: fs * 0.6, to: fs * (grand ? 3.2 : 1.8) },
      duration: grand ? 700 : 420,
      delay: delay + w * 380,
      ease: 'Quad.easeOut',
      onComplete: () => flash.destroy(),
    });
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + rand(-1.25, 1.25) * (grand ? 1.4 : 1);
      const dist = cell * (grand ? rand(1.2, 2.6) : rand(0.6, 1.2));
      const size = cell * (grand ? rand(0.18, 0.34) : rand(0.12, 0.22));
      const s = scene.add
        .image(x, y, FX.spark)
        .setTint(colors[i % colors.length]!)
        .setDisplaySize(size, size)
        .setAlpha(0);
      layer.add(s);
      const sc = s.scale;
      const tx = x + Math.cos(a) * dist;
      const ty = y + Math.sin(a) * dist;
      const d0 = delay + w * 380 + rand(0, grand ? 140 : 60);
      scene.tweens.add({
        targets: s,
        x: tx,
        y: ty,
        angle: rand(-180, 180),
        duration: rand(500, grand ? 1000 : 700),
        delay: d0,
        ease: 'Cubic.easeOut',
        onStart: () => s.setAlpha(1),
      });
      // Twinkle out, falling a little.
      scene.tweens.add({
        targets: s,
        alpha: 0,
        scale: sc * 0.4,
        y: ty + cell * 0.25,
        duration: grand ? 600 : 380,
        delay: d0 + (grand ? 600 : 360),
        ease: 'Quad.easeIn',
        onComplete: () => s.destroy(),
      });
    }
  }
}

/** A fading paw print where a chasing wolf stepped, pointing the way it went. */
export function pawPrint(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  cell: number,
  dir: { x: number; y: number },
  side: number,
): void {
  const size = cell * 0.26;
  const angle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI + 90;
  // Offset to one side of the line of travel, alternating feet.
  const ox = -dir.y * side * cell * 0.12;
  const oy = dir.x * side * cell * 0.12;
  const p = scene.add.image(x + ox, y + oy, FX.paw).setTint(0x5a3424).setDisplaySize(size, size).setAngle(angle).setAlpha(0.45);
  layer.add(p);
  scene.tweens.add({ targets: p, alpha: 0, duration: 2600, delay: 400, ease: 'Quad.easeIn', onComplete: () => p.destroy() });
}

/**
 * One "z" of a sleeping wolf's burst (v1.14, bursts of three in v1.20): `index`
 * 0, 1, 2 gives "z", "z", "Z", each bigger and starting a little further up and
 * to the right, so the three read as a rising line. Each drifts up from the
 * moment it appears (v1.21) and fades.
 */
export function sleepyZ(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  cell: number,
  dpr: number,
  font: string,
  index = 0,
): void {
  const size = [0.17, 0.21, 0.27][index] ?? 0.2;
  const z = scene.add
    .text(x + cell * (0.26 + index * 0.09), y - cell * (0.34 + index * 0.1), index === 2 ? 'Z' : 'z', {
      fontFamily: font,
      fontSize: `${Math.round(cell * size)}px`,
      color: '#ffffff',
      fontStyle: 'bold',
      stroke: '#86321a',
      strokeThickness: 3 * dpr,
    })
    .setOrigin(0.5)
    .setAlpha(0)
    .setScale(0.6)
    .setAngle(-8 + index * 6);
  layer.add(z);
  // It starts rising the moment it appears (v1.21), so all three are already on
  // the move while the burst is still playing: up and to the right, swaying a little.
  scene.tweens.add({ targets: z, scale: 1, duration: 180, ease: 'Back.easeOut' });
  scene.tweens.add({ targets: z, x: z.x + cell * 0.2, y: z.y - cell * 0.5, duration: 1500, ease: 'Sine.easeOut' });
  scene.tweens.add({ targets: z, angle: z.angle + 10, duration: 500, yoyo: true, repeat: 1, ease: 'Sine.easeInOut' });
  scene.tweens.chain({
    targets: z,
    tweens: [
      { alpha: 1, duration: 160 },
      { alpha: 0, duration: 650, delay: 690, ease: 'Quad.easeIn' },
    ],
    onComplete: () => z.destroy(),
  });
}

/**
 * A question gate cleared (v1.17): the gate flashes gold, a green tick pops up
 * over its "?", a ring and a few sparks burst out, then it all fades and the
 * gate is ready for the next crossing.
 */
export function gateClear(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, x: number, y: number, cell: number, dpr: number, font: string): void {
  // Gold flash over the gate tile.
  const flash = scene.add.graphics({ x, y });
  flash.fillStyle(0xffe27a, 1).fillRoundedRect(-cell * 0.42, -cell * 0.42, cell * 0.84, cell * 0.84, cell * 0.16);
  layer.add(flash);
  scene.tweens.add({ targets: flash, alpha: { from: 0.75, to: 0 }, scale: { from: 1, to: 1.25 }, duration: 520, ease: 'Quad.easeOut', onComplete: () => flash.destroy() });
  // Ring.
  const ring = scene.add.graphics({ x, y });
  ring.lineStyle(4 * dpr, 0xffd54a, 1).strokeCircle(0, 0, cell * 0.36);
  layer.add(ring);
  scene.tweens.add({ targets: ring, alpha: { from: 0.9, to: 0 }, scale: { from: 0.8, to: 2 }, duration: 560, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
  // The tick: pops in, holds, then fades.
  const tick = scene.add
    .text(x, y - cell * 0.02, '✓', {
      fontFamily: font,
      fontStyle: 'bold',
      fontSize: `${Math.round(cell * 0.56)}px`,
      color: '#ffffff',
      stroke: '#2f8a4c',
      strokeThickness: 6 * dpr,
    })
    .setOrigin(0.5)
    .setScale(0);
  layer.add(tick);
  scene.tweens.chain({
    targets: tick,
    tweens: [
      { scale: 1.25, duration: 170, ease: 'Back.easeOut' },
      { scale: 1, duration: 120, ease: 'Quad.easeOut' },
      { alpha: 0, y: tick.y - cell * 0.25, duration: 380, delay: 420, ease: 'Quad.easeIn' },
    ],
    onComplete: () => tick.destroy(),
  });
  // Sparks.
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2);
    const size = cell * rand(0.12, 0.2);
    const s = scene.add.image(x, y, FX.spark).setTint(i % 2 ? 0xffe36e : 0xffffff).setDisplaySize(size, size);
    layer.add(s);
    const sc = s.scale;
    const dist = cell * rand(0.55, 0.85);
    scene.tweens.add({
      targets: s,
      x: x + Math.cos(a) * dist,
      y: y + Math.sin(a) * dist,
      angle: rand(-120, 120),
      alpha: { from: 1, to: 0 },
      scale: { from: sc, to: sc * 0.5 },
      duration: rand(420, 600),
      ease: 'Cubic.easeOut',
      onComplete: () => s.destroy(),
    });
  }
}

/** Selecting an animal or pair (v1.29): a quick burst of white and yellow sparks around it. */
export function selectSparks(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, x: number, y: number, cell: number): void {
  const flash = scene.add.image(x, y, FX.dot).setTint(0xfff6c8).setDisplaySize(cell * 0.9, cell * 0.9);
  layer.add(flash);
  const fs = flash.scale;
  scene.tweens.add({ targets: flash, alpha: { from: 0.55, to: 0 }, scale: { from: fs * 0.8, to: fs * 1.6 }, duration: 320, ease: 'Quad.easeOut', onComplete: () => flash.destroy() });
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand(-0.2, 0.2);
    const size = cell * rand(0.15, 0.24);
    const r0 = cell * 0.36;
    // Mostly gold so they show on the pale floor, with a few white ones.
    const s = scene.add
      .image(x + Math.cos(a) * r0, y + Math.sin(a) * r0, FX.spark)
      .setTint(i % 3 === 0 ? 0xffc93a : i % 3 === 1 ? 0xffe36e : 0xffffff)
      .setDisplaySize(size, size);
    layer.add(s);
    const sc = s.scale;
    const dist = cell * rand(0.62, 0.8);
    scene.tweens.add({
      targets: s,
      x: x + Math.cos(a) * dist,
      y: y + Math.sin(a) * dist,
      angle: rand(-90, 90),
      alpha: { from: 1, to: 0 },
      scale: { from: sc, to: sc * 0.4 },
      duration: rand(300, 420),
      ease: 'Cubic.easeOut',
      onComplete: () => s.destroy(),
    });
  }
}
