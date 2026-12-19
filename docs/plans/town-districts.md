# A town in districts, a site manager per district (rounds ct1 to ct4)

Status: agreed by the owner on 2026-11-30 ("yes, build it like that"), with the four proposals of section 14,
and built as rounds ct1 to ct3 (`docs/phases/ct1.md`, `ct2.md`, `ct3.md`, which say where the
building differs from this text); round ct4, the run, was done on 2026-11-30 after his go
(`docs/phases/ct4.md`: two districts of two huts built by two managers in 21 minutes; not in the
box). Two things he said with the design: the run of round ct4 comes only
after his go and is a token run (a look that everything fits together, no hundreds of agents, no
many buildings); and later he wants a site manager's process per VM or PC, all joining one server
and working together as if on one machine. That is not built now, but nothing built now may stand
in its way: section 15. The design's first form had the managers as members of one hive; he
corrected that the same day (section 7).

The owner, 2026-11-30 (translated): plan large towns in districts, "sections so that everything
still hangs together but there can also be different districts", each section's buildings asked for
so that they fit one model answer; and build them so that "different main agents are each
responsible for one district: a MrBob as site manager with his sub-agents (as many as needed)". The
site managers talk among themselves; a sub-agent's line is its own manager.

## 1. What bounds a town today

Round w14 took the numbers away (no ceiling on buildings or area). What is left, read from the code:

| Bound | Where | Figure |
| --- | --- | --- |
| One model answer names every building | `composer.py`, `llm_max_tokens` 16,000 | about a hundred buildings; a cut-off answer is an error, its tokens unrecorded (`plans.py:486`) |
| The agent waits 30 s for the planner | `PlannerClient` (`src/build/planner.ts:111`) | a composition of minutes times out at the agent (seen in the village run, w11) |
| The fit to the buildings composes anew each time | `planSettlement`, `FIT_ATTEMPTS` 4 | up to four model answers for one settlement |
| The ground is one bot's loaded chunks | `botWorldReader`, one reader per world API, one world API URL per planner | about 160 blocks round the root agent; beyond: unknown, never built on |
| A box that is not loaded fails its plot | `captureBox` answers 409 `not_loaded`; the orchestrator requeues only "unreachable" | a plot fails for good when no bot stands near at that moment |
| Roads are one spanning tree in one request | `road_graph` (O(n³) in Python), a search over the whole area per edge | minutes at a hundred buildings, not practical at a thousand on 400 by 400 |
| Placement reads the whole area per building | `foundation_profile`, `resolve_entrances` | about n · area; 5 to 15 minutes for a thousand buildings on 400 by 400 (estimated from the code, not measured) |
| One settlement, one team | `work_packages` lists every open package of the planner; a sub-agent follows "the newest settlement" | two teams would take each other's packages |
| Messages go between parent and child only | `Hive.message` (`hive.ts:970`) | nothing reaches an agent of another process but the game's chat |
| Agents in one process's team | `BRAIN_MAX_AGENTS` 2 to 16, `MC_MAX_PLAYERS` | a root with fifteen others |

Districts answer the first seven at once: every one of them is a cost per settlement, and a district
is a settlement of a size that works today.

## 2. The design in one picture

```text
  owner: "Build a harbour town of about 160 buildings: a market, a harbour, a craft quarter ..."
        |
        v
  PROCESS 1: site manager MrBob            PLANNER (one, as today)
  (npm run agent, a whole agent)  plan_town   the town: style, main road, districts
        |  ------------------------------->   layout: one rectangle per district, side by
        |                                      side, gates on the shared edges
        |  starts a process per               per district: an ordinary settlement and plan,
        |  further manager                     its manager, the questions about its ground
        |                                      the managers' mailbox
        |                                              ^            ^
        |                         plan_district,       |            |
        v                         packages, messages   |            |
  PROCESS 2: site manager Emma  -----------------------+            |
  PROCESS 3: site manager Leo   ------------------------------------+
     each a whole agent of its own: its own hive, its own pool of sub-agents
     (BRAIN_MAX_AGENTS each), its own worker processes (mp1), its own eyes on the
     ground, its own dashboard service, its own model client

  in every process:   manager (root)  -- message_agent, as today -->  its builders (depth 1)
  between processes:  manager  <--  message_manager, by the planner's mailbox  -->  manager
```

