import speciesJson from '../../data/species.json';

const EMOJI = speciesJson.species as Record<string, { emoji?: string }>;

/**
 * Iris transitions (v1.38) between the start screen and a level, in the shape
 * of the ark or of an animal.
 *
 * A full-screen overlay is masked with two layers combined so the shape is a
 * hole in an otherwise solid cover: growing the shape opens the iris ("in"),
 * shrinking it to nothing closes it ("out").
 *
 * - Start screen → level: iris out on the ark, then in on one of the level's animals.
 * - Level → start screen: iris out on one of the level's animals, then in on the ark.
 * - Level → level, and restarting a level (v1.39): out on one of this level's
 *   animals, in on one of the next (or the same) level's.
 *
 * Animal shapes are drawn from the species' emoji onto a canvas, so the hole
 * takes the animal's outline. Skipped with reduced motion.
 */

/**
 * The pace (v1.39), in 60ths of a second from the start:
 *   0  iris out starts      14 it stalls on the shape      23 all black (out finished)
 *   38 iris in starts       46 it stalls on the shape      60 iris in finished
 * Each stall holds the shape a moment, then the iris closes (out) or opens (in).
 */
const F = 1000 / 60;
// v1.42: entering from the start screen, or a level for the first time, the iris in
// is stretched to 1.5 s (about 2 s in all); everything else stays at 1 s.
type Seg = { readonly from: 'full' | 'stall' | 'none'; readonly to: 'full' | 'stall' | 'none'; readonly frames: number; readonly ease: (t: number) => number };
/** How many frames the iris takes to brake into a stall, or get back up to speed after one (v1.42). */
const RAMP_FRAMES = 5;

/**
 * Steady speed, braking to a stop over the last `ramp` frames of a `frames`-long
 * move (v1.42): speed falls in a straight line to zero, so it slows fast but not
 * instantly.
 */
function brakeInto(frames: number, ramp = RAMP_FRAMES): (t: number) => number {
  const r = Math.min(1, ramp / frames);
  const v = 1 / (1 - r / 2); // the steady speed that covers the distance
  return (t) => (t <= 1 - r ? v * t : 1 - (v * (1 - t) * (1 - t)) / (2 * r));
}

/** The mirror of brakeInto: from a standstill, up to steady speed over the first `ramp` frames. */
function launchFrom(frames: number, ramp = RAMP_FRAMES): (t: number) => number {
  const brake = brakeInto(frames, ramp);
  return (t) => 1 - brake(1 - t);
}

const BLACK_FRAMES = 15; // 23–38
/** Frames of the normal iris in (38–60), and of the slow one into a new level (v1.42): 1.5 s. */
const IN_FRAMES = 22;
const SLOW_IN_FRAMES = 90;
/** Frames of the normal iris out (0–23), and of the slow one leaving the start screen (v1.45), stretched by the same factor as the slow iris in. */
const OUT_FRAMES = 23;
const SLOW_OUT_FRAMES = Math.round((OUT_FRAMES * SLOW_IN_FRAMES) / IN_FRAMES);

/** The iris brakes into each stall and gets back up to speed from it over RAMP_FRAMES (testing v1.42, both builds v1.43). */
/** The iris out, stretched to `total` frames (the normal 23, or longer leaving the start screen, v1.45) in the same proportions. */
function outSegs(total = OUT_FRAMES): Seg[] {
  const k = total / OUT_FRAMES;
  const close = 14 * k;
  const hold = 4 * k;
  const shut = 5 * k;
  return [
    { from: 'full', to: 'stall', frames: close, ease: brakeInto(close) }, // 0–14: closes in on the shape
    { from: 'stall', to: 'stall', frames: hold, ease: (t) => t }, // 14–18: stalls
    { from: 'stall', to: 'none', frames: shut, ease: launchFrom(shut) }, // 18–23: snaps shut
  ];
}

