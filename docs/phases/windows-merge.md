# The Windows rounds into the working line (trial/windows-merge)

The owner's Windows branch `rework/windows-parallel` (GitHub, 251c29d, rounds w0 to w9: the build
pipeline `pipeline/`, the building seam `src/build/`, the control service and dashboard
`src/control/`) merged into a trial branch cut from `rework/phase-4` at 0eb59d5, 2026-11-21. The
owner's word for it:

> yes, merge after tests, just so that everything fits together and works and nothing breaks. but
> the building package from the windows branch should really only kick in when he builds buildings
> or settlements, not portals or other small things. the building also must not somehow cause
> problems with the system prompt limit. also, for building I have settings again so that he can
> build in a very large radius, which is not vanilla; this should then not cause problems in my
> vanilla run. [...] and set it up so that it works on my mac with python

## 1. The merge (64af0a2)

Merge base e69fec6 (5j); the line had 574 commits the branch lacked, the branch 137. Six files
conflicted, each resolved as both sides meant it:

| file | the line | Windows | resolved |
| --- | --- | --- | --- |
| `README.md` | src/body/'s line (the shield, the blaze spawner, the lava bridge, obsidian, the cast portal) | the src/build/ and src/control/ entries | both |
| `src/body/swim.ts` (followSwim) | 6i: `within` (0.12 rising), jump held along the surface | w5c: the ledge (no sneak on a shelf by the deep part) | the ledge round 6i's lines |
| `src/brain/cli.ts` | 6g: `withIdle(alongside(shelter, wander))` | w3/w6: `taskTools: plannerTaskTools(...)` | both |
| `src/brain/packs/packs.test.ts` | archery, villagers; the f1 marks | building, settlement; the bw marks | both lists |
| `src/eval/agents/spawn.ts` | `noteSpawnPointSet` | `type Vec3Like` | both imports |
| `src/eval/scenarios/index.ts` | ARENA and WATER scenarios | BUILD_SCENARIOS | all three |

## 2. Building only for buildings and settlements (c269bee)

Before, any "build" in a goal offered the build tools (`BUILD_GOAL`) and marked the building pack.
The line's director writes "Build and light a Nether portal", "Build a protected blaze cage at the
spawner", "Build a low shelter ..." as milestones: 130 such texts in the traces of the line's runs.

- `src/build/goals.ts`: `isBuildingGoal`, `isSettlementGoal`. A goal is one when it names the
  building side (settlement, homestead, the build library, pipeline or planner, a schematic or
  `.schem`, a work package, a structure named in quotes) or when a verb of building has a building
  as its object (the words after it up to the first preposition, conjunction or punctuation):
  house, hut, cabin, cottage, castle, tower (not in the End, not "a tower of dirt"), watchtower,
  building (not "building blocks"), and German; a village or town only when built.
- The tools (`buildTaskTools`, `plannerTaskTools`) and the packs (`when: building`, `when:
  settlement`, a new header field of src/brain/packs/library.ts) decide by it; the digest lists a
  `when:` pack only for a task it fits.
- `src/build/goals.test.ts`: the line's 130 real texts (fixture
  `src/build/fixtures/goals/line-texts-with-build.json`, from 5,304 goal, title and part texts of
  `runs/` and `.worktrees/*/runs/`), the small things, buildings and settlements in English and
  German, every scenario (the 9 `bw*` and no other) and every line of the other packs.

## 3. The system prompt

