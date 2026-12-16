# Two By Two — Noah's Ark Sorting Puzzle: Design

Status: **playtest prototype (v1.65)**. This document records the rules as implemented, the architecture, the data model and what is deliberately deferred. Sections marked *Open decision* use a default that playtesting should confirm or change.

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

### v1.56–v1.64 made live (v1.65)
Every change tried in the testing build since v1.56 is now in both builds. The builds differ again only by the testing tools: the TESTING tag, Level locks, Audio check, Reveal all / Hide all and `?debug`.
- Now in live:
  - Tap/Click wording; the question card's ✕.
  - The legend in the bottom right corner (14 px up in live, 36 px in testing to clear the TESTING tag).
  - ☰ top right with ↻ under it; the darkened quick wheel, on top.
  - The one swipe rule, with the call on a swipe; quieter mouse drags; no move dots.
  - The coach's walking merge line and "Move".
  - The Questions screen changes; no "Press P to resume"; no sideways scroll on narrow phones.
  - The ark in its waves; its jiggle, bwoop and idle ripple; the sunny Easter egg.
- **Code:**
  - The `if (TESTING)` gates around these are gone.
  - Their styles moved from `testingStyles.ts` to `ui/extras.css`, scoped to `body.ark-ui` (a class on `<body>` in index.html) so every rule keeps the weight it had as a testing rule.
  - `testingControls.ts` is now `uiExtras.ts` (`mountTestingControls` → `mountQuestionClose`).
  - Move dots are switched off by a constant (`SHOW_MOVE_DOTS` in BoardScene).
- **Checked in the live build:** no testing tools in the page. On a computer: Click wording, ☰ at the top right with ↻ under it, the legend at the bottom right, and the Questions screen. On a phone: Tap wording, no sideways scroll, and the coach saying "Move". The Easter egg works. No errors.

### The ark's jiggle is the ark's own (v1.64)
- **Testing build:** a press on the start screen's ark (and its idle jiggle) squashes and stretches only the ark itself, standing on its keel, with a selected animal's shape and timing. The water stays still; before, the whole picture squashed, water included.
  - The ark's drawing is wrapped once in its own group (`.ark-squash`) inside the rocking group, so the squash and the rocking don't fight over one transform.
  - The picture's clip has room above it for the stretch, so the mast isn't cut off.

### Reset brings the rain back; the cover ark bigger still (v1.63)
- **Testing build:** Reset progress now switches a sunny start screen back to rain, as well as making the Easter egg ten taps again.
- **Cover:** the ark is 350 px wide (was 300) and sits another 22 px lower, so the front waves cover the bottom of the hull. 2.0 MB.

### Cover: a bigger ark, lower in the waves (v1.62)
- `public/cover.png`: the ark is 20% bigger (300 px wide on the 800 × 420 cover, was 250) and sits 18 px lower, deeper in the sea. Everything else is unchanged. 2.2 MB.

### The ark bwoops, jiggles and ripples (v1.61)
Testing build unless noted.
- **Each press on the start screen's ark:**
  - The ark gives a selected animal's squash and stretch (squash.ts's shape, 0.6 s, standing on its keel).
  - It goes "bwoop": a round bubble rising in pitch with a little pop at the end, a touch higher with each press up to the tenth. Played at the sound effects' level, and only with sound effects on.
- **The switch:** only the change to sunshine plays the sparkle; going back to rain is quiet (the bwoop still plays).
- **Idle:** left alone, the ark jiggles every 8–16 s (less often than the animals' 4–11 s idle moves), never within 4 s of a press, and only while the start screen shows. Each jiggle sends the v1.16 retry ripple out round it, behind the ark: a water-blue ring with a white one just inside, 0.65 s. Off with reduced motion.
- **Cover:**
  - The ark has no water of its own. It floats on the start screen's sea, between the back and front waves, low in the middle, so the front waves cover its keel. It rocks as before, with the beams and glow behind it.
  - The second elephant moved to the top middle to make room.
  - 2.2 MB, same seamless 6 s loop.

### Sunny Easter egg, no move dots, wheel on top (v1.60)
Testing build unless noted.
- **Ark pictures:** the lighter back wave rises too (baseline y 86 → 78), so its crests show above the front wave. Same rolling animation. The cover matches.
- **Swiping an unselected animal** (touch screens) now plays its call, as a tap would. Mouse drags already did, from the press.
- **No dots** on the empty squares round the selected animal. The merge ring (and the blue ring for a shielded walk through a wolf) stays.
- **The wheel's buttons are on top of everything but the ☰:** the HUD stops being a stacking context while the wheel is open, the wheel sits at z 46 and the ☰ at 47, so the title can't show over the buttons.
- **No sideways scrolling on the start screen:** on narrow phones (360 px) the top row (Questions, music, sound, difficulty) was wider than the panel, so the menu scrolled sideways. The panel now keeps inside the screen (`box-sizing: border-box`), the row wraps if it must (tighter padding under 400 px), and the menu only scrolls up and down. The live build still has the old row.
- **Easter egg** (`mountSunnyEgg`):
  - Ten taps or clicks on the start screen's ark make the start screen sunny: a clear blue sky, faint white clouds, lighter blue water and no rain. Each tap squashes the ark a little, and the switch plays the grand sparkle.
  - Ten more switch it back. Once found, one tap switches.
  - Saved as `two-by-two:sunny` (`{ sunny, found }`), which the VAYIKRa bridge carries across devices.
  - Reset progress makes it ten taps again; the sky stays as it is.
- **Cover:**
  - Uses the game's own badges.
  - Three pairs are already merged (giraffes, zebras, sheep, in the gold pair pills with a heart). Two elephants and two monkeys are still apart.
  - All bob and sway at their own phases, clear of the bottom-left and bottom-right corners.
  - 2.1 MB, same 6 s loop.

### The ark sits in the waves; a livelier cover (v1.59)
- **Testing build:** the ark pictures' front wave (start screen and level complete card) rises over the bottom of the hull (`raiseArkWater` in `ui/testingControls.ts`; the wave's baseline moves from y 94 to 83 of 104), so the ark sits in the water. It keeps rolling as before.
- **Cover (`public/cover.png`, used by the VAYIKRa app):** an APNG, 800×420, 48 frames at 8 a second, a 6 s loop that joins up exactly.
  - Shorter, sharper beams: 12 hard-edged rays, fading out by about 215 px.
  - The start screen's background waves and the ark's own water roll as in the game, and the ark rocks. Each animation runs a whole number of cycles per loop (the background waves a little faster than in the game, to fit), so the loop is seamless. Rain and clouds hold still.
  - The ark's front water rises over the hull, as in the testing build.
  - Five pairs (giraffes, elephants, zebras, monkeys, sheep) are scattered round the ark, each bobbing and swaying at its own phase. None sit in the bottom-left corner, where the app writes the game's name.
  - 2.1 MB.

