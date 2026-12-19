# Round w5c (Windows): a package holds only the cells the planner changes

The owner, after run 4 of `bw5-settlement` (the main session's [w2b](w2b.md), section 6):
"why isn't just a single house to be built saved each time, or rather with the nearer surroundings
that were adjusted? because why does the agent want to fill caves where nothing at all is supposed
to be built?" Branch `claude/rework-w5-planner-55c621`, fast-forwarded to `rework/windows-parallel`
at b551c9f (w5b, w7b and w2b merged), clean at the start.

## 1. Checked first

- **What run 4's building package was** (its planner data, read only:
  `runs/2026-11-18_settlement-run_s7/planner/` in the main checkout): cottage-one's
  building package was its build's whole apply box, 38 by 74 by 39 = 109,668 cells from y 45 to
  118, and of them the planner changed 317 (the package's `to_do`). Where the package wanted stone
  at y 56 to 61 (1,116 to 1,186 cells a layer), the capture it was made from had stone in every
  one of them: the planner filled no cave. The air there came later (the bot's way back to the
  chests, w2b), and the agent's diff, which reads the whole box against the world, made it work.
- **What leaves a cell alone on the agent's side**: `diffStructure` passes over a cell whose target
  is `mcagent:unseen` (`src/build/blockState.ts`'s `UNSEEN`), as w1 made it for cells a capture did
  not see. The bill, the success condition and the lists of the package tools all go through the
  diff or skip it.
- **Where a package is made**: only `_hand_out` in the orchestrator (foundation, building, road,
  bridge, undo), with the target and the world it was made from (`before`), already compared there
  for `to_do`. The build row keeps the whole box (`apply_box`, `snapshot_key`, `result_key`): the
  history every undo merges reads those, not the package.

## 2. What was built

**The planner masks, not the agent.** The planner knows what it changes; the agent would have to
keep the capture a package was made from. And a package cut to its changes is small everywhere it
goes: the download, the agent's diff of each look, the pathfinder's closed box, the waiting in
`_world_clear` (a capture now waits only for packages whose changed cells overlap it, no longer for
a neighbour's halo), and the planner's own numbers.

- `orchestrator._changed_only(before, target, box)`: the cells where the target differs from the
  world the package is made from; the package's box is the smallest box holding all of them, and
  every other cell in it is `mcagent:unseen` (`LEAVE_AS_IS`). No margin: an unchanged cell needs no
  work, a block's support is read from the world as it stands, and connections and stair shapes
  are the game's. `_hand_out` uses it for every kind, the undo included (only the cells to put
  back). The build row keeps the whole target and the whole box, so history and admin mode are as
  they were; admin mode does not come here at all.
- The package's `box`, `size` and `toDo` in `/api/packages`, its line on the plot's status detail
  ("(n cells to do)") and the build row's detail are now the changed cells.
- The agent's side needed no change for the masking itself: the diff, the bill, `work_packages`'s
  "to do" and "you lack", and the settlement's success condition (`settlementBuiltKey`) skip
  `unseen` cells. The success condition checks only the cells the agent had to place (w5b).
- The server test's own reckoning of a settlement (`wanted`) skips them too.

**After run 5: the plants round a plot are no work** (finding 5). The terraform clears plants and
trees in a ring round each plot (`compose_terraform`'s cleanup halo), a cosmetic step admin mode
does with the same single write as everything else. For agents, every stalk of seagrass on a
lake's bed in that ring is a dive. `_changed_only` takes the plot's draft box (`keep`, for
foundation and building packages) and leaves out a plant or tree block the target clears (to air,
cave air, or the water it stood in) when it stands outside the plot's columns and the cell under
it stays. So everything on the plot is still cleared, the earthwork round it is still done, and a
tree on ground the earthwork cuts away still goes with that ground instead of being left floating.
Roads, bridges and undos keep every change, as before.

## 3. Findings

1. **Run 4's caves were the agents', not the planner's** (section 1): the capture had stone where
   the package wanted stone. Masked, the 317 changed cells are the package, and a tunnel or a cave
   beside them is nothing to build. The bot's walk that dug it is the hands' (w2b's fix, merged
   before the run).
2. **Small packages wait less.** `_world_clear` compares a capture's box with the boxes of the
   packages still out; those are now the changed cells' boxes, no longer the halos. In the server
   test the settlement took 176 s (w5b's final code: 273 s); the hands' w2b fixes are in the same
   run, so the share of each is not measured.
3. **The guard over what stands is smaller** (w5, finding 1): it closes the boxes of built packages
   to the pathfinder's digging, and those boxes are now the changed cells' (the house and its
   foundation's changes), no longer the whole halo round it.
4. **An undo is only its cells**: in the server test the house's undo package was its 80 cells,
   with the box of the building's package; the ground round it as before.
5. **The plant cleanup round the plot sent the bot into the lake** (run 5; the owner: "the bot kept
   moving down in the water where actually nothing is supposed to be built ... and then dug tunnels
   down into the ground?"). cottage-one's foundation package wanted nothing filled
   below y 63. Its 17 cells at y 54 to 62 were seagrass on the lake's bed to clear: 16 to water,
   one tall seagrass at (-1296, 55, -13035) to air. All of them were off the plot, in the
   terraform's cleanup ring. The first take's report on that one: "the tall_seagrass ... is seen
   only through the dirt at (-1295, 60, -13030), which holds water back". The second take began
   with the bot on the bed at y 56: "tunnel toward (-1295.5, 56, -13034.5): no path ... and no swim
   either". That tunnel toward a stalk of seagrass is the digging the owner saw. By the survey,
   about 65 of the package's 303 cells were such clearing off the plot (17 in the lake, the rest
   grass and plants on the slope). Fixed: they are no longer work for agents (section 2, after
   run 5).
6. **The fill at the waterline is out of the hands' reach** (run 5). Where the cottage's transition
   meets the lake, the terraform fills dirt and grass at y 63 to 65 on ground at the water's level.
   After the first take (158 placed, 66 dug in 492 s) 68 places were left, and the second take
   placed none in 68 s. The reports name "no spot to stand on" and "no way had a block to click
   against": the places to stand round those cells are water or the steep fill itself. The plant
   fix does not change this. Two ways, neither taken here: the hands placing from the water (the
   main session's `src/body/buildHands.ts`), or the planner keeping a plot's earthwork away from
   water when agents build (its solver's `water_pull`, or a margin to the shore in agents mode). A
   decision for the owner. Since part 3 (section 8) the hands place from the water.
7. **A build does not stop for an attacker** (run 6, 4,363 s). A skeleton shot the bot while the
   hands dug cottage-one's footing, by day (the harness keeps it day; a skeleton under trees does
   not burn). Health went from 16.6 to 2 in 20 s, and the bot died with the house's blocks. No reflex
   interrupted the build, where a program is stopped by the defend reflex (seen four times on the
   model's walks in the same run). The reflexes during a build are the main session's
   (`src/body/**`, `execute.ts`).
8. **A layer is laid over cells left for lack of their block** (run 6, cottage-one). With no
   cobblestone after the death, the first take laid the spruce floor at y 66 over the cobblestone
   layer at y 65 it could not place. The second and third takes then had "no spot to stand on" for
   those 53 cells: every face was the floor, a wall or the ground. The third take's walk tunnelled
   under the house to reach them from below (13 dug, 11 put back) and placed none. A way out, in the
   main session's executor: a cell whose lower neighbour in the target is left for lack of blocks
   waits for it, or the package is handed back lacking before the layer above closes it in.
9. **Roofs take most of a house's time** (run 6). cottage-two's roof ran at about 4 cells a minute.
   Each ceiling plank went on a dirt helper placed under it and dug again: 166 helpers for
   cottage-two, 72 for cottage-three, 184 for cottage-one. In cottage-one's last 5 minutes, 33 of 51
   clicks were helpers. The support helpers are w2b's (the main session's).
10. **The model's own walks and mining are nobody's record** (run 6). Its mine for cobblestone (5 to
    7 under the ground beside cottage-one), its walk back up through the house's corner, and a cell
    the first take had put back were dug outside a build. The put-back does not see them
    (section 8.5).
11. **The chests do not hold three of Luna's cottages in oak** (run 6). cottage-one lacked 63 planks,
    and the model gathered them, two near-drownings and a poisoning on the way. Separately, the bot
    carried up to 506 dirt (dug ground and the helpers'), with 4 free slots left at one point.

## 4. Tests

**Planner** (`pipeline/tests/test_planner_packages.py`, 12 tests, 3 new):

- a package holds only the cells the planner changes: inside the build's box and at least four
  times smaller; every cell it names differs from the world it was made from, and their count is
  its `toDo` and the plot's "(n cells to do)"; a cave dug under the house meanwhile, inside the
  build's box, is not filled, and the plot is applied; the build row still has the whole box;
- the undo test: its package names only the cells to put back (their count its `toDo`, equal to
  the building's), every one the world before the build;
- the fake world of these tests leaves `mcagent:unseen` cells alone, as the agent's diff does;
- after run 5, the plants round a plot: a poppy beside the plot is in neither the foundation's nor
  the building's package and still stands at the end, and the one on the plot is cleared by the
  foundation;
- after run 5, the rule itself (`_changed_only` with a plot): a tree on the plot goes, and so does a
  tree on ground the earthwork cuts away (the cut, both logs and the leaf); a tree and a poppy
  beside the plot on ground that stays are left as is; without a plot (roads, undos) every change
  is work.

**Agent, unit** (`packageTools.test.ts`, 1 new): a package with a row to leave as is over stone is
"to do: place 3", with no dig of the stone and nothing lacking for it.

**Server** (`src/build/packages.itest.ts`, server 5, the final code):

| test | result |
| --- | --- |
| the two houses and the road | ✔ 176 s: foundation of west 16 s, building of east 54 s, building of west 55 s, road 48 s; 188 clicks, 36 reports, health never below 20 |
| a house built, a hole of 18 cells dug by command under it at y 146 and 147 (inside the build's box, four blocks of ground) right after its package was taken, then undone | ✔ 265 s: foundation 15 s, building 53 s (its package 5x4x5, 80 cells; the build's box 4,050), undo 195 s; the hole not filled and "built" not held up by it; the ground as before |

At the end:

- `npm test`: 589 tests, 587 passed, 2 skipped (w1's contract tests). `npm run typecheck`: clean.
- `pytest` in `pipeline/`: 517 passed, 1 failed (the road test w0 left for the owner, unchanged).
  After run 5 and the plant rule, with e17242a merged: 521 passed, the same 1 failed. The agent's
  side did not change after run 5.

## 5. The model run

**Expectations, written before the run.** `bw5-settlement` through `settlementRun.ts`, server 5,
the main session's gathering fix merged first; every model gpt-6-luna (the agent, the composer and
the drafter, `pipeline/.env`), `/v1` and the planner from this repository's `pipeline/`.

- The model's part as in w5b's run 3: its own description with the chests' blocks, then the
  packages in the planner's order, taking each one's lack from the chests.
- **Every package small**: a building package of a few hundred cells in a box round the house,
  not its whole halo; a foundation package its cuts, fills and cleared plants. A tunnel or cave
  under a house is no work. Each package in one or two takes (w2b's hands).
- Two or three houses and one or two road pieces: 5 to 8 packages, 20 to 40 minutes, 25 to 50
  model calls, 1 to 2.5 million input tokens, nearly all cached.
- Risks: Luna as composer and drafter may make larger buildings, or name a block the chests do not
  hold although the prompt lists them (the package comes back "missing"); the inventory full of
  dug ground; a foundation's clearing of plants over a wide ring still takes minutes; the model
  going gathering if a package cannot be finished.

Added before the run, once w2b's second part was merged (e17242a: every block the bot placed set
to its exact state at a build's end with `setblock strict`, a low roof's cap and ridge no longer
bare stairs, drops picked up without digging):

- The build reports say "n set to their exact state": expected for every house, a few dozen
  (stairs, doors, logs, panes), and none needed twice.
- No roof cap of bare stairs: no stairs without states in the packages' targets.
- The bot never underground: its sampled positions never more than a block below the surveyed
  ground, and no tunnel under a house.

### Run 5: stopped after 710 s, stuck in a lake

Server 5, started at the owner's word although the machine was busy (60 to 96 % load: "half doesn't
have to be free, I have enough resources, start now"), so the run does not
count by the load rule. A plains start at (-1311, 77, -13025) by a lake (tropical fish, over 4,000
water blocks round the site). Every model gpt-6-luna.

- 45 s: `plan_settlement` in the model's words, "Three small cozy cottages in a simple rustic style,
  using oak planks, spruce logs, cobblestone and glass panes, with a gravel road connecting the
  houses through the middle.", with all 51 kinds of the chests as `blocks`; 30.6 s for the survey
  and the composer (2,984 input and 1,179 output tokens): three cottages of 8x7x9 and one road
  piece. cottage-one's plane at y 75, on the slope above the lake.
- **The masking held**: cottage-one's foundation package was 20 by 24 by 19 (9,120 cells) with 303
  changed cells, where its build's box is 42 by 82 by 43 (148,092 cells): 24 cut, 208 fill, 87 plants
  and tree blocks.
- First take, 492 s over two passes: 158 placed (the fills on the slope), 66 dug. It was handed back
  with 68 places and one dig left, lacking dirt; the model took 45 from the chests and took the
  package again.
- **Second take: nothing placed in 68 s.** The dig left was a tall seagrass on the lake's bed off
  the plot (finding 5). The places left were the fill at the waterline, y 63 to 65, which had no
  spot to stand on (finding 6). The bot went into the lake for the seagrass, sank to the bed
  (y 56), tried to tunnel toward it, and the breath reflex took it up again, over and over. The
  owner watched it: "he's standing in the water and is stuck there ... sinks into the water, goes back
  up, and that the whole time as a loop". The package came back, and the model was about to take it
  again. Stopped at 710 s.
- 23 model calls; 491,528 input tokens (461,460 cached), 3,245 output. The drafter (luna) drew
  cottage-one: 477 input, 1,944 output. Tools: run_program 8, wait_build 4, update_plan 2,
  work_packages 2, take_package 2, observe 2, recall 1, plan_settlement 1. No death.

The three points asked for:

- **"n set to their exact state"**: none. No build came to its end with blocks of states (the
  foundation has none, and no house package was handed out).
- **Bare stairs in a roof cap**: none in this run's draft (cottage-one, 42 by 82 by 43: 18 stairs,
  every one with its state). The 54 bare spruce stairs in the `/v1` store are run 4's (before
  the roof fix).
- **Underground**: no tunnel. Of 139 sampled positions, 7 had the feet below the surveyed ground,
  all at the lake's edge north of cottage-one between 664 and 709 s, while the bot sank to the
  bed (on stone at y 54 where the survey had the bed at 57, and once at y 61 under a column the
  survey had at 70, an overhang of the shore or a cut of the first take; not settled). The
  "tunnel" in the second take's report was the pathfinder's way toward the seagrass on the bed
  (finding 5), refused with no path.

Against the expectations: the masking held. The run failed for two reasons the risks did not name.
The cleanup ring's seagrass on a lake's bed was in the package (finding 5, fixed after the run),
and the fill at the waterline had no spot to stand on (finding 6, open).

### Run 6: expectations, written before the run

At the owner's word after part 3 ("Yes, start the run"). The same setup as run 5: `bw5-settlement`
through `settlementRun.ts`, server 5, this branch at f79da19 (parts 1 to 3), every model gpt-6-luna
(`pipeline/.env` of the main checkout and the agent's `.env`). The machine at 20 % load before the
start. The eval's budget: 7,200 s and 300 model calls. The start is a random plains place, so the
lake of run 5 is not likely to come again.

- As in run 5: the model's description with the chests' blocks, then the packages in the planner's
  order; each package its changed cells only (a few hundred).
- **No plant off a plot's columns** in a foundation's or a building's package (part 2).
- **Where a package has water**: the bot works from spots in the water or on its shore, goes there
  by swimming (no tunnel), takes air before a click with its eyes in water, and does not sink and
  rise in a loop. A seagrass or a fill in water is done, not handed back.
- **Each build's report has the put-back line**: "Dug on the way and put back: n; m not put back",
  n small (none to a few dozen) and m none, or each one said with its reason.
- From run 5's expectations, still open: "n set to their exact state" for every house (a few
  dozen); no roof cap of bare stairs; the bot never more than a block below the surveyed ground
  except in water, and no tunnel under a house.
- Two or three houses and one or two road pieces: 5 to 8 packages, 30 to 60 minutes (the put-back
  step adds a little to each), 25 to 60 model calls, 1 to 3 million input tokens, nearly all
  cached.
- Risks: a bank a block above water (no exit for the swim planner, section 8.5); the put-back
  without a block for a cell; the inventory full of dug ground; Luna's buildings larger than asked;
  the model gathering when a package cannot be finished.
- I stop the run if nothing is placed for 10 minutes, or if the same package comes back a third
  time with the same cells left.

### Run 6: two of three houses, stopped at 6,600 s

Server 5, started on 2026-11-19, stopped by me (6,600 s): cottage-one's package had
come back a third time with the same 54 cells left. A plains start by acacias, with water west and
south-east of the site; the chests at x 6311, the settlement's ground from (6318, 18436). Every
model gpt-6-luna.

- 29 s: `plan_settlement`, "Three small cozy cottages with cobblestone foundations, oak-plank walls
  and roofs, glass-pane windows, oak doors and lanterns, arranged along one gravel road", in
  15.5 s (composer 2,979 input, 1,263 output tokens): three cottages of 8x7x9 and two road pieces.
- The packages, in the planner's order (each its changed cells only):

| package | to do | result | time |
|---|---|---|---|
| foundation of cottage-one | dig 158 (an acacia on the plot) | built, 3 passes | 630 s |
| foundation of cottage-two | dig 60 | built, 1 pass | 49 s |
| building of cottage-two | 363 | built: 364 placed, 144 dug (the ground under the footing), 363 cells as wanted, 166 helpers all taken down | 1,742 s |
| foundation of cottage-three | place 11, dig 64 | built: 11 placed, 62 dug | 289 s |
| building of cottage-three | 399 | built: 399 placed, all as wanted, 72 helpers | 875 s |
| building of cottage-one | 318 | open: 266 placed over three takes (2,063 s, 9 s, 27 s), 54 left | stopped |
| the two road pieces | | never handed out: a road waits until no open package overlaps its box (`_world_clear`), and both overlap cottage-one's | |

- Between the houses the model went for blocks. The chests ran out of oak for cottage-one (it had
  21 of 84 planks): it felled a tree west of the chests and walked to trees at x 6240 to 6252
  through water, with its own `goTo` (not the build's hands). Twice it ran out of air (6/20) and the
  surface reflex took it up. It met drowned, zombies, a witch and a creeper, and its health went
  down to 2.3 (poison) before it came back with 85 planks (3,700 to 4,230 s).
- **4,363 s: the bot died**, "EvalBot was shot by Skeleton", in cottage-one's first take while the
  hands dug its footing: its health went from 16.6 to 2 in 20 s and no reflex stopped the build
  (finding 7). It lost what it carried. The build went on and picked most of it up again, but not
  the cobblestone for the house's foundation layer.
- cottage-one's first take ended at 6,293 s, "Not finished in 2063 s over 4 passes: 252 placed",
  with 67 places left. The model mined 62 stone for cobblestone in a mine of its own, 5 to 7 blocks
  under the ground east of the house, though a chest still held 69. The second and third takes
  placed 15 and then none: the cobblestone layer at y 65 lay under the spruce floor the first take
  had laid without it, and had "no spot to stand on" (finding 8). The third take's walk dug a tunnel
  under the house to reach it from below.
- 88 model calls; 4,255,873 input tokens (4,164,745 cached, 98 %), 17,632 output. The drafter (luna)
  drew the three cottages: 3,169 input, 15,544 cache read, 9,766 output. Tools: run_program 41,
  wait_build 23, work_packages 8, take_package 8, observe 3, recall 2, update_plan 2,
  plan_settlement 1. One death.

The points asked for:

- **Part 3 in water**: no package had water, so the hands' spots in water, the swim and the air
  check were not used by a build (no such event in the trace). The bot was in water only on the
  model's own walks (above).
- **The put-back line**: in cottage-one's first take, "Dug on the way and put back: 4." (grass by
  the house's south side, put back as dirt). In its third take, "Dug on the way and put back: 11; 2
  not put back." The 13 cells were the tunnel at y 63 and 64 under the house's south wall, from
  x 6330 to 6337 at z 18458, filled from its far end back. Read on server 5 afterwards: the 11 are
  dirt and cobblestone where dirt and stone were. The 2 not put back are the tunnel's mouth at
  (6330, 63..64, 18458), still air. Their reason is cut off in the stored report. The bot ended at
  (6331, 63, 18459) beside them, in a part of the way the record did not hold: the model's walk
  back from its mine came up there before the take. One cell put back in the first take,
  (6339, 66, 18461), was air again afterwards: dug by a walk outside a build, which nobody notes.
- **"n set to their exact state"**: the line never came. The exact step at each of the eight build
  ends found nothing to set (set 0, failed 0, over 1,361 placed blocks). The states were set during
  the builds instead: 124 `state_set` events (stairs turned to their facing as they were placed,
  w2b).
- **Bare stairs in a roof cap**: none. This run's three drafts have 16, 18 and 36 stairs, each with
  its state.
- **Underground**: yes, not by the planner. Of 1,287 sampled positions, 125 had the feet below the
  surveyed ground:
  - 73 a block below, 70 of them in a plot's columns (on a house's footing, which the house dug).
  - 11 two below at the houses' footings.
  - 26 at 6,369 to 6,523 s in the model's own mine for cobblestone, 2 to 7 below, off the plots at
    (6342 to 6357, 55 to 59, 18465 to 18475). It was outside a build, so it was not noted and not
    put back.
  - 7 on its walk back, which came up from y 56 through cottage-one's south-east corner
    (6341, 56, 18461 to 6339, 64, 18459).
  - 8 in the third take's tunnel under the house (put back but for its mouth).

Against the expectations: the packages were small and the planner's order held. Two houses and
three foundations were built as wanted, and the put-back worked where the hands noted the digs.
Not met:

- the time (110 minutes, not 30 to 60), the model calls (88) and the input tokens (4.3 million,
  98 % cached);
- no tunnel under a house;
- the settlement's end: cottage-one and the roads. The death took the foundation's blocks, and the
  layer under the floor was then closed in.

Water was not in any package, so part 3's hands in water are still not measured in a model run.

## 6. Not verified

- **No settlement finished with masked packages in a model run.** Run 5 stopped at the lake. Run 6
  built two of three houses and all three foundations as wanted, then stopped at cottage-one
  (findings 7 and 8); its roads were never handed out. The masking is proven by the planner's
  tests, the server tests and both runs' packages.
- **The exact states at a build's end** in a model run: run 6's eight build ends found nothing to
  set; the states were set during the builds (124 times). The roof fix: no bare stairs in run 6's
  drafts.
- **The plant rule (finding 5) in a run**: proven by the planner's tests only. The server tests
  were not run again with it (their laid ground has no plants round a plot), and no model run has
  had it.
- **A package whose changed cells are far apart** is still one box round all of them; masked, but
  large. With the plant rule the cleanup ring no longer spreads a package; earthwork on both sides
  of a plot still does.
- **The pathfinder's guard** over built packages is now the changed cells' boxes (finding 3); a walk
  digging through the ground round a house is no longer refused there. Not seen in a run.
- **A cell the planner leaves as is but the agents spoil** (a tunnel under a house): what the bot
  digs for its way while a build runs is put back at that build's end since part 3 (section 8). A
  tunnel dug outside a build (the model's own walk to the chests, w2b) is still nobody's.

## 7. Changed lines outside my files

Parts 1 and 2 changed only this round's own files: `pipeline/src/settlement_planner/service/orchestrator.py`
(`_changed_only`, `_cleared_plant`, `LEAVE_AS_IS`, `_hand_out`), `pipeline/tests/test_planner_packages.py`,
`src/build/packageTools.test.ts`, `src/build/packages.itest.ts`. None of the Mac's files; nothing
of the main session's (`src/body/**`, `agentTools.ts`, `building.ts`).

Part 3 changes the main session's hands and swim, at the owner's word in this session ("yes, build
the undoing in here and also the fix for the hands, just document this well so that I can merge it
well with the main session later"): `src/body/buildHands.ts`, `src/body/swim.ts`,
`src/build/execute.ts`. Every change is listed in section 8.4 for the merge.

## 8. Part 3: the hands in water, and the way put back

The owner, after the analysis of run 5: "in itself a plan should be allowed to fill water with blocks
too, since this is needed quite often. an agent should really be able to remove e.g. seagrass without
a problem ... but that he wants to dig himself there with a tunnel under water doesn't make sense
either; what's more, what about the tunnel he digs? that has to be filled again too, doesn't it?",
and then: "yes, build the undoing in here and also the fix for the hands, just document this well so
that I can merge it well with the main session later". So the planner
keeps filling water (finding 6's second way is dropped), and the hands learn to work in it.

### 8.1 Why the hands failed in water

Read from the code and run 5's trace, then confirmed one by one by the new server test
(`src/build/water.itest.ts`, section 8.3), which met each of them in turn:

1. **No spot in water.** `standsFor` took a spot only where `passableBlock` held for the feet and
   the head, and `passableBlock` excludes water. No spot in a lake or at its waterline was ever
   offered: run 5's 68 cells at the waterline had "no spot to stand on".
2. **No face of a block open to water.** `digOnly` looked for faces with an open cell beside them;
   a seagrass on a bed has water on every side.
3. **No point on a plant.** The stand search reads the faces of a block's shape, and a plant
   (seagrass, grass) has no shape: no point, no spot, even beside it.
4. **The walk that digs.** With no spot, `digOnly` fell back to `goWithinReach`, the pathfinder
   with digging on. Toward a seagrass on a lake's bed it dug down through the shore and on under
   the bed (the lake test: from the plateau's edge down to y 148, a block under the site's floor),
   where it stood under the seagrass and refused to dig through the bed that holds the water. That
   is the owner's "tunnels down into the ground". `mine`'s own way under water (`goUnderWater`,
   range 3) had the same end by another road: no swim found from the lake to the pond, the
   fallback a dry tunnel, which never digs next to water and so cannot reach a cell in open water.
5. **A pour into a plant.** The diff makes a seagrass the structure wants water in a placement of
   water (a seagrass is replaceable), and the pour into the occupied cell failed. In run 5 these
   were 16 of the 67 places left.
6. **A ledge at the surface.** The swim's follower sneaks to go down. On the edge of a shallow shelf
   beside the deep part the body rested on the shelf by a few hundredths, and sneaking on the
   ground keeps a body on its block's edge, as it keeps a player: it never sank ("stuck at y 155",
   whichever cell of the deep part it was sent to).
7. **Air for the work.** Nothing checked the air before a click or a dig with the eyes in water
   (only `mine` itself, and only with doors carried).
8. **The planner's tall seagrass.** `_drained` gave a removed plant water only when water was
   beside it on an axis; a tall seagrass with seagrass on every side was cleared to air on the bed,
   which the hands would have drained cell by cell (they fill water the structure wants as air).
9. **Nothing dug for the way was put back.**

### 8.2 What was built

- **Spots in water** (`buildHands.ts`): a spot's feet and head may be water or a plant standing in
  it (`roomy`), with ground under the feet (no helper column in water: none goes through water or
  a seagrass). Wading costs 3, the eyes under water 12, so a dry spot serves first. Whether one is
  reached is a walk and swim network (`swimReachableFrom`: the walk's steps, in and out of water,
  and any step in water up, down or across), used for a spot in water and whenever the bot itself
  is in water. A spot in water is gone to by the swim (`swimTo`: `goUnderWater` with `way:
  "swim"`, so a target it cannot swim to throws and nothing is tunnelled); a wading spot by the
  walk, and by the swim if the walk finds no way.
- **Air before the work** (`airFor`): before a click or a dig with the eyes in water, the air for it
  and the way up. With doors, a door's breath on the spot (`readyToWorkUnderWater`, which also puts
  the bot on the floor); in open water without one, up for a full breath and back to the spot.
- **Digging in water**: a face open to water counts; a block without a shape gets its own spots
  (`digSpots`: any spot whose eyes see its middle within reach, as `mine` sees it); after the air
  check the sight is checked again (the bot drifts in water) and the spot sought again. To a block
  in water the fallback walk does not dig, and a block in water still out of reach is said
  ("is in water, and no spot in it or on its shore saw it within reach"), never dug to.
- **A pour into a plant** (`pour`): the plant dug first; a seagrass or kelp leaves its water, and
  then nothing is poured. A source already there is nothing to pour (the upper half of a tall
  seagrass goes with its lower).
- **In water is not walled in or up on the build**: the way out of the box (`leavingCells`) counts
  water as open, with swims up and down; `upOnBuild` is false in water. (Before, a bot on a lake's
  bed inside a foundation's box counted as walled in, and `escape` would dig it free.)
- **The swim** (`swim.ts`): `openWaterOf` finds a target's water and its surface nearest it. A
  target in open water gets no tunnel: from another water, or with no swim found from here, the bot
  goes by land to that surface (`toSurface`: up out of its own water first) and swims from there;
  if still no swim is found it throws ("cannot swim there: ...; no tunnel to a cell in open water").
  The tunnel stays for a target under a sea bed or in water with no surface found (a flooded cave),
  as in 4o. On a ledge with its way down beside it the follower does not sneak but steps off
  forward (`ledge`).
- **The way put back**: while the hands build, every `bot.dig` is seen (wrapped, restored on
  `release`). A solid block dug that the hands did not place this build (`ownCells`: clicks and
  column blocks) and the build did not ask dug (`askedDigs`: its digs and a plant where its block
  goes) is noted with its state (`dug_on_the_way`). After the last pass, before the exact states,
  `executeBuild` calls `putBack` with the structure's named cells: every noted cell outside them is
  put back, the last dug first (a tunnel from its far end out), with the block itself when carried,
  else what its dig gave (`DUG_AS`: stone's cobblestone, grass's dirt), else a helper for ground,
  with walking only (no new way dug). The report says "Dug on the way and put back: n" and a
  problem for each one left.
- **The planner** (`terraform.py`): `SUBMERGED_PLANTS` (seagrass, tall seagrass, kelp, kelp plant)
  and anything waterlogged hold water in their own cell (`_holds_water`), so removed they leave a
  water source whatever is round them.

### 8.3 Tests

**Server** (`src/build/water.itest.ts`, new, server 5; a plateau of stone with its lakes cut into
it, every structure naming only its cells, the rest left as it is):

| test | result |
| --- | --- |
| a lake five deep with a shallow shelf: three seagrass (one tall) the structure wants water in, dirt on the bed five deep, dirt in the water one deep over the shelf at the shore; the bot on the shore | ✔ the build 10 s, one pass: 3 spots, 3 swims, 3 plants dug (their water left; the tall one's upper half went with its lower, a source already when its turn came), 2 placed; no spot unreached, nothing drained, no dig refused, nothing dug for the way, the lake's water as before but for the two cells filled |
| a pond beyond a ridge of stone three wide, the bot on the bed of the lake beside it (run 5's case): two seagrass in the pond | ✔ the build 8 s: 2 spots, 2 swims (out of the lake, over the ridge, into the pond), 2 dug; the ridge whole, nothing dug for the way |
| a closed room of stone in the build's box with the bot inside, the room left as it is by the structure, three blocks to place outside it | ✔ the build 5 s: dug itself free (2 blocks), built, and put the 2 back with the cobblestone they gave ("Dug on the way and put back: 2") |

The test met the causes of section 8.1 one after another; each run before the last failed on the
next one: run 1 the pour into a seagrass (5), run 2 the bank a block above the water (8.5) and a
seagrass's missing shape (3), run 3 the walk that dug under the lake (4) and the ledge (6), run 4
the ledge again (sneaking was what held the body on it). Run 5 is the code as committed.

**The main session's server tests**, the final code, both at the same time (server 8 was started
for it):

- `src/build/build.itest.ts`, server 8: 10 of 10 passed in 487 s, among them the pool the
  structure wants air in (drained, 69 s), the pond it wants full (poured, 6 s), the closed room dug
  free (14 s) and w5b's stone cottage (169 s).
- `src/build/packages.itest.ts`, server 5: 2 of 2 passed. The settlement 177 s (part 1: 176 s);
  the house built and undone 388 s, the undo 319 s (part 1: 195 s). The undo's trace has no swim,
  no spot unreached and nothing dug for the way (57 spots, 20 columns, 79 digs, 34 clicks): none of
  part 3's ways was taken there, and the build tests ran on the same machine at the time; the
  difference is not put down to part 3, but not measured apart either.

**Planner** (`test_planner_terraform.py`, 1 new): a tall seagrass in a meadow of seagrass, no water
beside it on any axis, leaves water, both halves, and so do the seagrass round it.

**At the end**: `npm test` 590 tests, 588 passed, 2 skipped; `npm run typecheck` clean; `pytest`
522 passed, 1 failed (w0's road test, unchanged).

### 8.4 For the merge with the main session

Part 3 is on this branch over `rework/windows-parallel` at e17242a (merged as 20d5fb6). What it
changes in the main session's files, by function, so that a merge with later work on them can be
checked change by change. Most changes carry a comment naming w5c; the tables are the full list.

`src/body/buildHands.ts`:

| where | change |
| --- | --- |
| imports | `eyesInWater`, `holdsWater` (`./breathing`); `eyesWet`, `goUnderWater` (`./swim`); `airSeconds`, `readyToWorkUnderWater`, `secondsToAir` (`./underwater`) |
| constants after `WALLED_IN_COST` | `WADE_COST` 3, `UNDER_WATER_COST` 12, `UNDER_WATER_WORK_S` 3, `DUG_AS`, `GROUND_LIKE` |
| after `eyeAt` | `wet`, `roomy`, `inWaterAt`, `eyesWetAt`, `wetAround`; the dig record (`dugOnTheWay`, `ownCells`, `askedDigs`, `released`, the `bot.dig` wrapper `digWrapped`) |
| `leavingCells` | `open` takes water (`roomy`), `walkable` takes a cell afloat, and the walk back adds swims up and down |
| `upOnBuild` | false with the feet or head in water |
| after `reachableFrom` | new `swimReachableFrom` |
| `standsFor` | `swimsTo` and `fromWater`; feet and head `roomy`; `wading`; no column through water or a seagrass (`wet(at(below))` in the ground loop); the reach test by `swimsTo` for a spot in water or from water; a wading spot never mounts; the cost adds `watery` |
| `climb` | each column block into `ownCells` |
| `goStand` | the swim branch before the walk (a spot with the eyes in water, or the bot's eyes in water); the walk's failure to a wading spot falls back to the swim |
| after `goStand` | new `swimTo`, `airFor` |
| `click` | a changed cell into `ownCells` |
| `arrive` | after `goStand`, `airFor` and once more `goStand` after a breath |
| after `arrive` | new `digSpots` |
| `digOnly` | a `breaths` parameter; a face open to water counts (`roomy(at(beside))`); `digSpots` for a block without a shape; the fallback walk without digging to a block in water; a block in water out of reach throws; before the dig, `airFor` and the sight checked again |
| `dig` (the hands' method) | the cell into `askedDigs` |
| `place` | the cell into `askedDigs` (its plant dug first is the build's) |
| `pour` | a source there: nothing to do; a plant there: dug first, and its water may be the pour |
| new method `putBack` | after `reserve` |
| `release` | `released`, and `bot.dig` restored |

`src/body/swim.ts`:

| where | change |
| --- | --- |
| before `tunnelMovements` | new `openWaterOf` (exported), `toSurface` |
| `goUnderWater`, after `openWay` | `water`, `inThatWater`; by land to the surface first; `openWay` only for water with no surface |
| `goUnderWater`, `useTunnel` | no tunnel to a cell in open water (throws when the swim cannot be made); the "tunnel not much longer than a swim with stops" choice only for water with no surface |
| `followSwim` | `ledge`: on the ground with the way down below, no sneak and forward on (off the ledge) |

`src/build/execute.ts`:

| where | change |
| --- | --- |
| `BuildHands` | optional `putBack(named)` |
| `BuildReport` | optional `putBack: { put, left }` |
| `executeBuild` | the put-back step after the passes, before `exact` |
| `describeBuild` | the line "Dug on the way and put back: n; m not put back." |

`pipeline/src/settlement_planner/terraform.py` (this round's own side): `SUBMERGED_PLANTS`,
`_holds_water`, `_drained` (the cell's own water first).

New files: `src/build/water.itest.ts` (the server test). Tests changed:
`pipeline/tests/test_planner_terraform.py` (one new).

Behaviour that other code may notice:

- `goUnderWater` throws "unreachable" for a target in open water it cannot swim to, where it
  tunnelled before. Callers outside the hands: `mine` (range 3), `swimAcross`, `diveInto`, the
  water threats' approach, `nav.goTo`. A program's `goTo` to a cell in a far lake without doors now
  says why instead of digging under the sea bed toward it.
- `bot.dig` is wrapped while a build's hands live. Code that compares `bot.dig` by identity during
  a build sees the wrapper.
- A build ends with a put-back step: a build's report and time include it; a trace has
  `dug_on_the_way`, `put_back_start`, `put_back` and `put_back_end` events.

### 8.5 Not verified, and limits

- **Part 3 in water, in a model run.** Run 6 had part 3, but no package with water (section 5),
  so the hands' spots in water, the swim and the air check were not used by a build. Run 5's lake
  would now be: no seagrass off the plot (part 2), the fill at the waterline from spots in the
  water, and no tunnel. Whether the bot then finishes cottage-one's foundation there is not
  measured.
- **The put-back in a model run**: seen in run 6 (4 of 4; then 11 of 13). The tunnel's mouth was
  left: the bot ended beside it, in a part of the way it had dug before the take.
- **A bank a block above the water** (the water's top cell one under the shore's top block): the
  swim's plan (`planSwim`) has no step up two out of the water, though a player gets out there (the
  push up a wall while swimming). The hands' swim network keeps to the swim's rule, so such a spot
  is not offered from the water; the pathfinder may dig a step, which the put-back puts back. Seen
  in the lake test's second run (water a block under the plateau), not changed: the swim planner
  is the main session's.
- **Deep water without doors**: work under water without a door is a dive from the surface and a
  breath up there between; the swim's own rule (the air for there and back) decides how deep that
  goes, about ten blocks. Deeper wants doors (as in 4o).
- **The put-back has no block** when the bot carries neither the block nor what its dig gave nor a
  helper (for ground): the cell is said in the report and left.
- **What the bot digs outside a build** (a program's walk, the way to the chests) is not seen: the
  record lives with the build's hands.
- **Run 5's waterline in particular** (fill on a slope at the water's edge, y 63 to 65): its kind of
  cell is in the lake test (dirt in the water one deep at the shore), not the slope itself.
