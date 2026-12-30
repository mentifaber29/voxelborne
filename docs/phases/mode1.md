# mode1: task modes, and the deep dark as the first

Round of 2026-12-20, on `main`. The owner's word of that day, in short: the agent is to learn more kinds of task than the run
for the ender dragon, other bosses first, for example killing a warden and how an ancient city is moved in. Today a city is a
closed zone because the agent never learned it. It is to be learned as the End run was: in test rounds, with scenarios at real
ancient cities whose behaviour is measured, and with knowledge and skills the model has at hand only when a run is of that
kind, so that no other task's context is filled with them. The base structure and the first test runs are asked for; and
since the project is public, what there is is to be extended, and the bot's behaviour in the tasks it has is not to be
changed in passing.

Files, new: `src/core/taskModes.ts`, `src/body/taskMode.ts`, `packs/deep_dark.md`, `src/eval/deepDarkStart.ts`,
`src/eval/scenarios/deepDark.ts`, `src/brain/mode1.series.ts`, and the tests `src/core/taskModes.test.ts`,
`src/body/taskMode.test.ts`, `src/brain/mode1.test.ts`, `src/eval/deepDark.test.ts`. Changed: `src/brain/router.ts`,
`src/brain/routerClient.ts`, `src/brain/loop.ts`, `src/brain/brainBody.ts`, `src/brain/cli.ts`, `src/brain/packs/library.ts`,
`src/brain/memory/digest.ts`, `src/brain/memory/tools.ts`, `src/body/ancientCity.ts`, `src/eval/scenario.ts`,
`src/eval/setup.ts`, `src/eval/runner.ts`, `src/eval/agents/agent.ts`, `src/eval/agents/brainAgent.ts`,
`src/eval/agents/scriptAgent.ts`, `src/eval/scenarios/index.ts`, two lists in `src/eval/eval.test.ts` and
`src/brain/packs/packs.test.ts`, `guide/reference/settings.md`, `AGENTS.md`, this record, the roadmap's entry.

## 1. What there was

- **The deep dark was kept out of.** 15k: a zone round every ancient city seen, no walk into it but with `{ city: true }`. 16f:
  a sculk shrieker's warning is answered by a walk out of its reach, and a warden that does not attack yet is sneaked away
  from. 16k: an attacking warden is fled, never past it, to a place out of its sonic boom's reach. None of it is a way in:
  it keeps a run for the dragon alive that passes a city.
- **One kind of task had knowledge and rules of its own**, the run for the ender dragon, and it is wired by hand: the router's
  `dragon_run` flag (rt1), `isEndRun` in the body, packs by their goal's words.
