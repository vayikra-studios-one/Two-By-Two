# Two By Two — Noah's Ark Sorting Puzzle: Design

Status: **playtest prototype (v1.11)**. This document records the rules as implemented, the architecture, the data model and what is deliberately deferred. Sections marked *Open decision* use a default that playtesting should confirm or change.

Stack: Phaser 3 · TypeScript · Vite · Vitest · Vercel (static). Designed so the web build can later be wrapped as a mobile app (e.g. Capacitor).

---

## 1. Rules as implemented

### Board and movement
- The board is a rectangular grid; cells outside the shape are **void**. Void and **wall** are impassable (void is not drawn; wall is).
- Cell types: `floor`, `wall`, `boarding`, `gate`, `spawn` (plus `void`).
- The player selects a piece and moves it **one orthogonal cell per move**. There is no pathfinding/tap-to-travel.
- The game is **turn-based** for the player: animals only move when the player moves them. The one real-time element is a patrolling predator (see *Predator foes*).

### Animals, pieces, merging
- An **Animal** is identity (id + species). A **Piece** is what occupies a cell and moves; it holds one animal (single) or two (pair). This resolves the "each animal has a coordinate" vs "a pair occupies one cell" conflict: the piece owns the coordinate.
- **Matching = same species.** *(Open decision: male/female matching. The data model would add an optional `sex` field.)*
- Merging is **automatic**: a single moving onto a matching single forms a pair at the target cell. The moving piece keeps its id.
- Blocked moves: onto a different species, single onto pair, pair onto anything occupied. No pushing or swapping.

### Boarding
- A **pair** that ends a move on a boarding cell boards immediately and leaves play — including a merge that happens on the boarding cell.
- A **single** may stand on or pass over a boarding cell; it never boards.
- Boarding cells have no capacity or species limits.

### Spawning
- Each spawn point has a **queue**. At level start and after every completed move, each spawn point whose cell is empty releases its next animal (processed in spawn-id order).
- Spawn cells are walkable. An animal parked on one pauses that queue.
- "Spawns at the top" is a level-design convention, not an engine rule — spawns can sit anywhere.

### Question gates
- A gate checks on `enter`, `exit` or `both`. **Every crossing asks** (no unlock memory). *(Open decision: once-per-piece or once-per-level persistence.)*
- Occupancy is validated **before** asking, so a player is never quizzed for a move that would fail anyway.
- While a question is pending, only answer/cancel actions are accepted.
- Correct → the move completes. Wrong or cancel → the move is cancelled, nothing else changes; the next attempt draws a different question. A player can never be permanently trapped by a gate.
- **After a correct answer** (v0.5) the card shows "Correct! The gate opens." in large type and stays until the player taps or clicks anywhere, or presses Space (or Enter). The move has already happened; wolves wait while the card is up because the player can't act. If that move wins the level, the win screen appears after the card is closed.
- **After a wrong answer** (v0.4) the card stays open: the chosen answer is marked red and the correct one green. Tapping or clicking anywhere on the card, or pressing **Space**, asks a new question for the same move. Tapping or clicking outside the card (or pressing Esc) closes it and returns control of the animals. In levels where wolves freeze during questions they also stay frozen while the card is open after a wrong answer; in levels where they keep moving (The Narrow Way), they keep moving and the "x steps away" countdown stays visible.
- A pair crossing a gate answers **one** question.
- A step that leaves one gate and enters another asks **two** questions in sequence (exit first); failing either cancels the move.
- Difficulty comes from the **player's setting**, chosen on the start screen or on the win screen before "Next level" (v0.5; both pickers share one setting); a gate may override it (`difficulty` field, unused by shipped levels).
- Selection avoids recently used questions; when a difficulty is exhausted the least-recently-used question returns. An empty difficulty falls back to the nearest one (ties → easier). An empty bank lets the move through rather than blocking play.

### Predator foes (added in v0.2)
- A predator is an entity on a passable cell. The player cannot select or move it.
- **Stationary** predators never move. **Patrolling** predators walk a fixed route of adjacent cells, back and forth (ping-pong), one cell per patrol step, gliding smoothly between tiles.
- Any animal (single or pair) that **moves into** a predator is eaten. *Decision:* a patrolling predator that **steps onto** an animal also eats it. The request only covered the first case; without the second, a player could park an animal on the route to block the predator, which defeats the point of a patrol.
- Moving into a predator never asks a gate question first: being caught takes priority.
- When an animal is eaten the level is **lost**: a cartoon fight cloud plays for **1.5 s**, then a dialog prompts the player to **restart the level** from its default state (or return to the level list). No other action is accepted once the level is lost.
- *Decision — patrol timing:* patrols run in **real time**, one step every **0.9 s** by default (a level may set `patrolIntervalMs`), so the predator visibly patrols even while the player is thinking. In the core this is a pure `tick` action, so it could switch to "one step per player move" by changing only the game layer.
- The beat **waits for the player's first move** (v0.3), so players can read the board and the level tip first. It also pauses while the level list is showing and while the browser tab is hidden.
- By default the beat also pauses while a question is open. A level can set `patrolDuringQuestions: true` so predators **keep moving during questions** (v0.3). If the predator catches an animal while a question is open, the question closes and the level is lost.
- **Hurry warning** (v0.3.1): the question dialog shows "Hurry! The wolf is still coming! *x* steps away!" only when (a) the animal answering the question stands inside a patrolling wolf's zone (its route) and (b) patrols keep moving during questions in that level. *x* is the number of patrol steps until the **nearest** wolf reaches that animal, following each wolf's current direction and turn-backs, and it counts down live. The word "nearest" is not shown. *Open:* the user also asked for the warning whenever a level has a **free-roaming** foe; no such foe exists yet, so that condition will be added together with free-roaming foes.
- Predators **pass through question gates (and spawn points) freely**: they are never asked a question and gates never block them. This was already true in v0.2 and is now covered by a test.
- A predator standing on a spawn cell stops that spawn releasing animals.
- The player sees a red-tinted track on the tiles a patrolling predator walks; move hints never mark a predator's tile.

### Shields (v0.6)
- A shield pickup lies on a floor tile (`shields` in the level data). An animal (or pair) that walks onto it picks it up; the pickup disappears.
- The shield lasts **8 seconds** of play time. A ring around the animal drains as time runs out, and the shield **blinks for the last 3 seconds**, faster as it ends.
- It protects against **wolves only**. The first time a wolf and the shielded animal meet (either one moving onto the other), the shield **breaks** and the animal survives; the two share the tile until one moves on. The next contact is deadly as normal.
- When two animals merge, the pair keeps the longer shield.
- The timer follows the same pause rules as wolf movement: paused while the game is paused, before the first move, and during questions unless the level keeps wolves moving during questions.
- Move hints mark a wolf's tile in shield blue when the selected animal could walk through it.

