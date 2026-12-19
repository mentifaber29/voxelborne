# Round w5b (Windows): the three open points of w5

The owner asked for the three open points of [w5](w5.md)'s section 9 to be done as proposed:
a settlement an agent describes and then builds itself, a plot status of its own while agents
build, and undo in survival. Branch `claude/rework-w5-planner-55c621`, fast-forwarded to
`rework/windows-parallel` at a53a6f7 (w5 merged) before the work, clean at the start. The main
session left `src/build/agentTools.ts` and `src/eval/scenarios/building.ts` to this round; w5's two
notes on `agentTools.ts` are done here too.

## 1. Checked first

- **How the eval places the bot**: a biome search from a random origin (`src/eval/setup.ts`), so a
  run's place is not known before. An observer bot following the agent would need RCON while the
  eval holds the server and sends its own commands (vanilla RCON shares one reply buffer). So the
  agent's process serves the planner's world API from its own bot instead
  (`AGENT_WORLD_API_PORT`): the planner reads the ground where the agent is. It is the engine's
  view (the chunks the client has), not the agent's perception, as in w5.
- **The planner's own settlement path**: `POST /api/settlements` surveys, `POST
  /plans/{id}/compose` runs the composer (one model call: zones, buildings with prompts and sizes,
  a road style) and places the plots against the terrain, `POST /plans/{id}/roads` routes the
  roads, `POST /plans/{id}/release` queues the work. A plan is released only with every plot
  placed. On grass the road style `auto` resolves to gravel with cobblestone slabs and stairs;
  a `dirt_path` the composer might name is a shovel's click the hands do not make yet.
- **The real pipeline**: `building-inference` in the owner's checkout
  (`<the pipeline's old checkout>`, its `.venv` and `.env`): `/v1` on 8766,
  backend `llm-draft-deterministic`, drafter `gpt-6.1-sol`; the same `.env` has the planner's
  composer (`gpt-5.6-sol`) and the planner's token for `/v1`. Only names were read from it.
- **w4's chest scenario** (`bw4-design-chest`): the kit given, the blocks in chests filled by
  command, the agent takes them with `mc.withdraw`; success a `dynamic` condition the tools register
  once the design exists.
- **The plot statuses** (`models.py`): every edge is written out; `ACTIVE_STATUSES` (in flight, the
  plan cannot be superseded quietly), `IN_FLIGHT_STATUSES` (its geometry frozen); the UI's colours
  are `--s-<status>` in `app.css`, read by the map and the rows.
- **Undo** (`_undo_build_locked`): every overlapping stored layer composed in placement order, this
  one toggled off against a fresh exact capture (`_merge_history_transition`), then applied.

## 2. What was built

### The plot status `building` (planner)

- `PlotStatus.BUILDING` (`models.py`): a plot whose packages are out with the agents. Into it from
  `preview` (the building or road handed out) and from `applied` (its undo handed out); out of it
  to `applied` (the last package built), `undone` (its undo built), `failed` (a package failed;
  an undo that fails goes back to `applied`), `planned` (called back; an undo called back goes back
  to `applied`). Not from `queued`, `generating` or `planned`: those have no package. While only a
  building's foundation is out and its draft is being made, the plot stays `generating`. A package
  handed back unfinished keeps the plot `building`, its progress on the detail. It is in
  `ACTIVE_STATUSES` and `IN_FLIGHT_STATUSES`, and a revision refuses while a plot has it.
- **A restart** (`Orchestrator.recover`, run first by the worker pool in agents mode): a plot that
  is `building` stays so (the packages are rows; their reports finish it without a worker). A
  plot that was `generating` or `preview` lost its worker with the process: its build is
  cancelled, an open foundation package of it called back, and the plot queued again.
