import { describe, expect, it } from 'vitest';
import { checkpointFor, checkpointsUpTo, loseLife, MODES, newRun, nextLevel } from '../run';

describe('run rules', () => {
  it('lives per difficulty', () => {
    expect([MODES.easy.lives, MODES.medium.lives, MODES.hard.lives]).toEqual([5, 5, 5]);
    expect(MODES.expert.lives).toBe(3);
    expect(MODES.scholar.lives).toBe(1);
  });

  it('predators take 10% / 20% less time per tile in Expert / Scholar, compared with the normal modes', () => {
    expect(MODES.hard.predatorTimeFactor).toBe(1);
    expect(MODES.expert.predatorTimeFactor).toBe(0.9);
    expect(MODES.scholar.predatorTimeFactor).toBe(0.8);
  });

  it('checkpoints: level 1 and every 5th level; Expert every 10th; Scholar none', () => {
    expect([1, 4, 5, 7, 10, 14, 15].map((n) => checkpointFor(n, 'easy'))).toEqual([1, 1, 5, 5, 10, 10, 15]);
    expect([1, 9, 10, 15].map((n) => checkpointFor(n, 'expert'))).toEqual([1, 1, 10, 10]);
    expect([1, 9, 15].map((n) => checkpointFor(n, 'scholar'))).toEqual([1, 1, 1]);
    expect(checkpointsUpTo(16, 'hard')).toEqual([1, 5, 10, 15]);
    expect(checkpointsUpTo(16, 'expert')).toEqual([1, 10]);
    expect(checkpointsUpTo(15, 'scholar')).toEqual([1]);
  });

  it('never makes the final level a preset checkpoint (v1.15)', () => {
    expect(checkpointsUpTo(20, 'easy')).toEqual([1, 5, 10, 15]);
    expect(checkpointsUpTo(20, 'expert')).toEqual([1, 10]);
    expect(checkpointFor(20, 'easy', 20)).toBe(15);
    expect(checkpointFor(20, 'expert', 20)).toBe(10);
    expect(checkpointFor(19, 'easy', 20)).toBe(15);
    expect(loseLife({ mode: 'expert', level: 20, lives: 1 }, 20).run.level).toBe(10);
    // Chosen custom checkpoints stay as chosen, the last level included.
    expect(checkpointsUpTo(20, { ...MODES.easy, checkpointLevels: [1, 20] })).toEqual([1, 20]);
  });

  it('losing a life retries the level until lives run out, then returns to the checkpoint with full lives', () => {
    let run = newRun('easy', 7);
    for (let i = 4; i >= 1; i--) {
      const r = loseLife(run);
      expect(r.outcome).toBe('retry');
      expect(r.run).toMatchObject({ level: 7, lives: i });
      run = r.run;
    }
    expect(loseLife(run)).toEqual({ outcome: 'checkpoint', run: { mode: 'easy', level: 5, lives: 5 } });
  });

  it('Scholar has one life and always goes back to level 1', () => {
    const r = loseLife(newRun('scholar', 1));
    expect(r.outcome).toBe('checkpoint');
    expect(loseLife({ mode: 'scholar', level: 13, lives: 1 }).run).toEqual({ mode: 'scholar', level: 1, lives: 1 });
  });

  it('Expert and Scholar runs always start at level 1; lives carry over between levels', () => {
    expect(newRun('expert', 9).level).toBe(1);
    expect(newRun('scholar', 4).level).toBe(1);
    expect(newRun('hard', 9).level).toBe(9);
    expect(nextLevel({ mode: 'expert', level: 3, lives: 2 })).toEqual({ mode: 'expert', level: 4, lives: 2 });
  });
});

describe('Custom runs (v1.4)', () => {
  it('lives are kept within 1–99', async () => {
    const { customRules, DEFAULT_CUSTOM } = await import('../run');
    expect(customRules({ ...DEFAULT_CUSTOM, lives: 0 }).lives).toBe(1);
    expect(customRules({ ...DEFAULT_CUSTOM, lives: 150 }).lives).toBe(99);
    expect(customRules({ ...DEFAULT_CUSTOM, lives: 42 }).lives).toBe(42);
  });

  it('checkpoint presets match the built-in modes, and custom levels always include level 1', async () => {
    const { customRules, DEFAULT_CUSTOM } = await import('../run');
    const r = (checkpoints: Parameters<typeof customRules>[0]['checkpoints']) => customRules({ ...DEFAULT_CUSTOM, checkpoints });
    expect(checkpointsUpTo(20, r({ kind: 'every5' }))).toEqual([1, 5, 10, 15]); // never the last level (v1.15)
    expect(checkpointsUpTo(20, r({ kind: 'every10' }))).toEqual([1, 10]);
    expect(checkpointsUpTo(20, r({ kind: 'none' }))).toEqual([1]);
    const picked = r({ kind: 'levels', levels: [7, 3, 12] });
    expect(checkpointsUpTo(20, picked)).toEqual([1, 3, 7, 12]);
    expect([2, 3, 6, 7, 11, 19].map((n) => checkpointFor(n, picked))).toEqual([1, 3, 3, 7, 7, 12]);
  });

  it('a Custom run keeps its own rules: lives, checkpoints, any starting level', async () => {
    const { customRules, DEFAULT_CUSTOM, runRules } = await import('../run');
    const rules = customRules({ lives: 2, checkpoints: { kind: 'levels', levels: [4] }, predatorTimeFactor: 1 });
    let run = newRun('custom', 6, rules);
    expect(run).toMatchObject({ level: 6, lives: 2 });
    run = loseLife(run).run;
    const r = loseLife(run);
    expect(r).toMatchObject({ outcome: 'checkpoint', run: { level: 4, lives: 2 } });
    expect(runRules(r.run)).toBe(rules);
    expect(DEFAULT_CUSTOM.lives).toBe(5);
  });
});

describe('Custom question pool (v1.4)', () => {
  it('is the union of presets and collections, each question once', async () => {
    const { customPool } = await import('../questions/customPool');
    const q = (id: string, difficulty: 'easy' | 'medium' | 'hard') => ({ id, difficulty, prompt: id, choices: ['a', 'b'], correctIndex: 0 });
    const bank = [q('e1', 'easy'), q('e2', 'easy'), q('m1', 'medium'), q('h1', 'hard'), q('h2', 'hard')];
    const pool = customPool(bank, ['easy'], [['h1', 'e1'], ['h1', 'm1']]);
    expect(pool.map((x) => x.id)).toEqual(['e1', 'e2', 'm1', 'h1']);
    expect(customPool(bank, [], [])).toEqual([]);
  });

  it('with anyDifficulty, gates draw from every question in the pool', async () => {
    const { selectQuestion } = await import('../questions/selectQuestion');
    const q = (id: string, difficulty: 'easy' | 'medium' | 'hard') => ({ id, difficulty, prompt: id, choices: ['a', 'b'], correctIndex: 0 });
    const bank = [q('h1', 'hard'), q('m1', 'medium')];
    const seen = new Set<string>();
    let rng = 1;
    let recent: string[] = [];
    for (let i = 0; i < 6; i++) {
      const r = selectQuestion(bank, 'easy', recent, rng, true)!;
      seen.add(r.question.id);
      recent = [...recent, r.question.id];
      rng = r.rngState;
    }
    expect([...seen].sort()).toEqual(['h1', 'm1']);
  });
});
