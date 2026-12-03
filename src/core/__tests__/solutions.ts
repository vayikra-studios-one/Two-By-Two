/**
 * Scripted winning routes for every level, shared by the level tests and the
 * player simulator (tools/simulate.ts). Letters: U/D/L/R move the named animal,
 * T lets the wolves take one step, P is one push in a power struggle.
 */
/**
 * Scripted solutions: a regression net so a rule change can't silently make a
 * shipped level unwinnable. [animalId, moves] — U/D/L/R.
 */
export const SOLUTIONS: Record<string, readonly (readonly [string, string])[]> = {
  arrivals: [
    ['giraffe1', 'D'],
    ['giraffe2', 'D'],
    ['giraffe2', 'DDDDD'],
    ['zebra1', 'D'],
    ['zebra2', 'D'],
    ['zebra2', 'DDDDD'],
    ['monkey1', 'RRRRDD'],
    ['monkey1', 'LLD'],
  ],
  'the-gate': [
    ['elephant1', 'D'],
    ['elephant2', 'D'],
    ['elephant1', 'RR'],
    ['elephant2', 'LL'],
    ['elephant2', 'DDD'],
    ['cow1', 'DRR'],
    ['cow2', 'DLL'],
    ['cow2', 'DDD'],
  ],
  heart: [
    ['tiger1', 'DDRRRRDDLLL'],
    ['frog2', 'DDLLLLDDRRR'],
    ['tiger2', 'DDLLLLDDLLL'],
    ['tiger2', 'RRRDDD'],
    ['frog1', 'DDRRRRDDRRR'],
    ['frog1', 'LLLDDD'],
    ['owl1', 'DDRRR'],
    ['owl2', 'DDLLLLL'],
    ['owl2', 'RDDDDD'],
  ],
  ararat: [
    ['dog1', 'DDRDDDDRR'],
    ['goat2', 'DDLDDDD'],
    ['dog2', 'DDLDDDLLDD'],
    ['goat1', 'DDRDDDDRRRRLLD'],
    ['pig1', 'DDRDDDDRR'],
    ['pig2', 'DDLDDDLLDD'],
  ],
  'letter-a': [
    ['rabbit1', 'DDLDD'],
    ['penguin1', 'DDRDD'],
    ['rabbit2', 'DDLDD'],
    ['rabbit2', 'DLDDLD'],
    ['penguin2', 'DDRDD'],
    ['penguin2', 'DRDDRD'],
  ],
  // T = one wolf patrol step. The pair waits at the top of the crossing until the wolf passes.
  'wolf-crossing': [
    ['horse1', 'RRRR'],
    ['horse2', 'LLLL'],
    ['horse2', 'DDD'],
    ['horse2', 'TTT'],
    ['horse2', 'DTDDD'],
  ],
  // Kangaroo 1 crosses the first band of gates and meets kangaroo 2; the pair then
  // threads between the wolves, through one gate in each remaining band.
  gatefield: [
    ['kangaroo1', 'RRRRRRR'],
    ['kangaroo1', 'LDDDDRDDRDD'],
  ],
  // Meet, then go straight down through the gate. With no ticks the wolf never moves.
  'narrow-way': [
    ['deer1', 'DD'],
    ['deer1', 'DDDDD'],
  ],
  // Shield road: pick up the shield, walk through the guard wolf within 3 moves.
  'two-roads': [
    ['goat1', 'RRRR'],
    ['goat2', 'LLLL'],
    ['goat2', 'DDLLLLDD'],
    ['goat2', 'DDD'],
    ['goat2', 'DDDRRRRD'],
  ],
  'bramble-patch': [
    ['rabbit1', 'D'],
    ['rabbit2', 'D'],
    ['rabbit2', 'DTDLTTLDDTDDRR'],
    ['pig1', 'DT'],
    ['pig2', 'D'],
    ['pig2', 'DDTRRTTTTTTTDDTDDLL'],
  ],
  'wolf-fence': [
    ['cat1', 'D'],
    ['cat2', 'D'],
    ['cat1', 'RRR'],
    ['cat2', 'LLL'],
    ['cat2', 'DDDDDD'],
    ['dog1', 'DDDDDRR'],
    ['dog2', 'DDDDDLLL'],
    ['dog1', 'RDD'],
  ],
  // v1.3 layout: both bears meet on the top row, then take the hidden west road
  // (through its thorn) past three lines of gates; the hunter never sees them.
  'the-hunter': [
    ['bear2', 'LLLTLLLTLL'],
    ['bear2', 'RDDTLDDTDDDTDDTDDRTDDTRRRTD'],
  ],
  // The wolf keeps walking during questions; quick answers win.
  countdown: [
    ['rhinoceros1', 'DD'],
    ['rhinoceros1', 'DTDDTDD'],
  ],
  // Both pairs take the east gate, which never lines up with the hunter at D4, so it
  // never wakes. Ticks every 3 moves, about a real player's pace.
  'thorn-maze': [
    ['hippopotamus1', 'D'],
    ['hippopotamus2', 'D'],
    ['hippopotamus2', 'RRRTRDDTDDLTLDDTLLUTU'],
    ['crocodile1', 'D'],
    ['crocodile2', 'D'],
    ['crocodile2', 'RRRTRDDTDDLTLDDTLLUTU'],
  ],
  // Sheep take the west road (gate, thorns); bears the east road (gate, shield, hunter).
  'ark-ahoy': [
    ['sheep1', 'D'],
    ['sheep2', 'D'],
    ['sheep1', 'RRRT'],
    ['sheep2', 'LLLT'],
    ['sheep2', 'LDTTTTTTDDDTLLLDTDDDDTRRRTRRRTRRRRRTR'],
    ['bear1', 'DTRRRR'],
    ['bear2', 'DLLT'],
    ['bear2', 'DTTTTTTDDDTRRRTDDDTDDTLLLTL'],
  ],
  // The raven is a decoy: it steps aside into the alcove and never boards.
  'the-raven': [
    ['eagle1', 'DLLL'],
    ['cow1', 'DR'],
    ['cow2', 'DR'],
    ['eagle2', 'DLLL'],
    ['raven1', 'UUL'],
    ['cow2', 'LDDDDDD'],
    ['eagle2', 'RRRDDDDDD'],
  ],
  // v1.3 layout: lions west and monkeys east, each walking along a wolf's row to the
  // next gap; found by a search over the waits before each row.
  'lions-den': [
    ['lion1', 'DLL'],
    ['monkey1', 'DTRR'],
    ['lion2', 'DLTL'],
    ['monkey2', 'DRTR'],
    ['lion2', 'LLDTDRRTRRDDLLDTTDRRDD'],
    ['monkey2', 'RRDTDLLTLLDDRRDDLLDD'],
  ],
  // Both pairs take the hidden west road (through the thorn); neither wolf wakes.
  'sleeping-wolves': [
    ['zebra1', 'DLL'],
    ['giraffe1', 'DRR'],
    ['zebra2', 'DLL'],
    ['giraffe2', 'DRR'],
    ['zebra2', 'LLDTDDDTDDDTDDDTDDTRRRR'],
    ['giraffe2', 'LLLTLLLTDDDTDDDTDDDTDDDTRRTRR'],
  ],
  // Elephants take the west thorn lane; horses the middle road, stepping aside in
  // the middle room while the wolf walks past.
  'forty-days': [
    ['elephant1', 'DLL'],
    ['horse1', 'DRTR'],
    ['elephant2', 'DLTL'],
    ['horse2', 'DRTR'],
    ['elephant2', 'LDTDDDTDDDTDDDTDDDTDRRRD'],
    ['horse2', 'TLLDDLTTTTTTDDRDDD'],
  ],
  // v1.3 layout: raven off the doorstep first (into the nook below the ring). Tigers
  // and owls come in by the west gate, deer by the east; each waits for the ring
  // wolf to pass before walking to the door.
  'door-in-the-side': [
    ['raven1', 'LD'],
    ['tiger1', 'DLLTLLDTDD'],
    ['owl1', 'RRTRU'],
    ['tiger2', 'RU'],
    ['tiger2', 'DRTRDDRRUU'],
    ['deer2', 'L'],
    ['deer1', 'DRRTRRDTDDD'],
    ['deer1', 'TTTTTLLDDLLUU'],
    ['owl2', 'LLLUUTLLLTLD'],
    ['owl2', 'TTDDDRRUU'],
  ],
};

/** Alternative roads that must also win (same pacing rules). */
export const ALT_SOLUTIONS: Record<string, readonly (readonly [string, string])[]> = {
  // Gate road with the hunter in pursuit after the second gate.
  'two-roads': [
    ['goat1', 'RRRR'],
    ['goat2', 'LLLL'],
    ['goat2', 'DDRRRRDDDLDDTRDDTDTLLLTLD'],
  ],
};