- **The UI** (`pipeline/ui`, the planner's own files): `--s-building` in `app.css` (a warm brown,
  apart from generating's amber), its legend swatch on the map, a `building` badge on the plot's
  row, the Cancel button enabled for it. The OpenAPI document and the UI's types regenerated.

### Undo in survival (planner)

- In agents mode `undo_build` hands out a package of kind `undo` (`_undo_by_agents`): its target is
  what admin mode would write, this build's layer toggled off against a fresh exact capture
  (`_merge_history_transition`), which is the build's snapshot (the world before it, foundation
  included) where nothing newer overlaps, and keeps newer work where it does. The plot goes
  `building` with "undo with agents: ..."; the build row stays `applied` until the package is
  built, then `undone`. Refused (409) while another package over the box is out. The route
  answers `restoredBlocks: 0` (nothing is restored until the agents build it). A plan's undo goes
  plot by plot and stops at the first refusal, as before. Redo in agents mode is refused with
  "built again by a retry" (a retry plans and hands out the plot again).

### The agent's side

- `agentTools.ts` (w5's two notes): `buildHands(...)` inside the `try`, so a body without a context
  ends the job as failed rather than running for ever; `onEnded(ended)` with the name, place,
  report and error, which `PackageTools` now uses instead of the log record.
- `packageTools.ts`:
  - **`plan_settlement(description, x, z, width, depth)`**: the model's own description goes to
    the planner as the composer's prompt. The tool surveys the area (`POST /api/settlements`),
    composes (`max_plots` 4), drops what found no place, replaces a `dirt_path` road with gravel,
    lays the roads when there are two buildings, and releases. Its answer lists the plots with
    their sizes, places and prompts. It is refused while a settlement of this agent is unfinished.
  - **`work_packages(wait_seconds)`**: with nothing open but the planner still at work on the
    settlement, it waits up to the seconds for the next package, looking every 3 s.
  - **The settlement as the eval's success**: registered as a `dynamic` condition
    (`settlementBuiltKey(bot)`) once the plan is released; met when every plot is applied and the
    world shows every cell of the built packages that is something to build (the later over the
    earlier). A finish is held (up to three times) while the settlement is unfinished.
  - **The world API from the agent's own bot** (`AGENT_WORLD_API_PORT`), started with the first
    `plan_settlement`; its server no longer keeps a process alive by itself (`unref`).
- `packs/settlement.md`: the pack for it (describe it, wait with `wait_seconds`, take what a
  package lacks from the chests, deposit what the builds dug).
- `src/eval/scenarios/settlement.ts`: **`bw5-settlement`**, in `BUILD_SCENARIOS` through
  `building.ts`: a plains start, the kit (water bucket, pickaxe, shovel, axe, 64 dirt, bread), five
  chests west of the start (87 stacks of 52 kinds: stone, planks, logs, stairs, slabs, doors,
  glass, gravel, dirt, ...), the area 40 by 40 east of the start, day kept by the harness every
  5 minutes; success the dynamic condition above. The goal asks for two or three small houses and
  a road "in a style you choose", and names the chests' blocks.
- `src/build/settlementRun.ts`: the run without the owner's hands. It starts `/v1` from the owner's
  `building-inference` checkout (its `.venv` and `.env`: the real drafter) unless one answers,
  and this checkout's planner in agents mode (that `.env`'s composer and `/v1` token, a data
  directory in `runs/`), runs the eval with `PIPELINE_PLANNER_URL` and `AGENT_WORLD_API_PORT` (the
  agent's key from the main checkout's `.env`; the environment's own `OPENAI_API_KEY` unset),
  writes the planner's account of the run (`settlement-summary.json`: plots, builds with the
  drafter's tokens, the composition's tokens, packages with their times) and stops what it
  started. `--check` only starts and checks the services.

## 3. Findings

1. **Built by agents, the roads came before the houses** (model run 1). Roads have no draft, and
   the houses' first captures waited for open packages over their boxes (with the default halos a
   cottage's box is 38 by 39 by 55, and a road piece's lies in it). So a road piece was built
   first, and its lamp stood in a cottage's site when the cottage captured: the terraform refused
   it ("non-terrain block minecraft:torch"). The planner means roads to come after the buildings
   ("a road laid before the buildings beside it would be half buried by their apply boxes"). In
   agents mode `_claim` now passes over a road while a building of its plan is queued, generating
   or in preview; the road stays queued and holds no worker, so no deadlock over the worker
   slots. Admin mode is unchanged.
