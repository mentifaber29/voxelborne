# Round old1: the old red server tests of the test harness and the building side

Branch `rework/phase-old1` from main `1fd351c3`, worktree `.worktrees/old1` (`node_modules` a junction). Server tests one job
at a time behind the CPU gate (`tools/coordinator/gate.mjs`), each with `npm run test:file -- --keep` on a test server of
the runner's choice (a new world of the tests' seed, difficulty easy), beside the other rounds of the check before z25.
Scratch, not committed: the session's scratchpad `old1/` (the patch scripts, the jobs' logs `L1.log`, `F1.log`, `F2.log`).

## 1. The case

The owner's word of 2026-12-10: every server test must pass, always; a red test means the bot's behaviour is wrong; a test
is changed only where its setup is shown broken or outdated. The coordinator's check before z25 (main `1fd351c3`'s files,
the shard runner, test servers) left these red:

| File | Line (the check's pass) | Line alone (`L1`, this round, test server 7) |
| --- | --- | --- |
| `src/body/centreArms16h.itest.ts` | 0/1 | 0/1 |
| `src/body/pushStandArms16d.itest.ts` | 0/1 | 0/1 |
| `src/body/sprintArms16c.itest.ts` | 0/1 | 0/1 |
| `src/body/useSlowArms15l.itest.ts` | 0/1 | 0/1 |
| `src/build/agentTools.itest.ts` | 3/1 | 3/1 |
| `src/build/build.itest.ts` | 11/2 | (not run alone: merge-build's reps 11/2, 11/2 on the line) |
| `src/build/buildMoves.itest.ts` | 9/2 | (merge-build: 9/2, 8/3 on the line) |
| `src/build/packages.itest.ts` | 0/4 | 0/4 |
| `src/build/settlement.itest.ts` | 2/1 | (merge-build: 2/1, 2/1 on the line) |
| `src/build/supply.itest.ts` | 4/1 | 5/0 |
| `src/brain/brain.itest.ts` | 7/3 | 7/3 |

Counts are passed/failed. Every one of them was red the same way alone, so none is a matter of load; supply's one red
depends on the world (section 2.4).

## 2. Causes and changes

### 2.1 The four arms wrappers: (c) the setup, a whole pass names no file

Each is an A/B wrapper of round 15l, 16c, 16d or 16h: it sets its knobs from an env arm and then `require`s the drill
named in `USE15L_FILE`, `SPRINT16C_FILE`, `PUSH16D_FILE` or `CENTRE16H_FILE`. A whole pass (`test:shards`, `test:body`)
starts every `*.itest.ts` with no env, and each threw at load ("`X_FILE=: a server test file of src/body (name.itest)`"),
a red file in 1 s on every tree (merge-build 5.2 says so of `centreArms16h`). Nothing is wrong with the bot.

Change: with no file named the wrapper registers one skipped test that says why and how it is meant to be run
(`﹣ 16h's arms wrapper # no CENTRE16H_FILE named: an A/B wrapper, e.g. CENTRE16H=line CENTRE16H_FILE=rimBack12t.itest
npm run test:file -- ...`); a name that is no file of `src/body` is still an error, and with a file named nothing changed.
A default file was the other way, and was not taken: it would run in the pass, a second time, a drill the pass runs as its
own file anyway, at the arm the knobs have by default (`useSlowKnobs`, `sprintPacketKnobs`, `pushStandKnobs`, the 16h
centre step all default on, the wrappers' default arm), so it measures nothing. 19d2 to 19d6's wrappers already print
"nothing to run" without `PUSH16D_FILE`; 19d3 names `CENTRE16H_FILE` itself.

### 2.2 The building tests' kit: (c) a kit from before 19g and 19g4

`agentTools` "the hut", `build` "w2d: a floor is not laid over cells left" and "w5b's stone cottage", `buildMoves` "on top
of a hill" and "a room with a door", `settlement` "run7-two-cottages, as a player", and all four of `packages`: a build
whose bill is given to the block ends 3 or 4 wooden blocks short ("still to do: place 3"; the hands' log "no oak_planks for
oak_planks beyond the wood kept: no crafting table is carried ...").

The rules behind it are the owner's:

- 19g (2026-12-03, `src/body/tableKit.ts`): a crafting table is always in the base kit, and every placed table, the
  model's own too, is taken back after its use.
- 19g4 (2026-12-04, the owner's words: "that when he has no crafting table in his inventory right now, he keeps at
  least the 4 planks for another one reserved in the inventory, even if a model wants to use them"): with no table carried the last
  4 planks' worth of wood is kept against every use, the placing of blocks among them (`buildHands.ts` `place`,
  `tableWoodSpare`).

The tests' kit (`src/build/testing/buildTest.ts` `KIT`: a water bucket, a diamond pickaxe and shovel) is from before 19g and
carries no table, so the kept wood is taken off every wooden build's bill; `giveFor` gives the bill and one spare. With the
table the kit owes the bot since 19g, nothing is kept back and the bill is whole. The bot's behaviour is right by both
rules; the kit was older than them. merge-build measured the same with the rule switched off (`TABLE_KIT_SPEND=off`:
`build` 13/0, `agentTools` 4/0, `settlement` 3/0, both wood cases of `buildMoves`, `packages` builds whole).

The first fix job (`F1`, the table alone) found the kit older than one more rule. `packages`' first house ended "78 placed,
still to do: place 2 ... you lack cobblestone 1": the harness had given the bill and two (cobblestone 27 for 25), and at the
house's start, before its first block, the build already reported cobblestone 1 missing; a crafting table stood in the
foundation's cell `(9190, 150, 9197)`, which no click of the build had set (its trace: `dug_on_the_way ... crafting_table`,
then `put_back` of it at the end). That is the body's quiet moment (`earlyGear.ts`, round 7p, the owner's word of
2026-11-22: a spare pickaxe always carried, `PICKAXES_KEPT` 2): with one pickaxe carried it makes a stone one of 3
cobblestone and 2 sticks at a table, the bill's cobblestone, with the reflexes on as in the agent. `earlyGearPlan` asked with
the house's inventory plans exactly that, with or without the table (with none it would make the table of the bill's planks
too), and nothing once two pickaxes are carried ("pickaxe 2 pickaxes"; a scratch probe of the pure plan). The test was
written on 2026-11-18, 7p came on 2026-11-22. It depends on the moment's timing, so it is not in every rep (merge-build's line
with the wood rule off passed 4/0).