A district is an ordinary settlement with an ordinary plan at the planner, and a site manager is an
ordinary agent process with its sub-agents: what the showcase village runs today, once per
district. Everything that works for the village (drafts, packages, foundations, roads, undo, the
dashboard's map, going on after a restart, the team over several processes) works for a district
unchanged. New are the town above the districts, and the one thing the managers' processes share:
the planner. Every manager speaks to it over HTTP and to nobody else, so where a manager's process
runs does not matter (section 15).

## 3. The town call

One model answer for the whole town, small because it names no building. New module
`settlement_planner/town.py` beside `composer.py`, same contract (strict JSON, path-precise
validation, one repair retry, spend recorded also when it fails). The model writes no coordinate
here either.

```json
{
  "style": "Weathered spruce and cobblestone, steep shingle roofs, lanterns on iron brackets.",
  "main_road": { "surface": "minecraft:cobblestone", "edge": "minecraft:stone_bricks", "width": 5,
                 "lamp": "minecraft:lantern", "lamp_spacing": 10 },
  "districts": [
    { "key": "market", "title": "Market quarter", "buildings": 24,
      "character": "The town's heart: a market square with stalls, the town hall, an inn, shops with living rooms above. The densest and tallest part." },
    { "key": "harbour", "title": "Harbour", "buildings": 30, "near": "market", "side": "south",
      "character": "Warehouses, net lofts, a fish market, boat sheds, fishers' cottages. Rougher: more cobblestone, tarred planks." },
    { "key": "craft", "title": "Craft quarter", "buildings": 36, "near": "market", "side": "east",
      "character": "Smithy, tannery, cooper, potter, workshops with yards, workers' houses." }
  ]
}
```

- `buildings` per district is at most `PIPELINE_PLANNER_DISTRICT_PLOTS`, 40 by default: about
  8,000 tokens of answer at the composer's two or three sentences a building, half of the 16,000
  the planner allows, and a rectangle of about 135 blocks a side, which one bot standing in its
  middle has loaded with room to spare. The owner's word "the answer's length may also be raised"
  is `PIPELINE_PLANNER_LLM_MAX_TOKENS` with this number; the default stays where both fit.
- The description's total is kept by code: the districts' numbers must add up to what the owner
  asked for within a tolerance, else the repair retry says so.
- `near` and `side` say which district it lies against; the first district has neither and is the
  heart. (As built in ct1 the answer has no `joins` and no `feature`: a district gets a gate to
  every district it comes to lie against, and what ground it wants is its composition's matter,
  which sees the ground; the town call does not.)
- A town call for 25 districts (a thousand buildings) is about 4,000 tokens of answer. Beyond some
  80 districts a second level would be needed (a town of towns); not part of this design.

## 4. The layout: districts get their ground one after another

Pure code (`town_layout.py`), deterministic, tested without a model or a world.

- **A rectangle per district**, side by side, sharing edges, none overlapping. Its first size is
  the agent's first guess of today (`squareFor`: 21 by 21 blocks a building); its true size is what
  its composed buildings need (`sideFor`, w14).
- **Placing.** The heart lies on the place the owner named. Every further district lies against
  its `near` district on its `side`, centred on that edge, slid along it past what is taken; with
  no room on that side, on the next side clockwise. Town order is the order of the answer, the
  heart first, then outward.
- **Three states.** `sketched`: placed from its number, may still move. `claimed`: a manager plans
  it now; it keeps its place and may grow only into ground that is free or sketched. `fixed`: its
  plan is released; nothing moves it again.
- **The area follows the districts.** When a district's buildings need more than its rectangle, it
  grows away from what is fixed, and the districts still sketched are laid out again round it by
  the same function. Nothing built or released ever moves, and no town rectangle is ever set: the
  town is the union of its districts. This is w14's rule one level up.
- **Wider than its neighbour's edge.** A district wider than the edge it lies against lies flush
  with one corner and past the other, each side past the next one round (a pinwheel): centred,
  it would hang over both corners and leave the districts of the two sides beside it no room.
- **Gates.** Where two districts share at least nine blocks of edge, they get a gate: two cells
  that touch across the edge, one in each district, in the middle of the stretch they share,
  moved along it to the nearest ground that is known and dry. It is set when the first of the two
  is planned and is then fixed; the other, however it is laid out afterwards, keeps its cell on
  its facing edge. Each district routes a main street to its own cell, so the streets meet by
  construction, and each stays wholly on its own ground. A district that comes to lie against
  one that is released already and has no gate towards it gets none there (that plan has no
  street leading to it); the district's notes say so.
- **What a district may touch.** Its settlement's area is its rectangle and nothing more: the
  solver and the road search know no ground outside it. Its buildings keep three blocks from its
  edge, so that two districts' buildings never stand wall to wall; its lanes may run there.

## 5. A district's plan

One request starts it and returns at once; the agent's tool asks for its state every few seconds
(the 30 s limit of section 1 does not touch it). At the planner, for the district:

1. Survey its rectangle through the world API (section 6).
2. **One composition**: today's composer and prompt, with the description made by code from the
   town's style, the district's character, its number of buildings, and where its gates are in the
   composer's own words ("the main street enters in the middle of the south edge, from the market
   quarter"). `area_follows` as in w14.
3. Fit: place; when buildings found no place or the rectangle is far too wide, set its size anew
   (section 4), survey again and **place the same program again**. No second model answer: the
   program is abstract and kept. Today's fit composes anew up to four times.
4. Lanes: the spanning tree between the district's own buildings, as today, in the district's own
   road style. With 40 buildings on 135 by 135 this is what works today.
5. Main streets: from every gate to the door of the district's focal building (its highest
   priority), by the router that draws a road between two points (`planning.add_road`), in the
   town's main road style. The search prefers cells that are road already, so the streets run into
   the lanes instead of beside them.
