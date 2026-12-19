# Round site5b: a take-down is a task of the building group

Directly on `main`, in the owner's session of 2026-12-10/11, right after site5. Other sessions worked in the same checkout at
the same time; this round's commit holds only its own hunks.

## 1. The case

site5 gave the building group a tool, `build_take_down`, and its refusal at an own box names it. The tools a task gets are
the task router's word (`src/brain/router.ts`, w10): the building group's entry spoke of putting a building up only, and the
rules of before (`src/build/goals.ts`, the router's fallback and an eval run's) know verbs of building only. An owner's
"tear your house down" (said in German) would most likely have been routed without the group: no `build_take_down`, `mc.mine` refused at the
box with words that name a tool the agent does not have.

## 2. The change

- `TOOL_GROUPS` building (`src/brain/router.ts`): `adds` names "a building the agent built taken down again by its plan",
  `when` "also to tear down a building the agent built itself". Model-facing (the router's instructions are made from the
  list).
- `src/build/goals.ts`: verbs of taking down (`TAKE_DOWN_VERBS`: tear, demolish, dismantle, raze, and the German verb for
  tearing down in its forms, ...) with a building as object make a building task, and with a settlement as object a building
  task too, never a settlement's planning (the German verb for dismantling, made of the verb for building, was a verb of
  building already).
- Labelled tasks: three take-downs for the building group in `src/brain/router.series.ts` ("Tear down the hut you built.",
  "Tear your house on the beach down again." in German, "the house you built by the lake is in the way, take it down again"), and two that
  must stay without it ("Get 20 logs, from trees and not from the houses.", "Take the planks out of the old shipwreck.");
  five take-downs in `src/build/goals.test.ts`.

## 3. Tests

Unit: `goals.test.ts` and `router.test.ts` 12 of 12; `npm run typecheck` green; `npm test` 5283 of 5290, the three supervisor
tests red as on HEAD.

Series (`npx tsx --test src/brain/router.series.ts`, the router's model `openai:gpt-6-luna`, 233 labelled tasks, about 40 s
and 456k input tokens a run, nearly all cached), three runs: 233 of 233, 232 of 233, 233 of 233. The one miss: "Build a covered
fighting stand near the second spawner" (a text of the line, labelled none) got the building group once; single misses of
that kind came before (219 of 220 in two of four runs after sub3). The five new labels were right in all three runs.

## 4. Open

- "Take it down" with no building named and nothing before it (a chat line after a talk about the house) is the chat
  model's goal sentence to route; not labelled.
- Not run with a model in the game.
