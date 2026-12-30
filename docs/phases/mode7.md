# mode7: the deep dark's start at the city's depth (the way to the shriekers at city E)

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). The owner's word after mode6, asked
whether city E's way to the shriekers or the bow's stand comes next: the way to the shriekers at city E.

## 1. The case

mode6's runs of `ac5-warden-called` ([`mode6`](mode6.md), section 5) passed 6 of 7 at cities A, B and D and none of 3 at
E. Twice at E the model found no way from the start to a shrieker's floor: it walked and dug east at the height it stood
at (-20), came out over the city's cave at -14 to -16 with 27 blocks of air under it, and there `mc.digDown` found every
direction a drop and `mc.pillar(-n)` no column. AGENTS.md's section 14 had named it since mode4: "At one of the five
cities the stand it finds is a sculk cave 25 blocks over the city's floor with no walkable way down."

## 2. Where the start stood (measured)

The start (`src/eval/deepDarkStart.ts`) looks at the four sides of the city 100 blocks out in turn and takes, at the
first side that has one, the nearest column with a floor anywhere from -54 to -20, and in it the lowest floor. Its own
header says what it is for: the bot "stands at the city's depth a walk from its middle, in the cave the city lies in".

`src/eval/deepDarkStartMode7.itest.ts` ("stands"), the bot a spectator at mode4's five cities of the tests' seed, each
side: the stand the start takes, the floor nearest the side's column at the city's depth (-54 to -36), and from each the
cells a body walks to without digging (drops of 3 at most, steps of 1).

| City, side | The start's stand | Its walk: lowest cell, cells within 4 of a shrieker | At the city's depth | Its walk |
| --- | --- | --- | --- | --- |
| A west | -49 | -54, 1104 | the same | |
| B west | -48 | -54, 805 | the same | |
| C west | **-22** | **-29, none** (the nearest 22 off) | -39 | -50, 24 |
| D west | -50 | -54, 854 | the same | |
| E west | **-21** | **-30, none** (the nearest 20 off) | -48 | -54, 647 |

Every run begins at the west side (the first one tried, and each has a floor). Of the other fifteen sides, B's east
(-53, a pocket of 122 cells) and D's south (-33) reach no shrieker either, and the rest lie at -42 to -51 with hundreds of
cells by shriekers. So at C and E the scenarios that start 100 blocks out began in a cave of its own over the city, 17 and 27 blocks over
the floor at the city's depth on the same side, with rock between.

From E's stand of before, one `mc.goTo` aimed at a shrieker's floor of the city (-15655, -44, -4068) with the deep dark's
task mode on (the probe "walk"): it dug its way down to -41 in 150 s, 85 blocks across from the start, until a
shrieker's warning cut it (the plain walk does not sneak). So the body gets down when the walk is aimed at the city's depth; the
model's walks were aimed at the height it stood at, and the goal said it stood "at the edge" of the city.

## 3. What was built

`startInDeepDark` takes, side by side in the order it tried them before, the first side with a floor at the city's
depth (`CITY_FLOOR_TOP`, -36: the stands at the five cities lay at -53 to -42 where the city's cave reached them, the two
caves of their own at -22 and -21) whose cave is the city's: from it a walk without digging, as section 2 counts it,
reaches `CITY_CAVE_CELLS` (100) cells within 4 blocks of a sculk shrieker at the city's depth, of the shriekers the
client holds there (`cityCaveCells`). The first version of the round took the floor at depth alone, and at C that was
(-12254, -39, -4214), a pocket of 24 such cells: the script agent's line there gave up in 7 s, every `mc.sneakTo` toward
the middle "no path" and no shrieker in sight. A floor at depth that fails the count is kept as the second choice, the
nearest floor in the range at the first side as the third (the start of before), then the room cut in the rock, as
before. `floorNear` takes the heights it looks in. The trace's `deep_dark_start` says `deep` (a floor at the city's
depth was taken) and `cave` (its count). Knob: `MODE7=off` (`startKnobs.depthFirst`) is the line.

The fetch of the catalyst (`src/body/sandTrap.ts`, `fetchCatalyst`): a walk of it takes 8 s and 2 s a block of the
straight line to its cell at most (`FETCH_WALK_MS`, `FETCH_BLOCK_MS`; 40 s at most, as every walk of it took before), and
after a walk that came within 2 blocks of its cell without the catalyst the next of its three tries goes to another cell. The trap's build and the fetch
say their steps as the bot's event `bury_trap`, which an eval's trace keeps (`src/eval/runner.ts`); nothing of it reaches
the model. Both for what section 5 found at E.

## 4. Measured

- The start's unit tests (`src/eval/deepDark.test.ts`): a floor at the depth 9 off is taken before a nearer one at -21,
  and the line takes the nearer; from a stand in a corridor that leads to a shrieker the walk counts the cells beside it,
  from a pocket none.
