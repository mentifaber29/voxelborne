# Round ct4: a small town built by two site managers with a model

Branch `claude/city-districts-8d0e17`, on top of ct3 (`a7d650bb`). Design:
[docs/plans/town-districts.md](../plans/town-districts.md), section 14. The last of four rounds:
the owner's token run ("just take one look that everything fits together"), started after his
go of 2026-11-30 ("yes, start the test run ct4 ... but only if enough resources are available").
Not pushed, `main` untouched.

## 1. The run

`MC_SERVER=2 npx tsx src/brain/town/townBuild.series.ts` (pool server 2, started for it and
stopped again; its own planner, planner data, memory directory and dashboard port; the showcase on
server 6 ran beside it and was not touched).

- Real: two `npm run agent` processes (the second started by the first), the agents' model
  (`openai:gpt-6-luna`), the task router, the planning step of a split (`gpt-6.2-sol`), the
  planner's planning model (`gpt-6.2-sol`: the town call and each district's composition), the
  packages built in survival (`MC_VANILLA=strict`, perception `vanilla`), the streets.
- Test aids, and only these: the planner's drafter is the hut of `pipeline/tools/agents_planner.py`
  (no draft model: a floor of cobblestone, walls of stone bricks, a roof of oak planks), so that the
  materials are known; four chests with tools, food and those materials set by command near each
  district's middle once the district is planned (the owner's decision 4); the day held, the
  weather clear.
- The goal, as an owner would write it: "Build a small town in two districts here: a market quarter
  and a craft quarter, 4 small huts in all (2 in each district, none larger than 7 by 7 blocks), of
  cobblestone, stone bricks and oak planks, with plain cobblestone streets and no lamps. Use 2 site
  managers. Once a district is planned, its materials and tools are put into chests near its
  middle; a build takes them from there by itself."
- The script watches the machine's memory pressure and stops a run that stays at "warn" for two
  minutes (the owner's condition; the parent session's measure).

### Run ct4-1 (stopped by the memory watch after 5 minutes)

Two managers with two builders each. The town was planned in 2 districts, the second manager
started, both districts planned, and in five minutes one hut, one street and two foundations were
built and a second hut was a third up. Then the machine's memory pressure stood at "warn" for two
minutes and the script stopped the run. What those five minutes showed, each mended in this round
(section 2):

1. **The town call was not told the ground**, and the craft quarter lay in the sea again (97 % open
   water). The ground's answer was made and never reached the planner.
2. **"Use 2 site managers" was read as 3 agents** by the router; the agent wrote "use three site
   managers" into its criterion and asked `plan_town` for 3.
3. **A sub-agent was made "manager of the craft quarter"**, before the town was asked for: the
   agent called `plan_split` first, and the planning step, which knew a settlement's packages and
   nothing of a town, split the town among "two district leads and one shared builder" and told
   the parent to use `plan_settlement`. The agent corrected it by a message after `plan_town`.
4. **The second manager was not told to stop.** The first manager's own agents took 39 s to end
   (a `work_packages` that waits is not cut by a stop), the others were to be stopped after them,
   and the script's kill came first; the second manager ended through its lifeline.
5. Of the script: the tree halos of the server tests (2 blocks) left a birch inside a hut's box, and
   that plot failed. The run now has the planner's own halos.

### Run ct4-2 (21 minutes, ended by itself)

One builder a manager at most (the memory). Everything went through:

| | |
| --- | --- |
| The router | `building, settlement, town`, no number of agents |
| `plan_town` | after 30 s; the ground round the place read through TownBob's eyes (288 by 288 columns, 6.2 s in slices); 2 districts, **the craft quarter south of the market, on dry ground** ("on the drier southern ground" in its description) |
| The second manager | TownEmma, started by the first 29 s after the start; walked 46 blocks to her district's middle, planned it 70 s after the start |
| Splits | TownBob built alone; TownEmma split once: one builder (TownLeo), told "build Craft Quarter work packages ... do not plan or work in another district" |
| Built | 4 huts of 7 by 7 (168 blocks each), 3 streets (43, 52 and 58 blocks), 4 foundations: 11 packages, every one "built, every block as wanted" in the end (TownBob 5, TownEmma 4, TownLeo 2) |
| The gate | market (169, 104) and craft (169, 105): both cobblestone in the world, read by command after the run; the streets meet |
| Messages | TownBob to TownEmma by `message_manager` ("TownLeo is standing in that cell and blocks placement"), read at her next turn (134 s later: she was in a `wait_build`); she asked her builder to move and answered by a whisper in the game |
| The end | TownEmma's `plan_district` said "the town is built"; both finished; the first process waited for the second; both ended with code 0 |
| Model calls of the agents | 136 (router 3 and planning step 1 among them): 3.86 M tokens in, 3.74 M of them cached, 19,400 out |
| Model calls of the planner | 3: the town 1,533 in / 244 out (8 s); the districts 3,322 / 652 and 3,334 / 796 (13 and 14 s) |
| Memory pressure | normal throughout |