6. Release. The district is `fixed`; its drafts start.

What does not fit even on the largest rectangle the layout can give is left out and named, as
`plan_settlement` does today.

One fault found on the way is fixed with it: the repair retry of a composition forgot the
buildings that already stand (`composer.py:269`). A second is left as it is: an answer cut off at
the length limit is an error whose tokens are not recorded, because the client does not learn
them; districts of 40 stay far from the limit.

## 6. The ground is read by the agents that stand in it

- **The agents fetch the planner's questions; the planner calls no agent.** Today the planner
  calls one world API at one address, served from the root agent's bot. For a district it instead
  leaves what it wants to know (survey this area, capture this box) at its own door, and the
  processes of that district's manager fetch it, answer it from their bots' chunks and send the
  answer back: the world API's own requests and answers, carried the other way round
  (`/api/world-relay`). A manager's process opens no port for it and the planner needs no address
  of an agent, so the same works in the box, on a second PC and on a VM (section 15), and a
  restarted manager is simply there again.
- **Its eyes** are the manager's bot and the builders in the manager's own main process (the first
  three, as mp1 places them): a column is answered from whichever of them has its chunk loaded.
  `WorldReader` is two functions, so this is a small reader over several bots. Worker processes
  can fetch questions the same way; in this design they do not yet.
- **The ground round the town's place** is read too, once, before the districts are named (ct3):
  288 by 288 blocks through the asking agent's eyes, told to the town call as nine thirds by name,
  so that what belongs by the water lies where the water is and no quarter of houses in the sea.
- **A manager stands in its district.** `plan_district` names the district's middle and is refused
  further than 24 blocks from it ("go to (x, z) first"): code checks, as everywhere.
- **Not loaded is "wait", not "failed".** A question nobody fetched, and the world API's
  `not_loaded`, are taken as an unreachable world is today: the plot stays queued with "waiting
  for an agent near (x, z)", and the manager's `work_packages` says so. A manager that went for
  materials comes back, or sends a builder for them; no plot is lost to where a bot happened to
  stand, or to a manager's process that was started again.
- The planner reads the ground of a building while it is drafted and again when its package is
  made, so a manager stays within about 130 blocks of its district while the planner is at work
  there. The tool's text says so; gathering far away is the builders'.
- The planner's builds make one call to the world at a time (one lock), for districts too: it is
  what keeps two captures at a shared edge from reading ground the other is about to change. A
  district's survey is no build and does not take it.
- A town's ground can also be read the old way (`source: "world"`: the one world API, for a town
  within one bot's sight or in admin mode) or not at all (`source: "flat"`: tests, planning ahead).
