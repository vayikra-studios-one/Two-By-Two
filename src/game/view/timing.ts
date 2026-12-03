/** Animation timings shared by the board renderer and the DOM overlays (ms). */
export const MOVE_MS = 110; // player piece step
export const PREDATOR_SLIDE_MS = 420; // patrolling predator glides between tiles
export const PATROL_INTERVAL_MS = 900; // one patrol step this often
export const FIGHT_MS = 1500; // fight cloud duration before the restart prompt

/** A solo raven left on the board flies away when the level is won (v1.0). */
export const FLY_AWAY_SPECIES: readonly string[] = ['raven'];
export const FLY_AWAY_DELAY_MS = 450; // after the last pair has boarded
export const FLY_AWAY_MS = 1400;
