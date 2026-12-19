# Round swall1: a wall round a settlement is a choice of any settlement, not of a town

The owner's fishing village of 2026-12-15 (`runs/2026-12-15_agent_Toby.jsonl`) was asked for
with "a wall around the entire village". It was planned and built without one, and nothing said so.
The owner, told why: "besides, the wall should not be bound to anything like a town, but be chosen
freely, so be selectable."

## The case and the cause

A wall was a town's (ct19, ct20): the town call decides it, and it is laid round all districts when
the last one is planned. `plan_settlement` had no word for one. The agent wrote the wall into the
settlement's description; the planner's composition plans buildings, read the sentence and planned
none for it (the four stored compositions of that task: no wall, no tower, no gatehouse among their
ten buildings each), and the tool's answer listed ten buildings with no line about a wall.

## The change

**The agent's tool** (`src/build/packageTools.ts`). `plan_settlement` has `wall`: null, or
`{ material, height, gates }` (the block; the blocks from the ground to the wall walk, 4 to 12; the
sides with a gate and a street through it, an empty list for every side). The tool's description ends:
"A wall round the settlement is the planner's too, and not the architect's: when the task asks for
one, give `wall` and leave the wall, its towers and its gates out of the description." With a wall

- the first square round the place is 12 blocks wider (`WALL.border` of 6 on every side: the wall, its
  towers and the way along its inside), and the refit (w14) reckons with the ground inside it; an area
  the task named is not widened and has to be 34 blocks a side or more;
- `POST /settlements` carries the choice, and after the roads and before the release the tool asks
  `POST /plans/{id}/wall`;
- the answer lists the buildings and roads as before and says the wall in one line (`wallSaid`), its
  pieces not one by one: "The wall round it is the planner's (cobblestone, 5 blocks to its wall walk,
  359 blocks long, a tower at each corner, a gate with a street through it on the north side): its 25
  pieces come as work packages after the buildings. Build no wall, tower or gate of your own.", and
  the planner's notes of it among the notes;
- a planner that lays none (one of before the round answers 404) is said as a note, `no wall: ...`,
  and the settlement is released without.

Only `wall` itself is a union in the schema (object or null); `gates` is a plain list, since a
provider's strict tools allow few union-typed parameters (`src/brain/llm/anthropicClient.ts`).

**The planner** (`pipeline/src/settlement_planner/service/settlement_wall.py`, new; no new geometry).
A settlement keeps its wall (`Settlement.wall`, a nullable column), given at `POST /settlements`
(`wall`) or later at `POST /plans/{id}/wall` with a body. What follows from it:

- the stored survey has the wall's ring reserved, as a walled district's has (`reserve_ground`), and a
  resurvey keeps it;
- the composition is told that the wall is code's, in the request after the description
  (`settlement_wall.said`): "The settlement's wall (cobblestone, 5 blocks high, with its towers and
  gates) is planned and built by code and runs round the whole settlement, along the edge of its
  ground: plan no wall, wall tower, gatehouse or other piece of the wall here, and no building that is
  part of it or leans on it. Every building stands inside it.";
- buildings keep off the border and off a way from each gate to the middle (`keep_room`, with the
  town's `keep_ways`);
- `POST /plans/{id}/wall` (`routers/walls.py`) lays the line with `town_wall.lay_wall` over the
  settlement's one rectangle (corner towers, stretches, a gate a side or on the sides chosen), the
  pieces as `wall` plots of the plan, and a street through each gate to the nearest road or to the
  middle. Asked again it lays the same. The orchestrator builds a `wall` plot whatever plan it is in,
  so nothing changed there;
- a road pass drops every planned plot that is no building, the wall's pieces among them: the release
  lays a wall that is missing;
- refusals in words: an area under 34 a side, a height outside 4 to 12, a building in the wall's line
  when the wall is given later (`wall_line_taken`, with the keys), a wall whose pieces are at work
  (`wall_begun`), a district's plan (its town has the wall).

A settlement with no wall is asked for and planned as before the round, request for request.

**The planner's page** (`pipeline/ui`). New settlement has "A wall round it" with the block, the
height and the four sides; a walled settlement's plots panel has a Wall button (the release lays a
missing wall itself; the button is for seeing it on the map first).

## Measured

**The working model** (`src/build/swall1.series.ts`, openai:gpt-6-luna). The two runs of 2026-12-15
rebuilt up to the turn of their first `plan_settlement` (the run's system prompt, first message and
every call before it; the tools as the code makes them now), five samples an arm, asked twice:

| Task | `plan_settlement` called | With `wall` | One the tool refuses |
| --- | --- | --- | --- |
| The village with "a wall around the entire village" | 10 of 10 | 10 | 0 |
| The same village, no wall asked for | 10 of 10 | 0 | 0 |

The walls: cobblestone each time, 5 high in 8 and 4 in 2; gates on every side in 6 (an empty list in
4, all four named in 2), north and south in 2, west in 1 ("a gate facing the shoreline"), south in 1.
With the description's sentence of the first draft ("...give `wall`, and name no wall, tower or
gatehouse among the buildings.") 4 of 5 descriptions still asked the architect for the wall
("Enclose the entire village with a strong cobblestone wall and gates."); with the sentence as it is
now, 2 of 5. That is left to the composition's sentence, below.

