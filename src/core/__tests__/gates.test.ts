import { describe, expect, it } from 'vitest';
import { applyAction } from '../engine/applyAction';
import type { GateCheck, LevelData } from '../types';
import { answerCorrectly, answerWrongly, ctx, move, picture, start } from './helpers';

/** Corridor: lion at (0,0), gate at (1,0), floor at (2,0); second lion and ramp below. */
function corridor(check: GateCheck): LevelData {
  return picture(['lG.', '...', 'l.B'], { gates: [{ id: 'g', at: { x: 1, y: 0 }, check }] });
}

describe('question gates', () => {
  it('an enter gate asks before entering and the move waits for the answer', () => {
    const s = start(corridor('enter'));
    const r = move(s, 'p-l1', 'right');
    expect(r.events).toEqual([{ type: 'questionAsked', questionId: expect.any(String), gateId: 'g', phase: 'enter' }]);
    expect(r.state.pending).toMatchObject({ gateId: 'g', phase: 'enter', move: { pieceId: 'p-l1', dir: 'right' } });
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 0, y: 0 });
  });

  it('a correct answer completes the move', () => {
    const asked = move(start(corridor('enter')), 'p-l1', 'right').state;
    const r = answerCorrectly(asked);
    expect(r.state.pending).toBeNull();
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 1, y: 0 });
    expect(r.events.map((e) => e.type)).toEqual(['questionAnswered', 'moved']);
  });

  it('a wrong answer cancels the move; retrying asks a different question', () => {
    const s = start(corridor('enter'));
    const asked = move(s, 'p-l1', 'right').state;
    const r = answerWrongly(asked);
    expect(r.state.pending).toBeNull();
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 0, y: 0 });
    expect(r.events).toEqual([{ type: 'questionAnswered', questionId: asked.pending!.questionId, correct: false, gateId: asked.pending!.gateId }]);
    const retry = move(r.state, 'p-l1', 'right').state;
    expect(retry.pending!.questionId).not.toBe(asked.pending!.questionId);
  });

  it('cancelling a question leaves the piece where it was', () => {
    const asked = move(start(corridor('enter')), 'p-l1', 'right').state;
    const r = applyAction(asked, { type: 'cancelQuestion' }, ctx);
    expect(r.state.pending).toBeNull();
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 0, y: 0 });
    expect(r.events).toEqual([{ type: 'questionCancelled' }]);
  });

  it('moves are rejected while a question is pending', () => {
    const asked = move(start(corridor('enter')), 'p-l1', 'right').state;
    const r = move(asked, 'p-l2', 'up');
    expect(r.events[0]).toMatchObject({ type: 'blocked', reason: 'awaitingAnswer' });
    expect(r.state).toBe(asked);
  });

  it('answers with no pending question are ignored', () => {
    const s = start(corridor('enter'));
    expect(applyAction(s, { type: 'answer', choiceIndex: 0 }, ctx).events).toEqual([]);
    expect(applyAction(s, { type: 'cancelQuestion' }, ctx).events).toEqual([]);
  });

  it('an enter gate lets animals out freely', () => {
    let s = start(corridor('enter'));
    s = answerCorrectly(move(s, 'p-l1', 'right').state).state;
    const r = move(s, 'p-l1', 'right');
    expect(r.state.pending).toBeNull();
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 2, y: 0 });
  });

  it('an exit gate lets animals in freely but asks before leaving, in any direction', () => {
    let s = start(corridor('exit'));
    s = move(s, 'p-l1', 'right').state;
    expect(s.pending).toBeNull();
    expect(s.pieces['p-l1']!.pos).toEqual({ x: 1, y: 0 });
    const out = move(s, 'p-l1', 'down');
    expect(out.state.pending).toMatchObject({ phase: 'exit' });
    const back = move(s, 'p-l1', 'left');
    expect(back.state.pending).toMatchObject({ phase: 'exit' });
  });

  it('a both gate asks on the way in and on the way out', () => {
    let s = start(corridor('both'));
    s = move(s, 'p-l1', 'right').state;
    expect(s.pending).toMatchObject({ phase: 'enter' });
    s = answerCorrectly(s).state;
    s = move(s, 'p-l1', 'right').state;
    expect(s.pending).toMatchObject({ phase: 'exit' });
  });

  it('a blocked move never triggers a question', () => {
    // Gate holds a sheep; the lion cannot enter, so no question should be asked.
    const lvl = picture(['ls.', '...', 'l.B', 's..'], { gates: [{ id: 'g', at: { x: 1, y: 0 }, check: 'enter' }] });
    const fixed: LevelData = { ...lvl, map: ['.G.', '...', '..B', '...'] };
    const r = move(start(fixed), 'p-l1', 'right');
    expect(r.events).toEqual([{ type: 'blocked', pieceId: 'p-l1', reason: 'speciesMismatch' }]);
    expect(r.state.pending).toBeNull();
  });

  it('a merge onto an animal waiting on a gate still needs the answer', () => {
    const lvl: LevelData = {
      ...picture(['ll.', '...', '..B']),
      map: ['.G.', '...', '..B'],
      gates: [{ id: 'g', at: { x: 1, y: 0 }, check: 'enter' }],
    };
    const asked = move(start(lvl), 'p-l1', 'right');
    expect(asked.state.pending).not.toBeNull();
    const r = answerCorrectly(asked.state);
    expect(r.events.map((e) => e.type)).toEqual(['questionAnswered', 'moved', 'merged']);
  });

  it('moving directly between two gates asks both questions in order, exit first', () => {
    const lvl: LevelData = picture(['lGG.', '....', 'l..B'], {
      gates: [
        { id: 'a', at: { x: 1, y: 0 }, check: 'exit' },
        { id: 'b', at: { x: 2, y: 0 }, check: 'enter' },
      ],
    });
    let s = start(lvl);
    s = move(s, 'p-l1', 'right').state; // into gate a (exit-only: free)
    s = move(s, 'p-l1', 'right').state;
    expect(s.pending).toMatchObject({ gateId: 'a', phase: 'exit', remaining: ['enter'] });
    let r = answerCorrectly(s);
    expect(r.state.pending).toMatchObject({ gateId: 'b', phase: 'enter', remaining: [] });
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 1, y: 0 });
    r = answerCorrectly(r.state);
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 2, y: 0 });
  });

  it('failing the second of two gate questions cancels the whole move', () => {
    const lvl: LevelData = picture(['lGG.', '....', 'l..B'], {
      gates: [
        { id: 'a', at: { x: 1, y: 0 }, check: 'exit' },
        { id: 'b', at: { x: 2, y: 0 }, check: 'enter' },
      ],
    });
    let s = start(lvl);
    s = move(s, 'p-l1', 'right').state;
    s = move(s, 'p-l1', 'right').state;
    s = answerCorrectly(s).state;
    const r = answerWrongly(s);
    expect(r.state.pending).toBeNull();
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 1, y: 0 });
  });

  it('a pair crossing a gate is asked one question, not one per animal', () => {
    let s = start(picture(['l..', 'lG.', '..B'], { gates: [{ id: 'g', at: { x: 1, y: 1 }, check: 'enter' }] }));
    s = move(s, 'p-l1', 'down').state; // merge at (0,1)
    const r = move(s, 'p-l1', 'right');
    expect(r.events.filter((e) => e.type === 'questionAsked')).toHaveLength(1);
    const done = answerCorrectly(r.state);
    expect(done.state.pending).toBeNull();
    expect(done.state.pieces['p-l1']!.pos).toEqual({ x: 1, y: 1 });
  });

  it('uses the gate difficulty override when present', () => {
    const lvl = picture(['lG.', '...', 'l.B'], { gates: [{ id: 'g', at: { x: 1, y: 0 }, check: 'enter', difficulty: 'hard' }] });
    const r = move(start(lvl), 'p-l1', 'right');
    expect(r.state.pending!.questionId).toBe('h1');
  });

  it('an empty question bank lets the move through instead of blocking play', () => {
    const r = move(start(corridor('enter')), 'p-l1', 'right', { questions: [] });
    expect(r.state.pending).toBeNull();
    expect(r.state.pieces['p-l1']!.pos).toEqual({ x: 1, y: 0 });
  });
});
