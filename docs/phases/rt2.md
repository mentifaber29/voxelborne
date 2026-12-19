# Round rt2: the knowledge packs are marked per plan step, by a model

The second round of the rebuild the owner asked for on 2026-12-13 (no fixed word list decides any
more, the lists stay as the net; `docs/phases/rt1.md`). His design for the packs:

> Per plan step: which knowledge packs fit. One small router call when a new plan step becomes
> in progress (not every model call), reading the task plus the step's title. The marks go as one
> line appended to update_plan's result (cache holds). After a compaction the digest at context
> start marks the current step's packs. Goal-word marks become fallback only. Dimension marks stay
> in code.

## The case

Which packs "fit this task" was decided once, at a context's start, by the goal's words against
each pack's `goals:` list (`PackLibrary.fitting`), with a `before:` rule for the packs of an
earlier part and the opener test `taskPart` for where the ask ends. In the 25 whole runs of
tobyclara2 (2026-12-11, "Kill the ender dragon. ..."):

- `end_fight` and `stronghold` were marked from minute 0, hours before either was due; 9 runs read
  5 or 6 packs at once in their first minute;
- `obsidian` was never marked (the goal has no "nether" in it, so `before: nether` never held),
  and 8 of 25 read it before `mc.castPortal`;
- all 6 runs that reached the End read `end_fight` in the minute they arrived: the mark of the
  place, which is code's and stays.

A German goal, or "complete minecraft", marked nothing at all.

## The change

- **The step router** (`src/brain/stepRouter.ts`): one short call of the router's model (the task
  router's client: `BRAIN_ROUTER_MODEL`, else the working model) that is told the task (and the
  larger task it is a part of), the plan with the step that starts marked, where the bot is, and
  the packs there are by id, title and "for" line. It answers with the strict tool `mark_step`
  (`reason`, `packs`). 8 seconds at most (`STEP_TIMEOUT_MS`); the working model waits for it.
- **When** (`Brain.stepNote`, `src/brain/loop.ts`): after a tool call, when the step worked on
  (`Plan.currentIndex`: the first in progress, else the first not done) has another title than the
  one last said. That is a plan stored by `update_plan`, and also a check of code that finished a
  step during a program, which makes the next step the one worked on with no `update_plan`. A
  title asked once in a task is not asked again. With no step router, and for the same step,
  nothing is awaited.
- **What the working model reads**: one line at the end of that tool's result, naming the step's
  packs that are not in the conversation yet (`stepLine`):
  `For the step you are on now ("<title>") the knowledge pack "nether" has the facts: read it with recall and its name (recall("nether")) before you work on the step.`
  A step that needs no pack, or only packs already read here, adds nothing: that result is as
  before, byte for byte. The system prompt is unchanged, so the cached prefix holds.
- **The digest** (`packsDigest`, `PackLibrary.fitting` with `step`): where a step router decides,
  the goal's words mark nothing. A first context has no step yet and so no mark but the place's
  and a tool group's pack; after a compaction, and in a task taken up again, the packs of the step
  in progress are marked `[fits this task: your plan's step "<title>"]`. They are kept in the plan
  file (`SavedTask.stepPacks`), so a context made anew asks nothing. The mark of the place ("you
  are in the_end") and a `when:` pack's group are code's, as before.
- **The lists are the net**: a call that failed, timed out or was refused by the budget gets the
  packs the step's title names by the packs' `goals:` words and `before:` (`StepAsk.fallback`), and
  the trace says so (`by: "rules"`). A process without a router (`BRAIN_ROUTER=rules`: an eval run
  until rt3, a unit test) has no step router: the goal's words mark the packs at a context's start
  as before, and nothing else changes.
- **Who gets it**: every agent whose process has a task router (`TaskRouting.step`): a root agent,
  a sub-agent's part (`partRouter` tells the task it is a part of), a team's worker processes, a
  director's workers (told the whole task).
- **The trace**: `brain_step_packs` (the step, its index, the packs named, the ones said, who
  decided and why, the call's usage and time; `asked: false` for a title known already), beside
  `brain_pack_read`.

**rt2b** (the same day, found while reading the eval's wiring for rt3): `npm run agent` wrapped its
router in an object of its own to say each task's route on the console (`src/brain/cli.ts`), and
that object had no `step`: its root agents would have got no step marks, their sub-agents in worker
processes would. The wrapper is `announcing` in `src/brain/router.ts` now and passes the step's
call on; a test holds it.

## Model-facing text

New: the step router's instructions (`stepPrompt`), its message (`stepMessage`), `mark_step`, and
the line `stepLine` in a tool result. Changed: the digest's mark where a step router decides
(`your plan's step "<title>"` in place of the goal's words; none in a first context). The system
prompt is not changed: its line "The digest lists them and marks the ones that fit your task"
still holds for a context made anew, and `src/brain/prompt.ts` was another session's at the time.

## Tests

`src/brain/rt2.test.ts` (10): the call's schema, instructions and message; the answer held to the
packs; never in the way (no call, a failure, a slow call, the budget); the line; the marks with
and without a step; the loop: one call when the step changes, the line at the end of the result
that changed it (a plan stored, a program's check), nothing for the same step or a pack already
read; all as before without a step router; a step router that throws; the digest after a
compaction; a task taken up again from the plan file; an agent's router and a part's.

## Measured (the real model, openai:gpt-6-luna; no agent in the game)

`src/brain/stepRouter.series.ts`: 69 labelled steps of 21 plans: three plans of whole runs as the
working model wrote them (tobyclara2 runs 1, 2 and 4), a German one and two of vague titles
("Preparation" in German, "Preparations", "Nether", "The End") for "Kill the ender dragon." in German,
"complete minecraft" and "play Minecraft through" in German; short tasks (a diamond, obsidian, pearls, a bow and arrows,
the stronghold under the ocean, a ride, food, blaze rods, the End fight); steps that need none; two
parts of a dragon run. Labels: packs a step must get, packs it must not get (the End's and the
stronghold's before their steps, the bow's on the way to the End: 11k), exactly none where plain.

| Instructions | Runs | Wrong of 69 |
| --- | --- | --- |
| first text | 3 | 0, 1, 0 (the step that casts the portal got "nether" and "caves", not "obsidian") |
| final text (both packs named where two are for the work; no "arrows for the dragon") | 3 | 0, 0, 0 |

(One more run before these had a miss that was the label's: "Find the lava pool" with the pool
"nearby" needs no pack.) What it names, read once in full: the first steps of a dragon run get
"food" or none, never the End's packs; "Vorbereitung" between the tools and the portal gets
"food" and "nether"; the cast gets "nether" and "obsidian"; "Letzte Vorbereitungen" before the
dragon gets "stronghold" and "end_fight". A call takes 0.7 s and 1,700 input tokens, all but about
100 cached.

## Not tested, open

- No run in a game yet: whether the working model reads the pack the line names, and at which
  step, is what the evals after rt3 show.
- A first context marks no pack by the task's words: a short task whose pack informs the plan
  itself ("Obtain 10 obsidian") gets its mark with the first stored plan, after it planned. The
  packs are listed with their "for" lines all the same.
- The step is known by its title: a step renamed is asked about again (one more short call), and
  two steps of one title share an answer.
- `taskPart` and the `goals:` lists are still what a process without a router uses.
