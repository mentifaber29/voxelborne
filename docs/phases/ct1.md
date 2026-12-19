# Round ct1: a town at the planner, in districts

Branch `claude/city-districts-8d0e17`, cut from `rework/phase-4` at `9c7203a5` (w14). The design
the owner agreed to on 2026-11-30 ("yes, build it like that"): [docs/plans/town-districts.md](../plans/town-districts.md).
First of four rounds; this one is all in `pipeline/` (the planner), offline. Not pushed, `main`
untouched.

## 1. The case

After w14 nothing counts a settlement's buildings any more, and three things still bound a town:
one model answer names every building (16,000 tokens, about a hundred), the ground is one bot's
loaded chunks, and roads and placement cost about buildings times area in one request. The owner
asked for towns in districts, each district's buildings asked for so that they fit one answer, and
a site manager per district, each a whole agent process of its own, later one per machine.

## 2. What was built

| File | What |
| --- | --- |
| `pipeline/src/settlement_planner/town.py` | The town call: one model answer names the districts (a shared style, the main road, per district a character, a number of buildings, the district it lies against and on which side) and no building. Strict validation with a path, one repair retry, spend also when it fails. `district_prompt` makes the description a district's composition is asked with, from the town's words. |
| `pipeline/src/settlement_planner/town_layout.py` | Pure geometry: a square per district, side by side, none overlapping; three states (`sketched`, `claimed`, `fixed`); `lay_out` places every sketched one anew round the others; `resize` grows a claimed one away from what is fixed; `make_gates` sets a gate on every stretch of edge two districts share (two cells that touch, one in each). A district wider than its neighbour's edge lies as a pinwheel. |
| `pipeline/src/settlement_planner/service/towns.py` | The town as one document in the store, changed under one lock: created and laid out (`create`), given out to managers by name with a hold that ends after five silent minutes (`claim`, `seen`), and a district planned from survey to release (`_plan_district`): one composition, the fit to its buildings by placing the same program again, lanes, a main street from every gate to the focal building, release. What was cut off by a restart is said to have failed (`recover`). |
| `pipeline/src/settlement_planner/service/world_relay.py` | The ground of a district read by agents: the planner leaves its question (the world API's own request) under the district's channel and waits; an agent fetches it and posts the answer. `RoutedWorld` gives the orchestrator the relay for a settlement with a channel and the one world API for every other. |
| `pipeline/src/settlement_planner/service/routers/towns.py` | `POST /api/towns`, `GET /api/towns[/{id}]`, `DELETE`, `POST .../districts/claim`, `POST .../districts/{key}/plan`, `POST` and `GET .../messages` (the managers' mailbox), `GET /api/world-relay/{channel}/next`, `POST /api/world-relay/answers/{id}`. |
| `service/store.py`, `service/models.py` | Tables `towns` and `town_messages`; a settlement's `world_channel` (a new nullable column). |
| `service/orchestrator.py` | A build's world calls go through its settlement's channel (a context variable set round the build and an undo). Among plans that are districts the next plot is the one of the plan with the fewest plots at work, so two districts are drafted in turn; every other settlement is drafted as before, oldest first. |
| `world_client.py` | The world API's `not_loaded` is `WorldNotLoaded`, a kind of unreachable world: the plot waits and is tried again. It used to fail the plot for good. |
| `composer.py` | The repair retry is held to the buildings that already stand, as the first answer is (it forgot them and refused what the prompt offers). |
| `service/app.py` | The store is closed when the app ends. Its connection's thread is no daemon; with the towns holding the app it kept a process from ending. |
| `service/config.py` | `PIPELINE_PLANNER_DISTRICT_PLOTS` (40), `PIPELINE_PLANNER_DISTRICT_HOLD_SECONDS` (300), `PIPELINE_PLANNER_WORLD_RELAY_TIMEOUT_SECONDS` (60). |
| `pipeline/tools/town_series.py` | The town call and one district's composition against the real model, by hand. |
| `pipeline/ui/openapi.json`, `ui/src/lib/api-schema.d.ts` | Regenerated (43 paths, 79 schemas). No page uses the towns yet. |

Decisions taken while building, each different from the design's first text (the design is
brought in line):

- **A district's settlement is its rectangle and nothing more.** The design gave it eight blocks
  round it and masks for the solver and the road search. With the area being the rectangle, the
  solver and the router know no other ground, and no mask is needed.
- **A gate is two cells that touch**, one on each side of the shared edge, not one shared point.
  Each district's street ends on its own ground.
- **A gate to every district it lies against** (at least nine blocks of shared edge), not only to
  the ones the town call names: the town call has no `joins`. Five districts round a heart get
  the four spokes and the ring between the outer ones.
- **One world lock stays.** It keeps two captures at a shared edge apart. A district's survey is
  no build and does not take it.
- **Districts are given out by the planner, not by the team's board**, and the planner calls no
  agent: both so that a manager's process may run on another machine later (the owner's word of
  2026-11-30, the design's section 15).
- An answer cut off at the length limit is still an error without its tokens recorded: the client
  does not learn them. Districts of 40 stay far from the limit (below).

## 3. Tests

`pytest` in `pipeline/`: 42 new tests, in `tests/test_planner_town_layout.py` (27),
`tests/test_planner_towns.py` (14) and `tests/test_planner_program.py` (1). The whole suite passes
but for `test_a_portal_three_above_the_old_survey_descends_in_legal_steps`, which failed before
this round.

- **The round's case** (`test_a_town_of_more_than_150_buildings_is_planned_in_districts_end_to_end`):
  156 buildings in five districts (24, 34, 36, 32, 30) on flat ground, canned models. One model
  call for the town and one per district, six in all. Every plan released; no two districts share
  ground; every building and every road cell inside its own district; every gate's two cells touch
  and each is a cell of its own district's road; the heart has four gates. Planning takes 1.4 to
  5.8 s a district on this machine.
- The town call: the example in its prompt is valid; nine wrong towns refused with place and
  reason; the numbers have to add up; one repair, then failure with the spend.
- The layout: the heart on the town's place, the pinwheel, a full side, gates (touching cells,
  moved to usable ground, none at a corner), a sketched district laid out again with its gate
  kept, a claimed one growing away from what is fixed, a district boxed in, 25 districts of 40.
