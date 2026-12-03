import { describe, expect, it } from 'vitest';
import { SELECT_CYCLE_MS, SELECT_PULSE_MS, squashAt } from '../squash';

describe('selected animal squash and stretch', () => {
  it('starts and ends each pulse at rest, and rests between pulses', () => {
    expect(squashAt(0)).toEqual([1, 1]);
    expect(squashAt(SELECT_PULSE_MS)).toEqual([1, 1]);
    expect(squashAt(SELECT_PULSE_MS + 500)).toEqual([1, 1]);
  });
  it('squashes wide, then stretches tall, like the hearts', () => {
    const [wx, wy] = squashAt(SELECT_PULSE_MS * 0.267);
    expect(wx).toBeCloseTo(1.2, 2);
    expect(wy).toBeCloseTo(0.9, 2);
    const [tx, ty] = squashAt(SELECT_PULSE_MS * 0.533);
    expect(tx).toBeCloseTo(0.92, 2);
    expect(ty).toBeCloseTo(1.12, 2);
  });
  it('repeats every cycle and is quicker than the hearts (0.9 s pulse every 6 s)', () => {
    expect(squashAt(SELECT_CYCLE_MS + 100)).toEqual(squashAt(100));
    expect(SELECT_PULSE_MS).toBeLessThan(900);
    expect(SELECT_CYCLE_MS).toBeLessThan(6000);
  });
});
