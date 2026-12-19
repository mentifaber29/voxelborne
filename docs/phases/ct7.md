# Round ct7: a road that meets a road

Branch `claude/town-roads-states-49c132`, cut from `rework/phase-4` at ct6 (`8f718e13`). The town
run of 2026-12-01 (`ct5.md`, `ct6.md`) ended with two districts not joined: both halves of the
street between them failed in the planner. The owner: "roads should not cross into buildings".
Not pushed.

## 1. The case

- `main-street-bauern` of the market quarter (`plan_47633116f14217ef`): "road headroom at
  (404, 67, -1021) is blocked by protected block minecraft:cobblestone_slab[type=bottom,...]".
- `main-street-markt` of the farmers' quarter (`plan_220a3d45c86bc090`): "road headroom at
  (399, 68, -1010) is blocked by protected block minecraft:cobblestone_stairs[facing=west,...]".

ct6 took both blocks for a building's (a step, an eave). They were not. Read from a copy of the
planner's data (`road_profile` of the plans' plots):

| Column | The main street's profile | The lane's profile |
| --- | --- | --- |
| (404, -1021), market | y 66, stairs west (`main-street-bauern`) | y 67, slab west (`road-marktplatz-feldwarenladen`) |
| (399, -1010), farmers | y 67, surface (`main-street-markt`) | y 68, stairs west (`road-erntehalle-kornspeicher`) |

The slab and the stair are the lane's own, one block above the main street's line in a column
both roads hold. The nearest building of the market quarter (`feldwarenladen`, x 395 to 404, z
-1033 to -1024) ends three cells north of the failed cell. No building's package of the run
reaches past its plot's rectangle (a draft is rasterised into its draft box, which is the plot),
and the router has kept every road's full width off every footprint since before (`_blocked_mask`).
So nothing was changed about buildings; a test now holds that property (section 4).

## 2. The cause

Two roads of one plan shared columns, each at its own height.

- `roads.py` routes one road after another. Cells an earlier route took are `claimed`: cheap ground
  for the next (`REUSE_FACTOR`), and nothing more. The search chose the later road's height in
  such a cell from the survey, as if no road lay there. The market's main street came down a slope
  on stairs (68, 67, 66, 65, 64) through five cells where the lane lies at 67, 67, 67, 66, 66.
  Of its 28 columns inside lanes' bands, 11 had another height than the lane; in the farmers'
  quarter 6 of 12.
- A district's main street is added by `add_road` (`service/planning.py`) after its lanes. Unlike
  `lay_roads`, it does not leave out the cells a lane has paved.
- `paving.py` paves each road as if it were alone. Its headroom check takes a block that is
  neither a plant nor natural ground for somebody's: the lane's cobblestone slab failed the main
  street whole. Where the block in the way is gravel (natural ground to that check) the road is
  paved and the two targets disagree instead: round ct8's case.

The street was not "planned last": both are planned with the district. It was built after the
lanes, which is when the paver met them.

## 3. The change

| File | What |
| --- | --- |
| `pipeline/src/settlement_planner/roads.py` | `road_levels`: the height a road holds in every column of its band. `_search` takes them (`levels`): a column of a road laid before may be taken at that road's height whatever the survey says of the ground; another height in it, and a step between such a road and the ground beside it, cost `LEVEL_CLASH_COST` (12, three blocks of climb). A cost, not a rule: a road that can only arrive at another height is still found. `plan_roads` collects the levels route by route (the first to hold a column keeps it); `route_via` and `route_between` pass them on. |
| `pipeline/src/settlement_planner/service/planning.py`, `helpers.py`, `routers/roads.py` | `laid_levels`: the levels of a plan's road plots. `add_road` (a main street, a road drawn by hand) and `lay_roads` (roads kept while the rest is laid again) route with them. |
| `pipeline/src/settlement_planner/paving.py` | `road_claim`: every column a road's paving may write (band, kerb, lamp posts), from the plan alone, no world read. `pave(yield_to=...)`: in the columns of roads laid before, this road writes nothing, clears no headroom and checks nothing, its centreline too. `Paved.shared` counts them ("N columns left to a road laid before"). |
| `pipeline/src/settlement_planner/service/orchestrator.py` | `_build_road` yields to every road plot that comes before this one in the plan's order (`_earlier_roads`), built or not. |

Which road holds a shared column is the plan's order and nothing else: a road added later comes
after the lanes that were there, whichever is built first, so both packages can be worked out
apart and the world is the same in either order.

## 4. Tests

`pipeline/tests/test_planner_roads.py`, five new:

- `test_the_runs_main_street_is_no_longer_refused_for_the_lanes_slab_over_its_line`: the run's
  cell cut small. A lane's slab one above a street's line; without `yield_to` the old error, word
  for word but the coordinates; with it the street is paved and the lane's columns are untouched.
- `test_a_main_street_comes_through_a_lane_at_the_lanes_height_and_round_the_building_beside_its_line`:
  `add_road` from a gate to a hall, a shop on the straight line and a lane one block up between
  them: no column of the street on a footprint, and the lane's height in every column of the lane.
- `test_a_street_laid_later_is_paved_over_a_lane_without_touching_the_lanes_columns`: both paved,
  the shop standing with a slab eave and a stair on its outermost row; no cell changed by both
  roads, every changed cell still as its road left it, and the same world in either order.
- `test_a_roads_claim_holds_every_column_its_paving_writes`, `test_the_router_takes_a_laid_roads_height_where_it_crosses_one`.

On the run's own ground (the plans' stored terrain and plots, a copy of the planner's data): the
three main streets routed again in 0.1 to 0.5 s each; columns at another height than a lane: market
11 before and 0 now, farmers 6 and 0, living 0 and 0.

The planner's road, package, planning and town tests (with ct8's one): 214 passed, 1 failed
(`test_a_portal_three_above_the_old_survey_descends_in_legal_steps`, known). `npm run typecheck`
clean. The whole suites were run after ct12: see `ct12.md`, section 4.

## 5. Open

- Roads of two plans (two districts' main streets at a gate) meet in two cells that touch, each in
  its own district, at the gate's height. Their bands do not overlap today (both taper to one
  cell at the gate); nothing checks it.
- A road that is laid again by hand (`move_road`) is not held to the levels of the others.
- A later road is one column narrower where an earlier road's claim is wider than what that road
  paved (a shoulder the ground did not carry, the second cell of a one-wide diagonal).
- Not run against a server: the planner's part is covered by its tests and the run's stored data.
