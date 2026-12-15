/**
 * Expert-difficulty player simulator (v1.7).
 *
 * Plays whole Expert runs (level 1 to 20, 3 lives, checkpoints at 1 and 10,
 * wolves 10% quicker, hard questions) through the real game engine, with a
 * simulated player who follows each level's known winning route and answers each
 * gate question correctly with a fixed probability.
 *
 *   npm run simulate                      (1000 runs per skill level)
 *   npm run simulate -- --runs 200 --out sim.json
 *
 * What the model covers, and what it doesn't:
 * - Movement is perfect: the player knows the route. Only answering is uncertain.
 * - In most levels the wolves freeze while a question (or the wrong-answer card) is
 *   open, so a wrong answer costs time only. In levels where wolves keep walking
 *   during questions (8, 14, 19 since v1.33) every second spent answering gives the wolf a
 *   step, so slow or wrong answers can get an animal caught.
 * - In those levels the player uses the hurry warning: before each move (and before
 *   asking again after a wrong answer) they judge whether carrying on to the next
 *   gate and answering at their usual pace, plus a margin, would get them through.
 *   If not, they hold back for the shortest wait that would (up to 40 wolf steps),
 *   provided waiting where they are is itself safe; if no wait helps (say, in a
 *   corridor the wolf walks) they go at once and hope to answer in time. Once
 *   timing has drifted from the route, they also avoid stepping where the next
 *   wolf step lands. Answers aren't abandoned with "Not now" once started.
 * - Time: 0.35 s per move, a wolf step every (level speed × 0.9), answer times per
 *   skill (below), 1.5 s to tap "Correct!", 3 s to read a wrong-answer card, 4 s
 *   per level start and 3 s after being caught.
 * - A run that hasn't finished after 4 hours or 400 level attempts is a DNF.
 */
import { applyAction } from '../src/core/engine/applyAction';
import { createGame } from '../src/core/level/parseLevel';
import { loseLife, MODES, newRun, nextLevel, STRUGGLE_MS } from '../src/core';
import type { Direction, GameState, LevelData } from '../src/core/types';
import { LEVELS, QUESTIONS } from '../src/data';
import { SOLUTIONS } from '../src/core/__tests__/solutions';

export interface Skill {
  readonly name: string;
  /** Chance of answering a gate question correctly, each try. */
  readonly accuracy: number;
  /** Seconds to read and answer one question (mean and spread). */
  readonly answerMean: number;
  readonly answerSpread: number;
  /** Chance of winning a power struggle (lions and tigers), if one happens. */
  readonly pushWin: number;
}

export const SKILLS: readonly Skill[] = [
  { name: 'Novice', accuracy: 0.33, answerMean: 10, answerSpread: 3, pushWin: 0.6 },
  { name: 'Intermediate', accuracy: 0.5, answerMean: 8, answerSpread: 2.5, pushWin: 0.75 },
  { name: 'Advanced', accuracy: 0.8, answerMean: 6, answerSpread: 2, pushWin: 0.9 },
  { name: 'Pro', accuracy: 0.95, answerMean: 4.5, answerSpread: 1.5, pushWin: 0.98 },
];

const MOVE_S = 0.35;
const CORRECT_CARD_S = 1.5;
const REVIEW_CARD_S = 3;
const LEVEL_START_S = 4;
const CAUGHT_S = 3;
const MAX_WAITS = 40;
const MAX_RUN_S = 8 * 3600;
const MAX_ATTEMPTS = 3000;
const RULES = MODES.expert;
const CTX = { questions: QUESTIONS };
const DIRS: Record<string, Direction> = { U: 'up', D: 'down', L: 'left', R: 'right' };

/** Small seeded random number generator (mulberry32), so results can be repeated. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface GateTry {
  readonly level: number;
  readonly gate: string;
  readonly question: string;
  readonly correct: boolean;
}

interface Attempt {
  readonly outcome: 'won' | 'lost' | 'stuck';
  readonly seconds: number;
  readonly tries: GateTry[];
  /** Where the life was lost: the gate being answered, a power struggle, or out on the board. */
  readonly lostAt?: string;
}