### One way to swipe, a darkened quick menu, quieter mouse drags (v1.58)
Testing build only.
- **One swipe rule** (replaces v1.57's One-Touch / Free Swipe choice):
  - A swipe that starts on an animal moves that animal, whether or not it was selected.
  - A swipe that starts anywhere else moves the selected animal.
  - It applies to touch swipes and mouse drags alike.
  - The settings gear, the settings card and the demonstrations are gone (`ui/settings.ts` removed; the question card's ✕ moved to `ui/testingControls.ts`).
  - On touch screens the first coach hint is always "Move", with the touch-and-swipe gesture.
- **Mouse drags call once per selection:**
  - A press on the already selected animal, or on an empty square not next to it, now waits for the release. If it was a drag, the animal moves, with no deselect and no call. If it was a click, it does what a click always did (deselect with the call, or deselect on an empty square).
  - A press on another animal still selects it with its call at once, so dragging a new animal calls once. Clicking a square next to the selected animal still moves it straight away.
- **Quick wheel:**
  - The whole screen darkens while it's open; the title and ↻ dim with it, and only ☰ (now ✕) stays bright. ↻ can't be pressed while the wheel is open.
  - Music, sound and exit sit 140 px out, at 12°, 43° and 74°, so they clear ↻.
  - The level was already paused while the wheel is open (checked: Wolf Crossing's wolf doesn't move with the wheel open, and moves again once it closes).

### Settings and One-Touch movement, menu in the top right (v1.57)
Testing build only. The live build has none of this code.
- **Question card:**
  - After a wrong answer the card no longer says "…outside the card to go back to your animals". A wooden ✕ now sits in the card's top right corner, over the padding, so nothing moves.
  - Tapping or clicking outside the card still closes it.
  - The remaining line is "Tap this card for a new question." on touch screens and "Click this card or press Space for a new question." with a mouse.
- **Legend:** pinned to the bottom right by its bottom edge only, at its own size. The v1.56 rule could stretch it from top to bottom; it now uses `top: auto !important`.
- **☰ and ↻:** ☰ sits in the top right corner with ↻ just under it. The title stays centred, and the top bar is a little taller (110 px) so ↻ clears the board.
- **Quick wheel:** fans round the top-right corner with four buttons, 140 px out at 10°, 33°, 57° and 80°: music, sound, **settings** and exit.
- **Settings** (`ui/settings.ts`):
  - A wooden gear next to the music and sound buttons on the start screen, and in the quick wheel. A level stays paused while settings opened from the wheel are open.
  - One choice, how animals move on a touch screen:
    - **One-Touch** (the default): swipe an animal the way it should go. The swipe has to start on the animal and nothing needs selecting first; a swipe that starts on no animal does nothing.
    - **Free Swipe:** the old way, tap an animal to select it and then swipe anywhere.
  - Choosing either shows a short looping demonstration: a 3 × 2 board, a monkey and the coach's hand. One-Touch touches the monkey and drags it a square. Free Swipe taps it (it lights up), then swipes lower down and the monkey moves.
  - Saved as `two-by-two:settings`, which the VAYIKRa bridge carries to other devices.
  - On a computer, a note explains that these choices are for phones and tablets. Mice and keyboards work as before.
- **Coach on touch screens with One-Touch:** "Select, then move" becomes "**Move**". The hand touches the animal and swipes it one square, with no tap first.
- **"Press P to resume"** is gone from the pause card.
- **Questions screen:**
  - "Question not yet discovered." now ends with a full stop.
  - The count is bold, and the number found is coloured from orange through yellow to green as it nears the total, and gold once every question is found (the win card's colours; `nearColour` moved to `ui/colours.ts`).
  - "+ New collection" is a green button with a dark green dashed outline.
  - Recently Played comes between Favourites and Undiscovered.

### Device wording, legend corner, a walking merge line; new cover (v1.56)
Testing build only, apart from the cover.
- **Words that fit the device** (`ui/deviceWords.ts`):
  - On a touch screen (main pointer coarse), the question card says "Tap anywhere to continue." and "Tap this card for a new question." There is no "press Space", since phones have no keyboard.
  - With a mouse, it says "Click anywhere or press Space to continue." and "Click this card or press Space for a new question. Click outside the card…".
  - The Questions screen's "Tap again to delete…", "Tap the ☆…" and "Tap "Add to collection"…" also become "Click" with a mouse.
  - The live build keeps "Tap" everywhere and none of this code.
- **The keyboard legend sits in the bottom right corner** (above the TESTING tag), instead of under the top bar.
- **The coach's "Merge" line walks the squares.** The hand and dotted line follow the shortest walk to the match in orthogonal steps (`walkPath` in `tutorial/coach.ts`, the fewest turns among the shortest walks), turning at corners. It no longer goes straight across. With no walk, it draws an L.
- **Undiscovered questions** read "Question not yet discovered". If the question came up recently but wasn't answered, it adds "It came up recently but wasn't answered."
- **Cover (`public/cover.png`, both builds, used by the VAYIKRa app):**
  - No title, since the app prints the name under the picture.
  - The ark glows, with 12 soft golden beams slowly turning behind it.
  - It is an animated PNG (APNG, 800×420, 24 frames at 8 a second, a 30° turn that loops seamlessly, 1.7 MB), so places that only show still images show the first frame.
  - The pairs moved up beside the ark, clear of the app's caption.

### VAYIKRa app bridge (v1.55)

Both builds. The game will be published from the vayikra-studios-one GitHub account (repository Two-By-Two) and played inside the VAYIKRa app, which shows it in an iframe and keeps progress with the player's account. Gameplay is unchanged.

- **`src/vayikraBridge.ts`** is Vayikra's bridge file, copied exactly. It does nothing unless the page is inside a frame. Inside the app it posts `ready`, accepts a `load` only from the app's own addresses, and replaces this browser's `two-by-two:` keys when the account's copy is newer (then reloads). Every later save under the prefix is stamped (`two-by-two:vayikra-updated`) and sent as a `save` message 0.4 s later, with `total` and `completed`.
- **`main.ts`** starts it after the menu is built: `startVayikraBridge({ prefix: 'two-by-two:', total: LEVELS.length, completed: completedLevels })`. Starting after the save system loads means start-up housekeeping (`migrate` writing the save version) is not stamped. Otherwise a new device would look newer than the account and overwrite it with empty progress.
- **Every level won is remembered.** `two-by-two:levels` gains `done: number[]`. `levelProgress.complete(n)` runs on every win, the last level included; previously the last level left no record. Older saves without `done` count every level below `highest` as won.
  - `completedLevels()` reads this afresh from storage on each call, as the bridge requires.
  - Reset progress clears `done`.
- The sound settings key `two-by-two.audio` (a dot, not the colon) stays outside the prefix, so volume stays per device.
- **Fonts-ready resize.** It now passes Phaser's sizes with the event. Inside a frame the bare event threw "reading 'width'", which existed before this change but showed only in frames.
- **Publishing.**
  - `.github/workflows/pages.yml` tests and builds the live version, then deploys `dist-live` to GitHub Pages.
  - `base` stays `'./'`: relative paths load the same files at `/Two-By-Two/` as `'/Two-By-Two/'` would, and still suit Vercel and the single-file bundle.
  - `public/cover.png` (1200×630: ark, title, four pairs) is the app's picture of the game.
- **Checked** with a test page that frames the game from another origin:
  - an empty account gets a `save` with `completed: []`, and no stamp is written at start-up;
  - winning level 1 sends `completed: [1]`;
  - a newer account copy (levels 1–4 won) replaces local progress, reloads once (two `ready`s, no loop) and unlocks 5 levels;
  - Reset sends `completed: []`;
  - 0 errors.

### Testing code left out of the live build (v1.54)
The live build used to carry the testing tools hidden (buttons with `hidden`, their click handlers, the audio check panel's code). Now it has none of it:
- **Page:** the Testing box and the Questions screen's Reveal all / Hide all sit between `<!--testing:start-->` and `<!--testing:end-->`; the live build's HTML step (`vite.config.ts`) cuts everything between the markers.
- **Code:** everything testing-only sits behind `if (TESTING)`, a constant the build fills in, so the live build drops it: the "TESTING" tag and its styles (moved from `styles.css` to `ui/testingStyles.ts`), the audio check panel (its numbers moved from `AudioEngine` to `ui/audioCheck.ts`), the `?debug` and `?audiocheck` hooks, and the Level locks, Reveal all and Hide all handlers. "Reveal all" and the bypass switch are now separate functions (`revealAllQuestions`, `setLevelBypass`) so they're dropped too.
- **Checked:** none of "Level locks", "Reveal all", "Hide all", "Audio check", "Restart audio", `__ark`, `audiocheck`, `build-tag`, `btn-bypass`, `data-testing` or the markers appear anywhere in `two-by-two-live.html`; the testing build still has them all, and both play normally.

### Orange Reset progress (v1.53)
- The start screen's **Reset progress** button is orange (Hard's orange, white text). The confirmation's red button is unchanged. Both builds.

### Question wording (v1.52)
- "What did God make to separate the waters above from the waters below?" (Genesis 1:6–8): the correct answer now reads "**The firmament**" (was "An expanse (the sky)"). Both builds.

### A mirrored wolf in Bramble Patch (v1.51)
Both builds.
- **Level 10 *Bramble Patch*** has a second wolf, starting at the right end of the thorn row (H5) and walking the same row as a mirror image of the first: when one steps right the other steps left, so they meet in the middle (E5) and part again. The thorn row is only safe to cross when both are near the ends. New scripted solution (still at a wolf step every 3 moves).
- Validator: predators may share cells only when one is marked `sharesRoute` (new optional field on a level's predator), as the mirror wolf is; otherwise sharing is still an error.

### Custom wolf speeds (v1.50)
Both builds.
- Custom's **Wolf speed** (was "Normal. More choices to come.") is now a four-way picker, relative to Easy's wolves: **Slow** 0.5× (green), **Normal** 1× (yellow), **Fast** 2× (orange), **Unreal** 3× (darker orange). It's coloured and lights up like the between-levels difficulty picker (the chosen one filled, a quick pop). Saved with the other Custom settings (`wolfSpeed`, older saves read as Normal); a Custom run keeps the speed it started with. Wolf steps (and shield timers, which share the clock) take 1/speed of Easy's time per tile.
- The difficulty lines name it: "Slow wolves", "Fast wolves", "Unreal wolves" (Normal says nothing, like Easy–Hard; Expert stays "Faster", Scholar "Swift"). The difficulty menu's Custom line now updates as soon as a Custom setting changes.

### Custom: level 1 checkpoint, held lives buttons (v1.47)
Both builds.
- **Level 1 as a Custom checkpoint:** in Custom → Checkpoints → Custom, level 1 can now be picked like any other level (it used to be greyed out as "always a checkpoint"). When picked, it shows "⚑ Checkpoint" in the level list and in the note under the picker; otherwise it isn't labelled (as in every other mode). Either way a run still restarts from level 1 at worst. Switching to Custom checkpoints starts with level 1 unpicked.
- **Held − / +** for Custom lives: a tap steps once; held for 0.6 s it repeats at 10 lives a second for a second, then 20 a second until let go (1–99). (v1.47 had 5 and 10 after 1 s; v1.48 doubled the rates; v1.49 shortened the wait to 0.6 s.) Enter or Space still steps once.

### Wooden buttons and the quick wheel (v1.46)
Both builds.
- "Question Log" is now "**Questions**" (button, heading, the Custom note).
- **Wooden icon buttons** (`.wood-btn`, icons in `ui/icons.ts`): planked timber with a dark outline and cream line icons, like the walls and the ark. Used for ☰, ↻ (a circular arrow), the music and sound switches, and the wheel's exit.
- **Music and sound** are square wooden buttons on the start screen, between Questions and the difficulty (a note, and a speaker; a slash or ✕ when off, and the button dims). The old "Music: On / Sound effects: On" row is gone. Turning one on pops; turning off plays the closing pop.
- **Quick wheel:** during a level, ☰ turns into ✕ and fans out three wooden buttons on an arc round the top-left corner of the screen (120 px out, at 15°, 45° and 75°), over a soft dark quarter-disc: **music**, **sound**, and **exit** (an arrow out through a doorway, "←]"), which goes back to the main menu with the iris. They spring out from the ☰ one after another. The level pauses while the wheel is open; ✕ or a tap anywhere else closes it and carries on.

### Slow iris out from the start screen; Question Log polish (v1.45)
Both builds.
- **Leaving the start screen for a level**, the iris out is stretched like the slow iris in: 94 frames instead of 23 (same proportions, same 5-frame braking into and out of the stall), so about 3.3 s in all with the black and the 1.5 s iris in. Entering a never-played level from another level keeps the normal iris out (only its iris in is slow).
- **Question Log difficulty filter** (Easy / Medium / Hard) now carries the difficulty colours used everywhere else (green, yellow, orange; the chosen one filled), and plays the pitched difficulty pop.
- **Question Log sounds:** its ✕, Esc and un-favouriting a question play a new closing pop (`popCloseSound`: the pop/squish run backwards, the blip falling and the squish sweeping up) instead of the old falling click. Other closing buttons elsewhere still use the falling click.
- "Question log" is now "**Question Log**" (button, heading, the Custom note).

### Level buttons light up; the pop everywhere (v1.44)
Both builds.
- **Level buttons light up** when chosen: a warm yellow fill, a gold ring and glow, a gold number badge and a quick squash, staying lit while the iris closes (cleared when the start screen opens again).
- **The pop/squish is now the everyday button sound** (`audio.pop()`: the difficulty pop at a middle pitch, randomly one of two). It replaces the v0.8 click with a rising "ting" everywhere that played it: every button with no sound of its own (the default in `bindSounds`), the Sound effects switch turning on, and the P key pausing. Buttons marked to close (✕, Not now, Done, Cancel, Resume, Got it) keep their falling click; choosing a difficulty keeps its own pitched pop; the question log's star keeps its twinkle.

### Eased stalls live, animals centred (v1.43)
- The eased stalls (braking into each stall and getting back up to speed over 5 frames) are now in the live build too, as they were in testing.
- **Animal shapes are centred on the animal:** an emoji's drawing isn't centred in its glyph box (the kangaroo sits up and to one side), and the iris zooms on the middle of the image, so it opened and closed on the edge of the kangaroo's back. Each emoji is now drawn on a scratch canvas, its centre of mass and reach measured, and redrawn so that centre is the middle of the shape image, scaled so the farthest point sits 46% of the way to the edge. This fixes every animal, not only the kangaroo. If no emoji font draws anything, the ark is used. Both builds.

### Slower entrances, eased stalls (v1.42)
- **Both builds:** the iris in takes **1.5 s** (90 frames, same proportions: open to the shape, stall, open out) when entering a level from the start screen, or a level that has never been played before; about 2.1 s in all with the iris out and the black. Restarts, play again, try again, going back to a level already played, and going back to the start screen keep the 1 s transition. Levels played are remembered with the level unlocks (`seen` in `two-by-two:levels`); Reset progress forgets them.
- **Testing build only:** the iris no longer stops dead at a stall or leaves it at full speed. Moving into a stall it travels at a steady speed and then brakes in a straight line to a stop over the last 5 frames (`brakeInto`); moving out of a stall it gets back up to speed over the first 5 frames (`launchFrom`). The live build keeps the v1.40 curves.

### Raven iris shape (v1.41)
- The raven's iris shape is now a drawn silhouette (perched, side-on, beak to the right; `RAVEN_MASK` in `ui/iris.ts`) instead of its emoji. 🐦‍⬛ is a newer joined emoji that older devices draw as a bird and a black square side by side. Other animals still use their emoji. Both builds.

### Iris everywhere, on a set pace (v1.40)
Both builds.
- **Between levels** (Next level, Play again, Try again, back to a checkpoint) the iris now closes on one of the finished level's animals and opens on one of the next level's.
- **Restarting** (↻ or R) closes on one of the level's animals and opens on another, **instead of the v1.16 ripple**. The ripple, drop-in and rewind sound are kept but switched off (`RIPPLE_RETRY = false` in `BoardScene.ts`; `playRetry`, `retrySound`).
- **Pace**, in 60ths of a second: 0 iris out starts → 14 it stalls on the shape (about 42% of the screen's short side) → 18 it snaps shut → **23 all black** → 38 iris in starts → 46 it stalls on the shape → 51 it opens out → **60 finished**. One second in all; the level (or menu) is swapped in at 23 while the screen is black. The level pauses as the iris starts.

### See-through start screen in both builds (v1.39)
- The live build's start screen is now see-through like the testing build's (no cream card or shadow; title, "Levels" and the difficulty line in light text over the scene). Only the testing build's Testing tools keep a card behind them.

### Iris transitions, tidier start screen (v1.38)
Both builds unless noted.
- **Iris transitions** (`ui/iris.ts`): a dark cover with a shape-shaped hole that shrinks to nothing (iris out) or grows from nothing (iris in), via two mask layers combined with `exclude`/`xor`.
  - Start screen → level: iris **out on the ark** (its outline: hull, cabin, roof, mast), a short hold, then iris **in on one of the level's animals**, chosen at random.
  - Level → start screen (☰, Pause's level select, "All levels" on the win or caught card): iris **out on one of the level's animals**, then **in on the ark**. The level pauses as it starts.
  - Animal shapes come from the species' emoji drawn on a canvas, so the hole is the animal's outline. Skipped with reduced motion. (Timing and level-to-level transitions: see v1.40.)
- **Capital letters:** the difficulty lines read "5 lives ♥♥♥♥♥ · Several checkpoints · Faster wolves", "No checkpoints", "Swift wolves", "No questions chosen yet".
- "Rare checkpoints" is now "**Sparse** checkpoints" (one or two checkpoints after level 1).
- Custom's blurb is "Your own custom settings." (v1.49: "Your own custom rules.")
- **Start screen scene:** no ark in the background any more (the menu has its own), and a brighter sky (light grey-blue, clouds at 35%).
- **"Move your progress to another device" removed** (the save-code panel). Progress still saves in the browser; `saveGame.ts` keeps the export/import code and its tests.
- **Reset progress** is a proper button (still asks first).
- **Testing build:** the see-through start screen keeps a cream card behind the Testing tools only.

### Start screen scene, two unlock meters, twinkle (v1.37)
- Custom difficulty's pool note now says "A question in more than one **collection** still counts once" (was "set"). Both builds.
- **Start screen background** (new scenery theme `home`, set whenever the start screen shows): the ark afloat on a grey sea, bobbing and rocking, under a light shower. It reuses the storm level's clouds and rain, softer: lighter sky, clouds at 55%, only the far and near rain layers at half strength and a quarter slower, gentle swells in front of and behind the ark. No lightning and no thunder (thunder only plays on `storm`), and no ambience.
- **The finished level no longer lingers behind the start screen**: the board is hidden while the start screen shows and comes back when a level starts.
- **The start screen's ark** is now the same moving scene as the level complete card (the ark rocking, two layers of water rolling past).
- **Seamless water:** the wave shape repeats every 40 units (a crest and a trough), but v1.33 moved it 20 per loop, so the waves flipped at each repeat. Each loop now moves exactly 40 (back layer 7.2 s, front 4.6 s), so the last frame matches the first.
- **Two unlock meters:** when a level adds to both the any-question count (Expert, Custom) and the hard-question count (Scholar), the level complete card shows a meter for each (the closest locked mode of each kind). Otherwise one meter, as before. In each, the count ticks up from where the level began and "Discover **n** more…" counts down with it.
- **Twinkle:** favouriting a question plays four bright rising notes with a shimmer; un-favouriting plays the soft closing click.
- Scholar's wolves are now "**swift wolves**" (was "very fast wolves").
- **Testing build only:** the start screen's panel is see-through (no cream card or shadow), with the title, "Levels" and the difficulty line in light text so they read over the scene.

### Difficulty pop, menu tidy, level 10 walls (v1.36)
Both builds.
- **Level 10 *Bramble Patch*:** the three thorns above the middle gate (D6, E6, F6) are now walls (`#TG###GT#`), so the way down is through a side gate (C6 or G6) and then along to the middle gate. New scripted solution.
- **Difficulty buttons move:** they lift slightly on hover, squash when pressed, and the chosen one pops (a quick squash-and-stretch, `.diff-pop`) in the difficulty menu, on the win card's picker and on the start screen's Difficulty button. None of this with reduced motion.
- **New difficulty sound:** the hum-and-ding chord (v0.8) is replaced by a soft, bubbly **pop with a wet squish** and a tiny rising second bubble, about 0.12 s, still a little lower for harder modes. Used everywhere a difficulty is chosen: the win card between levels and the difficulty menu. (The menu used to play the plain button sound because it redraws as it's clicked; the sound now goes by the button, not its list.) Its peak is below the menu button's.
- **Question log** button now sits where the "Difficulty" heading was, left of the Difficulty button.
- **Question log:** "Rename" and "Delete collection" are proper buttons (Delete in red text). "+ Collections" is now an **"Add to collection"** button with the plain button look; once the question is in a collection it reads "In 1 collection ▾" and turns **green** (Easy's green).

### Level select, difficulty colours, plain gates (v1.35)
Both builds.

**Level select and difficulty menu:**
- The line under Difficulty reads like "5 lives ♥♥♥♥♥ · several checkpoints" (Expert: "3 lives ♥♥♥ · rare checkpoints · faster wolves"; Scholar: "1 life ♥ · no checkpoints · swift wolves" (v1.37)), with the lives drawn as hearts on the shared heart clock.
- **Checkpoints in words**, not counting level 1: **many** (5 or more), **several** (3–4), **rare** (1–2), **no** (none). Easy/Medium/Hard: several; Expert: rare; Scholar: no. Custom follows its own setting.
- **Wolf speed in words:** "faster wolves" (Expert), "swift wolves" (Scholar; "very fast wolves" in v1.35–1.36).
- Gone: the "Checkpoint" tag on level 1 (it still works as one), "Starts at level 1", "difficulty fixed for the run", and the subtitle "Pair up the animals and lead them onto the ark."
- Blurbs say "Easy/Medium/Hard **question set**."
- Locked difficulties read "🔒 Discover **32** more questions to unlock.", with the number coloured from orange through yellow to green as it nears the goal (the win card's colours), and Scholar's "**hard**" in bold orange.
- **A new padlock** (`lockIcon()`): a bold wood-outlined golden padlock in the game's style, in place of the 🔒 emoji, on locked levels (including levels a mode doesn't let you start at) and locked difficulties.

**Difficulty colours** everywhere a difficulty button appears (the Difficulty button on the start screen, the difficulty menu and the win card's picker), from `[data-difficulty]` CSS variables: Easy green, Medium yellow, Hard orange, Expert a deeper orange, Scholar golden (a gradient), Custom blue. The chosen one is filled; others show the colour on their name or edge.

**Level start:** a new level (not a retry) opens with two of its animals calling, a moment apart (two different species when the level has more than one).

**Gates:**
- Levels 3 and 4's OUT gates are now IN gates, so every gate in the game asks on the way in.
- (v1.36: level 10's middle thorns became walls; see above.)
- Gates no longer say IN: just a bigger "?".
- Level 2 *The Question Gate*: a wall down the middle of the top room (E2, E3, and E4 where the middle gate was), so each animal comes through its own door (C4 or G4) and the pairs meet in the lower room.

**Coach (levels 1–4):** when the hand would draw the merge line but the shortest way to the match goes through a question gate, it shows **Go!** pointing at that gate instead (`firstGateOnPath`). Once through, it goes back to the merge line.

### Live and testing builds (v1.34)
The game now builds in two editions from the same code (`src/env.ts`, `vite.config.ts`):

| | Live | Testing |
|---|---|---|
| Command | `npm run build` / `build:live` → `dist-live/` | `npm run build:testing` → `dist-testing/` |
| Single-file page | `two-by-two-live.html` | `two-by-two-testing.html` |
| Page title | Two By Two | Two By Two (Testing) |
| Testing tools (Level locks, Audio check, the log's Reveal all / Hide all) | hidden (left out entirely since v1.54) | shown |
| `?debug`, `?audiocheck` | ignored | work |
| "TESTING" tag in the corner | no | yes |
| Level locks bypass | always off (even from a pasted save code) | toggle |
| First opening | one-time fresh start: clears every saved `two-by-two` key, then never again (marker `twobytwo-live-start`, outside the save keys so save codes don't touch it) | keeps whatever is saved |

- `npm run bundle` builds both and packs each into one self-contained HTML file in `dist-single/` (`scripts/bundle_single.py`, which replaces the old scratch bundler).
- **Reset progress** (with its confirmation) is a player feature in both builds, now a small link under the save tools instead of in the Testing box.
- `npm run dev` and the tests count as testing. Vercel builds the live edition (`vercel.json`: `build:live`, `dist-live`).
- The published live page keeps the game's existing link; the testing page has its own link. Each page keeps its own saved progress.

### Level overhaul, hunters that give up, the new win card (v1.33)
**Level order** (level numbers below are the old ones, as the request gave them):

| New | Level | Was |
|---|---|---|
| 13 | All Aboard the Ark | 15 |
| 14 | Forty Days and Nights | 18 |
| 15 | Thorn Maze (checkpoint now) | 14 |
| 16–17 | The Raven, The Lions' Den | unchanged |
| 18 | Sleeping Wolves | 19 |
| 19 | Countdown | 13 |
Levels 1–12 and 20 are unchanged in position. Level ids are unchanged, so saved runs and solutions still match. Themes, thunder and ambience follow the level, not its number.

**No more intro pop-ups** on levels 5–20 (the `intro` text is gone from their data; levels 1–4 have the coach).

**Level changes** (all with new scripted solutions found by a breadth-first search over the real engine, with a wolf step at least every 3 moves, and checked at all difficulties):
- 6 *Wolf Crossing*: a pair of sheep starts in two pockets (D5, H5) right above the ends of the wolf's row. They have to step onto the row and get to the shaft (F5) between wolf passes.
- 7 *The Gatefield*: two more pairs, rabbits (B4, J8) and frogs (E9, H5). Eight animals among the wolves.
- 9 *Two Roads*: a pair of dogs in the hall (D4, H4). Only one shield, so one pair takes each road (the solution: dogs by the gates and hunter, goats by the shield).
- 10 *Bramble Patch*: the wolf's row (row 5) is now **all thorns**. The wolf walks over them; an animal crossing gets stuck in its path. The bottom corners are rebuilt: row 7 is `##..G..##` and the bottom row is wall apart from the ark, so the side gates (C6, G6) lead along to the **middle gate (E7)**, which every route now passes. The redundant bottom row is gone.
- 12 *The Hunter*: a wall in the middle of the top row (F2) so the bears can't meet straight away. The hunter's two-row chamber is now one row and the empty bottom row is gone (11 rows instead of 13, so the board shows bigger). Two more pairs: deer (D2, H2) and cats (D4, H4).
- 14 → 15 *Thorn Maze*: the two idle wolves (B5, H10) are now sleeping hunters.
- 15 → 13 *All Aboard the Ark*: the west road gets a gate (B7), a thorn (B8) and a gate (B9) before its old gates and thorns.
- 19 → 18 *Sleeping Wolves*: the wall at I8 is gone.

**Hunters give up** (core, `predators.ts`): a hunter only wakes for an animal in sight *and* within **5 walking steps** (`CHASE_RANGE`), and animals standing on an **arrival point or the ark** are safe: hunters neither wake for them nor chase them. When no unsafe animal is within 5 steps, a chasing hunter **gives up** (`predatorGaveUp` event): the "!" goes, its eyes close, and it **walks back to its den** one step a tick (never into an animal), where its z's start again. It can wake again on the way. Sleeping Wolves' middle road is now survivable at a steady pace.

**Undiscovered questions come up twice as often** (`NEW_QUESTION_WEIGHT`, weighted pick among the not-recently-used questions) on every difficulty except Custom, and in Custom too when the new **Undiscovered** source is chosen (a Custom source made from every question not yet discovered when the run starts).

**Wolves growl** at animals within **3 tiles** (straight-line steps): a low, rough growl, at most once every 3 s per wolf, and only the closest wolf per update so a field of wolves doesn't stack up. Sleeping and homeward hunters don't growl.

**Thorns:** "Stuck!" now stays over the animal, bigger and fully opaque, trembling, and jolts with each struggle until it's free. "Free!" is bigger and brighter, pops in, holds for about half a second, then floats off more slowly.

**Lions and tigers:** "Power struggle!" is now "**BREAK FREE!**" on the board. The card is just a meter that goes from red through orange and yellow to green as it fills, the count ("9 / 14", no "pushes") and the countdown (seconds and a draining bar).

**Wooden walls:** walls are now drawn as three rows of warm planks with grain lines, a lighter top edge, dark seams, the odd knot, and butt joints with nail heads. Joints are placed along each plank row across the whole board, so planks run on from one wall tile to the next instead of looking like separate blocks.

**Win card:**
- The ark rocks and bobs on its own while two layers of water roll past at different speeds (an inline scene in place of the shared ark picture).
- Unlock progress: "Unlock Expert **mode**". The counting number is coloured from orange through yellow to green as it nears the goal; the goal ("100 questions") is bold. In the note, the number left ("Discover **32** more…") gets the same colour. When the goal is reached the numbers turn **gold** and glow, gold sparks burst from the full bar, and the "Discover…" note is hidden.
- **Next level** is green. **Play again** and **All levels** are matching buttons sharing a row.
- All levels: the run has already moved on when the card appears (checked: Continue reads "Level 3 Easy · 5 hearts" after winning level 2), and the next level is unlocked.

### Audio robustness: pre-rendered music, audio check (v1.32)
Reported: on iPhones (SE, 12) a static-like noise over the sound soon after opening; on PC, music distorted after the game had been open about an hour.
- **Likely cause on phones:** the first seconds after opening were the audio's busiest. The music played note by note (about 180 oscillators and filters at once) while the whole loop was rendered in the background in a second audio context. On a phone that can overrun the audio thread, which is heard as crackle and static.
- **Music is now pre-rendered at build time.** `scripts/render_music/render.cjs` renders the same score with the same `renderLoop()` in headless Chromium and encodes it as a 64 kbps mono MP3 (482 KB; `src/assets/music.mp3`, imported as base64 from `audio/musicLoop.generated.ts`). The game decodes it once and plays it with **one looping source**. The file holds the periodic loop plus 2 s, and loops between 1 s and 1 s + one period (2,565,819 samples at 44.1 kHz), so the join sits clear of MP3 padding: measured seam error −61 dB, inaudible (using the nominal 58.18 s instead of the whole-sample period left −29 dB, a faint click). Stored at half level (the score peaks just above 1); the player doubles it back. The note-by-note player stays only as a fallback if decoding fails. Player in `audio/musicPlayer.ts`; the score stays in `audio/music.ts`.
- **Audio rebuilds itself** (closes the context and makes a fresh one, music restarting with its fade-in) when an output device changes (headphones, Bluetooth; `devicechange`, debounced 0.5 s) and when returning to the tab after more than 5 minutes away (the computer may have slept). A running context whose device changed sample rate underneath it can play with crackle or distortion in some browsers.
- **Every tap or key press** now makes sure the audio is running, not just the first, so iOS's "interrupted" state (calls, Siri, alarms) recovers on the next tap.
- **Phones** (coarse pointer) ask for a `balanced` audio buffer instead of `interactive`: a few ms more delay, less risk of crackle.
- **Audio check** (Testing button on the start screen, or `?audiocheck`): a small panel showing the audio state, sample rate, latencies, audio clock, whether the music is playing from the file, and restarts, with **Restart audio** and **Close**. For testing on phones without a developer console: if crackle stops after Restart audio, the fault is in the running context (device or browser side); if it continues, it's in the sounds.
- The hour-long PC distortion couldn't be reproduced here (headless browsers have no sound output). The music no longer generates anything while it plays, and the device-change and long-away rebuilds cover the likely device-side causes. If it still happens, Restart audio in the audio check tells the two apart.

### Level order, reset prompt and ambience (v1.31)
- **Levels 18 and 19 swapped:** *Forty Days and Nights* is now 18 and *Sleeping Wolves* 19 (files `18-forty-days.json`, `19-sleeping-wolves.json`; level ids unchanged, so solutions and saves still match).
- **Forty Days gets two more gates**, C8 and G8 on the bottom road where each thorn lane comes out (6 gates, was 4). The middle road is unchanged (two gates, the wolf walking through them), so each side lane now costs a thorn bush and two questions. The intro says so.
- **Level 20 renamed *The Lord Shut Them In*** (Genesis 7:16), was *The Door in the Side*. Same map.
- **"Reset progress"** is the new name for the start screen's reset button, and it now **asks first**: an in-page dialog ("Reset progress?") says what will be forgotten and what is kept, with **Cancel** (focused, so Enter is safe) and a red **Reset progress**. Escape or a click outside cancels. A browser `confirm()` isn't used because it's blocked when the game is embedded.
- **Thunder on the storm levels** (13, 18, 20): `ui/ambience.ts` reads the lightning's own CSS animation (`sc-flash`, 11 s, `document.getAnimations()`) and schedules the thunder on the Web Audio clock so the crack lands on the first flash (94% of the cycle), a smaller crack on the second (96.5%), then a 3–4 s rolling rumble in uneven swells. No flash (reduced motion), no thunder. Each strike is a little different in size and roll.
- **Calm-level ambience**: every **4–8 s** a bird chirp, a gust of wind or rustling leaves; **35%** of the time a second sound follows 0.3–1.2 s later as a combo (a different sound, though a bird may answer a bird). Each theme has its own mix: meadow, mountain, bramble and savanna have all three (mountain windier, bramble rustlier); flood (open water) has birds and wind but no leaves; the night forest has wind and leaves but no birds.
- Ambience plays only while a level is on screen and running (not on the menu, not paused, not in a hidden tab), on the sound-effects bus, so the Sound effects toggle mutes it. Levels: thunder ≈ −31 dB RMS and calm sounds −36 to −41 dB, under the game's own sounds (≈ −28 dB). Sounds in `audio/ambienceSounds.ts`.

### Selection sparks and glow (v1.29)
- **Sparks:** selecting an animal or pair sets off a quick burst of nine gold and white sparks from its edge, with a soft pale-yellow flash (about 0.4 s).
- **Glow:** while it stays selected, the animal or pair has a whitish-yellow glow around its badge that gently brightens and fades every 1.1 s. It goes when deselected, and follows the selection through merges and screen resizes. This is on top of the existing white selection ring and squash.
- The glow is a WebGL glow effect on the badge (`preFX.addGlow`, colour #fff3b0); on browsers without WebGL a soft pale-yellow halo behind the badge stands in. Sparks are skipped with reduced motion; the glow stays but doesn't pulse.

### Orange wolf badge (v1.26)
- The wolf's badge is now orange instead of red: an orange spiky ring (was red) around a burnt-orange centre (was dark red), with a pale cream edge. *v1.27:* nudged slightly towards red (ring 236, 102, 38, was 240, 128, 32; centre #86321a, was #8a3f12). Both the awake and sleeping faces changed; no other animal pictures did. The sleepy "z" outline matches the new centre colour.
- The rest of the danger colouring is unchanged: the red tint on a patrolling wolf's path, the red "!" when a hunter wakes, and the red "Hurry!" warning.

### Sleeping wolves (v1.20)
- **"z z Z" in bursts of three:** a sleeping hunter breathes out three z's about 0.28 s apart, each bigger and a little higher and further right ("z", "z", "Z"), every 2.6–3.3 s. Each pops in, drifts up and fades. Since v1.21 each starts rising (and swaying slightly) the moment it appears, so the first two are already moving while the burst is still playing (v1.20 held each still for 0.26 s first). This replaces the single bobbing "z" and the single drifting z's of v1.14. The bursts stop the moment the wolf wakes.
- **Eyes shut, then open:** sleeping hunters now use a closed-eyes face (fur painted over the eyes, with a sleepy curved lid on each). When the wolf spots an animal its eyes open, with a quick startled swell of the whole badge (1.25× back to normal) alongside the red "!" and the wake-up sound.
- The closed-eyes face is a new atlas frame (`predatorAsleep` in `animal-icons.json`) made by `scripts/generate_icons.py` from the same wolf (`close_eyes`); the other frames are unchanged.

### Saved progress (v1.19)
Progress is kept in the browser's localStorage, one key per kind of progress, all starting with `two-by-two`:

| Key | What it keeps | Since |
|---|---|---|
| `two-by-two:levels` | levels unlocked, the "Level locks" testing toggle | v0.6 |
| `two-by-two:revealed-questions` | discovered questions (the question log, difficulty unlocks) | v0.5 |
| `two-by-two:library` | favourites and collections | v1.4 |
| `two-by-two:custom` | Custom difficulty settings | v1.4 |
| `two-by-two:question-history` | last result and last session of each question | v1.9 |
| `two-by-two.audio` | music and sound effects on/off | v0.8 |
| `two-by-two:run` | **new:** the run in progress (difficulty, level, lives; a Custom run's rules and questions), so "Continue" survives closing the page and updates | v1.19 |
| `two-by-two:difficulty` | **new:** the chosen difficulty | v1.19 |
| `two-by-two:save-version` | **new:** the save format's version | v1.19 |

- **Updates never wipe it.** Every loader keeps whatever it can read and fills in defaults for anything missing; a saved run that no longer fits (say, a level removed) is adjusted rather than dropped. `saveGame.migrate()` runs at start-up and is where any future change of format will convert old saves.
- The game asks the browser to keep its storage permanently (`navigator.storage.persist()`), which helps against browsers clearing site data (Safari can after 7 days without a visit). Browsers may decline.
- **What still loses progress:** localStorage belongs to one web address in one browser. A different address (a different Vercel preview link, a different local port, the downloaded file vs the published page), a different browser or device, private browsing, or clearing site data all start fresh. For those, **"Move your progress to another device"** on the start screen gives a save code (all `two-by-two` keys, base64 JSON with a `TWOBYTWO-SAVE-1:` prefix) to copy, and loads one pasted from elsewhere (two taps, since it replaces what's there; then the game restarts).
- Code: `src/game/ui/saveGame.ts` (tested with an in-memory storage).

### Unlock progress and notifications (v1.18)
- **Win card progress bar:** under "All aboard!", a bar shows progress towards the locked difficulty that's closest to unlocking (fewest questions still to discover), e.g. "Unlock Expert · 68 / 100 questions", with "Discover 32 more questions at the gates to unlock Expert." It fills from where it stood when the level started to where it is now, and the level's gain ("+8") rises from the end of the bar and fades (no rotation). If a difficulty unlocked during the level, the bar shows that one full and green. Hidden once everything is unlocked. Scholar counts hard questions only.
- **Mid-level notice:** the moment a discovery unlocks a difficulty, a small purple pill ("✦ Expert unlocked! ✦") drops in at the top middle, shines and twinkles, and goes after about 3 s. It doesn't take clicks or cover the board. A short metallic "shing" plays.
- **Celebration after the level:** when the level is cleared, before the win card, a card with a spinning gold star badge, "New difficulty unlocked!", the difficulty's name and its rules, over falling confetti, with a short fanfare. "Wonderful!" goes on to the win card (one card per difficulty if several unlocked). If the player is caught first, the celebration waits for the next cleared level.
- Unlocks still follow the same rules (v1.4); the "Level locks" testing toggle doesn't trigger notifications. Helpers `unlockProgress`, `lockedByCloseness`, `newlyUnlocked`, `unlockedSet` in `unlocks.ts` (tested).

### Clearing a question gate (v1.17)
- **Sound** (as soon as the answer is right): the click of a latch, the clunk of the gate swinging, and a bright rising arpeggio (G5, C6, E6, G6), about 1.2 s. Its loudness sits with the other effects (−28 dB).
- **Animation** (when the "Correct!" card closes, since the card covers the board): the gate flashes gold, a green tick pops up over it and floats away, and a gold ring and ten sparks burst out (about 0.8 s). Each gate of a two-question step (exit then enter) gets its own. No animation with reduced motion.
- The `questionAnswered` event now carries its `gateId`, so the game knows which gate to light up.

### Retry animation (v1.16)
- Playing the same level again ("Try again" after a catch, the ↻ button, R, or "Play again" on the win card) now plays a retry animation instead of the board simply resetting: a water-blue and white ripple washes out across the board from its centre; the animals drop back into their starting squares one after another, top row first (each landing with a squash and a puff of dust); then the wolves swell back in. About a second in all, with a soft rising "rewind" whoosh and three light plinks.
- A level reached any other way (next level, from the level list, back to a checkpoint) starts as before. Moving an animal during the drop just lands everything at once. No animation with reduced motion (the sound still plays).
- `GameController.retrying` marks a same-level restart; `BoardScene.playRetry` draws it; `retrySound` in `uiSounds.ts`.

### Caught card and checkpoints (v1.15)
- **No skipping the catch:** while the fight cloud plays after an animal is caught (before the "Caught!" card appears), R and the ↻ button are ignored. Once the card is up, R, Enter and "Try again" work as before.
- **A heart falls:** on the "Caught!" card, the life just lost drops out of its slot, turning as it falls and fading within about a second, leaving the dark empty heart behind (skipped past 10 lives, where hearts show as a number, and with reduced motion).
- **"All levels"** on the card is now a proper white button (`secondary-btn`) under "Try again", not an underlined link.
- **Preset checkpoints never include the final level:** Easy/Medium/Hard and Custom "Every 5" are now levels 1, 5, 10, 15 (was also 20); Expert and Custom "Every 10" are 1 and 10 (was also 20). Running out of lives on level 20 sends you back to 15 or 10. Custom checkpoints picked level by level stay exactly as chosen. `checkpointFor`/`checkpointsUpTo`/`loseLife` take the level count for this.

### Polish pass and the level 1 coach (v1.14)
**Level 1 has no popup any more.** A coach (`src/game/tutorial/coach.ts`, tested; drawn by `CoachView.ts`) watches play and, when the player seems stuck, shows a white cartoon hand acting out the gesture with a word in big letters. Times are play time (paused, hidden tab and the end of the level don't count).
- **"Select, then move":** no move 5 s into the level (8 s before v1.24), or (after the first move) nothing selected for 5 s. The hand taps the left-most single monkey (else the left-most single animal), lifts, touches down again and swipes one square towards its match (or the ark). Loops until any animal moves.
- **"Merge":** a single animal selected and no new pair for 5 s (8 s before v1.24) (counted from the first move or the last pair). The hand touches the selected animal and draws a dotted line to its match. If the match (a giraffe or zebra) is still waiting at the arrival point, it shows "Select, then move" on whatever stands on the arrival square instead.
- **"Go!":** a pair has been on the board 5 s (8 s before v1.24) without boarding, then either the next move brings no pair closer to the ark, or 3 s pass with no move and no new pair. The hand bobs, pointing diagonally down at the ark. Once a pair boards or moves closer it lingers at least 2.5 s more (v1.24), then goes, and the 5 s start again.
- Levels opt in with `"tutorial": "basics"`: level 1 since v1.14, and levels 2–4 since v1.28 (their intro popups about gates are gone; the question card explains itself). Levels 5–20 keep their intro popups until their replacements are decided. With no monkeys on the board, "Select, then move" uses the left-most single animal. Time spent answering a gate's question doesn't count towards any hint's wait (v1.28).
- Mouse drags now also move the selected animal like a swipe (a click still works), so the hand gesture works with a mouse too.

**Effects** (`src/game/scenes/fx.ts`; all skipped with reduced motion):
- **Pairing burst:** nine hearts and a pink ring burst out of a new pair, with a two-note chime (C6 → E6).
- **Landing:** each step ends with a small squash and a puff of dust at the feet, drifting back the way the animal came.
- **Bump:** walking into a wall, another species or a full pair leans the animal into it and bounces it back, with a soft thud (it used to shake sideways silently).
- **Idle life:** animals now and then do a little hop or a head wiggle (every 4–11 s, never while selected or moving). Sleeping wolves breathe out drifting "z"s; chasing wolves leave paw prints that fade.
- **Ark sparks:** sparks fly up from the ark door when an animal or pair boards, with a quick glitter of high notes. When everyone is aboard: a grand version (three bigger waves, sparks from every ark cell, a longer run up a C major arpeggio over a soft chord). The win card now waits 1.7 s (was 0.65 s) so it can be seen.
- **Aboard counter:** when animals board, the new number appears 4.5× bigger and faint, then eases down onto the counter as the old number fades out. *v1.25, more dramatic:* it now starts about 12× its size, faint and slightly blurred, sweeps down onto the counter over 0.95 s, squashes a little past it (0.82×), bounces up (1.15×) and settles, with a stronger gold glow.

**Scenery** (`src/game/ui/scenery.css`, generated by `scripts/make_scenery_css.py` from small SVG tiles; levels name a `theme`): animated with transforms only.
| Theme | Look | Levels |
|---|---|---|
| meadow | dawn sky, rolling hills with flowers, drifting clouds | 1, 2, 3, 5, 7 |
| mountain | evening over Ararat (snow on the peak), a nearer range | 4 |
| forest | dusk, moon and stars, two rows of pines, fireflies | 6, 8, 9, 11, 12, 18 |
| bramble | green evening behind thorny hedges, glowing seeds | 10, 15 |
| savanna | sunset, a low sun, acacia trees | 17 |
| storm | heavy clouds, slanting rain, a distant flash now and then, rough water | 14, 19, 20 |
| flood | open water under a clearing sky, rolling swell, birds | 13, 16 |
The top bar has a soft dark band so its text stays readable over any sky.

**Seamless rain (v1.22):** the storm rain used to jump once per loop: each loop moved the rain 160 px down but only 44 px across on a 120 px-wide tile, so the pattern didn't line up when it restarted. The rain tile is now 120 × 440 px, the same slant as the streaks (6 across for every 22 down), and each 1.5 s loop moves it exactly one tile across and one tile down, so the last frame matches the first (checked: identical frames). Same speed as before; drops are spread on a jittered grid and kept off the tile edges. Applies to every storm level (13, 19, 20).

**Random-looking rain (v1.23):** v1.22's small tile repeated every 1.5 s, which the eye could pick up. The rain is now three layers at different depths, each a big tile of randomly placed streaks (randomly a little longer or shorter and lighter or brighter): far (thin, faint, 165 px/s), middle and near (long, bright, 467 px/s). Each layer still loops seamlessly on its own (its tile keeps the streaks' slant, and each loop moves exactly one tile), but they loop 5, 11 and 10 times in 33 s. Those counts share no common factor, so the three only line up again after 33 s: until then the rain never repeats, and at 33 s the whole picture matches its start exactly (checked by comparing frames at 0, 3, 6.6, 11, 16.5 and 33 s). Layers: `.sc-rain::before` (far), `.sc-fx::before` (middle), `.sc-rain::after` (near), from `RAIN_LAYERS` in `scripts/make_scenery_css.py`.

**Sound fix:** the v1.13 footstep was mostly a low thump (85–150 Hz) that laptop and desktop speakers hardly play, so it was nearly silent there. It now has a knock in the low mids (200–400 Hz) with a grassy scuff and tick. Measured through a 300 Hz high-pass (roughly a laptop speaker): −28.4 dB, was −40.5 dB, about level with the menu click. The wolf-waking sound measured fine through the same filter (−24.8 dB).

### Move and wolf-waking sounds (v1.13)
- **Moving an animal:** a soft padded footstep (a low thump that drops, a breath of grass scuff and a faint woody tick), about 0.1 s. It's deliberately quiet (about the loudness of the menu button tick) because it plays on every move. Steps alternate slightly higher and lower, like left and right feet, with a little random variation. Blocked moves, thorn struggles and wolf steps are silent.
- **A wolf waking:** when a sleeping hunter spots an animal (with the red "!"): two quick snorts, a low growl that rises as it wakes, and a bright two-note alarm (A5 → D6). About 0.9 s, a little quieter than the catch snarl. Plays once even if two wolves wake together, and also when a wolf spots an animal right at the start of a level.
- Both follow the Sound effects switch. Measured offline in Chromium (active-part loudness): step −28.5 dB, wake −25.7 dB, catch −22.3 dB, menu button −29.1 dB.

### Touch controls: tap to select, swipe to move (v1.12)
- On touch screens (finger or pen), **tapping only selects**: tap an animal to select it, tap it again to let go, tap another animal to switch. Tapping a square next to it no longer moves it.
- **Swipe anywhere** on the game area to move the selected animal one square in the swipe's direction (whichever of across or up/down is larger). A swipe needs to travel at least 40% of a square (between 16 and 36 CSS px); anything shorter is a tap. With nothing selected, a swipe that starts on an animal selects it and moves it.
- **Thorn bushes:** while the selected animal is stuck, a tap anywhere (including on the animal itself) is a struggle, so four taps free it. A tap on another animal still selects that one, so the player is never locked to the stuck animal. Swipes also count as struggles, as moves always did.
- Mouse and keyboard are unchanged (click an animal, then a square next to it; arrows/WASD). The game canvas has `touch-action: none` so swipes don't scroll or zoom the page. The level 1 and 10 tips mention swiping and tapping.
- Logic is in `GameController.touchTap` / `swipe` (tested in `src/game/__tests__/touch.test.ts`); `BoardScene` tells taps from swipes when the touch ends.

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
  - Wolf speed: Slow, Normal, Fast or Unreal since v1.50 (normal before).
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
- 19 *Forty Days and Nights* (18 since v1.31): B5 and H5, one in each thorn lane (the wolf never goes there). v1.31 adds C8 and G8.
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
| 8. The Narrow Way | 1 | | 18. Forty Days and Nights | 6 |
| 9. Two Roads | 4 | | 19. Sleeping Wolves | 4 |
| 10. Bramble Patch | 3 | | 20. The Lord Shut Them In | 5 |

### Predator allies: power struggle (v1.0)
- **Lions and tigers** are predator allies (`ALLY_SPECIES` in `core/types.ts`; one place to add more, e.g. bears). When an ally meets a wolf, whether it walks into the wolf or the wolf steps onto it, it isn't caught: a **power struggle** starts. The two share the cell and are drawn wrestling.
- A shield still comes first: a shielded ally just blocks the hit, as any animal would.
- Everything else waits: wolves, shield timers and moves. Only pushes and the struggle's own clock count. If a question was open (in a level where wolves move during questions), it closes.
- **Push** by tapping or clicking anywhere, or pressing **←/→** (also A/D or Space). Holding a key down counts once. A single needs **14 pushes**, a pair **10** (two are stronger), within **3.5 seconds** of play time.
- **Win:** the wolf is driven off the board for the rest of the level ("Driven off!") and play carries on. **Lose:** the ally is caught as normal (fight cloud, costs a life).
- The card at the bottom shows a push meter, the count and a red time bar, and leaves the board visible. Each push makes a thump with a tick that climbs as the meter fills; the ally's call plays at the start and four rising bell notes on a win.
- *Decisions:* the request said "tap left/right/the screen quickly"; any of those counts as a push (no need to alternate). The push counts and time are first guesses for playtesting. They are the same on every difficulty.

### Ravens fly away (v1.0)
- When a level is won, any **raven still on the board as a single** (a decoy, which never boards) hops and flies up and away over the top of the board. The win screen waits until it has gone (about 2 seconds). It applies to every level with a solo raven: The Raven (16) and The Lord Shut Them In (20). The species list (`FLY_AWAY_SPECIES` in `game/view/timing.ts`) can take others.

### Lives, checkpoints and difficulty (v0.6)
| Difficulty | Lives | Checkpoints | Wolf time per tile | Questions | Run rules |
|---|---|---|---|---|---|
| Easy / Medium / Hard | 5 | level 1 and every 5th level (1, 5, 10, 15; not the last level since v1.15) | normal | easy / medium / hard | any unlocked level; difficulty can change between levels |
| Expert | 3 | level 1 and every 10th level (1, 10; not the last level since v1.15) | 10% less | hard | must start at level 1; difficulty fixed for the run |
| Scholar | 1 | none (always back to level 1) | 20% less than normal | hard | must start at level 1; difficulty fixed for the run |

- **Only being caught costs a life.** Wrong answers and the Restart button are free.
- With lives left, the level restarts. With none left, the run returns to the last checkpoint at or before the current level, with full lives.
- Lives carry over from level to level within a run. Starting a level from the level list begins a new run with full lives. "Continue run" on the start screen resumes the current run.
- Expert and Scholar: the level list only offers level 1, and the win screen hides the difficulty picker. Changing difficulty on the start screen ends the run. *Decision:* those two modes use the hard question pool (the request didn't say which questions they use).
- The HUD shows hearts for the lives left.

### Level locks (v0.6)
- Levels unlock as they are reached (winning level N unlocks N + 1); locked levels are greyed out with a lock. Unlocks are saved in the browser.
- Testing buttons on the start screen: **Level locks: On/Off** (bypass, which also lets Expert/Scholar start at any level) and **Reset unlocked stages**. Since v1.30 the latter also resets questions, and since v1.31 it is called **"Reset progress"** and asks for confirmation first: it also forgets every discovered question and the question history (the "Recently" collections), like the log's "Hide all / reset progress", so locked difficulties lock again (the choice falls back to Easy) and the run in progress ends. Favourites, collections, Custom settings and sound settings are kept.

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
- **Animal icons** are pre-rendered into one atlas (`src/assets/animals.png`, 192 px frames) by `scripts/generate_icons.py`, so they look identical on every device. Each species has a **solo** icon (round badge) and a **pair** icon (gold-rimmed pill, two animals facing each other, heart). The predator has its own spiky badge (orange since v1.26, red before). Artwork comes from Noto Color Emoji (SIL Open Font License 1.1) and is a placeholder that can be swapped by regenerating the atlas.
- 25 species have icons: monkey, cat, dog, bear, elephant, horse, deer, sheep, goat, pig, rabbit, kangaroo, giraffe, rhinoceros, hippopotamus, crocodile, eagle, raven, plus lion, zebra, penguin, cow, tiger, frog and owl.
- Menu and win dialog show an inline SVG **ark** illustration (replaced the v0.1 rainbow).

### Input
- **Mouse:** click a piece to select it; click an adjacent empty cell (or a matching single) to move there. Click the selected piece again or empty space to deselect.
- **Touch (v1.12):** tap a piece to select it, swipe anywhere to move it (see §1).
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
  18. *Forty Days and Nights* (v0.9) — the wolf walks straight up and down the middle road through both gates and **keeps moving during questions**; step aside in the middle room as it passes. The side lanes avoid it but each has two thorn bushes. Elephants and horses. Moved from 19 to 18 in v1.31, with gates C8 and G8 added where the lanes come out.
  19. *Sleeping Wolves* (v0.9) — two sleeping hunters. Walls cut their lines of sight so that the quick road through the middle wakes one, while the west road (with a thorn) stays hidden. Zebras and giraffes. v1.0 adds an IN gate in **each corner** (B2, J2, B10, J10). Moved from 18 to 19 in v1.31.
  20. *The Lord Shut Them In* (named *The Door in the Side* until v1.31; v0.9, rebuilt v1.2 and v1.3, checkpoint) — finale, after Genesis 6:16: the ark rests mid-plain with one door, on its south side. Three arrival points, a ring wolf passing the door, a raven on the doorstep, a sleeping wolf on the south road, thorns, a shield and five gates. Tigers, deer and owls.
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
- Undo; move counter / stars / par.
- Sound, music, richer animation, real art.
- Saved level progress and level unlocking (question-log progress is saved since v0.5).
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

`npm test` (Vitest, Node, no browser) — 258 tests (v1.33):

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
   │  ├─ audio/                # synthesised sound: AudioEngine, animals, uiSounds, music (score), musicPlayer, ambienceSounds, synth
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
scripts/render_music/render.cjs # re-renders the music MP3 after editing the score (Playwright + ffmpeg)
tools/simulate.ts              # Expert run simulator (npm run simulate)
```

### Commands
```
npm install
npm run dev        # local dev server
npm test           # rules test suite
npm run simulate   # Expert simulations (see §1)
npm run build      # live build: validate levels → typecheck → dist-live/ (v1.34)
npm run build:testing  # testing build with the Testing tools → dist-testing/
npm run bundle     # both builds as single HTML files in dist-single/
python3 scripts/generate_icons.py   # after editing species.json
```

Deploy: import the repo in Vercel (framework: Vite), or `npx vercel` from the project folder.
