# Round site5: an agent's own build taken down

Directly on `main`, in the owner's session of 2026-12-10, after site4. Other sessions worked in the same checkout at the same
time; this round's commit holds only its own hunks.

## 1. The case

site3 closed an agent's own build from its first block on, as a settlement's building is closed: `mc.mine`, `mc.place`,
`mc.collect` and walks keep out of its box, begun or finished, and nothing but `build_structure` changes it. The owner asked:
"why can't a begun house be torn down any more then, on top of that? but a finished house can still be torn down, or what?
a begun one should be able to be torn down too, how can I best build that in". The
answer: neither can be torn down since site3. The proposal: a tool that takes the build down as it was built, by its plan,
and frees its ground at the end; the plans kept beside `sites.json`, since a design lives in the process's memory only. For
the beach house of before (design-2, Dieter's) the plan is lost: there the tool can only lift the lock. The owner: "Yes, with
tearing down".

## 2. The change

- **Plans kept** (`src/build/ownPlans.ts`, new). `BuildTools.start` keeps every own build's structure by owner
  (`build:<bot>`) and place: in the process's memory, and on disk where `src/brain/cli.ts` names the world's directory
  (`builds/<bot>/<name>@<x>_<y>_<z>.schem`, written as a Sponge file with `writeSchematic`, beside `sites.json`). A process
  started anew reads them when first asked. A team's worker process names no directory: its builds' plans are its memory
  only.
- **A work package is no own build.** site3 gave every build that `build_structure` started a box under `build:<bot>`, the
  planner's work packages too (their sites are the plan's already). `LibraryEntry.planned` (set by `packageTools.ts`) now
  keeps them out of the agent's own sites and plans; their sites and undo stay the planner's.
- **`build_take_down`** (`src/build/agentTools.ts`; a strict tool beside `build_stop`, in the building group only). It finds
  the plan by the name the build had and, where two share a name, by the place (x, y, z or all null). The take-down is a
  structure of the build's size (`takeDownStructure`): air in every cell the build set a block, and every other cell
  unseen, so that it is left as it is: the build's air, water, and the ground it was set on or shaped with (dirt, grass,
  sand, gravel, clay, snow, a path, moss). That structure goes through the very job of a build (`run`): the diff gives digs,
  the order digs top down, the hands dig as a player from helper columns and take them down, the supply puts the spoils into
  a chest near when one stands; wait_build, build_status and build_stop work on it as on a build, in words of digging.
  Once nothing of it is left to dig and every cell was seen, its ground site and its box go out of the agent's own sites
  (`keepClear`, so out of the world's `sites.json`), the plan is dropped, and the guard over finished builds forgets its
  cells (`BuiltGuard.forget`: else the guard would put a block of it back the moment the bot dug it after the take-down).
  Stopped or failed, the box stays closed and a call again goes on from what stands.
- **A build of before** (no plan kept): the tool frees its ground and box at once and says to take it down with `mc.mine`,
  block by block. A name that is no build of the agent's: an error naming its builds (plans and boxes) with their places.
- `mc.mine`'s refusal at an own box names the tool (`src/body/api.ts`): "it is changed by build_structure and taken down by
  build_take_down (of the agent that built it) only". Model-facing words, not measured with a model.
- The tool's description says "Only on your owner's word: a building is not a store of blocks." Model-facing.
- Anthropic's strict tools: `build_take_down` brings three union parameters; with the worker's set past 16 it goes
  without `strict`, as `build_stop` did (`anthropicClient.test.ts`: the list and the count of 20).

## 3. Tests

Unit (`src/build/site5.test.ts`, 6): the take-down's cells (planks, glass and stairs to air; dirt, water and air left); a
plan written by owner and place, read back by a process started anew, its file dropped; `build_structure` keeps the plan and
`build_take_down` starts on it, the box closed while it runs and fails; a build of which nothing stands freed at once; a
build of before (design-2's two sites as `sites.json` holds them) freed with the words for `mc.mine`, a wrong name answered
with the agent's builds; a planner's work package keeps no site and no plan of the agent's. Beside them: `site3`, `sites2`,
`agentTools`, `packageTools`, `siteRules`, `anthropicClient`, `townTools` tests, 84 of 84; `guide.test.ts` 5 of 5.

Server, on a test server of its own with `TABLE_KIT_SPEND=off` (19g4's kept table wood, red since merge-build, else the
hut is 3 planks short), `src/build/takeDown5.itest.ts`, 2 of 2:

| Case | What happened |
| --- | --- |
| The hut built whole (73 placed in 35 s), then `mc.mine` at its wall | refused: "is in the building hut an agent built: it is changed by build_structure and taken down by build_take_down (of the agent that built it) only ..." |
| `build_take_down` of the hut, no place named | "taken down in 159 s (74 dug, 0 helper blocks, all taken down); its box and ground are free again"; no cell of it stands, no helper left, `keptBy` empty, the plan gone |
| The hut begun (31 placed in 13 s) and stopped, then taken down by its place | "taken down in 65 s (31 dug ...)": nothing stands, its sites gone |

Beside it: `agentTools.itest.ts` 4 of 4. `packages.itest.ts` 0 of 4, every failure the chain merge-build found (its section
5.4, open point 6; 1 of 4 there): after the packages the planner hands out `acceptance` packages the test does not take ("no
package left over"), and what the first test leaves on the site fails the next three (oak planks on the next plot's ground,
cobblestone under the next deck, the plan's acceptance packages in place of the next plot's). Not run on the tree before
this round; this round only takes the agent's own box off a package's build.

Unit: `npm run typecheck` green; `npm test` 5283 of 5290, the three supervisor tests red as on HEAD.

## 4. Open

- Not run with a model: whether the model reaches for the tool when its owner says "tear the house down" in German, and whether it keeps
  from it otherwise.
- A team's worker process keeps its builds' plans in memory only: after a restart a sub-agent's build in a worker can only be
  freed. Another agent cannot take down an agent's build (the owner is `build:<bot>`).
- What the build set in a cell that was ground before (a floor of planks laid into the grass) is dug and leaves a hole: the
  plan knows what was set, not what stood there.
- Beside the take-down the supply's end puts away everything the build does not need, as after a build.
- A build of before site5 (the beach house) is only freed; its blocks are the model's to dig with `mc.mine`.
