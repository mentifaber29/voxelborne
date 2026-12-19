# own3: an agent takes up no plan that is not its task's, and waits for the planner's model

2026-12-15. The owner's words: "this is a bug and must not happen under any circumstances. Raise the timeout; in itself
there shouldn't be one. Also, just any old plans that come from other worlds must not simply be taken. Even if there
were no build tools, he shouldn't simply pick just any plans. He should do the task he was given."

## 1. The case

`runs/2026-12-15_agent_Toby.jsonl`, an agent launched from the Control page on pool server 1 in a new world
(`world-3ec5763e80d88925`), the planner and `/v1` started by the supervisor (ctl6). The owner in chat: "build a fishing
village here with 10 buildings, including a massive church, a huge town hall, a market square and a horse
stable". The task was routed right (building, settlement).

1. `plan_settlement` three times, each "the planner at http://127.0.0.1:8768 did not answer (The operation was aborted
   due to timeout)". The planner's log (`~/.cache/voxelborne-supervisor/programs/planner.log`): the compose call
   answered in 39.0, 34.2 and 30.5 s (gpt-6.2-sol, about 2,400 output tokens). The agent's client gives up at 30 s
   (`PlannerClient`, one limit for every request), the tool then drops the settlement it had asked for, and the
   planner's finished composition failed at `store.replace_plots` with `sqlite3.IntegrityError: FOREIGN KEY constraint
   failed`: its plan was gone.
2. `work_packages` then listed two open packages, `beach-restaurant` at (151, 61, 53) and `shore-lookout` at
   (135, 61, 43): "Dieter's settlement" of 2026-12-08, the beach village of another world, which the planner's
   database still held. It has no channel (it is of before eyes1), so eyes1's rule, which left out what another
   world's channel named, let it through; and w11's `goOn` took it up as "the settlement asked for before".
3. The model wrote, in German, "I'll carry on with the existing coastal project. Another village on top would probably be a bit much village",
   took the restaurant's package and built it (522 cells placed when looked at) 650 blocks from its owner, in a world
   that never had that village. The fishing village was not planned.

## 2. The change

- **No limit on a model's answer** (`src/build/planner.ts`, `callLong`). The POSTs whose answer is the planner's work
  are waited for with no limit of the agent's side: the survey (`POST /settlements`), the composition
  (`/plans/<id>/compose`), the roads, the release, and a town's `POST /towns`. Node's fetch gives up after five
  minutes without headers whatever it is told, so these go through `node:http`. What ends such a wait: the planner's
  answer, the planner's own limit for its model (`PIPELINE_PLANNER_LLM_TIMEOUT_SECONDS`, 300 s a try) or the
  connection. Every other request keeps its 30 s.
- **Only this world's settlements** (`src/build/packageTools.ts`). Where the agent knows its world:
  - `ofThisWorld` shows the packages of the settlements the agent or another of its process asked for or went on
    with, and those of settlements whose channel names this world. A settlement that names no world (of before eyes1,
    one made on the planner's page) and a town's district of another process are left out. The list is an allow-list
    now (`thisWorld`): when the planner's settlements cannot be read, nothing unknown is shown.
  - `heldPlan` goes on with no settlement that names no world, on asked ground or elsewhere.
  - `goOn` (a task that asks for its packages with no settlement, w11) goes on only with a settlement asked for under
    this agent's own channel. Another agent's settlement of this world is gone on with only by `plan_settlement` on
    its ground (two plans cannot share ground), as before.
- With the eyes off (`PackageToolsOptions.eyes: false`, a test's knob) and for an agent whose world is not known,
  everything is as before.

No model-facing text changed.

## 3. Tests

- `src/build/plannerLongOwn3.test.ts`: against a real HTTP server that answers after 300 ms, with the client's limit
  at 60 ms: the ordinary call fails, the long one answers; an HTTP error and a lost connection are still errors.
- `src/build/settlementEyes1.test.ts`: a settlement with no channel is not gone on with and its packages are not
  listed (plan anew on its ground; `work_packages` with nothing of its own); with the eyes off as before; an agent
  with no settlement does not take up another agent's settlement of its world, whose packages it is still shown.
  eyes1's test of a channel-less settlement "gone on with as ever" is turned round.

Not run in a game; no run with a model.

## 4. Open

- A settlement made on the planner's own page has no channel: no agent that knows its world is shown its packages any
  more. Building such a settlement with agents needs the page to name a world; not built.
- An agent with no settlement of its own is still shown the open packages of other agents' settlements in its world
  (a teammate of another process that helps, ag2). A model whose own plan failed could take one of those instead of
  saying that its task failed. Not seen; the listing does not say whose a package is.
- A task taken up again after a restart goes on with the agent's own unfinished settlement of this world, whichever
  task asked for it: the settlement does not record its task.
- The old settlements are still in the planner's database (`Dieter's settlement`, two districts of MrBob's town);
  nothing removes them. The package Toby took in the case's run is his until that run ends or the task is called off.
- A planner that takes connections and never answers holds `plan_settlement` until the task is stopped; a stop does
  not cut the request itself.
- A planner whose compose fails after its agent dropped the settlement still answers with a bare 500 (the foreign key);
  with no limit on the agent's side the order no longer comes about.