- **Two things could already be given to some tasks only**: a group of tools (the task router's `TOOL_GROUPS`, w10) and a
  knowledge pack (its `when` line, a test of the goal; its `dimension`; the step router's choice by its `for` line, rt2). A
  pack that every task's digest lists costs every task a line, and a pack the step router is offered can be chosen for a
  step of any task.

## 2. The design: a task mode

A **task mode** is the bundle for one kind of task: what the model is told, what skills it has, which rules of the body
change. It is an entry of `TASK_MODES` in `src/core/taskModes.ts`: an id, a title, the three lines the router reads (what it
adds, which tasks are of its kind, which only look like it), the words of the net, and whether it is experimental.

1. **Who decides.** The task router, in the one short call it makes before a task's first turn. A mode that is on is offered
   to it as one more group after the tool groups (`routerGroups`, `modeGroup` in `src/brain/router.ts`), with the same three
   lines a tool group has, and the route names it by its id among the route's groups. No word list decides: the mode's words
   are the net under a call that failed or a router switched to the rules, as for every group.
2. **What reads the route.** Three places, each by the id among the route's groups:
   - a knowledge pack with `when: <mode id>` is the mode's alone (`packClosed` in `src/brain/packs/library.ts`): the digest
     lists it, the step router is offered it and `recall` gives it only in a task that has the mode. In any other task it
     does not exist for the model;
   - the loop tells the body the task's modes when the task starts (`setTaskModes`, `src/body/taskMode.ts`), as it tells the
     End run's mode. A rule of the body that a mode changes asks `inTaskMode(bot, "<id>")` behind a knob of its own;
   - a factory of tools can ask `routed(route, "<id>", ...)`, as for a tool group. No mode has tools of its own yet.
3. **A skill of a mode** is an `mc` function as any other. What makes it the mode's is where the model is told of it: in the
   mode's pack, and not in `src/brain/apiReference.ts`, which every task reads. This round adds none.
4. **Experimental.** A mode is experimental until its scenarios pass. It is then on only where the setting `BRAIN_MODES`
   names it (ids with commas between them, or `all`; a name that is no mode's is refused in words at the start) or where an
   eval scenario that measures it names it (`Scenario.modes`).
5. **With the rules instead of the router** (`BRAIN_ROUTER=rules`) and a mode on, the rules route as a routing of their own
   (`RulesRouter`): a mode is given by a route alone, and with no routing no task has one.

The run for the ender dragon stays wired as it is. Moving it into the list would change a path that 40 kills rest on, for
no gain.

## 3. What does not change

With no mode on (nothing set, which is every setup of before the round) the router is given no list of its own and asks with
`TOOL_GROUPS` itself: its instructions, its answer's schema and every route are what they were, byte for byte. The pack
`deep_dark` is closed to every task, so no digest, no step call and no `recall` shows it. The body is told no mode, and the
zone round an ancient city holds as before. The start prints one more line only when a mode is on.

Held by tests:

- `src/brain/mode1.test.ts`: the router's request with no mode on against the request of before (instructions and schema
  equal, `routerGroups([])` is `TOOL_GROUPS` itself); the mode as a group when on; the net; the pack not listed, not marked and
  not recalled in a task without the mode, and all three in one with it; the loop telling the body.
- `src/body/taskMode.test.ts`: the zone bars a walk in every task but one of the mode; the knob `taskModeKnobs.cityOpen` off
  is the line; 15k's own knob still switches the zone off for all.
- `src/core/taskModes.test.ts`: none on with nothing set; an unknown name refused.
- `src/eval/deepDark.test.ts`: with the mode offered, the net's words give it to the two scenarios of the round and to no
  other scenario's goal.

16f's and 16k's reactions are not touched in any task, the mode's included: a warning is still walked away from, a warden
still sneaked away from and fled. What they are worth inside a city is the first thing the test rounds measure (section 6).

## 4. The first mode: `deep_dark`

A task that asks for the deep dark itself: into an ancient city, or a fight with a warden.

- **Knowledge**: `packs/deep_dark.md` (`when: deep_dark`). The rules of sculk as the project measured them in 16f and 16k
  (what a sensor hears, how a shrieker's warnings add up, a warden's senses, anger, blow and sonic boom), what the game's data
  says of wool, which of the model's programs the body cuts there and with which reaction, that a warden drops one sculk
  catalyst and nothing else, and what this round measured (section 5). Each line says whether it was measured.
- **One rule of the body**: 15k's zone is off for the task (`cityZoneOn` in `src/body/ancientCity.ts`). A city seen is still
  noted, and the reach of a shrieker that warned is still closed.
- **Scenarios** (family `ac`, `src/eval/scenarios/deepDark.ts`), both in the `vanilla` profile, a death ends the run:
  - `ac1-warden`: a warden out of the ground 40 blocks from the bot, calm. Success: a sculk catalyst carried, which a
    warden drops when it dies, however it dies (the game's data; corrected in mode1b). Diamond armour and sword, a shield, a bow with 192 arrows, blocks, wool, a water bucket.
  - `ac2-city-centre`: from the city's edge to the frame of reinforced deepslate at its centre, 100 blocks, with no sculk
    shrieker's warning counted for the bot on the way. Iron armour and sword, a shield, blocks, wool.
  Both kits hold what the body keeps by itself (8 logs, a table, a spare pickaxe), so that no chore of its own begins there:
  in the first two runs its wood chore went for the city's dark oak and its gear chore set out to make a pickaxe inside a
  shrieker's reach.
- **The start** (`src/eval/deepDarkStart.ts`): the harness locates the nearest ancient city from the run's origin, looks for
  a floor a player can stand on 100 blocks from its middle on one of four sides (a room cut where there is none), sets the
  bot there, sets its spawn at the surface above, and for `ac1` summons a warden on a floor three high toward the middle,
  kept from going back into the ground for ten minutes. The goal names the places the run got.
- **What the harness traces there**, the same for every agent and whatever the body noticed:
  - `shrieker_warning`: each warning the server counted for the bot (its level 1 to 4), read every 2 s. `ac2`'s success reads
    it through the condition `traced`;
  - `warden_health`: the warden's health, its cell and where the bot stands from it across the ground and up, whenever the
    health changed or it walked two blocks; `gone` when it is dead or back in the ground;
  - `deep_dark_start`: the city, the stand, whether a room was cut, and the warning level the bot's player began with (the
    server keeps it for a player across runs on one server; no command resets it).
- **The line without a model**: two fixed programs of the `script` agent (`CITY_CENTRE`, `WARDEN_BY_BOW` in
  `src/eval/agents/scriptAgent.ts`): a plain walk to the middle and then to the frame, and a volley of eight arrows again
  and again at the warden from wherever the bot stands. They are no tactic; they show what the body does there today.

## 5. Tests and measurements

- `npm run typecheck`: clean.
- The round's unit tests and their neighbours, 13 files, 120 tests: all pass. The whole of `npm test` on this machine (Node
  26): 6,321 tests, 10 failing, the same number as before the round's first edit. Nine of them fail on the tree before the
  round too (four digests of clean1, `offLoop28c3`, `offLoop28c4`, three of the supervisor's); the tenth is another test each
  time and passes alone (`lavaHandover10z` before, `trail25e` after). None is in a file the round touched.
- `src/brain/mode1.series.ts` asks the real model whether about 190 labelled tasks get the mode (tasks of the mode in four
  languages and in loose words; tasks that pass the deep dark, that name a warden only to keep away, other bosses, every
  other scenario's goal). **Not run**: it costs money and waits for the owner's word.
- No run with a model was made.

The line without a model, on test servers of the eval's own, the tests' seed, the city whose middle is at (-13616, -2560),
`easy` (`npm run eval -- -s <scenario> -a script --check --origin=-13616,-2560 --out runs/mode1`):

| scenario | runs | outcome | what happened |
| --- | --- | --- | --- |
| `ac2-city-centre` | 2 | 0 of 2 | 3 of the 4 warnings each run, all within the first 32 s; at the frame after 56 s in one, the frame not found by the program in the other; no warden, no hurt |
| `ac1-warden` | 3 | 3 of 3 | the warden dead after 188 to 214 s, about 76 to 80 arrows, 55 to 61 hits counted by `mc.shoot`; no hurt, no warning |

(A run of `ac2` before the warnings were counted reached the frame in 45 s with three `leave_shriekers`, so three warnings
there too; a run of `ac1` whose program gave up when it saw no warden from 28 blocks is left out.)

What the traces show:

- **The walk into the city is heard.** Each warning cut the program with `leave_shriekers`, the body walked 9 to 25 blocks
  out of that shrieker's reach, and the program walked on into the next one's. Three warnings on 100 blocks: one more and a
  warden would have come. Reaching the centre says nothing about the skill, which is why `ac2` asks for no warning.
- **The warden was killed by the body's own flight and a bow.** The program walked toward the warden; at 9 blocks the body
  sneaked away from it (`quiet_away`), the warden came after it, got angry and roared, and the body fled (`flee`, five or
  six times). 16k's flight picks a place out of the boom's reach from everywhere the warden can walk to, and at this place there
  is one: every run the bot ended at (-13748, -51, -2586) and the warden stopped at (-13732, -49, -2583), 16 blocks across
  the ground from it. It stood there for more than two minutes, used no boom, dealt nothing and did not go back into the
  ground while arrows hit it. Its 500 health went at about 8 an arrow that hit. `mc.shoot` picked the catalyst up after the
  kill.
- This is one place of one city. In the open, where a warden walks everywhere, there is no such place: 16f's drill of it
  died (the header of `src/body/wardenFlight.ts`).

## 6. How a test round goes from here

1. A question about one piece of behaviour in the deep dark, and a scenario that shows it (the two of this round, or a new
   one of the family `ac` with a start of `deepDarkStart.ts`).
2. The line first, with no model: `npm run eval -- -s <id> -a script --check --origin=-13616,-2560`. It is free, and it shows
   what the body does before any text for the model is changed.
3. Then the model: `npm run eval -- -s <id> -a brain --origin=-13616,-2560` (the scenario switches the mode on; a run costs
   money). Read the trace: `shrieker_warning`, `warden_health`, the reactions that cut programs, the death.
4. One change for what the trace shows, narrowly: a line of the pack, a skill told in the pack, a rule of the body behind
   `inTaskMode` and a knob, with a server test that measures the knob off and on. Then the same scenario again.
5. When the scenarios pass, the mode is no longer experimental (`TASK_MODES`), which is the owner's decision.

The next rounds, as the first runs suggest them:

- **A quiet walk for programs.** `ac2` fails by plain walking, and no program can sneak: the body's quiet walk exists only
  inside 16f's reactions (`quietMovements` in `src/body/deepDarkWalk.ts`). An option of `mc.goTo` told in the pack alone
  would be the mode's first skill; the line to beat is three warnings on 100 blocks.
- **Which reactions the mode needs changed.** `leave_shriekers` walks out of a reach the task has to cross, and each time
  it cuts the program. `quiet_away` and `flee` cut a program that wants to fight. Measured first with the model, then
  changed for the mode only, each behind a knob.
- **A warden where it can walk everywhere**: a start in the city's halls, and a start with no bow. `ac1` at the edge is
  passed by the line already and says little more.
- **Wool**: whether a way laid with wool or carpet is as silent as the game's data says.
- **The router's series**, once, before the mode is used outside its scenarios.

## 7. Open points

- No model has played either scenario, and the router was not asked with the mode offered. The mode's lines for the router
  and the pack are model-facing text that nothing has measured yet.
- A `## Helper` section of a mode's pack would be offered to every task: helpers are not closed by `when`. The deep dark's
  pack has none.
- With `BRAIN_ROUTER=rules` and a mode on, a sub-agent's part is routed by the rules too; and the last net of an agent whose
  router threw knows no mode.
- A player's warning level stays on a server from run to run (it falls by one every ten minutes). A second run of `ac2` on a
  named server can begin above zero; the eval's own servers are new each time. The start traces the level and does not
  refuse a run for it.
- The harness's warden goes back into the ground ten minutes after its start if nothing disturbs it. No run was that long.
- The start was tried at one city of the tests' seed, where a floor was found at the first side. The room cut where there
  is none, the other three sides and a city found from another origin ran in no game.
- `ac1`'s success is the catalyst carried, so a warden killed by anything but the bot counts when the bot picks the drop up.
- The script's two programs say what the body does at this one place. They are not a measure of the model.
