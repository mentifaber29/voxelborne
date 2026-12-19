# Round ct6: what kept the town of ct5's run from ending

Branch `rework/phase-4`, on top of ct5. The run is ct5's (`docs/phases/ct5.md`, section 4): four
districts, four site managers, the drafter on `gpt-6-luna`, the build aids. After forty minutes 38
of its 39 buildings stood and one district was built and accepted; two things then kept the town
from being built, each mended here. Not pushed.

## 1. A state the game does not have

The harvest hall of the farmers' quarter: 693 of 694 cells, the last one never. Its draft named
`oak_planks[half=lower]`, and planks have no half.

- The diff took the cell for a place: a property one side lacks is no difference
  (`compareForBuild`), so air against the planks was a plain "place".
- The hands that place from afar took a plank out of the inventory (`clear`), then
  `setblock ... oak_planks[half=lower]`, and the server answered "Block minecraft:oak_planks does
  not have property 'half'". The package went back with one cell left and "missing oak_planks 1";
  the next builder took it, six minutes each, for half an hour.
- The planner has no route for it: a plot "building" is neither retried (failed, undone or planned
  only) nor undone (applied only).

**Change** (`src/build/diff.ts` `holdable`): the diff's target is the state as this version can
hold it. A property the block does not have, or a value the property does not take, is dropped; a
number's range and an unknown block are left as written. It holds for every pair of hands, the
body's too (its state setter sends the same command after the click).

Tests: `src/build/diffStates.test.ts` (the hall's cell: the target is plain planks, the command
for it the one for plain planks; a stair's `half=lower` dropped and its facing kept).
In the run: the managers were started again with the change, and the hall
was built.

## 2. A road through 1.21's plants

"road column (398, -1010) would replace protected block minecraft:bush": a lane of the farmers'
quarter failed in the planner. The terraform stage has known the plants 1.21 added since w5b
(`terraform.py`); the road stage keeps its own list (`paving.py` `_CLEARABLE_EXACT`), which had
none of them. Added: bush, firefly bush, leaf litter, wildflowers, torchflower, sunflower, wither
rose, both eyeblossoms, pale moss carpet and pale hanging moss.

Test: `pipeline/tests/test_planner_roads.py` (`test_what_a_road_may_dig_through`, six more blocks).
In the run the planner was not started again: the bushes on the town's ground were cleared by
command (107 blocks) and the lane retried.

## 3. What else the run showed, not changed

1. **A root agent does not join again.** Once, every bot of every process lost its
   connection in the same second (`keepAliveError`): a typecheck and the build's unit tests (a
   process a test file) were started beside the run, and the bots' threads did not answer for half
   a minute. Sub-agents were re-planned; the managers' own bots stayed out while their loops went
   on ("the server is lagging for a moment", in German), writing chat lines into nothing. The run was stopped and started again;
   every manager went on with its task from the planner's state.
2. **A town does not start its managers again.** The first manager, started again, goes on with its
   own district and does not call `plan_town`, which is what starts the others. They were started by
   hand, as one started elsewhere is (`--beside`, the manager's goal sentence), with
   `BRAIN_TOWN_MANAGERS=1` for the first.
3. **Two main streets with one and two cells left.** `main-street-markt` of the living quarter: its
   one cell (361, 66, -1048) is gravel in the target of `road-gaestehaus-bankhaus`, a lane of the
   same plan, and air in the main street's (w23's open point: two roads' targets disagree where
   they meet). The cell was dug by the build and was gravel again at its end, three times; who set
   it again was not found. Cleared by command, the package then read 0 left.
4. The planner planned 39 buildings for "40 buildings in all (10 in each district)": two districts
   were composed with nine.
5. **A main street that runs into a building.** `main-street-bauern` of the market quarter, planned
   last (it waits for the neighbour's gate): "road headroom at (404, 67, -1021) is blocked by
   protected block minecraft:cobblestone_slab", a building's own slab over the street's line. The
   plot failed and the district ended with it failed. Its other half, `main-street-markt` of the
   farmers' quarter, failed the same way four minutes later (cobblestone stairs at
   (399, 68, -1010)): the two districts are not joined by a street, and neither counts as built.
6. `gpt-6-luna` as drafter: of some 45 drafts one failed for good after its one repair (13 palette
   roles, 12 allowed; retried by hand and then valid), and one carried the state of section 1.

## 4. The run's end

An hour after the start: 39 buildings, 39 foundations and 40 roads built, 39 acceptance
packages done (the craft and the living quarter, built and accepted in full); the market and the
farmers' quarter each ended with their half of the street between them failed (finding 5), so the
planner does not call the town built. MrBob and Emma ended their tasks with that reason
("gave_up", naming the block and its place); Leo waits for a district to come free.

The agents' model calls over the run, all processes and both starts: 976, 35.6 M tokens in
(34.7 M of them cached), 172,000 out. The drafter (`gpt-6-luna`): 65 replies, 411,000 tokens in
(351,000 cached), 238,000 out.

## 5. Tests

`npm run typecheck` clean; the build's unit tests (`src/build/*.test.ts`) 137 of 139, two skipped,
none failed; the road test above. The whole unit suite and `pytest` were not run beside the run
(finding 1).
