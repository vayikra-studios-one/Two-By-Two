import { cellAt } from '../board';
import { pushRecent, selectQuestion } from '../questions/selectQuestion';
import type {
  Action,
  Direction,
  EngineContext,
  GameEvent,
  GameState,
  GatePhase,
  Piece,
  StepResult,
} from '../types';
import { runBoarding } from './boarding';
import { gateChecksForMove, type GateCheck } from './gates';
import { checkMove } from './movement';
import { fightTime, predatorContact, pushInFight, runPredatorTick, runSpotting } from './predators';
import { coordEq } from '../coords';
import { SHIELD_MS, THORN_STRUGGLES } from '../types';
import { runSpawns } from './spawning';
import { runWinCheck } from './win';

/**
 * The single entry point for gameplay. Pure: returns a new state plus the events
 * describing what happened, which the renderer turns into animations.
 *
 * Move resolution order:
 *  1. reject if level over / question pending / piece missing
 *  1b. a piece trapped in thorns struggles instead of moving (any direction)
 *  2. bounds + walls/void
 *  3. predator in the target cell → shield blocks it, or eaten (no question asked)
 *  4. occupancy (blocked or merge) — before any question
 *  5. gate checks → pause with a pending question
 *  6. commit move (merge if the target holds a matching single)
 *  6b. shield pickup on the target cell; thorn on the target cell traps the piece
 *  7. boarding (pair on a boarding cell)
 *  8. spawns
 *  8b. chasing predators that can now see an animal start chasing
 *  9. win check
 *
 * `tick` advances patrolling and chasing predators one step; `elapse` runs shield
 * timers. The game layer sends both on a timer.
 *
 * During a power struggle (state.fight) only `push` and `elapse` do anything:
 * pushes count towards driving the wolf off, and time running out loses it.
 */
export function applyAction(state: GameState, action: Action, ctx: EngineContext): StepResult {
  if (state.fight) {
    const events: GameEvent[] = [];
    if (action.type === 'push') return { state: pushInFight(state, events), events };
    if (action.type === 'elapse') return { state: fightTime(state, action.ms, events), events };
    return { state, events };
  }
  switch (action.type) {
    case 'push':
      return { state, events: [] };
    case 'move':
      return handleMove(state, action.pieceId, action.dir, ctx);
    case 'answer':
      return handleAnswer(state, action.choiceIndex, ctx);
    case 'cancelQuestion':
      return handleCancel(state);
    case 'tick': {
      const events: GameEvent[] = [];
      return { state: runPredatorTick(state, events), events };
    }
    case 'elapse':
      return handleElapse(state, action.ms);
  }
}

/** Shield timers count down; follows the same pause rules as predator movement. */
function handleElapse(state: GameState, ms: number): StepResult {
  if (state.status !== 'playing' || (state.pending && !state.patrolDuringQuestions)) return { state, events: [] };
  let changed = false;
  const events: GameEvent[] = [];
  const pieces = { ...state.pieces };
  for (const p of Object.values(state.pieces)) {
    if (p.shieldMs === undefined) continue;
    changed = true;
    const left = p.shieldMs - ms;
    if (left > 0) {
      pieces[p.id] = { ...p, shieldMs: left };
    } else {
      const { shieldMs: _s, ...rest } = p;
      pieces[p.id] = rest;
      events.push({ type: 'shieldExpired', pieceId: p.id });
    }
  }
  return changed ? { state: { ...state, pieces }, events } : { state, events };
}

/** A piece stuck in thorns spends any move input struggling; the freeing input doesn't move it. */
function struggle(state: GameState, piece: Piece): StepResult {
  const remaining = (piece.trapped ?? 0) - 1;
  const { trapped: _t, ...free } = piece;
  const updated: Piece = remaining > 0 ? { ...piece, trapped: remaining } : free;
  const events: GameEvent[] = [
    remaining > 0 ? { type: 'struggled', pieceId: piece.id, remaining } : { type: 'freed', pieceId: piece.id },
  ];
  return {
    state: { ...state, pieces: { ...state.pieces, [piece.id]: updated }, moveCount: state.moveCount + 1 },
    events,
  };
}

function handleMove(state: GameState, pieceId: string, dir: Direction, ctx: EngineContext): StepResult {
  const stuck = state.pieces[pieceId];
  if (stuck && (stuck.trapped ?? 0) > 0 && state.status === 'playing' && !state.pending) return struggle(state, stuck);
  const check = checkMove(state, pieceId, dir);
  if (!check.ok) return { state, events: [{ type: 'blocked', pieceId, reason: check.reason }] };
  if (check.predator) return commitMove(state, pieceId, dir);

  const checks = gateChecksForMove(state, cellAt(state.board, check.piece.pos), cellAt(state.board, check.to));
  if (checks.length > 0) {
    const events: GameEvent[] = [];
    const asked = askQuestion(state, pieceId, dir, checks, ctx, events);
    // An empty question bank cannot block play: the gate lets the move through.
    if (asked) return { state: asked, events };
  }
  return commitMove(state, pieceId, dir);
}