Change: `KIT` carries `crafting_table: 1` and a second `diamond_pickaxe` (2). Its users beyond my files, through `KIT` or
`giveFor` (`design`, `floatingLack53`, `floodedPitHands`, `water`, `bedUnder`, `cauldron`, `doorAndPit`, `openEnclosed`,
`slabFoot`, `slabStand`, `undo`, `src/body/legLogs20f5`; `house.series` not run), ran on the fix too (section 3).

### 2.3 `packages.itest.ts`: (b) the end of a settlement before w17

With the kit whole (2.2) the houses and roads are built, and "two small houses and the road between them" then fails "no
package left over", and two of the next three fail on what it left ("non-terrain block minecraft:oak_planks occupies the
ground ..."; merge-build 5.4 and its open point 6).

Since w17 (the owner after the village run of 2026-11-30) and ct33 the planner hands out one **acceptance** package for
each building and road once every plot of a plan has ended (`pipeline/src/settlement_planner/service/orchestrator.py`
`_hand_out_acceptance`, `_hand_out_road_acceptance`), and a settlement is finished only when they are built too
(`src/build/packageTools.ts` `refreshSettlement`: `ended = plotsEnded && accepting === 0`; the agent's finish waits for
it). The test's loop stopped at "every plot applied or failed", so the acceptance packages stayed open; the first test
found them in its "no package left over", and the next tests' loops took the old plan's acceptance packages (each loop
takes the first open package of any plan) and built the first test's houses into the new test's ground.

Change: the test's end of a settlement is the planner's own: every plot ended and, once the plan has a plot applied,
its acceptance packages handed out and none open or claimed (`allApplied`). The undo test's built kinds are
`foundation, building, acceptance`. Nothing of the planner or the agent changed.

With the end right, `F2` showed the first test's last outdated line: once accepted, a plot's detail is the acceptance's
("accepted by PackageBot: 0 set right", `orchestrator.py` `_package_built`, w17), not "built by ... placed"; the three
other tests passed and nothing of the first test's houses was found in their ground. The detail's assertion takes the
acceptance's words too.