| | 0eb59d5 (the line) | trial head |
| --- | --- | --- |
| `SYSTEM_PROMPT.length / 4` (bound 9,500) | 9,497.5 (37,990 characters) | 9,497.5 (37,990) |
| the base tools (`TOOLS`) | 1,804 | 1,804 |
| the talk tools | 743 | 743 |
| the first message's pack digest, n0 / z1 / r1 / f1-arena-cage / t3 | 561 / 562 / 560 / 565 / 543 | the same |
| the sub-agent tools (`SPAWN_TOOLS`, `BRAIN_MULTIAGENT=on` only) | 1,347 | 1,433 (w6's `now` in `message_agent`, +87) |

The merge moved no line of the base prompt: building text is only in the two packs and the build
tools' descriptions, offered for a building task. A building run: system 9,498 + base tools 1,804 +
build tools 1,383 (`design_structure`, `use_chests_at`, `build_structure`, `build_status`,
`wait_build`, `build_stop`) = 12,685; a settlement run with the planner's tools 2,165 = 13,467;
the packs when read: building 795, settlement 583; the digest's lines for them 35 (bw4) and 95
(bw5). No test bounds the tools; every test passes.

## 4. MC_VANILLA: every aid a player does not have (040d4ed)

One switch, `MC_VANILLA=strict|build-assist`, default `strict` (src/core/vanilla.ts). In strict
mode no aid acts whatever its own setting asks, and a build says once in its trace what it
ignored (`build_vanilla`). With `build-assist` the aids act as their settings say, only in a
building or settlement task, and in an eval only in a building scenario (`Scenario.building`, the
`bw*`): every survival, Nether, End and dragon run is vanilla whatever the switch says.

| aid | where | strict | build-assist |
| --- | --- | --- | --- |
| `BUILD_PLACE=remote`: every cell within `BUILD_PLACE_RADIUS` (8 to 64, default 40) by `setblock ... strict`, a dig's drop by `give` | src/build/remoteHands.ts, wired by `buildAidsFor` (agentTools.ts) | off | in a building task (eval: `bw*` only) |
| `BUILD_SET_STATE=on`: the exact state by `setblock` after a click | stateSetter.ts `commandStateSetter`, buildHands.ts `setState` | off (look and click alone) | as above, on by default |
| `BUILD_SUPPLY=given`: `give` of what no chest holds, and the builder's kit (diamond pickaxe, shovel, axe, 64 dirt) | agentTools.ts BuildTools, supply.ts | off (the chests only) | as above |
| the put-back of a built block the pathfinder dug through: `clear` and `setblock` | passThrough.ts BuiltGuard | off (said in the trace: `built_not_restored`) | as above |
| `BRAIN_JOIN=parent`: a sub-agent teleported (`tp`) beside its parent | eval/agents/spawn.ts, hiveSession.ts | off (at the world spawn, as a new player) | in a `bw*` run |
| the planner's admin mode: placement by `setblock`/`fill ... strict`, undo and redo, the observer `PlannerEye` in spectator, moved by `tp` | adminBackend.ts, adminWorld.ts, adminRun.ts, `npm run up -- --mode admin` | refuses to start | starts |
| building with a reach beyond a player's | none: the hands use 4.35 against the game's 4.5 (buildHands.ts `REACH`), and vanilla.ts's placement check; w2's own aim point is taken only when the eyes' ray hits that face | | |
| `/give`, `/tp`, `/fill`, `setblock` of the scenarios' setups (the flat ground, the chests) | eval/scenarios/building.ts, settlement.ts | the harness's, as for every scenario: not the agent's | the same |
| the control service | src/control/server.ts | no route changes the world; `PUT settings` writes the dashboard's file, whose BUILD_* settings act only with build-assist; `/api` goes to the planner (the admin mode needs build-assist) | the same |
| the planner's world API (`AGENT_WORLD_API_PORT`, `npm run world-api`) | worldApi.ts | not gated: information for the planner (the chunks the bot's client holds, as the `open` profile), in a settlement task only; open point | the same |

In an eval the aids' commands go over the harness's own RCON client (`AgentRunContext.commands`):
the runner sends `tick query` every few seconds, and a second connection mixes the replies. In
`npm run agent` all bots of a process share one connection per server (`sharedChannel`).

## 5. The pipeline on the Mac (040d4ed)

The MacBook Air (Apple silicon, arm64), Python 3.12.10 from python.org (no Homebrew Python), Node
26.7.0. The pipeline needs no GPU, CUDA or weights: its drafter and composer are OpenAI or Anthropic
models behind their API.

