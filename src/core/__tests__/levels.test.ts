import { describe, expect, it } from 'vitest';
import { LEVELS, QUESTIONS } from '../../data';
import { hasSpecies } from '../../data/species';
import { applyAction } from '../engine/applyAction';
import { createGame, LevelParseError, parseBoard } from '../level/parseLevel';
import { validateLevel, validateQuestions } from '../level/validateLevel';
import type { EngineContext, LevelData } from '../types';
import { playScript, picture } from './helpers';
import { ALT_SOLUTIONS, SOLUTIONS } from './solutions';

const realCtx: EngineContext = { questions: QUESTIONS };

describe('shipped content', () => {
  it('has levels in the intended order', () =>
    expect(LEVELS.map((l) => l.id)).toEqual([
      'arrivals',
      'the-gate',
      'heart',
      'ararat',
      'letter-a',
      'wolf-crossing',
      'gatefield',
      'narrow-way',
      'two-roads',
      'bramble-patch',
      'wolf-fence',
      'the-hunter',
      'ark-ahoy',
      'forty-days',
      'thorn-maze',
      'the-raven',
      'lions-den',
      'sleeping-wolves',
      'countdown',
      'door-in-the-side',
    ]));

  it('The Gatefield: a square of IN gates and stationary wolves; one pair starting far apart, two more pairs (v1.33)', () => {
    const level = LEVELS.find((l) => l.id === 'gatefield')!;
    expect(level.map.length).toBe(level.map[0]!.length); // square
    expect(level.gates!.length).toBeGreaterThanOrEqual(10);
    expect(level.gates!.every((g) => g.check === 'enter')).toBe(true);
    expect(level.predators!.length).toBeGreaterThanOrEqual(6);
    expect(level.predators!.every((p) => !p.route)).toBe(true);
    expect(level.animals).toHaveLength(6);

    // Walking distance to the ark (gates passable, wolves not).
    const wolves = new Set(level.predators!.map((p) => `${p.at.x},${p.at.y}`));
    const ark = { x: 9, y: 9 };
    expect(level.map[ark.y]![ark.x]).toBe('B');
    const dist = new Map<string, number>([[`${ark.x},${ark.y}`, 0]]);
    const queue = [ark];
    while (queue.length) {
      const c = queue.shift()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const n = { x: c.x + dx, y: c.y + dy };
        const k = `${n.x},${n.y}`;
        if (dist.has(k) || wolves.has(k) || level.map[n.y]?.[n.x] === '#') continue;
        dist.set(k, dist.get(`${c.x},${c.y}`)! + 1);
        queue.push(n);
      }
    }
    const [a, b] = level.initialPieces!.filter((p) => p.animal.startsWith('kangaroo')).map((p) => dist.get(`${p.at.x},${p.at.y}`)!);
    const farthest = Math.max(...dist.values());
    expect(a).toBe(farthest); // one starts as far from the ark as it is possible to be
    expect(b! * 2).toBeGreaterThanOrEqual(farthest); // the other is no closer than halfway
  });

  it('The Narrow Way: one column, one gate between the deer and the ark, a wolf coming from the top', () => {
    const level = LEVELS.find((l) => l.id === 'narrow-way')!;
    expect(level.map.every((row) => row.length === 3)).toBe(true);
    expect(level.map.filter((r) => r[1] === 'G')).toHaveLength(1);
    const gateY = level.map.findIndex((r) => r[1] === 'G');
    const arkY = level.map.findIndex((r) => r[1] === 'B');
    const starts = level.initialPieces!.map((p) => p.at.y);
    expect(starts.every((y) => y < gateY)).toBe(true);
    expect(arkY).toBeGreaterThan(gateY);
    const wolf = level.predators![0]!;
    expect(wolf.at.y).toBe(1);
    expect(wolf.route!.some((c) => c.y === gateY)).toBe(true); // it walks through the gate
    expect(level.patrolDuringQuestions).toBe(true);
  });

  it('The Narrow Way: dawdling at the gate gets the deer caught', () => {
    const level = LEVELS.find((l) => l.id === 'narrow-way')!;
    let s = createGame(level, { difficulty: 'easy', seed: 1 }).state;
    s = playScript(s, [['deer1', 'DD'], ['deer1', 'DD']], realCtx).state; // pair waits at y11
    s = applyAction(s, { type: 'move', pieceId: 'p-deer1', dir: 'down' }, realCtx).state; // question
    expect(s.pending).not.toBeNull();
    for (let i = 0; i < 9; i++) s = applyAction(s, { type: 'tick' }, realCtx).state;
    expect(s.status).toBe('playing'); // wolf at y10, right above
    const r = applyAction(s, { type: 'tick' }, realCtx);
    expect(r.state.status).toBe('lost');
  });

  it('A is for Ark has a stationary wolf at E6 (column 5, row 6)', () => {
    const level = LEVELS.find((l) => l.id === 'letter-a')!;
    expect(level.predators).toEqual([{ id: 'wolf', at: { x: 4, y: 5 } }]);
  });

  it('Wolf Crossing loses if the pair steps into the crossing as the wolf arrives', () => {
    const level = LEVELS.find((l) => l.id === 'wolf-crossing')!;
    let s = createGame(level, { difficulty: 'easy', seed: 1 }).state;
    s = playScript(s, [['horse1', 'RRRR'], ['horse2', 'LLLLDDD'], ['horse2', 'T']], realCtx).state; // wolf at x=4
    expect(() => playScript(s, [['horse2', 'DT']], realCtx)).toThrow(/lost on tick/);
  });

  it.each(LEVELS.map((l) => [l.id, l] as const))('level %s passes validation', (_id, level) => {
    const { errors } = validateLevel(level, QUESTIONS);
    expect(errors).toEqual([]);
  });

  it('every species used in a level has solo and pair icons', () => {
    for (const l of LEVELS) for (const a of l.animals) expect(hasSpecies(a.species), `${l.id}: ${a.species}`).toBe(true);
  });

  it('question bank has no repeated prompts, and every Genesis question cites its verse', () => {
    const prompts = QUESTIONS.map((q) => q.prompt.toLowerCase());
    expect(new Set(prompts).size).toBe(prompts.length);
    for (const q of QUESTIONS.filter((x) => /^(gen|g11)-/.test(x.id))) {
      expect(q.source, q.id).toMatch(/^Genesis \d/);
      expect(q.choices, q.id).toHaveLength(4);
    }
  });

  it('question bank is valid and covers every difficulty', () => {
    expect(validateQuestions(QUESTIONS)).toEqual([]);
    for (const d of ['easy', 'medium', 'hard']) expect(QUESTIONS.some((q) => q.difficulty === d)).toBe(true);
  });
});