### 2.4 `supply.itest.ts`: (c) the bot's view counted as the site

"a long dig from afar with little room ...: nothing dropped" counted every item entity the bot's client knew of. In the
check's pass that was 14 stacks of wildflowers 59 to 111 blocks from the pit (51 to 67 across), east of the site's box and
down at y 63 to 141 (item id 259: `wildflowers` in 1.21.11; the site's box ends at x 9224, they lay at x 9258 to 9275), what
the ground of a new world dropped there, no item the test gave or a dig made. On the pool's old world and in `L1`'s new world it passed (merge-build:
merged 4/1 twice, the pool's world 5/0).

Change: what lies within 40 of the pit counts, as `agentTools.itest.ts`'s sibling test of the same dig counts it (w2d).

### 2.5 `brain.itest.ts`: (b) three tests older than 19g

The three red tests expected the table a program placed to stand afterwards: shown among the blocks nearby, recorded in
memory without being asked, and found by the director's second worker in memory. Since 19g (the owner, 2026-12-03; its
record, part 2: "memory hears of it only then (cut)") every table placed, the model's own too, is taken back after its use
and carried; 9i keeps it standing between crafts in a row and takes it back after the last. The body did exactly that
(the result: "reflex station: the crafting table mc.placeNearby put at (...), 2 crafts at it: took it back after its use").

Change, each test to the rule:

- The first asserts the take-back line, the table carried again, and none among the blocks nearby.
- The memory test asserts no record of a table taken back; the chest it places is the block recorded without being asked
  (its kinds `base`, `chest`).
- The director test: what the workers share is what the first saves for later milestones, as the director's prompt asks
  (a `save_place` before its finish); the second worker finds it, and the first worker's table carried.

### 2.6 The difficulty: every file starts on easy, whichever runner

The building tests were written on the owner's peaceful Windows pool (w2c); the test servers are easy since fw1. Asked to
find the best way so that every test runs under the difficulty it is written for:

- The building tests pass on easy (section 3): their site kills the mobs in its box and keeps them away (`keepQuiet`), and
  the two of `buildMoves` that want mobs set their difficulty and put it back. Peaceful once hid a real fault (the undo's
  suffocation in the Windows merge). So easy is what they are written for now, and none of them needs a marker.
- What was wrong was the runners. `test:shards` sets easy before every file since 2026-11-21. `test:body` and `test:file`
  ran all their files in one run of node's test runner, so a file that sets another difficulty and leaves it
  (`drowned.itest` and `water6i.itest` set normal; a file stopped before its `after`) gave it to every file after it, and a
  server kept with `--keep` gave it to the next job.

Change (`src/server/testBody.ts`): `test:body` and `test:file` run their files one at a time, the server set to the test
servers' difficulty (`TEST_DIFFICULTY`, easy) before each (`startDifficulty`, the shard runner's `poolDifficulty` moved
here and shared), with a line before each file (`[file i/n] <file>`) and a summary of the files at the end. A file that
needs another difficulty sets it itself and puts it back, as the drills of `src/body` do. The supervisor's progress for
`test:body` (`src/supervisor/programs.ts` `countLine`) counts across the files: a file's own summary ends that file, the
runner's last line the whole.

## 3. Measurements

Every job alone in its runner, one at a time behind the gate, `npm run test:file -- --keep` with the files in a row, on
a test server of the runner's choice (a new world of the tests' seed, or one left up with `--keep`; easy before each
file, 2.6). Beside them ran the other rounds' jobs of the check: at `F2`'s start seven of the eight test servers were in
use, six of them by other rounds' jobs, at `F3`'s four, three of them others'; that is about the load of the check's
pass, which ran several shards at once. Counts are passed/failed.

