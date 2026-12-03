/**
 * Squash and stretch for a selected animal (v1.8): the same shape as the hearts'
 * pulse (wide and short, then tall and narrow, then a small settle), but quicker.
 * The hearts take 0.9 s for it every 6 s; a selected animal takes 0.6 s, every 1.8 s.
 */
export const SELECT_PULSE_MS = 600;
export const SELECT_CYCLE_MS = 1800;

/** [time as a fraction of the pulse, x scale, y scale], as in the hearts' keyframes. */
const KEYS: readonly (readonly [number, number, number])[] = [
  [0, 1, 1],
  [0.267, 1.2, 0.9],
  [0.533, 0.92, 1.12],
  [0.8, 1.05, 0.97],
  [1, 1, 1],
];

/** Scale [x, y] at `ms` since the animal was selected. */
export function squashAt(ms: number): [number, number] {
  const t = (((ms % SELECT_CYCLE_MS) + SELECT_CYCLE_MS) % SELECT_CYCLE_MS) / SELECT_PULSE_MS;
  if (t >= 1) return [1, 1];
  for (let i = 1; i < KEYS.length; i++) {
    const [t1, x1, y1] = KEYS[i]!;
    if (t > t1) continue;
    const [t0, x0, y0] = KEYS[i - 1]!;
    const u = (t - t0) / (t1 - t0);
    const e = 0.5 - Math.cos(Math.PI * u) / 2; // ease in and out between keyframes, like CSS
    return [x0 + (x1 - x0) * e, y0 + (y1 - y0) * e];
  }
  return [1, 1];
}
