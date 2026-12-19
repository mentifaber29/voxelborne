# merge-build: the owner's building branch into the working line

Not a fix round: a merge. `origin/to-be-merged-into-main` at `f2834695` (104 commits from `58b554ce`, main of
2026-12-04: 417 files, +44,629, -3,419) merged into `rework/phase-merge-build`, cut from `3fa6b637` (main `6aa99f4a`
with round 9t2). Main since `58b554ce`: about 460 commits of survival rounds (the 19 and 20 series and their
follow-ups). The owner's word (the coordinator's brief, and his message of 2026-12-06): every change of the
branch is wanted, the body changes among them; main's survival behaviour stays; "my normal runs changed as little as
possible".

## 1. What the branch brings

- **Building** (w12 to w25, mp1, ct1 to ct52): `src/build`, `pipeline/`, `src/brain/town`, `src/brain/spawn` (a team
  over several processes, a town's site managers), `src/supervisor`, `src/control`, `src/stats`, 103 records in
  `docs/phases`, `docs/plans/town-districts.md` and `cloud-runs.md`.
- **Body changes that hold in every task**, survival runs included:
  - w16 `doorWalk.ts`: a door or fence gate a hand opens is an open cell to the walk's plan; the walk clicks it open
    as it comes to it and shuts it behind itself. No switch (the owner: "going through doors should be the default").
  - w24 `doorWalk.ts`: an open trapdoor is nothing to stand on and no cell to walk into; no walk breaks a trapdoor.
  - w17 `walkOn.ts` `breakNoGlass`: the walk's plan breaks no glass.
  - w15 `fellTree.ts`: `mc.mine` and `mc.collect` of a tree's log fell the whole trunk (`fellKnobs.on`, at most 32
    logs and 14 blocks under the feet); `trunk: false` keeps to the one log. The body's own digs do not (`mine`, not
    `mineAndFell`): main's `legLogs.ts` takes its logs as before.
  - w18 `pillar.ts` `lowBlockUnderFeet`: no pillar up from a bottom slab, a stair's low half or a carpet
    (`pillarKnobs.lowBlockRule`): refused with `cannot_place` and the reason, where it was three jumps and three
    refused places.
  - w12 `pathBudget.ts`: the path searches of a process share its thread. With one bot in the process (every
    survival run) each search computes as before: `pathTurn()` is the zero timeout it replaces, `grantPath` gives the
    whole slice. `tools.ts`: the pathfinder's tool for a kind of block is chosen once until the inventory or the
    effects change (`toolKnobs.pathToolCache`).
