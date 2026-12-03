import { applyAction } from '../engine/applyAction';
import { createGame } from '../level/parseLevel';
import type { Direction, EngineContext, GameEvent, GameState, LevelData, Question } from '../types';

/**
 * Build a level from a picture. Lowercase letters are animals standing on floor:
 * l=lamb s=sheep z=zebra g=giraffe t=tiger (a predator ally). Ids are numbered per species: l1, l2, …
 * W is a stationary predator on floor (ids w1, w2, …).
 */
const LETTER_SPECIES: Record<string, string> = { l: 'lamb', s: 'sheep', z: 'zebra', g: 'giraffe', t: 'tiger' };

export function picture(map: string[], extra: Partial<LevelData> = {}): LevelData {
  const counts: Record<string, number> = {};
  const animals: { id: string; species: string }[] = [...(extra.animals ?? [])];
  const initialPieces: { animal: string; at: { x: number; y: number } }[] = [];
  const predators: { id: string; at: { x: number; y: number } }[] = [...(extra.predators ?? [])];
  let wolves = 0;
  const clean = map.map((row, y) =>
    [...row]
      .map((ch, x) => {
        if (ch === 'W') {
          predators.push({ id: `w${++wolves}`, at: { x, y } });
          return '.';
        }
        const species = LETTER_SPECIES[ch];
        if (!species) return ch;
        counts[ch] = (counts[ch] ?? 0) + 1;
        const id = `${ch}${counts[ch]}`;
        animals.push({ id, species });
        initialPieces.push({ animal: id, at: { x, y } });
        return '.';
      })
      .join(''),
  );
  return { id: 'test', name: 'test', ...extra, map: clean, animals, initialPieces, predators };
}

export const Q: Question[] = [
  { id: 'e1', difficulty: 'easy', prompt: 'e1?', choices: ['a', 'b'], correctIndex: 0 },
  { id: 'e2', difficulty: 'easy', prompt: 'e2?', choices: ['a', 'b'], correctIndex: 1 },
  { id: 'm1', difficulty: 'medium', prompt: 'm1?', choices: ['a', 'b'], correctIndex: 0 },
  { id: 'h1', difficulty: 'hard', prompt: 'h1?', choices: ['a', 'b', 'c'], correctIndex: 2 },
];

export const ctx: EngineContext = { questions: Q };

export function start(level: LevelData, seed = 1): GameState {
  return createGame(level, { difficulty: 'easy', seed }).state;
}

export function move(state: GameState, pieceId: string, dir: Direction, c: EngineContext = ctx) {
  return applyAction(state, { type: 'move', pieceId, dir }, c);
}

export function correctIndex(state: GameState, c: EngineContext = ctx): number {
  return c.questions.find((q) => q.id === state.pending!.questionId)!.correctIndex;
}

export function answerCorrectly(state: GameState, c: EngineContext = ctx) {
  return applyAction(state, { type: 'answer', choiceIndex: correctIndex(state, c) }, c);
}

export function answerWrongly(state: GameState, c: EngineContext = ctx) {
  const q = c.questions.find((x) => x.id === state.pending!.questionId)!;
  return applyAction(state, { type: 'answer', choiceIndex: (q.correctIndex + 1) % q.choices.length }, c);
}

const LETTER_DIR: Record<string, Direction> = { U: 'up', D: 'down', L: 'left', R: 'right' };

/**
 * Plays a scripted solution. Each step is [animalId, "RRDL…"]; the piece moved is
 * p-<animalId>. "T" is a predator tick instead of a move. Gate questions are
 * answered correctly. Throws on any blocked move or if the level is lost.
 */
export function playScript(
  state: GameState,
  script: readonly (readonly [string, string])[],
  c: EngineContext = ctx,
): { state: GameState; events: GameEvent[] } {
  let s = state;
  const events: GameEvent[] = [];
  for (const [animal, moves] of script) {
    for (const letter of moves) {
      if (letter === 'P') {
        // One push in a power struggle (tap or ←/→).
        const p = applyAction(s, { type: 'push' }, c);
        events.push(...p.events);
        s = p.state;
        continue;
      }
      if (letter === 'T') {
        const t = applyAction(s, { type: 'tick' }, c);
        events.push(...t.events);
        s = t.state;
        if (s.status === 'lost') throw new Error(`lost on tick: ${JSON.stringify(t.events)}`);
        continue;
      }
      const pieceId = `p-${animal}`;
      let r = applyAction(s, { type: 'move', pieceId, dir: LETTER_DIR[letter]! }, c);
      while (r.state.pending) {
        events.push(...r.events);
        r = answerCorrectly(r.state, c);
      }
      const blocked = r.events.find((e) => e.type === 'blocked');
      if (blocked) throw new Error(`${pieceId} ${letter} blocked: ${JSON.stringify(blocked)}`);
      events.push(...r.events);
      s = r.state;
      if (s.status === 'lost') throw new Error(`${pieceId} ${letter} was eaten`);
    }
  }
  return { state: s, events };
}