- `npm run pipeline:setup` (src/build/pipelineSetup.ts): the venv `pipeline/.venv` from a Python of
  3.12 or newer, `pip install -e ".[dev]"` (the project's pyproject.toml), `pipeline/.env` from
  `.env.example` with the owner's OpenAI drafter and composer and no key, the UI build.
- src/build/pipelinePaths.ts: the paths on every system (the main checkout by git, `.venv/bin/python`
  or `.venv\Scripts\python.exe`), and the services' environment: the agent's `OPENAI_API_KEY` from
  its `.env` file while `pipeline/.env` names no key of its own (never printed).
- On this Mac: the venv and the UI build made; the pipeline's pytest 529 passed, 1 failed (w0's road
  test `test_a_portal_three_above_the_old_survey_descends_in_legal_steps`, failing on Windows too);
  `npm run up -- --no-agent` brought up `/v1` (`llm-draft-deterministic`), the planner and the
  dashboard, all three answering 200, and stopped them with Ctrl-C.

## 6. The line's body since 5j and a build in the background (f8bd220)

A build of the Windows rounds goes on in the background after the task that started it; the line's
body has since 5j grown work of its own while no program runs. A hold (src/body/holds.ts) keeps it
off while a build runs: 6g's wander and look round, the night shelter, the chores of the reflex
tick (5s junk, 5l cleanup and gathering, 6f chickens, 6j cooking), 6i's treading water. The
reflexes themselves (fight, flight, air, fall, eating) act as ever; the hands wait for them. 6g's
exact look before every action reaches the build's placements as every other (cosmetics works on
the packets). 6h's village watch and bow lock only report and refuse. The control service: five
eval runs at once take five free ports, never 8770 to 8779, and a broken registry stops no run.

## 7. With 6l and 6k

The line's 6l (the body cooks while the bot waits; `packFirst` wraps the mc calls that take the bot
away) and 6k (the enderman watcher, cutting into goTo, collect and wait) merge without a conflict.

- The build rounds add no mc call: building is the build tools' (`build_structure`, `take_package`),
  and a build walks to chests and round its box. So `BuildTools.run` packs a load under way first
  (`packBeforeLeaving`, as a program's goTo does), after the reflexes have let go.
- 6k's watcher sits after the build's hold in the reflex tick: while a build runs it neither starts
  nor cuts into anything.
- With both: `SYSTEM_PROMPT.length / 4` 9,497.5 as before; `npm test` 984, 982 passed, 2 skipped.

## 8. What the Windows rounds change in the line's body, and two fixes from the server tests

Besides the building seam, the Windows rounds changed four of the body's shared files. Each read
again against the line:

| file | change | for every run? |
| --- | --- | --- |
| `src/body/pillar.ts` | `preferPillarBlock`: a caller's block first | set by the build hands only, released with them (`release`) |
| `src/body/vanilla.ts` | a caller's own aim point (`delta`) kept when the eyes see that point on that face | only a caller that passes `delta`: the build hands |
| `src/core/conditions.ts` | the `dynamic` condition (w4) | added, nothing else changed |
| `src/body/swim.ts` (w5c) | the ledge (no sneak on a shelf by the deep part); `openWaterOf`, `toSurface`: a target in open water gets no tunnel, by land to its surface first | **yes**: `goUnderWater` is the line's way under water |

Two fixes came from the server tests (section 9):

- **13bf68c, `swim.ts`.** w5c left 4o2's opening (a dry place, a short wall, the water behind it: a
  drop beside a dry nook) for water with no surface. A flooded tunnel's water reaches the air at
  its dry room 20 off, so the bot went there and missed the drop beside the nook (`airPocket.itest`
  18 of 19 twice, a different test each time; it passed once after 40 s by the long way). Now from
  a dry place the short wall (`openingToward`: within 5, at most 4 cells) is dug first, w5c's way by
  land only when there is none. w5c's own case (a target from inside another water) was never dry.
- **32a5ae5, `swim.ts`** (the coordinator's review of the same failure on 8d3168a). w5c's way by land
  to the surface (`toSurface`) walked with the usual movements, which dig: from the nook the
  pathfinder dug some 19 blocks toward the tunnel's far end. Now that walk does not dig (`canDig`
  off for it), and a surface no walk reaches is no way.
