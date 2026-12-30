# mode2: mc.sneakTo, the first skill that is a task mode's, and what sculk hears

Round of 2026-12-20, on the branch `mode1-deep-dark`, after [mode1b](mode1b.md). A test phase: nothing of it is in `main`.

## 1. The case

The first runs with a model (mode1b, section 5). In `ac2-city-centre` the working model read in the mode's pack that a
plain walk into an ancient city is heard, walked in short careful legs all the same, was warned by the first shrieker 47
blocks in and gave up in its own words: "I had no sneaking or silent route". In `ac4-city-chest` it took two of three
shards, each walk to a chest a warning. The fixed programs' plain walks drew three of the four warnings on the way to the
centre (mode1) and all four at the chests, dead at the warden (mode1b).

The body sneaks in two reactions of its own (16f: `leave_shriekers`, `quiet_away`). No program could: the `mc` library had
no call that holds the sneak key.

## 2. What sculk hears: the measure

`src/body/sneakWalkMode2.itest.ts`, in the test arena on `easy`, the bot in survival mode. One sculk sensor and, 4 blocks
from it, one sculk shrieker that can call a warden. Each probe: the sensor's clicks heard as sounds, and the server's own
count of the player's warnings before and after. A warning counts once in ten seconds, so each probe waits out the one
before; a new test server is a new world with the count at 0.

| probe | what the player did | clicks | warning |
| --- | --- | --- | --- |
| walk | 16 blocks walked, 4 blocks from the sensor | 2 | yes |
| sneak | the same way with `mc.sneakTo` | 0 | no |
| step | `mc.sneakTo` over a wall one block high across the whole arena (up, and down by the jump), 4 blocks from the sensor | 0 | no |
| wool | the walked way with a wall of wool between it and the sensor | 0 | no |
| carpet | walked on a floor of wool | 0 | no |
| chest | sneaked to a chest 3 blocks from the sensor and looked into it | 1 | yes |
| chestWool | the same with a wall of wool between the chest and the sensor | 0 | no |
| setStone | a block of cobblestone set 3 blocks from the sensor, standing still | 1 | yes |
| setWool | a block of wool set at the same place | 0 | no |
| wrapped | wool on the sensor's four sides and its top; walked past it and a chest beside it looked into | 0 | no |
| round | `mc.sneakTo` to a place beyond the shrieker, the straight way over it | 0 | no (it went round) |
| onSensor | sneaked onto the sensor itself, the keys pressed by the test | 3 | yes |
| onShrieker | sneaked onto the shrieker itself | 0 | yes |

One run of each probe but "step" (below: three runs of the walk as it is now, none heard). The shrieker's own shriek did not come as the sound the test listened for; the
count of warnings is the server's and is what the table goes by.

So: a sneaking step is not heard, a walked one is; a chest's lid and a block set are heard whoever sneaks; wool set is not;
what lies behind wool is not; a sensor wrapped in wool (5 blocks) is deaf; and a body on a sensor or on a shrieker is
answered even when it sneaks, so a quiet walk steps on neither.

## 3. The change

- **`mc.sneakTo(position, { range, timeoutMs })`** (`src/body/sneakWalk.ts`): the plugin's way with 16f's quiet movements (no
  sprint, no jump over a gap, nothing dug, no block placed), no step down of more than one block, no step onto a sculk
  sensor, a calibrated one or a shrieker, no diagonal step past a corner, and the sneak key held (first pressed on every
  physics tick; the walk's own since the city's runs, below). It returns the place, the distance left, the seconds, the
  share of ticks with the key held and `standUp` (below). With no `timeoutMs` it takes two minutes or twice the way's
  sneaking time, the longer.
- **The step down.** The game's sneak holds the feet on an edge. 16f's reactions let the key go there; measured here, that
  step is heard (one click, one warning, the key held on 98 in 100 ticks). The walk now sneaks on to the edge, and when the
  body has stood still there for three ticks it jumps off with the key held: in the air nothing holds the feet, and the
  landing is a sneaking one (a fall of 2.25 blocks: no hurt). It took four tries, each read off the probe's line:
  the plugin's own look ahead walks with the keys as they are and lets go of forward at such an edge, so the step's keys are
  the walk's; the plugin's points are the middles of blocks' tops, not cells; it takes a step down across a corner too; and
  pressed against the edge the body's speed stays above zero, so "still" is read off its place.
