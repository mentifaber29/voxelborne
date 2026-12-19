# Round ct3: a town's site managers as processes

Branch `claude/city-districts-8d0e17`, on top of ct2 (`7615276b`). Design:
[docs/plans/town-districts.md](../plans/town-districts.md), section 7. Third of four rounds: every
site manager a whole agent process of its own, started by the first one, and what a run on a real
server without a model showed. Not pushed, `main` untouched.

## 1. What was built

| File | What |
| --- | --- |
| `src/brain/town/managers.ts` | `TownManagers`: the other site managers of a town this process asked for, as child processes of the agent's own command (`--bot <name> --beside --until-empty --multiagent --goal "<managerGoal>" --teammate ...`). How many (`howManyOthers`: the owner's number, else `BRAIN_TOWN_MANAGERS`, 2; never more than districts; never more than the server has places for, each manager with its whole pool); their names (`BRAIN_TOWN_MANAGER_NAMES`, then `<first>_m<n>`, never a name of `BRAIN_AGENT_NAMES`); what is dealt out so that it does not collide (the builders' names in slices, the machine's cores as `BRAIN_MAX_PROCESSES`); what is not passed on (the first one's bot, dashboard port, world API). A manager that ends badly is started again, three times at most. `stop()` ends them in order (an interrupt, a kill after 25 s); `finished()` waits for them when the starter's own task ended. `watchStarter`: a manager another process started ends in order when that process is gone. |
| `src/server/lock.ts` | `seatBeside`: an agent process on a server an agent process holds takes no lock of its own but a seat beside it; never beside an eval or a test run. When the holder is gone it takes the lock itself. |
| `src/brain/cli.ts` | `--beside`; the starter's lifeline; the managers started on `plan_town` (`onTown`), ended with this process when it is stopped and waited for when its own tasks end. |
| `src/build/worldEyes.ts`, `src/brain/spawn/cliHive.ts` | The builders that join in a manager's own process lend their loaded chunks to its eyes (`lendEyes`), until they leave. |
| `src/build/townTools.ts` | The asker's eyes answer for the ground round the town's place before `plan_town` asks (`ground_channel`); how many managers are to come goes to the planner with it; a manager reads its messages on from where it left off. |
| `pipeline/.../service/towns.py`, `town.py` | **The ground round the town's place** is read (288 by 288 blocks, through the asker's eyes) and told to the town call as nine thirds by name with a directive: what belongs by the water goes to a third with water, houses and workshops never into open water. **The build slots are shared** among the managers at work, those said to come counted from the start (`managers_at_work`, read by the orchestrator's claim). A district that is half water or more says so in its notes. The planner keeps how far each manager has read its messages. |
| `pipeline/tools/agents_planner.py` | `--llm <file>`: canned replies for the planning model, for a town with no key. |
| `src/brain/town/town.series.ts` | The series of section 3. |
| `.env.example`, `pipeline/.env.example` | `BRAIN_TOWN_MANAGERS`, `BRAIN_TOWN_MANAGER_NAMES`; `PIPELINE_PLANNER_DISTRICT_PLOTS`, `..._DISTRICT_HOLD_SECONDS`, `..._WORLD_RELAY_TIMEOUT_SECONDS`. |

## 2. Tests

`npm run typecheck` clean. `npm test`: 3,097 of 3,104 pass; the three failures are the known
`src/supervisor` ones on macOS. `pytest` in `pipeline/`: all but the known
`test_a_portal_three_above_the_old_survey_descends_in_legal_steps`.

- `src/brain/town/managers.test.ts` (8): how many, the names, the dealing, a child's command and
  environment; with stand-in processes: started once and named in the answer, not started twice,
  ended in order, one alone when the owner names no number, none with the setting at 1, started
  again after a bad end (three times), ended by force when it will not leave, waited for when the
  starter's task ends, the lifeline.
- `src/server/lock.test.ts` (1 more): the seat beside an agent, the lock taken when the holder is
  gone, refused beside an eval.
- `pipeline/tests/test_planner_towns.py` (4 more, 18 in all): the ground told to the town call
  through the asker's eyes; a town planned without it when nobody answers; the slots shared among
  managers said to come; a manager started again reads on where it left off.

## 3. On a real server, without a model

`MC_SERVER=2 npx tsx src/brain/town/town.series.ts` (pool server 2, started for it and stopped
again; the agents' model scripted, the planner's planning model canned, its drafter a hut; no key,
no cost). Two site managers, a process each, plan a town of two districts of three buildings at the
world's spawn. Run 4, 2026-11-30, 23 s from start to both processes ended:

| Checked | Result |
| --- | --- |
| The second manager is started by the first, as a process of its own, and sits beside it on the lock | yes ("runs beside npm run agent (TownBob) ... on server 2") |
| The town planned in two districts, each held by another manager | TownBob the market quarter, TownEmma the craft quarter |
| Each district planned where its manager stands, on the world's own ground, read through that manager's eyes | both `fixed`; TownEmma walked 37 blocks to her district's middle first |
| The gate | two ends that touch, (153, 85) and (152, 85); a main street to each |
| A work package of each district (its ground captured through its own manager's eyes) | one each, with two build slots shared among two managers |
| Each manager read the other's message | yes |
| Both processes ended by themselves, the second before the first | yes: the first waited for the second |

What the first three runs showed, each mended in this round:

1. **A district in the sea.** The spawn is on a coast. The town call knew nothing of the ground and
   put the craft quarter east: 99.5 % open water, its three "buildings" on the water, and no dry
   cell on the shared edge for a gate. Now the ground round the town's place is read and told
   (section 1). In the series the canned town puts the second district west, on land.
2. **The first district took every build slot.** It was planned 25 s before the second, both its
   plots held the two slots while they waited for their foundations to be built, and the second
   district's plots stayed queued. Sharing by the managers that had joined was not enough (the
   second had not joined yet); now those said to come count from the start.
3. **The first manager's process took the second down with it.** Its task ended (a `finish` held
   twice, then taken), the process ended, and ending it ends the managers it started. Now a process
   whose own tasks ended waits for its managers; only stopping it stops them.

