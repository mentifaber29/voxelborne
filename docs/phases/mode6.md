# mode6: the ground readied for the sand trap (where a called warden comes out, and carpets where the trap would not fit)

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). The owner's word after mode5, asked
whether the bow's stand or the sand trap comes next: the sand trap, by making room round the shrieker, the ground such
that the trap works there, with helper blocks where they are needed.

## 1. The case

mode5's second wave ([`mode5`](mode5.md), section 4.2): at the first city three wardens in a row came out where the
trap had no room (twice 6 over the shrieker's floor, once with no block to stand on beside it), and at the fifth the one
shrieker reached had none (0 of 68). The trap itself held every warden that came out where it fit. So the round is
about where a warden comes out, and whether that ground can be made the trap's before the call.

Two things were not known: where exactly a called warden comes out, and what of a city's ground a survival player can
change there without being heard.

## 2. Where a called warden comes out (measured)

The arena of the server tests, a shrieker that summons, the bot in survival mode on it under Resistance (it shrieks every
10 s with a player on it; each warden taken out by command as soon as it is seen, so the warnings stay at 4 and every
later shriek tries again): `src/body/sandTrapMode6.itest.ts`.

| Probe | Ground | Wardens | Where |
| --- | --- | --- | --- |
| `only` | a carpet on every cell of the floor within 5 of the shrieker but one | 3 in 4 tries | all three in that one cell |
| `onTop` | a carpet on all of it, a stone pillar 4 high 2 west and 1 south | 3 in 26 tries | all three on the pillar's top, 4 over the floor |
| `over` | a carpet on all of it but under a stone floating 3 over the floor (the floor's cell under it open, 3 high) | 3 in 19 tries | all three on the stone's top, none on the floor under it |

So the rule this round works with, and which the probes held to: each try of a call takes one column at random within 5
blocks of the shrieker along x and z (121 columns, the shrieker's own among them), and in it the highest cell, from 6
above the shrieker down to 6 below it, that nothing a body collides with fills and that has a full top under it. The
warden comes out there when its body (0.9 wide, 2.9 high) has room and no water there; else that column gives none, its
lower cells no more than the others. A call tries 20 times, and a call that finds no place calls none: the next shriek,
10 s on with the warnings at 4, tries again. A carpet is no such place and makes none over it. With one place left, 9
wardens in 49 tries (18 %; one place in 121 columns, 20 tries: 15 %).

What the body does there, the same arena with a sculk sensor 3 blocks from it and no shrieker (`quiet`): a cobblestone
set beside it was heard at once; a carpet set, the carpet dug, and a walk of 3 blocks standing over carpets were not
heard; the same walk over stone was heard.

And the ring (`ringCarpet`): a warden summoned coming out of the ground, a carpet in the cell east of it with one wool on
the carpet, wool 2 high on its three other sides: it stayed in that ring for 32 s, and buried for 20 s more with three
sand let fall in.

## 3. What was built

### 3.1 The places counted as the game takes them (`sandTrapPlan.ts`; `trapPlanKnobs.byColumn`)

`spawnCellOf` is the rule of section 2 for one column, over a reading of each cell (`SpawnCell`: open, a full top,
water, the lowest point of what is in it; `sandTrap.ts spawnOfBlock` reads a block so: its collision boxes and
`waterlogged`). `spawnPlaces` gives one place a column, and `trapRoom` counts them. Before, every cell with a full block
under three free ones counted, on any level: two in a column under a ledge, where the game takes only the ledge's top.
`perShriek` and `shrieksAsked` are the chance that a shriek brings a warden and the shrieks a call waits for to have one
in 9 calls of 10 (one place: 12, the most; 10 places: 2; all: 1); the call's wait is 50 s and 10 s for each shriek more
(`callMsFor`), so 50 s on open ground as before and up to 160 s with few places.

### 3.2 A carpet as a cell of the trap's plan (`sandTrapPlan.ts planOne`; `trapPlanKnobs.carpets`)

A carpet is a kind of its own (`kindOfBlock`; before, it was "other", no trap where one lay). A body stands on it. As
the lower cell of a ring's side it stays, and the wool is set on its top, as over a shrieker (mode5's side; the probe
`ringCarpet`). Higher in a side, on a block (the top of a step the readying laid it on), it is taken up and the wool set
in its cell. At the last corner, where the block under the feet is set, a carpet is taken up first (`uncarpet`).

### 3.3 The ground readied (`sandTrap.ts readyGround`, `trapPhase.ts`'s phase `ready`; `bury.ready`)

Before the body stands on the shrieker, under the phase `ready` (a warning then is the call's beginning, not a reason to
leave), the call:

1. reads the stands: the cells the body walks to from where it stands (`reachableCells`, dry), within 7 of the shrieker
   along x and z and 6 up or down, none on a sculk sensor or a shrieker;
2. counts the places a warden can come out at where the trap would not fit and, for each, the stands from which the top
   under it is in the player's reach and sight, crouched (`faceSight`: the rule every click of the body is held to);
3. makes carpets of the wool it carries beyond the trap's 12 (2 wool, 3 carpets, in the inventory's grid);
4. from where it stands clicks a carpet onto every such place it sees; then sneaks to the stand that sees the most of
   those left, and again, recounting the places each time (a carpet's column can give a place further down);
5. stops when none is left that a stand sees, after 20 stands or 150 s, when the carpets run out, or when a warning
   brings the shriekers to 3 (the next one calls).

The room the call is refused by is then counted as the ground is: before the readying, as it will be with a carpet on
every place a stand sees (the count of a refusal says so), and after it as it is. The result says how many carpets were
laid and how many places where the trap would not fit are left.

### 3.4 The catalyst among the items (`sandTrap.ts fetchCatalyst`)

The fetch walked to the first item within 8 of the warden's cell. With a carpet taken up at the trap that was the carpet:
in two kills in a row the warden was dead and the catalyst left (section 4). It takes the catalyst now, and an item whose
kind the client has not been told only where no catalyst is known.

### 3.5 Three mends the measurements of sections 4 and 5 asked for

- **A wool on a carpet's top** (`sandTrap.ts setWool`, `carpetTop`). The player rules look for a block's top at its
  cell's top (`vanilla.ts facePoints`), and a carpet's is 1/16 over the floor: from a corner of the ring a ray to the
  cell's top over the carpet beside it meets nothing, and the click was refused as "its top cannot be seen from the
  eyes" (section 4.1: the ring's first wool, 0.5 s after the warden came out). The click is now given a point on the
  carpet's own top that a ray from the eyes meets first, within reach, as the rules already take a caller's point on a
  slab's top (w2's `delta`); none, and the wool is refused in words of its own. The rules themselves are unchanged.
- **The catalyst picked up from beside it** (`sandTrapPlan.ts pickupCell`; `bury.pickup`). With a carpet the lower cell
  of a side, the dead warden's catalyst came to lie in that carpet's cell under the side's wool (pushed out of the sand
  as an item is out of a block), where no body stands; the fetch walked at that cell three times and left it. It walks
  now to a cell from which a player's pickup reaches the item (the body's box grown by 1 to the sides and 0.5 up and
  down, met by the item's own): its own where a body stands there, else the nearest beside it. The cells are the
  search's of reflexes.ts, which takes a carpet for a block stood on top of: a cell over a carpet is taken at the
  carpet's own height (the first build of the mend missed that and found no cell beside the item).