describe('shipped levels are solvable', () => {
  it('every level has a scripted solution', () => {
    for (const l of LEVELS) expect(SOLUTIONS[l.id], `missing solution for ${l.id}`).toBeDefined();
  });

  it.each(LEVELS.map((l) => [l.id, l] as const))('%s can be won', (id, level) => {
    for (const difficulty of ['easy', 'medium', 'hard'] as const) {
      const start = createGame(level, { difficulty, seed: 123 }).state;
      const { state } = playScript(start, SOLUTIONS[id]!, realCtx);
      expect(state.status).toBe('won');
    }
  });
});

/** Two Roads with just the goats (v1.33 added dogs to the hall). */
function goatsOnly(level: LevelData): LevelData {
  return {
    ...level,
    animals: level.animals.filter((a) => a.id.startsWith('goat')),
    initialPieces: level.initialPieces?.filter((p) => p.animal.startsWith('goat')),
  };
}

describe('alternative roads', () => {
  it.skipIf(Object.keys(ALT_SOLUTIONS).length === 0).each(Object.keys(ALT_SOLUTIONS))('%s: the other road also wins', (id) => {
    const level = LEVELS.find((l) => l.id === id)!;
    const start = createGame(level, { difficulty: 'easy', seed: 7 }).state;
    expect(playScript(start, ALT_SOLUTIONS[id]!, realCtx).state.status).toBe('won');
  });

  it('Two Roads: without the shield the guard wolf blocks the left road', () => {
    const level = LEVELS.find((l) => l.id === 'two-roads')!;
    const noShield = { ...goatsOnly(level), shields: [] };
    let s = createGame(noShield, { difficulty: 'easy', seed: 7 }).state;
    s = playScript(s, [['goat1', 'RRRR'], ['goat2', 'LLLL'], ['goat2', 'DDLLLLDDDD']], realCtx).state;
    const r = applyAction(s, { type: 'move', pieceId: 'p-goat2', dir: 'down' }, realCtx);
    expect(r.state.status).toBe('lost');
  });

  it('Two Roads: the shield runs out after 8 seconds', () => {
    const level = goatsOnly(LEVELS.find((l) => l.id === 'two-roads')!);
    let s = createGame(level, { difficulty: 'easy', seed: 7 }).state;
    s = playScript(s, [['goat1', 'RRRR'], ['goat2', 'LLLL'], ['goat2', 'DDLLLLDD']], realCtx).state;
    s = applyAction(s, { type: 'elapse', ms: 8000 }, realCtx).state;
    s = playScript(s, [['goat2', 'DD']], realCtx).state;
    expect(applyAction(s, { type: 'move', pieceId: 'p-goat2', dir: 'down' }, realCtx).state.status).toBe('lost');
  });

  it('Countdown: waiting too long at the second gate costs the shield, then the pair', () => {
    const level = LEVELS.find((l) => l.id === 'countdown')!;
    let s = createGame(level, { difficulty: 'easy', seed: 7 }).state;
    s = playScript(s, [['rhinoceros1', 'DDDD']], realCtx).state; // through gate 1, shield picked up at y10
    s = applyAction(s, { type: 'move', pieceId: 'p-rhinoceros1', dir: 'down' }, realCtx).state; // question 2
    const tick = () => (s = applyAction(s, { type: 'tick' }, realCtx).state);
    for (let i = 0; i < 9; i++) tick(); // wolf walks y1 → y10: shield blocks
    expect(s.status).toBe('playing');
    expect(s.pieces['p-rhinoceros1']!.shieldMs).toBeUndefined();
    tick(); // wolf moves on to y11 (the gate)
    tick(); // turns at y12 … still playing until it comes back
    for (let i = 0; i < 3 && s.status === 'playing'; i++) tick();
    expect(s.status).toBe('lost');
  });
});