/** The iris in, stretched to `total` frames (the normal 22, or 90 for a slow entrance) in the same proportions. */
function inSegs(total: number): Seg[] {
  const k = total / IN_FRAMES;
  const grow = 8 * k;
  const hold = 5 * k;
  const open = 9 * k;
  return [
    { from: 'none', to: 'stall', frames: grow, ease: brakeInto(grow) }, // 38–46: opens to the shape
    { from: 'stall', to: 'stall', frames: hold, ease: (t) => t }, // 46–51: stalls
    { from: 'stall', to: 'full', frames: open, ease: launchFrom(open) }, // 51–60: opens out
  ];
}

/** The ark's outline (hull, cabin, roof and mast), centred in a square. */
const ARK_MASK =
  'data:image/svg+xml,' +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 160'><g transform='translate(0 34)' fill='#000'>" +
      "<path d='M12 52 H148 L134 80 Q80 92 26 80 Z'/><rect x='44' y='27' width='72' height='27'/>" +
      "<path d='M36 30 L80 8 L124 30 Z'/><rect x='78.5' y='0' width='3' height='10'/>" +
      "<path d='M118 56 l12 -28 l3 1 l-9 27 z'/></g></svg>",
  );

/**
 * The raven's outline (v1.41), drawn rather than taken from its emoji: 🐦‍⬛ is a
 * newer joined emoji that older devices draw as a bird and a black square side
 * by side, which makes a muddled shape. Side-on, perched, beak to the right.
 */
const RAVEN_MASK =
  'data:image/svg+xml,' +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 160'><g fill='#000'><ellipse cx='74' cy='90' rx='40' ry='25' transform='rotate(-22 74 90)'/><ellipse cx='102' cy='70' rx='19' ry='17'/><circle cx='114' cy='56' r='17'/><path d='M126 47 Q146 50 154 60 Q143 63 127 67 Z'/><path d='M50 98 L12 124 L20 132 L30 126 L34 134 L62 108 Z'/><path d='M58 82 Q34 100 22 116 Q48 108 70 96 Z'/><rect x='68' y='106' width='5' height='26' rx='2' transform='rotate(6 70 106)'/><rect x='84' y='104' width='5' height='28' rx='2' transform='rotate(-4 86 104)'/><path d='M60 133 h18 v4 h-18z M80 133 h18 v4 h-18z'/></g></svg>",
  );

/** Species drawn by hand instead of from their emoji. */
const DRAWN_MASKS: Record<string, string> = { raven: RAVEN_MASK };

const animalMasks = new Map<string, string>();

/** An animal's outline as an image (its emoji drawn on a canvas), cached per species. */
function animalMask(species: string): string {
  const drawn = DRAWN_MASKS[species];
  if (drawn) return drawn;
  let url = animalMasks.get(species);
  if (url) return url;
  const emoji = EMOJI[species]?.emoji;
  if (!emoji) return ARK_MASK;
  // Draw the emoji large on a scratch canvas first.
  const S = 320;
  const raw = document.createElement('canvas');
  raw.width = raw.height = S;
  const r = raw.getContext('2d', { willReadFrequently: true });
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  if (!r || !g) return ARK_MASK;
  r.font = '230px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  r.textAlign = 'center';
  r.textBaseline = 'middle';
  r.fillText(emoji, S / 2, S / 2);
  // Then centre the animal on its own middle (v1.43): an emoji's drawing isn't
  // centred in its glyph box (the kangaroo sits up and to one side), and the iris
  // zooms on the middle of the image. Find the drawing's centre of mass and how
  // far it reaches from there, and redraw it so that centre is the image's centre.
  const px = r.getImageData(0, 0, S, S).data;
  let sum = 0;
  let sx = 0;
  let sy = 0;
  let minX = S, minY = S, maxX = -1, maxY = -1;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const a = px[(y * S + x) * 4 + 3]!;
      if (a < 40) continue;
      sum += a;
      sx += x * a;
      sy += y * a;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  if (sum === 0) return ARK_MASK; // nothing drew (no emoji font): use the ark
  const cx = sx / sum;
  const cy = sy / sum;
  const reach = Math.max(cx - minX, maxX - cx, cy - minY, maxY - cy, 1);
  const k = (256 * 0.46) / reach; // the farthest point ends up 46% of the way to an edge
  g.setTransform(k, 0, 0, k, 128 - cx * k, 128 - cy * k);
  g.drawImage(raw, 0, 0);
  url = c.toDataURL();
  animalMasks.set(species, url);
  return url;
}