- **e8613c7, `buildHands.ts`.** In w5d's stream test the bot stood afloat in a stream three deep at
  the site's origin, the eyes over the surface, and every walk to a spot on the bank ended "no path"
  at once (2 of 2 on the merge; the Windows tree walked out, section 9). The hands swam only when
  the spot or the eyes were in water; now also when the bot's own feet or head are, as the line's
  goTo swims when its walk finds no way out of the water (4o).

## 9. Tests

`npx tsc --noEmit` clean and `npm test` 984 tests, 982 passed, 2 skipped (the /v1 contract tests
without `PIPELINE_V1_URL`) on e16cecf, 13bf68c and 1af4974. After the server tests the line had
moved to 27679fe (6l's smelt takeback, the eval's advancements revoked, z1's own start spot): merged
on top (660a3ef, no conflict; `conditions.ts`, `runner.ts` and `scenarios/index.ts` auto-merged),
tsc clean, `npm test` 985, 983 passed, 2 skipped, `SYSTEM_PROMPT.length / 4` 9,497.5; its own server
tests are the line's. The same on 32a5ae5. The server tests ran from frozen
snapshots (`git archive`, the main `.env`, the worktree's `node_modules`, a venv of their own),
under each server's lock (`lockrun.ts`), on servers 1, 3 and 5; logs in
`~/.cache/voxelborne/windows-merge/`.

**The build tests were written for peaceful servers.** The owner's Windows pool runs
`MC_DIFFICULTY=peaceful` (w2c); the Mac's pool runs easy, as the line's body tests need. Run against
the Windows tree on the Mac (`ab-windows/`), the build suites fail where the merge failed, so those
failures are the environment's:

- `undo.itest`: at the site's origin the settlement's ground came round the bot to 7 over its head;
  only peaceful's healing outlasted the suffocation ("UndoBot suffocated in a wall", the server's
  log, 10 s into cottage-one; back at the world spawn 8,500 off). Fixed in the test (1af4974).
- `packages.itest`'s stream and lone-house tests: the planner refuses the road over the stream ("road
  column (9199, 9195) has no dry supporting ground: it stands in water, and a wet crossing is a
  bridge rather than paving") and gives the lone house no foundation package; the same on the
  Windows tree and on the merge, on easy and on peaceful. Planner side (the pipeline, unchanged by the
  merge); w5d had 4 of 4 on the owner's server 8. Open.

Run 1, the merge before the fixes (`689bd44/`, snapshot of 689bd44, the code of e16cecf; server 5, easy):

| suite | result | | suite | result |
| --- | --- | --- | --- | --- |
| underwater | 20/20 | | build | 13/13 |
| airPocket | 18/19 (gravel under water) | | buildMoves | 10/11 (the skeleton) |
| breathing | 3/3 | | water (build) | 4/4 |
| drowned | 10/11 (rep 1, "no fight") | | agentTools | 4/4 |
| water6i | 12/12 | | remote | 5/5 |
| body | 91/91 | | supply | 5/5 |
| survival | 45/45 | | undo | 1/3 (suffocation, above) |
| cosmetics | 4/5 (look round 8.1° in 50 ms) | | settlement | 3/3 |
| spawnCell | 4/4 | | packages | 1/4 (above, and the stream start: section 8) |
| gaze | 6/6 | | admin | 3/3 |
| breakOff | 5/5 | | design (placeholder /v1) | 1/1 |
| stairFight | 7/7 | | bw4, strict | success, 997.7 s, 22 model calls |
| chickens | 9/9 | | bw4, build-assist | success, 46.7 s, 7 model calls |
| cook | 9/9 | | | |

`swim`, the vanilla placement rule and `pillar` have no server test of their own: `swim.test`,
`water6i.test`, `lag.test`, `postTop.test`, `suffocation.test` and `vein.test` are in `npm test`;
the pillar is used in `body`, `gaze` and `stairFight` (all passed).

Again, each failure (`ab-merged/` server 1 and `ab-windows/` server 3, 84 minutes):

| suite | the merge | the Windows tree on the Mac |
| --- | --- | --- |
| cosmetics | 5/5 (fastest 5.6° in 50 ms): load | |
| airPocket | 18/19: the drop beside a dry nook, by land 20 off (section 8, fixed) | |
| drowned | 10/11, rep 1 "no fight" again | |
| buildMoves | 11/11 (peaceful; the skeleton hit 8 times) | 11/11 |
| packages | 1/4 on easy, 1/4 on peaceful: the stream start (section 8, fixed), then the planner | 1/4: the planner |
| undo | peaceful 2/3: both settlement undos (786 s, 1,457 s); the wall test read its chests empty | easy 1/3: suffocation |

The stream start alone (`stream.log`, both trees, server 3): from the stream three deep, at the
surface and sunk to its bed, with the body's movements, as the build hands set them, without the
line's step rules, with the plugin's own moves, and with neither, the pathfinder found no way to the
bank: on neither tree. The Windows tree's bot sank (eyes under water: the hands swim); on the merge
it stayed afloat with its eyes over the surface, and only walked.

The fixed tree (`fix-1af4974/` and the others named `1af4974`, servers 1 and 3):

| suite | result |
| --- | --- |
| airPocket | 18/19: the drop picked up in 3 s (the wall dug); gravel under water failed as in run 1 |
| underwater | 20/20 |
| water (build) | 4/4 |
| packages | 2/4: two houses, and the pond (the bridge built, 308 s); the stream and the lone house: the planner |
| undo (easy, the test fixed) | 3/3: cottage-two (801 s), the whole settlement (1,473 s), the wall (the chests full: gravel 1,856, cobblestone 27) |
| drowned, twice | 11/11 and 11/11 |

The head with the walk-only way by land (32a5ae5, on the line at 27679fe; `fix-32a5ae5-s1/` server 1,
`fix-32a5ae5-s4/` server 4, easy):

| suite | result |
| --- | --- |
| airPocket, twice | 19/19 and 19/19: the drop picked up beside the nook (x 8720.5) both times |
| underwater | 20/20 |
| water6i | 12/12 |
| drowned | 11/11 |
| water (build) | 4/4 |
| packages | 1/4: the houses by the stream built (the bot out of the water); then the planner, as on the Windows tree: the road over the stream refused, no bridge plot for the pond (it planned one in the run before: the planner is not steady on the Mac), the lone house's test took the pond's open packages |

The line at 369939d, same server and difficulty (`line-369939d*/`): drowned 11/11; airPocket
19/19 and 18/19 ("a 1-wide shaft opened into a pool over it"; the gravel under water passed both
times). The gravel under water alone, eight times each, the two trees taking turns on server 1
(`gravel/`): the line 6 of 8, the merge (1af4974) 6 of 8. It is the line's race (6i: the gravel
lands below a bot that has floated up), not the merge's.