- A settlement that is no district keeps today's way (one world API at its address) unchanged.

## 7. Site managers: each a whole agent of its own

The owner, 2026-11-30, on this design's first form (managers as members of one hive): "I did mean
that every site manager is basically a whole agent of its own, a Node process, so not that the site
managers share something, but each one has sub-agents entirely its own". So:

- **What a manager is.** A process of `npm run agent` like the showcase's: the root of its own
  hive, with its own pool (`BRAIN_MAX_AGENTS` is each manager's, not the town's), its own planning
  step, its own worker processes (mp1), its own model client, its own dashboard service. Its
  builders are its sub-agents, depth 1, exactly as MrBob's ten are today. `hive.ts` does not
  change.
- **What managers share.** The planner, and nothing else that the work depends on: the town, who
  holds which district, the messages, the ground's questions. Files on one machine (the world's
  memory of places and chests, the owner's budget ledger, the dashboard's registry) are shared
  where the processes run on one machine and are each machine's own where they do not; no step of
  building a town reads another manager's files. The team's board is such a file and is therefore
  not what gives the districts out.
- **How a town's work is given out.** The agent that got the task (MrBob) calls `plan_town` and is
  the site manager of the first district. Every other manager's task is one sentence written by
  code: work as a site manager of this town until it has no district left. Its `plan_district`
  asks the planner, which gives it the next district in town order that nobody holds (or the one
  it held before a restart), with all a manager needs: title, character, middle, size, the town's
  style, the other managers and their districts. The order of work is the tool's answer: go to the
  middle, plan it, `plan_split` for the builders, build the packages until the planner has none
  left; then `plan_district` again for the next.
- **Holding a district.** A manager's process asks the planner for the town's news every few
  seconds, which also says it is alive. A district whose manager has been silent for five minutes
  is free to be taken over by a manager without one, plan and all.
- **How the managers' processes start.** The first manager's process starts them (decision 1), as
  child processes of the same command (`npm run agent -- --bot Emma --teammate MrBob --goal
  "..."`). In the box that is the same container, as mp1's workers are; no container starts
  another. A manager started by hand in another terminal, or later on another machine
  (section 15), does the same work with the same sentence as its goal: nothing depends on who
  started it or where. `--teammate` makes the managers teammates in the game's chat (they may ask
  each other for items, as teammates do today).
- **How many at once, who decides.** Code, from the plan and what the machine and the server take;
  the model passes on a number the owner named (`plan_town`'s `managers`, null: code's choice).
  Code's choice: as many as there are districts, at most `BRAIN_TOWN_MANAGERS` (2 unless set; 1:
  the first manager starts none, the others are started elsewhere or the town is built in turns by
  one), and no more than the server has places for (every manager with its whole pool; the bot
  knows the server's limit). A town of more districts than managers is built in turns: a manager
  whose district is built asks for the next, walks there, plans it, and starts its builders there.
- **Builders, "as many as needed".** Each manager asks its own planning step (`plan_split`), within
  its own pool: with `BRAIN_MAX_AGENTS=11` every district has what the showcase village has. The
  gathering parts of w11 (half the builders gather when no chest holds the materials) stay, per
  district.
- **Names.** Every bot on the server needs a name of its own, and each hive deals
  `BRAIN_AGENT_NAMES` from the start. The process that starts the managers deals the list out: a
  name for each manager, a slice of the rest for each one's builders; without a list a builder is
  `<manager>_s<n>` as today.
- **The first manager's task ends** when every district is built (the planner's town says so);
  until then its `finish` is held with what is open, as a settlement holds it today.
- **When the first manager's own task ends** and it was not stopped, its process stays as the
  others' starter until they have ended by themselves (ct3: it used to take them down with it).
- **Stopping.** Ctrl-C or `docker stop` reaches the first process; it tells its managers to stop,
  each stops its builders in today's order (tasks stopped, things into the chests, out of the
  game). A manager's process that is gone without a word is started again by the first, a few
  times; and after five silent minutes its district is free for another manager (above).

## 8. Who talks to whom