2. **The terraform did not know 1.21's plants** (model run 1): a `bush` on the plains refused a
   cottage's site as a structure. `is_vegetation` now has bush, firefly_bush, leaf_litter,
   wildflowers, the eyeblossoms, the pale moss, and some older names its words missed (dead_bush,
   torchflower, sunflower, pitcher_plant, lily_of_the_valley, wither_rose, spore_blossom, snow,
   pumpkin, melon); the mod's survey had most of them already.
3. **A package's "placed" counted dug cells** (model run 1: the foundation that only dug was
   "116 placed"). It counts blocks placed now; "left" is still every cell to do.
4. **Glass panes run short**: a pane that comes out wrong is dug again, and a pane broken by hand
   drops nothing, so a house takes more than its bill. The package came back two short, open with
   what it lacked, and the model took two more and finished it: the handing back works as meant.
   The pack says to take a few more of each; the model took the bill exactly.
5. **The default halos make large boxes**: a cottage of 8 by 9 has an apply box of 81,510 cells,
   and its foundation cleared every plant in the cleanup ring (116 digs, 144 s). Correct, and slow
   for small houses; the halos are settings (`PIPELINE_PLANNER_TERRAFORM_*`), left at their
   defaults for the run.
6. **The model planned a second settlement** when the first ended with failed plots
   (`plan_settlement` is refused only while one is unfinished). Sensible, but an eval's success
   then means the latest settlement. Left as it is.
7. **A restarted planner's lost workers** were never picked up again (before this round as well);
   in agents mode `recover` now does it (section 2).
8. **The drafter used a block nobody had** (model run 2: a vine on a cottage). The model's "only
   materials in the chests" told the planner nothing, and `/v1`'s palette is a hint the draft
   stage does not read. `plan_settlement` now takes `blocks` and puts them into the composer's
   prompt and every building's own prompt; in run 3 the designs held only those.
9. **The model went gathering** for the missing vine (run 2), against the owner's rule for these
   rounds. The pack now says not to; nothing stops a program from doing it.
10. **A roof's cells out of reach and an empty water bucket** (runs 2 and 3): stairs and a door
    "with no spot to stand on" at first, and water cells of the target to pour after the bucket
    was spent breaking a fall. The hands' (`src/body/buildHands.ts`, not changed here). In run 3
    each further take of the package built more, and the fifth finished it; the planner's handing
    back carried it.

## 4. Tests

**Planner** (`pipeline/tests/test_planner_packages.py`, 8 tests, 5 new; the fake world remembers
what the "agents" built):

- the status's own edges: in from `preview` and `applied`, out to `applied`, `undone`, `failed`,
  `planned`; not from `queued`, `generating` or `planned`; active and in flight;
- w5's three tests, the plot now `building` while its building package is out and while a package
  handed back waits;
- an undo is a package whose target is the world before the build, cell for cell; built, the plot
  is `undone` ("taken down by Builder"), the build row `undone`, the fake world as before; redo is
  refused, a retry is not;
- an undo called back leaves the plot `applied`, and so does one that fails, with its reason; a
  second undo while the first is out is refused;