describe('level layouts', () => {
  it('Bramble Patch: the two gaps in the thorn hedge (C6, G6) are question gates', () => {
    const level = LEVELS.find((l) => l.id === 'bramble-patch')!;
    expect(level.map[5]).toBe('#TG###GT#'); // v1.35: walls where the middle thorns were
    expect(level.gates!.map((g) => [g.at.x, g.at.y])).toEqual([[2, 5], [6, 5], [4, 6]]); // + E7 above the ark (v1.1)
  });

  it('Thorn Maze: the hunter at D4 wakes when an animal comes in through the top thorns', () => {
    const level = LEVELS.find((l) => l.id === 'thorn-maze')!;
    const hunter = level.predators!.find((p) => p.id === 'hunter')!;
    expect(hunter.at).toEqual({ x: 3, y: 3 });
    let s = createGame(level, { difficulty: 'easy', seed: 7 }).state;
    s = playScript(s, [['hippopotamus1', 'D'], ['hippopotamus2', 'D'], ['hippopotamus2', 'DDDDD']], realCtx).state;
    expect(s.pieces['p-hippopotamus2']!.pos).toEqual({ x: 5, y: 2 }); // still in the thorns: not seen
    expect(s.predators[hunter.id]!.pursuing).toBe(false);
    s = playScript(s, [['hippopotamus2', 'D']], realCtx).state; // into row 4, in the hunter's line
    expect(s.predators[hunter.id]!.pursuing).toBe(true);
  });
});