function attemptLevel(levelNo: number, level: LevelData, skill: Skill, rand: () => number): Attempt {
  const tickS = ((level.patrolIntervalMs ?? 900) * RULES.predatorTimeFactor) / 1000;
  const wolvesWalkDuringQuestions = !!level.patrolDuringQuestions;
  let s: GameState = createGame(level, { difficulty: 'hard', seed: Math.floor(rand() * 2 ** 31) }).state;
  const tries: GateTry[] = [];
  let moves = 0;
  let ticks = 0;
  let cardS = 0; // time spent on question cards
  let carry = 0; // seconds banked towards the next wolf step while a card is open
  let desynced = false; // the route's timing no longer matches the wolves
  let lostAt: string | undefined;

  const answerTime = () => Math.max(2, skill.answerMean + (rand() + rand() + rand() - 1.5) * skill.answerSpread);
  /** One wolf step; shield timers run down by the same amount of time. */
  const tick = (st: GameState) =>
    applyAction(applyAction(st, { type: 'tick' }, CTX).state, { type: 'elapse', ms: tickS * 1000 }, CTX).state;
  const TRACE = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.SIM_TRACE === level.id;
  const trace = (msg: string, st: GameState) => {
    if (!TRACE) return;
    const wolves = Object.values(st.predators).map((p) => `${p.id}@${p.pos.x},${p.pos.y}`).join(' ');
    const pcs = Object.values(st.pieces).map((p) => `${p.id}@${p.pos.x},${p.pos.y}${p.shieldMs ? '$' : ''}`).join(' ');
    console.log(`  ${msg.padEnd(28)} | ${pcs} | ${wolves} | ${st.status}${st.pending ? ' Q' : ''}`);
  };
  const seconds = () => Math.max(moves * MOVE_S, ticks * tickS) + cardS;
  /** Time passes while a card is open; in some levels the wolves keep walking. */
  const passTime = (st: GameState, sec: number): GameState => {
    cardS += sec;
    if (!wolvesWalkDuringQuestions) return st;
    carry += sec;
    while (carry >= tickS && st.status === 'playing') {
      carry -= tickS;
      st = tick(st);
      ticks++;
      desynced = true;
    }
    return st;
  };
  const resolveFight = (st: GameState): GameState => {
    if (!st.fight) return st;
    cardS += STRUGGLE_MS / 1000;
    if (rand() < skill.pushWin) {
      for (let i = 0; i < st.fight.needed && st.fight; i++) st = applyAction(st, { type: 'push' }, CTX).state;
      return st;
    }
    lostAt = 'power struggle';
    return applyAction(st, { type: 'elapse', ms: STRUGGLE_MS }, CTX).state;
  };
  const end = (outcome: Attempt['outcome']): Attempt => ({ outcome, seconds: seconds(), tries, lostAt });
  /** Seconds the player plans on for one answer: their usual pace plus a margin. */
  const plannedAnswerS = skill.answerMean + skill.answerSpread;
  /**
   * Play the route on from `st` through this animal's next gate, answering at the
   * planned pace while the wolves walk, and check the animal comes through: not
   * caught, and not caught on the next wolf step either. (What a player judges
   * from the hurry warning.) No gate ahead, or nothing to judge: true.
   */
  const survivesNextGate = (st: GameState, animal: string, rest: string): boolean => {
    let t = st;
    const id = `p-${animal}`;
    for (const l of rest) {
      if (l === 'P') continue;
      if (l === 'T') {
        t = tick(t);
        if (t.status === 'lost') return false;
        continue;
      }
      const r = applyAction(t, { type: 'move', pieceId: id, dir: DIRS[l]! }, CTX);
      if (r.events.some((e) => e.type === 'blocked')) return true;
      if (r.state.status === 'lost') return false;
      if (!r.state.pieces[id]) return true; // boarded
      t = r.state;
      if (!t.pending) continue;
      while (t.pending && t.status === 'playing') {
        for (let c = tickS; c <= plannedAnswerS; c += tickS) {
          t = tick(t);
          if (t.status === 'lost') return false;
        }
        const q = QUESTIONS.find((x) => x.id === t.pending!.questionId)!;
        t = applyAction(t, { type: 'answer', choiceIndex: q.correctIndex }, CTX).state;
      }
      return t.status !== 'lost' && tick(t).status !== 'lost';
    }
    return true;
  };
  /**
   * In levels where wolves walk during questions: if going on now wouldn't get
   * through the next gate safely, hold back for the shortest wait (that is itself
   * survivable) after which it would. If no wait helps, go now and hope.
   */
  const holdBackIfBetter = (animal: string, rest: string): void => {
    if (!wolvesWalkDuringQuestions || survivesNextGate(s, animal, rest)) return;
    let t = s;
    for (let k = 1; k <= MAX_WAITS; k++) {
      t = tick(t);
      if (t.status !== 'playing' || t.fight) return; // waiting here gets caught: go now
      if (survivesNextGate(t, animal, rest)) {
        s = t;
        ticks += k;
        desynced = true;
        return;
      }
    }
  };

  for (const [animal, letters] of SOLUTIONS[level.id]!) {
    for (let li = 0; li < letters.length; li++) {
      const letter = letters[li]!;
      if (letter === 'P') continue; // struggles are resolved by skill, below
      if (letter !== 'T') holdBackIfBetter(animal, letters.slice(li));
      if (letter === 'T' && wolvesWalkDuringQuestions && desynced) continue; // wolves now run on the clock (below)
      if (letter === 'T') {
        s = resolveFight(tick(s));
        ticks++;
        if (s.status === 'lost') return end('lost');
        continue;
      }
      const move = { type: 'move' as const, pieceId: `p-${animal}`, dir: DIRS[letter]! };
      for (let waits = 0; ; waits++) {
        if (!s.pieces[move.pieceId]) break; // already boarded (a merge changed who moves)
        const r = applyAction(s, move, CTX);
        const blocked = r.events.some((e) => e.type === 'blocked');
        if (blocked && waits < MAX_WAITS) {
          // Something is in the way: wait a wolf step and try again.
          const w = tick(s);
          if (w.status !== 'lost') {
            s = resolveFight(w);
            ticks++;
            if (s.status === 'lost') return end('lost');
            continue;
          }
        }
        if (!blocked && waits === 0 && desynced && !r.state.pending) {
          // Timing has drifted from the route: don't step where the next wolf step lands.
          const risky = (rs: GameState) => rs.status === 'lost' || tick(rs).status === 'lost';
          if (risky(r.state)) {
            let t = s;
            for (let w = 1; w <= MAX_WAITS; w++) {
              t = tick(t);
              if (t.status !== 'playing' || t.fight) break;
              const tr = applyAction(t, move, CTX);
              if (!tr.events.some((e) => e.type === 'blocked') && !risky(tr.state)) {
                s = t;
                ticks += w;
                break;
              }
            }
            if (s === t) continue; // waited: try the move from the new moment
          }
        }
        if (blocked) return end('stuck');
        moves++;
        s = r.state;
        if (wolvesWalkDuringQuestions && desynced && !s.pending) {
          // Off the script's timing: wolves step on the clock, one every tickS of moving.
          carry += MOVE_S;
          while (carry >= tickS && s.status === 'playing') {
            carry -= tickS;
            s = resolveFight(tick(s));
            ticks++;
          }
          if (s.status === 'lost') return end('lost');
        }
        trace(`move ${animal} ${letter}`, s);
        let retry = false;
        // Gate questions for this move, until it goes through.
        while (s.pending && s.status === 'playing') {
          const p = s.pending;
          const at = answerTime();
          s = passTime(s, at);
          trace(`answered after ${at.toFixed(1)}s`, s);
          if (s.status === 'lost') {
            lostAt = `gate ${p.gateId}`;
            return end('lost');
          }
          const q = QUESTIONS.find((x) => x.id === s.pending!.questionId)!;
          const correct = rand() < skill.accuracy;
          tries.push({ level: levelNo, gate: p.gateId, question: q.id, correct });
          const wrongIndex = (q.correctIndex + 1 + Math.floor(rand() * (q.choices.length - 1))) % q.choices.length;
          s = applyAction(s, { type: 'answer', choiceIndex: correct ? q.correctIndex : wrongIndex }, CTX).state;
          if (s.status === 'lost') {
            lostAt = `gate ${p.gateId}`; // answered too late: the move led onto the wolf
            return end('lost');
          }
          if (correct) {
            cardS += CORRECT_CARD_S; // wolves wait while "Correct!" is showing
          } else {
            s = passTime(s, REVIEW_CARD_S);
            if (s.status === 'lost') {
              lostAt = `gate ${p.gateId}`;
              return end('lost');
            }
            // Ask again: try the same move, after holding back if a wolf is close.
            holdBackIfBetter(animal, letters.slice(li));
            const again = applyAction(s, move, CTX);
            if (again.events.some((e) => e.type === 'blocked')) {
              retry = true; // a wolf is in the way now: wait and try again
              break;
            }
            s = again.state;
            if (s.status === 'lost') {
              lostAt = `gate ${p.gateId}`;
              return end('lost');
            }
          }
        }
        s = resolveFight(s);
        if (s.status === 'lost') return end('lost');
        if (retry) continue;
        break;
      }
      if (s.status === 'won') return end('won');
    }
  }
  return end(s.status === 'won' ? 'won' : 'stuck');
}