| From | To | By | State |
| --- | --- | --- | --- |
| manager | another manager of its town | `message_manager` | new: a mailbox at the planner |
| manager | its builders, and back | `message_agent`, `wait_agents` | as today, inside its own process's hive |
| builder | anyone but its manager | none | as today: refused |
| code | every manager | the task's context and news | new: the town's state from the planner (which district is planned or built, by whom, where the gates are), so that status needs no message |

- **The mailbox.** `message_agent` is the hive's and ends at the process; between processes a
  message goes through the planner, which every manager reaches anyway: a manager leaves a message
  for another by name (or for all), the planner keeps it in its database, the other's process
  fetches it and its manager reads it at its next turn; a manager that waits for its builders is
  woken by it, as by a player's line. It never stops the other's program. A message survives the
  restart of either side, and the dashboard can show the managers' talk beside the town.
- **Why not the game's chat.** Teammates in different processes can whisper to each other today
  (`say`). A line is 200 characters, one every 15 s from a teammate is heard, and one sent while
  the other is out of the game is lost. It stays what it is, a second way that needs nothing.
- What managers have to say that code cannot know: materials to spare ("three stacks of
  cobblestone in the chest at ..."), a builder to lend, something at a shared edge (a tree, a
  pit, a main street that does not get through). Handing things over between managers is
  allowed as between teammates today.
- **Builder to builder, directly**: not part of this design. Inside one district it would be a
  change to the hive (a builder may name a builder of its manager); across districts a second
  mailbox. Every message is a model call at the one who reads it, and a manager that does not see
  what its builders agree on plans against it. Proposed only if a run shows the way through the
  managers costs more than it saves (decision 3).

## 9. Packages, drafts and kept ground per district

- A manager and its builders see the packages of their own district's plan only (`planId`, which
  the planner's list already filters by). Inside a process nothing changes: a builder follows its
  manager's settlement, and the package holds are the process's own.
- **Drafts in turn.** The orchestrator drafts the oldest settlement's plots first, all of them.
  With districts that would leave the second manager's builders waiting for the first district's
  last house. Among the districts of a town it takes the next plot in turn. Six drafts run at once
  (`PIPELINE_PLANNER_MAX_PARALLEL_BUILDS`); with several districts at work that number is the
  owner's to raise, within the provider's limits. The slots are shared among the managers at
  work, those said to come counted from the start (ct3): a plot keeps its slot while agents build
  its foundation, and the district planned first would hold them all.
- **Kept ground across processes.** `keepClear` (where no agent puts its chest) and the guard on
  built boxes are per process. A manager's process therefore keeps clear the planned ground of the
  whole town, read from the planner every half minute, not only its own district's: a builder's
  chest at the edge never lands on the neighbour's plot.
- Two packages of neighbouring districts that overlap (the two main streets at a gate) wait for
  each other at the planner already, whoever builds them.

## 10. After a restart

Everything that says what the town is lives at the planner, in its database: the town, its
districts with rectangle, state, plan and manager, the gates, the mailbox. What a manager was
doing lives in its own files, which outlast its process: its queue and its plan.