describe('gates added in v1.0', () => {
  const gateCells = (id: string) => LEVELS.find((l) => l.id === id)!.gates!.map((g) => `${g.at.x},${g.at.y}`);
  it('A is for Ark: gates at C7 and G7 (and D4, F4 from v1.1)', () => expect(gateCells('letter-a')).toEqual(['2,6', '6,6', '3,3', '5,3']));
  it('All Aboard the Ark: a gate before each of the last two thorns and in the bottom-right corner', () => {
    // v1.33 adds a gate, a thorn and a gate further up the west road (B7, B8, B9).
    expect(gateCells('ark-ahoy')).toEqual(['4,4', '6,4', '1,10', '3,10', '9,10', '1,6', '1,8']);
    expect(LEVELS.find((l) => l.id === 'ark-ahoy')!.map[7]![1]).toBe('T');
    const row = LEVELS.find((l) => l.id === 'ark-ahoy')!.map[10]!;
    expect(row).toBe('#GTGTB...G#'); // gate, thorn, gate, thorn, ark … corner gate
  });
  it('Sleeping Wolves: a gate in each corner, and F3 and F9 (v1.2)', () =>
    expect(gateCells('sleeping-wolves')).toEqual(['1,1', '9,1', '1,9', '9,9', '5,2', '5,8']));
});

/** Fewest question gates any route from `from` to the ark must enter (0-1 search over the map). */
function minGatesToArk(level: { map: readonly string[] }, from: { x: number; y: number }): number {
  const H = level.map.length;
  const best = new Map<string, number>([[`${from.x},${from.y}`, 0]]);
  const queue: [number, number, number][] = [[from.x, from.y, 0]];
  while (queue.length) {
    const [x, y, g] = queue.shift()!;
    if (level.map[y]![x] === 'B') return g;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (ny < 0 || ny >= H) continue;
      const ch = level.map[ny]![nx];
      if (!ch || ch === '#' || ch === ' ') continue;
      const ng = g + (ch === 'G' ? 1 : 0);
      const k = `${nx},${ny}`;
      if ((best.get(k) ?? Infinity) <= ng) continue;
      best.set(k, ng);
      if (ch === 'G') queue.push([nx, ny, ng]);
      else queue.unshift([nx, ny, ng]);
    }
  }
  return Infinity;
}