export interface RunResult {
  readonly finished: boolean;
  readonly seconds: number;
  readonly livesLeft: number;
  /** Per level (1-based index): lives lost, failed attempts, times lives ran out there. */
  readonly livesLost: number[];
  readonly failed: number[];
  readonly ranOut: number[];
  readonly lostAt: Record<string, number>;
  readonly tries: GateTry[];
  /** Furthest level reached (21 = finished). */
  readonly reached: number;
  /** Seconds spent on each level (1-based index). */
  readonly levelSeconds: number[];
}

export function simulateRun(skill: Skill, seed: number): RunResult {
  const rand = rng(seed);
  const n = LEVELS.length;
  const livesLost = Array(n + 1).fill(0);
  const failed = Array(n + 1).fill(0);
  const ranOut = Array(n + 1).fill(0);
  const lostAt: Record<string, number> = {};
  const tries: GateTry[] = [];
  const levelSeconds = Array(n + 1).fill(0);
  let run = newRun('expert', 1);
  let seconds = 0;
  let furthest = 1;
  for (let attempts = 0; attempts < MAX_ATTEMPTS && seconds < MAX_RUN_S; attempts++) {
    const levelNo = run.level;
    const a = attemptLevel(levelNo, LEVELS[levelNo - 1]!, skill, rand);
    seconds += LEVEL_START_S + a.seconds + (a.outcome === 'won' ? 0 : CAUGHT_S);
    levelSeconds[levelNo] += LEVEL_START_S + a.seconds + (a.outcome === 'won' ? 0 : CAUGHT_S);
    tries.push(...a.tries);
    if (a.outcome === 'won') {
      if (levelNo === n)
        return { finished: true, seconds, livesLeft: run.lives, livesLost, failed, ranOut, lostAt, tries, reached: n + 1, levelSeconds };
      run = nextLevel(run);
      furthest = Math.max(furthest, run.level);
      continue;
    }
    failed[levelNo]++;
    if (a.outcome === 'lost') {
      livesLost[levelNo]++;
      const where = `${levelNo}|${a.lostAt ?? 'on the board'}`;
      lostAt[where] = (lostAt[where] ?? 0) + 1;
      const r = loseLife(run, n);
      if (r.outcome === 'checkpoint') ranOut[levelNo]++;
      run = r.run;
    }
  }
  return { finished: false, seconds, livesLeft: run.lives, livesLost, failed, ranOut, lostAt, tries, reached: furthest, levelSeconds };
}

