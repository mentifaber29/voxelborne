# Round w2d (Windows): vanilla building after settlement run 6

A follow-up to [w2b](w2b.md) and [w2c](w2c.md), 2026-11-19, on `claude/w2d-vanilla-build-62ce66`
over `rework/windows-parallel` at 9ea208e. Since w2c the owner builds from afar
(`BUILD_PLACE=remote`) while the rest of the system is made; vanilla building (`BUILD_PLACE=vanilla`,
the body's hands) is kept and improved in parallel, on pool servers 1 to 4 (peaceful). The open
points, in the order asked: w5c's findings 8, 9, 7 and 10 from run 6 of `bw5-settlement`
([w5c](w5c.md), section 3), and `water.itest.ts`, which went 1 of 3 with all eight servers busy.

## 1. What went wrong

Read from run 6's trace and its planner store (`runs/2026-11-19_settlement-run_s5/` in the
w5 worktree), then each confirmed by a server test that fails on the code before this round.

- **Finding 9, a helper under every ceiling plank.** cottage-two's building package (blob
  `e1f4d8ec…`) has walls of logs and glass panes, on them a rim of logs lying along the walls
  (`axis=x` on the north and south rows, `axis=z` on the others), and inside the rim a flat
  ceiling of planks over the room. Two things made all of it "floating":
  1. The order (`order.ts`, `needOf`) waited for the side whose click gives a block's state: a log
     lying east-west only against a block east or west of it. That was right for w2's look and
     click, but since w2b the hands place a block with states with a plain click from any side
     and set the state by command. Each rim log's axis points along the rim into the air beyond
     the walls, so no log of the rim was ever held, and no plank inside it. The roof's gable rows
     on the rim went the same way.
  2. The executor (`execute.ts`) gave every cell the order listed as floating a line of helpers
     of its own, even when the cells before it in the row had been placed meanwhile and held it.
     The trace shows it: a dirt helper under (6325, 69, 18459), then the plank there clicked
     against its neighbour (6325, 69, 18458), not against the helper. 166 helpers for cottage-two,
     about 4 cells a minute under the roof.
- **Finding 8, a floor over the cells left for lack of their block.** The executor placed every
  cell it could, in layers from the bottom. A cell whose block was not carried failed at once
  ("no cobblestone carried"), and the layer above went in over it. Under a floor, with the ground
  below and the foundation beside, such a cell had no face left to click through: 53 of them in
  cottage-one, and "no spot to stand on" in the takes after.
- **`water.itest.ts` flaky under load: a race in mineflayer's dig.** In the two failed runs (w2c,
  `runs/2026-11-19_build-itest_s7-…`) the hands dug a seagrass the structure wants water
  in. The bot's world then showed air, and 13 pours followed, each emptying the bucket and changing
  nothing, until the build gave up with "want water, have air". A water bucket empties without
  change only into a water source. So the server had water there, and the bot's world was wrong.
  Why: mineflayer's `dig` ends only once the cell is air in the bot's own world, and it sets that
  air itself when its own timer for the dig runs out (`finishDigging`,
  `bot._updateBlockState(pos, 0)`). A seagrass (hardness 0) breaks on the server at the start of
  the dig, and the server sends the water it leaves at once. When the bot's timer fires after that
  update, the air overwrites the water, and the server never sends it again. With the bot's event
  loop busy (all eight servers testing), the timer fires late. The game's own client keeps the
  server's word for the blocks it predicted; mineflayer does not.
