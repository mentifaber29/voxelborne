# Round stone1: the stone pickaxe, axe and sword right after the wooden pickaxe, of stone dug down on dry ground

On main `8994bbcd` (xh2), in the main checkout. Model-facing text only: `src/brain/prompt.ts`, with the budget test
(`src/brain/apiReference.test.ts`) and a test of its own (`src/brain/promptStone1.test.ts`). Scratch, not committed: the trace
reader `stone1_eval.py` and the evals' consoles in the session's scratchpad; the traces under `runs/stone1/`.

In short:

- **The owner's word** (2026-12-12 and 2026-12-13, through the coordinator, translated): right after the wooden pickaxe a stone
  pickaxe, a stone axe and a stone sword, and only then the rest of the wood reserve; their stone dug with `mc.digDown` a few
  blocks where the bot stands, as a staircase on dry ground, never stone seen at or in water; for every task begun without tools,
  not only the dragon's run. Model-facing text in the system prompt, not a body rule (the owner's choice: a first draft as a
  chore of the body, `early_stone`, was written and set aside before any commit). Then, on the round's list of old lines: three cut,
  one kept, the staircase 16 blocks or more from the spawn point, and never a dig down before the wooden pickaxe.
- **Why** (tobyclara2, the 25 whole runs of 2026-12-11, their first 30 minutes):
  - the stone pickaxe came at a median of 10.2 min, the stone sword at 10.0; 9 runs had both within 5 min;
  - no run made a stone axe;
  - before the stone pickaxe the wood carried rose to a median of 96 planks' worth: most runs gathered the whole reserve of 24
    logs first (the prompt's wood line said "at the start");
  - the first stone came of `mc.digDown` in 9 runs, of `mc.collect` in 8, of `mc.mine` in 5 (2 of another call, 1 none):
    `mc.collect("stone")` takes stone in sight, so the bot walked to slopes and lake beds, and 2 runs took their first stone at or
    in water (run 6-2 dug from the sea: round wdig1).
- **The change** (`src/brain/prompt.ts`, the section "Minecraft facts"):
  - two lines after the wood budget, before the wood reserve's line: the three stone tools right after the wooden pickaxe (8
    cobblestone), then the rest of the reserve; their stone of `mc.digDown` a few blocks where the bot stands, 16 blocks or more
    from its spawn point, a staircase on dry ground, back up it after, never stone seen at or in water;
  - the wood line's "at the start" now "after those stone tools";
  - the wood budget 4 logs instead of 3 (section 2);
  - three old lines cut by the owner's decision (section 3).
- **The knob**: `STONE_FIRST=line` gives the prompt of `8994bbcd` byte for byte (checked against that commit's file, solo and
  team), read once at the module's load.
- **Size**: the solo prompt 9,192 tokens (chars / 4; the line 9,179; its bound 9,300 unchanged), the team prompt 9,412 (the line
  9,399): its bound raised from 9,400 to 9,420. The OpenAI request snapshot holds no prompt text and is unchanged.
- **Measured** (section 4; `t3-iron-pickaxe` from nothing, 15 minutes, vanilla perception, the default model): the fix's 3
  runs made all three stone tools, at 1.5, 3.6 and 1.5 min; the line's 2 runs the stone pickaxe at 3.2 and 3.9, a sword in one,
  no axe (tobyclara2: the pickaxe at a median of 10.2 min, no axe in 25 runs). Every first stone of a dig down or beside its pit,
  on dry ground, none at water; no dig before the wooden pickaxe. The reserve after the tools: one run at once, one took it
  before the stone, one not in its 11 minutes.

## 1. The text

The section as the model reads it now (the changed lines marked here, not in the prompt):

```text
- Wood budget: from nothing, 4 logs make the wooden pickaxe and the sticks of the stone tools after it (16 planks: 4 for the table, 3 for the pickaxe, 6 for 12 sticks, 3 spare). Collect all the logs you need in one program before crafting.      [changed]
- Any task begun without tools: right after the wooden pickaxe, a stone pickaxe, a stone axe and a stone sword (8 cobblestone); only then the rest of the wood reserve.      [new]
- Their stone: mc.digDown a few blocks where you stand, 16 blocks or more from your spawn point, a staircase on dry ground (under grass or dirt, stone usually lies a few blocks down), then walk back up it. Never stone seen at or in water.      [new]
- Always carry wood: gather 24 logs of one overworld kind after those stone tools and on each restock, never under 8; the WOOD line says when.      [changed: "at the start"]
- furnace = 8 cobblestone (needs a crafting table); chest = 8 planks.      [changed: the smelt clause cut]
```

The line's text of these:

```text
- Wood budget: a wooden pickaxe from nothing takes 3 logs (12 planks: 4 for the table, 2 for sticks, 3 for the pickaxe, 3 spare). Collect all the logs you need in one program before crafting.
- Always carry wood: gather 24 logs of one overworld kind at the start and on each restock, never under 8; the WOOD line says when.
- furnace = 8 cobblestone (needs a crafting table); chest = 8 planks. mc.smelt("raw_iron", 3) turns raw_iron into iron_ingot.
- Fights go far better with a sword, and underground mobs come in groups: craft a stone sword before going deep, or an iron one later.
- Tools wear out: a stone pickaxe lasts 131 blocks, an iron one 250, and the iron one digs only what a cheaper one cannot: carry a stone pickaxe or two for digging through stone, and make a new pickaxe before one breaks.
```

