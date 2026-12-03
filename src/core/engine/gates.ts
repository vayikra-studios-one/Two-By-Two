import type { Cell, GameState, GateId, GatePhase } from '../types';

export interface GateCheck {
  phase: GatePhase;
  gateId: GateId;
}

/**
 * Gate checks a move must pass, in order: leaving the source gate first,
 * then entering the target gate. Moving between two adjacent gates can need both.
 */
export function gateChecksForMove(state: GameState, from: Cell, to: Cell): GateCheck[] {
  const checks: GateCheck[] = [];
  if (from.kind === 'gate') {
    const g = state.gates[from.gateId];
    if (g && (g.check === 'exit' || g.check === 'both')) checks.push({ phase: 'exit', gateId: g.id });
  }
  if (to.kind === 'gate') {
    const g = state.gates[to.gateId];
    if (g && (g.check === 'enter' || g.check === 'both')) checks.push({ phase: 'enter', gateId: g.id });
  }
  return checks;
}