- Every manager is a whole agent: started again, it goes on with its own task from its own queue
  and plan file, as any agent does today. Its `plan_district` finds its district's released plan
  and adopts it (w11's rule: no second plan over an unfinished one); failed plots are tried again;
  its process fetches the questions about its district's ground again.
- The first manager, started again with `--resume`, finds its unfinished town at the planner and
  starts the managers the town names. No second town is planned over it.
- A district that was `claimed` and not released is planned anew (one composition).
- Builders come back when their manager's `plan_split` gives the same parts, as today.
- Nothing is lost that was said: unread messages wait in the mailbox.

## 11. Costs

Model calls of the planner:

| Call | Per | Size (measured where it says so) |
| --- | --- | --- |
| Town | town | about 3,000 tokens in, 150 out per district (estimate) |
| Composition | district, once (today up to four per settlement) | about 5,000 in; 200 out per building: 8,000 for 40 (estimate from the prompt's sizes) |
| Draft | building | 9,000 to 16,000 tokens, about 80 % of the input cached (w9, two cottages) |

The agents: in w6 two agents built two houses, their foundations and a road with 76 model calls,
3.7 million input tokens, 97 % of them cached: about a dozen calls a package. A building is two
packages. Every manager's task starts with one short call of the task router.

| Town | Planner | Agents (estimate from w6) | Time |
| --- | --- | --- | --- |
| 2 districts, 5 buildings each (round ct4) | 1 + 2 + 10 calls | 2 managers with 2 or 3 builders each; about 300 calls | 1 to 2 hours with materials in chests |
| 160 buildings, 5 districts | 1 + 5 + 160 calls, about 2 million tokens | about 4,000 calls, 200 million input tokens, nearly all cached | planning: minutes a district; drafts about an hour at six at once; building: 160 houses at 5 to 20 minutes each over 12 builders, 3 to 5 hours with materials at hand, a multiple from nothing |
| 1,000 buildings, 25 districts | 1 + 25 + 1,000 calls | about 25,000 calls | days, as the owner said; built in turns by as many managers as the machine carries |

The time from nothing (gathering every block) is not known for a town; the showcase village is the
only figure, and the estimate above leaves it out on purpose.

The machine (mp1's measurements: 220 MB a process, 55 MB a bot, four agents a process):

| Managers, builders each | Processes | Memory | Places on the server |
| --- | --- | --- | --- |
| 2, with 3 | 2 | about 0.9 GB | 8 |
| 2, with 10 | 6 | about 2.5 GB | 22 |
| 4, with 10 | 12 | about 5 GB | 44 |

Twelve processes are more than the owner's ten cores: the process that starts the managers deals
out the cores too (`BRAIN_MAX_PROCESSES` per manager), and each process still refuses a further
agent when its own thread is busy (w12). `MC_MAX_PLAYERS` has to take every bot of every manager.
Every manager's dashboard service finds the others through the registry of w7b, so the one page on
port 8770 shows all of them, in the box too; a view of the town as a whole is a later round.

The planner's own work becomes per district: placement and roads on 135 by 135 with 40 buildings,
which is the size that runs today, however large the town.

Code, by the rounds of section 14: about 1,000 lines of Python and 600 of TypeScript, tests about
as much again. The hive and the brain's loop are not touched.

## 12. What does not change

- A task without a town: `plan_settlement`, its tools, their words, the request snapshot, the
  router's two groups. The town tools come with a third group (`town`: "a town or city of many
  buildings, or one planned in districts, or a district of such a town"), offered to such tasks
  only.
- The hive, sub-agents, their messages and limits; a team over several processes (mp1).
- Eval runs and single agents.
- The planner's `/v1` contract and the world API's routes.
- What a survival player can do. Managers and builders are bots like every other; the ground is
  read from chunks their clients hold, which is what a player sees.

## 13. Risks, in the order of their weight

1. **Many processes on one machine.** Each manager brings a main process and its workers; the
   load limit of w12 is per process and does not see the machine. The table of section 11 is the
   guide, `BRAIN_TOWN_MANAGERS` and the pool the owner's levers; round ct4 measures two managers.
2. **A manager away from its district**, or its process down, stalls its district's drafts.
   Mended by "wait, not failed" and told in the tools; a run will show how often it happens.
3. **The seam between two districts.** Two plans know nothing of each other's roads. The gate is
   one shared point and both streets are the same style, and packages that overlap wait for each
   other at the planner already; a run has to show the joint in the world.
4. **The planner is the one place the managers meet.** While it is down no district is planned
   and no message passes; packages need it today as well. Its database holds the town, so it comes
   back where it was.
5. **Growth after neighbours are fixed.** A district planned late between fixed ones can only grow
   outward. With the heart first and the rest outward this is the normal case; what finds no place
   is named, not dropped silently.
6. **Model-facing text.** New: the town call's prompt, `plan_town`, `plan_district`,
   `message_manager`, a district's task text, the router's `town` group. Each is measured in its
   round (below).

## 14. Rounds, each checked before the next

| Round | What | Checked by |
| --- | --- | --- |
| **ct1** the town at the planner | town call and validation, layout, towns and districts in the database and over HTTP (who holds which, the mailbox), a district's plan as section 5, the ground's questions fetched by agents, drafts in turn, `not_loaded` waits | pytest, offline: **a town of more than 150 buildings in five districts on flat ground, planned end to end, each district one composition, every gate reached by both neighbours' streets**; the layout's cases (growth, a full side, a fixed gate). One run of the town call with the real model on three descriptions: valid at the first answer, numbers add up (a few cents) |
| **ct2** the agent's tools | `plan_town`, `plan_district`, `message_manager`, the `town` group of the router, packages per district, the eyes that fetch the planner's questions, the town's ground kept clear | unit tests with a planner double; the router's series with town tasks and tasks that must not get the group; the request snapshot unchanged without a town |
| **ct3** managers as processes | the first manager starting the others and stopping them, names and cores dealt out, a manager's process started again, a district taken over, the hold on `finish`, the same in the box | unit tests with scripted models; a server test with two manager processes without a model (a district each, a message each way, one process killed and started again); the box: both in one container, `docker stop` ends them in order |
| **ct4** a town in the world, **only after the owner's go**, a token run | two districts of two or three small buildings on a pool server (not server 6), two managers each with one or two builders, materials in chests | the run itself: the packages built, the streets joined at the gate, calls, tokens, time; then the record, `AGENTS.md`, `.env.example` |
| later, each its own round | the dashboard's town view with the managers' talk; the eyes of worker processes; builder-to-builder messages | |

The owner's decisions (2026-11-30: "yes, build it like that", the proposals as they stood):

1. **Who starts the managers' processes**: the first manager's process, as its children; a manager
   started elsewhere does the same work.
2. **40 buildings a district** by default, to be set.
3. **Messages**: managers by a mailbox at the planner; builder-to-builder not now.
4. **Round ct4's materials**: chests filled by command, a test aid; the run only after his go.

## 15. Later: a manager per machine

The owner, 2026-11-30: later a VM or PC per site manager's process, all joining one server and
working together "as if all were on one machine". Not built now. What this design does so that it
is a matter of settings then:

| What | Now | Then |
| --- | --- | --- |
| What managers share | only the planner, over HTTP: the town, who holds which district, messages, the ground's questions, packages | the same; every machine sets `PIPELINE_PLANNER_URL` to the planner's machine |
| The ground | agents fetch the planner's questions; no agent opens a port, the planner knows no agent's address | the same, also from behind a router or a cloud network |
| Giving out districts | the planner, by a manager's name, with a five-minute hold | the same |
| Starting managers | the first manager starts children on its machine; any process with the goal sentence is a manager | each machine starts its own (`BRAIN_TOWN_MANAGERS=1` at the first) |
| Names | a manager's builders are `<manager>_s<n>` unless names are dealt out | each machine its own `BRAIN_AGENT_NAMES` |

What is left for that round, none of it in the way now:

- The planner listens on 127.0.0.1 and asks for no password (section 9 of `AGENTS.md`). Reached
  from other machines it needs an address to listen on and a token every manager sends, and the
  way between the machines should be a private network (a VPN or the cloud's own): the servers
  run in offline mode and must not face the internet.
- The model's `/v1` drafts stay with the planner's machine; nothing to do.
- The owner's budget ledger and the dashboard's registry are files of one machine: one budget over
  several machines and one page for all need the control service to be reached the same way.
- The world's memory of places and chests is per machine then. Managers do not depend on each
  other's.

## 16. A wall round the town (rounds ct19 and ct20)

Not part of the design above; built on 2026-12-01 for the owner's castle town ("a wall all the way
round it"). In this document's terms:

- The town call (section 3) may answer `wall: {material, height}`; a district's character names
  no wall.
- The wall is the town's, as the gates are (section 4): its line is worked out from the
  rectangles once every district is `fixed`, because until then a district may move or grow. Each
  cell of it lies on one district's ground and is that district's.
- A district's plan (section 5) keeps the ring along its edges free and gets, with the town's
  last district, its towers and stretches as plots, and a main street to a town gate where it has
  one. Its site manager builds them as packages (section 9) and they are accepted with the rest.

The records: `docs/phases/ct19.md` (the planner), `ct20.md` (the agents).

## 17. Density and shape (rounds ct21 and ct22)

- The town call names a density for the town (`dense`, `normal`, `loose`) and may give a district
  its own; it sets the ground a district is first given (section 4's "first size") and how far
  apart its buildings are planned. `docs/phases/ct21.md`.
- A district may have a `proportion` and is then a rectangle of its area, not a square
  (section 4's "a rectangle per district"). `docs/phases/ct22.md`.

Not committed to `main` and not pushed without the owner's word.