- **Finding 7, building on under fire.** The reflexes do steer during a build: in the new server
  test the defend reflex took over at every hit, and the hands waited while it steered. But against
  a skeleton it cannot reach, the defend reflex gives up after 8 s ("stayed out of reach … the bot
  builds nothing to get to it … a bow would reach it"). The hands then built on, the skeleton shot
  again, and so on. Nothing stopped the build, where a reflex stops a program and the model decides.
  (The hands did not click in the first seconds after a hit even before this round: the defend
  reflex takes over within a quarter of a second, and the hands wait while it steers. What was
  missing is what comes after it lets go.) Whether that is all of run 6's death is not known: the build tools' results carry no body events,
  so run 6's trace does not say which reflexes ran in those 20 s.

## 2. What was built

| file | what |
| --- | --- |
| `src/build/placing.ts` | `sidesToPlace(target, item, data, plain)`: the sides a click places a block against; with `plain` (the hands set states by command), every side a click places the item against at all, else only those whose click gives the state |
| `src/build/order.ts` | `buildOrder(diff, world, data, { plain })`: `needOf` uses `sidesToPlace`, so with `plain` a lying log waits for any block to click, not one along its axis. `heldNow(pos, target, world, data, { plain })`: the order's own rule against the world as it stands now |
| `src/build/execute.ts` | `BuildHands.setsStates`; the order with `plain` while the hands set states. **Floating cells:** first whichever one the blocks placed since hold (`heldNow`), placed as any other; a line of helpers only for a cell nothing holds yet, its sides by `sidesToPlace`. **Lacking cells (finding 8):** a place that fails with `missing_item` for the cell's own item marks the cell lacking and keeps a way in to it: the shortest way through open cells to air or water the structure keeps, or to a cell outside it or left as it is (up before the sides, at most 6 deep). The cells on that way are not placed while it lacks ("kept open as the way in to (x, y, z), which waits for …"); they are reviewed at each pass, and released once it stands. Not for hands that place from afar |
| `src/body/buildHands.ts` | `setsStates` (true while the state setter works). **The dig resynced:** while a cell is dug, every `block_change` and `multi_block_change` the server sends for it is kept; after the dig, if the bot's world differs from the server's last word, a moment (300 ms) for a later word, then the bot's world is set to it (`dig_resynced` in the trace). **Under attack (finding 7):** the hands record each hit of an entity on the bot (`entityHurt` with a source; an arrow's is its shooter) and when a reflex or the model's program let go of the bot (`settled` took longer than 50 ms). `gate`, before every walk, click and dig: after a hit, nothing until 5 s without one (`under_attack`, `attack_over`). The build stops (`attack_stop`, a stop as from outside: helpers down, the bot out of the box, "Stopped (under attack by …)") when the same attacker hits again after the reflexes let go of the bot twice since its first hit within a minute, when it is hit twice with no reflex answering, at health 8 (the reflexes' own level for running), or after 30 s of attack. The cleanup after a stop is not held up by it |
| `src/body/buildHands.ts`, after the first model run (section 5) | **The build's own blocks are not dug as what lies between.** A block the hands placed this build is dug only by the hands for itself (`digOnly`: a wrong click, a support taken down) or when the bot digs itself out of a walled-in box; mine's line to another block and the pathfinder's way are refused (`dig_refused_own`). `Scaffold.down` and `digLeft` dig a column's leftovers only when in sight from where the bot stands; the others go to `clearLeftovers`, which seeks a spot. **Before a door or a gate** (the order places them last), the columns left standing come down while the way through it is open. `dug_own` in the trace: a block of the hands' own dug, with where the bot stood |
| `src/build/library.ts` | `cottage`, the owner's vanilla test house (section 5) |
| `src/eval/scenarios/building.ts` | `bw6-cottage` and `bw6-cottage-from-nothing` (section 5) |
| `src/build/fixtures/oak-cottage.schem` (new) | run 6's cottage-two, cut from its package to the house (8x7x9, 360 blocks); `fixtures/README.md` says where from |

## 3. Findings while testing

1. **The rim was the cause, not the ceiling.** The stone cottage's ceiling stands on cobblestone
   walls, and took no helper in w2b either. The oak cottage's ceiling stands on a rim of logs
   lying along the walls, and before this round its whole layer and the gable rows on it were
   floating. With either fix alone it would have gone faster. With the order's `plain` sides there
   is nothing floating left in it at all (unit test).
2. **The old code did not finish the oak cottage** in the test's 25 minutes: 302 placed in 1,502
   s, 100 helpers, 145 columns, and "no line of free cells within 8 from a block that stands to the
   east or west of it" for the rim logs. The helpers took 1,034 s of the 1,502, and the part above
   the walls went at about 8 cells a minute (run 6: 4).
3. **The water flake is reproducible without load.** In the new test the bot's dig timer for a
   seagrass is made late (400 ms, as a busy event loop makes it). The old code fails every time,
   exactly as in w2c: 6 pours, "place (1,5,1): want water[level=0], have air". The fix applies to
   every block that leaves something when it breaks at once. A block that takes time to dig breaks
   on the server at the finish packet, which the timer sends before it sets the air, so its update
   comes after and there was no race.