- **One block down, counted as the plugin counts.** Its `maxDropDown` is from the feet to the block landed on: 1 planned
  no step down at all but the diagonal one, which the plugin reckons by itself, and the first probes went down that way
  without anyone noticing. It is 2 (`SNEAK_DROP`), and the probe's wall now spans the arena so that no way leads round it.
- **No diagonal past a corner** (`diagonalOpen`, the knob `sneakKnobs.corners`). The first walks in a real city (section 4)
  stood 15 blocks in, on the city's wool walkway, until "no progress for 12 s": the way's next step was a diagonal with a
  wall in one cell beside it and the floor one lower in the other, under a lantern. The plugin plans a diagonal when one
  of the two cells beside it is free; a walking body gets past such a corner by a jump, and for a sneaking one its look
  ahead found no way and let go of forward. A sneaking walk's diagonal now needs both cells beside it free and floored;
  the way there is the step down and the step up beside it. In the arena the same shape without the lantern is passed
  with the rule and without (the probes "corner" and "cornerLine"): the city is the measure.
- **The end of the walk.** A walk that failed at an edge let forward and sneak go at once, and what was left of its speed
  carried the body over the edge, walking: one click, one warning. Forward goes first now, the sneak key 200 ms later.
- **The key is the walk's own** (`holdCrouch`, the knob `sneakKnobs.keyHeld`). In a real city the walk as described so
  far was warned in every run where its first leg stopped, 75 s in, with every move of it made under the key (section
  4.2). The packets and the sensors' own particles showed a step taken at the body's place about 95 ms after the sneak key
  went up at the stop, and with the key held 1.5 s longer, about 97 ms after that. The arena then gave the rule (section
  4.1, the probes "rel…" and "step…"): **while a sneaking body moves through the air (a step up, the walk's own jump off
  an edge) the game goes on counting its way toward a walked step, and takes that step at once, where the body stands,
  with the first move or look packet that reaches it with the key up.** The plugin lets every key go at each stop and
  each new path, the walk's code at each end, a program's end too (`Body.runProgram` stops the navigation), each for a
  tick; and the body's smoothed look sends look packets of its own in between. From the walk's first tick nothing lets the
  key go now but `standUp`: every other writer's "sneak off" is passed over, and each tick presses it again.
- **A saved step is spent on the way** (the knob `sneakKnobs.spend`). Where no sculk sensor stands in the cube of 9 blocks
  round the feet, no warden is within 20 and the floor goes on level for 1.2 blocks, the walk lets the key go for one tick
  with a move behind it: the step sounds there, where nothing hears it. In a city there is seldom such a place.
- **The body stays crouched after the walk.** Until a program's call that needs it upright (`setCallGate` in
  `src/body/calls.ts`: asked before each `mc` call of a program, and nothing is asked while no walk set a gate; the calls
  that keep the crouch are `CROUCH_KEEPS`: the looks, `sneakTo`, `place`, `equip`, `eat`, `wait`, `chat`, `whisper`), a
  reaction of the body, a death, or three minutes. The walk's result has `standUp`: `"heard"` when a step may be saved
  and a sensor or a warden is in reach of the place, else `"quiet"`. It is the careful word: of two walks that said
  "heard", one sounded at the stand-up and one did not.
- **A chest looked into from the crouch** (`CROUCH_CLICKS`, the knob `sneakKnobs.click`). A crouching player's click on a
  chest opens nothing while a hand holds something, and the bot holds a shield. So `mc.chestContents`, `mc.withdraw` and
  `mc.deposit` stood the body up, and at a chest that is the saved step and then the lid. With the chest in reach and in
  sight (the storage call then walks nowhere) the body stays crouched and the click's packet goes out between the key's
  two packets, up and down, with no move or look between them: what a player does who lets the key go for the click while
  standing still. In the arena: one click of the sensor at the chest call before, none now, and the step still saved
  afterwards. The lid sounds as for anyone.
- **`ac2-city-centre`'s condition** (`CENTRE_RANGE` in `src/eval/scenarios/deepDark.ts`): within 16 blocks of the frame, which
  is the floor under it or before it, and the goal says so. The frame of that city stands on a wall 12 blocks over the
  floor: 56 blocks, 22 long, on a top of 108 cells that no walk reaches. A flood of the cells a walk gets to from the
  start (a step up, three down, nothing dug or set) is 40,664 cells and comes no nearer the frame than 13.5 blocks. The
  first condition, 6 blocks, was met only by a walk that builds its way up: mode1's plain `mc.goTo` did, which is why the
  plain walk "was at the centre", and no sneaking program could be.