- Who holds what: districts given out in town order, a manager's district refused to another, a
  silent manager's district taken over with a note.
- The mailbox: to one manager, to all, not to a stranger, not one's own, "after".
- The fit: four large halls where four buildings were asked for make the heart grow and the
  sketched neighbour move, with one composition.
- The ground through agents: a district surveyed by an "agent" that fetches the question; the
  same through to a work package, with the one world API an object that answers nothing; nobody
  fetching is a failure that says what to do, with no model paid and nothing left behind.
- The orchestrator: two districts drafted in turn; two ordinary settlements drafted as before;
  `not_loaded` waits.
- A restart: the released district as it was, the one cut off said to have failed, its draft
  gone, planned again by the same manager; a planned district asked for again is not planned twice.

## 4. Measured with the real model

`python tools/town_series.py --env .env --district`, 2026-11-30, `openai:gpt-6.2-sol`, four calls:

| Call | Asked | Answer | Tokens in / out | Time |
| --- | --- | --- | --- | --- |
| Town "Saltmere" | 60 buildings | 60 in 4 districts, valid at the first answer | 1,204 / 448 | 8.3 s |
| Town "Hohenfurt" | 160 | 160 in 5 districts (30, 34, 32, 40, 24), valid at the first answer | 1,239 / 564 | 11.1 s |
| Town "Eisenhain" | 400 | 400 in 12 districts (26 to 40), valid at the first answer | 1,239 / 1,465 | 22.6 s |
| District "workers-lanes" of Hohenfurt | 40 buildings | 40 in 7 zones, valid at the first answer, the town's style in every prompt | 3,351 / 5,702 (143 a building) | 69.4 s |

The districts lay out without overlap on 237 by 169, 372 by 338 and 490 by 620 blocks. The
district's 40 buildings need 113 by 113 where the first guess is 133 by 133: no second fit. An
answer of 5,702 tokens is a third of the 16,000 the planner allows, so 40 a district has room and
the limit need not be raised. A town call costs about 120 tokens of answer a district.

## 5. Open points

- The agent's side is round ct2 (`plan_town`, `plan_district`, `message_manager`, the eyes that
  fetch the planner's questions) and the managers' processes round ct3. Until then a town can be
  planned over HTTP and nothing builds it as a town.
- A district that comes to lie against a released one without a gate towards it has no street
  there. With the heart first and the rest outward it did not happen in any test; a street added
  to a released plan would need a second plan in that settlement.
- Two districts' streets meet in cells that touch, each at its own surveyed height: on ground
  that steps at the edge that is a block's step. To be looked at in the world (round ct4).
- A district's composition is not told the ground beyond its edge. A harbour's character says
  "along the water"; whether the district has water is the place the owner chose for it.
- `GET /api/towns` reads every district's plots for its progress: fine for tens of districts, to
  be looked at before a town of hundreds is shown on a page.
