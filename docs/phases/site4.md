# Round site4: a tree's log or a building's

Directly on `main`, in the owner's session of 2026-12-10, after site3. Other sessions worked in the same checkout at the same
time; this round's commit holds only its own hunks.

## 1. The case

Dieter (`npm run agent`, a survival task) took 27 logs out of the beach village's houses with `mc.collect('*_log', 24)`
(site2). site2 and site3 keep what an agent built: a settlement's buildings and an agent's own builds. A house a player built
himself is known to no code. The owner: "how do I handle it then, so that he doesn't destroy houses I built myself either?
maybe a detection after all on e.g. planks or stairs and such, and then not prefer them (but not simply lock them completely
either? if wood is needed e.g. in a mineshaft, wreck or village, that should work)"; and on the proposal: "yes, do it like
that, but make sure that the tree detection doesn't have unwanted side effects, like him not being able to mine wood from
the trees in the nether any more".

## 2. The rule (`src/body/treeLog.ts`)

A log is a tree's when its trunk ends in a crown as the world grew it: leaves with `persistent=false` (every leaf a hand sets
is `persistent=true`), a Nether fungus's wart blocks and shroomlights, a huge mushroom's caps. It is a building's when it has
no such crown and a block a hand makes stands beside its logs (`BY_HAND`: planks and what is made of them, glass, a light, a
ladder, a chest, wool, a bed, a carpet that is no moss; not a block the bot set itself, `placed.ts`). With neither it is taken
as before: a stump, a fallen log, a test's column of logs on stone, a tree of leaves a hand set. A stripped log never grows: a
building's.

What is read: the log's column through logs of its kind (`trunkColumn`, a walk's gaps included), then from its top through the
logs of its kind that touch it upwards and sideways (an acacia's or cherry's bend, a big oak's branch, a 2x2 trunk past a
creaking heart, a house's beams), at most 64. One collect keeps the answers per log.

The first draft called every log without a crown a building's. The server tests build their trees with leaves a hand set
(`persistent=true`, so that they do not rot) or as bare columns, and a stump or a fallen log would have been lost: the second
condition (something made by a hand beside it) came in before anything ran.

Three uses, each with a knob (`treeLogKnobs`):

- `collect`: `mc.collect` (and every skill that collects logs through it, `gatherFood`'s among them) leaves a building's logs
  out inside its search, so that the 64 nearest are trees'; its not_found says how many it left, the nearest, and that a
  player's house stays standing while a wreck's or a ruin's log is taken with `mc.mine` at its place. New model-facing words,
  not measured with a model.
- `fell`: w15's felling of the rest of a trunk follows a tree's log only: `mc.mine` of a house's post takes that log, not the
  post with its beam.
- `walk` (`walkOn.ts` `walkRoundBuiltWood`): a walk's plan digs a building's wood (planks, wooden stairs, slabs, fences,
  doors, trapdoors, stripped logs, bark blocks, wool, a bed, a bookshelf, a crafting table, a log that lies) at 20 blocks'
  worth a dig: a house is walked round or entered by its door, a mineshaft's planks are dug when nothing else leads on. What
  the bot set itself costs nothing more. The first try put the cost on `exclusionAreasBreak`, as `breakNoGlass` does, and
  the server test showed no change: mineflayer-pathfinder adds that rule's weight only where a block is replaced for a
  placement and else reads it as a ban at 100 or more (`safeToBreak`; glass's 100 is a ban). The cost now goes through
  `exclusionAreasStep`, which the plugin adds for every cell the body passes (`safeOrBreak`, the moves), and only for a cell
  that is not passable as it stands: an open door, a gate (doorWalk.ts makes a door a hand opens passable) and the floor
  walked on cost nothing.

## 3. The Nether and other trees

Unit tests (`src/body/treeLog.test.ts`, 10): an oak; a crimson and a warped fungus by their wart blocks, one by a shroomlight
alone; a huge mushroom; an acacia's bend; a pale oak 2x2 cut by a creaking heart; a mangrove on its roots; a jungle giant of 30;
a cherry; an azalea; a house's posts and beams; a village's post by its glass pane, by a wall torch; a stump with and without
the bot's own crafting table; a fallen log under moss; a garden fence at a tree; the walk's list (no stone, no Nether brick, no
moss carpet, no upright log or stem).

## 4. Server

`src/body/treeLog4.itest.ts` on a test server of its own, 8 of 8:

| Case | Knob on | Knob off |
| --- | --- | --- |
| A tree and a house of two posts with planks: `mc.collect("oak_log", 3)`, then 4 more | the tree felled, the 6 posts stand; then not_found, "6 logs left out as a building's ... (the nearest at ...)" | 3 of 6 posts taken |
| A crimson and a warped fungus (wart blocks): `mc.collect` of 2 stems each | both taken | |
| A walk behind a wall of planks 13 wide (way round near) | round, 39 of 39 stand | round, 39 of 39 |
| The same, 23 wide (way round far) | round, 69 of 69 stand | dug through, 67 of 69 (twice) |
| A wall over the arena's whole width | dug through, 73 of 75: a cost, not a ban | |

The first server run failed both house and wall cases for a mistake of the test (`h.fill` names `minecraft:` itself: no planks
were set); the house of bare posts was then taken, as the rule says for logs with nothing made by a hand at them.

`src/body/fellTree.itest.ts` (w15, fell1), the felling through `mc.collect` and `mc.mine`: 8 of 8 with the change.

Beside them, for the walk's cost, on a test server: `builtGuard.itest.ts` 4/0 (the glass wall's two planks are still dug: the
only way), `doorWalk.itest.ts` and `doorOnDoor21e2.itest.ts` all green (doors and gates walked through, nothing dug),
`siteTidy.itest.ts` 2/0, `stronghold23b.itest.ts` 1/0, `src/build/doorAndPit.itest.ts` 3/0, `src/build/build.itest.ts` 11/2:
the two reds are 19g4's kept table wood, red since merge-build (`docs/phases/merge-build.md`).

Unit: `npm run typecheck` green; `npm test` 5263 of 5274 with 7 red while a server test ran beside it: the three supervisor
tests and 10z's timing (red on HEAD too, site2), and three walk tests (13b, 13f, 19f5) that are green alone (54 of 54 with the
site tests).

## 5. Open

- A house whose beam a tree's own leaves touch counts as a tree, and a cabin of logs alone with nothing made by a hand at its
  logs: as before site4.
- `mc.findBlocks('*_log')` still lists a building's logs, and a program that mines them one by one with `mc.mine` takes them:
  the deliberate way, by design, and also a model's loop.
- A house of stone, earth or sand is not told by any of this.
- Tearing an agent's own build down: refused since site3; the owner asked how a begun one could be torn down. Proposal with the
  owner.
