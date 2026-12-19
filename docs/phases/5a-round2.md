# Phase 5a, round 2: a queue of tasks, an agent that stays

Work stream "general agent", branch `rework/phase-5a`, from 5104d89 (round 1 and phase 4e merged).
This file is the round's record; `docs/phases/5a.md` (round 1 and its review) stays as it is.

## Expectations, written before the model ran

- **`w5-two-tasks-in-order`** (a wooden pickaxe from nothing; 20 s in, the harness adds "Put 8
  cobblestone into the chest at ..."): 3 of 3. The second task waits until the first ends, then
  starts in a context of its own whose journal digest names the first. The first takes some 60 to
  150 s and 3 to 10 calls as `t1` does, the second about as long again (the bot has a wooden
  pickaxe; the chest stands 8 east and 5 south of the start).
- **`w6-urgent-interrupts`** (`t3`'s iron pickaxe; once the stone pickaxe is there, the harness
  adds the chest task as urgent): 2 or 3 of 3. The urgent task stops the program under way, as the
  restart of `w4` does, and takes some 60 to 120 s. The iron task then goes on from its plan with
  the wood and stone steps done and holding; nothing done and still holding is done again. One thing
  may have to be done again although it was done: the cobblestone for the furnace, if the urgent task
  put it into the chest. That is new work, not a redone step. The whole run: about `t3`'s time plus
  the chest task, 250 to 500 s.
- **`w7-idle-night-then-task`** (a wooden pickaxe at dusk, tick 12000; the harness adds the chest
  task at 700 s, after sunrise): 2 or 3 of 3. Zero model calls between the end of the first task and
  the second, in every run (that one is a property of the code, not a chance). The bot digs in at
  dusk and comes out after sunrise, and lives; the one way I expect it to fail is a mob on it before
  the dig is done, or a dig that fails on what it stands on. The second task starts wherever the bot
  is; if that is in its hole, it climbs or digs out first.
- **`w8-night-idle`** is a measurement, not a model run: no task, so no model call; does the bot
  live through the night with reflexes alone, and with the idle routine.
- Regression (`t3` 2, `k4` 2, `w2` 2, `w4` 3): as before. Each eval run is now a queue of one task
  (the scenario's goal) worked by the staying agent; the loop inside is the same, so the numbers
  should not move. `w4`'s restart now restarts the staying agent, which takes the task that was
  running first.
- `w4` with the director (2 runs): not known. The director last ran with the model in 3b; with a
  saved plan it has run only against the scripted LLM.

## What was built

**The queue** ([`src/brain/tasks/queue.ts`](../../src/brain/tasks/queue.ts)): `queue.<bot>.json`
beside the plan files of a world, human-readable JSON. A task in it has an id (also its plan file's
and journal entry's), the goal, a priority (`normal` or `urgent`), when and by whom it was added
(free text: "cli", "harness", later a player's name), its state and how its work last ended. States:
`waiting`; `running`; `set_aside` (an urgent task put it aside); `stopped` (a loop limit or an error
ended its work: open, but not taken again by itself); `done` (finished, or given up by the model);
`cancelled`. Several processes use the file at once (the agent that works it, a command that adds or
cancels a task), so every change is a read, change and write under a lock file held for a few
milliseconds (`queue.<bot>.json.lock`, taken over after 10 s when its process died), and a revision
number in the file goes up with each write, which a running agent compares to notice a change.
"Add a task" is one call, `TaskQueue.add({ goal, priority, by })`, for a command now and for a chat
line in 5c. Ended tasks beyond the last 30 drop out of the file; the journal keeps them.

The order (`nextTask`): a task left `running` by a process that ended goes on first (Ctrl-C); then
urgent tasks, oldest first; then the task an urgent one put aside; then normal tasks, oldest first.
An urgent task puts a running normal one aside; it does not put another urgent one aside (it waits
first in line). The same goal (case and spacing aside) is not queued twice while it is open: adding
it again leaves the task where it is, makes it urgent if asked, and puts a stopped one back to
waiting.

**One plan file per task** ([`src/brain/tasks/store.ts`](../../src/brain/tasks/store.ts)). Round 1
kept one plan file per agent; a task put aside needs its plan kept while another runs, so plans now
live in `plans.<bot>/<task id>.json`, one per task (round 1's `plan.<bot>.json` is moved in on
first open). `beginTask(id, goal)` goes on with the task's open plan or starts one under that id
and leaves other open tasks alone; round 1's `begin(goal)` (by goal, closing other open tasks as
abandoned) stays for use without a queue. A session can now end as `set_aside` (the task stays
open) or `cancelled` (closed). Plan files of ended tasks beyond the last 50 are deleted; their
journal entries stay. Only the agent's own process writes plans and the journal; a cancel from a
command marks the queue entry (`closePending`) and the agent closes the plan and journal entry the
next time it looks.

**The agent that stays** ([`src/brain/agent.ts`](../../src/brain/agent.ts), `TaskAgent`). It takes
the queue's tasks one at a time, each in a loop of its own (a new `Brain`, or a `Director`, with a
new context and cache key, going on from the task's plan when there is one), so the system prompt
is the one stable text and each context's journal digest names the tasks before. While a task runs
it reads the queue every 500 ms: a cancel stops the loop as `cancelled`; an urgent task stops a
normal one as `set_aside` (the running program is interrupted as a stop does, the plan stays as
saved, and the session's end says "set aside: set aside for the urgent task ..."). When the urgent
one has ended, the task put aside starts again as a resumed task: its first message is round 1's
resumed message, with every step's was and is and how the last session ended. With nothing to do
it waits, connected, reading the queue every 500 ms and the memory recorder's events (a death
while waiting is in memory and in the trace), without a model call: the wait has no model to call.
A task that arrives ends the wait within a poll. `stop()` is Ctrl-C: the loop is stopped, the task
stays `running` and goes on first at the next start.

**The journal** gets `set_aside` ("put aside for an urgent task, still open") and `cancelled`, and
a count of how often a task was put aside. A task put aside and finished later has one entry,
`finished`, over two sessions, "put aside once" (as a stopped and resumed one has). Being put aside
is not a problem: nothing is added under "Went wrong".

**The CLI** ([`src/brain/cli.ts`](../../src/brain/cli.ts)):

```text
npm run agent -- [--goal "<task>"] [--until-empty] [--director] [--no-shelter] [--out dir]
npm run agent -- --resume [...]
npm run agent -- --add "<task>" [--urgent] [--by <name>]
npm run agent -- --list
npm run agent -- --cancel <number or id> [--by <name>]
```

`--add`, `--list` and `--cancel` work on the queue file whether the agent runs or not: no server
connection and no lock, and no API key. Starting the agent (anything else) holds the server's lock
as before, connects, waits for the chunks and works the queue; without `--until-empty` it stays and
waits for tasks until Ctrl-C. A second start on the same server is refused as before, now with
"To give the agent that runs there a task: npm run agent -- --add ...".

**The harness.** A scenario's `tasks` are given to the agent while it runs, each once, at a time
after the start or when a condition holds (`ScenarioTask`); the run's result lists when each came
and the model calls made before it (`tasksAdded`). An agent session may have `addTask` and `status`
(whether it waits, since when, how each task ended). The brain and director eval agents are now the
staying agent: the scenario's goal is the first task in a queue in the run's temporary memory, later
tasks come through `addTask`; an agent that stays never says it is done, so the runner ends a run
when it has been waiting 1.5 s after its last task and nothing more is to be added, taking the last
task's claim as before (false claim or gave up). A scenario can be about staying alive (`survive`):
it runs to the end of its budget and succeeds there if the bot never died. The script agent got the
same queue: tasks in turn, an urgent one interrupting a normal one (whose stages run again and skip
what is done), the idle routine while nothing is left.

**Renamed steps keep their tries** ([`matchSteps`](../../src/brain/plan.ts)). A step in a new
`update_plan` is the same as an earlier one when title and condition match (as before), else when
the title matches (note and tries carried, the changed condition must hold again, as before), else
when its condition is the same under another title: then note, tries and the check that held carry
over. Each earlier step is matched once, in order. A step without a condition is never matched by
its condition alone, and one whose title and condition both changed cannot be told apart (round 1's
agent run had one: its chest step's placeholder position (0, 0, 0) became the chest's real one).

## Decisions where the brief left them open

- **`--goal` with another goal** no longer abandons anything. A goal on the command line is "do
  this now": it goes into the queue as urgent, so it runs first, and a normal task that was under
  way (left `running` by an earlier Ctrl-C, or waiting) goes on afterwards from its plan. With a
  queue nothing has to be thrown away, and round 1's "abandoned" only lost work. The goal is added
  only once the process holds the server's lock: a start that is refused because an agent already
  runs there must not leave its goal in that agent's queue (it says to use `--add`). `--goal` with
  the goal of an open task does not add it twice: that task goes first.
- **Cancelling** is a queue command: `--cancel <number or id>`. A waiting task that never started
  just goes (no journal entry: it was never worked on). A running one is stopped within half a
  second and its plan and journal entry close as `cancelled`. One with a plan that does not run (put
  aside, stopped) is marked, and the agent closes it the next time it looks (at once if it runs, at
  its next start if not), because only the agent's process writes plans and the journal.
- **A limit or an error** (the loop's turn, token or time limit; an exception from the model) ends
  the task's work as `stopped`: open, with its plan, but not taken again by itself, so that a task
  that cannot be done does not spend the model's budget again and again. `--resume`, or adding the
  same goal again, puts it back.
- **An urgent task does not put another urgent one aside**: it waits, first in line. Only normal
  tasks are put aside, so at most one task is ever set aside at a time.
- **The journal for a task put aside and finished later**: one entry, `finished`, its sessions
  counted (two), "put aside once", the time worked summed over both sessions. The set-aside
  session's end is in the plan file (`how: "set aside: set aside for the urgent task ..."`).
- **Each task in its own context** with its own cache key; nothing of one task's conversation goes
  into the next. What carries over is memory and the journal digest, as for a new `--goal` before.
- **The idle routine** (below) is code with today's actions, run through `run_program` like any
  program, so the reflexes and the player rules apply to it; it is on by default and
  `BRAIN_IDLE_SHELTER=off` (or `--no-shelter` for `npm run agent`) turns it off.
- **One change in the body** (`src/body/reflexes.ts`, below): while the bot is sealed in, the
  reflexes do not react to mobs. The `w7` model runs showed the unarmed `flee` digging the bot out of
  its shelter, for a zombie that could not reach it. No routine of mine can stop a reflex, so this
  had to be in the body.

## Idle through a night: measured first

`w8-night-idle`: the staying agent with nothing in its queue, from dusk (tick 12000, set by the
setup) for 720 s, past sunrise, on the surface of a forest, with a stone sword, a stone pickaxe, 8
cooked beef and 16 dirt; `survive`: success is being alive at the end with no death. `w9-night-idle-
bare`: the same with an empty inventory (no sword: the reflexes run from monsters instead of
fighting them). Reflexes only: the idle routine was off by default then (now `BRAIN_IDLE_SHELTER=off`). No model call in any
of these runs (0 calls each, as there is no task). That mobs were about is not an assumption: in the
second night on server 4, 1 zombie, 4 skeletons, 6 creepers and 1 spider were within 64 blocks of
the waiting bot at tick 15931 (read over RCON, `execute ... if entity`).

| | runs | alive at the end | deaths | lowest health | what came | run directories |
| --- | --- | --- | --- | --- | --- | --- |
| `w8`, stone sword | 4 | 4 | 0 | 20, 20, 20, 11 | in one night a skeleton (two arrows), two zombies, a skeleton and a spider, all killed by the defend reflex (their drops in the inventory); it ate once; nothing came near in the other three | `2026-11-14_w8-night-idle_brain` (server 4), `2026-11-14_w8-night-idle_brain` (server 5) |
| `w9`, nothing | 2 | 2 | 0 | 12, 20 | `flee` twice in each ("no weapon and zombie 5.6 blocks away"), one `defend` | `2026-11-14_w9-night-idle-bare_brain` (server 4), `2026-11-14_w9-night-idle-bare_brain` (server 5) |


Ticks: the `w8` runs' mean tick was 7.5 to 14.8 ms with no sample over 50 ms; the `w9` runs' 18.2
and 21.3 ms, with 1 and 2 samples over 50 ms (worst 52.3 and 67.6 ms), never two in a row: no run
is marked `SERVER FELL BEHIND`.

Six nights, six alive. The seventh was not: `w7`'s script run with reflexes only
(`2026-11-14_w7-idle-night-then-task_script`, server 4) finished its wooden pickaxe at
34 s and then waited at dusk by water, and died four times before the morning: "slain by Drowned"
at 256 s, "shot by Skeleton" at 288 s, "slain by Drowned" at 444 and 667 s, each at y 62 to 64 (the
water's level). After each death it respawns at the start and waits there again; and a death
drops the inventory, so the second task given at 700 s gave up at once ("stone drops nothing
without a tool": the pickaxe was gone). What kills it: Drowned, which come out of the water at
night, and a skeleton's arrows; with no weapon the reflexes run rather than fight (which reflex ran
is not recorded: the script agent does not trace reflex events).

**The fix, with today's actions**: the idle routine ([`src/brain/idle.ts`](../../src/brain/idle.ts)),
now on by default (`BRAIN_IDLE_SHELTER=off`, or `npm run agent -- --no-shelter`, turns it off). It is
a program run through `run_program` like any other, so the reflexes and the player rules apply to
it. At dusk (tick 12500) it steps away from water or lava next to where it stands (a hole beside
water fills, and Drowned walk the river bed), digs three blocks down under the feet with
`pillar(-3)` and places a carried block over the head in the ground's own level; an hour of game
time after sunrise (tick 1000) it digs the roof and climbs out with `pillar(3)`. When it finds itself
out of its hole at night it digs in again where it is; a failed try waits a minute. Three down, not
two: with the feet two below the ground the cell over the head is above the ground, with nothing
beside it to place against (the system prompt's advice, "dig two blocks down, put a block over your
head", has the same flaw; not changed this round). A server test digs in and out on a mound of
dirt (`brain.itest.ts`).

**Nights measured, with the routine and without it.** One row per night. A night here is an idle
stretch from dusk past sunrise.

| run | shelter | deaths | out of the hole by a reflex | run directory |
| --- | --- | --- | --- | --- |
| `w8` ×4 (stone sword) | off | 0 | – | `2026-11-14_w8-night-idle_brain`, `2026-11-14_...` |
| `w9` ×2 (nothing) | off | 0 | – | `2026-11-14_w9-night-idle-bare_brain`, `2026-11-14_...` |
| `w7` script | off | 4 | – | `2026-11-14_w7-idle-night-then-task_script` |
| `w7` script | on | 0 | once, at 538 to 543 s; dug in again at 618 s | `2026-11-14_w7-idle-night-then-task_script` |
| `w7` brain, server 4 | on | 0 | `flee` ("no weapon and zombie 5.7 blocks away") at 287 s; then six dig-in tries: four failed on the ground it stood on, two were cut short by flights; nine more flights and seven hits, the last a creeper's blast (11), down to health 6 | `2026-11-14_w7-idle-night-then-task_brain` |
| `w7` brain, server 5 | on | 0 | `flee` ("creeper 6 blocks away") at 450 s; dug in again at 541 s, away from water | `2026-11-14_w7-idle-night-then-task_brain` |
| `w7` brain, server 4 | on, sealed in | 0 | none: in the hole from 246 to 659 s | `2026-11-14_w7-idle-night-then-task_brain` |
| `w7` brain, server 5 | on, sealed in | 0 | none: in the hole from 83 to 656 s, no hostile within 6 blocks traced | `2026-11-14_w7-idle-night-then-task_brain` |
| `w9` (nothing), server 5 | on, sealed in | 0 | none: in the hole from 34 to 658 s; a skeleton within 5.5 and 4.9 blocks while dug in (traced at 194 and 324 s), no reflex, health 20 throughout | `2026-11-14_w9-night-idle-bare_brain` |

In short:

- **Without the routine, 7 nights:** one of them killed the bot four times.
- **With the routine, 6 nights, no death:**
  - In the first three, a reflex took the bot out of its roofed hole each time, and it had to dig in again in the dark.
  - In the 3 nights with the body change below, it stayed in.

That is few nights. I made the routine the default after one of them, and that rests on little. The default can be measured
again with `--no-shelter` / `BRAIN_IDLE_SHELTER=off`. Those switches are for exactly that: they measure the reflexes
alone. They are also for a bot that must not dig where it waits: in a base, on a build, on a farm,
in a test arena. At dusk the routine digs a hole three deep wherever the bot stands.

**Sealed in: the reflexes leave alone what cannot reach the bot**
([`src/body/reflexes.ts`](../../src/body/reflexes.ts), `sealedIn`, a few lines). In the first `w7`
brain night, a zombie walked past 5.7 blocks off, through the ground. The unarmed `flee` then dug the
bot out of its roofed hole and into the night. Now, while the bot has solid blocks on all four
sides at feet and head and one over its head, the reflexes treat no mob as near. A mob there
cannot reach the bot or see it. Without sight, a creeper does not swell and a skeleton does not
shoot. So the bot neither runs nor fights, and the shelter stays shut. Barriers do not count
(test arenas). Air, lava, fire, the dragon's breath and eating are as before. A shaft open
above, or a tunnel open at one end, is not sealed, so mining is not affected. Unit test in
`idle.test.ts`. The idle routine now also traces a hostile within 6 blocks while the bot is dug
in (`hostile_near`, at most every 30 s), so a night shows whether something came by.
In the bare night with the change (`w9`, the last row), a skeleton came within the unarmed flee
range (6 blocks) twice while the bot was dug in, and nothing happened. In the two `w9` nights
without the routine, the same bare bot ran twice per night. The two `w7` nights with the change
traced no mob that close (the first ran before the trace existed). The `w9` night meets the load
rule (median CPU idle 63.7 %, median probe 35.8), though it had a burst of 15 samples below 50 % idle.

The `w6` script run that the crash cut (below) stood the first half of a night in its mining pit, with sandstone over
its head, and did not die. The server went down before morning, so it does not count.

## The machine during the runs

Servers 4 and 5 went down (below) and came back. Nothing measured or tested in the 50 minutes
from just before the crash until they were back counts, whether it is marked `SERVER FELL BEHIND` or not. After
that the other work on the Mac (an Xcode build, an iOS simulator with UI tests, headless Firefox)
came and went in bursts, with the CPU at 0 % idle for minutes at a time. From then on:

- **Before each run** a gate waits until three checks in a row, 20 s apart, find the CPU 50 % idle
  or more (`top -l 2 -n 0 -s 2`) and a single-thread probe at 25 or more (`cpuprobe.mjs`, normal
  29 to 36). Soon after, each run became its own eval behind the gate, not three in one.
- **During the runs** both are logged every 10 s.
- **The rule for counting a run**, written down before the later runs ended: a run counts
  when it is not marked `SERVER FELL BEHIND` and, over its span, the median CPU idle was 40 % or
  more and the median probe 25 or more. Medians, because short bursts came during almost every run.
  Every run that does not meet it is listed below as discarded for load, and repeated.
- **The server tests too.** `npm run test:shards -- --servers 4,5` waited 503 s at the gate. It
  started (`runs/itest_2026-11-15`), and from 3 minutes in it ran with the CPU at a
  median 0 % idle over its 81 samples (headless Firefox tests of another project). Result: 157 of
  168 passed. The failures:
  - Nine are in `setup.itest.ts`. Nether starts got "spreadplayers found no spot" 24 times from
    the seventh start on; after that the bot stayed in the Nether, and every End test after it
    failed ("the bot is in the_nether, not the End, after the teleport").
  - Two are in `body.itest.ts`: the surface reflex under a ceiling timed out, and the staircase
    took 6 steps instead of 5.
  - It is discarded by the rule and was run again (below).

## Runs (gpt-6-luna, `-a brain`)

The harness stops the agent once the success condition holds. So in the analysis, the last task of
a successful run ends as `stopped`, and the queue keeps it open; the run's outcome is the runner's.
"Counted" means not marked `SERVER FELL BEHIND`. For runs after the servers were back, it also means the run met the
load rule above. Runs before that window of 50 minutes had no load log. Seconds and calls are per run, in order; a
discarded run is in brackets.

| scenario | counted | success | seconds | calls | run directories |
| --- | --- | --- | --- | --- | --- |
| `w5-two-tasks-in-order` | 3 | 3 of 3 | 86.1, 75.0, 56.3 ([172.8] fell behind) | 9, 9, 8 ([21]) | `2026-11-14_w5-two-tasks-in-order_brain` (server 5), `2026-11-14_..._brain` (server 4) |
| `w6-urgent-interrupts` | 3 | 3 of 3 | 256.3, 281.2, 306.8 | 11, 12, 18 | `2026-11-14_w6-urgent-interrupts_brain` (server 5) |
| `w7-idle-night-then-task` | 4 | 3 of 4 | 909.0, 1133.2, gave up at 1305.8, 732.6 | 14, 21, 57, 12 | `2026-11-14_...` (4), `R467` (5), `R469` (4), `R476` (5), all `_w7-idle-night-then-task_brain` |
| `t3-iron-pickaxe` | 2 | 2 of 2 | 193.8, 268.2 | 6, 8 | `2026-11-14_t3-iron-pickaxe_brain` (server 5) |
| `k4-diamond-with-iron-kit` | 2 | 2 of 2 | 266.0, 438.0 | 4, 19 | `2026-11-14_...`, `2026-11-14_k4-diamond-with-iron-kit_brain` (server 4) |
| `w2-iron-to-chest` | 2 | 2 of 2 | 310.8, 238.6 | 7, 7 | `2026-11-14_...`, `2026-11-14_w2-iron-to-chest_brain` (server 5) |
| `w4-iron-pickaxe-resumed` | 3 | 3 of 3 | 178.9, 181.1, 129.4 ([160.1] load, [249.1] fell behind) | 6, 7, 6 ([7], [6]) | `2026-11-14_...` (runs 1 to 3), `2026-11-14_...`, `2026-11-14_w4-iron-pickaxe-resumed_brain` (server 5) |
| `w4-iron-pickaxe-resumed`, director | 1 | 1 of 1 | 346.4 ([330.0] fell behind) | 21 ([29]) | `2026-11-14_w4-iron-pickaxe-resumed_director` (server 5) |

**Discarded and not in the table:**

- `2026-11-14_w4-iron-pickaxe-resumed_brain`: in the crash's 50 minutes. Run 1 fell behind, run 2 was cut by the crash, run 3 could not join.
- `2026-11-14_w4-iron-pickaxe-resumed_brain` and `2026-11-14_w6-urgent-interrupts_script`: stopped by me, when the CPU went to 0 % idle a minute after they started.
- `2026-11-14_w6-urgent-interrupts_script`: success in 178.3 s, but the median CPU idle over the run was 7.6 %.
- `2026-11-14_..._brain` run 2: success, but the median idle was 1.2 % and the median probe 23.1.

**Delayed by the gate:** each run waited before it started, from 3 to 326 s; the longest waits were 277 s and 326 s. All waits are in `gate.log`.

What the traces show:

- **Two tasks in order (`w5`)**:
  - In every run, the chest task was added at 20 s, while the first task ran (2 or 3 calls in).
  - It waited and started the moment the first ended (at 40.8, 27.5 and 23.8 s in the counted runs), in a new context with its own cache key.
  - The second context's first message has the journal digest: `- just now: "Obtain a wooden pickaxe. ..." finished, success claimed, 41 s of work, 4 of 4 steps done.`
  - The system prompt is the same text in every context of every run (compared in the traces).
- **Urgent interrupt (`w6`)**:
  - The urgent task was added at 125.3, 80.3 and 68.5 s (3, 3 and 4 calls in). Each time, the iron task was set aside within 0.3 s.
  - The chest task ran in its own context (23, 75 and 87 s) and finished. The iron task then started again from its saved plan, as a resumed task.
  - The chest task's context's digest says `"Obtain an iron pickaxe. ..." put aside for an urgent task, still open, 80 s of work, put aside once, 2 of 4 steps done`.
  - The resumed contexts ran 3, 3 and 6 programs, no `update_plan`, and made no wooden or stone pickaxe again.
  - The expectation (2 or 3 of 3, 250 to 500 s) held.
- **Idle with a night (`w7`)**:
  - The idle stretches lasted 622.2, 678.2, 463.7 and 625.1 s, with 0 model calls in each (`llmCallsDuring` in `agent_idle_end`, and the calls before and after match). No death while idle.
  - The bot dug in 3.8 to 9.1 s after the first task ended. It came out at 656 to 659 s in three runs; in the first run it was no longer in a hole by then (table above). The second task came at 700 s.
  - The one failure is in the second task, not in the night. On the server, `forest` was found at a shore, so the setup's chest stood at sea level by the water, and the bot had walked 280 blocks away for acacia logs in the first task. Back at the chest, it dug for stone in a sand seabed, suffocated in a wall at 1140 s ("EvalBot suffocated in a wall"), and its pickaxe and stone lay behind blocks it could not get through. It gave up at 1305.8 s.
  - The expectation was 2 or 3 of 3, with zero calls between the tasks. That held for the calls; 3 of 4 succeeded.
- **The idle stretches** of the other runs are the 1.5 s between the last task's end and the runner's stop.

Tokens over all model runs of this round: 5779891 in (4881710 cached) / 94447 out, in 365 calls. That
counts the runs above, the discarded ones, the stopped one and the CLI run.

## The director with a saved plan (E)

`w4-iron-pickaxe-resumed -a director`, 2 runs (`2026-11-14_w4-iron-pickaxe-resumed_director`,
server 5): 2 of 2. Run 1: 346.4 s, 21 calls, restart at 74.9 s; the restarted director found its
milestone plan and went on with milestone 2 at once. Run 2: 330.0 s, 29 calls, restart at 120.4 s;
milestone 2 was still pending and its next worker went on from the steps the first had saved; this
run is marked `SERVER FELL BEHIND` (15 of 65 samples) and does not count. Nothing broke, so nothing
was fixed. The renamed-step rule (above, `matchSteps`) is tested in `plan.test.ts`; no run showed a
rename by condition, so its effect in a model run is not measured.

## The real CLI run (server 5, 4 minutes)

The commands a person types, run by a driver script with `MC_SERVER=5` and
`BRAIN_MEMORY_DIR=memory/round2-cli`:

1. `npm run agent -- --goal "Obtain a stone pickaxe."`, in a process group of its own, as a terminal runs it.
2. Then `--add "Put 4 cobblestone into a chest that you place next to your crafting table."`.
3. 10 s later, `--add "Craft a stone sword." --urgent --by Dev`, then `--list`.
4. After all three ended: two minutes idle, `--add "Craft a wooden shovel."`, and Ctrl-C (SIGINT) to the group once it had ended.

The world on server 5 is a lasting one. The bot `AgentBot_1` still carried round 1's stone pickaxe,
so the first task ended at once ("The goal was already met"). The chest task was running when the
urgent one came. Its console (`src/brain/cli.ts`; the time each line began with is left out here):

```text
task: Put 4 cobblestone into a chest that you place next to your crafting table. (normal)
task ended: Put 4 cobblestone into a chest that you place next to your crafting table.: set_aside - stopped from outside
task: Craft a stone sword. (urgent)
...
(all three done; the driver waits two minutes)
while waiting: dig in for the night: ok
waited 123 s, 0 model calls, 0 deaths
task: Craft a wooden shovel. (normal)
task ended: Craft a wooden shovel.: finished - Crafted a wooden shovel at the nearby crafting table ...
while waiting: dig in for the night: ok
Stopping... (Ctrl-C again to quit at once)
waited 11 s, 0 model calls, 0 deaths
LLM calls 18 | tokens in 194868 (cached 137381) out 2746
```

- `--list` right after the urgent add showed `2. [set aside] Put 4 cobblestone ... (added just now by cli, put aside once ...): set_aside` and `3. [running] Craft a stone sword. (added just now by Dev, urgent ...)`.
- The process exited with 1 after the Ctrl-C, as designed.
- The set-aside task's plan file (`plans.AgentBot_1/20261114-fdd0.json`) has two sessions: the first ended with `"how": "set aside: set aside for the urgent task \"Craft a stone sword.\""`, and the second, resumed, ended `finished`.
- The console's `stopped from outside` after `set_aside` is the loop's generic summary; the plan file has the reason.
- Trace: `runs/2026-11-14_agent.jsonl`.

The queue file, `memory/round2-cli/127.0.0.1-25569/queue.AgentBot_1.json`, after Ctrl-C:

```json
{
  "version": 1,
  "agent": "AgentBot_1",
  "rev": 14,
  "tasks": [
    {
      "id": "20261114-cc7f",
      "goal": "Obtain a stone pickaxe.",
      "priority": "urgent",
      "addedAt": "2026-11-14",
      "addedBy": "cli",
      "state": "done",
      "startedAt": "2026-11-14",
      "endedAt": "2026-11-14",
      "outcome": "finished"
    },
    {
      "id": "20261114-fdd0",
      "goal": "Put 4 cobblestone into a chest that you place next to your crafting table.",
      "priority": "normal",
      "addedAt": "2026-11-14",
      "addedBy": "cli",
      "state": "done",
      "startedAt": "2026-11-14",
      "putAside": 1,
      "outcome": "finished",
      "endedAt": "2026-11-14"
    },
    {
      "id": "20261114-b124",
      "goal": "Craft a stone sword.",
      "priority": "urgent",
      "addedAt": "2026-11-14",
      "addedBy": "Dev",
      "state": "done",
      "startedAt": "2026-11-14",
      "endedAt": "2026-11-14",
      "outcome": "finished"
    },
    {
      "id": "20261114-c82a",
      "goal": "Craft a wooden shovel.",
      "priority": "normal",
      "addedAt": "2026-11-14",
      "addedBy": "cli",
      "state": "done",
      "startedAt": "2026-11-14",
      "endedAt": "2026-11-14",
      "outcome": "finished"
    }
  ]
}
```

The journal, `journal.AgentBot_1.json` beside it: one entry per task, newest last. The set-aside task
has one entry over two sessions, "putAside": 1, finished.

```json
[
  {
    "id": "20261114-cc7f",
    "goal": "Obtain a stone pickaxe.",
    "outcome": "finished",
    "claimedSuccess": true,
    "startedAt": "2026-11-14",
    "endedAt": "2026-11-14",
    "workedSeconds": 5,
    "sessions": 1,
    "deaths": 0,
    "llmCalls": 2,
    "steps": {
      "done": 1,
      "total": 1
    },
    "problems": [],
    "summary": "The goal was already met: the inventory contains one stone pickaxe."
  },
  {
    "id": "20261114-b124",
    "goal": "Craft a stone sword.",
    "outcome": "finished",
    "claimedSuccess": true,
    "startedAt": "2026-11-14",
    "endedAt": "2026-11-14",
    "workedSeconds": 34,
    "sessions": 1,
    "deaths": 0,
    "llmCalls": 5,
    "steps": {
      "done": 3,
      "total": 3
    },
    "problems": [],
    "summary": "Crafted a stone sword at the nearby crafting table using two cobblestone and one stick.",
    "observed": "The current inventory contains stone_sword x1."
  },
  {
    "id": "20261114-fdd0",
    "goal": "Put 4 cobblestone into a chest that you place next to your crafting table.",
    "outcome": "finished",
    "claimedSuccess": true,
    "startedAt": "2026-11-14",
    "endedAt": "2026-11-14",
    "workedSeconds": 63,
    "sessions": 2,
    "deaths": 0,
    "llmCalls": 7,
    "steps": {
      "done": 4,
      "total": 4
    },
    "putAside": 1,
    "problems": [],
    "summary": "Used the existing chest directly next to the crafting table and deposited 4 cobblestone; the chest now holds 20 cobblestone total.",
    "observed": "The chest at (152,64,80), adjacent to the crafting table at (151,64,80), was inspected after deposit and held 20 cobblestone."
  },
  {
    "id": "20261114-c82a",
    "goal": "Craft a wooden shovel.",
    "outcome": "finished",
    "claimedSuccess": true,
    "startedAt": "2026-11-14",
    "endedAt": "2026-11-14",
    "workedSeconds": 12,
    "sessions": 1,
    "deaths": 0,
    "llmCalls": 4,
    "steps": {
      "done": 2,
      "total": 2
    },
    "problems": [],
    "summary": "Crafted a wooden shovel at the nearby crafting table using birch planks and sticks; the inventory now contains wooden_shovel x1.",
    "observed": "The post-crafting inventory showed wooden_shovel x1."
  }
]
```

## Servers 4 and 5 went down

Both servers' watchdogs stopped them within two seconds of each other: "A single server tick took
60.08 seconds" (60.04 on the other), then "Considering it to be crashed, server will forcibly
shutdown". The crash reports are in the containers, one in each:
`/data/crash-reports/crash-2026-11-14_<time>-server.txt`.

Just after the crash the machine's load average was 978: an iOS simulator was starting, an Xcode build of
another project was running, and `BTLEServer` was at 99%. The Docker VM also held other containers
beside the five servers, and swap was in use inside it (619 and 507 MiB). Servers 1 to 3 stayed up.

The coordinator restarted servers 4 and 5. Cut by the crash, and repeated afterwards: the
`w4` brain batch then running (run 2 disconnected, run 3 could not join, `w2` not started) and a `w6`
script run. That `w6` run had already given up on a script bug (below).

The `w6` script run again (`2026-11-14_w6-urgent-interrupts_script`, server 4, load rule
met): success in 179.7 s. The urgent chest task came at 84.1 s, when the stone pickaxe was there.
The iron task was set aside, the chest task finished at 89.3 s, and the iron task went on and
finished at 179.5 s. 0 calls.

## Bugs found and fixed

- **Two evals started in the same second shared a run directory** and mixed their traces (`w8` on
  servers 4 and 5). `src/eval/cli.ts` now claims the directory with an exclusive `mkdir`, and adds
  `-2`, `-3` when it exists.
- **The runner ended a run before a later task was given.** The `w5` script finished its first
  task before the 20 s task came, and the run ended at 22 s as a false claim. The runner now ends a
  run on idle only when every task was added and the agent has been idle since after the last one
  (`idleSince > lastAddedAt`). Both agents clear `idleSince` when a task is added.
- **The trace field `task`** of the staying agent overwrote `brain_start`'s task object; it is now
  `taskId`.
- **The idle dig two down** left the roof cell above the ground (above).
- **The flee reflex dug the bot out of its roofed hole** (above). The reflexes now leave mobs alone
  while the bot is sealed in (`src/body/reflexes.ts`).
- **Script programs:**
  - The `w5` to `w7` chest program lost its cobblestone to the pathfinder climbing out of the pit. It now walks to the chest first and tops up the stone there.
  - `t3`'s stone stage threw on `cannot_dig` ("sand ... is in the way") instead of trying other stone; the `w6` script run that the crash cut gave up on it at 72 s. It now skips that stone.
- **A brain itest** set its urgent task on a 4 s timer that fired before the bot had logs. It now
  waits for 3 logs.
- **The CLI's console printed UTC** times. It now prints the terminal's local time.

## Found, not fixed

- **`deposit` reports items the pathfinder spent on the way as deposited**, and calls any failure
  "is full" (`src/body/storage.ts`, not mine). The first `w6` script run gave up on it.
- **`w7`'s chest can stand by the sea.** `cobbleToChest` puts it where the setup put the bot, and
  in one run that was at a shore at sea level (above). A check for dry ground there would change the
  scenario between runs, so it was left as it is this round.
- **The system prompt's "dig two blocks down"** advice has the flaw of the two-deep dig (above).
- **A scenario whose later task waits on a condition that never comes** idles to the end of its
  budget. The `w6` script run that gave up at 72 s would have waited 2400 s. The runner could end
  such a run; not done.
- **The console's "set_aside - stopped from outside"** shows the loop's generic summary, not the
  reason (cosmetic; the plan file has the reason).
- The director itest showed 6 of 8 sticks once and passed on the rerun (a flake).

## Outside my files

- `src/body/reflexes.ts`: `sealedIn` and its use in the hostile part of the tick (15 lines added, 2 changed).
  Without it, the shelter does not hold (above).
- `src/eval/cli.ts`: `claimOutDir`, for the run directory clash above (18 lines added, 1 changed).
- `docs/phases/5a-round2.md`: this record.
- Not changed: `.env.example` does not mention `BRAIN_IDLE_SHELTER`; the usage text does.

## Tests

- `npm run typecheck`: clean.
- `npm test`: 223 of 223 (201 before this round), behind the gate.
- `npm run test:shards -- --servers 4,5`: 168 of 168 (166 before), in 15 minutes
  (`runs/itest_2026-11-15`). It waited 345 s at the gate. Over the run the median CPU idle
  was 60.3 % and the median probe 36.0. The run before it is discarded (see "The machine
  during the runs").

## Not done, not verified

- **The sealed-in change:**
  - It is tested by a unit test, and in 3 nights the bot was not taken out of its hole.
  - Only once (`w9`) is a mob within the flee range recorded while the bot was sealed in.
  - The regression runs are mixed. `t3`, `w2`, `w6`, the first counted `w4` and the first two `w5`
    ran before the change; `k4`, the last two `w4` and the last `w5` ran after it.
    Runs before the crash also had the shelter off by default. In single-task runs the bot is never
    sealed in, and is not idle at night, during the task, so neither change should move them.
- **Nights with the routine:** 6 (3 of them with the sealed-in change); without it, 7. That is not enough to give a rate of deaths. The
  default rests on the one deadly night without the routine and on no death with it.
- **Renamed steps:** the rule is tested in `plan.test.ts`. No model run renamed a step by
  condition, so its effect in a run is not measured.
- **The CLI run:** one run, on a world where the first task was already done. The urgent task
  interrupted the second task, not the first.

## After the review: two fixes to the idle routine

The review found two ways the idle routine left the bot without its shelter. Both are fixed in
[`src/brain/idle.ts`](../../src/brain/idle.ts) only. The dig-in and the dig-out are now programs
built by `digInCode(avoid, radius)` and `digOutCode(hole)`, and run through `run_program` as before.

**1. The dig-in failed where the bot stood, and was tried the same way all night.**
- **What happened.** In `runs/2026-11-15_w8-night-idle_brain` (the review's run), all ten
  dig-ins, from 25 to 610 s and one a minute, failed with "no solid column to dig down within 12
  blocks on this level: the block under the feet has air under it". The bot spent the night on
  the surface.
- **What the dig-in does now.** It digs where the bot stands only when the ground there will do:
  - three diggable solid blocks under the feet, and a fourth to stand on;
  - solid all round the two cells the bot will stand in, so it is sealed in;
  - no water or lava beside any of it, from head level down to the floor.
- **When the ground will not do,** it looks ring by ring outwards, up to 4 blocks down and 3 up,
  for the nearest standing place whose ground will. It walks there and digs in there. It tries up
  to three such places when one cannot be reached.
- **Not the same way again.** A refused or failed dig-in reports where it was. The routine leaves
  that place, and any it could not reach, out of every later search that night. Each search looks
  further than the last: 12, 16, then 20 blocks. The list is cleared in the morning. The walk away
  from water, which round 2 did before digging, is now part of the same test of the ground.
- **The server test** (`brain.itest.ts`): a dirt mound three deep with one block over its middle,
  with air under that block, and the bot on it at dusk. It ends in a roofed hole three down in
  the mound, beside the block.

**2. Coming out failed for want of a block.**
- **What happened.** In `runs/2026-11-15_w9-night-idle-bare_brain` (the bare bot), the
  dig-in dug three blocks and got two dirt and one leaf litter. The litter lay in the feet's
  cell and broke when the block under it was dug. The third block, at the bottom, gave nothing. Going by its dig, from before 35.0 s
  (y 114) to 40.3 s (dug in, roof on), it was most likely stone, which drops nothing by hand. The
  chunk is not loaded now to read it back over RCON. The roof took one dirt. In the morning
  the roof was mined back (dirt 2), and `pillar(3)` stopped after two: "missing_item: no blocks
  left to build on after 2". Leaf litter is no pillar block. The bot stayed one below the ground.
- **What the dig-in does now.**
  - It counts, for each place, what the three dug blocks will give for a pillar: dirt by hand;
    stone, deepslate and netherrack only with a pickaxe.
  - It prefers a place where that and what the bot carries make three.
  - The roof is first a block that is not a pillar block (andesite, diorite, granite, tuff,
    calcite, coarse dirt, sandstone, planks), so the pillar blocks stay. A dirt roof comes back
    when it is mined in the morning.
  - Sand and gravel are no longer used for the roof: over the bot's head they would fall onto it.
- **What the dig-out does now.**
  - It mines the roof, then builds up on a pillar as far as the carried blocks go.
  - For the rest of the way, or all of it with no blocks, it digs a step into the side of the hole and walks up it. That is the block over its head, then the side cell one higher and the one over that. It repeats this until it stands on the ground.
  - Without a hole of its own (a cave, or a block over the head already at dusk), the morning digs nothing. Round 2 would have mined the cave's ceiling and pillared three up.
- **The server test:** an empty inventory, on a mound of dirt over stone. The dig gives one dirt;
  the roof takes it. In the morning, the roof mined back makes a pillar of one, then steps the
  rest of the way. It ends on the ground.

**The old programs fail in both new setups.** Run once on server 5 from a scratch test with the
round-2 programs:
- On the ledge: "no solid column to dig down within 12 blocks on this level".
- Bare, dirt over stone: the dig-in held, and the dig-out failed with "missing_item: no blocks left to build on after 1" (y 201, the ground at 203).

**Small: the console line for a task set aside or cancelled** now says why, as the plan file does:
`set_aside - set aside: set aside for the urgent task "..."` and `cancelled - cancelled: cancelled by
Dev`, not "stopped from outside" (`src/brain/agent.ts`, the task end's summary). Unit tests in
`agent.test.ts`.

**Tests.**
- `npm run typecheck`: clean.
- `npm test`: 226 of 226 (223 before). The new tests: the refused place is left out of the next search and the search goes further; no dig-out without a hole; the programs.
- `src/brain/brain.itest.ts` on server 5: 9 of 9, with the two new tests.

**Runs after the fixes** (server 5, gpt-6-luna, `-a brain`, the shelter on, one at a time behind
the gate). All five meet the load rule: median CPU idle 66.6 to 77.2 %, median probe 36.9 to
38.0. Times are seconds into the run; the run directories are under `runs/`.

| run | outcome | dig-in | in the hole | out | after coming out | run directory |
| --- | --- | --- | --- | --- | --- | --- |
| `w8` 1 | alive, 0 calls | at 31 s, first try, after moving: its own place would not do (9 columns searched) | nothing traced within 6 blocks | 654.7 s, pillar of 3 | two flights from a creeper, health 20 | `2026-11-15_w8-night-idle_brain` |
| `w8` 2 | alive, 0 calls | 30.5 s, where it stood | a zombie 6 blocks away (421 s), no reflex | 654.0 s, pillar of 3 | – | `2026-11-15_w8-night-idle_brain` |
| `w9` 1 (bare) | alive, 0 calls | 30.4 s, where it stood; dirt roof, 2 dirt left | nothing traced | 653.8 s, pillar of 3 (the roof mined back made the third) | – | `2026-11-15_w9-night-idle-bare_brain` |
| `w9` 2 (bare) | alive, 0 calls, **health down to 0.7** | 30.5 s, where it stood | a witch 4.1 to 5.1 blocks away, three times, no reflex, no damage | 654.1 s, pillar of 3 | the witch was still there: damage 1 about every 1.25 s from 657 to 698 s (poison, by its rate), one flight, health 0.7 | `2026-11-15_w9-night-idle-bare_brain` |
| `w7` | success 906.4 s, 19 calls, **1 death** | 29.0 s, where it stood; a planks roof, 3 dirt kept | a spider 3.1 to 5.7 blocks away three times, a creeper 5.7, no reflex, no damage | 654.8 s, pillar of 3 | a creeper 5.8 blocks off: `flee` ran into the sea and stopped at y 61.8; then drowning damage, 2 a second, from 680 s; "EvalBot drowned" at 696.9 s, no `surface` reflex. The chest task came at 700 s, after the respawn, and succeeded | `2026-11-15_w7-idle-night-then-task_brain` |

`w7` used 281181 tokens in (247085 cached) and 4700 out. Its idle stretch lasted 674.9 s with 0
model calls.

**What these runs show:**
- **Fix 1:** every dig-in held on the first try. One of them moved to ground that would do.
- **Fix 2:** every coming out held. In these five, the dug blocks and the kept roof always made
  three, so the steps into the side ran only in the server test.
- **In the hole:** a mob within 6 blocks was traced eight times while the bot was sealed in (at
  most one trace every 30 s): a zombie, a witch three times, a spider three times, a creeper. No
  reflex fired and nothing hurt it.

**Found, not fixed** (outside the two fixes; you said to change nothing else):
- **Coming out at sunrise next to a mob.** The routine comes out at tick 1000. Twice, a mob that had
  been beside the hole was still there: a witch, which does not burn in the sun, and a creeper. The
  bare bot was poisoned down to 0.7 health. In `w7` the flight from the creeper ended in the sea,
  where the bot drowned 34 s later. A player would wait in the hole while it sees a mob that close.
  The routine already sees them (`hostile_near`). Holding the dig-out while a hostile is within a
  few blocks is a small change in `src/brain/idle.ts`.
- **No `surface` reflex in the drowning.** The bot stood at y 60 under water for 30 s, losing 2
  health a second, and the reflex never fired. The reflexes' `headInWater` asks whether the block
  at the eyes is `water`. Eyes in a waterlogged plant (seagrass, kelp) or a bubble column would not
  count, which is the likely cause here. The chunk is not loaded now to read the block back. This
  is `src/body/reflexes.ts`, not mine.

**Nights now, all counted:**
- **Without the routine:** 7 nights, 4 deaths, all in one night (the `w7` script night). Your own
  three nights without it, all alive, are not in this count.
- **With it:** 11 nights:
  - 3 before the sealed-in change (in each, a reflex took the bot out of its hole);
  - 3 with that change;
  - the 5 here.
  - 1 death, after coming out. None in a hole.

**Files changed in this pass:** `src/brain/idle.ts` (the two fixes), `src/brain/idle.test.ts`,
`src/brain/brain.itest.ts` (two server tests), `src/brain/agent.ts` and `src/brain/agent.test.ts`
(the console line). Nothing outside my files.

## After the review, second pass: not out of the hole while a mob stands by it

**The fix** (`src/brain/idle.ts` only; 18 lines added, none removed or changed).
- **The rule.** In the morning, the routine does not come out while a hostile that the sun does not
  burn is within 8 blocks.
  - It waits for: a witch, a creeper, a spider, a drowned, a husk, and any other hostile.
  - It does not wait for what burns in the sun: zombie, zombie villager, skeleton, stray, bogged,
    phantom.
  - It stays in the hole and looks again every 5 s, at the routine's own poll. A task that arrives
    still ends the routine at once, as before. When the mob is gone, it comes out as before.
- **The trace.** Each wait is traced as `wait_in_hole`, at most once every 30 s, for example:
  "morning, but creeper 3.2 blocks away: staying in the hole".
- **Why.** The two cases from the last pass:
  - the witch at 4 to 5 blocks in `2026-11-15_w9-night-idle-bare_brain`, which poisoned
    the bare bot to 0.7 health after it came out;
  - the creeper at 5.7 blocks in `2026-11-15_w7-idle-night-then-task_brain`, whose flight
    ended in the sea.
- **Not in scope.** The drowning after that flight is the body's `surface` reflex; it went to the
  other stream.

**Lines changed:**
- `src/brain/idle.ts`: lines 214 to 223, `BURN_IN_THE_SUN`, `WAIT_WITHIN = 8` and
  `waitInTheHoleFor(entities)` (the decision); line 229, `lastWait`; lines 258 to 264, the branch
  that waits in the morning.
- `src/brain/idle.test.ts`: line 5 (the import) and lines 137 to 169, two unit tests:
  - the decision: it waits for a witch, creeper, spider, drowned, husk or cave spider at 5 blocks;
    not for a zombie, skeleton, stray or phantom; not for a creeper at 9 blocks or a cow; and a
    zombie does not hide a witch behind it;
  - the routine: a witch at 4.6 blocks at sunrise keeps it in, with no dig-out program and a
    `wait_in_hole` trace; once the witch is gone, the dig-out runs.
- `src/brain/brain.itest.ts`: lines 421 to 459, a server test. The bot digs in on a dirt mound. A
  creeper with no AI is put three blocks from it on the mound, and the sun comes up. The bot stays
  in the hole (traced, and still three down 6 s later). The creeper is killed, and the bot comes out.

**Tests:**
- `npm run typecheck`: clean.
- `npm test`: 228 of 228 (226 before).
- `src/brain/brain.itest.ts` on server 5: 10 of 10 (the new test took 18.3 s).

**Runs** (server 5, gpt-6-luna, `-a brain`, one at a time behind the gate). All three meet the load
rule: median CPU idle 69.3 to 70.0 %, median probe 37.0 to 37.1.

| run | outcome | the night | run directory |
| --- | --- | --- | --- |
| `w9` 1 (bare) | alive, 0 calls, health 20 throughout | It started in water: two `surface` reflexes at 11.5 and 24.6 s. It dug in at 33.5 s on dry ground nearby (625 columns searched), and came out at 652.0 s on a pillar of 3. No hostile within 8 blocks at sunrise, so no wait. | `2026-11-15_w9-night-idle-bare_brain` |
| `w9` 2 (bare) | alive, 0 calls, health 20 throughout | It dug in at 34.1 s after moving (441 columns searched), and came out at 652.7 s on a pillar of 3. No wait. | `2026-11-15_w9-night-idle-bare_brain` |
| `w7` | success 742.4 s, 8 calls, 0 deaths, health 20 throughout | It dug in at 29.8 s where it stood, with a planks roof and 3 dirt kept, and came out at 655.5 s on a pillar of 3. No wait. The idle stretch lasted 674.3 s with 0 model calls. The chest task came at 700.2 s and took 42.5 s. 84943 tokens in (61963 cached), 1083 out. | `2026-11-15_w7-idle-night-then-task_brain` |

**Not shown by these runs.** In none of the three did a mob stand by the hole at sunrise, so the
wait itself is shown only by the unit tests and the server test.

**Nights with the routine are now 14:**
- 3 before the sealed-in change, 3 with it, the 5 of the first pass and the 3 here.
- 1 death, after coming out (the `w7` night of the first pass, before this fix). Since then, 3
  nights with no death and health 20 throughout.
- Without the routine: still 7 nights, 4 deaths, all in one night.

## Review

By the reviewer, on frozen copies of the trees handed back (cc13dda5 as handed back, 6e263367 after
the two shelter fixes, 953162f7 after the wait in the hole), outside the worktree; run
directories named here are in `runs/` of the main checkout. A run counts when it is not marked
`SERVER FELL BEHIND` and, over its span, the median CPU idle was 40 % or more and the median
single-thread probe 25 or more (the reviewer's own load log, every 10 s).

**Tests.** cc13dda5: typecheck clean, 223 unit tests, 168 of 168 server tests on servers 4 and 5
(16m00s). 6e263367: 226 unit tests, 169 of 170 server tests on server 4 alone (27m49s); the one
failure, `body.itest.ts` "refuses in the day, with monsters near, and without a bed", got the
server's "You can sleep only at night or during thunderstorms" instead of the body's own refusal,
and passed 3 of 3 run alone on server 1; it touches nothing of this round. 953162f7: 228 unit
tests, `src/brain/brain.itest.ts` 10 of 10 on server 5. The API key is in `.env` only. The tree
merges with phase 4f's without a conflict (both changed `src/body/reflexes.ts`, in different
places).

**The stream's numbers** match its run summaries and traces.

**The review's runs** (gpt-6-luna, `-a brain`, one at a time per server, on cc13dda5; each meets
the load rule; two `w5` runs and one night that did not are left out):

| scenario | success | seconds | run directories |
| --- | --- | --- | --- |
| `w6-urgent-interrupts` | 2 of 2 | 224.3, 343.4 | `2026-11-15_...`, `2026-11-15_w6-urgent-interrupts_brain` |
| `w5-two-tasks-in-order` | 2 of 2 | 90.3, 60.3 | `2026-11-15_...`, `2026-11-15_w5-two-tasks-in-order_brain` |
| `w7-idle-night-then-task` | 1 of 1 | 752.1 (dug in 56 to 659 s, 0 model calls while idle) | `2026-11-15_w7-idle-night-then-task_brain` |
| `w4-iron-pickaxe-resumed` | 2 of 2 | 134.8, 129.1 | `2026-11-15_...`, `2026-11-15_w4-iron-pickaxe-resumed_brain` |
| `t3-iron-pickaxe` | 1 of 1 | 209.1 | `2026-11-15_t3-iron-pickaxe_brain` |

Nights, every one alive with 0 model calls while idle: with the shelter `w9` (dug in 34
to 657 s, a zombie 4.5 blocks off, no reflex), `w8` (every dig-in refused for the ground
the whole night: fix 1 above); without it `w9` (`flee` 4 times), `w9`, `w8`
(`defend` twice, health 18). A further `w9` night with the shelter did not meet the load
rule; its dig-out failed for want of a block (fix 2 above).

**The real CLI**, on server 5 (drivers in the reviewer's scratchpad): add, list, an urgent add (the
running task set aside 0.9 s after the add command started, and it went on after the urgent one),
cancel of a waiting task, cancel of an unknown number refused (exit code 2), 94 s idle with 0 model
calls, cancel of a running task (closed 1.1 s after the command started; journal `cancelled`),
Ctrl-C in the middle of a task (the task stays `running`), and a start with `--until-empty` that
resumed it from its plan ("cobblestone 23/40", the interrupted program under "Tried") and finished
it in 2 calls (journal: `finished`, 2 sessions). Every step as designed. The bot on that world
already carried logs, a wooden pickaxe and a shovel, so three of the tasks were done at once.

**Found by the review and fixed** (above): the dig-in refused for the ground and retried the same
way all night; coming out failed for want of a block; the console said "stopped from outside" for a
task set aside or cancelled; and, from the stream's own night, coming out in the morning beside a
mob the sun does not burn.

**Still open after the review**: the wait in the hole has run with the model only in nights with no
mob by the hole (the unit and server tests show it); the `surface` reflex misses eyes in seagrass,
kelp and bubble columns (handed to the endgame stream as 4h); with the shelter on by default the bot
digs a hole wherever it waits at dusk, which a base or a build may not want (`--no-shelter`).