- **A walk to a stand that gets nowhere** (`sandTrap.ts readyGround`, `readyReach`; `bury.standFloor`). At city D
  (section 5) a walk of the readying to its next stand took the body onto a ladder of the city; crouched, a body holds
  on to a ladder, and it hung there still until the standstill watch cut the call after 30 s, and again on the model's
  next call. A walk to a stand now has 4 s and 1.5 s a block (20 s each before), and one that got the body less than
  half a block on ends the readying, which then goes on to the count and the call. A stand is a cell over a full block
  (the eyes it is chosen by are a full block's height over its floor) with no ladder, vines or scaffolding in it or
  over it.

`trapLog` is a test's ear on the readying, the build's times and the fetch (sections 4 and 4.1); a game has none.

### 3.6 The pack (`packs/deep_dark.md`)

The trap's line says where a warden comes out, that the call readies the ground with carpets and needs wool beyond the
12 for them (64 in all), and what is left to the count. The call's line says the readying's time and the longer wait.

## 4. Measured in the arena

The ground `hall`: a wall 8 high 3 north of the shrieker along the whole arena (a hall's side), five bottom slabs and two
blocks 1 high on the floor within 5 of the shrieker, a sculk sensor 5 east and 4 south; the bot in survival mode with
64 wool and 6 sand, 2 blocks from the shrieker; the reflexes on.

- The line (every knob of the round off, `skillLine`): refused, "room at 40 of the 92 places".
- mode6's count before the readying: 40 of 92 (one place a column changes nothing on this ground); with a carpet on every
  place where the trap does not fit that the levels allow: 40 of 40 (52 carpets).
- The readying of the first build (stands chosen by distance alone, 4.3 from the eyes to the top's middle): 35 and 36
  carpets, then 14 stands tried. In the one of them read in full, 14 clicks failed, each with something in the line of
  sight (the wall or a block 8 times, a slab 4, a carpet 2), and 11 walks to stands behind the wall found no path. Three
  calls: two kills at places that fit, the catalyst picked up both times, and one try failed: the warden came out at a
  place left uncarpeted beside the sensor, and the retreat took the body away unhurt (the arena is too small to get out
  of its smell).
- The readying as built (section 3.3): 41 carpets in 25 to 29 s, the 11 places left all behind the wall, where no stand
  is; no warning while it ran. Two calls, two wardens at places that fit, both dead (259 and 260 s after the sand), the
  body lost no health. Both times the catalyst was left: section 3.4.
- (The run with section 3.4 is section 4.1.)

### 4.1 After the catalyst's mend, with the build's times

The same ground, the code of section 3.4 and on (each line one run of the probe):

| Run | Calls | Wardens dead | Catalyst carried | What else |
| --- | --- | --- | --- | --- |
| 3.4 | 2 | 2 | 0, 0 | the fetch's way not yet in the probe's lines |
| 3.4 | 1 | 0 | | the try failed: a wool of the ring's lower cells "had no effect" (the server did not set it); the retreat took the body away unhurt |
| 3.4, times | 3 | 2 | 1, 1 | the first try failed 0.5 s after the warden came out: the wool on a carpet's top, "its top cannot be seen" (section 3.5) |
| the carpet's top | 3 | 3 | 0, 1, 1 | the first catalyst lay under a wool, in a carpet's cell (section 3.5) |
| the three mends, the pickup's first build | 3 | 3 | 0, 0, 1 | twice the item lay in a carpet's cell and no cell beside it was found (section 3.5) |
| the three mends | 3 | 3 | 1, 1, 1 | each fetch walked to a cell beside the item |

With the build's times, 11 kills in 12 calls (the one failure the carpet's top): the body at its first corner 0.3 to 1.5
s after the warden came out, the ring closed at 2.5 to 3.7 s, the body on the ring's top at 4.2 to 5.2 s, the third sand
landed at 6.0 to 7.0 s; the warden did not move from its cell's middle in any of them (it comes out for 6.8 s and sniffs
until 11.1 s: mode3). No health was lost in any run. The wool that "had no effect" was before the build's times: its
cause is not known (section 6).

### 4.2 The room at real cities (`cities`)

Nothing set, the bot a spectator, at mode4's five cities of the tests' seed: every sculk shrieker that calls a warden
within 80 blocks of each city's middle, counted three ways (the readied count with the levels' rule of the plan's
default: places from 2 under the shrieker's floor to 1 over it, which is about what the stands of section 3.3 see).

| City | Shriekers | Under one place in two refused: the line | mode6 once readied | Places left after it, by why |
| --- | --- | --- | --- | --- |
| A (-13616, -2560) | 31 | 27 | 18 | 496 above the shrieker's floor, 206 below |
| B (-13248, -320) | 22 | 16 | 14 | 389 above, 421 below |
| C (-12160, -4208) | 44 | 38 | 26 | 841 above, 345 below |
| D (-16480, -3456) | 35 | 28 | 22 | 547 above, 847 below |
| E (-15648, -4032) | 30 | 27 | 18 | 808 above, 327 below |

So 26 of 162 shriekers gave the trap its room before, 64 would once readied. What is left is the other floors within
6 of a shrieker: a city's ledges, walkways and the halls under them.

## 5. Runs with the model

`ac5-warden-called` with claude-haiku-5-5, check runs, at four of mode4's five cities (C was not run), in two waves: the
first on the code of sections 3.1 to 3.4, the second on all of section 3 (the pickup's cells over a carpet from its
second run on). The scenario passes with a sculk catalyst carried; a run ends there, so its fetch is in no trace.

| Wave | City | Outcome | Seconds | Model calls | Calls of the trap | What happened |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | A | passed | 445 | 5 | 1 | readied (about 35 carpets), killed |
| 1 | E | given up | 776 | 34 | 2 | readied 54 carpets, then refused (6 of 53, section 6); the next shrieker's try failed, a wool of the ring "had no effect", the retreat 23 blocks |
| 1 | B | passed | 378 | 4 | 1 | killed |
| 1 | A | passed | 412 | 9 | 2 | the first shrieker refused before the readying (19 of 42 counted with carpets), the second killed |
| 1 | E | timeout | 1800 | 38 | 0 | no shrieker's floor reached from the start, 25 blocks over the city; a walk's warnings called a warden 20 blocks off, the body's reactions took it away |
| 1 | D | given up | 1136 | 33 | 7 | a stand not reached; a wool the server refused (the click on a carpet's top of before section 3.5); a refusal (9 of 24); twice on a ladder until the standstill watch cut the call (section 3.5); a shrieker 9 off; the last warden came out out of reach, the retreat 52 blocks |
| 2 | D | passed | 476 | 5 | 1 | readied (about 22 carpets), killed |
| 2 | E | given up | 867 | 32 | 0 | no shrieker in sight from any place the walks reached (the same start) |
| 2 | D | passed | 475 | 8 | 2 | the first shrieker refused (none of its 17 places fit, carpets counted), the second killed |
| 2 | B | passed | 383 | 4 | 1 | killed |

No bot died and none lost health in the ten runs (a first run at D was lost to a test server that did not come up and is
not counted). At A, B and D 6 of 7 passed, D's three runs 0 of 1 in the first wave and 2 of 2 in the second; the six
kills took 4 to 9 model calls. At E no run passed: twice the model found no way from the start down to the city's floor
(section 14 of `AGENTS.md` names that start), and its one warden the trap had room for got away at a wool. Of the ten
wardens the trap called, six were killed, all four failed tries were in the first wave, and each left with no health
lost by the retreat: twice a wool of the ring (E: "had no effect"; D: refused, the click on a carpet's top before section
3.5), once the first stand not reached (D: 6.5 s after the warden appeared, the stand one up from the shrieker's floor),
and once a warden that came out 3 over the shrieker, out of the body's reach (D, after the two calls the ladder cut),
which then attacked and was left behind by the flight. mode5's mended code had passed 2 of 4 runs with the sand trap and
mode4's 5 of 9, with two deaths.

## 6. Open

- A wool of a ring's lower cells that the server did not set, with the warden still in its cell (once in the arena and
  once at city E, both on the code before section 3.5's mends): the click went out and the cell stayed air. It was not
  seen in the 12 builds with the build's times (section 4.1) nor in the second wave.
- The count before the readying said the room would do, and after it the call was refused at city E (6 of 53, 43 of
  the places left on a floor under the shrieker's), after 34 s and 54 carpets: the readying had stopped at its 20
  stands. Why the two counts lay so far apart is not known (the trace has neither count's places).

- A place on another floor that no stand sees is left: a ledge over the body's eyes, a floor under a wall. A pillar of
  wool to a ledge, carpets there and the pillar taken down was not built.
- The readying's stands are the cells the body walks to when it begins; a carpet laid cuts no walk, but a way opened or
  shut after that is not seen.
- Carpets stay where they are laid: the ground of a city has the call's carpets afterwards.
- City E's start: the model did not get from it to a shrieker's floor in two runs of three. That is the start's and the
  walks', not the trap's; C was not run.
- Sculk veins over a place: a carpet is clicked onto the top under the vein's cell, as a wool is; not measured with a
  vein there.

## 7. Tests

- `src/body/sandTrapMode6.test.ts` (unit): the rule of a column (the floating block, the pillar, a top with no room, a
  carpet, the search's 6 up and down, water, a top slab), the count by column against the line, the chance a shriek and
  the shrieks a call waits for, a carpet in the plan, the readied ground, a carpet that shows a place under it, a block
  as the game reads it, the cell a dropped item is picked up from.
- `src/body/sandTrap.test.ts`: the ledge's count and a carpet's kind changed with the round (the line is in the new file).
- `src/body/sandTrapMode6.itest.ts` (server): the probes of sections 2 and 4.