## 2. The wood budget: 4 logs

The coordinator's question: do 3 logs make the wooden pickaxe and the sticks of all three stone tools? By the recipes alone they
do: 12 planks are the table's 4, the pickaxe's 3 and two crafts of sticks (4 planks, 8 sticks): the wooden pickaxe 2, the stone
pickaxe 2, the axe 2, the sword 1, one stick and one plank left. Two things of the body take more:

- the kept kit (`earlyGear.ts` `sparePickaxePlan`, round 7p) keeps two pickaxes of stone or better: with 3 cobblestone carried and
  no such pickaxe it makes a stone one between programs, and with 11 (3 and a furnace's 8) a spare one, each of 2 sticks. In
  stone1's first run (the first text, section 4) it made both of the first dig's 15 cobblestone, of the 2 sticks the first program
  had left and a third plank's craft; the model's `mc.craft("stone_axe")` then failed "2 stick (have 0)", and its next program
  went for 21 logs before crafting the axe and the sword (found 4; the axe never came in 15 min);
- in the End run a program's craft keeps two pickaxes' wood, 2 planks' worth with a table carried (`woodReserve.ts`
  `cutsPickaxeWood`, 20f2, `isEndRun` only; a conversion such as planks to sticks always passes): with 3 logs the third stone
  tool's craft would take the wood under it and stop.