describe('level changes in v1.3', () => {
  const lv = (id: string) => LEVELS.find((l) => l.id === id)!;
  const gateCells = (id: string) => lv(id).gates!.map((g) => `${g.at.x},${g.at.y}`).sort();

  it('Bramble Patch (v1.33): thorns along the wolf row, and every way to the ark goes through the middle gate', () => {
    const l = lv('bramble-patch');
    expect(l.map[4]).toBe('#TTTTTTT#');
    expect(l.map[5]).toBe('#TG###GT#'); // v1.35: walls above the middle gate
    // v1.51: a second wolf walks the same row as a mirror image of the first.
    const [w, m] = l.predators!;
    expect(m!.route).toEqual([...w!.route!].reverse());
    // Flood from the arrival point with the middle gate (E7) shut: the ark can't be reached.
    const seen = new Set<string>(['4,0']);
    const queue = [{ x: 4, y: 0 }];
    while (queue.length) {
      const c = queue.shift()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const n = { x: c.x + dx, y: c.y + dy };
        const ch = l.map[n.y]?.[n.x];
        if (!ch || ch === '#' || (n.x === 4 && n.y === 6) || seen.has(`${n.x},${n.y}`)) continue;
        seen.add(`${n.x},${n.y}`);
        queue.push(n);
      }
    }
    expect(seen.has('4,7')).toBe(false);
  });

  it('The Wolf Fence: ark moved down a row behind a gate; spawn gates at B2/H2; middle-row gates gone', () => {
    const l = lv('wolf-fence');
    expect(l.map[6]).toBe('#...G...#');
    expect(l.map[7]).toBe('####B####');
    expect(gateCells('wolf-fence')).toEqual(['1,1', '4,4', '4,6', '7,1']);
  });

  it('The Hunter: every route from either bear crosses at least 3 question gates', () => {
    const l = lv('the-hunter');
    for (const ip of l.initialPieces!.filter((p) => p.animal.startsWith('bear'))) expect(minGatesToArk(l, ip.at), ip.animal).toBeGreaterThanOrEqual(3);
    expect(l.map[1]![5]).toBe('#'); // v1.33: the bears can't meet in the top row
    expect(l.predators!.some((p) => p.pursue)).toBe(true);
  });

  it("The Lions' Den: two gaps between the wolf rows, both question gates; a monkey that lingers in a wolf's row is caught, a lion wrestles", () => {
    const l = lv('lions-den');
    expect(l.map[6]).toBe('###G###G###');
    let s = createGame(l, { difficulty: 'easy', seed: 7 }).state;
    s = playScript(s, SOLUTIONS['lions-den']!.slice(0, 4), realCtx).state;
    expect(() => playScript(s, [['monkey2', 'RRDDDDLL' + 'T'.repeat(16)]], realCtx)).toThrow(/eaten|lost/);
    const lion = playScript(s, [['lion2', 'LLDDDDRR' + 'T'.repeat(16)]], realCtx).state;
    expect(lion.fight?.pieceId).toBe('p-lion2');
  });

  it('Sleeping Wolves: the east wolf starts at J8 and the wall at I4 is gone', () => {
    const l = lv('sleeping-wolves');
    expect(l.predators!.find((p) => p.id === 'east')!.at).toEqual({ x: 9, y: 7 });
    expect(l.map[3]![8]).toBe('.');
  });

  it('The Door in the Side: the ark sits mid-plain with one door, on its south side', () => {
    const l = lv('door-in-the-side');
    const y = l.map.findIndex((r) => r.includes('B'));
    const x = l.map[y]!.indexOf('B');
    const open = [[0, -1], [0, 1], [-1, 0], [1, 0]].filter(([dx, dy]) => l.map[y + dy!]![x + dx!] !== '#');
    expect(open).toEqual([[0, 1]]);
    expect(l.map[y + 1]![x]).toBe('G');
  });

  it('The Door in the Side: a raven left on the doorstep is caught by the ring wolf', () => {
    const s = createGame(lv('door-in-the-side'), { difficulty: 'easy', seed: 7 }).state;
    expect(() => playScript(s, [['tiger1', 'D' + 'T'.repeat(12)]], realCtx)).toThrow(/lost/);
  });
});

describe('gates added in v1.2', () => {
  const gateCells = (id: string) => LEVELS.find((l) => l.id === id)!.gates!.map((g) => `${g.at.x},${g.at.y}`);
  it('Thorn Maze: H2 on the top road; E8 and H8 in the inner ring (v1.3)', () =>
    expect(gateCells('thorn-maze')).toEqual(expect.arrayContaining(['7,1', '4,7', '7,7'])));
});

describe('gates added in v1.1', () => {
  it('the game averages close to 4 gates per level', () => {
    const total = LEVELS.reduce((n, l) => n + (l.gates?.length ?? 0), 0);
    expect(total / LEVELS.length).toBeGreaterThanOrEqual(3.8);
  });
  it('gates never sit next to each other on a straight path (no back-to-back questions)', () => {
    for (const l of LEVELS) {
      if (l.id === 'gatefield') continue; // a field of gates by design
      const at = new Set((l.gates ?? []).map((g) => `${g.at.x},${g.at.y}`));
      for (const g of l.gates ?? [])
        for (const [dx, dy] of [[1, 0], [0, 1]] as const)
          expect(at.has(`${g.at.x + dx},${g.at.y + dy}`), `${l.id} ${g.id}`).toBe(false);
    }
  });
});