/** Summary for one skill level, ready to chart. */
export function summarise(skill: Skill, runs: readonly RunResult[]) {
  const n = LEVELS.length;
  const done = runs.filter((r) => r.finished);
  const minutes = done.map((r) => r.seconds / 60).sort((a, b) => a - b);
  const q = (p: number) => (minutes.length ? +minutes[Math.min(minutes.length - 1, Math.floor(p * minutes.length))]!.toFixed(1) : null);
  const perLevel = (key: 'livesLost' | 'failed' | 'ranOut') =>
    [...Array(n)].map((_, i) => runs.reduce((t, r) => t + r[key][i + 1]!, 0));
  const gates: Record<string, { level: number; gate: string; tries: number; wrong: number }> = {};
  const questions: Record<string, { tries: number; wrong: number }> = {};
  for (const r of runs)
    for (const t of r.tries) {
      const g = (gates[`${t.level}|${t.gate}`] ??= { level: t.level, gate: t.gate, tries: 0, wrong: 0 });
      g.tries++;
      if (!t.correct) g.wrong++;
      const qq = (questions[t.question] ??= { tries: 0, wrong: 0 });
      qq.tries++;
      if (!t.correct) qq.wrong++;
    }
  const lostAt: Record<string, number> = {};
  for (const r of runs) for (const [k, v] of Object.entries(r.lostAt)) lostAt[k] = (lostAt[k] ?? 0) + v;
  return {
    skill,
    runs: runs.length,
    finished: done.length,
    minutes: { values: minutes.map((m) => +m.toFixed(2)), p10: q(0.1), median: q(0.5), p90: q(0.9) },
    livesLeft: [1, 2, 3].map((k) => done.filter((r) => r.livesLeft === k).length),
    livesLost: perLevel('livesLost'),
    failed: perLevel('failed'),
    ranOut: perLevel('ranOut'),
    lostAt,
    /** Runs whose furthest level was each level; index 21 = finished. */
    reached: [...Array(n + 2)].map((_, i) => runs.filter((r) => r.reached === i).length),
    /** Mean minutes spent on each level, over runs that got to it. */
    levelMinutes: [...Array(n)].map((_, i) => {
      const got = runs.filter((r) => r.reached >= i + 1);
      return got.length ? +(got.reduce((t, r) => t + r.levelSeconds[i + 1]!, 0) / got.length / 60).toFixed(2) : null;
    }),
    /** Runs that lost at least one life on each level. */
    runsLosingLife: [...Array(n)].map((_, i) => runs.filter((r) => r.livesLost[i + 1]! > 0).length),
    gates: Object.values(gates),
    questions,
  };
}

