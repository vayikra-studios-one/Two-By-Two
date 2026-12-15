import { describe, expect, it } from 'vitest';
import { MODES } from '../../../core';
import species from '../../../data/species.json';
import { ANIMAL_CALLS } from '../animals';
import { BARS, BEATS_PER_BAR, LOOP_BEATS, loopEvents } from '../music';
import * as ui from '../uiSounds';
import { DIFFICULTY_DING_HZ } from '../uiSounds';

describe('audio data', () => {
  it('every species has a call', () => {
    for (const id of Object.keys(species.species)) expect(ANIMAL_CALLS[id], id).toBeTypeOf('function');
  });

  it('has a footstep for moves and a call for a wolf waking (v1.13)', () => {
    expect(ui.stepSound).toBeTypeOf('function');
    expect(ui.wolfWakeSound).toBeTypeOf('function');
  });

  it('every difficulty has a ding, lower for harder modes', () => {
    const modes = Object.keys(MODES).filter((m) => m !== 'custom'); // Custom isn't harder or easier
    expect(DIFFICULTY_DING_HZ.custom).toBeGreaterThan(0);
    const hz = modes.map((m) => DIFFICULTY_DING_HZ[m]);
    hz.forEach((f, i) => expect(f, modes[i]).toBeGreaterThan(0));
    for (let i = 1; i < hz.length; i++) expect(hz[i]!).toBeLessThan(hz[i - 1]!);
  });

  it('the music stays in F major and inside the loop', () => {
    const fMajor = new Set([5, 7, 9, 10, 0, 2, 4]); // F G A Bb C D E
    const events = loopEvents();
    for (const e of events) {
      expect(fMajor.has(e.midi % 12), `note ${e.midi}`).toBe(true);
      expect(e.beat).toBeGreaterThanOrEqual(0);
      expect(e.beat).toBeLessThan(LOOP_BEATS);
    }
    for (const bar of BARS) for (const [beat] of bar.melody) expect(beat).toBeLessThan(BEATS_PER_BAR);
    // Sorted, so the scheduler can walk it in order.
    for (let i = 1; i < events.length; i++) expect(events[i]!.beat).toBeGreaterThanOrEqual(events[i - 1]!.beat);
  });
});

describe('call levels', () => {
  it('every call has a loudness setting', async () => {
    const { CALL_LEVEL } = await import('../animals');
    for (const id of Object.keys(ANIMAL_CALLS)) expect(CALL_LEVEL[id], id).toBeGreaterThan(0);
  });
});