Run ct4-1 for comparison, in its 5 minutes with six agents: 97 calls, 2.03 M tokens in (1.88 M
cached), 16,700 out.

## 2. What was changed

| File | What |
| --- | --- |
| `src/build/worldApi.ts` | `surveySliced`: the survey of the world API's `/world/terrain` gives the thread back every 12 ms. A column costs some 250 block reads from the build limit down; the ground round a town's place held the thread for 5 s with one bot and 11.5 s with three, every bot of the process standing still meanwhile. |
| `src/build/worldEyes.ts` | An answer to the planner is sent twice at most, and a lost one is in the trace (`world_eyes_lost`). The cause of finding 1, reproduced without a server: while the thread was held for more than 5 s the planner (uvicorn) closed its idle connections, the answer went out on one of them ("fetch failed"), and nothing sent it again. |
| `pipeline/.../service/towns.py` | A town planned without its ground says so in its notes (`ground_note`), which `plan_town` passes on; the ground's question has the relay's whole timeout (60 s, was 30). |
| `pipeline/.../service/world_relay.py`, `routers/towns.py` | A fetch whose agent is gone takes no question (a manager's process that ended left its fetch waiting for up to 20 s, and the next question went to nobody). |
| `src/brain/router.ts`, `router.series.ts` | A number of a town's site managers is not a number of agents; three labelled tasks for it. |
| `src/build/townTools.ts` | `splitHint`: for the planning step of a split, a town's site managers are never sub-agents, nothing is split before the district is planned, and builders work in their manager's district only. |
| `src/brain/cli.ts` | The site managers started here are told to stop with the interrupt, not after this process's own agents have ended. |
| `src/brain/town/townBuild.series.ts` | The run's script. |
| `src/brain/town/town.series.ts` | The no-model series asks for the town 20 s after the join (with every chunk loaded, as a model does) and checks that the town call was told the ground. |

## 3. Tests and measurements

- `npm run typecheck` clean. `npm test`: 3,100 of 3,107 pass; the three failures are the known
  `src/supervisor` ones on macOS. `pytest` in `pipeline/`: all but the known
  `test_a_portal_three_above_the_old_survey_descends_in_legal_steps`.
- New unit tests: the survey in slices is the same survey and lets other work run
  (`worldApi.test.ts`); an answer that did not arrive is sent once more and the loss is logged, and
  the split hint before the town, before the district and after (`townTools.test.ts`); a town
  planned without the ground says so, and a fetch whose agent is gone takes no question
  (`test_planner_towns.py`).
- The router's series with the real model (`npx tsx --test src/brain/router.series.ts`): 208 of 208,
  1.15 s a call.
- The no-model series on pool server 2 (`town.series.ts`), twice: all 13 checks, the ground read
  (4.98 s for 288 by 288 columns with one bot, before the slices).

## 4. Seen and not changed

- A tool that waits (`work_packages` with `wait_seconds`, `wait_build`) is not cut by a stop: an
  agent told to stop ends when its wait ends. A site manager stopped by its starter has 25 s and is
  then ended by force; its district stays its own at the planner.
- A manager read the other's message at its next turn, which was 134 s later (a `wait_build` of
  198 s). The answer went by a whisper in the game, not by `message_manager`: fine on one server.
- In run ct4-1 the second manager tried `message_agent` with "parent" for the first manager; the
  refusal names its sub-agents and not `message_manager`.
- A hut's box over deep water (run ct4-1, the district in the sea): `take_package` came back after
  5 to 8 s with nothing placed and no reason.
- The provisions hut stands in a slope: 4 of the 49 cells of its box have dirt above its roof.
- The planner's HTTP client sends no request twice; only the eyes' answers are sent again.
- The process's load record showed no lateness for the 11.5 s the survey held the thread.

## 5. Open

- **The box.** The managers' processes were not run in the container (ct3's open point): the
  machine's memory did not allow the box beside the showcase.
- Two builders a manager ran for five minutes only (ct4-1); the whole run had one builder for one
  manager.
- The buildings were huts of the test drafter. A town with the real drafter (`/v1`) and materials
  the agents gather themselves is the showcase's kind of run, not this round's.
- The dashboard has no view of the town.

The two runs' traces, consoles, planner logs and summaries are in `runs/ct4-run1` and
`runs/ct4-run2` of the worktree the round was made in (not in the repository).
