# Round cube1: the swat before the step off the magma

On `main` after `c8d85c7e`. From the cloud batch tobyclara2 (2026-12-12, 24 runs of `z1-dragon-from-nothing`, gpt-6-luna, bot
Toby, commit `2af98e09`): run 20 died in the Nether to a small magma cube that the body never struck.

## 1. The death (tobyclara2 run 20, 117.8 to 118.1 min)

Read from the trace (`runs/cloud/tobyclara2/vb-tobyclara2-20-toby/run-01.jsonl`) and the run's ServerReplay recording (its last
piece, read packet by packet: trace time - 5400.7 s is the piece's time).

- Full iron, a shield in the off hand, an iron sword at 0.64, `mc.findFortress` in a basalt delta. The walk stopped in a nook
  walled north, east and south at (-99.5, 62, -91.7), its floor basalt (-100, 61, -92), a magma block east of it (-99, 61, -92).
- A small magma cube #20156 sat on a basalt ledge one up at (-100.8, 63, -92.6), and its blows came every half second from there
  (1.1 each in iron: the server is on easy).
- Each blow pushed the bot east onto the magma (-98.3, 62, -91.3): out of the cube's touch, but in the sword's reach. The
  reflexes' `off_magma` began at the next tick ("standing on a magma block") and walked back to the nook's floor, "the way to
  (-100, 62, -92) walked, 0.3 s". That floor is the only cell off the magma there, and it is inside the cube's touch.
- The next blow came about 0.25 s after the walk. Then the same again: 11 blows in 11 s, 9 `off_magma` starts in the trace's last
  stretch, 20 to 0, and dead at 118.07 min. The cube was never struck. 12o's swat said "not answered yet: in the air" twice and
  "the hand is busy" once.

## 2. Why nothing struck it

- `off_magma` starts early in the tick (it waits for no reaction), the swat late (`swatSmallCube`, before `fight_cubes`).
- The swat (12o, `smallCubes.ts` `swatWhyNot`) needs the body free (`this.acting` false), on the ground, the cube in reach, and a
  blow within 1.5 s. On the magma all of that held at the tick before `off_magma` began, but `off_magma` took the body first.
  Its walk and the 500 ms quiet after every reaction kept the swat out. Back on the floor the cube's next blow came first, and
  the bot was in the air again.
- 25b's hold (`magmaFight.ts` `magmaFightHold`: `off_magma` held up to 1.5 s while a fight is at hand on the magma) reads a blow
  and a medium or big cube near (`magmaFightNow`). A small cube let be by 12o is no fight there, so nothing held the walk.

## 3. The change (`smallCubes.ts` `swatFirst`, reflexes.ts; `swatFirstKnobs.on`, off is the line)

`swatFirst(SwatState)`, pure: the swat comes now (`swatWhyNot` null), or it is under way (a swat began within `SWAT_AGAIN_MS` and
the hand is busy with it, or it struck just now). Then `off_magma` is held by 25b's hold (`magmaFightHeld`, its 1.5 s window from
the first tick at hand), so the swat runs first and the step off the magma comes after it. The reflexes' `magmaSwatNow` reads the
swat's state as `swatSmallCube` does (the shared `swatView`: the hand's lock, a dig, a held use, a neutral in the sweep, on the
ground, the cube in reach, the last swat). It tells `cube_swat` "off_magma waits: the swat of a small magma_cube #id X off first"
once a blow. A swat that cannot come (out of reach, in the air, a fight holds the body, a cube wanted by the plan) holds nothing:
`off_magma` as before.

The hold is 25b's own, with its window and its cut: only its input changes (a swat as well as a fight at hand). Nothing else in
the magma's or the swat's rules changes.

New tool: `src/body/testing/fixtures/replaySite.ts`, a site fixture read from a ServerReplay recording (`.tmcpr`) at a time
(`replayWorld`, `replaySite`; its command line is in its header). It made this round's fixture and below1's and cube2's.

## 4. Tests

Unit (`src/body/smallCubes.cube1.test.ts`, 4): run 20's landing on the magma (the cube 2.7 off in reach, on the ground, the hand
free) holds `off_magma`; a swat under way holds (the hand busy 100 ms after a swat; struck just now); none holds where the swat
does not come (out of reach, in the air, the hand busy otherwise, a fight, a neutral in the sweep, the cube dead or gone, the blow
too old, no blow, a medium cube, a cube the plan wants); the knob off holds nothing. The neighbours' unit tests
(`smallCubes12o`, `magmaFight25b`, `magmaWayOff`, `smallCubeMeal17i2`, `magmaCube25b`, `magmaSneak12y`, `cubeFight`): 50 of 50.

Server (`src/body/cube1.itest.ts`): run 20's nook as the fixture `cube1-tc20-nook` (the recording at 1672 s, x -110..-90,
y 54..72, z -104..-82), laid in the test server's Nether under a lid of netherrack, with a room of glass on the lid to wait in
while the place is patched between reps. The bot at the run's stand in the run's kit (blackstone in the hand, as there), health
20, the vanilla profile, easy, a program standing (`mc.wait`, again when cut), a small cube summoned on the ledge, 20 s.

Run 2026-12-12 on a test server of its own, 10 reps each (`CUBE1_ARM=line|fix CUBE1_REPS=10 npm run test:file -- src/body/cube1.itest.ts`):

| | Line | Fix |
| --- | --- | --- |
| Dead | 1 of 10 (rep 6: 16 blows, 16 `off_magma`, the cube never struck) | 0 of 10 |
| The cube's blows | 50 in all (1 to 16 a rep) | 10 (one a rep, the first) |
| `off_magma` starts | 39 | 10 (one a rep, after the swat) |
| Lowest health | 0, 7.8, 8.6, 16.6, six reps 18.9 | 18.9 in every rep |
| The cube killed | 7 of 10, at 6.4 to 16.5 s; in 2 alive after 20 s | 10 of 10, at 0.65 to 0.91 s |

In the fix every rep went the same way: the blow, the body on the magma, "off_magma waits: the swat ... first", the swat with
the sword (taken from the hand's blackstone), the cube dead, then `off_magma` back to the floor. In the line the cube was struck
only when a blow left the body on the floor and in the sword's reach; where every blow put it onto the magma, `off_magma` walked
it back into the touch, run 20's loop.

The topic's server tests with the fix on, one test server (`npm run test:file --` with the five files named): `smallCube12o`
13 of 13, `smallCubeMeal17i2` 16 of 16, `magmaCube25b` 1 of 1 (its "land" case runs only when asked), `magmaOff9h` 10 of 10,
`magmaWalls12y` 5 of 5. `npm test`: 5683 of 5691 pass, the 4 that fail are known (three supervisor tests' Windows paths, 10z's
150 ms bound under load); the typecheck is clean.

The first line runs (6 reps, the bot waiting on the lid without the room) had the test world's ground round the waiting place: in
some reps `free_head` dug the nook's wall before the case. The room of glass was added and the runs above made with it.

## 5. Open

- No run with a model has it yet.
- Only the small cube on a ledge one up was drilled. A medium or big cube that pushes the body onto magma is 25b's fight hold, as
  before.
- The hold is up to 25b's 1.5 s. A swat that does not kill (a cube with more health than a sword's blow takes) gets the next
  swat only after `SWAT_AGAIN_MS`; the magma's hurts go on meanwhile.