export type IrisShape = { kind: 'ark' } | { kind: 'animal'; species: string };

function shapeUrl(shape: IrisShape): string {
  return shape.kind === 'ark' ? ARK_MASK : animalMask(shape.species);
}

/** The shape's size when it stalls: clearly readable, about a third of the screen's short side. */
function stallSize(): number {
  return Math.min(window.innerWidth, window.innerHeight) * 0.42;
}

function sizeOf(shape: IrisShape, at: 'full' | 'stall' | 'none'): number {
  return at === 'full' ? fullSize(shape) : at === 'stall' ? stallSize() : 0;
}

async function run(el: HTMLDivElement, shape: IrisShape, segs: readonly Seg[]): Promise<void> {
  const url = shapeUrl(shape);
  for (const s of segs) await animate(el, url, sizeOf(shape, s.from), sizeOf(shape, s.to), s.frames * F, s.ease);
}

/** How big the shape must grow to uncover the whole screen (its solid middle is only part of the square). */
function fullSize(shape: IrisShape): number {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return shape.kind === 'ark' ? Math.max(w * 1.7, h * 7) : Math.max(w, h) * 3.6;
}

let overlay: HTMLDivElement | null = null;

function cover(): HTMLDivElement {
  if (overlay) return overlay;
  overlay = document.createElement('div');
  overlay.className = 'iris';
  overlay.setAttribute('aria-hidden', 'true');
  document.body.append(overlay);
  return overlay;
}

function setHole(el: HTMLDivElement, url: string, size: number): void {
  const s = el.style as CSSStyleDeclaration & Record<string, string>;
  const image = `url("${url}"), linear-gradient(#000, #000)`;
  const sizes = `${size}px ${size}px, 100% 100%`;
  s.maskImage = image;
  s.webkitMaskImage = image;
  s.maskSize = sizes;
  s.webkitMaskSize = sizes;
}

function animate(el: HTMLDivElement, url: string, from: number, to: number, ms: number, ease: (t: number) => number): Promise<void> {
  return new Promise((resolve) => {
    const start = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - start) / ms);
      setHole(el, url, from + (to - from) * ease(t));
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    step();
  });
}

let busy = false;

/** True while a transition is playing (input should wait). */
export const irisBusy = (): boolean => busy;

/**
 * Closes the iris on `out`, calls `swap` while the screen is covered, then opens
 * it on `into`. With reduced motion it just calls `swap`.
 */
export async function irisSwap(out: IrisShape, into: IrisShape, swap: () => void, opts: { slowIn?: boolean; slowOut?: boolean } = {}): Promise<void> {
  if (busy) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    swap();
    return;
  }
  busy = true;
  const el = cover();
  el.hidden = false;
  try {
    await run(el, out, outSegs(opts.slowOut ? SLOW_OUT_FRAMES : OUT_FRAMES)); // slow leaving the start screen (v1.45)
    swap();
    await new Promise((r) => setTimeout(r, BLACK_FRAMES * F));
    await run(el, into, inSegs(opts.slowIn ? SLOW_IN_FRAMES : IN_FRAMES)); // slow (1.5 s) into a new level (v1.42)
  } finally {
    el.hidden = true;
    busy = false;
  }
}

/** One of the species in a list, at random. */
export function randomAnimal(species: readonly string[]): IrisShape {
  const kinds = [...new Set(species)];
  return kinds.length ? { kind: 'animal', species: kinds[Math.floor(Math.random() * kinds.length)]! } : { kind: 'ark' };
}