**The planner's model** (`pipeline/tools/settlement_wall_series.py`, openai:gpt-6.2-sol; one answer,
3,831 tokens in and 2,568 out, 32 s). A village's description that still asks for the wall, with the
sentence, on the surveyed ground of the run's second attempt (102 by 102, 16 % water): ten buildings,
valid at the first answer, none of them a wall, a gate or a tower. Replayed through the service with
`cobblestone`, 5 high:

| | Buildings placed | Wall | Released |
| --- | --- | --- | --- |
| With the wall | 9 of 10 (the boathouse found no place inside: the tool widens and plans again) | 359 cells in 25 pieces, a gate on each side; 45 cells of the line are water, the wall stops at the bank there; the street to the south gate one wide | 9 buildings, 12 roads, a bridge, 25 wall pieces |
| The same answer, no wall | 10 of 10 (two entrances mended, door1) | none | 10 buildings, 10 roads |

**The run's own answers** (the stored compositions, which were asked without the sentence), with a
wall on their ground: the fourth attempt's (91 by 91, not widened) one building short, 305 cells in 30
pieces, four gates, 55 cells of water, released; the second's (102 by 102, stone bricks, a gate
north) all ten buildings, 359 cells in 25 pieces, released.

## Tests

- `src/build/settlementWall1.test.ts` (8): the numbers; `wallAsked`; the tool's schema strict; the
  walled flow (the body, the wider square, roads before wall before release, the answer); no wall: the
  planner asked as before; a planner of before (404): a note; refusals before the planner is asked;
  `wallSaid`.
- `pipeline/tests/test_planner_settlement_wall.py` (15): the choice and its refusals; the ring
  reserved; the composition told in the request and not in the system prompt; buildings off the
  border and the gates' ways; the wall laid, laid again the same, dropped by a road pass and laid by
  the release; an unwalled settlement as before; a wall given later (refused with the building in its
  line, then laid; changed); a resurvey; and a settlement built through by the test's agents (48 by
  48, a gate south): the wall stands closed in the world with its gate clear, no cell in two packages,
  every piece accepted; and the four numbers the agent repeats.
- The planner's tests: 927, 926 pass, 1 fails. The one is
  `test_planner_roads.py::test_a_portal_three_above_the_old_survey_descends_in_legal_steps`, red on
  the files of the commit before the round too (run from `git archive HEAD`: 877 pass and the same 1
  fails, the page's tests left out there).
- `pipeline/ui`: `npm run check` 0 errors in 758 files; the build passes (into a scratch directory:
  the served build is a running planner's). `ui/openapi.json` and `api-schema.d.ts` written anew (46
  paths, 87 schemas). Looked at once in the browser, the page's dev server against a planner of the
  round's code with data of its own: New settlement with the wall ticked (stone bricks, 5, gates north
  and south) on flat ground of 64 by 64, two buildings added, Roads, Wall: "wall of 16 pieces, 252
  blocks long · gates: north, south", the pieces and the two gate streets on the map and in the list.
- `npm run typecheck` clean. `npm test`: 6078 tests, 6066 pass, 8 fail, 4 skipped. The eight: the
  three of `src/supervisor` and `src/brain/offLoop28c4.test.ts`, red on this Mac before the round, and
  four tests of timing that pass alone (`src/body/lavaHandover10z.test.ts`,
  `src/brain/offLoop28c3.test.ts`, two of `src/body/vines19f5.test.ts`; the run shared the machine
  with the planner's tests twice over).

## Open

- Not built in a game. The settlement built through is the planner's test with its own world; what a
  wall costs a survival agent is not measured: 359 cells of line, two thick and five high with its
  walk and towers, are thousands of blocks of its one material, after the buildings.
- A planner started before the round ignores `wall` at `POST /settlements` and has no `/wall`: the
  tool says "no wall" in its notes and the composition was not told. The planner is restarted with the
  agent's code.
- The ground inside the wall is 12 blocks narrower than the area: a building that found no place has
  the tool plan again on a wider square (w14), as before; an area the task named is not widened.
- Where the wall's line is water the wall stops at the bank, with a tower: a village at a shore is
  open to the water. Every building stands inside the wall: no boathouse or jetty beyond it.
- A gate's street that finds no way at the road's width is laid narrower (the note says so); one
  that finds none is not laid and the gate stays a gate onto nothing.
- The model's wall for the village was cobblestone at 5 each time it was asked: what a task with
  another wall in mind gets was not asked.
- A settlement of the planner's own page is no agent's to build (own3); its wall is built in admin
  mode.
- A town's districts are as before: their wall is the town's.
- The composition's repair call for a zone note over 200 characters (10 of the 13 compositions of
  2026-12-15 asked twice) was not this round's: mended in znote1 (`docs/phases/znote1.md`).
