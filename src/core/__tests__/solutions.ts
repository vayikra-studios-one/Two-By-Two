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
  // v1.35: a wall down the middle of the top room, so each animal comes through its own door
  // and the pairs meet below.
  'the-gate': [
    ['elephant1', 'DDD'],
    ['elephant2', 'DDD'],
    ['elephant2', 'LLLL'],
    ['elephant2', 'RRD'],
    ['cow1', 'DDD'],
    ['cow2', 'DDD'],
    ['cow2', 'LLLL'],
    ['cow2', 'RRD'],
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
  // Sheep slip out of their pockets onto the wolf's row and hide in the shaft (F5) to pair up,
  // then cross the row again; the horses follow as before.
  'wolf-crossing': [
    ['sheep2', 'DTLLUT'],
    ['sheep1', 'DTRRU'],
    ['sheep1', 'DTDDD'],
    ['horse1', 'RRRTR'],
    ['horse2', 'LLTLLDTDDDTDDD'],
  ],
  // Kangaroo 1 crosses the first band of gates and meets kangaroo 2; the pair then
  // threads between the wolves, through one gate in each remaining band.
  gatefield: [
    ['frog1', 'UUUURRR'],
    ['frog1', 'DDLDDDRRR'],
    ['rabbit1', 'DDRRDRRRRRDR'],
    ['rabbit1', 'DD'],
    ['kangaroo1', 'RRRRRRR'],
    ['kangaroo1', 'RDDDDDDDD'],
  ],
  // Meet, then go straight down through the gate. With no ticks the wolf never moves.
  'narrow-way': [
    ['deer1', 'DD'],
    ['deer1', 'DDDDD'],
  ],
  // Dogs pair up in the hall and take the gate road past the hunter; goats take the
  // west road, picking up the shield to slip past the guard.
  'two-roads': [
    ['dog1', 'RTRRR'],
    ['dog1', 'DRTRDDTLDDTRDDTDLLTLLD'],
    ['goat1', 'RRTRRRTRRR'],
    ['goat1', 'LLTLLDTDLLTLLDTDDDTDDDTDRRTRRD'],
  ],
  // Each pair forms at the arrival point, struggles through a thorn in the wolves' row
  // while both wolves are away (v1.51: a second wolf mirrors the first), takes a side
  // gate, then the middle gate to the ark.
  'bramble-patch': [
    ['rabbit1', 'DU'],
    ['rabbit1', 'TDDDTLLDTUUUTUDDTRRD'],
    ['pig1', 'DU'],
    ['pig1', 'TTDDDTLLDTUUUTUDDTRRD'],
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
  // v1.33: a wall splits the top row, so each pair meets in the hall below (waking the
  // hunter as it crosses the middle), then takes the east road's thorn and gate to the ark.
  'the-hunter': [
    ['cat1', 'RTRRR'],
    ['cat1', 'RRTDDUTUUUTDDLTDDLTLLD'],
    ['deer1', 'LDDTRRRTRRRTUUL'],
    ['deer1', 'TRTDDRTDDUTUUUTDDLTDDLTLLD'],
    ['bear1', 'RDDTRRRTRRRTUUR'],
    ['bear1', 'LTDDRTDDUTUUUTDDLTDDLTLLD'],
  ],
  // The wolf keeps walking during questions; quick answers win.
  countdown: [
    ['rhinoceros1', 'DD'],
    ['rhinoceros1', 'DTDDTDD'],
  ],
  // Both pairs take the east gate, which never lines up with the hunter at D4, so it
  // never wakes. Ticks every 3 moves, about a real player's pace.
  'thorn-maze': [
    ['hippopotamus1', 'DU'],
    ['hippopotamus1', 'DDTUUUTUDRTRDDTDDLTLUU'],
    ['crocodile1', 'DU'],
    ['crocodile1', 'DRTRRRTDDDTDLLTDDLTLUU'],
  ],
  // Sheep take the east road (gate, shield, hunter); bears the west road (gates and thorns).
  'ark-ahoy': [
    ['sheep1', 'DRTRRRTRRU'],
    ['sheep1', 'DTLLDTDDDTRRRTDDDTDDLTLLL'],
    ['bear1', 'DRTRRRTRRU'],
    ['bear1', 'DLLTDLLTDDDTLLLTDDUTUUUTDDDTRUUTUURTRUUTUUR'],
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
  // Each pair forms at the arrival point and runs the middle road: it wakes the middle
  // wolf, but at a steady pace the pair reaches the ark first, and the wolf gives up (v1.33).
  'sleeping-wolves': [
    ['zebra1', 'DD'],
    ['giraffe1', 'DTL'],
    ['zebra1', 'UU'],
    ['zebra1', 'DDDTDDDTDDD'],
    ['giraffe1', 'TRT'],
    ['giraffe2', 'DDDTDDDTDDD'],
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
  // (v1.33: Two Roads' main solution now uses both roads, dogs east and goats west.)
};