| File | Line: the check's pass (load) | Line alone (`L1`) | `F1` | `F2` (6 other jobs) | `F3` (3 other jobs) |
| --- | --- | --- | --- | --- | --- |
| `centreArms16h` | 0/1 | 0/1 | 1 skipped | 1 skipped | |
| `pushStandArms16d` | 0/1 | 0/1 | 1 skipped | 1 skipped | |
| `sprintArms16c` | 0/1 | 0/1 | 1 skipped | 1 skipped | |
| `useSlowArms15l` | 0/1 | 0/1 | 1 skipped | 1 skipped | |
| `brain` | 7/3 | 7/3 | 10/0 | 10/0 | |
| `supply` | 4/1 | 5/0 | 5/0 | 5/0 | |
| `agentTools` | 3/1 | 3/1 | 4/0 (table alone) | 4/0 | 4/0 |
| `packages` | 0/4 | 0/4 | 2/2 (table alone) | 3/1 | 4/0, 4/0 |
| `build` | 11/2 | (merge-build: 11/2, 11/2) | 13/0 | 13/0 | |
| `buildMoves` | 9/2 | (merge-build: 9/2, 8/3) | 11/0 | 11/0 | |
| `settlement` | 2/1 | (merge-build: 2/1, 2/1) | 3/0 | 3/0 | |

- `L1`: main's files on test server 7. `F1` (test server 1, 72 minutes): files 1 to 8 with the table alone in the
  kit; the second pickaxe went in, before file 9 (each file is a run of tsx of its own and reads the kit when it
  starts), so `build`, `buildMoves`, `settlement` and the kit's other users ran with the final kit. `packages` 2/2: its
  first house short of the cobblestone the spare pickaxe took (2.2), its second test what the first left open.
- `F2` (test server 6, 74 minutes): the final kit and `allApplied`; `packages` 3/1, the first test at its last
  outdated line, the plot's detail after its acceptance (2.3), the three others green.
- `F3` (test server 1, 109 minutes): `packages` with the detail's line first and last, `agentTools`, and the kit's
  other users; 11 of 11 files, none failed.

The kit's other users with the final kit (2.2): `water` 4/0, `floatingLack53` 1/0, `floodedPitHands` 2/0 in `F1` and
`F2`; `design` runs nothing without `PIPELINE_V1_URL` (its suite skipped, as on the line); in `F3` `bedUnder` 1/0,
`cauldron` 2/0, `doorAndPit` 3/0, `openEnclosed` 2/0, `slabFoot` 3/0, `slabStand` 2/0, `undo` 3/0, `legLogs20f5` 4/0. On the
line all of them were green in the check's pass but `legLogs20f5` (3/1 there, green alone in its base log).

Unit tests: `npm run typecheck` clean; the whole suite once (`tsx --test --test-concurrency=2 "src/**/*.test.ts"`):
5,231 tests, 5,224 passed, 2 failed, 5 skipped. The two are `src/brain/town/managers.test.ts`'s, the known Windows reds.
The touched units (`testBody.test.ts`, `programs.test.ts`) passed in it.

## 4. Knobs and model-facing text

No behaviour of the bot changed, so no knob. No model-facing text changed: the test files' scripted models only, and the
runner's console lines.

## 5. Open points and questions

1. **The quiet moment between two packages spends the next package's bill (2.2).** A package's build holds the chores
   between programs while it runs (`BuildTools` `holdIdle`, `agentTools.ts`), not between two `take_package` calls: then
   the moment may make the spare pickaxe (7p) or doors (8a) of what the bot carries for the next package, and a table it
   set and had not taken back when the next build began is "dug on the way" by that build and put back at its end, so it
   stands in the building and the bot carries none (against 19g). Seen in `F1`'s `packages` only, with the test's kit of
   one pickaxe; not seen in a run. Question: should the moment leave a package's bill alone, and the build's put-back
   leave out a table of the body's own? Recommendation: yes, a narrow round of its own with a drill of this case (one
   pickaxe, a package's bill carried, the moment between two packages), each half behind a knob (the bill of the
   package taken counted as not the moment's; `tableKit`'s places of its own tables left out of the put-back).
2. **The eval's building kits are the old kit.** `src/eval/scenarios/building.ts` and `settlement.ts` say their `KIT` is
   "buildTest.ts's kit": one diamond pickaxe, no table. A `bw` run meets the same wood kept back (19g4) and the same
   spare pickaxe made of the bill (7p), with the model reading it. Recommendation: the table and the second pickaxe there
   too, with one `bw` eval run of each kind before and after (the inventory the model reads changes: model-facing).