- an undo while someone else's package over the box is out is refused with whose;
- a restart: a second planner on the same data (the first one's connection rolled back, as a dead
  process's is) queues again the plot whose worker was lost while its foundation was out, and
  calls that foundation back; the plot with its package out stays `building`, and its agent's
  report applies it with no worker.

`tests/test_planner_ui.py`: a new test that the status has its colour, swatch, badge and Cancel,
and that the generated union has it. Five runs of the package tests in a row: 8 of 8 each.

**Agent, unit** (`npm test`):

- `agentTools.test.ts`: a build whose body gives no context ends as failed (no longer running),
  and `onEnded` hears of it.
- `packageTools.test.ts`: `plan_settlement` (refusals before anything is sent; the calls in order:
  survey, compose with the description and `max_plots` 4, the unplaced plot dropped, the dirt path
  made gravel, roads, release; the answer's plots; a second one refused while the first is
  unfinished; the dynamic condition not met until every plot is applied, then met by the built
  cells and not by air; a finish held while it is unfinished, then no more); the take test with
  `onEnded`'s structured report (a failure listed as a problem, running out of an item not).
- `packs.test.ts`: the pack `settlement`; `bw5-settlement` marks `building` and `settlement`.

**Server** (`src/build/packages.itest.ts`, server 5, restructured: the planner, the world API and
the observer shared, the ground laid by each test):

| test | result |
| --- | --- |
| w5's two houses and the road | ✔ 266 s: foundation of west 20 s, building of east 81 s, building of west 87 s, road 75 s; 188 clicks, 53 reports, health never below 20 |
| a house built (its foundation cutting the mound, then the house), then undone by a package | ✔ 275 s: foundation 21 s, building 80 s, undo 171 s (place 34, dig 51); the box as before cell for cell (grass and dirt the same), the mound back, nothing of the house left, no helper |

Both server tests ran again on the final planner code (findings 1 and 2): ✔ 273 s and ✔ 278 s.

`pipeline/tests/test_planner_terraform.py`: 1.21's plants are vegetation, ground is terrain, a
torch and planks are neither. `test_planner_packages.py`: a road is not claimed while a building
of its plan is drafted, and is once the buildings' packages are out.

At the end:

- `npm test`: 571 tests, 569 passed, 2 skipped (w1's contract tests), 38 s. `npm run typecheck`:
  clean.
- `pytest` in `pipeline/` (this checkout's code, the main checkout's venv, `PYTHONPATH=src`): 516
  passed, 1 failed, 63 s. The failure is the road test w0 left for the owner, unchanged; the UI
  bundle's test runs now (the bundle was built).
- `pipeline/ui`: `svelte-check` 0 errors and 0 warnings in 683 files; `vite build` clean.

## 5. The model run

**Expectations, written before the run.** The agent `gpt-6-luna`, the open profile, server 5,
`npx tsx src/build/settlementRun.ts --server 5` (the real `/v1` with `gpt-6.1-sol`, the composer
`gpt-5.6-sol`, the planner in agents mode, the eval `bw5-settlement`).

- The model recalls the packs (settlement, building), may look into the chests, then calls
  `plan_settlement` once with a description of two or three small houses and a road in its own
  words, naming blocks from the chests, and the area from the goal.
- The planner: the survey in under a second, the composer 30 to 90 s, then the drafts (about 30 s
  each, the first alone, then in parallel). Packages: a foundation for each house on uneven
  plains ground (most of them), each house, one to three road pieces: 6 to 9 in all.
- Per package: one program to take what it lacks from the chests, `take_package`, one to three
  `wait_build`. About 4 calls a package and a handful besides: 30 to 45 calls.
- Time: the drafter's houses have stair roofs and want helper columns: 5 to 15 minutes a house,
  foundations and roads 1 to 3 minutes each; 30 to 60 minutes in all, within the 90 of the budget.
- Tokens: the agent 1 to 2.5 million input, mostly cached, 10 to 20 thousand output; the composer
  5 to 15 thousand; the drafter 10 to 30 thousand a house.
- Risks: the composer plans buildings larger than small (long builds); a draft uses a block the
  chests do not hold (the package comes back "missing" and cannot be finished); the inventory
  fills with dug ground; the hands fail at a roof's overhang (helpers run out); the terraform
  refuses ground with trees or a changed survey (the plot fails); the model finishes while drafts
  are still being made; the planner captures at the edge of the bot's loaded chunks (refused).

### Run 1: failed (two houses refused by the planner's terraform), stopped after 864 s

Server 5, a plains start at (-4801, 64, -16164); the machine 63 % idle before the start (one
sample; the w7 session's agent ran on server 7). What happened, from the trace:

- 25 s: `recall` of both packs, a plan, then `plan_settlement` with the model's own words: "Three
  small, simple cottages with oak plank walls, cobblestone foundations, oak plank roofs, oak doors
  and glass windows, with a straight gravel road connecting the houses; use only these available
  materials from the chests: oak_planks, cobblestone, glass_pane, oak_door, gravel, and torches."
  The call took 12.5 s (the survey and the composer, `gpt-5.6-sol`, 2,788 input and 1,021 output
  tokens): three cottages of 9x7x9, 8x7x9 and 8x7x8 and two road pieces, with lamps.
- The first package was a road piece (7 blocks, 24 s): roads have no draft, and the houses' first
  captures waited for the open packages over their wide boxes (38 by 39 by 55 with the default
  halos). Then garden-cottage's foundation (116 plants and cells dug across its box, 144 s) and the
  cottage itself (235 blocks of oak planks, cobblestone, panes, a door and torches; the model took
  exactly its bill from the chests). It ended two glass panes short (a pane that comes out wrong is
  dug, and a broken pane drops nothing), was handed back, the model took two more and took the
  package again: built in 2 s. 452 s for the house; its draft was 276 input and 1,490 output
  tokens of `gpt-6.1-sol`.
- **The other two cottages failed in the planner** before any draft:
  - central-cottage: "non-terrain block minecraft:torch occupies the ground": the road piece
    built first had put a lamp in its site;
  - end-cottage: "non-terrain block minecraft:bush": 1.21's bush, which the planner's terraform
    (written for 1.20.1) did not know as a plant.
  Then the second road piece (23 blocks, 59 s).
- With the first settlement ended (two plots failed), the model asked for a fresh one in the same
  area ("two small simple oak-plank cottages ... Avoid any existing built structures"). Its first
  package was again a road, before the houses; at 864 s the run was stopped rather than paid on
  for the same fault.
- 41 model calls; 963,746 input tokens (932,618 cached), 3,955 output. Tools: work_packages 10,
  run_program 7 (all `mc.withdraw` from the chests), take_package 7, wait_build 7, update_plan 4,
  recall 2, plan_settlement 2, say 1. No death.

Against the expectations: the model's part went as expected (its own description, the chests'
blocks named, a program per package for the materials, the handed-back package taken again).
Not foreseen: the road before the houses, and the bush. Fixed (section 3, findings 1 and 2), then
run again.

### Run 2: expectations, written before it

The same command with findings 1 to 3 fixed. A new plains start (the eval draws its origin by
chance, so run 1's settlement is not in the way). Expected: the model's part as in run 1; the
planner hands out the houses' foundations and then the houses, and the road pieces only once
every house's package is out, so the roads come last; no terraform refusal. Six to nine packages,
35 to 60 minutes, 40 to 70 model calls, the agent's input 1 to 2 million tokens (mostly cached).
Risks: a house's panes or doors running short again (handed back, taken again, as in run 1); the
inventory filling with dug ground; a draft with a roof the hands find hard (helpers); the budget's
90 minutes; a plot the composer leaves unplaced (dropped, said).

### Run 2: failed (a design with a vine, a roof with three cells out of reach), stopped after 1,182 s

A plains start at (-14251, 64, -12010). The model's description: "Three small cozy cottages of
spruce planks with cobblestone foundations and spruce roofs, each with oak doors, glass-pane
windows, and lanterns; a gravel road connecting the houses. Use only materials available in the
nearby chests." (no list of them). `plan_settlement` 16.6 s: three cottages of 9x7x9, 8x7x10
and 9x7x8 with pitched roofs of spruce stairs, two road pieces.

- Finding 1's fix held: the roads stayed queued, and the houses came first. Their foundations
  came one after the other (each house's box overlaps the others'): hearth-cottage's (5 placed,
  97 cells, 2 min), porch-cottage's (23 placed); then porch-cottage itself, 360 cells.
- porch-cottage stopped after 741 s with 6 cells left: 3 spruce planks too few, **a vine**
  (decoration the drafter chose, not in the chests, and only to be had with shears), and three
  stairs and fences on the roof with "no spot to stand on". Handed back as designed.
- The model then went looking for vines in the world and mined one by hand (nothing drops without
  shears): gathering, which the owner keeps out of these rounds. Stopped at 1,182 s.
- 26 model calls; 572,080 input tokens (537,682 cached), 5,502 output. The composer 2,776 input,
  1,360 output; the drafter (two drafts) 574 input, 9,972 cache read, 3,324 output.

The vine came because nothing told the drafter what the agent has: the model's words "only
materials in the chests" mean nothing to the planner, and `/v1`'s palette is only a hint the draft
stage does not read. Fix (finding 8): `plan_settlement` takes `blocks`, and every building's prompt
says "Use only these blocks: ..."; the pack says to list them and not to gather. The roof's three
cells are the hands' (`src/body/buildHands.ts`, the Mac's directory): not changed here.

### Run 3: expectations, written before it

As run 2, with the blocks listed: the designs use only them, the houses' foundations and houses
one after the other, then the road pieces. 7 to 9 packages, 45 to 80 minutes (the budget is now
two hours), 50 to 90 model calls. Risks as before, and the roof: stairs or fences "with no spot to
stand on" can leave a house a few cells short, which a second take of the package may or may not
finish.

### Run 3: success in 1,990 s

A plains start at (-15506, 63, -17753), the machine 59 to 74 % idle before it, the server never
behind (ticks 4.4 ms on average, the worst p99 67 ms). The eval's verdict: **success, 1 of 1, in
1,990.2 s, no death; 78 model calls, 3,712,380 input tokens (3,625,778 of them cached), 25,238
output.**

- 23 s: `plan_settlement` with the model's words, "Two small cozy cottages of cobblestone and oak
  planks, with oak stair and slab roofs, glass-pane windows, oak doors and warm torch lighting; a
  simple gravel road connects the houses.", and its blocks: cobblestone, oak_planks, oak_stairs,
  oak_slab, glass_pane, oak_door, torch, gravel. 12 s: two cottages of 8x7x9 and 9x7x8, one road
  piece; every building's prompt ended "Use only these blocks: ...". The composer `gpt-5.6-sol`
  2,800 input and 913 output tokens; the drafter `gpt-6.1-sol` for both houses 653 input, 9,972
  cache read and 3,330 output.
- The packages, in the planner's order: gable-cottage's foundation (97 cells, 1 placed, 118 s),
  stone-cottage's foundation (20 cells, 42 s), gable-cottage (196 placed, 343 s, at once),
  stone-cottage (287 placed over five takes: three roof stairs and the door "with no spot to stand
  on" at first, water to pour with an empty bucket, then two glass panes short; every take built
  more, the fifth finished it), and last the road (17 placed, 59 s).
- The designs held only the listed blocks. The model took each package's lack from the chests (34
  programs, most of them `mc.withdraw`), took stone-cottage again each time it came back, and
  finished once `work_packages` said the settlement was built. The success condition (the
  planner's every plot applied, and every cell of the built packages in the world) held at
  1,990 s.

Against the expectations: two houses rather than three (the goal allows two), 5 packages rather
than 7 to 9, 33 minutes (expected 45 to 80), 78 calls (50 to 90), the input 3.7 million tokens
(expected 1 to 2 million: the many retakes and waits each cost a turn of a long context, nearly
all of it cached). The roof's cells out of reach cost four extra takes, as the risk said.

The success condition then checked every cell of the packages' boxes, the natural stone under the
houses too, and the eval printed all of them (2.2 MB). It is narrowed now to the cells the agent
had to place (section 2); run 3 passed the stricter one.

## 6. Not verified

- **Model runs**: see section 5 for how many and how they went; one success is no rate. Other
  biomes (trees, water, slopes), larger settlements, and settlements wider than the agent's
  loaded chunks are untested.
- **The houses' order**: in agents mode a house's first capture waits for an open package over its
  box, and with the default halos neighbouring houses' boxes overlap, so the foundations come one
  after the other and each later draft starts only after its capture. Correct and slower than
  necessary; capturing a later house's box while an earlier foundation is out, and merging, is not
  built.
- **Undo in a game** ran in the server test for one house with nothing newer over it. An undo under
  a newer overlapping build (the history merge keeping the newer work) is tested only with the fake
  world. A plan's undo in agents mode stops at the first plot whose box has a package out.
- **Redo by agents** is not built: a retry plans and hands out the plot again (and pays for a new
  draft).
- **A restart** is tested with a second app on the same data and a cancelled worker, not with the
  planner process killed during a model run.
- **The UI**: the badge, swatch and colour were looked at once in the built-in browser on run 1's
  planner (a road `BUILDING`, the legend with `building`); no other browser, no narrow window. w7's
  dashboard got the packages' `build_*` records (start, progress, end, the settlement's
  `build_request`); not looked at.
