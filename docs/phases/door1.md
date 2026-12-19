# Round door1: a building whose planned entrance side the ground does not give gets another side, not a refused plan

Seen in the owner's fishing village of 2026-12-15 (`runs/2026-12-15_agent_Toby.jsonl`, the
task "Build a fishing village here with 10 buildings, including a massive town hall, a huge church
sized for 100 people, a horse stable, a market square, and a wall around the entire village."). The
agent said three times in the game's chat that its plan had failed. The owner: "he just said the first one
had failed while planning, look at what went wrong", and to the finding: "yes, build it in".

## The case and the cause

`plan_settlement` was called four times, a few blocks apart; the first three ended at the release:

| Turn | Middle | The planner's refusal |
| --- | --- | --- |
| 6 | (-488, -210) | `entrance_unreachable`, keys `town-hall`, `market-hall` |
| 9 | (-481, -210) | `entrance_unreachable`, key `market-hall` |
| 11 | (-498, -220) | `entrance_unreachable`, key `church` |
| 13 | (-513, -220) | released: ten buildings on 91 by 91 blocks |

Each refused plan was dropped whole (`DELETE /settlements/{id}`), so each cost its compositions for
nothing: eight of the planner's model's answers in all, each composition having been asked twice (the
repair call for a zone note over 200 characters, which is not this round's).

The cause is in what the composition answers and how the planner reads it. The composition names a
facade for a building ("south", for the three above: the side toward the market square it had in
mind). The planner's `resolve_entrances` (`pipeline/src/settlement_planner/service/planning.py`)
treats a named facade as a promise: it looks for the step before that side only, and when a road
cannot reach it the building has no main entrance. With `auto` it tries all four sides, a dry one
before one at water. The release then refuses every plan with such a building, rightly: a building
nobody can walk into is no building.

The stored surveys and compositions of the three attempts are still in the planner's blob store
(blobs outlive a deleted settlement). Replayed through the planner's own service, in-process and with
the stored answer in place of the model
(`~/.cache/voxelborne/review-tools/replay_plan.py`), each refusal comes again exactly, and the
reasons are ordinary ground: the step before the town hall's south door lay outside the surveyed
area, and a bank rose four blocks over the market hall's and the church's south side. In each plan
another side of the same building was reachable.

## The change

`PackageTools.planSettlement` (`src/build/packageTools.ts`), after the buildings that found no place
are dropped and before the roads: every placed building the planner answers with an entrance and no
resolved side

- is asked for again with the side left to the planner (`PATCH /plans/{id}/plots/{key}` with
  `entrance: { side: "auto", alignment }`, the planner's own word; the alignment stays). Resolved, the
  answer's notes say `<key> has its main entrance on its <side> side, not on the <wanted> side it was
  planned with: no road reaches that side on this ground`;
- and where no side is reached (or the side was `auto` already) it is left out, as a building that
  found no place is, with `<key> was left out: where the planner placed it, no side of it has ground
  a road reaches (water, or ground more than three blocks over or under its floor)`.

`PlanView`'s plots carry `entrance` (`PlotEntrance` in `src/build/planner.ts`: `side`, `alignment`,
`resolvedSide`). A planner that answers a plot without it (one of before the planner sent it) is as
before the round: nothing is asked and the release decides.

The planner is not changed: a facade named on its own page stays a promise, and its release still
refuses a building with no entrance. The composition's instructions are not changed either: where the
door should be is the model's to say, and the ground's to overrule.

The two notes are model-facing text. They say what happened to a building the model asked for and
were not measured with a model: no call follows from them but the next ones the task has anyway.

## Measured

The three refused plans replayed through the real service (no model: the stored composition is the
answer), each with the tool's steps before and after the round:

| Plan | Without the round | With it |
| --- | --- | --- |
| Turn 6 | refused: `town-hall`, `market-hall` | released, 10 buildings; both entrances on the north side; 9 roads and a bridge |
| Turn 9 | refused: `market-hall` | released, 10 buildings; its entrance on the north side; 14 roads |
| Turn 11 | refused: `church` | released, 10 buildings; its entrance on the north side; 14 roads |

So the first call of the three would have been the village. A fourth composition, asked of the real
model for swall1 on the ground of turn 9, placed a church and a market hall with no entrance on their
south side as well; both got their west side and the plan was released with all ten.

## Tests

- `src/build/settlementDoor1.test.ts` (3): a building with no entrance on its planned side is asked
  for again with `auto` and the note names both sides; one that no side of is reached is deleted and
  said; plots without `entrance` are not touched.
- `npm run typecheck` clean; `npm test` as in `docs/phases/swall1.md` (the two rounds were checked
  together).

## Open

- Not seen in a game or with an agent: the running planner and agent of 2026-12-15 were the code of
  before.
- The side the planner picks is the first that is reached, dry before wet: a church's door can end
  up on its long side, away from the square the composition had in mind. The design service is told
  the side and drafts the building for it.
- A building left out leaves the settlement one short of what was asked; the notes say so and
  nothing plans it anew elsewhere.
- A building whose entrance is reached at the composition and lost when the roads are laid (another
  building's road band over its step) is still the release's to refuse.
