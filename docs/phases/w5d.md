# Round w5d (Windows): a road over water too short for banks

The coordinator, after settlement run 8 (docs/phases/w2c.md, "Run 8"): find out why the road route
treated a wet column as dry land, and fix it. The owner said yes. He expects his planner to lay
bridges or decks over water: "doesn't he do this?"

Branch `claude/rework-w5-planner-55c621`, fast-forwarded to `rework/windows-parallel` 48e01d1 first
(w5c, building from afar w2c, vanilla round w2d).

## 1. What run 8 shows

- The road plot `road-cottage-1-cottage-2` failed when paved: "road column (-16391, 4973) has no
  dry supporting ground: it stands in water, and a wet crossing is a bridge rather than paving"
  (`paving.py`, `_ground_plan`).
- Its route was **two cells long**: (-16390, 4974) and (-16391, 4973). The two cottages faced each
  other across a lake, and the doorsteps (cottage-1's west side, cottage-2's east side) were two
  cells apart.
- Both cells were water in the planner's own survey (`planner/` of
  `runs/2026-11-19_settlement-run_s7`). The surface (the bed) was at 53, the water's top at
  62, and `water` was true. The whole patch from x -16394 to -16387 and z 4969 to 4977 was water.
- The road's stored profile: both cells `shape="surface"` at y 62, none `deck`.

So the planner knew the water; the route still went to the paver as land.

## 2. The cause

`roads.detect_spans` begins with `if len(cells) < 3: return ()`. Every route under three cells
gets no span, before `ends_on_buildings` is read. That flag says both ends are a building's
doorstep, which is a bank: it is what lets a crossing reach a house standing in the water (the
jetty). A two-cell route between two doorsteps is a crossing for the same reason, but the
shortcut dropped it. With no span, `segment_route` gave both cells `surface`, and the paver
refused them, as its own rule says it should for "a route that thinks it is on land".

Neither candidate of the brief was it:

- **(a) The agents-mode survey judged the column dry**: no. `src/build/worldApi.ts` reported it as
  water, bed 53, top 62.
- **(b) The foundations changed the water before the road**: no. The capture at 205 s still had
  water there, which is why the paver refused it. A deck would have been laid over it either way.

## 3. The fix

`pipeline/src/settlement_planner/roads.py`, `detect_spans`: a route under three cells returns no
span only when its ends are not buildings (`if not cells or (len(cells) < 3 and not
ends_on_buildings)`). Between two doorsteps a one- or two-cell route is read like any other.
Its wet cells become a water span, shorter than `MIN_BRIDGE_SPAN`, so the road decks them
(`shape="deck"`). Replayed on run 8's survey and stored profile, the road comes out as two `deck`
cells at y 62.

## 4. Tests

Planner (`pipeline/tests/test_planner_roads.py`, 3 new; they fail without the fix):

- `test_a_route_too_short_for_banks_is_still_a_crossing_between_doorsteps[1]` and `[2]`: one and
  two wet cells between doorsteps are one water span, not drafted, at the road's grade. Without
  doorsteps there is still none.
- `test_a_short_wet_route_between_doorsteps_is_decked_not_refused`: run 8's case end to end. Route,
  segment, profile `deck, deck`, then paved on a canvas with water: 2 columns decked, planks on
  top, the water still under them.

Server (`src/build/packages.itest.ts`, 2 new, agents mode). The test drafter
(`pipeline/tools/agents_planner.py`) now draws a bridge plot as a plank deck at its landings'
level, where it drew a hut in every box before.

The water runs across the whole settlement (z ±24), held by stone one cell beyond its ground, so
no road can go round it. In the first version it ended at z ±20 and both routes went round its end.

| test (server 5, final code) | result |
|---|---|
| two small houses and the road between them | ✔ 185 s |
| a road across a stream two wide: decked by the road itself, the water under it | ✔ 194 s: the road package (40 s) laid cobblestone over the 2 by 2 cells of the stream, water under all four |
| a road across a pond eight wide: a bridge package, the road on both banks | ✔ 311 s: plots west, east, two road pieces and `bridge-west-east`; the bridge package 112 s, the roads 25 s and 37 s; 40 columns of the pond decked, the water under every one |
| a house built from its packages, then undone by a package | ✔ 392 s |

What the stream test shows and what it does not: its route is long, with dry banks, so it would
have been decked before the fix too. The run-8 shape, a route of only one or two wet cells
between doorsteps, is in the planner's tests above. Building two houses whose doorsteps are two
cells apart is not something the server test's plots can be made to do.

`npm test` 597 (595 passed, 2 skipped). pytest (`PYTHONPATH=src`, this checkout's planner) 525
passed, 1 failed: w0's road test `test_a_portal_three_above_the_old_survey_descends_in_legal_steps`,
which fails without the fix too.

## 5. The model run

**Expectations, written before the run.** `bw5-settlement` through `settlementRun.ts` on server 8,
this branch with the fix, from afar (`BUILD_PLACE=remote` in the owner's `.env`), every model
gpt-6-luna. The machine at 39 % load before the start.

- As in w2c's runs 7 and 8: the model's description, then the packages in the planner's order,
  each built in seconds. 30 to 80 model calls, 5 to 15 minutes, 1 to 4 million input tokens,
  nearly all cached.
- **Every road plot applied**, none failed with "no dry supporting ground". Where a route crosses
  water: under 6 cells a deck in the road's own package, 6 or more a bridge plot whose package the
  bot builds (Luna drafting the bridge).
- The start is random, so there may be no water on the routes. Then the run shows that the change
  costs nothing elsewhere, and the crossing itself is shown by the tests above.
- Risks: a bridge Luna drafts that the planner refuses (its size, its landings' keeps); the chests
  running short; the model's turns, not the builds, setting the time.

**Run on the owner's word, 2026-11-19, from the main session, after the merge into
`rework/windows-parallel` (666a8fc).** It ran on server 6 instead of 8, with w6's
`BUILD_SUPPLY=given`. **Outcome `success` in 131 s, 20 model calls**, 351,104 input tokens
(331,500 cached) and 996 output, no death. The planner applied all three plots: cottage-one,
cottage-two and their road. Five packages were built in 3 to 31 s each.

The site had no water on the route, so the run shows that the change costs nothing elsewhere.
The crossing itself is shown by the tests above.

On the merged code: `packages.itest.ts` 4 of 4 in 1,083 s (server 8); pytest 525 passed, 1 failed
(w0's road test, as before); `npm test` 606 (604 passed, 2 skipped).

## 6. Changed files

- `pipeline/src/settlement_planner/roads.py` (`detect_spans`): the fix.
- `pipeline/tests/test_planner_roads.py`: 3 tests.
- `pipeline/tools/agents_planner.py` (the server tests' drafter): a bridge plot is a plank deck at
  its landings' level, cropped to its target box.
- `src/build/packages.itest.ts`: the stream and the pond, `layWater`, `decked`, and a `natural`
  argument to `assertAsAPlayer` for the water a test laid.

None of the Mac's files; nothing of the main session's (`src/body/**`).