### Thorn bushes (v0.6)
- A tile type (`T` in maps). Animals may walk in, and are then **trapped**: the next **4 move inputs** (any direction, even into a wall) are spent struggling. The 4th input frees the animal **without moving it**; the following input moves normally.
- A badge on the animal counts the struggles left. Struggles count as moves.
- Wolves walk through thorns freely and can catch a trapped animal. A pair formed inside a bush is trapped afresh.

### Hunting wolves (v0.6)
- A predator with `pursue: true` sleeps (shown with a "z") until an animal is **lined up with it**: same row or column with no wall between (gates, thorns and the ark don't block its view). It then shows a red "!" and **chases for the rest of the level**.
- Each step it moves one tile along the shortest path towards the nearest animal, through gates and thorns, but **never onto the ark**, and not through other wolves.
- Being caught by it works like any other wolf, and a shield blocks it once.
- It counts as the "free-roaming foe" for the hurry warning: when wolves keep moving during questions, the warning counts its walking distance to the waiting animal.

### Favourite star animation (v1.10)
- Tapping ☆ to favourite a question: the star (now lit ★) spins 720° over 1.2 s, easing in and out, while growing to 1.7×; it then snaps back to its size in 0.3 s (1.5 s in all). As the spin stops, a glowing yellow afterimage blooms off it, growing to about 3.2× and fading over 0.6 s. *(v1.10 timings were 1.6 s, 1.3× and 1.5 s.)*
- v1.11: stars are bigger (26 px, was 19 px) and yellower (lit #f7c600, hollow #d4a919).
- Several stars can animate at once: favouriting another star no longer cuts off the one before (v1.10 kept only one animation; each redraw dropped the rest). Un-favouriting has no animation. If the log redraws mid-animation, each star carries on from the same point. No animation with reduced motion.

### Automatic collections in the question log (v1.9)
Four collections the game keeps up to date (dotted chips after Favourites). They can't be renamed, deleted or added to by hand.
- **Undiscovered:** questions not yet answered at a gate. They stay hidden cards (number and difficulty only), so the collection shows what's left without giving questions away.
- **Recently Incorrect / Recently Correct:** each question's *last* answer decides which one it's in. Getting it wrong moves it to Recently Incorrect; answering it correctly later moves it to Recently Correct, and back again.
- **Recently Played:** every question that came up in the last 10 play sessions, answered or not. A play session starts each time a run is started from the level list (choosing a level with a difficulty); Continue and changing difficulty between levels don't start one. A question that came up but wasn't answered stays a hidden card with "This came up recently but wasn't answered".
- Kept in the browser (`two-by-two:question-history`: last result per question, the session each last came up in, and the session count). "Hide all / reset progress" clears it too. Answers given before v1.9 weren't recorded, so the collections start empty.

### Selected animals squash and stretch (v1.8)
- The selected animal (or pair) pulses like the hearts: wide and short, then tall and narrow, then a small settle, standing on the bottom edge of its badge. It is quicker than the hearts: 0.6 s every 1.8 s (hearts: 0.9 s every 6 s). The first pulse starts the moment it is selected; deselecting returns it to normal size. The selection ring still breathes as before.
- No animation if the device asks for reduced motion. The shape lives in `src/game/view/squash.ts` (tested); the scene applies it each frame to the badge's picture only, so it doesn't interfere with move, merge or struggle animations.

### Expert simulator (v1.7)
`npm run simulate` (`tools/simulate.ts`, built with `vite build --ssr`) plays the real core engine through Expert runs for four skill levels and writes the results as JSON (`--runs N`, `--out file.json`, `--skill Name`; `SIM_TRACE=<level id>` prints each move of that level).
- Skills: Novice 33% correct, 10 ± 3 s an answer; Intermediate 50%, 8 ± 2.5 s; Advanced 80%, 6 ± 2 s; Pro 95%, 4.5 ± 1.5 s. Power struggles won 60 / 75 / 90 / 98%.
- Players follow each level's scripted solution (`src/core/__tests__/solutions.ts`, shared with the level tests) with perfect movement, so only questions and timing go wrong. Wolves step every 0.81 s; cards take real time (review card 3 s; "Correct!" 1.5 s, wolves paused).
- In the three levels where wolves walk during questions (8, 13, 19) the player plays the route on to the next gate at their usual pace plus a margin and holds back for the shortest wait that gets them through, or goes at once when no wait helps. Once off the script's timing, wolves step on the clock (one per 0.81 s of moving) and the player won't step where the next wolf step lands.
- Runs stop at 8 hours or 3,000 attempts (Expert runs never end on their own).
- **Results, 1,000 runs each:** Pro finished 100% (median 16.3 min, 71% with all 3 lives). Advanced finished 39.8% within 8 h (median 3.6 h); the rest were stuck at Forty Days (19), where running out of lives sends them back to level 10. Novice and Intermediate never got past Countdown (13): on Expert both answers have to fit into the ~9–10 s the wolf takes to walk down, which needs answers of about 5 s or less. Outside levels 8, 13 and 19 no life was ever lost, because a wrong answer only costs time while wolves are frozen. Charts: the "Expert Run Simulations" artifact.

### Pause on P (v1.6)
- **P pauses and resumes** (lower or upper case). It was Esc, but when the game is embedded in another page (such as the published preview), that page takes Esc for itself and moves focus out of the game, so the second press never reached it. The legend and the pause card say "P".
- Esc no longer does anything on the board. It still closes an open question card, the question log and the difficulty menu.

### Hearts, glow and testing toggle (v1.5)
- **Hearts keep their own time.** The lives row is only redrawn when the number of lives changes (it used to be redrawn on every board update, restarting the animation on each move, selection or wolf step). Every heart also follows one shared clock, so even a redrawn heart picks up exactly where the cycle is.
- **Cycle now 6 s** (pulse 0–0.9 s, glint 0.9–1.6 s, rest). Hearts are larger (24 px in play, 30 px on the "Caught!" card) and sit a little lower under the level name.
- **Continue glow:** a filled oval of green at about 18% opacity, softening only at its edge.
- **Testing:** the "Level locks" toggle on the level select now also unlocks Expert, Scholar and Custom. Turning it back on re-applies their unlock conditions (a locked choice falls back to Easy).

### Question log tools, Custom difficulty, unlocks and hearts (v1.4)
- **Discovering a question** = answering it at a gate, right or wrong (the card then shows the right answer). Cancelling with "Not now" before answering doesn't count. The testing button "Reveal all" discovers everything (and so unlocks every difficulty); "Hide all / reset progress" undoes it.
- **Question log:**
  - A one-line note that the questions come from the stories in Genesis 1–11.
  - **Search** (pinned at the top with the title): shows discovered questions containing *any* of the typed words, in the question, its answers or its verse. Undiscovered questions never match, so a search can't give away what they ask.
  - **Difficulty** filter: All / Easy / Medium / Hard.
  - **Favourites:** a hollow ☆ just left of each discovered question's verse; tap for ★. A "★ Favourites" chip lists them.
  - **Collections:** "+ New collection" names one; each discovered question has "+ Collections" to add or remove it from any of them; a collection's chip lists its questions, with Rename and Delete (two taps to delete).
  - The whole log now scrolls, with the testing buttons at the bottom.
  - Favourites and collections are saved in the browser (localStorage, `two-by-two:library`).
- **Difficulty menu:** its own overlay, opened from the "Difficulty" button on the level select. Each mode shows its lives, checkpoints and wolf speed.
- **Unlocks** (Expert, Scholar and Custom are locked by default, shown greyed with their condition):
  - Expert: discover any 100 questions ("Discover x more questions").
  - Scholar: discover 100 hard questions ("Discover x more hard questions").
  - Custom: discover any 250 questions ("Discover x more questions").
  - If progress is reset and the chosen mode locks again, the choice falls back to Easy.
- **Custom difficulty:**
  - Questions: any mix of the Easy, Medium and Hard banks (as presets), favourites and collections. A question in several of them is still in the pool once, so it isn't more likely to come up. Gates draw from the whole pool, whatever each question's difficulty.
  - Lives: 1–99 (more than 10 show as one heart and a number).
  - Checkpoints: Every 5 (as Easy–Hard), Every 10 (as Expert), None (as Scholar) or Custom: tap level numbers to toggle them. Level 1 is always a checkpoint (it's where a run restarts at worst).
  - Wolf speed: normal for now, pending a decision.
  - Any starting level. The run keeps the rules and question pool it started with, even if the settings change later. The between-levels difficulty picker is hidden in a Custom run.
  - Saved in the browser (`two-by-two:custom`).
- **Hearts:** lives are pink hearts with a shine; lost lives are dark, near-black hearts. Every 6 s (8 s before v1.5) each full heart pulses with a squash and stretch (0.9 s), then a glint sweeps across it (0.7 s), one after another along the row. No animation if the device asks for reduced motion.
- **Level select:** opening it always scrolls back to the top. Continue reads "Continue · Level 7 Hard · ♥ 3" and has a faint green oval glow behind it.
- **Legend:** the arrow keys and WASD are drawn in their keyboard shape (one key above three); the struggle line is ← → or A D as separate keys.
- **Pause:** Esc is now caught before anything else on the page (capture phase, `key` or `code`), and the pause card no longer moves keyboard focus. The reported "Esc doesn't resume" couldn't be reproduced in Chromium; these changes cover the likely causes in other browsers and embedded views.

### Pause, legend, music and level changes (v1.3)
- **Esc pauses** the level instead of jumping to level select: wolves, shield timers and any power struggle freeze, and a **Paused** card offers **Resume** and **Level select**. Esc again resumes. (Esc still closes an open question card or the question log first.)
- **Legend condensed** to one line per action: `↑ ← ↓ →` or `WASD` Move; `← →` or `AD` Push (struggle); Esc is now "Pause". Shown on screens at least 1100 px wide.
- **Music no longer stutters.** It used to be played note by note from a timer on the page with only 0.3 s of lookahead, making ~25 audio nodes a second; any pause on the page longer than that (garbage collection, a heavy redraw, a busy computer) made notes late. Now it starts the same way but with 1 s of lookahead, while the whole 58 s loop is rendered in the background in small chunks (about 3.6 s in a slow test browser, the page never stalls more than a few ms). At the next loop boundary it switches to playing that rendered loop on repeat, which runs entirely on the audio thread with no timer and no new nodes. Measured over 2½ minutes: live audio nodes steady at 8 (was ~100 churning), no memory growth, and the join between repeats is smaller than an ordinary sample step.
- **Question choice (unchanged, for the record):** a gate picks at random from the questions at its difficulty that haven't come up in the last 30 questions *of the current level attempt*; that history resets when a level starts. There is no preference for questions not yet seen in the question log.
- **Level changes:**
  - 10 *Bramble Patch*: walls at B7, D7, F7, H7, so the way to the ark below the hedge is through C7, the E7 gate or G7.
  - 11 *The Wolf Fence*: the ark moved down a row (E8) with a gate where it was (E7); the two middle-row gates removed; the top gates moved out to B2 and H2, right under the arrival points.
  - 12 *The Hunter*: rebuilt (11 × 13). Two bears start in the top corners. Three lines of gates, which every route has to cross (C3/I3, C10/I10, then the ark door F11), so at least three questions whichever way. A hunter sleeps in the middle chamber watching the middle column (and the shield in it); the side roads are hidden but each has a thorn.
  - 14 *Thorn Maze*: a gate at H8, and the inner-ring gate moved from D8 to E8. *(Read as row 8: there was no gate at D6 and E6 is a wall.)*
  - 17 *The Lions' Den*: gaps blocked so the way down zig-zags: from the top hall through B5, F5 or J5 into the upper wolf's row, along it to one of two gaps (D7, H7), both question gates, then along the lower wolf's row to B9 (gate), F9 or J9 (gate).
  - 18 *Sleeping Wolves*: the east wolf starts at J8 (was J6); the wall at I4 is gone.
  - 20 *The Door in the Side*: rebuilt again (11 × 11). The ark rests in the middle of the plain with its only door on the south side (gate F7). Animals arrive from the north, west and east. A wolf walks a U-shaped route round the inner ring, past the door; a raven sits on the doorstep in its path and must be moved into the nook below before the wolf comes round. A second wolf sleeps on the south road (with the shield in its sight), and the outer side roads have thorns. Gates at E3, G3, C6, I6 and the door.

### Controls, sounds and level changes (v1.2)
- **Esc opens the level menu** during play, like the ☰ button (it used to deselect; tap the animal again to deselect). Esc still closes a question card or the question log first; a second Esc within 0.3 s, or a held Esc, doesn't also open the menu.
- **Cancelling a question keeps control of the animal.** "Not now", Esc, or dismissing a wrong-answer card re-selects the animal or pair at once, and the board forgets any touch that was in progress when the card covered it, so the next tap or key moves it straight away. (The reported stuck selection couldn't be reproduced on desktop or emulated touch; this covers both likely causes, a stray Esc and a half-pressed touch.)
- **Sounds:** the raven calls as it takes off on a win; a wolf snarls and snaps its jaws when it catches an animal (with the fight cloud, and when a power struggle is lost).
- **Key legend** (top right) during play on screens at least 1000 px wide with a mouse and keyboard: ↑←↓→ / WASD move, 1–4 answer, Space next question, ←→ push, R restart, Esc levels. Keycaps are wall-brown with floor-yellow lettering on a floor-yellow card, in a sans-serif face. While it shows, the board keeps clear of it on both sides (stays centred). Hidden on phones and tablets.
- **Level 16 *The Raven*:** the OUT gate is now an IN gate.
- **More gates:** 11 *The Wolf Fence* C2, G2 (top hall); 12 *The Hunter* D8, H8 (above the thorn hedge); 14 *Thorn Maze* H2 (top road east), D8 (inner ring); 18 *Sleeping Wolves* F3, F9 (the middle road's top and bottom). 85 gates in all.
- **Level 20 *The Door in the Side* rebuilt as a snake** (12 × 16): the top is as before (two arrival points, patrol, gates and thorns, shield now at I3). Below a two-row yard, four one-wide corridors joined by single openings at alternating ends (K8, B10, K12, B14) wind down to the door in the east wall (L15). A raven blocks the snake's entrance and must be moved into the yard. Corridors hold gates (F9, D11, G15), a thorn (I11) and a **wolf guarding the third corridor (F13)**: in a one-wide corridor it can't be avoided, so the tigers (predator allies) go first and drive it off in a power struggle; any other animal reaching it is caught. The sleeping wolf from v0.9 is gone.

### More question gates (v1.1)
29 gates were added to 14 levels, taking the game from 48 to **77 gates (3.85 per level)**. They go on chokepoints a route must pass (stairways, corridors, the step before the ark) so they can't simply be walked round, never two in a row on one path, and never where a wolf keeps moving during questions.

- 2 *The Question Gate*: two more doors in the fence, C4 and G4 (were wall), one under each arrival point.
- 3 *A Heart for Every Kind*: D4 and H4, where each lobe meets the middle.
- 4 *Mount Ararat*: F7, the step before the ark.
- 5 *A is for Ark*: D4 and F4, the two strokes below the apex.
- 6 *Wolf Crossing*: D2 and H2 in the top hall, F3 at the top of the shaft, F8 just past the wolf's row (wolves freeze while you answer).
- 9 *Two Roads*: F12, the last step before the ark, where both roads meet.
- 10 *Bramble Patch*: E7, the step above the ark.
- 11 *The Wolf Fence*: B4 and H4, between each shield and the wolf fence.
- 12 *The Hunter*: B7 and J7 on the two outer roads.
- 14 *Thorn Maze*: F7, the step below the ark, and J4 in the east corridor (out of the hunter's sight).
- 16 *The Raven*: E6, in the shaft to the ark.
- 17 *The Lions' Den*: B3, J3, B9, J9, the four stairways in and out of the pillared hall.
- 19 *Forty Days and Nights*: B5 and H5, one in each thorn lane (the wolf never goes there).
- 20 *The Door in the Side*: B9 on the west road, F9 on the middle road, K7 on the east road.

Not changed: 1 *Arrivals* (the tutorial; gates are introduced in level 2), 7 *The Gatefield* (already 14), 8 *The Narrow Way* and 13 *Countdown* (one-tile corridors where the wolf keeps walking during questions, so another gate would be a trap rather than a question), 15 and 18 (gates added in v1.0).

| Level | Gates | | Level | Gates |
|---|---|---|---|---|
| 1. Arrivals | 0 | | 11. The Wolf Fence | 3 |
| 2. The Question Gate | 3 | | 12. The Hunter | 4 |
| 3. A Heart for Every Kind | 4 | | 13. Countdown | 2 |
| 4. Mount Ararat | 3 | | 14. Thorn Maze | 4 |
| 5. A is for Ark | 4 | | 15. All Aboard the Ark | 5 |
| 6. Wolf Crossing | 4 | | 16. The Raven | 2 |
| 7. The Gatefield | 14 | | 17. The Lions' Den | 4 |
| 8. The Narrow Way | 1 | | 18. Sleeping Wolves | 4 |
| 9. Two Roads | 4 | | 19. Forty Days and Nights | 4 |
| 10. Bramble Patch | 3 | | 20. The Door in the Side | 5 |

### Predator allies: power struggle (v1.0)
- **Lions and tigers** are predator allies (`ALLY_SPECIES` in `core/types.ts`; one place to add more, e.g. bears). When an ally meets a wolf, whether it walks into the wolf or the wolf steps onto it, it isn't caught: a **power struggle** starts. The two share the cell and are drawn wrestling.
- A shield still comes first: a shielded ally just blocks the hit, as any animal would.
- Everything else waits: wolves, shield timers and moves. Only pushes and the struggle's own clock count. If a question was open (in a level where wolves move during questions), it closes.
- **Push** by tapping or clicking anywhere, or pressing **←/→** (also A/D or Space). Holding a key down counts once. A single needs **14 pushes**, a pair **10** (two are stronger), within **3.5 seconds** of play time.
- **Win:** the wolf is driven off the board for the rest of the level ("Driven off!") and play carries on. **Lose:** the ally is caught as normal (fight cloud, costs a life).
- The card at the bottom shows a push meter, the count and a red time bar, and leaves the board visible. Each push makes a thump with a tick that climbs as the meter fills; the ally's call plays at the start and four rising bell notes on a win.
- *Decisions:* the request said "tap left/right/the screen quickly"; any of those counts as a push (no need to alternate). The push counts and time are first guesses for playtesting. They are the same on every difficulty.

### Ravens fly away (v1.0)
- When a level is won, any **raven still on the board as a single** (a decoy, which never boards) hops and flies up and away over the top of the board. The win screen waits until it has gone (about 2 seconds). It applies to every level with a solo raven: The Raven (16) and The Door in the Side (20). The species list (`FLY_AWAY_SPECIES` in `game/view/timing.ts`) can take others.

### Lives, checkpoints and difficulty (v0.6)
| Difficulty | Lives | Checkpoints | Wolf time per tile | Questions | Run rules |
|---|---|---|---|---|---|
| Easy / Medium / Hard | 5 | level 1 and every 5th level (1, 5, 10, 15, 20) | normal | easy / medium / hard | any unlocked level; difficulty can change between levels |
| Expert | 3 | level 1 and every 10th level (1, 10, 20) | 10% less | hard | must start at level 1; difficulty fixed for the run |
| Scholar | 1 | none (always back to level 1) | 20% less than normal | hard | must start at level 1; difficulty fixed for the run |

- **Only being caught costs a life.** Wrong answers and the Restart button are free.
- With lives left, the level restarts. With none left, the run returns to the last checkpoint at or before the current level, with full lives.
- Lives carry over from level to level within a run. Starting a level from the level list begins a new run with full lives. "Continue run" on the start screen resumes the current run.
- Expert and Scholar: the level list only offers level 1, and the win screen hides the difficulty picker. Changing difficulty on the start screen ends the run. *Decision:* those two modes use the hard question pool (the request didn't say which questions they use).
- The HUD shows hearts for the lives left.

### Level locks (v0.6)
- Levels unlock as they are reached (winning level N unlocks N + 1); locked levels are greyed out with a lock. Unlocks are saved in the browser.
- Testing buttons on the start screen: **Level locks: On/Off** (bypass, which also lets Expert/Scholar start at any level) and **Reset unlocked stages**.

### Winning and losing
- Required animals default to **every animal in the level**; a level may list `requiredSpecies` to allow decoys.
- The level is won when every required animal has boarded. Queued animals count as not boarded.
- The level is **lost** when a predator eats an animal. Softlocks are still possible, so **Restart** is always available.

---

## 2. Architecture

```
┌──────────────────── src/game (Phaser + DOM) ────────────────────┐
│ Ui (DOM: menu, HUD, question, win, keyboard)                    │
│ BoardScene (Phaser: board, pieces, tap input, animations)       │
│        │ actions                     ▲ { state, events, reset } │
│        ▼                             │                          │
│ GameController — holds GameState + UI-only selection            │
└────────────────────────────┬────────────────────────────────────┘
                             │ pure function calls
┌──────────────────── src/core (pure TypeScript) ─────────────────┐
│ applyAction(state, action, ctx) → { state, events }             │
│ movement · gates · boarding · spawning · predators · win ·      │
│ questions · level                                               │
└─────────────────────────────────────────────────────────────────┘
```

- **Core is a pure reducer.** `applyAction` never mutates; it returns a new state plus events (`moved`, `blocked`, `merged`, `boarded`, `spawned`, `questionAsked`, `questionAnswered`, `questionCancelled`, `predatorMoved`, `eaten`, `lost`, `won`). The renderer animates events and never makes rule decisions.
- **Questions are a paused state**, not a callback: a move needing an answer returns state with `pending` set.
- **Randomness is seeded** and stored in state (`rngState`), so tests are deterministic. The controller uses a fresh seed each play.
- **Real time stays outside the core.** `GameController` owns the patrol timer and dispatches `tick`; tests drive ticks explicitly.
- **Selection is UI state** (in `GameController`), since it affects no rule.
- **Restart** = rebuild from level data.
- **Boundary enforcement:** `boundary.test.ts` fails if any file in `src/core` imports Phaser, the game layer, `window` or `document`. (Chosen over an ESLint rule to avoid adding a linter dependency just for this.)

### Move resolution order
1. Reject if level won or lost, question pending, or piece missing.
2. Out of bounds / wall / void → blocked.
3. Predator in the target cell → eaten, level lost.
4. Occupancy → blocked or merge target.
5. Gate checks (exit of source, then entry of target) → pause with a question.
6. Commit move (merge if needed).
7. Boarding.
8. Spawns.
9. Win check.

`tick`: ignored unless playing with no question open; each patrolling predator (in id order) takes one step and eats any animal on its new cell.

### Change from the original proposal
- Menus, HUD, question and win dialogs are **DOM overlays** rather than Phaser scenes. HTML handles text wrapping, font scaling, focus and screen readers far better than canvas text, and behaves well inside a mobile wrapper. Phaser renders only the board.

### Rendering and responsiveness
- One Phaser scene fills the area below the HUD. The canvas is rendered at device-pixel resolution and zoomed back to CSS size (crisp on high-DPI phones). A `ResizeObserver` re-fits the board on every size change (rotation, address-bar changes).
- Cell size = largest that fits, capped at 96 CSS px. The validator caps boards at **12 × 16** so cells stay tappable on phones.
- **Animal icons** are pre-rendered into one atlas (`src/assets/animals.png`, 192 px frames) by `scripts/generate_icons.py`, so they look identical on every device. Each species has a **solo** icon (round badge) and a **pair** icon (gold-rimmed pill, two animals facing each other, heart). The predator has its own spiky red badge. Artwork comes from Noto Color Emoji (SIL Open Font License 1.1) and is a placeholder that can be swapped by regenerating the atlas.
- 25 species have icons: monkey, cat, dog, bear, elephant, horse, deer, sheep, goat, pig, rabbit, kangaroo, giraffe, rhinoceros, hippopotamus, crocodile, eagle, raven, plus lion, zebra, penguin, cow, tiger, frog and owl.
- Menu and win dialog show an inline SVG **ark** illustration (replaced the v0.1 rainbow).

### Input
- **Tap/click** a piece to select it; tap an adjacent empty cell (or a matching single) to move there. Tap the selected piece again or empty space to deselect.
- **Keyboard:** arrows/WASD move the selected piece, Esc deselects, R restarts, 1–4 answer questions, Esc cancels a question.

---

## 3. Data model (src/core/types.ts)

```ts
type Coord = { x: number; y: number };            // x→right, y→down, (0,0) top-left
type Cell =
  | { kind: 'void' } | { kind: 'wall' } | { kind: 'floor' } | { kind: 'boarding' }
  | { kind: 'gate'; gateId: string } | { kind: 'spawn'; spawnId: string };
interface Board { width: number; height: number; cells: Cell[] }   // row-major
interface Animal { id: string; species: string }
interface Piece { id: string; pos: Coord; members: [AnimalId] | [AnimalId, AnimalId] }
interface GateDef { id: string; check: 'enter' | 'exit' | 'both'; difficulty?: Difficulty }
interface Question { id: string; difficulty: Difficulty; prompt: string; choices: string[]; correctIndex: number }
interface PendingQuestion { questionId; gateId; phase: 'exit' | 'enter'; move: { pieceId; dir }; remaining: GatePhase[] }
interface Predator { id: string; pos: Coord; route: Coord[] /* empty = stationary */; routeIndex: number; heading: 1 | -1 }
interface LevelData {
  id; name; intro?; map: string[];
  patrolDuringQuestions?: boolean; patrolIntervalMs?: number;
  gates?: (GateDef & { at: Coord })[];
  spawns?: { id; at: Coord; queue: AnimalId[] }[];
  predators?: { id; at: Coord; route?: Coord[] /* starts at `at` */ }[];
  animals: Animal[];
  initialPieces?: { animal: AnimalId; at: Coord }[];
  requiredSpecies?: string[];
}
interface GameState {
  levelId; board; gates; animals; animalStatus /* queued|active|boarded|eaten */;
  pieces; predators; patrolDuringQuestions; spawnQueues; spawnAt; required; difficulty;
  pending; recentQuestionIds; rngState; moveCount; status /* playing|won|lost */;
}
type Action = move | answer | cancelQuestion | tick;
```

- Occupancy is **derived** (`pieceAt`), never stored twice.
- Species are **data** (`src/data/species.json` holds name, emoji source and badge colour; `animal-icons.json` maps each to its atlas frames); rules only compare species ids.
- `moveCount` is tracked but not displayed (scoring is deferred).

---

## 4. Board shapes

Levels are authored as ASCII maps in `src/data/levels/*.json` (loaded in filename order):

| Char | Cell |
|---|---|
| (space) | void |
| `#` | wall |
| `.` | floor |
| `B` | boarding |
| `G` | gate (defined in `gates[]` by coordinate) |
| `S` | spawn (defined in `spawns[]` by coordinate) |

Ragged rows are padded with void. Predators are placed by coordinate in `predators[]` (they are not map characters, because a patrolling predator does not belong to one cell). Example (`03-heart`):

```
 ###   ### 
#S..# #..S#
#...###...#
#.........#
#####G#####
 #.......# 
  #.....#  
   #.G.#   
    #B#    
```

**Validator** (`validateLevel`, run in tests and before every build): unknown characters; board size cap; one-to-one `G`/`S` ↔ definitions; duplicate or unplaced animals; animals starting on walls, boarding cells or the same cell; odd counts of a required species; no boarding cell; animals that cannot reach any boarding cell (flood fill: gates passable, stationary predators blocking); predators on walls, boarding cells or animals; patrol routes that jump, don't start at the predator, or overlap another predator's; warnings for missing question difficulties.

Future importers (PNG pixel-colour → cells, Tiled) only need to output `LevelData`.

---

## 5. Prototype scope

### Shipped in v0.6
- All rules in §1; 20 levels (v0.1's *Two by Two* tutorial level was removed; its controls hint moved to level 1):
  1. *Arrivals* — spawn queue; teaches controls.
  2. *The Question Gate* — enter gate, two spawns.
  3. *A Heart for Every Kind* — heart silhouette, exit gate + enter gate.
  4. *Mount Ararat* — new. Two peaks with spawns whose partners arrive on opposite sides; an enter gate and an exit gate lead down to a shared valley. Six animals, six questions, similar navigation to level 3.
  5. *A is for Ark* — letter-shaped board, mixed arrivals, parking; a **stationary wolf at E6** (column 5, row 6 = x 4, y 5) in the middle of the crossbar. **IN gates at C7 and G7** (v1.0) at the tops of the two legs.
  6. *Wolf Crossing* — new. A T overlapping a +: two horses start at the ends of the T's bar and merge at its middle; a **wolf patrols the +'s horizontal arm**, back and forth through the centre; the ark is at the bottom.
  7. *The Gatefield* (v0.3) — an 11 × 11 square with the ark in the bottom-right corner. 14 IN gates sit in three diagonal bands between the start and the ark, so every route must cross a gate in each band. 8 stationary wolves are sprinkled through the field, some in the bands. One pair of kangaroos: one starts in the top-left corner, the tile farthest from the ark (16 steps); the other starts at the top right, 9 steps away (over halfway).
  8. *The Narrow Way* (v0.3) — a single column. Two deer start mid-column and meet in two moves; one IN gate below them stands between them and the ark. A wolf walks down from the top (through the gate, and back) at one step every 1.3 s and keeps moving during questions. A quick correct answer wins; a slow or wrong one usually gets the pair caught.
  9. *Two Roads* (v0.6) — two paths to the ark. West: a shield pickup three tiles before a wolf that blocks the corridor. East: three IN gates, with a hunting wolf that wakes when the goats line up with it after the second gate.
  10. *Bramble Patch* (v0.6, checkpoint) — introduces thorns: a patrolling wolf crosses the field above a row of thorn bushes whose two gaps (C6, G6) are IN question gates (v0.8.1), so crossing the hedge costs a question or a thorn struggle; four animals arrive from one spawn.
  11. *The Wolf Fence* (v0.6) — a row of six stationary wolves with one IN gate; two shield pickups. Cats take the gate, dogs shield through the fence.
  12. *The Hunter* (v0.6) — a hunter sleeps in a den with gate windows; once it sees the bears it follows them. Every route to the ark crosses a full row of thorns, with a shield just before it.
  13. *Countdown* (v0.6) — a single column: two gates, a shield between them, and a wolf walking down that keeps moving during questions (one step every 1.2 s).
  14. *Thorn Maze* (v0.6) — the ark sits in the middle of a maze; reach it through a thorn bush, a side gate, or a thorn tile below, around two stationary wolves. A **hunting wolf at D4** (v0.8.1) wakes when an animal lines up with it, which the top thorn route does at once; the east gate route never lines up with it. Once awake it follows animals out through the thorns towards the spawn, so the top route is a real risk for the second pair.
  15. *All Aboard the Ark* (v0.6, checkpoint) — finale: patrolling wolf, two gates, thorns on the west road, and on the east road a shield and a hunter in the tunnel. v1.0 adds IN gates **before each of the last two thorns** (B11 and D11, the bottom-left corner and between the thorns) and in the **bottom-right corner** (J11), so both roads end with questions.
  16. *The Raven* (v0.9) — introduces **decoys**: a raven (not required, `requiredSpecies`) sits in the one-wide shaft to the ark and must be moved aside into an alcove; the pen's door is an IN gate (an OUT gate until v1.2). Eagles and cows. A breather after the finale-style level 15.
  17. *The Lions' Den* (v0.9) — two wolves patrol two rows in opposite directions through a pillared hall; wait in the pillar gaps between the rows and cross when clear. Lions and monkeys. From v1.0 the lions are predator allies: a lion caught in a wolf's row starts a power struggle instead.
  18. *Sleeping Wolves* (v0.9) — two sleeping hunters. Walls cut their lines of sight so that the quick road through the middle wakes one, while the west road (with a thorn) stays hidden. Zebras and giraffes. v1.0 adds an IN gate in **each corner** (B2, J2, B10, J10).
  19. *Forty Days and Nights* (v0.9) — the wolf walks straight up and down the middle road through both gates and **keeps moving during questions**; step aside in the middle room as it passes. The side lanes avoid it but each has two thorn bushes. Elephants and horses.
  20. *The Door in the Side* (v0.9, rebuilt v1.2 and v1.3, checkpoint) — finale, after Genesis 6:16: the ark rests mid-plain with one door, on its south side. Three arrival points, a ring wolf passing the door, a raven on the doorstep, a sleeping wolf on the south road, thorns, a shield and five gates. Tigers, deer and owls.
- 259 questions: the original 21 (Noah's ark and animal trivia) plus 238 on Genesis 1–9 added in v0.4 (72 easy, 136 medium, 51 hard in total). Every Genesis question stores its verse in a `source` field (not shown in game). The review of the source list, including the 18 corrected items, is in `docs/QUESTION_REVIEW.md`.
- **v0.7:** 468 more questions on Genesis 1–11 (117 easy, 234 medium, 117 hard; ids `g11-…`), bringing the bank to **727** (189 easy, 370 medium, 168 hard). Each stores its verse(s) in `source`. All appear in the Question log automatically and are drawn at gates by difficulty. Expert and Scholar use the hard pool, so they now draw from all 168 hard questions. The new set is exported to `docs/genesis-1-11-questions.csv` (Difficulty, Question, Correct answer, Verse reference(s)); how it was checked is in `docs/QUESTION_REVIEW.md`.
- Start screen with difficulty picker, level list and **Question log** (v0.5); HUD with level name, aboard count, Levels and Restart; question dialog with right/wrong feedback; win dialog with Next / Play again / All levels; "Caught!" dialog with Restart level / All levels.
- Responsive layout, tap + keyboard input.

### Question log (v0.5)
- Opened from the start screen. Lists every question with its four choices, the correct answer in green (same style as a correct answer at a gate) and, in its own space at the top right of each card, the Bible passage it is based on (e.g. "Genesis 8:22"). The 10 animal-trivia questions show "General knowledge".
- Filters: All / Easy / Medium / Hard, with a "x of y questions discovered" count.
- A question is **hidden by default** and is added to the log once the player has seen its answer at a gate (answered correctly, or answered wrongly and shown the right answer).
- Testing buttons: **Reveal all** shows every question; **Hide all / reset progress** returns to the default state.
- Progress is stored in the browser's localStorage, so it lasts between visits on the same device and browser only. If storage is blocked, progress lasts until the page is reloaded.

### Small additions made for playtesting (not in the original request)
- **Move hints:** dots on cells the selected piece can move to, a ring on a valid merge partner. Reason: on small screens players need to see what is tappable.
- **Spawn queue count badge** on each spawn point. Reason: without it a player can't plan around animals that haven't arrived.
- **One-line intro hint** per level (dismissible, hides on first move). Reason: playtesters have no tutorial otherwise.
- **`?debug` URL flag** exposes `window.__ark` for inspecting state during playtests.
- **Predator extras (v0.2):** red-tinted patrol track, a slow "breathing" pulse on predators, and glimpses of the predator and its victim inside the fight cloud. Reason: players need to see where danger is and what happened.

### Deferred
- Swipe input (likely first follow-up for phones); undo; move counter / stars / par.
- Sound, music, richer animation, real art.
- Saved level progress and level unlocking (question-log progress is saved since v0.5).
- Swipe input (thorn struggles currently use taps on a neighbouring tile or the keyboard).
- Pan/zoom for boards larger than 12×16; PNG/Tiled importers; level editor.
- Softlock detection, hints, solvability checker.
- Gate persistence options; male/female matching.
- Predator variety (other species, chasing behaviour), per-predator speed, a turn-based patrol option.
- Capacitor packaging, localisation, analytics, offline font bundling (the Fredoka web font falls back to system fonts offline).

### Sound and music (v0.8)
All audio is **synthesised in the browser** with the Web Audio API (`src/game/audio/`), so there are no sound files to download, license or bundle, and the music loop is exactly seamless. Phaser's own sound system is switched off.

- **Animal calls.** Tapping an animal to select or deselect it plays its call (taps that move an animal don't). Each species has a short stylised call, at most about 0.7 s: moo, baa, meh, meow, woof-woof, oink-oink, whinny, trumpet, growl, roar, ooh-ooh-ah-ah, hoo-hoo, ribbit, honk, kee-kee-kee, kraa and so on. Quiet animals get a fitting soft sound (a rabbit's squeak and thump, a giraffe's hum and snort, a kangaroo's chuffs). Each play varies the pitch by about ±6% so repeats don't sound identical, and taps less than 0.15 s apart don't stack.
- **Loudness balance.** Each call was rendered offline and measured; `CALL_LEVEL` in `animals.ts` brings them to a similar loudness (high, piercing calls set slightly lower).
- **Menu buttons.** A soft click plus a "ting" that glides up a fifth (G5→D6). Every button gets it automatically through one listener in `Ui.bindSounds`.
- **Closing a menu.** The same sound gliding down (D6→G5). Used for buttons marked `data-sfx="close"` (✕ on the question log, "Got it", "Not now"), for Esc, and for tapping outside the question card. *Decision:* buttons that move on to another screen (Play, Next level, All levels) count as choices and rise.
- **Choosing a difficulty.** A warm hum (two slightly detuned voices) under a round, low "ding". The ding is lower for harder modes: Easy E4, Medium D4, Hard C4, Expert A3, Scholar G3.
- **Music.** A slow (66 bpm), gentle piano piece in F major with a soft bell on every other bar, 16 bars (about 58 s) that loop seamlessly. It is written out as notes and played by a piano-like and a bell-like synth with a soft hall reverb, slight timing and touch variation, and the top end rolled off so it sits quietly behind the game. It fades in over 3 s.
- **When sound starts.** Browsers only allow audio after the player interacts, so audio starts on the first tap, click or key press. Audio pauses while the tab is hidden.
- **Switches.** "Music" and "Sound effects" on/off buttons at the bottom of the start screen, remembered on the device. *Added beyond the request* so players can silence the looping music without muting the whole tab.

---

## 6. Tests

`npm test` (Vitest, Node, no browser) — 228 tests:

- **movement** — orthogonal steps, walls, grid edges, void holes inside the bounding box, unknown pieces, immutability, move count.
- **merge-boarding** — merge, mismatch, pair-full cases, boarding rules, merge-on-ramp, ramp reuse, win conditions, decoys, no moves after win.
- **spawning** — release at start, waiting on occupied spawn, empty queues, parking on spawn, no early win with queued animals.
- **gates** — enter/exit/both behaviour, correct/wrong/cancel, pending blocks moves, no question for blocked moves, merge onto an animal on a gate, adjacent gates (order, partial failure), pairs ask once, difficulty override, empty bank.
- **questions** — difficulty filter, recency, LRU fallback, nearest-difficulty fallback, determinism, history cap.
- **levels** — level order; every shipped level validates; every species used has icons; question bank valid, with no repeated prompts and a verse for every Genesis question; **scripted solution for every level wins at all three difficulties** (Wolf Crossing's script includes patrol ticks); a mistimed crossing in Wolf Crossing loses; The Gatefield's shape, gates, wolves and start distances; The Narrow Way's layout and that waiting at the gate gets the deer caught; parser and validator error cases; levels 16–20: the raven is left on the board when the level is won, a mistimed crossing in The Lions' Den is caught, Sleeping Wolves' middle road wakes a wolf while the west road doesn't, Forty Days' wolf route runs through both gates, and the finale's west road wakes the sleeper. Solutions for levels with moving wolves tick about every 3 moves, a realistic pace; Forty Days' middle road was also checked with 3–5 wolf steps passing during each question, and every answer speed had a winning line.
- **predators** — hurry-warning step counts (live countdown, patrol direction, nearest of several wolves, hidden outside the zone, when patrols freeze, and with no question open), walking through gates without questions, moving during questions only when the level allows it (and catching the waiting animal), stationary catch (single and pair), no question before a catch, no actions after a loss, restart state, spawn blocked by predator, ping-pong patrol, predator stepping onto an animal, crossing behind a predator, freeze during questions, validation of routes and placements.
- **allies** (v1.0) — lions and tigers are the allies; walking into a wolf or being stepped on starts a struggle; enough pushes in time drive the wolf off and play continues; running out of time loses; a pair needs fewer pushes; moves and ticks do nothing during a struggle; a shield still comes first and non-allies are still caught; a struggle closes an open question. (The test helper's "l" animals are now lambs, so older tests still check ordinary catching.)
- **mechanics** (v0.6) — shields (pickup, walking through a wolf once, 8 s expiry, patrol contact, merge keeps the longer shield, timer pause rules, validator), thorns (trap, 4 inputs with no move on the freeing one, struggles count as moves, wolves catch trapped animals, merge in a bush), hunters (sight blocked by walls, chasing along shortest paths, never onto the ark, hurry-warning distance, spotting at level start).
- **run** (v0.6) — lives per difficulty, speed factors, checkpoint positions for each mode, retry vs back-to-checkpoint, Expert/Scholar start at level 1, lives carry over.
- **boundary** — core imports nothing from Phaser/DOM/game layer.
- **audio** (v0.8) — every species has a call and a loudness setting; every difficulty has a ding, lower for harder modes; the music stays in F major, inside the loop and in time order.

Audio itself was checked by rendering every sound offline in Chromium (length, peak, loudness, and loudness across the music's loop point).

Vitest's persistent module cache is turned off (`fsModuleCache: false`) because it could keep a stale list of levels, so a new level would be skipped by the tests and by the build's validation step.

Manual playtest checklist: iPhone Safari, Android Chrome, desktop Chrome/Firefox/Safari; portrait and landscape; rotate mid-level; answer wrong then right; restart during a question.

---

## 7. Project structure

```
noahs-ark/
├─ index.html                 # DOM overlays + game container
├─ DESIGN.md
├─ vite.config.ts             # base './', Vitest config
├─ vercel.json                # static Vite build → dist/
└─ src/
   ├─ main.ts                 # boots Phaser + UI, DPR scaling, resize
   │  (core/run.ts holds the lives, checkpoint and difficulty rules)
   ├─ core/                   # PURE TypeScript — no Phaser, no DOM
   │  ├─ types.ts  coords.ts  board.ts  rng.ts  index.ts
   │  ├─ engine/   applyAction.ts movement.ts gates.ts boarding.ts spawning.ts predators.ts win.ts
   │  ├─ level/    parseLevel.ts validateLevel.ts
   │  ├─ questions/selectQuestion.ts
   │  └─ __tests__/            # Vitest suites + helpers (ASCII-picture levels)
   ├─ game/
   │  ├─ GameController.ts     # state holder, selection, tap logic
   │  ├─ scenes/BoardScene.ts  # rendering + animation
   │  ├─ view/layout.ts        # cell size and coordinate mapping
   │  ├─ view/timing.ts        # animation and patrol timings
   │  ├─ audio/                # synthesised sound: AudioEngine, animals, uiSounds, music, synth
   │  └─ ui/Ui.ts, styles.css  # DOM overlays + keyboard
   ├─ assets/animals.png      # generated icon atlas
   └─ data/
      ├─ index.ts              # loads levels + questions
      ├─ species.json          # species names, emoji source, badge colours
      ├─ animal-icons.json     # generated: atlas frame per species (solo/pair)
      ├─ species.ts            # display lookups
      ├─ questions.json
      └─ levels/01-…20-*.json
scripts/generate_icons.py      # rebuilds the atlas (Pillow + Noto Color Emoji)
tools/simulate.ts              # Expert run simulator (npm run simulate)
```

### Commands
```
npm install
npm run dev        # local dev server
npm test           # rules test suite
npm run simulate   # Expert simulations (see §1)
npm run build      # validate levels → typecheck → production build in dist/
python3 scripts/generate_icons.py   # after editing species.json
```

Deploy: import the repo in Vercel (framework: Vite), or `npx vercel` from the project folder.
