import { beforeEach, describe, expect, it } from 'vitest';

// A stand-in for the browser's localStorage.
class MemoryStorage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
(globalThis as Record<string, unknown>).localStorage = new MemoryStorage();

const save = await import('../saveGame');

beforeEach(() => localStorage.clear());

describe('saving progress (v1.19)', () => {
  it('keeps the run in progress and the chosen difficulty', () => {
    save.saveRun({ run: { mode: 'hard', level: 7, lives: 3 } });
    save.saveDifficulty('hard');
    expect(save.loadRun(20)).toEqual({ run: { mode: 'hard', level: 7, lives: 3 } });
    expect(save.loadDifficulty()).toBe('hard');
    save.saveRun(null);
    expect(save.loadRun(20)).toBeNull();
  });

  it('keeps a Custom run with its rules and questions', () => {
    const custom = { label: 'Custom', lives: 12, checkpointEvery: 5, predatorTimeFactor: 1, questions: 'any', fixedRun: false } as never;
    save.saveRun({ run: { mode: 'custom', custom, level: 3, lives: 9 }, poolIds: ['a', 'b'] });
    expect(save.loadRun(20)).toEqual({ run: { mode: 'custom', custom, level: 3, lives: 9 }, poolIds: ['a', 'b'] });
  });

  it('copes with saves that no longer fit: fewer levels, unknown modes, broken data', () => {
    save.saveRun({ run: { mode: 'easy', level: 25, lives: 9 } });
    expect(save.loadRun(20)?.run).toEqual({ mode: 'easy', level: 20, lives: 5 }); // clamped, not wiped
    localStorage.setItem('two-by-two:run', JSON.stringify({ run: { mode: 'nightmare', level: 2, lives: 3 } }));
    expect(save.loadRun(20)).toBeNull();
    localStorage.setItem('two-by-two:run', '{not json');
    expect(save.loadRun(20)).toBeNull();
    localStorage.setItem('two-by-two:difficulty', 'nightmare');
    expect(save.loadDifficulty()).toBeNull();
  });

  it('migrating marks the save version and keeps everything already saved', () => {
    localStorage.setItem('two-by-two:levels', '{"highest":7}');
    save.migrate();
    expect(localStorage.getItem('two-by-two:save-version')).toBe(String(save.SAVE_VERSION));
    expect(localStorage.getItem('two-by-two:levels')).toBe('{"highest":7}');
  });

  it('a save code carries all progress to another browser', () => {
    localStorage.setItem('two-by-two:levels', '{"highest":12}');
    localStorage.setItem('two-by-two:revealed-questions', '["q1","q2"]');
    localStorage.setItem('two-by-two.audio', '{"music":false,"sfx":true}');
    localStorage.setItem('someone-else', 'untouched');
    save.saveRun({ run: { mode: 'expert', level: 11, lives: 2 } });
    const code = save.exportProgress();
    expect(code.startsWith('TWOBYTWO-SAVE-1:')).toBe(true);

    localStorage.clear();
    localStorage.setItem('two-by-two:levels', '{"highest":2}');
    localStorage.setItem('someone-else', 'untouched');
    expect(save.importProgress(`  ${code}\n`)).toEqual({ ok: true, count: 4 }); // levels, questions, sound, run
    expect(localStorage.getItem('two-by-two:levels')).toBe('{"highest":12}');
    expect(localStorage.getItem('two-by-two.audio')).toBe('{"music":false,"sfx":true}');
    expect(save.loadRun(20)?.run).toEqual({ mode: 'expert', level: 11, lives: 2 });
    expect(localStorage.getItem('someone-else')).toBe('untouched');
  });

  it('rejects text that is not a save code without touching progress', () => {
    localStorage.setItem('two-by-two:levels', '{"highest":4}');
    expect(save.importProgress('hello')).toMatchObject({ ok: false });
    expect(save.importProgress('TWOBYTWO-SAVE-1:@@@')).toMatchObject({ ok: false });
    expect(localStorage.getItem('two-by-two:levels')).toBe('{"highest":4}');
  });
});
