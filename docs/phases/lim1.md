# Round lim1: no limit of the code's own on an owner's task

The owner, 2026-12-08, after the beach village's task had ended at "limit: turn limit of 300 reached" (300 turns, 102
minutes, 17.4 M input tokens) with its tower, 7 by 7 and 18 high, not begun:

> I don't want any limit on turns for the model either, that limit comes rather through the number of tokens, which I
> set, but nothing like that should exist in the code

## Before

`DEFAULT_LIMITS` in `src/brain/loop.ts`: 300 turns, 30 M tokens, two hours, for every loop that is given nothing.
`npm run agent` gave nothing, so every task of an owner ended there, whatever the owner's budget said. An eval run gives
its scenario's budget (`limitsForBudget`).

## The change

- `src/brain/loop.ts`: `LimitsGiven` (a field left out is the default's, null is none), `limitsOf` (pure), and
  `OWNER_LIMITS`: no turn limit, and no token or time limit either. The two hours would have ended that task 18 minutes
  later, and 30 M tokens the next larger one: the owner's word is that the limit is the one the owner sets. null, not
  Infinity: the limits cross to a team's worker processes as JSON, where Infinity becomes null, and the line before
  would have read that as a limit of nothing.
- `src/brain/cli.ts`: the agents of `npm run agent` get `OWNER_LIMITS`; their sub-agents get their root's, in the
  process and in a worker process. At the start one line says what ends a task now: the owner's budget (the dashboard's
  Settings, tokens or dollars), or in red that none is set and nothing but a finish or a stop ends a task.
- The give-up after a death that is held "with N min of this task's time left" names no time where there is none.
- Unchanged: an eval run (its scenario's budget), a loop that is given nothing (the tests, the director's workers), the
  director's own limits (`--director`: 40 turns of its own, three hours), a program's time limit (120 s, 600 s at most).

## Tests

`src/brain/limits.test.ts`: the limits given and null; the crossing as JSON; a task of 320 turns to its finish with the
owner's limits, and the same script ended at 300 with nothing given; the owner's budget ending a task in its own words;
a program's 600 s; the held give-up's words; the line at the start. With `loop.test.ts`, `deathWatch.test.ts`,
`agent.test.ts`: 63 of 63. `npm run typecheck` clean. `npm test`: 5075 of 5080 pass; four known failures (three of `src/supervisor`, `lavaHandover10z`) and `vines19f5`'s case 126 once under the whole suite (alone 10 of 10, twice). No run with a model.

## Open

- With no budget set a task that goes in circles spends until somebody stops it. The red line says so; nothing else
  watches it.
- The director's limits and its workers' (150 turns, 40 minutes a milestone) are as they were.
- A task that ended at a limit before this round is not taken up by itself: the owner asks again (the planner keeps a
  settlement's open packages).