## 4. Measured with the real model: the ground

`python tools/town_series.py --env .env --coast east` (the three towns of ct1, the third in the
east open water), `openai:gpt-6.2-sol`:

| Town | East of the heart, where the sea is | Valid at the first answer | Tokens in / out |
| --- | --- | --- | --- |
| Saltmere, a fishing town (60) | "quay": net lofts, boat sheds and warehouses on piles | yes, 60 of 60 | 1,484 / 513 |
| Hohenfurt, a trading town at a ford (160) | "landing": boat sheds and loading bays on piles, 12 buildings | yes, 160 of 160 | 1,519 / 791 |
| Eisenhain, a mining city (400) | no district | yes, 400 of 400 | 1,519 / 1,567 |

Every quarter of houses, workshops and farms lies on a dry side. The ground costs about 280 tokens
of input.

## 5. Open points

- **The box.** A manager is started as a child of the agent's own command, in the same container
  as mp1's workers; that it runs there (a second dashboard port inside the container, the stop by
  `docker stop`) was not run in this round. To be done with ct4, before the owner's run.
- **Round ct4** (two managers that build, with a model) waits for the owner's go.
- The ground is read for the first ring round the heart (288 blocks). A second ring's ground is
  not known when the districts are named; a district that turns out wet says so in its notes.
- A dashboard's page shows each manager's process (the registry of w7b); a view of the town is not
  built.
- The managers' processes share one server lock by sitting beside its holder. With RCON in use
  (the build aids of `MC_VANILLA=build-assist`) two processes on one server would mix their
  replies: a town is built in survival (`strict`).
