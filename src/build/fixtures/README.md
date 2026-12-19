# Schematics for the build tests (round w1)

Written by the build pipeline in `pipeline/` (Sponge v2, DataVersion 3465, Minecraft 1.20.1), copied
here so that the tests do not depend on its scratch output:

| file | from | what |
| --- | --- | --- |
| `house-draft.schem` | a draft run of the pipeline (scratch output, not kept): "a small medival house setting on top of ..." | an LLM draft, 32x32x32: a small house of cobblestone, terracotta, logs, glass panes and spruce stairs on a hill |
| `castle-draft.schem` | a draft run of the pipeline (scratch output, not kept): "a medival castle with a moat and drawbri..." | an LLM draft, 32x24x32: stone bricks, planks and a moat of water |
| `composed-result.schem` | the pipeline's result of one run (scratch output, not kept) | a finished result, 18x15x24: the draft composed with the captured world, full block states (stairs, fences, panes, lantern, logs, a double slab, water) |
| `world-snapshot.schem` | the world snapshot of the same run (scratch output, not kept) | what the Fabric mod the pipeline began with (a separate project, not in this repository) captured before an apply, same box: an unnamed root, other field order |

Added in the hands' fixes after w5b (2026-11-18):

| file | from | what |
| --- | --- | --- |
| `stone-cottage.schem` | run 3 of `bw5-settlement` (`docs/phases/w5b.md`), the planner's package `pkg_b72b0bba1d166419`, cut to the house: x 15..23, y 13..19, z 15..21 of the package's box | the drafter's (gpt-6.1-sol) cottage, 9x7x7: cobblestone and oak planks, a gable roof of oak stairs with slab eaves, glass panes, an oak door, torches; the ground in the box as dirt, its water as dirt, plants left out (DataVersion 4671) |

Added in round w2d (2026-11-19):

| file | from | what |
| --- | --- | --- |
| `oak-cottage.schem` | run 6 of `bw5-settlement` (`docs/phases/w5c.md`, section 5), cottage-two's building package (`pkg_43f90b5935c404ef`, its blob `e1f4d8ec…`), cut to the house: x 0..7, z 1..9 of the package's box, the cells the package left as they were (`mcagent:unseen`, the room inside) as air | the drafter's (gpt-6-luna) cottage, 8x7x9, 360 blocks: two layers of cobblestone, walls of logs and glass panes, a flat ceiling of oak planks on a rim of logs lying along the walls, a roof of oak stairs and planks, lanterns, a doorway without a door (DataVersion 4671) |

## Saved settlements (`settlements/`, 2026-11-19)

Whole settlements that real runs planned and drew, kept so that a test builds them again without a
model or the planner (`src/build/testing/settlementFixture.ts`, `src/build/settlement.itest.ts`).
Each folder holds:
- `plan.json`: where it came from, the settlement's description, the models, the ground's corner,
  and the packages in the planner's order with their places;
- `ground.schem`: the world before the first build, cut to the packages' boxes, 4 round, 6 below and 2 above;
- one `.schem` per work package, as the planner handed it out (only the cells it changes; the rest
  `mcagent:unseen`).

Save another one from a settlement run's folder:

    npx tsx src/build/testing/saveSettlement.ts runs/<run>_settlement-run_s<n> <name>

| folder | from | what |
| --- | --- | --- |
| `run7-two-cottages` | run 7 of `bw5-settlement` (`docs/phases/w2c.md`), plan `plan_ac252d5b40d45461` | "Two small rustic cottages of cobblestone foundations and walls with spruce plank accents, spruce doors, glass panes, and warm lanterns, with a simple gravel road connecting them", composed and drawn by gpt-6-luna: two foundations, two cottages of 9x6x9 and 8x7x9 (291 and 410 cells to do), a road piece of 3; the ground 27x16x18, 3,688 blocks |

## Goal texts (`goals/`)

`line-texts-with-build.json`: 130 goals, milestone titles and sub-agent parts of real runs that have a word of
building and are no building task. `src/build/goals.test.ts` holds each to no building goal, and
`src/brain/router.series.ts` asks the router about every third of them.
