# Round rt3: an eval run asks the task router, as `npm run agent` does

The third round of the rebuild the owner asked for on 2026-12-13 (`docs/phases/rt1.md`). His word
on the building lists (`src/build/goals.ts`): the evals must run on the router by default too, the
rules only as the fallback.

## The case

Since w10 `npm run agent` asked the task router (`BRAIN_ROUTER` unset: `model`) and an eval run
did not (unset: `rules`), "so that a measured run changes only on purpose". So every eval measured
the word lists, which the agent a user starts never asks: the building words of
`src/build/goals.ts`, the pattern for "use N agents", since rt1 and rt2 the dragon words and the
packs' goal words. A team's members in an eval (`w16` to `w23`) had no router at all, whatever the
setting said.

## The change

- `routerOf` in `src/eval/agents/brainAgent.ts`: unset is `model` (`EVAL_ROUTER_DEFAULT`). An eval
  run now has the router's call per task (tool groups, the number of agents, the dragon run: rt1),
  its call per plan step (the packs: rt2), and before a planning step the owner's lines since read
  by the model (sub4). `BRAIN_ROUTER=rules` gives a run of before: the goal's words decide all of
  it and no model is asked beside the task's.
- A team's members get the router too (`teamSession`).
- The word lists are read only where they were the net already: `routeByRules` under a failed call,
  and `routed(route, ...)`, `closedGroups`, `setBuildingTask`, `GOAL_TESTS` where there is no route.
  Nothing in `src/build/goals.ts` changed.
- `.env.example`, `guide/reference/settings.md` and `AGENTS.md` say the one default.

## Model-facing text changed

The router's instructions, three spots, each a case of the series that missed with rt1's text (the
first two missed with the text of before too, less often):

- the building group's "not needed for": "a cover or a stand to fight from" beside the blaze cage
  ("Build a covered fighting stand near the second spawner" got the build tools in 6 of 8 runs of
  rt1's text, 2 of 5 of the text before);
- the building group's "needed when": "also to have the build pipeline design one for a place,
  built afterwards or not" ("Have the build pipeline design a cottage for this ground." got none
  in 2 of 8 runs of rt1's text, 1 of 5 of the text before, and 3 of 3 once the fighting cover was in);
- the number of agents: `"use 3 agents" is 3, also where the sentence speaks of sub-agents beside
  it ("build it with sub-agents: use 2 agents" is 2)` (`bw6-settlement-2` was read as 3 once).

## Tests

`src/eval/rt3.test.ts`: the default, `rules` by hand, a wrong value refused, the step's call there.

## Measured (the real model, openai:gpt-6-luna; no agent in the game)

`src/brain/router.series.ts` now makes the 29 scenario goals that are made from the run's place
(all building scenarios, the sub-agent ones, `w2`, `k6`, ...) as a run makes them, so all 114
scenarios with a goal of their own are in it, each held to what the words gave it: its groups,
its number of agents (`agentsAsked`), no dragon run but the nine. 310 tasks.

| Instructions | Runs | Wrong of 310 |
| --- | --- | --- |
| rt1's text | 3 | 1, 2, 1 (the fighting stand each time; `p2-depth-two` 3 agents once) |
| with the fighting cover | 3 | 1, 3, 1 (the design-only cottage each time; `p2-depth-two` and `bw6-settlement-2` 3 agents once) |
| the final text | 3 | 0, 0, 1 (`p2-depth-two`: 3 agents) |

`p2-depth-two`'s goal says "Use 2 agents, two levels deep: you make the iron ingots, and one
sub-agent of yours gathers the logs and the coal; its goal says "use 2 agents" ...": three agents
work on it, and the model reads 3 in about one run of four where the pattern read 2. The scenario
counts on 2 at the root (its comment in `src/eval/scenarios/spawn.ts`).

## Not tested, open

- The eval runs of this rebuild are rt8's (`docs/phases/rt8.md`); no scenario was run for this
  round alone.
- Every measurement of before rt3 was made on the rules. A scenario whose result moves with the
  router is to be compared with `BRAIN_ROUTER=rules` on the same code before it is taken for a
  regression. Known to differ: a first context marks no pack by the task's words (rt2), and
  `p2-depth-two`'s number above.
- One more short call per task and per plan step in every eval run (0.7 to 0.8 s each, on the
  working model unless `BRAIN_ROUTER_MODEL` names a small one), in the run's ledger.
