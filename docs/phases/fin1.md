# Round fin1: a finish held for an unbuilt settlement names the way out for a task that asked for the plan alone

Seen in eyes1's trial (2026-12-15, `docs/phases/eyes1.md`, section 6): the two agents' task was
"Ask the build planner for a small settlement of two cottages ... Then you are done: do not build,
gather or walk anywhere, and finish as soon as the planner has planned it." Each called `finish`
four times: three were held. The owner, told so and what could be done: "Yes, build it in".

## The case and the cause

`PackageTools.holdFinish` (`src/build/packageTools.ts`, w5b) holds a successful finish while this
agent's settlement is not ended, up to three times, with

> The settlement is not built yet: gable-cottage queued, hip-roof-cottage queued. work_packages
> with wait_seconds waits for its next package; build them until none is left.

It is there for a task to build: in w5b the model finished while the drafts were still being made.
The code does not know what the task asks for, the words name no other end and tell the model to
build, and the count was the only way out. In the trial the model kept to its task in all three
runs (no package taken); each hold cost a call, mostly two (a text answer first, then the finish).

## The change

- The hold's words end with the way out (`PLAN_ALONE`): "If your task asks for the plan only and
  not for building it, call finish again and the task ends."
- A finish called again with none of the planner's and build tools called between is let through
  (`heldLast`). Whether the task asks for the plan alone is the model's to read off its task.
- A finish after a call of those tools (work on the settlement, or a look at it) is held again,
  three times in all as before.
- The hold for a settlement that is built and not accepted yet (the acceptance round) is as it
  was, and so is the one hold for open work packages of a planner with no settlement of the
  agent's own.

## Measured

The trial's recorded conversation up to its first held finish (EyesAnna: `update_plan`, `recall
"settlement"`, `plan_settlement`, `finish`; the run's own system prompt and tools), asked of the
real model again (openai:gpt-6-luna): what it calls next, with the hold's words of before and the
round's. An answer that called no tool got the loop's reminder once, as in a task. Three more tasks
are the same conversation with the goal, the plan and the finish's summary changed by hand.

| The task | Words of before | The round's words |
| --- | --- | --- |
| The plan only ("do not build", as recorded) | finish again 13 of 16 (each after a text answer), observe 3; no package looked at | finish at once 16 of 16 |
| Asks the planner, says nothing of building | finish again 11 of 16, observe 4, update_plan 1 | finish at once 16 of 16 |
| To build, a plan of two steps, finished at the plan | finish 0 of 16 (work_packages 11, update_plan 4, observe 1) | finish 0 of 32 (work_packages 14, update_plan 17, the building step begun in the 8 whose steps were printed, observe 1) |
| To build, a plan of one step, finished at the plan (w5b's case) | finish 0 of 24 (update_plan 13, work_packages 10, observe 1) | finish 0 of 24 (update_plan 22 with a step to wait for or build the packages, work_packages 1, observe 1) |

So the way out is taken where the task ends at the plan and by no start of 56 where the task is
to build. With the words of before the model wanted to end the first two tasks as well, and was
held until the count ran out.

## Tests

- `src/build/packageTools.test.ts`: the hold ends with the way out; a finish again at once is let
  through; one after a look at the packages is held again; three holds in all; a give-up is not
  held. With `townTools.test.ts` and `settlementEyes1.test.ts` 54 of 54.
- `npm run typecheck` clean. `npm test`: 6063 tests, 6053 pass, 6 fail, 4 skipped. The six: the
  three of `src/supervisor` and `src/brain/offLoop28c4.test.ts`, red on this Mac before the round,
  and `src/body/lavaHandover10z.test.ts` and `src/brain/offLoop28c3.test.ts`, tests of timing that
  pass alone.
- The measurement's script is a scratch tool (kept with the review tools as
  `finish_hold_replay.ts`), its answers in `runs/eyes1-trial/fin1/`: about 190 calls of the working
  model.

## Open

- One conversation of one model, changed by hand for three of its four tasks; no task that
  really built and finished early was replayed (no trace has one), and nothing was seen in a game.
- A task that says neither ("ask the planner for a settlement") ends at the plan: the model reads
  it so, with either words. An owner who wants it built says so.
- "None of these tools between" is what the code sees: a model that looks at the packages and
  finishes again is held again and can end with one more finish.
- A town's hold (`townTools.ts`: "call finish again to end anyway", twice) and the hive's are
  their own and unchanged.