// ---------------------------------------------------------------- command line
const args = process.argv.slice(2);
const arg = (name: string, d: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1]! : d;
};
const runsPer = Number(arg('runs', '1000'));
const out = arg('out', '');
const only = arg('skill', '');
const results = SKILLS.filter((sk) => !only || sk.name === only).map((skill, k) => {
  const t0 = Date.now();
  const runs = [...Array(runsPer)].map((_, i) => simulateRun(skill, 1000 * (k + 1) + i));
  const s = summarise(skill, runs);
  console.log(
    `${skill.name.padEnd(13)} ${runsPer} runs in ${((Date.now() - t0) / 1000).toFixed(1)} s · finished ${s.finished} · median ${s.minutes.median} min · lives lost ${s.livesLost.reduce((a, b) => a + b, 0)}`,
  );
  return s;
});
if (out) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(
    out,
    JSON.stringify({
      generated: new Date().toISOString(),
      runsPerSkill: runsPer,
      levels: LEVELS.map((l, i) => ({ n: i + 1, id: l.id, name: l.name, wolvesWalkDuringQuestions: !!l.patrolDuringQuestions, gates: (l.gates ?? []).length })),
      questionText: Object.fromEntries(QUESTIONS.filter((q) => q.difficulty === 'hard').map((q) => [q.id, { prompt: q.prompt, answer: q.choices[q.correctIndex], source: q.source }])),
      results,
    }),
  );
  console.log('wrote', out);
}