describe('levels 16–20', () => {
  const start = (id: string) => createGame(LEVELS.find((l) => l.id === id)!, { difficulty: 'easy', seed: 7 }).state;

  it('The Raven: the raven is a decoy; its gates are IN gates (v1.2)', () => {
    const level = LEVELS.find((l) => l.id === 'the-raven')!;
    expect(level.requiredSpecies).toEqual(['eagle', 'cow']);
    expect(level.gates!.every((g) => g.check === 'enter')).toBe(true);
    const s = playScript(start('the-raven'), SOLUTIONS['the-raven']!, realCtx).state;
    expect(s.status).toBe('won');
    expect(Object.values(s.pieces).map((p) => p.members[0])).toEqual(['raven1']); // still on the board
  });


  it('Sleeping Wolves: the quick middle road wakes a wolf; the west road does not', () => {
    let s = playScript(start('sleeping-wolves'), [['zebra1', 'DDDDD']], realCtx).state; // (5,5): in the middle wolf's row
    expect(s.predators['middle']!.pursuing).toBe(true);
    // The zebras by the west road (thorn and corner gates) never wake anyone.
    const west: [string, string][] = [['zebra1', 'DLL'], ['giraffe1', 'DRR'], ['zebra2', 'DLL'], ['zebra2', 'LLDTDDDTDDDTDDDTDDTRRRR']];
    s = playScript(start('sleeping-wolves'), west, realCtx).state;
    expect(s.animalStatus['zebra1']).toBe('boarded');
    expect(Object.values(s.predators).some((p) => p.pursuing)).toBe(false);
  });

  it('Forty Days and Nights: the wolf walks through both gates and keeps moving during questions', () => {
    const level = LEVELS.find((l) => l.id === 'forty-days')!;
    expect(level.patrolDuringQuestions).toBe(true);
    const route = level.predators![0]!.route!.map((c) => `${c.x},${c.y}`);
    const middle = level.gates!.filter((g) => g.at.x === 4);
    expect(middle).toHaveLength(2);
    for (const g of middle) expect(route).toContain(`${g.at.x},${g.at.y}`);
  });

});

describe('level parser', () => {
  it('pads ragged rows with void', () => {
    const b = parseBoard(picture(['..', '.', 'B..']));
    expect(b.width).toBe(3);
    expect(b.cells[1 * 3 + 2]).toEqual({ kind: 'void' });
  });

  it('rejects unknown characters', () => {
    expect(() => parseBoard(picture(['.X.']))).toThrow(LevelParseError);
  });

  it('rejects a gate character without a definition', () => {
    expect(() => parseBoard(picture(['.G.']))).toThrow(/no definition/);
  });
});

describe('level validator', () => {
  const base = (over: Partial<LevelData>): LevelData => ({ ...picture(['ll.', '..B']), ...over });

  it('accepts a minimal valid level', () => {
    expect(validateLevel(base({})).errors).toEqual([]);
  });

  it('reports a definition that is not on its character', () => {
    const lvl = base({ gates: [{ id: 'g', at: { x: 0, y: 1 }, check: 'enter' }] });
    expect(validateLevel(lvl).errors.join()).toMatch(/not on a "G"/);
  });

  it('reports an odd number of a required species', () => {
    expect(validateLevel(picture(['lll', '..B'])).errors.join()).toMatch(/odd count/);
  });

  it('allows an odd decoy when it is not required', () => {
    expect(validateLevel(picture(['lls', '..B'], { requiredSpecies: ['lamb'] })).errors).toEqual([]);
  });

  it('reports duplicate and unplaced animals', () => {
    const lvl = base({ animals: [...base({}).animals, { id: 'l1', species: 'lamb' }, { id: 'x', species: 'lamb' }] });
    const errs = validateLevel(lvl).errors.join();
    expect(errs).toMatch(/duplicate animal id "l1"/);
    expect(errs).toMatch(/"x" is never placed/);
  });

  it('reports animals that cannot reach any boarding cell', () => {
    expect(validateLevel(picture(['ll#.', '..#B'])).errors.join()).toMatch(/cannot reach/);
  });

  it('reports a level with no boarding cell', () => {
    expect(validateLevel(picture(['ll.'])).errors.join()).toMatch(/no boarding cell/);
  });

  it('reports animals starting on walls or on the same cell', () => {
    const lvl = base({ initialPieces: [{ animal: 'l1', at: { x: 0, y: 0 } }, { animal: 'l2', at: { x: 0, y: 0 } }] });
    expect(validateLevel(lvl).errors.join()).toMatch(/two animals start at 0,0/);
  });

  it('reports boards larger than the phone-friendly maximum', () => {
    const wide = picture(['ll' + '.'.repeat(20), 'B']);
    expect(validateLevel(wide).errors.join()).toMatch(/exceeds max/);
  });
});