3. **"You carry all it needs." with no table carried.** `BuildTools.missingText` (`agentTools.ts`) counts the bill
   against all that is carried; the build hands keep 4 planks' worth back when no table is carried (`tableWoodSpare`), so
   the tool says all is carried and the build ends 3 or 4 wooden blocks short. Question: should the bill text count the
   kept wood as not carried? Recommendation: yes, the same `tableWoodSpare` in `missingText`; it is model-facing text, so
   measured with a `bw` eval run.
4. **The per-file runner's cost.** `test:body` now starts tsx once per file: 515 server-test files, about 1 to 3 s each
   for a start (a skipped wrapper's whole file took 0.9 s inside the runner), some 10 to 25 minutes on a pass of hours;
   `test:shards` always did so. A tool that reads one node summary of a `test:body` or `test:file` run now reads one per
   file and the runner's own line at the end (`N of M file(s) run: ...`); the supervisor's progress reads both
   (section 2.6). Recommendation: keep it; a coordinator's script that parses the output may want the end line.
5. **Files that leave another difficulty.** `drowned.itest` and `water6i.itest` set normal and do not put easy back.
   Harmless now that every runner sets easy before each file. Recommendation: their owners add an `after` that puts it
   back, so that a file run with others by hand (`tsx --test a b`) stays right too.
6. **`buildMoves`' skeleton case was flaky in merge-build** (8/3 once on the line); green in every rep of this round.
   Recommendation: watch it in the next passes; no change without a red rep to read.
7. **Test servers left up with `--keep`**: 1 (`F1`, `F3`), 6 (`F2`), 7 (`L1`; a job of chk2 has used it since). Each is
   a new world of the tests' seed that the next `--keep` claim takes over (as `F2` and `F3` did). This round clears
   none (no `test:servers -- clear` beside the other rounds' jobs). Recommendation: the coordinator clears them with
   the others after the check.

## The coordinator's review

The review merged main `006a6a7d` (chk3, old2, chk2, old4) into the branch (`16eb7ded`), with no conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `testBody`, `programs` and `testServers`, 39 of 39. The round's run of the whole suite has only the two known `managers.test.ts` reds.

### The code read
- **`src/server/testBody.ts`:**
  - `test:body` and `test:file` now run their files one at a time, each in its own node test run.
  - The server is set to easy before each file (`startDifficulty`, which was `test:shards`' `poolDifficulty`).
  - A Ctrl-C or a kill stops the running file and starts no other.
  - The end line names the files that failed, and the exit code is 1 when any failed.
  - RCON goes only to the job's own server.
- **The difficulty question:** this answers the owner's question (easy against peaceful). Every file starts on easy, whichever runner starts it. A file that needs another difficulty sets it itself and puts it back. No file is left with what the file before it set.
- **`test:shards`:** uses the same functions.
- **The supervisor:** counts its progress across files.
- **The four A/B wrappers:** each is skipped, with its reason, in a run that does not name its file. They no longer fail in 1 s.
- **The test changes:**
  - The building tests' kit carries a crafting table and a spare pickaxe (19g, 7p).
  - `brain.itest` asserts 19g's take-back of a placed table.
  - `packages.itest` waits for w17's acceptance round.
  - `supply.itest` counts what lies round the dig.
- **Unchanged:** the bot's behaviour, the prompt and every model-facing text.

### Server test
The eight files on test server 7 with the new runner, beside z25's runs:
- `centreArms16h` skipped with its reason;
- `brain` 10 of 10;
- `supply` 5 of 5;
- `agentTools` 4 of 4;
- `packages` 4 of 4;
- `build` 13 of 13;
- `buildMoves` 11 of 11;
- `settlement` 3 of 3.

The end line read "8 of 8 file(s) run: none failed".

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Point 1:** the gear chore between two packages spends their materials and leaves a table in the building. It goes to a round of its own (old1b) when the server load allows.
- **Points 2 and 3:** the eval kits, and "you carry all it needs" leaving out the reserved planks. These are model-facing and wait for a `bw` eval.
- **Point 4:** the runner's 1 to 3 s a file is kept.
- **The coordinator's tools** that read one summary per run now read the runner's end line.