4. **The skeleton test's own pitfalls.**
   - A summoned skeleton has no bow on these servers (`/summon` without `equipment`): it walked up
     like a zombie and the defend reflex killed it. With `equipment:{mainhand:bow}` it shoots.
   - On the floor it could still be reached (the defend reflex killed it once). On a stone pillar
     five high it cannot be reached from the floor.
   - With the ring of walls between them, one skeleton hit only three times in 52 s. Hence a flat
     floor of 9 by 9.
   - On easy a skeleton's arrows spread so wide at ten blocks that it once hit only once in 40 s,
     and then neither the old code nor the new stops. The test sets normal for itself (and puts the
     server back): 6 to 9 hits in a build.
5. **The stop rule, three tries.**
   - "No hit for 5 s ends an attack" alone: every defend attempt against the skeleton out of reach
     ended in 5 s of quiet, and the build went on and finished, under 7 hits.
   - "The same attacker again after one reflex let go": the zombie test stopped. The second zombie
     hit while the reflex fought the first, then again after the reflex let go of the first.
   - "Again after two let-goes": the zombie test finishes, the skeleton test stops.
6. **Three skeletons out of reach and no armour: the bot died in the reflexes' hands**, the hands
   doing nothing after the first hit. Defend three times for 11 to 12 s each ("stayed out of
   reach", health 20, 15, 10), take_cover only at health 6, dead during it. Against shooters out of
   reach, the defend reflex walks about in their sight, and cover comes only at the running level
   of health. That is the reflexes' (`src/body/reflexes.ts`, the Mac's). The build test now gives
   the bot iron armour and one skeleton, so that it tests the build and not the reflexes.