- **Body changes that hold only on a building site or with a settlement known**: w16 `placed.ts` and `tidy.ts` (helper
  blocks taken down again, `tidyBuildSite`, set by the brain for a task of the router's building group), w17 and
  w23 and ct19 `keepClear.ts` (no dig, no block and no walk's dig in a settlement's buildings, roads and wall),
  w11 `stash.ts` (no chest on a planned plot), `buildHands.ts` (w12, w19, w20, w22, w24, ct47), ct47 `use.ts` (a full
  bucket on an empty cauldron fills it).
- **Ladders:** the branch has no change to climbing since `58b554ce` (`climbRule.ts` is changed on main only, 20a2;
  main's `vines.ts` is untouched by the merge). Nothing to decide there.
- **The rename** (`0213b378`, the owner's word of 2026-12-04): the project is Voxelborne. Section 6 lists every
  runtime name that changes.
- **fw1 to fw3** (the owner's word of 2026-12-04): the server tests and the eval's short scenarios on throwaway test
  servers the job makes itself, a whole run (`z1-*`, `freshWorld`) in a new world of a random seed joined as a player
  joins, check runs out of the statistics, a guard that clears a killed job's server. Section 7.

## 2. The merge (`b34d8057`) and its conflicts

`git merge --no-ff origin/to-be-merged-into-main`: twelve files in conflict, each resolved by hand after reading both
sides' commits for the hunk.

| File | Main (since `58b554ce`) | The branch | Resolved |
| --- | --- | --- | --- |
| three files of `docs/coordinator-memory/` (the coordinator's working notes, not published) | the coordinator's later state | the rename's words | main's (the mirror). `README.md` merged clean and is main's too (`46140fe2`); main's index names `reference-<old name>-inference.md`, which the branch renamed to `reference-building-inference.md`: both files are there. The branch's 13 other files there are as the branch has them. |
| `src/body/api.ts`, `mc.place` | 20b: `place(..., { floorCheck: true })` (a block that burns is no floor beside lava) | w17: `offBuildings("cannot_place", position)` before it | both: `offBuildings(...).then(() => placeKept(..., place(c, item, position, { floorCheck: true })))`. Off a settlement `offBuildings` resolves at once. |
| `src/body/blocks.ts`, `MineOptions` | 20d3 `spare`, 20e4 `webFree` | w15 `trunk` | all three options |
| `src/body/nav.ts`, imports | `voidDeath`, `floorDig`, `spawnerWalk`, `wedge` | `pathBudget` | both |
| `src/body/nav.ts`, `stagedGoto`'s planning loop | 19e3: the quick plan by the spawner before the wait | w12: `await pathTurn()` for the zero timeout | main's quick plan first, then `pathTurn()` |
| `src/body/pillar.ts`, imports | `floorDig`, `voidDeath` | `placed` (`asHelperStep`) | both |
| `src/body/reflexes.ts`, imports | `flightWay`, the longer `caveFlight` list | `pathBudget` | main's two with the branch's one |
| `src/body/reflexes.ts`, `wholePlan` | 10m3: returns the plan or `null` | w12: `pathTurn()` | `pathTurn()`, then main's `return null` |
| `src/brain/apiReference.ts`, `mc.mine` | 20e2: "(snow)" and "; a cobweb only with a sword or shears" | w15: "A tree's log takes its whole trunk with it: mine no other log of it."; cut for it: ", as a player tunnels to an ore" and "all the same" | main's line with the branch's three edits |
| `src/brain/foodAhead19j.series.ts` | 19j3: a second trace directory `RUNS20` | the cache directory's name | both directories under the branch's name |
| `src/eval/scenarios/index.ts`, `z1-dragon-from-nothing` | 19h4's comment at `stopOnDeath` | fw1: `freshWorld: true` | both |
| `src/stats/cli.ts` | stats2: `rereadDeaths`, the usage text's sentence on re-read deaths | fw3: `removeRecords`, `remove`, the sentence on check runs | both imports, both sentences |

No hunk had the two sides contradict in survival play: no decision for one side against the other was needed.

**Merged clean, touched on both sides, read on both sides:**

| File | Main | The branch | Checked |
| --- | --- | --- | --- |
| `src/body/api.ts` `mine` | 20e2 `mineWebRefusal` | w17 `offBuildings`, w15 `mineAndFell` | order: main's two refusals, then off buildings, the walk under ceiling gold, the dig and the trunk |
| `src/body/api.ts` `collect` | (none in the line) | `notOfABuilding(seen)` | with no settlement it is `seenBy` as before |
| `src/body/blocks.ts` | 20d3, 20e4, void and station changes | `mineAndFell`, `fellHanging`, the trunk in `collectBlocks` | the trunk's code calls `mine` with `allowLava` only; main's options pass through `mineAndFell` to the first dig |
| `src/body/tidy.ts` | 20c4 (a projectile only once seen), 20c2 `coverKeptFor` | w16 `ownToDigBack`, `siteTidy`, ct35 `takeHelpersDown` | `tidyWanted`: the branch's `ownToDigBack` (off a site it is `fightPlaced`) and main's `coverKeptFor` both in place |
| `src/body/buildHands.ts` | 19g4 the table's wood kept, 20e3 a cobweb is no way out | w12 to w24, ct47 | different functions; both there |
| `src/body/edge.ts`, `lavaBridge.ts` | 93 and 41 lines of the 19 and 20 series | `pathTurn()` in three planning loops | one line each, nothing of main's moved |
| `src/body/pillar.ts` | 19h3 the void, 20d2 the stone kept | w16 `asHelperStep`, w18 the low block | `stepUpOrWhy` and `pillar()` hold both |
| `src/brain/agent.ts`, `brainBody.ts`, `loop.ts` | 20f4 `setBuildingTask`, `setTeammates`, 19j3 `keepNetherRecord`, 19h2 the End's hold words | w16 `siteTidy`, ct35 `tidyHelpers`, mp1 `prepare` | separate lines; `prepare` is awaited only for a handler that has it (a sub-agent in a worker process) |
| `src/eval/runner.ts`, `scenario.ts` | 19h4 the allowed death, 19j4 `watchNetherWorld`, new trace events | fw1 `joinAsPlayer` for `freshWorld`, fw3 `checkRun` | separate lines; a run on a named server takes `prepareBot` as before |
| `src/stats/record.ts`, `runHook.ts` | stats2 (void deaths, `rereadDeaths`), `allowedDeaths` | fw3: a check run's trace gives no record | both |
| `src/supervisor/evalCatalog.ts`, `types.ts`, `pipeline/ui/src/supervisor/runText.ts` | 19h4's words | fw3 `wholeRun`, `world`, `inNewWorld` | both; `svelte-check` 0 errors |
| `tools/coordinator/lockrun.ts` | `de0536f0`: the lock tried every second | the lock directory's name in the header | both; run from the merged tree (section 5) |
| `AGENTS.md` | the memory files' line (19j3, 19j4) | the rename, fw1 to fw3, the town | both |
| `docs/DEVELOPMENT.md` | 447 lines of roadmap entries at the end of its list, 9t2's | 361 lines of entries in their own place (after w11), the rename's words | both, neither reordered |

**After the merge commit:**

- `78206541`: the cache directory's name in main's files since `58b554ce`: the default trace paths of
  `descentKit20g.series.ts` and `flammableFloor20b.series.ts` (as `foodAhead19j.series.ts` in the merge) and six
  records (`19e2`, `20a`, `20a3`, `20c`, `20d`, `stats2`). The branch's rename had reached every file the branch had.
- `b89c203f`: main `5ee64527` merged in (9t2 on main: `docs/phases/9t2.md` and its roadmap entry, docs only).
- `46140fe2`: the coordinator's mirror (the table's first row).
- `efa215f7`: two of the branch's unit tests made to run on Windows, test code only (section 4).
- `1c9ba3c6`: main `f8c3633c` merged in. **Not docs only**: round 13o2 (`src/body/edgeStep.ts` with
  `edgeStepKnobs.turn`, the turn's walk gate in `reflexes.ts` `turnToBigShot`, `ghastBow13o.itest.ts`,
  `edgeTurn13o2.test.ts`, its record and roadmap entry). A clean merge: the branch touches `reflexes.ts` only at its
  imports and in `wholePlan`; 13o2's gate is as main has it. After it: `tsc` clean, the unit tests of the touched files
  (`edgeLanding12f`, `edgeTurn13o2`, `ghastBow13o`, `reflexSpawn`, `pathBudget`) 26 of 26, `ghastBow13o.itest.ts` 3/0
  in the selection (section 5).
- `38e13b2d`: a door standing open one step up is walked through (5.1), the one behaviour change of this round.
- The head holds main `f8c3633c` whole; main had not moved past it at the hand-in.

## 3. Model-facing text

- **The system prompt** (`src/brain/prompt.ts` `SYSTEM_PROMPT`, counted as `apiReference.test.ts` counts: characters / 4):

  | | Alone | With the team's lines | Limits |
  | --- | --- | --- | --- |
  | `3fa6b637` | 36,373 characters, 9,093.3 tokens | 37,252, 9,313.0 | 9,300 and 9,400 |
  | merged | 36,398 characters, 9,099.5 tokens | 37,277, 9,319.3 | unchanged |

  The one change is `mc.mine`'s line (section 2): +25 characters. Both sides' lines are kept; there was no duplicate to
  cut and no limit to raise.
- **The request snapshot** `src/brain/llm/openaiRequests.snapshot.json`: unchanged by the merge (no diff under
  `src/brain/llm`). The core tools' list and schemas are main's.
- **The task router** (`src/brain/router.ts`): the branch adds the tool group `town` (ct2; it needs `settlement`), the
  rules' `isTownGoal`, and two sentences in the router's instructions (a number of agents named in the larger task is
  not the part's; a number of site managers is no number of agents) with one more example. An eval run is on the rules
  unless `BRAIN_ROUTER=model`, so a survival eval reads none of it; `npm run agent` asks the model. The router's series
  (`src/brain/router.series.ts`, real model calls) was not run in this round: the branch measured it with its text
  (ct2's record), and main changed nothing in the router since `58b554ce`.
- **The building and town tools** (`src/build/agentTools.ts`, `packageTools.ts`, `src/brain/town/*`, `src/brain/spawn/*`,
  `packs/settlement.md`): the branch's texts as they are. Main changed none of these files since `58b554ce`.
- **Refusals a survival run can read that are new:** w18's `cannot_place` with its reason for a pillar from a slab, a
  stair or a carpet; w15's `vein`/trunk fields in `mc.mine`'s and `mc.collect`'s result (`felled`).

## 4. Checks

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean, on the merge and again on the head |
| Unit suite, `npx tsx --test --test-concurrency=1 "src/**/*.test.ts"` | the first run, on the merge with main `5ee64527` (`b89c203f`): 4,545 tests, 4,536 passed, 5 skipped, 4 failed. The last run, on the head's code (`38e13b2d`): 4,549 tests, 4,542 passed, 5 skipped, **2 failed** (36 min). The failures: below |
| `pytest` in `pipeline/` (the main checkout's venv, `PYTHONPATH` on this worktree's `pipeline/src`) | 886 collected: 884 passed, 1 skipped, 1 failed. The failure, `tests/test_planner_roads.py::test_a_portal_three_above_the_old_survey_descends_in_legal_steps`, fails on main too |
| Dashboard, `cd pipeline/ui && npm ci && npm run build` | built; `svelte-check` 0 errors |
| Server tests | section 5 |
| Eval | none run, as the brief says |

**The unit suite's four failures of the first run** were all tests the branch brings, and all fail the same way on the
branch's own tree (`f2834695`) on this PC: they were written on macOS.

- `src/server/testServers.test.ts` (a symlink in place of a test server's data directory): `fs.symlinkSync` of a
  directory needs a privilege on Windows. Test only, `efa215f7`: the link is made as a junction.
- `src/brain/town/managers.test.ts` (the manager's command line): the regular expression expected `/` in the path. Test
  only, `efa215f7`.
- `src/brain/town/managers.test.ts`, "started once ... ended in order" and "a manager whose process ends badly ...":
  **left red on Windows.** `TownManagers.stop()` ends a site manager with `process.kill("SIGINT")`
  (`src/brain/town/managers.ts`), and on Windows that ends the process at once: its interrupt handler, which the tests
  wait for, never runs. That is the product's behaviour on Windows, not the test's, and no part of the merge; a town's
  managers on this PC end without their own clean-up until it is changed (open point 4).

## 5. Server tests

**What ran.** The brief's full run (`npm run test:shards`, 8 test servers, the tree of `b89c203f`) was stopped on the
owner's word (2026-12-06) after 2 h 20 min: 112 of 464 files done, 21 with a failure. The host was down to
0.8 GB of free memory beside it. Its results are kept and are counted below as one rep of those files. Then, on the
head with every change (`1c9ba3c6`: main `f8c3633c` with 13o2 merged in), **a selection of 93 files**, each with
`npm run test:file` on a test server of its own (a new world of the seed `mcagent-eval`, difficulty easy), seven at a
time: 14.6 hours of test time in about 2 hours.

| | Files | Why |
| --- | --- | --- |
| a | 12 | every `*.itest.ts` the branch added or changed: `builtGuard`, `doorWalk`, `fellTree`, `siteTidy` in `src/body`; `bedUnder`, `cauldron`, `doorAndPit`, `openEnclosed`, `putBackGround`, `remote`, `slabFoot`, `slabStand` in `src/build` |
| b | 25 | every server test outside `src/body`: `src/build` (18: the eight of a, and `admin`, `agentTools`, `build`, `buildMoves`, `design`, `packages`, `settlement`, `supply`, `undo`, `water`), `src/brain` (`brain`, `spawn/spawn`), `src/eval` (`allowedDeath19h4`, `arena`, `ladder`, `netherAnchor`, `setup`). The other directories have none |
| c | 42 | the tests named after or aimed at the body modules both sides changed, or the branch: `nav` (19e3's quick plan, w12's turn, the walk's legs: `wedge1`, `cycleStart8v3`, `fortressFood19e`, `walkLegs11t`); `walkOn` and `tools` (`webWalks20e6`, `blockSpeed16s`, `ice17b2`, `snow17b`); `edge` (`edgeStop`, `edgeClutch12f`, `edgeFight7b`); `pillar` (`pillarUp7h`, `pillarDrop12f`, `voidDeath19h3`, `cobbleKeep20d2`); `blocks` (w15's trunk beside 20d3, 20e4 and main's log takes: `collectFall19b`, `cobbleKeep20d3`, `webDigs20e3`, `legLogs20f4`, `legLogs20f5`); `reflexes` core (`reflexSight12m`, `flightWay20a2`, `flightHang9m`); `swim` and doors under water (`swimRiver13f`, `floodedCave14t`, `underwater`); `placed` and `tidy` (`breakOff`, `boatSweep16u`, `blazeCrowd`); `lavaBridge` and `mc.place`'s floor check (`lavaBridge`, `bridgeBlock17k`, `bridgeStart10y`, `bridgeTip12t`, `bridgeWeigh`, `crust20b`, `netherrack20b2`); `buildHands` (`tableKit19g4`); `stash` (`stash12d`); `climbRule` (`climb12p`, `vines19f2`, `vines19f5`, `caveShooters20a3`). `use.ts` and `api.ts` are covered by `body.itest.ts` and `cauldron`; `doorWalk`, `fellTree`, `keepClear` (`builtGuard`) by a; `pathBudget` has unit tests only |
| d | 21 | every file that failed in the stopped run |
| e | 8 | 13o2's case `ghastBow13o`, and one drill of each stage of the whole run: `earlyGear7f` (tools), `castPortal`, `fortressSearch`, `blazeCage`, `endermen` (pearls), `stronghold`, `dragon` |

Not run: the other 371 server tests. They test body modules the merge did not touch on both sides.

**Result: 70 files green, 23 with a failure; none of the 23 is the merge's own.** One is the branch's own fault and is
fixed here (5.1); the others fail on the line too (5.2, 5.3) or on the branch's own tree too (5.4). Every failing file
was run again: on the
line without the branch (`3fa6b637`, for three files main `f8c3633c`) on pool servers 2 and 3 under their locks, and
where it is a building or a fresh-world matter on the branch's own tree (`f2834695`) on a test server.

Green (passed/failed): `blazeCage` 9/0, `blazeCageSplit9r` 5/0, `blockSpeed16s` 4/0, `boatEdge16g` 2/0, `boatSweep16u`
1/0, `bridgeBlock17k` 1/0, `bridgeStart10y` 20/0, `bridgeTip12t` 2/0, `bridgeWeigh` 1/0, `builtGuard` 3/0, `castPortal`
5/0, `caveShooters20a3` 8/0, `climb12p` 8/0, `climbOut` 3/0, `cobbleKeep20d2` 12/0, `cobbleKeep20d3` 24/0,
`collectFall19b` 36/0, `crust20b` 2/0, `cycleStart8v3` 1/0, `dragon` 9/0, `earlyGear7f` 6/0, `edgeClutch12f` 2/0,
`edgeFight7b` 6/0, `endermen` 14/0, `fellTree` 6/0, `flightHang9m` 5/0, `flightWay20a2` 16/0, `floodedCave14t` 5/0,
`fortressDig` 5/0, `fortressFood19e` 1/0, `ghastBow13o` 3/0, `ice17b2` 22/0, `lavaBridge` 8/0, `legLogs20f4` 3/0,
`legLogs20f5` 4/0, `netherrack20b2` 1/0, `pillarDrop12f` 1/0, `reflexSight12m` 12/0, `siteTidy` 2/0, `snow17b` 12/0,
`stash12d` 2/0, `stronghold` 5/0, `swimRiver13f` 10/0, `tableKit19g4` 7/0, `underwater` 20/0, `vines19f2` 8/0,
`vines19f5` 5/0, `voidDeath19h3` 1/0, `walkLegs11t` 5/0, `water6i` 12/0, `webDigs20e3` 30/0, `webWalks20e6` 24/0,
`wedge1` 1/0; `brain/spawn/spawn` 3/0; `build/admin` 3/0, `bedUnder` 1/0, `cauldron` 2/0, `design` 0/0, `doorAndPit`
3/0, `openEnclosed` 2/0, `putBackGround` 2/0, `remote` 7/0, `slabFoot` 3/0, `slabStand` 2/0, `undo` 3/0, `water` 4/0;
`eval/allowedDeath19h4` 1/0, `arena` 10/0, `ladder` 3/0, `netherAnchor` 1/0.

Seven of them had a failure in the stopped run (`blazeCage`, `blazeCageSplit9r`, `boatEdge16g`, `climbOut`,
`fortressDig`, `water6i`, `undo`) and are green alone: eight servers at once on a host out of memory. Two of them
failed one test in one rep on the line too (`blazeCage` 8/1, `water6i` 11/1).

### 5.1 Fixed in this round: a door standing open one step up (`38e13b2d`)

`doorWalk.itest.ts`, "a door one step above the ground before it, standing open: the walk steps up through it": 4 of 6
reps failed on the merged tree ("no progress for 12 s"), 0 of 5 on the branch's own. A probe on both trees found the
cause in the branch's own door walk, older than the merge:

- The plugin sets a plan's node on top of the shape in the node's cell (`postProcessPath`). For a door's cell that is
  the door's plate: one block up, and with the door standing open 0.2 to the side, toward the plate:
  `(8202.70, 202.00, 8203.50)` for the door at `(8202, 201, 8203)`. From a floor one lower none of the jumps the plugin
  simulates comes to that point past the plate's edge, so it releases its keys, plan after plan, until the walk gives
  up. With the door shut when the plan is made the node is `(8202.50, 202.00, 8203.30)`, the walk clicks the door open
  and jumps through.
- On the branch's tree the test passes because the door is not open when the walk starts: the bot still holds the door
  of the test before it (the same cell) as opened by itself and shuts it before the walk (the probe reads
  `open=false` from 100 ms on). The third case of the probe, the door really open, fails there exactly as here
  (12.7 s, the same node). After the merge the door stays open more often, so the test shows the fault.
- So the case the test is named after (w16, the net mender's hut, "no progress for 12 s") was still open on the branch
  with the door standing open.

The change, in the merge's sense (doors are wanted everywhere): `doorNodesPlain` in `src/body/doorWalk.ts`, wired in
`walkOnRules`. A node the plugin set on the lower half of a door a hand opens goes to the middle of the door's cell at
its floor, which is where the plugin puts an open cell's node, and an open cell is what `doorsAsWays` already makes of
the door for the plan. Knob `doorNodeKnobs.plain` (`DOOR_NODE_PLAIN=off` for the line). Fence gates and iron doors are
untouched. No safety rule is involved: the node moves inside the door's own cell, 0.2 at most and down to the floor.

| The door held open before the walk (`doorWalk.itest.ts`, new cases) | Line (knob off) | Fix |
| --- | --- | --- |
| one step above the ground before it | 0 of 4 through (12.7 s, no progress) | 8 of 8 through (2.0 s) |
| on the ground's level | 1 of 1 through (1.2 s) | 1 of 1 through (1.2 s) |

`doorWalk.itest.ts` whole: 8 of 8 three times, then 10 of 10 with the level case added; unit test of the pure part
(`doorCellUnder`, `plainDoorNodes`) in `doorWalk.test.ts`.

The neighbours on the head, on one test server: `doorWalk`, `build/doorAndPit`, `build/openEnclosed`, `wedge1`,
`cycleStart8v3`, `walkLegs11t`, `webWalks20e6`: 46 passed, 0 failed, 3 skipped. The building tests with doors in them
ran on the fix too (5.3's reps with the wood rule off: the cottage's door in `build.itest.ts`, the room with a door in
`buildMoves.itest.ts`, the two cottages of `settlement.itest.ts`).

Seen beside it and not changed: a door the bot opened and did not get to shut (the walk ended first) stays in its
list; if somebody opens that door again while the bot is 1.6 to 4 blocks from it, the bot shuts it (open point 5).

### 5.2 Failing on the line too: not the merge's

"Line" is `3fa6b637` on pool server 2 or 3 (the old pool worlds) unless said otherwise; "merged" is a test server's new
world. Counts are passed/failed per rep.

| File | Merged | Line | The failing tests |
| --- | --- | --- | --- |
| `src/build/packages.itest.ts` | 0/4, 0/4 | 0/4; **4/0 with `TABLE_KIT_SPEND=off`** | all four: 19g4's kept wood (5.3) |
| `src/build/build.itest.ts` | 11/2, 11/2 | 11/2, 11/2 | "w2d: a floor is not laid over cells left ...", "w5b's stone cottage ...": 19g4's kept wood |
| `src/build/buildMoves.itest.ts` | 8/3, 9/2, 9/2 | 9/2, 8/3 | "on top of a hill ...", "a room with a door ...": 19g4's kept wood, every rep. "w2d: a skeleton out of reach shoots ...": 2 cobblestone short after the attack; merged 2 of 4, line 1 of 2, the branch's own tree 1 of 1 |
| `src/build/settlement.itest.ts` | 2/1, 2/1 | 2/1, 2/1 | "run7-two-cottages, as a player ...": 19g4's kept wood |
| `src/build/agentTools.itest.ts` | 3/1 | 3/1 | "the hut, built in the background ...": "still to do: place 3", 19g4's kept wood |
| `src/brain/brain.itest.ts` | 7/3, 7/3 | 7/3 | the three that expect the crafting table to stay where a craft placed it; the body takes it back since the kit keeps one carried ("reflex station: ... took it back after its use"). The branch's own tree fails the same three |
| `src/body/body.itest.ts` | 85/6, 86/5 | 85/6, 85/6 | five in every rep on both sides: "steps aside when asked to place where it stands", "adds up different wood types ...", "smelts ore in a nearby furnace ...", "placeNearby puts a block on free ground ...", "a program calls helpers ...". One more in one rep: merged "spares the iron pickaxe ..." (1 of 3 with the stopped run), line "collect takes dry blocks before wet ones ..." (2 of 2) |
| `src/body/survival.itest.ts` | 43/4, 43/4 | 42/5, 42/5 | three in every rep on both sides: "under a roof, with a trail ...", "at the edge of a tower top with no blocks left ...", "the same inventory in a 1-wide tunnel ...". The others change from rep to rep on both sides (merged: an enderman drill, a tower-top drill, each 1 of 3; line: two shooter drills, a pocket drill) |
| `src/body/cook.itest.ts` | 9/2, 9/2 | 9/2 | the same two (the wood reserve's planks as fuel; a furnace at a table placed for it) |
| `src/body/bucketFill10t.itest.ts` | 5/1 | 5/1 | the same one |
| `src/body/caveFight6x.itest.ts` | 3/1 | 3/1 | the same one |
| `src/body/caveLava7p.itest.ts` | 5/1 | 5/1 | the same one |
| `src/body/crystalHand11f.itest.ts` | 1/1 | 1/1 | the same one ("the naked controls ...") |
| `src/body/breakOff.itest.ts` | 4/1, 4/1 | 4/1 | the same one ("an earlier break-off's cell 3 blocks off ...") |
| `src/body/edgeStop.itest.ts` | 5/1 | 5/1 (main `f8c3633c`) | the same one ("the plugin's stop in the middle of a jump over a gap ...") |
| `src/body/centreArms16h.itest.ts` | 0/1 | 0/1 | a wrapper that needs `CENTRE16H_FILE`; it fails alone on every tree |
| `src/body/blazeCrowd.itest.ts` | 9/1, 9/1 | main `f8c3633c` 9/1; `3fa6b637` 10/0, 9/1 | "three blazes killed by the reflexes ...": "timed out waiting for: the blaze killed". The line fails it 2 of 3; the branch's own tree passed it once (10/0) |
| `src/body/fortressSearch.itest.ts` | 2/3, 5/0 (5/0 in the stopped run) | main 5/0; `3fa6b637` 3/2 | a search in the world's own Nether; which starts fail changes from rep to rep on both sides |
| `src/body/pillarUp7h.itest.ts` | 2/1, 3/0 | main 3/0 | a zombie drill, once |
| `src/body/fortressReach.itest.ts` | 2/1, 2/1 (2/1 in the stopped run) | pool world 2/1, 3/0 | a search in the world's own Nether, see below |

`fortressReach.itest.ts` deserves its own lines, because its assertion is "never down to the lava sea". It is the far
search in the world's own Nether, 240 s from each of three starts, and it fails when the feet come to y 31 or lower.
In the file's three reps on the merged tree the start `-6144,-9217` failed every time, each time elsewhere: a fall of
28 into the lava at 134 s, a fall of 11 at 128 s (from `(-6090.6, 46, -9250.3)`, lowest y 31), a fall of 27 into the
lava at 24 s. On the line the first pool rep failed at another start (`-11651,-6230`: a fall of 40 into the lava), the
second passed. So the start was run alone, like for like, each rep on a test server's new world (the old tree pointed
at a kept test server's ports):

| The start `-6144,-9217` alone, 240 s, a new world each | Passed | Lowest y of each rep |
| --- | --- | --- |
| merged (`38e13b2d`) | 3 of 3 | 33, 33, 33 |
| the line (`3fa6b637`) | 4 of 6 | 42, 55, 27, 30, 55, 45 |

One of the line's two failures is a fall of 10 from `(-6090.5, 45, -9251.6)`, the place of the merged tree's fall of
11. The drill falls on the line as on the merged tree; like for like the merged tree is not behind. **That a walk of
the far search falls toward the lava sea at all in this drill is the line's, and is open** (open point 3).

### 5.3 The building tests and 19g4's kept wood (the line's, not the merge's; the owner's decision)

Ten building tests in five files fail on the merged tree, and on `3fa6b637` the same way, for one reason: 19g4
(2026-12-05, the owner's word: with no crafting table carried the last 4 planks' worth of wood is kept to make one)
closed the build hands' wood too (`src/body/buildHands.ts`, `place`: "no oak_planks for ... beyond the wood kept"). A
build whose bill is carried to the block, with no table in the inventory, ends 3 or 4 wooden blocks short. The
branch's own tree is from before 19g4 and builds them whole.

- Proof on the line: `packages.itest.ts` 0/4, with `TABLE_KIT_SPEND=off` 4/0.
- Proof on the merged tree, `TABLE_KIT_SPEND=off`: `build.itest.ts` 13/0, `agentTools.itest.ts` 4/0,
  `settlement.itest.ts` 3/0, `buildMoves.itest.ts` 10/1 (both wood cases pass; the skeleton case of 5.2 is the one left), `packages.itest.ts` 1/3:
  its builds end whole ("built, every block as wanted"), and three tests then fail on the planner's side (5.4).
- Whom it meets: the server tests above; the eval's building scenarios, whose kit is the tools and the bill
  (`src/eval/scenarios/building.ts`: no crafting table); every build of an agent that carries no table.
  With a table carried nothing is kept back.
- Not changed in this round: it is main's rule by the owner's word, it fails on the line before the merge, and the
  brief's rule for a pre-existing failure is to report it. The narrow change, if the owner wants builds whole: the build
  hands' `place` skips the kept-wood check (one condition in `buildHands.ts`; the build hands run only for a build
  task's structure, a survival run never calls them), or the building kits carry a crafting table. Question 1.

### 5.4 The branch's own, not the merge's

These fail the same way on the branch's own tree (`f2834695`) on a test server. The first two pass on the line on a
pool server: a test server's world is new for every job.

- `src/eval/setup.itest.ts`, "the End start without crystals leaves none ..." (one of the End starts in each failing
  rep): "the End reset did not finish in ~104 s: 1 dragons, 4 crystals still on the portal". Merged 13/1 in 2 of 2
  reps; the branch's tree 14/0, 13/1, 13/1; the line on the pool's world 14/0. `src/eval/setup.ts` `startInEnd` is main's
  (the branch added only `joinAsPlayer` to the file): in a world whose End was never entered the dragon's respawn after
  the reset does not always end in the time the reset waits. **For the owner's evals: an End-start scenario (the `g`
  family) on a test server of its own can fail its setup; here one End start failed in 4 of 5 reps of this file on a
  new world.** On a named pool server
  (`MC_SERVER=<n>`) it goes the old way. Open point 2.
- `src/build/supply.itest.ts`, "a long dig from afar with little room ...: nothing dropped": 14 item entities counted
  round the site (at y 64 to 141: what a new world's ground and trees drop). Merged 4/1 twice, the branch's tree 4/1,
  the line on the pool's world 5/0.
- `src/build/packages.itest.ts`, once the wood is placed (`TABLE_KIT_SPEND=off`): "no package left over" in "two
  small houses and the road between them ...": after every package is built the planner hands out three more of the kind
  `acceptance` (the branch's planner; the test is main's, unchanged since `58b554ce`), and what that test leaves on the
  site fails two of the next three ("non-terrain block minecraft:oak_planks occupies the ground ..."). Merged 1/3; the
  branch's own tree on a test server 1/3, the same three tests with the same messages. On the line, whose planner has
  no such package, 4/0. So this file stays red after question 1 is answered, until the test and the planner's
  acceptance packages agree (open point 6).

### 5.5 Pool servers

For memory I stopped pool servers 3 to 9 (`docker stop <old name>-server-<n>-mc-1`), started 3 again
for the line's reps, and stopped it again at the end. **Stopped by this round and left stopped: 3, 4, 5, 6, 7, 8, 9.**
Server 2 stayed up. Servers 1 and 11 were stopped by the coordinator, 10 was off. Servers 6 and 9 did not end
within `docker stop`'s ten seconds and were killed by it (exit 137; both were idle); the others ended by themselves.
No container was removed or made anew, no `server-data*` and no volume touched. The test servers (`voxelborne-test-<t>`) and their data
(`server-data-test-<t>` in the main checkout) were made and removed by the runner alone (`npm run test:file`,
`npm run test:servers -- clear`); none is left. One side effect of `MC_LOCK_DIR`: the test servers' guard wrote its
log to `%USERPROFILE%\.cache\<old name>\test-servers.log` (new, a few lines per cleared server). Nothing else under
`~/.cache/<old name>` was written but the locks.

## 6. The rename: every runtime name that changes

The branch's code names everything `voxelborne`. Nothing under `~/.cache/<old name>` or `~/.cache/<old name>-supervisor`
was moved, copied or deleted by this round, and no `~/.cache/voxelborne` was made (every command of this round that
takes a lock ran with `MC_LOCK_DIR=%USERPROFILE%\.cache\<old name>\locks`).

| What | Before (main) | After the merge | Setting that overrides |
| --- | --- | --- | --- |
| Server locks | `~/.cache/<old name>/locks` | `~/.cache/voxelborne/locks` | `MC_LOCK_DIR` |
| Run statistics | `~/.cache/<old name>/run-stats.jsonl` | `~/.cache/voxelborne/run-stats.jsonl` | `RUN_STATS_FILE` |
| Control registry (live agents for the dashboard) | `~/.cache/<old name>/control` | `~/.cache/voxelborne/control` | `CONTROL_REGISTRY_DIR` |
| Supervisor's directory (token, pairings, servers, activity) | `~/.cache/<old name>-supervisor` | `~/.cache/voxelborne-supervisor` | `SUPERVISOR_DIR` |
| The box's cache mount | `~/.cache/<old name>` → `/home/node/.cache/<old name>` | `~/.cache/voxelborne` → `/home/node/.cache/voxelborne` | `BOX_CACHE_DIR` |
| Stronghold copies (test fixtures' source) | `~/.cache/<old name>/stronghold-copies` | `~/.cache/voxelborne/stronghold-copies` | none |
| The series' default trace directories | `~/.cache/<old name>/coordinator/snaps/...` | `~/.cache/voxelborne/coordinator/snaps/...` | each series' own variable |
| The coordinator's own files (`coordinator/`, `wins/`) | `~/.cache/<old name>/...` | not read by the code; `archive-win.sh` and the briefs name the old path | none |
| Pool server 1: compose project, container | `<old name>-server`, `<old name>-server-mc-1` | `voxelborne-server`, `voxelborne-server-mc-1` | `SERVER1_PROJECT` |
| Pool server n: compose project, container | `<old name>-server-<n>`, `<old name>-server-<n>-mc-1` | `voxelborne-server-<n>`, `voxelborne-server-<n>-mc-1` | none |
| Test servers (new, fw1) | none | project `voxelborne-test-<t>`, container `voxelborne-test-<t>-mc-1`, label `voxelborne.test.slot`, data `server-data-test-<t>` in the main checkout, ports 25800+t and 25900+t | none |
| The box: compose project, container, hostname | `<old name>-box` | `voxelborne-box` | none |
| The box's image | `<old name>-box:local` | `voxelborne-box:local` | `BOX_IMAGE` |
| The box's dashboard, one-off runs | `<old name>-box-dashboard-1`, `<old name>-box-agent-run-*` | `voxelborne-box-dashboard-1`, `voxelborne-box-agent-run-*` | none |
| A supervisor's runs | containers `<old name>-run-<id>`, labels `<old name>.run.*` | `voxelborne-run-<id>`, labels `voxelborne.run.{supervisor,id,by,at,server,bots,request,seed}` | none |
| The server's MOTD | `<old name> eval server` | "Voxelborne eval server" | none |
| Packages | `<old name>` | `voxelborne`; the dashboard's package `dashboard` | none |
| `.env.example` | `MC_SEED=mcagent-eval`, `RCON_PASSWORD=<old name>-local-dev` | `MC_SEED=` (empty: a random world for a pool server made new), `RCON_PASSWORD=local-dev` | this PC's `.env` keeps its own values |

Kept as they were: the world seed `mcagent-eval` (now `TEST_SEED` in the code) and the block namespace `mcagent:unseen`.

What follows on this PC, for the coordinator's plan (nothing of it done here):

- **Compose projects.** The running pool containers are `<old name>-server-*`. `npm run servers:up`, `servers:status`,
  `servers:down` and the supervisor from the merged tree address `voxelborne-server-*`: they do not see the old
  containers, and an `up` would try to make new ones on the same ports and the same `server-data*` directories. Before
  the first `servers:up` from the merged tree the old containers have to go (`docker compose -p <old name>-server-<n>
  down`, the data directories stay), or the pool is kept on the old names until then.
- **Locks.** A job of old code and a job of new code share a server's lock only with the same lock directory. Until every
  worktree is on the merged line, set `MC_LOCK_DIR` in the `.env` of each (or in the shell) to one directory.
  `src/server/lock.ts` adds an optional `machine` field (macOS only); old and new locks read each other.
- **Statistics.** The dashboard's Runs page and `npm run stats` of the merged tree read
  `~/.cache/voxelborne/run-stats.jsonl`: the 358 records of the earlier runs are in the old file. Copy it, or set
  `RUN_STATS_FILE`.
- **The box.** `npm run box:up` of the merged tree builds `voxelborne-box:local` and starts `voxelborne-box` beside the
  running `<old name>-box` (the same dashboard port 8770: stop the old one first).
- **The supervisor.** Its token and pairings are in `~/.cache/<old name>-supervisor`; the merged one starts with an
  empty `~/.cache/voxelborne-supervisor` (a new token, browsers paired again) unless the directory is copied or
  `SUPERVISOR_DIR` set.
- **The coordinator's tools.** `tools/coordinator/lockrun.ts` (main's poll every second included), `gate.mjs` and
  `cpuprobe.mjs` run from the merged tree. `lockrun.ts` with `MC_LOCK_DIR` set took and freed pool server 2's lock in the
  old directory. What no longer works: a server test under `lockrun` on a pool server (section 7).

## 7. Tests and evals after fw1 to fw3

- **Server tests run only on test servers.** A process whose script ends in `.itest.ts` is refused by `loadEvalConfig`
  unless its game port is 25801 to 25808. Tried from the merged tree on pool server 2:
  "the server tests run only on a test server of their own (ports 25801 to 25808), not on port 25566 ... Run them with
  npm run test:body, npm run test:shards or npm run test:file -- `<file>`".
  - One file: `npm run test:file -- <file> [--keep]`. It makes test server `voxelborne-test-<t>` (the first free slot of
    1 to 8), runs the file under that server's lock, stops the server and deletes its data. Measured here:
    `src/body/inWall8d.itest.ts` 3 of 3, 2 min 7 s with the server's start.
  - All: `npm run test:shards -- --servers <count>` (1 to 8; without it as many as fit, at most 4), `npm run test:body`
    (one server). `npm run test:servers` lists the test servers, `npm run test:servers -- clear` removes what a killed
    job left.
  - Memory: a server counts 3.8 GiB and 1.5 GiB stay free: `(up + 1) * 3.8 + 1.5 <= Docker's total`. With this PC's
    45 GiB that is 11 servers, the pool's and the tests' together. The ports (25801 to 25808, 25901 to 25908) are none
    of the pool's.
  - **The round workflow changes**: the common brief's
    `npx tsx tools/coordinator/lockrun.ts <n> "<id> <what>" -- npx tsx --test ... <file>` on a pool server no longer
    runs a server test. A round on the merged line runs `npm run test:file -- <file>` (env variables in front, as
    before). Each such job is a server of its own in Docker for its time: the limit on parallel jobs is the memory rule
    above, no longer the pool's size. A test world is new for every job, of the seed `mcagent-eval`: nothing an earlier
    test built is there, and nothing a run left.
- **Evals.**
  - A short scenario runs on a test server of its own with the tests' seed, made and deleted by the run (`-p` gives
    several).
  - A whole run (`freshWorld: true`: `z1-dragon-from-nothing`, `z1-first-100`) gets a new server with a random 64-bit
    seed. The bot joins as a player joins (`joinAsPlayer`): no kit, no teleport, no command. The world is kept beside
    the trace (`run-NN.world`, the seed in `run-NN.world.json` and in the trace's `fresh_world` record); the newest
    `EVAL_KEEP_WORLDS` (10) worlds stay under one output root.
  - **A named server goes the old way**: `MC_SERVER=<n>` in the shell (or in `.env`), `MC_PORT`/`RCON_PORT` in the
    shell, a host that is not local, or `--resume`: that pool server's world, the start by command at `--origin` or a
    fresh spot, as before the merge. So does a machine without the docker program (the box).
  - `--check` (or `EVAL_CHECK=1`) and the agents `smoke` and `idle` leave no record in the statistics.
    `npm run stats -- remove <id or label>` takes one out.
- **Pinning a seed for a comparison.** There is no flag that gives a whole run a chosen seed: a fresh world's seed is
  always drawn. The ways that exist:
  - `MC_SERVER=<n> npm run eval -- -s z1-dragon-from-nothing -a brain`: the run plays on pool server n's world (the
    seed that server was made with; the pool here is `mcagent-eval`), the old way, with the start by command. This is
    how the earlier whole runs were made, so it is the like-for-like comparison with them.
  - `EVAL_GIVEN_SERVER`/`EVAL_GIVEN_SEED` name a test server somebody else made (the supervisor does, with the seed
    typed on the Control page); the run then takes that server as it is.
  - A kept world (`run-NN.world`) can be put under a pool server by hand to play the same world again.
- **Personalities.** The branch has no personality code of its own since `58b554ce`: a personality is a profile by
  name, as main has had it since w11 (`profiles/<Name>.md`, or `BRAIN_PROFILES_DIR/<Name>.md`; `shippedProfile` in
  `src/brain/memory/store.ts`). An eval's bot is `EVAL_BOT_USERNAME`, by default `EvalBot`, which has no profile: **an
  eval runs without a personality by default**, and this PC's `.env` has `EVAL_BOT_USERNAME=EvalBot`. fw3's runs with
  personalities set `EVAL_BOT_USERNAME=Clara|Walter|Benny` and `BRAIN_PROFILES_DIR=/app/runs/zp1-profiles`. For a run
  without: leave `EVAL_BOT_USERNAME` as it is (or any name that is no file in `profiles/`: not Anna, Emma, Jack, Kate,
  Laura, Leo, Marie, MrBob, Peter, Sara, Simon) and leave `BRAIN_PROFILES_DIR` unset. No default was changed.

## 8. What the owner should know before his evals

1. **The survival code of the whole runs is main's.** No hunk needed a choice between the two sides in survival play.
   What a survival run gets new from the branch: doors and gates are walked through (w16, with this round's fix for a
   door standing open one step up), open trapdoors are no floor (w24), a walk breaks no glass (w17), `mc.mine` and
   `mc.collect` of a log fell the whole trunk (w15, `fellKnobs.on`; the body's own log takes do not), no pillar from a
   slab, a stair or a carpet (w18). The prompt grew by 25 characters (`mc.mine`'s line), the request snapshot not at
   all.
2. **`npm run eval` behaves differently by default** (fw1 to fw3, section 7): a short scenario makes a test server of
   its own; `z1-dragon-from-nothing` gets a new world of a random seed and the bot joins as a player joins, with no kit
   and no teleport. For a run like the earlier ones, on a pool server's world with the start by command, name the
   server: `MC_SERVER=<n> npm run eval -- ...`. There is no flag that pins a whole run's seed (section 7).
3. **Names and paths** (section 6): the merged code reads and writes `~/.cache/voxelborne*` and addresses
   `voxelborne-*` containers. On this PC the locks, the 358 statistics records, the supervisor's pairings, the pool's
   containers and the box are under the old names. Until that is moved on purpose: `MC_LOCK_DIR`, `RUN_STATS_FILE`,
   `SUPERVISOR_DIR`, `CONTROL_REGISTRY_DIR`, `BOX_CACHE_DIR` point the merged code at the old places; the pool's
   containers have no such setting (`servers:up` from the merged tree would make new ones on the same ports).
4. **Personalities are off in an eval by default** (section 7): `EVAL_BOT_USERNAME=EvalBot` has no profile.
5. **A build ends 3 or 4 wooden blocks short when the builder carries no crafting table** (5.3): main's 19g4, on the
   line before the merge. The building scenarios' kits carry none.
6. **An End-start scenario on a test server of its own can fail its setup** (5.4): one End start failed in 4 of 5 reps
   of `setup.itest.ts` on a new world. A named pool server avoids it.
7. **Server tests of a round** now run with `npm run test:file -- <file>` on a test server of their own; under
   `lockrun` on a pool server they are refused (section 7). Each is a Minecraft server in Docker for its time: the full
   run on 8 of them took this host to 0.8 GB of free memory beside the pool.

## 9. Open points and questions for the owner

1. **19g4's kept wood in a build** (5.3). Should the build hands place a build's wood whole (the check skipped in
   `buildHands.ts` `place`), or should builders carry a crafting table (the scenarios' and tests' kits)? Recommended:
   the first; a build's bill is counted to the block, and the build hands run only for a build task. Ten building
   tests are red on the line until then.
2. **The End reset in a new world** (5.4): `startInEnd` waits about 104 s for the dragon's respawn; in a world whose
   End was never entered that is not always enough. Recommended: its own small round (the wait, or the End entered
   once when a test server is made).
3. **The far fortress search falls toward the lava sea in `fortressReach.itest.ts`**, on the line as on the merged
   tree (5.2): falls of 10 to 40 blocks in a walk (`goTo`), four of them into the lava in the reps counted here
   (three merged, one on the line; like for like at one start the merged tree passed 3 of 3, the line 4 of 6).
   Recommended: a round on the two places seen twice (`(-6090, 46, -9251)` and the start `-11651,-6230`).
4. **A town's site managers on Windows** (section 4): `TownManagers.stop()` sends SIGINT, which on Windows ends the
   process at once, without the manager's own clean-up. Two unit tests stay red on Windows for it. Recommended: the
   stop over the manager's own channel (a message or stdin) in a ct round.
5. **A door the bot opened and never shut stays in its list** (5.1): opened again by somebody else while the bot is
   near, the bot shuts it. Small; it also made the branch's open-door test pass for the wrong reason.
6. **The server tests red on the line** (5.2) and on the branch's own tree (5.4) are listed with their files; none was
   touched here. `packages.itest.ts` needs the test and the planner's acceptance packages to agree. The three of
   `brain.itest.ts` expect the placed table to stay (the kit's table rule took that away), `body.itest.ts` has five and
   `survival.itest.ts` three in every rep.
7. **The router's series** was not run again (section 3).
