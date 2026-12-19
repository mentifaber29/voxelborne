# Round ct2: the agent's tools for a town in districts

Branch `claude/city-districts-8d0e17`, on top of ct1 (`590f5b97`). Design:
[docs/plans/town-districts.md](../plans/town-districts.md). Second of four rounds: what an agent
needs to plan a town, to be a district's site manager and to write to the other managers. Not
pushed, `main` untouched.

## 1. What was built

| File | What |
| --- | --- |
| `src/build/townTools.ts` | `TownTools`, a tool handler beside the package tools: `plan_town` (the planner names and lays out the districts; the asker is the first one's site manager; a town of its own that is not built is gone on with, not planned twice), `plan_district` (the planner gives the next district without a manager, or the one held; refused further than 24 blocks from its middle; planned where the manager stands; then built as a settlement), `message_manager` (to one site manager or all, through the planner). The town's news comes by code (`pending`, `context`): a district planned or built, a new manager, a message. The asker's `finish` is held while the town is not built; a manager's once while a district has no manager. `managerGoal` is the sentence that is a site manager's whole task. |
| `src/build/worldEyes.ts` | The eyes: a loop that fetches the planner's questions about a district's ground (`/api/world-relay/<channel>/next`), answers them with the world API's own code and posts the answer. No port is opened; the planner knows no address of an agent. |
| `src/build/worldApi.ts` | The world API's answers apart from the server that sends them (`worldApiAnswerer`; `startWorldApi` serves the same over HTTP, unchanged). `teamWorldReader`: several bots' loaded chunks as one reader. |
| `src/build/packageTools.ts` | `followPlan` (a district's plan is this agent's settlement from now on); a settlement knows the town it is a district of, and tells the team's other processes; with a district followed, `work_packages` lists that district's packages only (the agent's own, or its site manager's for a builder); a district's plan is never adopted as "a settlement of before"; `plannerTaskTools` adds the town tools for a task routed to `town`, never for a sub-agent. |
| `src/build/planner.ts` | The town's types; a caller's own abort signal on a request. |
| `src/build/goals.ts` | `isTownGoal`, the rules behind the group: a site manager, a town's id or the town tools named; or a settlement's goal that names districts or a city or more than 40 buildings. A city is a settlement to the rules now. |
| `src/brain/router.ts` | The group `town` (needs `settlement`): what it adds, which tasks need it, which only look like it. |

Each site manager's process also keeps the planned ground of the town's other districts clear
(`keepClear`, read from the planner every minute): a builder's chest at the edge does not land on
a neighbour's plot.

## 2. What does not change

A task that is not routed to `town` gets exactly the tools it got: the settlement's tools come
first in a town's list too, and the request snapshot (`llm/openaiRequests.snapshot.json`) is
untouched. A sub-agent never gets the town tools, whatever its part is routed to. The world API
over HTTP answers as before (its tests pass unchanged).

## 3. Tests

`npm run typecheck` clean. `npm test`: 3,087 of 3,095 pass; the failures are the three known
`src/supervisor` ones on macOS and `src/container/portForward.test.ts` ("bytes pass in both
directions"), which passes alone (9 of 9) and failed once under the whole suite's load.

`src/build/townTools.test.ts`, 11 tests against a planner double, no server, no model: the tools
strict; `plan_town` (the answer's words, what is sent, the other managers' start asked for); no
second town over an unbuilt one; `plan_district` refused 300 blocks away, planned on the spot,
asked again without a second plan, a failure that says why; a second and a third manager; messages
both ways and the town's news; a task taken up again; a district's packages its own team's; the
eyes (a survey answered from loaded ground, a capture of ground no bot has loaded answered with
the world API's `not_loaded`); which goals and which agents get the tools. Two more assertions in
`src/brain/router.test.ts`.

## 4. Measured: the router

`npx tsx --test src/brain/router.series.ts`, `openai:gpt-6-luna`, 205 labelled tasks (192 of
before, 7 towns and site managers' tasks, 3 villages that are no town, 3 parts of a site
manager's task), 1.4 s a call, 51 s a run:

| Run | Wording | Right | The one wrong |
| --- | --- | --- | --- |
| 1 | first | 204 of 205 | a builder's part ("Build the work packages of the harbour district ...") got `town` |
| 2 | the group's `not` names a builder's part | 204 of 205 | "Build a covered fighting stand near the second spawner" got `building` (a task of the line's texts, right in runs 1, 3 and 4) |
| 3 | as run 2 | 205 of 205 | |
| 4 | as run 2 | 205 of 205 | |

The wrong answer of run 1 would have done nothing: a sub-agent gets no town tools in code. The
wording was sharpened all the same, since the group's text is what the model reads.

## 5. Open points

- The words of `plan_town`, `plan_district` and `message_manager` are measured only in a run with
  a model, which is round ct4 and waits for the owner's go.
- A site manager's eyes are its own bot. The builders of its process can be added as readers
  (`TownToolsOptions.readers`); round ct3 wires them.
- `plan_district` waits up to 20 minutes for the planner; the loop's program limits do not apply
  to a tool call, as for `wait_build`.
