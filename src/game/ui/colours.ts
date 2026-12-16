/**
 * The colour of a progress number (v1.33): orange when far off, through yellow,
 * to green as it nears the goal (`f` from 0 to 1). Shared by the win card's
 * meters and (testing build, v1.57) the Questions screen's count.
 */
export function nearColour(f: number): string {
  const t = Math.max(0, Math.min(1, f));
  return `hsl(${Math.round(28 + 100 * t)} 82% ${Math.round(44 - 8 * t)}%)`;
}