- **A mode's skill, not every task's.** `src/brain/apiReference.ts` has a table `MODE_SKILLS` beside `LOOKING` and `ACTING`:
  the functions that are a task mode's. They are in no task's reference and not in the system prompt; the model is told of
  each in its mode's pack, and a test holds that (the pack is a task mode's, says the call as the table does, and no
  other pack names it). So the compiler still refuses a function with no line, and with no mode on every request is what
  it was (`mode1.test.ts`, unchanged and green). The sandbox offers the call to every program, as it offers all of `mc`.
- **The pack** (`packs/deep_dark.md`, model-facing): the call, the table above in three lines, the crouch (which calls
  keep it, what `standUp` says, that the game saves a step up in a sneaking body's jumps), and what follows for a chest:
  sneak to within 3 blocks of it, wrap every sensor within 8 blocks of it in wool, then open it from the crouch.
- **The fixed programs** of `ac2` and `ac4` sneak (`src/eval/agents/scriptAgent.ts`); the plain walks' numbers stay in the
  two records before.

Knobs: `sneakKnobs.sneak` (off: the same way walked, the probe's line), `sneakKnobs.offSculk`, `sneakKnobs.corners`,
`sneakKnobs.keyHeld` (off: the key pressed on each tick and let go at the walk's end, the round's first walk),
`sneakKnobs.spend` and `sneakKnobs.click`.

## 4. Runs

### 4.1 The arena, the second half: what the game does with the sneak key

Same site as section 2; each probe one run unless said. "Heard" is a click of the sensor.

| probe | what was done | heard |
| --- | --- | --- |
| end | `mc.sneakTo` that ends 2 blocks from the sensor, nothing after it | no |
| twice | two `mc.sneakTo` calls in a row, the first ending 3 blocks from the sensor | no |
| lid | `mc.sneakTo` to a chest, 12 s of nothing, the chest looked into | 1 click, 256 ms after the opening |
| snapWalk | at rest 3 blocks from the sensor, the body's place moved 0.7 blocks eight times, no sneak key | 3 of 8 moves |
| snap | the same, the key pressed in the tick of each move | 0 of 8 |
| snapLate | the same, the key pressed 300 ms before each move | 0 of 8 |
| snapUp, snapUpLater | the key held, each move, the key let go right after it (150 ms after it) | 0 of 8 each |
| corner, cornerLine | `mc.sneakTo` along a walkway that turns across a corner, with the rule and without | no (9.6 s, 9.5 s) |
| relFlat | sneaked on the flat, the key let go with a look | no |
| relRest | three sneaking jumps forward, the key let go at rest and nothing sent after it | no |
| relLook | the same jumps, the key let go and a look in the same tick | 1 click |
| relNudge | the same, the key let go and a move of 0.01 blocks | 1 click |
| relWalkOff | the same, the key let go and walked off | 1 click |
| stepCarried | six sneaking jumps out of the sensor's reach, a sneaking walk to 4 blocks from it, the key let go with a look | 1 click |
| stepSpent | the same, with the key up for one tick with a look right after the jumps, out of reach | no |
| stepRefresh | six sneaking jumps within reach, the key let go at rest, nothing else (the client's own packets) | 1 click |
| saved | `mc.sneakTo` over two walls to 4 blocks from the sensor, crouched 4 s, stood up by hand | no on the way, no crouched; the result said "heard"; the stand-up drew none this time |
| carriedLine | the walls out of the sensor's reach, `sneakKnobs.spend` off, the same | no on the way; "heard"; 1 click at the stand-up |
| spentOnWay | the same with `spend` on | no on the way; "quiet"; none at the stand-up |
| chestStoodLine | `mc.sneakTo` over two walls to a chest whose lid is out of the sensor's reach (8.6 blocks; the body 5.4), the chest looked into and its shard taken, `sneakKnobs.click` off | 1 click at the chest (two runs) |
| chestCrouched | the same with `click` on | none at the chest, the chest read and the shard taken, the body crouched after; 1 click when stood up by hand afterwards (two runs) |

Six sneaking jumps on the spot saved nothing (a real city, below): the way through the air counts, not the jump.

### 4.2 A real city, no model

The tests' city (`--origin=-13616,-2560`), a new test server each run, the fixed programs (`-a script --check`), traces
under `runs/mode2` (not in the repository).

`ac2-city-centre`, the walk sneaked:

| the walk | runs | outcome |
| --- | --- | --- |
| the key pressed each tick, let go at the walk's end | 8 (5 of them cut at 100 to 110 s) | a warning in every run where the first leg stopped, about 75 s in; the three whole runs 95 s, 281 s (2 warnings) and 344 s |
| the key held, a saved step spent, the body crouched after | 2 | 246 s and 238 s of sneaking to the middle and round it, no warning in either; not "there" by the condition of then (6 blocks from the frame) |
| the same, the program to the middle's column, the condition under the frame | 1 | **success in 143 s, no warning**, the frame 15.9 blocks off |

`ac4-city-chest`, three chests, the program sneaks to each and takes its shard (no wool set):

| the walk | outcome |
| --- | --- |
| the key pressed each tick | success in 170 s with 2 warnings (both on the way in), and success in 242 s with 1 (at the second chest) |
| the key held, the storage calls standing the body up | gave up at 273 s: 4 warnings, 1 of 3 shards, a warden out |
| the key held, the chest opened from the crouch | gave up at 309 s: 4 warnings, 0 of 3 shards, a warden out |

The last two rows are one cause, and it is not the walk: in both runs a shrieker stood 3 blocks from the body's place at
the first chest, (-13651, -47, -2540), and shrieked at each of the four visits, within 0.6 s of the chest's opening. That
is the lid, which the fixed program does nothing about. **A new world of the tests' seed does not have the same sculk.**
The city's blocks are the same; its sensors and shriekers differ from world to world. Looked at in three more new worlds
round that chest: two had no sensor within 11 blocks of it and no shrieker within 13; one had a sensor 4.2 blocks from it
and no shrieker within 14 of the body. So a count of warnings at this city is no fixed line, and one run says little.

What was heard at that chest, with each sound's place and time (probes of this round's own, not kept):

- In a world with no sensor near: the program's own way to the chest (62.8 s of `mc.sneakTo`), six seconds crouched, the
  chest looked into from the crouch, the body stood up by hand, the chest looked into standing: no sculk sound at all.
- In the world with a sensor 4.2 blocks from the chest and 3.2 from the body: the lid alone, standing: that sensor
  clicked 139 ms after the lid's sound. `mc.sneakTo` four blocks away and back, crouched: nothing. The same and then
  `mc.chestContents` with the storage call standing the body up: the sensor 3.2 blocks from the body clicked 41 ms
  before the lid's sound, and one 7.1 blocks from the body 200 ms after it: the stand-up's step, heard at the body's
  place. Six sneaking jumps on the spot and the key let go with a look: nothing.
- No warning in any of these: no shrieker stood within 8 blocks of those sensors.

### 4.3 With the model

`claude-haiku-5-5`, one run of each, the mode offered to the router (`Scenario.modes`), the vanilla profile.

| scenario | the state | outcome |
| --- | --- | --- |
| ac2-city-centre | mode1b, no skill | gave up at 104 s: warned 47 blocks in ("I had no sneaking or silent route") |
| ac2-city-centre | the key held, the pack with `standUp`; the condition 6 blocks from the frame | gave up at 300 s, 15 calls. It sneaked 290 s with no warning: three legs to the middle (53 s, 82 s, 17 s), stood under the frame at 185 s (13.9 blocks from it), then a round of eight places there (80 s). The frame was not in sight from under its wall; to look below it called `mc.goTo` and `mc.mine`, a shrieker 7 blocks off that its looks had not shown warned it, and it finished: "shriekers can be out of sight" |
| ac4-city-chest | mode1b, no skill | time over at 900 s: 2 of 3 shards, 3 warnings |
| ac4-city-chest | the key held, the pack with `standUp`, the storage calls standing the body up | **success in 260 s, 13 calls: 3 of 3 shards, no warning.** It sneaked the legs between the chests (62 s, 9 s, 84 s); at the first chest a `mc.sneakTo` of its own found no path and `mc.withdraw` walked there, dug one block and set three; it set no wool. That world had no sensor in its sight within 8 blocks of the chests |
| ac2-city-centre | the round's end: the condition under the frame | **success in 155 s, 3 calls**: the pack recalled, a plan, and one `mc.sneakTo({x, z}, { range: 2 })` to the middle's column, 143 s, no warning |
| ac4-city-chest | the round's end: the chest opened from the crouch | **success in 185 s, 8 calls: 3 of 3 shards, no warning.** `mc.sneakTo` to each chest (61 s, 5 s, 84 s), `mc.chestContents` and `mc.withdraw` there; nothing dug, no block set, no wool: no sensor in its sight within 8 blocks of the chests |

One run each: with the sculk differing from world to world (4.2), these say that the model takes the skill up from the
pack alone and gets through a city with it, not how often.

The last run's trace showed a fault of the crouched click: `mc.withdraw` and `mc.deposit` name their chest in their
second argument (`{ position }`), `mc.chestContents` in its first, and the gate read the first for all three, so the
shard's `mc.withdraw` stood the body up after all. Mended after that run (`chestOf`), and the arena's probe now takes a
shard too: nothing heard at the chest, the body crouched after (4.1, "chestCrouched"). A storage call that names no
position (the nearest chest in sight) still stands the body up; the pack now says to name it. No run with the model
since either change.

The router's series with the mode offered and the scenarios' goals as they are now (`src/brain/mode1.series.ts`,
`claude-haiku-5-5`): 153 of 153 (mode1b: 151 of 153).

Checks: `npm run typecheck`: clean. The unit tests of the touched files and their neighbours
(`src/body/sneakWalk.test.ts`, `src/brain/apiReference.test.ts`, `src/brain/packs/packs.test.ts`,
`src/brain/mode1.test.ts`, `src/brain/stuck.test.ts`, `src/eval/deepDark.test.ts`, `src/eval/eval.test.ts`,
`src/core/guide.test.ts`): 94 of 94. The whole of `npm test` on this machine (Node 26): 6,334 tests, 9 failing: the eight
that fail on the tree before mode1 too (four digests of clean1, `offLoop28c4`, three of the supervisor's; mode1's record),
and one of this round's making: `stuck.test.ts` held the second look's instructions to every function of `mc`, and
`mc.sneakTo` is in no task's reference. The instructions are unchanged, byte for byte; the test now leaves a mode's
skills out and holds that the instructions name none of them. Not run whole again after that. The server probes above:
`npm run test:file -- src/body/sneakWalkMode2.itest.ts`, the list in `MODE2`.

## 5. Open

- The lid. A chest with a sensor and a shrieker near it warns at every opening, sneaked to or not (4.2). The pack says to
  wrap the sensors in wool first; no program of this round did it in a city, and a sensor out of sight (the vanilla
  profile) is not named by `mc.findBlocks`.
- A step saved up stays saved until the body stands up somewhere: in a city the walk finds no place to spend it. Wool
  takes a walked step unheard (section 2, "carpet"), so standing up on wool should be silent; not measured, not built.
- The crouch between calls is new: `mc.place` under it walks, where it walks, on the plain movements with the key held
  (not measured); the three minutes' end stands the body up wherever it is; a storage call at a chest out of reach or
  out of sight stands the body up as before and walks there on the plain movements.
- The click with the key up is three packets back to back. It was measured on the 1.21.11 server in the arena and at one
  chest of a real city; nothing was tried with a barrel or another container.
- The rule of the saved step is read off the probes of 4.1 on the 1.21.11 server; `standUp: "heard"` is the careful word
  and was wrong on the careful side once in two.
- The stuck check's second look (`src/brain/stuckAdvice.ts`) is told the functions every task has and nothing of a mode's
  skill: in a task of the mode it cannot advise `mc.sneakTo`.
- One sensor and one shrieker on a flat floor; a city has dozens, on walls and under floors, and calibrated ones.
- `mc.sneakTo` digs nothing and sets nothing: where a city's way needs a block, it fails as "unreachable".
- A step down of two blocks or more is no way of it.
- The body's own reactions and chores are not quiet: `leave_shriekers` and `quiet_away` still let the key go at a step
  down (16f's code, unchanged), and a chore that sets a block in a city is heard (mode1b saw `sleep` set a bed there).
- 16f's `deepDarkWalk.ts` reckons the step down as this round's second try did (half a block added to the plugin's point).
  Not changed: it is every task's reaction.