- **The agent's world API from its own bot** reads the chunks the agent has loaded; when the agent
  walks off, the planner's later captures of the settlement can reach unloaded chunks (refused with
  409, the plot failed). Not seen in the runs, where the agent stayed in the area.
- **Materials**: only what the five chests hold; a draft that names another block hands its package
  back "missing", which nobody can then finish (gathering is another task).

## 7. Changed lines outside my files

This round's own files: `src/build/packageTools.ts`, `planner.ts`, `worldApi.ts`,
`settlementRun.ts`, `packages.itest.ts` and their tests; `src/eval/scenarios/settlement.ts`;
`packs/settlement.md`; the planner's files of w5 (`pipeline/src/settlement_planner/service/`:
`models.py` +25 −5, `orchestrator.py` +150 −20, `responses.py`, `deps.py` +4 −1,
`routers/plans.py` +1 −1, `routers/plots.py` +4) and `tests/test_planner_packages.py`. Left to
this round by the main session for its time: `src/build/agentTools.ts` (+37 −15) and
`src/eval/scenarios/building.ts` (+4 −1: the import and `...SETTLEMENT_SCENARIOS`).

Outside them:

- `src/build/agentTools.test.ts` (+11): the test of the build that ends as failed.
- `src/brain/packs/packs.test.ts` (+4 −2): the pack `settlement` in the list of shipped packs, and
  `bw5-settlement` marking `building` and `settlement`.
- `pipeline/tests/test_planner_ui.py` (+14): the test of the status's colour, swatch, badge and
  Cancel.
- `pipeline/ui/src/app.css` (+17), `components/MapStage.svelte` (+1), `components/PlotRow.svelte`
  (+3), `components/PlotEditor.svelte` (+1 −1): the planner's own view; nothing of
  `ui/src/agents/`, `src/control/` or `Shell.svelte`, where the w7 session works.
- `pipeline/ui/openapi.json`, `ui/src/lib/api-schema.d.ts`: regenerated.

None of the Mac's files (`src/body/**`, `src/eval/setup.ts`, `src/eval/scenarios/index.ts`,
`src/brain/apiReference.ts`, `packs/nether.md`, `packs/obsidian.md`).

## For the merge

- Commits on `claude/rework-w5-planner-55c621` after a53a6f7, not pushed. Outside this round's own
  files only the lines of section 7.
- After merging: `cd pipeline/ui; npm ci; npm run build` for the page, as before.
- The model run again: `npx tsx src/build/settlementRun.ts --server <n>` with the environment's
  `OPENAI_API_KEY` unset (`env -u OPENAI_API_KEY`); it starts and stops `/v1` and the planner
  itself, and writes the planner's account next to the eval's traces.
