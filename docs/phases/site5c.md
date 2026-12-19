# Round site5c: Toby's wall: the supply keeps the bot's wood, a take-down puts away what it dug, an own wall is routed

Directly on `main`, in the owner's session of 2026-12-11, after site5 and site5b. Other sessions worked in the same checkout at
the same time; this round's commit holds only its own hunks.

## 1. The case

The owner's test of site5 in the game (`npm run up`, pool server 1, bot Toby, `BRAIN_BUILD=on`; trace
`runs/2026-12-11_agent_Toby.jsonl`):

- "Build the structure "wall" here." (437 s, 13 model calls): 27 cobblestone gathered, the wall built at (153, 64, 88) in 26 s,
  its plan kept (`builds/build_Toby/wall@153_64_88.schem`), its ground and box in `sites.json`. The supply put away 20 birch
  logs, 7 planks, 11 saplings, 3 doors and the crafting table into a chest near (`supply_stored`, t 378 s).
- "Tear the wall you built down again." (said in German; 343 s, 11 calls): the router gave it no group ("a bare wall is that kind of
  small structure", the building group's `not` names "a wall against lava"); the tools were there all the same, since
  `BRAIN_BUILD=on` gives them to every task. Toby went for the wall, was cut by the body's wood rule (`leg_logs`: 0 logs'
  worth carried, 4 wanted always once a stone pickaxe was made; the take-down task was no building task, so 20f4's exception
  did not hold) and felled birches for 116 s, then called `build_take_down` himself: 27 dug, ground and box freed, the plan
  dropped. Its end put away into a chest about 30 blocks off: 26 birch logs, 2 planks, 3 doors, 3 saplings, the crafting
  table and the 27 cobblestone.

The owner, on both: "Yes, both".

## 2. The change

- **The supply keeps the bot's wood** (`src/build/supply.ts` `spoils`, `supplyKnobs.keepWood`). Beside the build's bill and the
  kit (tools, food, buckets, torches, 64 dirt): one crafting table, and wood up to the body's `LEG_LOGS` (4) logs' worth, logs
  first (the largest stack first), then planks by 4, as `legLogs.ts` `logsWorth` counts. So the wood rule does not send the
  bot to the trees for what the build just put away. Before and after every build, a package's too.
- **A take-down puts away what it dug** (`src/build/agentTools.ts`): the job keeps what the bot carried when it began, and
  every put-away of the take-down (while it digs with little room, and at its end) is capped at what the bot carries beyond
  that (`Supply.storeSpoils`'s new `only`): the take-down's blocks, not the bot's own things.
- **An own wall is routed** (`src/brain/router.ts`): the building group's `when` now says "to tear down a building or other
  structure the agent built itself, a wall of its own too". `src/build/goals.ts`: a verb of taking down with a wall, a
  structure or a "Bauwerk" as object is a building task (a wall built stays none: "Build a wall of cobblestone to block the
  lava"). Labelled: Toby's own sentence and "Tear down the wall you built." for the group, "Dig through this wall to get out of
  the cave." without it.

## 3. Tests

Unit: `src/build/supply5c.test.ts` (4: the wood and the table kept, the bill and the kit as before; planks making up fewer
than four logs, a second table put away; a take-down's cap; the knob off), `goals.test.ts` with the two walls, `site5.test.ts`,
`supply.test.ts`: green. `npm run typecheck` green; `npm test` 5286 of 5295 while a server test ran beside it: the three
supervisor tests (red on HEAD) and 10z's and 19f5's timing, both green alone (12 of 12).

Router series (`npx tsx --test src/brain/router.series.ts`, `openai:gpt-6-luna`, 236 tasks), three runs: 236 of 236 each time.

Server, on a test server of its own with `TABLE_KIT_SPEND=off` (19g4's kept table wood), 11 of 11: `takeDown5.itest.ts` 2 of
2 (the hut taken down, 74 dug; the begun hut, 31), `supply.itest.ts` 5 of 5 (2,560 cobblestone built with the inventory full
of dirt and gravel, the spoils put away in rounds; the named store; BUILD_SUPPLY=given twice; the long dig with little room,
nothing dropped), `agentTools.itest.ts` 4 of 4. The take-down's cap was met by no chest on the test site: it is the unit
tests'.

In the game again with this round's code (the owner's "Yes, test again"; `npm run up`, the same world, Toby; trace
`runs/2026-12-11_agent_Toby.jsonl`):

- "Build the structure "wall" here." (253 s, 15 model calls): routed to the building group; built at (143, 66, 118) on a
  slope, 24 of 27 in the first build (three top cells with stone round them: "no spot to stand on"), the model cleared the
  ground and called `build_structure` again, 3 placed in 2 s. Nothing put away.
- The same task in German (79 s, 8 calls; the first test's 343 s and 11 calls): routed to the
  building group ("dismantling its own structure is explicitly covered by the building tools"), so a building task: no
  `leg_logs` take. `build_take_down` at once, 27 dug in 67 s, `build:Toby` out of `sites.json`, the plan file gone. Nothing
  put away: the only chest near (152, 72, 108), where the first test's take-down had put the bot's wood, could not be reached
  ("no progress for 12 s", earlier in the run). The 27 cobblestone stayed in the inventory.

So the router and the wood rule's exception were seen in the game; the supply's keep and the take-down's cap were not (Toby
carried no wood after the first test, and no chest was reached).

## 4. Open

- In the game the supply's keep and the take-down's cap were not met (no wood carried, no chest reached): the unit tests'.
- Toby's 26 birch logs and crafting table of the first test lie in the chest at (152, 72, 108), which his walks did not reach.
- The supply keeps 4 logs' worth of wood and a table whatever the task: a few slots (logs, planks, the table) fewer for a
  build's blocks; what is beyond that is put away when room is needed, as before.
- A take-down counts as dug whatever the bot carries beyond what it had at its start: an item picked up on the way that no
  dug block gave is put away with the rest.