## 10. Open

- `packages.itest`'s stream and lone-house tests fail on the Mac on both trees: the planner refuses
  the road over the stream and gives the lone house no foundation package (w5d: 4 of 4 on the
  owner's server 8). Planner side, unchanged by the merge; not looked into further (whether the
  planner's world reads come before the test's fills reach the eye, or something of the Mac's).
- Why the merge's bot stays afloat in the stream while the Windows tree's sank is not found: the
  build's hold keeps 6i's treadWater off. The hands swim now either way (e8613c7).
- airPocket's "gravel dropped on the bot in a shaft under water" fails 1 in 4 on the line and on the
  merge alike (section 9): the line's race, for the line to fix if wanted. So do "a 1-wide shaft
  opened into a pool over it" (the line once in 3 here), drowned's rep 1 "no fight" (6d, 6e) and
  cosmetics' slow look round under load.
- The planner's world API is not gated by `MC_VANILLA` (information, settlement tasks only).
- Strict cannot put back a built block the pathfinder dug through (`built_not_restored`; bw4 strict:
  a fence); a put-back as a player would place it again. Strict bw4 took 998 s against 47 s, the
  lanterns on fences and the doors the slow part.
- The dashboard does not show `MC_VANILLA`. The admin mode's process and an agent's process have an
  RCON connection each to one server.
- No server test of the hold itself (holds.test is a unit test; the build suites pass with it).
- w0's pytest road test fails, as on Windows.
- The helper branch `check/windows-merge-6kl` is still there.

## Review (coordinator)

- **Read:** the fix of the coordinator's finding in `goUnderWater`:
  - `13bf68c`: from a dry place, 4o2's short wall is dug first, also for water that has a surface somewhere.
  - `32a5ae5`: the way by land to a water's surface is walked with `canDig` off and restored afterwards, the pattern
    of boatDrop and buildHands. A surface no walk reaches is no way.
  - `e8613c7`: the hands swim when the bot's own feet or head are in water.
  - `1af4974`: undo.itest's bot stands beside the ground while it is laid.

  The building gate, MC_VANILLA and the prompt were checked before (sections 2 to 4) and have not changed since:
  - an eval run gets the aids only in a `bw*` scenario with `MC_VANILLA=build-assist`;
  - the `.env` names no `MC_VANILLA`, so it is strict.
- **Merged onto the line at `27679fe`**, 6l's station drop first: `5832043` (6l), `5d63037` (this, no conflict),
  then two test fixes (below).
- **Frozen snapshot of `5d63037`** (git archive):
  - `tsc --noEmit` clean.
  - `SYSTEM_PROMPT` 37,990 characters, 9,497.5 tokens, as on the line.
  - `npm test`: 985 tests, 982 passed, 2 skipped, 1 failed. The failure was pipelinePaths' "holds the repository": the
    test asked a copy that is no checkout for a `.git` folder.
  - Fixed in `7dc677d`: in a checkout, the main checkout holds a `.git` folder; a tree that is no checkout is its own.
    The assumption that a worktree lies inside the main checkout is dropped (`git worktree add` puts one anywhere).
    4/4 then, in the snapshot and in a worktree outside the checkout.
- **Server tests** under the lock, cosmetics on, easy (`revmw/`):

  | server | suites |
  | --- | --- |
  | 1 | airPocket 19/19 (the drop beside the dry nook picked up), underwater 19/20, water6i 12/12, drowned 10/11, breathing 3/3 |
  | 3 | cook 11/11, cookWhile 6/6, body 91/91, perception 7/7, hazards 4/4; underwater again 20/20 |
  | 4 | build/water 4/4, buildMoves 11/11, undo 2/3, build 13/13, remote 5/5, supply 4/5 |

  - underwater's miss: the cod was not in sight at the setup.
  - drowned rep 1 failed with "no fight", the flake known from 6d and 6e and from section 9.
- **undo's wall test** found 16 of the 1,856 gravel in the chests, nothing carried and nothing within 40.
  - 16 is 5s's `SPOIL_KEEP` for gravel. The line's junk chore threw the gravel (spoil, the inventory at 2 free slots)
    off the platform at y 150 while the hands put it into the chests.
  - Cause: the helper `runBuild` starts the reflexes but did not set the hold that BuildTools sets while a build runs
    (src/body/holds.ts), so the chores between programs ran during the build. In the agent they wait.
  - Fixed in `79ae21e`: runBuild holds them as BuildTools does. The wall test then passed 3/3, with 1,856 gravel and
    27 cobblestone in the chests each time.
- **supply's "a long dig from afar with little room"** failed with 1 or 2 item entities seen at the end.
  - Alone on server 3, the two trees taking turns: 5/5 on the merge, 5/5 on the Windows tree (`251c29d`).
  - The whole suite, taking turns on servers 1 and 4: it failed 3 of 4 on the merge and 2 of 4 on the Windows tree.
  - The test counts every item entity the client sees, the earlier tests' leftovers too. This is the Windows tests'
    own flake on the Mac pool, not the merge's: open for the build side.
- **Not run by the coordinator:** packages, settlement, design, admin, agentTools, the `bw*` scenarios. They are the
  Windows session's runs of section 9; packages' planner issue is in section 10.
- **Accepted and merged** onto `rework/phase-4`. The Mac's pipeline is set up in the main checkout after the merge
  (`npm run pipeline:setup`).