function askQuestion(
  state: GameState,
  pieceId: string,
  dir: Direction,
  checks: readonly GateCheck[],
  ctx: EngineContext,
  events: GameEvent[],
): GameState | null {
  const [current, ...rest] = checks as [GateCheck, ...GateCheck[]];
  const gate = state.gates[current.gateId]!;
  const picked = selectQuestion(
    ctx.questions,
    gate.difficulty ?? state.difficulty,
    state.recentQuestionIds,
    state.rngState,
    ctx.anyDifficulty,
    ctx.isNew,
  );
  if (!picked) return null;
  events.push({ type: 'questionAsked', questionId: picked.question.id, gateId: gate.id, phase: current.phase });
  return {
    ...state,
    rngState: picked.rngState,
    recentQuestionIds: pushRecent(state.recentQuestionIds, picked.question.id),
    pending: {
      questionId: picked.question.id,
      gateId: gate.id,
      phase: current.phase,
      move: { pieceId, dir },
      remaining: rest.map((c) => c.phase),
    },
  };
}

function handleAnswer(state: GameState, choiceIndex: number, ctx: EngineContext): StepResult {
  const pending = state.pending;
  if (!pending) return { state, events: [] };
  const question = ctx.questions.find((q) => q.id === pending.questionId);
  const correct = !!question && question.correctIndex === choiceIndex;
  const events: GameEvent[] = [{ type: 'questionAnswered', questionId: pending.questionId, correct, gateId: pending.gateId }];
  const cleared: GameState = { ...state, pending: null };

  // Wrong answer: the move is cancelled and nothing else changes. The player can retry.
  if (!correct) return { state: cleared, events };

  if (pending.remaining.length > 0) {
    // Adjacent gates: ask the next check before moving.
    const piece = state.pieces[pending.move.pieceId]!;
    const checks = remainingChecks(state, piece, pending.move.dir, pending.remaining);
    const asked = askQuestion(cleared, pending.move.pieceId, pending.move.dir, checks, ctx, events);
    if (asked) return { state: asked, events };
  }

  const committed = commitMove(cleared, pending.move.pieceId, pending.move.dir);
  return { state: committed.state, events: [...events, ...committed.events] };
}

function remainingChecks(state: GameState, piece: Piece, dir: Direction, phases: readonly GatePhase[]): GateCheck[] {
  const check = checkMove({ ...state, pending: null }, piece.id, dir);
  if (!check.ok) return [];
  const all = gateChecksForMove(state, cellAt(state.board, piece.pos), cellAt(state.board, check.to));
  return all.filter((c) => phases.includes(c.phase));
}

function handleCancel(state: GameState): StepResult {
  if (!state.pending) return { state, events: [] };
  return { state: { ...state, pending: null }, events: [{ type: 'questionCancelled' }] };
}

function commitMove(state: GameState, pieceId: string, dir: Direction): StepResult {
  const check = checkMove(state, pieceId, dir);
  if (!check.ok) return { state, events: [{ type: 'blocked', pieceId, reason: check.reason }] };

  const events: GameEvent[] = [];
  const { piece, to, mergeWith, predator } = check;

  let pieces = { ...state.pieces };

  if (mergeWith) {
    delete pieces[mergeWith.id];
    // The pair keeps the longer of the two shields.
    const shieldMs = Math.max(piece.shieldMs ?? 0, mergeWith.shieldMs ?? 0);
    pieces[piece.id] = {
      id: piece.id,
      pos: to,
      members: [piece.members[0], mergeWith.members[0]],
      ...(shieldMs > 0 ? { shieldMs } : {}),
    };
    events.push({ type: 'moved', pieceId: piece.id, from: piece.pos, to });
    events.push({ type: 'merged', into: piece.id, absorbed: mergeWith.id, at: to });
  } else {
    const { trapped: _t, ...free } = piece;
    pieces[piece.id] = { ...free, pos: to };
    events.push({ type: 'moved', pieceId: piece.id, from: piece.pos, to });
  }

  let s: GameState = { ...state, pieces, moveCount: state.moveCount + 1 };

  if (predator) {
    s = predatorContact(s, s.pieces[piece.id]!, predator, events);
    if (s.status === 'lost') return { state: s, events };
  }

  // Shield pickup on the cell just entered.
  const pickup = Object.entries(s.shields).find(([, at]) => coordEq(at, to));
  if (pickup) {
    const { [pickup[0]]: _taken, ...shields } = s.shields;
    s = { ...s, shields, pieces: { ...s.pieces, [piece.id]: { ...s.pieces[piece.id]!, shieldMs: SHIELD_MS } } };
    events.push({ type: 'shieldPicked', pieceId: piece.id, shieldId: pickup[0], at: to });
  }

  // Thorn bush: stuck until it struggles free.
  if (cellAt(s.board, to).kind === 'thorn') {
    s = { ...s, pieces: { ...s.pieces, [piece.id]: { ...s.pieces[piece.id]!, trapped: THORN_STRUGGLES } } };
    events.push({ type: 'trapped', pieceId: piece.id, at: to });
  }

  s = runBoarding(s, piece.id, events);
  s = runSpawns(s, events);
  s = runSpotting(s, events);
  s = runWinCheck(s, events);
  return { state: s, events };
}