7. **Finding 10, the model's own digs: explained, not built.** The record of what was dug for the
   way (`dugOnTheWay`) lives in the build's hands and sees only what is dug while a build runs.
   The model's programs dig through `src/body/api.ts` and the pathfinder (the Mac's files), between
   the builds, and some of that digging is the work it was asked for (run 6's mine for cobblestone).
   A record for it would have to live beside the programs (the agent, the main session's code), and
   tell a walk's way from a mine. Left for the owner and the main session.

## 4. Tests

- `npm test`: 597 tests, 595 passed, 2 skipped (w1's contract tests); `npm run typecheck` clean.
  New: one in `order.test.ts` (a ceiling on a rim of lying logs: 16 floating by look and click, none
  with `plain`, each rim log on the wall under it; `heldNow`), three in `execute.test.ts` (a row of
  four floating planks: 3 helpers under the first only, before 12; a rim of lying logs with states
  set by command: no helper; a floor over a layer that runs out of cobblestone: the plank over the
  middle cell kept open and named, the second take finishes). All three fail on the old
  `execute.ts`.
- **Server, each new test against the code before this round:**

| test | before (old code) | after |
| --- | --- | --- |
| `build.itest.ts`, run 6's oak cottage | not finished in 1,502 s: 302 placed, 100 helpers, 145 columns | **360 placed in 248 s, one pass, 0 helpers**, 5 columns, 54 states set, every block exact |
| `build.itest.ts`, a floor over a middle of stone bricks not carried | the floor laid over them: 41 placed | 32 placed, the 9 bricks and the 9 planks over them left open; the second take 18 in 9 s, all as wanted |
| `water.itest.ts`, a seagrass dug with the bot's dig timer late | not finished: 6 pours into the water, "want water, have air" | built in 1 s: the plant's water seen (`dig_resynced` once), no pour |
| `buildMoves.itest.ts`, a skeleton out of reach shooting (normal) | built on between the reflexes' tries: 81 placed in 90 s under 6 hits and 5 defend tries ("stayed out of reach"), not stopped | 8 hits, health never below 16.6, no click or dig under fire nor while a reflex steered; stopped after 70 s, "under attack by skeleton (it hit the bot again after the reflexes had let go 3 times)"; every helper down; taken again with the skeleton gone, the last 23 in 12 s |

- **The stone cottage** (w2b's fixture, 315 blocks): 315 placed in 170 s, one pass, 0 helpers, every
  block exact (w2b: 166 s, w2c: 171 s). It had no helpers to save. Its slowest layer is the top of
  the walls (36 clicks in 61 s: the slab eaves outside them), not the roof.
- **All four files on the final code**, on servers 1 to 4 at the same time (and the main session's
  on 5 to 8), so under the load in which `water.itest.ts` went 1 of 3 in w2c:

| file | result | notes |
| --- | --- | --- |
| `build.itest.ts` | 12 of 12, 749 s; after the model runs' fix 13 of 13 (the library's cottage added), 822 s | the oak cottage 360 in 255 s, 0 helpers; the stone cottage 315 in 165 s; the lacking floor 32, then 18 in 8 s; the state tests, tower, room, lawn, too few blocks, pool, pond and sealed drop as before |
| `buildMoves.itest.ts` | 11 of 11, 731 s; after the fix 11 of 11, 743 s | the zombie test fights, waits and finishes (lowest health 20 in this run); the skeleton out of reach: stopped after 5 hits ("let go 2 times"), lowest health 17.5, taken again it finished. A run before the skeleton test was set to normal: 11 of 11 too, stopped after 4 hits on easy |
| `agentTools.itest.ts` | 3 of 3, 159 s; after the fix 3 of 3 | `BUILD_PLACE=vanilla` |
| `water.itest.ts` | 4 of 4, three times; after the fix 4 of 4 (the room dug free and put back with the new rule) | the late dig: `dig_resynced` once each time; the lake, the pond and the room as in w5c (in w2c: 1 of 3 under the same load) |

## 5. Model runs with vanilla building

The owner, after the round above: "So feel free to run a complete vanilla test run, where he already
gets the items or also where he has to gather everything himself, so starts at 0, so to speak (a
simple building with basic materials only, but also things for stairs, fences, doors, glass
etc.)". Mobs come later; the pool servers stay peaceful.

**The house.** `cottage`, new in the build library (`src/build/library.ts`): 5 by 5 and 5 high,
with a fence 2 south of it, 103 blocks. A cobblestone floor, walls of oak planks with oak log
corners, an oak door, a glass pane in the east and west walls, a wall torch inside, a gable roof of
oak stairs with a ridge of planks, and in front four oak fences with an oak fence gate. Its bill:
40 oak planks, 25 cobblestone, 20 oak stairs, 8 oak logs, 4 oak fences, 2 glass panes, an oak door,
an oak fence gate, a torch. The body's hands alone build it in 62 s (server test, every block
exact).

**Two scenarios** (`src/eval/scenarios/building.ts`), both on the flat grass of w3's scenarios:

- `bw6-cottage`: the bill and w3's kit carried (water bucket, diamond pickaxe and shovel, 32 dirt,
  bread), a plains start. Budget 1,200 s, 50 model calls.
- `bw6-cottage-from-nothing`: nothing carried; the goal names the bill and says to get and make
  everything. A forest start for the oak, kept day. Budget 7,200 s, 300 model calls.

Every model gpt-6-luna (the owner's `.env`), `BUILD_PLACE=vanilla` for the runs, servers 1 and 2.

**Expectations, written before the runs.**

- `bw6-cottage`: one `build_structure`, then `wait_build` until "built"; one pass, about 1 to 2
  minutes of building as in the server test; 4 to 10 model calls; success.
- `bw6-cottage-from-nothing`: the model gathers oak logs (about 35 for the planks, stairs, door,
  fences, gate, sticks and tables), crafts a crafting table and wooden then stone tools, mines about
  40 cobblestone (the floor, a furnace, tools), finds sand and smelts six glass for the panes, makes
  charcoal for the torch, and only then builds; or builds part and gets the rest after "Missing".
  30 to 90 minutes, 60 to 200 model calls.
- Risks, from nothing:
  - Sand: a forest has none of its own; the model may have to look for a river or a lake.
  - The wood: birch beside the oak, and oak planks made of birch logs are not possible; the model
    must take oak.
  - Dirt for helper columns: nothing carried; the roof's ridge is beyond reach from the ground.
  - No water bucket: the hands' planned drops off the roof need one (a bucket needs iron).
  - The build's box: the forest is cut flat by the setup, but leaves above it may float.
- I stop a run when nothing changes for 10 minutes (no block placed, no item got), or at the budget.

**Results.** Both runs started at the same time, A on server 1 and B on server 2.

| run | result | model | the build |
| --- | --- | --- | --- |
| A, `bw6-cottage` | success in 74 s, no death | 4 calls; 58,468 input tokens (43,472 cached), 164 output | 72 s over 3 passes, 103 placed, and "Not finished … no oak_planks carried" at its end (below) |
| A again, after the fix below (server 4) | success in 78 s, no death | 5 calls; 74,699 input (59,024 cached), 644 output | **60 s, one pass, 102 placed**, "built, every block as wanted", 2 columns |
| B, `bw6-cottage-from-nothing` | **success in 1,299 s (22 minutes), no death** | 45 calls; 2,092,940 input (2,028,280 cached, 97 %), 13,153 output | 75 s over 2 passes, 104 placed (the code before the fix; it had planks to spare), every block as wanted |

What B did, from its programs:

| time | what |
| --- | --- |
| 0 to 180 s | oak logs, planks, a crafting table, sticks, wooden tools |
| 180 to 460 s | 24 dirt and 30 stone; a stone sword; more oak, crafted into the stairs, fences, gate and doors |
| 460 to 1,040 s | six sand from a lake's bed: swims and dives, its programs cut nine times by the breath reflex ("running out of air"); a furnace, the sand smelted with planks, the panes crafted |
| 1,040 to 1,230 s | a stone pickaxe, three iron ore smelted, a bucket, and water in it (the pack: a water bucket for coming down) |
| 1,254 s | `build_structure` at the site; built 75 s later |

Against the expectations: A as expected, but the build of the first A ended one block short. B was faster
than expected (22 minutes, 45 calls rather than 30 to 90 minutes and 60 to 200 calls). It got all
of its blocks itself, oak only, and a water bucket of its own. It spent ten of its 22 minutes on six
sand under water: that is the gathering in water (the Mac's), not the building.

**The block short in the first A, and in the server test** (found from A's trace, then
reproduced by the hands alone): the cottage's leftover helper column, one block inside the room,
stood until the pass's end, and the door, placed last, had closed the room by then.
`Scaffold.digLeft` then went at it with `mine` from outside, and `mine` digs what lies between the
eyes and the block. Checked by RCON in a one-pass run: the oak log and the plank beside the door
were gone on the server, dug at 53.6 s and 56.7 s, then the helper. The next pass put the log back.
For the plank, the bill's 40 were used up ("no oak_planks carried"). The run counted as a success
anyway: its check had seen every block before the dig. The server test (the cottage with a spare
of every item) took 104 placements for 102 cells. Fixed in `buildHands.ts` (section 2): the build's
own blocks are never dug as what lies between, leftovers are dug only from where they are in sight,
and the columns come down before a door or a gate goes in. The server test now asserts 102
placements, and A again built it in one pass with the bill alone.

## 6. Not verified

- **A settlement with vanilla building on this code.** Run 6 was on the code before this round;
  the cottages here are one house of 103 blocks on flat ground. The planner's packages (slopes,
  earthwork, water) with these hands are not run again.

- **No model run.** The owner builds from afar for now. The fixes are proven by the server tests
  and run 6's cottage. Run 6's cottage-one (the lacking layer) would now keep its floor open over
  the 53 cells and go back lacking. Whether the model then brings the cobblestone and the second
  take fills them is not measured.
- **Run 6's death itself** is not explained from its trace, which has no body events for builds
  (section 1). The rule is tested against one skeleton out of reach. A creeper (the flee reflex)
  or a witch while building was not tried.
- **The way kept open for a lacking cell** is the shortest through open cells. Whether the bot then
  finds a spot from which to place the lacking block through it is tested for a floor (a hole one
  wide and two deep) only.
- **The order with `plain`** changes which blocks go first for every build with states. The stone
  cottage, the state test and the house tests passed with it. w2's long house series
  (`house.series.ts`) was not run again.
- **The dig resync** reads the server's packets the way mineflayer 4.x reads them for 1.21.11. A
  version whose `multi_block_change` reads otherwise falls back to mineflayer's own view.

## 7. Changed lines outside my files

My files: `src/body/buildHands.ts`, `src/build/execute.ts`, `placing.ts`, `order.ts`, the server tests
`build.itest.ts`, `buildMoves.itest.ts`, `water.itest.ts`. Besides them:

- `src/build/order.test.ts` (+29, −1) and `src/build/execute.test.ts` (+50, −4): the unit tests of
  `order.ts` and `execute.ts`; the fake hands can run out of an item and set states.
- For the model runs (section 5): `src/build/library.ts` (the `cottage`, +27) and its test
  `library.test.ts` (+5, −1); `src/eval/scenarios/building.ts` (two scenarios, +26);
  `src/brain/packs/packs.test.ts` (+3: the two scenarios are building's); `packs/building.md`
  (the two ids in its `scenarios`).
- `src/build/fixtures/oak-cottage.schem` (new) and `src/build/fixtures/README.md` (+6).
- A worktree `.env` (not in git): the main checkout's without the API key, `BUILD_PLACE=vanilla`.

None of the Mac's files (`src/body/reflexes.ts`, `blocks.ts`, `api.ts` as they are), and nothing of
the main session's (`remoteHands.ts`, `agentTools.ts`, the control and dashboard code).
## 8. Part 3: run 7's settlement as a player, and undo

The main session made a real settlement a fixture (`src/build/settlement.itest.ts`, run 7's two
cottages of gpt-6-luna and their road, `src/build/fixtures/settlements/run7-two-cottages`) and
found one cell left as a player: cottage-two's `lantern[hanging=true]` at package cell (4,3,7),
"against the down face of cobblestone: no spot to stand on". Merged first: `rework/windows-parallel`
at 755aee6 into this branch (e22cb62).

### 8.1 The lantern in a niche

Reproduced alone: the settlement laid, its packages placed from afar but for the lantern and the
door, then the rest as a player. With the panes placed from afar (`setblock strict`, so a bare
pane, a post alone) the lantern went in through a pane from outside. With the panes connected as
the game connects one placed by a click, the run's message came back. Why:

- Cottage-two's room is one block high: a layer of cobblestone at y 2 inside, the ceiling at y 4,
  the room y 3 between. The lantern hangs at (4,3,7), with cobblestone above, below and to the
  south.
- The only way into that space is the doorway at (2,·,4). The door goes in last, so it is open
  while the lantern is placed. From the doorway every ray to the lantern's ceiling or floor face
  crosses z 5 before x 3, inside the pillar of cobblestone at (2,3,5).
- The glass panes in the walls are connected, a thin wall across their cell.
- So once the ceiling stands, no spot sees the lantern's cell.

A player hangs such a lantern before closing the niche. With a plain click and the state by command
that works: the lantern goes on its floor, and is set hanging.

- `order.ts`: with `plain`, a lantern waits for whichever of its floor or its ceiling stands first,
  not for the ceiling alone.
- `buildHands.ts`: a lantern's state is set `strict` while the block it hangs from (or stands on)
  is missing. A `replace` runs the block's shape update, which finds a hanging lantern without a
  ceiling unsupported and makes it air. The ceiling placed later does not take it away: the game
  checks a lantern when the block it hangs from changes, and that block then holds it.
- A unit test in `order.test.ts`: the niche in small, the lantern before its ceiling with `plain`,
  after it by look and click; one with nothing under it still floating.
- `settlement.itest.ts`: the `todo` removed.

**`settlement.itest.ts`**, first with the lantern fix (server 1, 1,184 s, 3 of 3), then on the
final code of part 3 (server 3, 943 s, 3 of 3):

| package | from afar | as a player, lantern fix | as a player, final |
| --- | --- | --- | --- |
| foundation of cottage-one | 7 placed, 93 dug, 5 s | 7 placed, 93 dug, 352 s | 145 s |
| foundation of cottage-two | 7 placed, 14 dug, 1 s | 7 placed, 14 dug, 32 s | 33 s |
| building of cottage-one | 290 placed, 72 dug, 18 s | 290 placed, 72 dug, 291 s | 288 s |
| building of cottage-two | 409 placed, 144 dug, 28 s | **409 placed, 144 dug, 431 s, one pass** (the main session's run: 408 of 409 in 442 s over two passes) | 398 s |
| road | 3 placed, 3 dug, 0 s | 3 placed, 3 dug, 6 s | 5 s |
| all | 60 s | 1,119 s | **878 s** |

Every package as wanted in every run, none undone by a later one, every block exact, no helper.
The first foundation's 93 digs went from 352 s to 145 s with 8.2's first fix: the bot no longer
goes up a column and down again for each block.

### 8.2 Undo as a player

The owner, during part 3: "also test here that undoing works cleanly too, so that single buildings
or settlements can then be undone again and the bot then takes everything down again and also keeps
storing it in chests". A new test, `src/build/undo.itest.ts`,
on run 7's fixture:

- The settlement is built from afar as the setup.
- Then undo packages are built by the body's hands. An undo package is what the planner hands out
  for one (w5c): a package's cells, each as the world was before it (the ground and the packages
  before it), every other cell left as it is.

Two tests:

1. **One building**: cottage-two undone. The road after it keeps its own cells. Then every other
   package's cells must be as they were, but those a later package names again.
2. **The whole settlement**: the five packages undone in reverse (road, cottage-two, cottage-one,
   the two foundations). Four chests stand at the ground's corner, and what the digs give goes into
   them as the undo goes. At the end the ground must be as before the settlement (every cell the
   planner's first capture saw), the houses' cobblestone and planks in the chests, room in the
   inventory, and nothing left lying on the ground.

Found and fixed while running them:

- **A column up and down for every block dug.** The undo digs from the top, the roof first.
  `digOnly` took the column down before every dig when the bot was not on its top. After a mount
  onto the roof the bot never is, so it was: up, one block, down, the four helpers dug, and up again.
  That is 12 s a roof block (11 digs in 112 s). Now, up on the build off its column, the column is
  kept to the pass's end, as when placing: 66 digs in 118 s with one column.
- **The put-away seam** (`BuildHandsOptions.stash`): the hands call it before a dig when fewer than
  three inventory slots are free, and at a pass's end, from the ground. A long undo fills the
  inventory mid-build, and a dig's drop then stays on the ground. In the agent it is for the main
  session's supply (`src/build/supply.ts`, `storeSpoils`, w6). The first runs, before w6 was
  committed, used a stand-in that put away what the rest of the undo does not need (the kit, the
  undo's own blocks and 64 dirt kept).
- **An axe.** The test's kit had none (the settlement scenario's has one). The planks were dug by
  hand, 3 s each. With it: 330 digs in 536 s, before 259 in 702 s.

- **The test site took the drops.** The site's `keepQuiet` (`src/build/testing/site.ts`), meant
  to clear the mobs every 20 s, killed every entity but players: a dig's drop still on the ground
  then was gone. In a wall's undo 3 of 27 cobblestone went so. They were not in the inventory, not
  in the chests and not on the ground, with "3 gone otherwise" among the item entities, and the
  server's own count of the inventory agreed. It now spares items and experience orbs. Then: 30
  item entities, 30 picked up. That also made "nothing left on the ground" a real check; it is now
  read from the server.

**After w6.** The main session's supply (`src/build/supply.ts`, round w6) was committed meanwhile
(5220101) and merged here (09b7806). The tests put away with its `storeSpoils`, as the agent's
build does; the stand-in is gone. Wiring `stash` into the agent's build (`agentTools.ts`, the
main session's) is asked of the main session: one option where it makes the hands.

**Results** (`undo.itest.ts`, server 4, on the final code):

| test | result |
| --- | --- |
| cottage-two undone | ✔ 410 dug, 145 placed (the ground under it back), 743 s over 2 passes, no helper; every cell as before it; every other package's cells as they were |
| the whole settlement undone, chests | ✔ in 1,383 s: the road 5 s, cottage-two 756 s (410 dug, 144 placed), cottage-one 532 s (290 dug, 72 placed), the foundations 19 s and 71 s (their ground put back: 15 and 93 placed); no helper. Every cell the settlement changed as before it. The supply put away 419 cobblestone, 212 spruce planks, 33 stairs, 11 lanterns, the door and the rest, and the chests hold exactly that; at the end the bot carries the kit and 63 dirt, and nothing lies on the ground (read from the server) |
| a wall undone, the inventory full of gravel but two slots | ✔ before the first dig the hands put away (`stashed`: 2 free slots before, 31 after); 27 dug in 67 s; in the chests all 1,856 gravel and 27 cobblestone; nothing on the ground |

Before the column fix, the undo of cottage-two had dug 11 blocks in its first 112 s; the stand-in
run of the whole settlement (before `keepQuiet` was fixed) took 721 s for cottage-two, 520 s for
cottage-one, 18 s and 68 s for the foundations, 6 s for the road.

With `keepQuiet` fixed, the chests hold 419 cobblestone where the run before it had 334: about a
fifth of the drops had gone to the test site's mob clearing.

**Found, not changed:**
- **A cell of water filled with dirt outside every package** (ground cell (10,6,13), once, in the run
  with the supply). The hands' trace has nothing at that cell. The likely way is a walk to the
  chests between two undos, the hands released: the pathfinder may then set its scaffolding
  blocks (dirt) again, which the hands forbid while a build runs. For the main session (the
  supply's walks); not seen with the stand-in.
- **Leaves decay where an undo cannot reach.** The foundation of cottage-one cuts a tree on its
  plot. Its leaves outside the package decay as the game decays them, and no package names them,
  so no undo puts them back: 8 leaves of the first capture were air at the end, in every run. The planner's undo
  would need the leaves the cut lets decay in the foundation's package (or the undo's), as the
  planner's own; for the planner.

### 8.3 Tests on the final code

`npm test`: 598 tests, 596 passed, 2 skipped; typecheck clean. New: the niche in `order.test.ts`.

| file | result |
| --- | --- |
| `build.itest.ts` | 13 of 13, 814 s; the library's cottage 102 in 55 s, the stone cottage 315 in 169 s, the oak cottage 360 in 252 s |
| `buildMoves.itest.ts` | 11 of 11, 736 s; the skeleton test stopped "after the reflexes had let go 3 times" |
| `water.itest.ts` | 4 of 4 |
| `agentTools.itest.ts` | 3 of 3 (`BUILD_PLACE=vanilla`) |
| `supply.itest.ts` (w6) | 2 of 2, on the merged code |
| `settlement.itest.ts` | 3 of 3, 943 s: from afar 61 s, as a player 878 s |
| `undo.itest.ts` (new) | 3 of 3, 2,366 s (8.2) |

The four files and the settlement ran side by side on servers 1 to 4.

### 8.4 Not verified

- **`stash` in a model run.** Wired in the agent's build since 8.6 and tested through the build
  tools; no model run has used it.
- **An undo by the planner and a model.** The undo packages here are made by the test the way the
  planner makes them (w5c); `packages.itest.ts`'s undo through the planner was not run again.
- **Leaves round a cut tree** (8.2): for the planner.
- **The lantern rule for other hanging blocks**: only lanterns (and soul lanterns) take their floor
  first; a propagule or hanging roots wait for their ceiling as before.

### 8.5 Changed lines outside my files (part 3)

- Merged: `rework/windows-parallel` at 755aee6 (e22cb62) and the main session's w6 at 5220101
  (09b7806).
- `src/build/settlement.itest.ts` (the main session's): the `todo` and its comment removed.
- `src/build/testing/buildTest.ts`: `stash` passed to the hands (+3).
- `src/build/testing/site.ts`: `keepQuiet` kills mobs only, not items or experience orbs (+6, −1).
- New: `src/build/undo.itest.ts`.
- After the hand-over (8.6): `rework/windows-parallel` at f7a04ab merged (99aa540); in
  `src/build/agentTools.ts` (the main session's, at its word) `near` and `ctx` moved above the
  hands, and `stash` passed to the body's hands (+15, −3).

### 8.6 After the hand-over: the put-away wired in the agent

The main session asked for the wiring on this branch, since `BuildHandsOptions.stash` exists only
here until the owner merges it. First `rework/windows-parallel` was merged (f7a04ab, w6 part 2).
That merge brought the main session's change to the hands' dig wrapper (734f108: the promise it
hands back marked handled, so a dig given up on no longer ends the process); it sits round this
round's `digHeard`, which keeps the resync, the refusal to dig the build's own blocks and the dug
records. Then, in `BuildTools.run`, the body's hands get the same `stash` as the hands from afar:
the supply's `storeSpoils(..., near, 3)`, what it stores added to the build's report.

The test, `agentTools.itest.ts`, is the body's copy of `supply.itest.ts`'s dig from afar: a pit of
6 by 3 by 6 stone dug through the build tools, as a player, with two slots free and two empty
chests near. Built in 180 s, "From the chests: took nothing; put away gravel 1920, cobblestone
108", put away during the digs (`stashed`) and nothing on the ground.

On the merged code (99aa540 and the wiring): `npm test` 606 tests, 604 passed, 2 skipped;
typecheck clean.

| file | result |
| --- | --- |
| `build.itest.ts` | 13 of 13, 819 s |
| `buildMoves.itest.ts` | 11 of 11, 725 s |
| `water.itest.ts` | 4 of 4 |
| `agentTools.itest.ts` | 4 of 4 (the new pit 180 s) |
| `supply.itest.ts` (w6) | 5 of 5 |
| `undo.itest.ts` | the wall with a full inventory, 1 of 1 (the two settlement undos not run again) |
| `settlement.itest.ts` | 3 of 3, 968 s; as a player 893 s (151, 29, 285, 423 and 5 s) |