With 4 logs: 16 planks, the table 4, the pickaxe 3, three crafts of sticks 6 (12 sticks: the wooden pickaxe 2, the stone
pickaxe 2, the body's spare 2, the axe 2, the sword 1, 3 left), 3 planks spare; 4.5 planks' worth after all, over 20f2's floor.

The WOOD line of the observation (`src/brain/woodLine.ts`, 6c) was looked at as the coordinator asked: while the reserve is short
it says to keep 8 logs' worth and to restock "to 24 logs ... before you go deep down or into the Nether, and after a death". It
names no time "at the start"; a staircase a few blocks down is not "deep down". Left as it is: what the runs did with it is in
section 4. Nothing of the body refuses sticks: planks to sticks is a conversion, which 20f's floor lets pass in every task.

Never a dig down before the wooden pickaxe (the owner's word): the order of the lines says so, and the body holds it below
them too: `mc.digDown` with no pickaxe makes one first where it meets stone (9f, `pickaxeFirst.ts`, of the wood carried) or stops
there with `missing_tool`.

## 3. The lines cut (the owner's decision of 2026-12-13)

The candidates went to the coordinator before anything was cut, each with its reason; the owner cut three and kept one:

| Line | Decision | Why it was a candidate |
| --- | --- | --- |
| Tools wear out: a stone pickaxe lasts 131 blocks ... make a new pickaxe before one breaks. | cut | the body keeps two pickaxes of stone or better and makes the spare between programs (7p `sparePickaxePlan`), and digs with the cheaper one where it harvests (`tools.ts` `PRECIOUS_RANK`) |
| Fights go far better with a sword ... craft a stone sword before going deep, or an iron one later. | cut | the stone sword now comes right after the wooden pickaxe; the body makes the iron sword (7a), a sword when bare at night, and one beside an axe (16i) |
| `mc.smelt("raw_iron", 3)` turns raw_iron into iron_ingot. | cut | `mc.smelt`'s own API line says it; the cook watcher smelts the raw iron the iron budget wants (`cook.ts`, 7p) |
| Stone drops cobblestone only when mined with a pickaxe; the ores' tiers. | kept | the body makes a pickaxe before a dig that needs one (9f) and refuses a block the tools cannot harvest, but the tiers help the model plan |

## 4. Measured: 6 short evals with the default model

The owner's go of 2026-12-13: 4 to 6 short runs from nothing, the agent's default model (`gpt-6-luna`), no whole runs.
`t3-iron-pickaxe` ("Obtain an iron pickaxe. You start with an empty inventory.", a fresh spot in the forest of the tests'
world, set down by command), with `--perception vanilla` as tobyclara2 had and `EVAL_MAX_SECONDS=900`, one test server at a time
made by the eval. Its spot differs from a whole run's (a forest, the world spawn far off), so two runs on the line too. The
traces: `runs/stone1/first-look` (the first text, 3 logs, before the owner's cuts: run 1 whole, run 2 stopped after 69 s when
the coordinator's message came), `runs/stone1/fix` (the text of this record), `runs/stone1/line` (`STONE_FIRST=line`; each
trace's `brain_start` holds the system prompt, checked for both arms). About 110 model calls in all, a few cents.

Minutes from the run's start to the first of each in the inventory (the trace's `state` records):

| Arm | Run | Wooden pickaxe | Stone pickaxe | Stone sword | Stone axe | Wood before the stone pickaxe (planks' worth, most) | Iron pickaxe |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fix | 1 | 0.7 | 1.4 | 1.5 | 1.5 | 24 | 11.2 |
| fix | 2 | 0.5 | 3.5 | 3.6 | 3.6 | 103 | 14.0 |
| fix | 3 | 0.7 | 1.4 | 1.5 | 1.5 | 20 | none in 15 |
| first text | 1 | 0.6 | 1.4 | 2.1 | none in 15 | 20 | none in 15 |
| line | 1 | 2.7 | 3.2 | none in 12.2 | none | 90 | 12.2 |
| line | 2 | 2.7 | 3.9 | 4.1 | none in 15 | 111 | none in 15 |
| tobyclara2, 25 whole runs (median) | | 2.4 | 10.2 | 10.0 | none in 30 | 96 | |

- **The stone tools**: on the fix all three in every run, within 1.5 min in two and 3.6 in the third. On the line the stone
  pickaxe at 3.2 and 3.9 (the body's kept kit made it and a spare, as on the fix), a sword in one run, no axe; in tobyclara2 no axe in 25 runs. The first
  text, with 3 logs, left the axe short of sticks (section 2), and the model went for logs.
- **How the stone was got**: every first stone of the six came of a dig down or of stone in sight beside the pit it left, on dry
  ground: no program that gained stone had water within 3 blocks or the bot in water (the observation in its result). The fix's
  first digs: run 3 `mc.digDown` 8 blocks down, 8 cobblestone; runs 1 and 2 dug to a y 5 under their feet, which was earth (run 2:
  1 stone), and then took 9 and 16 stone with `mc.collect("stone")` within 24 and 32 blocks. The line's both of `mc.digDown` too:
  in `t3`'s forest stone lies close, where tobyclara2's worlds had their first stone of a dig in only 9 of 25 runs.
- **Where**: the fix's digs began some 20 to 30 blocks from the spot the bot started at (the eval's spawn point is the world
  spawn, far off; the model takes "where you started"); the line's first dig in run 1 began 8 blocks off.
- **Never before the wooden pickaxe**: no dig of the six runs came before it. Two fix programs that named both crafted first and
  failed at the wooden pickaxe's craft (no sticks), before their dig's line; the next program crafted, then dug.
- **The wood reserve after**: on the fix run 3 took 31 logs right after the stone tools (at 2.8 min); run 2 took its 24 logs
  between the wooden pickaxe and the stone, against the new order (its plan: "Craft stone tools and gather reserve wood"); run 1
  never took them in its 11 minutes (food, then iron; 9 planks' worth at its end, the WOOD line short all along). The line's two
  took 22 and 24 logs before the wooden pickaxe, as the line's "at the start" said.
- Not the measure, said for completeness: the iron pickaxe in 15 minutes, fix 2 of 3, line 1 of 2.

## 5. Not tested, open points

- No whole run and no run of another scenario: the dragon's run (a fresh world, the world spawn as the spawn point, the
  personality) was not run, so the 16 blocks from a real spawn point and the End run's craft floor (section 2) were not seen in a
  run.
- **"A few blocks"** was read as 5 in two of the three fix runs: the dig reached its y in earth and the stone came of
  `mc.collect` beside the pit. Dry and close, so within the owner's rule, but not the staircase the line asks for. Saying a
  depth ("until stone, some 10 blocks down") would be one more change of the text and one more run: left to the owner.
- **The smelt clause cut**: both fix runs that smelted (1 and 2) first called `mc.smelt("iron_ingot", 3)`, refused
  `missing_item` ("need 3 iron_ingot to smelt, have 0"), and then `mc.smelt("raw_iron", 3)`: one model call and 36 and 66 s.
  With the clause it happened too: 22 of 49 older runs that smelted iron or gold (tobyclara2 and the `t3` runs of 2026-11) made
  such a call at least once (36 such calls, 107 right ones). Two runs say nothing of whether the cut made it more frequent; the
  error's words could name the raw item (a body change, not made here).
- The WOOD line (`woodLine.ts`) is as before; one fix run took its whole reserve before the stone tools and one took none in
  11 minutes. Three runs are few.
- Six runs in one world (the tests' seed) and one model; the runs' spots were drawn at random.

## 6. Tests

- `src/brain/promptStone1.test.ts` (new, 3 tests): the lines' order (wood budget, the stone tools, their stone, the reserve) in
  the solo and the team prompt, the 16 blocks and the water in the stone line, the three cut lines gone (there with
  `STONE_FIRST=line`), the line kept by the owner there, and the wood budget's numbers adding up with the body's spare pickaxe.
- `src/brain/apiReference.test.ts`: the team bound 9,420. `src/brain/packs/packs.test.ts`: its list of lines that stay in the
  prompt (5o) without the two the owner cut, with them on the line.
- Both arms pass these (`STONE_FIRST=line` too); the line's prompt equals `8994bbcd`'s byte for byte (a scratch comparison of
  the two modules, solo and team). `npm run typecheck` clean. `npm test` on the round's state: 5,768 tests, 7 failing before the
  packs test's list was mended: that one (mended), the 3 supervisor tests with Windows paths and 19f5 (known), and drw1 and the
  bows2 guard, which xh1 and xh2 broke and round xh2b mends.
