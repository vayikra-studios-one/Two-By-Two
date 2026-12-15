// Display data for species. Rules only ever compare species ids; this file is
// presentation and is safe to change freely. Icons are baked into an atlas by
// scripts/generate_icons.py from species.json.
import icons from './animal-icons.json';
import speciesJson from './species.json';

export interface SpeciesDisplay {
  name: string;
  plural: string;
  soloFrame: number;
  pairFrame: number;
}

const FRAMES = icons.frames as Record<string, { solo: number; pair: number }>;
const SPECIES = speciesJson.species as Record<string, { name: string; plural?: string }>;

function pluralOf(name: string): string {
  return /(s|x|ch|sh)$/i.test(name) ? `${name}es` : `${name}s`;
}

export const ICON_FRAME_SIZE: number = icons.frameSize;
export const PREDATOR_FRAME: number = icons.predator;
/** The same wolf with its eyes shut, for sleeping hunters (v1.20). */
export const PREDATOR_ASLEEP_FRAME: number = (icons as { predatorAsleep?: number }).predatorAsleep ?? icons.predator;
export const PREDATOR_NAME: string = speciesJson.predator.name;

export function speciesDisplay(id: string): SpeciesDisplay {
  const frames = FRAMES[id];
  if (!frames) throw new Error(`No icon for species "${id}". Add it to species.json and run scripts/generate_icons.py`);
  const name = SPECIES[id]?.name ?? id;
  return { name, plural: SPECIES[id]?.plural ?? pluralOf(name), soloFrame: frames.solo, pairFrame: frames.pair };
}

export function hasSpecies(id: string): boolean {
  return id in FRAMES;
}