- The start itself at the five cities (`deepDarkStartMode7.itest.ts`, "start": `startInDeepDark` 100 blocks out, as
  `ac5`'s, the bot in survival), the knob off and on, one run each on a test server:

  | City | `MODE7=off` | On: the stand | Side | `cave` |
  | --- | --- | --- | --- | --- |
  | A | (-13716, -49, -2560) | the same | west | 262 |
  | B | (-13346, -48, -320) | the same | west | 398 |
  | C | (-12257, **-22**, -4208) | (-12062, -47, -4208) | east (the west's floor at depth a pocket) | 857 |
  | D | (-16580, -50, -3456) | the same | west | 327 |
  | E | (-15746, **-21**, -4032) | (-15744, -48, -4032) | west | 349 |

  Each start took 4 to 9 s. The counts are lower than section 2's walks: the start counts from its stand only the
  shriekers the client holds there, section 2 those of a spectator nearer the city. A start in a run's own new world of
  the tests' seed gave 375 to 835 (section 5).
- The script agent's line of `ac5-warden-called` (`--check`, no model): at E on the first version 451 s, a warden called
  and killed, the catalyst carried; at C on the first version given up in 7 s (the pocket, section 3); at C with the
  count 401.5 s, the catalyst carried, from the east side's stand.
- The fetch (`sandTrapMode6.itest.ts`, "skill": one `mc.buryWarden` on mode6's ground "hall" in the arena, the ground new
  each time), three calls on each version. With a bound of 15 s for every walk (the round's first version): three kills,
  the catalyst carried in 2: in the first the walk of 18 blocks from the hold was cut at 15 s while it went on, 5 short,
  and the two tries after it went to the item's own cell, a cell of the ring where no body stands. With the bound by the
  way's length: two kills, both catalysts carried (in one the first walk found no path at once and the second, from the
  same place, picked it up); the third warden came out behind the hall's wall, where no stand sees the ground and the
  trap had no room (mode6's places left, [`mode6`](mode6.md) section 4), and the retreat took the body 12 blocks off,
  as far as the arena let it. No health lost in any.

## 5. Runs with the model

claude-haiku-5-5, `--check` runs on the fixed start, each in a new world of the tests' seed on a test server. The first
three ran before the fetch's change of section 3, the fourth on its first version (15 s), the last two on the version
committed; none of the last three called the fetch's walk more than once.

| Scenario, city | Outcome | Seconds | Calls | The start's `cave` | What happened |
| --- | --- | --- | --- | --- | --- |
| `ac5`, E | passed | 505 | 11 | 390 | Sneaked east along the city's floor about 80 blocks to a shrieker, and `mc.buryWarden` there called, buried and held the warden until it was dead. The fetch's walk to its pickup cell stood 0.2 blocks short of it (`wedged_replan` six times in 19 s) and the standstill watch cut the call, the body 41 s within 2 blocks; the model's next walk picked the catalyst up. |
| `ac5`, C | passed | 386 | 4 | 835 | One `mc.buryWarden` from the start's side: the warden called, buried, the catalyst carried. |
| `ac5`, E | passed | 649 | 18 | 375 | The first shrieker 22 blocks off gave the trap no room (0 of 61); at the second a wool of the ring "had no effect" with the warden in its cell (as mode6 saw twice before its mends), the retreat took the body 56 blocks off with no health lost and the warden went back into the ground; the third killed it. |
| `ac5`, C | passed | 402 | 4 | 1030 | One `mc.buryWarden` about 10 blocks from the start: the ring set in 3.3 s, the sand 6.5 s after the warden came out (the trace's `bury_trap`), the catalyst carried. |
| `ac2`, E | passed | 328 | 17 | 473 | Sneaked to the city's middle with no warning and stood within 16 blocks of the portal's frame, 15 blocks over the floor. |
| `ac2`, C | timed out (900 s) | 900 | 12 | 849 | No warning, no health lost: every `mc.sneakTo` from the east side toward the middle went a long way round to the north-east (once to (-12005, -26, -4068), 170 blocks from where that walk began), and the model walked back each time; the middle was not reached. |

The warden's kill at the two cities: 4 of 4, no bot died and none lost health; mode6 passed none of 3 at E from the cave
over the city and did not run C. The city's middle: 1 of 2 (mode4: 6 of 9, `mc.sneakTo` finding no way in at two cities).

## 6. Open

- A task that begins over a city (a cave above it, the surface) has to aim its walks at the city's depth; nothing tells
  the model where that is, and the pack says nothing of it. One `mc.goTo` aimed there got down from E's old stand
  (section 2); the model's own walks there did not. Not built: a line of the pack, a scenario that starts so.
- The depth's top, -36, and the count of 100 cells were read off one seed's five cities.
- The sneaking walk from C's east side to the middle goes a long way round and did not get there in 900 s (section 5);
  the start at C now begins there for every scenario that starts 100 blocks out.
- A wool of the ring that "had no effect" with the warden in its cell (the third run at E) is the case mode6 saw twice and
  did not explain; the trace has the build's steps now (`bury_trap`), so the next one can be read.
- Why the fetch's walk stood 0.2 blocks short of its cell at E is not read: the fetch's lines were not in the trace then.
  The bound and the next cell keep the call from being cut; the stand itself is not mended. No run has met it since.
- The other scenarios' starts (170, 50 and 40 blocks out) were not looked at with the count.
