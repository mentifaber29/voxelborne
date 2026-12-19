# A team over several processes (round mp1)

Status: agreed by the owner on 2026-11-30 ("yes, build it") and built as round mp1; what was built and
measured is in [docs/phases/mp1.md](../phases/mp1.md). Three things differ from the text below,
decided while building:

- The loop's three reads did not become promises. The tool handler got an optional `prepare`, which
  only a worker's handler has, so a run in one process awaits nothing new (the owner asked that
  eval runs and single agents see no change).
- `BRAIN_AGENTS_PER_PROCESS` spreads a team and does not refuse: with every allowed process at its
  count, the next agent goes where the fewest are, and only the measured load refuses (w12's rule).
- A sub-agent's trace file is written by the main process, from the records its worker passes on
  (a sub-agent's trace is about 190 kB in 17 minutes: nothing to save by writing it elsewhere).

The round's id is mp1; w13 went to another round meanwhile.

## 1. The case

A team is one Node process today: the hive (`src/brain/spawn/hive.ts`) starts every sub-agent as a
mineflayer bot in its parent's process, and all bots share that process's one thread. Round w12
made the thread hold (the path searches' shared budget, the measured load limit on spawning), but
one core stays the ceiling, and how many agents one core carries depends on the machine.

Measured on the owner's showcase while it ran (server 6, 2026-11-30, with w12 in the working tree;
`ps` on the agents' process, twelve samples over a minute, nothing touched):

| What | Figure |
| --- | --- |
| Agents in the process | 1 root and 8 sub-agents at work (a ninth had ended) |
| CPU of the process (one thread is 100 %) | 28 % to 92 %, mean 51 % |
| Memory of the process | about 720 MB |
| The machine | MacBook Air, 10 cores (4 fast, 6 slow), 24 GB; Docker's VM 10 CPUs, 16.7 GB |

So after w12 nine building agents take half a fast core on average and nearly all of it in the
peaks (the path searches). On a machine with half that single-thread speed the same team fills its
thread again, and w12's limit then refuses the tenth agent, which is right for the thread and wrong
for a machine that has nine more cores idle.

What one more process costs (measured: a Node process that has loaded the body, the brain and the
build tools, no bot yet; three starts): 0.5 to 0.9 s to start, 205 to 225 MB of memory. A bot adds
about 55 MB (720 MB for nine in the showcase).

## 2. What is process-wide today

| State | Where | Crosses a process boundary how |
| --- | --- | --- |
| The hive's members, limits, names, spawn counts | `Hive.members`, `spawns`, `pickName` | Stays in the root process, the only writer. |
| Messages, reports, deaths, re-plan notes | `Hive.notes`, `deliver`, `takeNews` | Stays in the root. A sub-agent elsewhere reaches it through its tool calls (below). |
| Waits (`wait_agents`) | `Member.waiters` | Stays in the root: the tool call of a remote agent waits there. |
| The planning step's plans | `Hive.plans`, `planAsks` | Stays in the root. |
| A member's agent (`run`, `stop`, `status`, `usage`) | `Member.agent`, a `TaskAgent` | Read synchronously by the hive (`doingText`, `progress`, `deliver`): for a remote member a handle over a mirrored status. |
| A member's body (`snapshot`, `eventsSince`, `interrupt`, `allowGiveTo`) | `Member.body` | `snapshot` and the death events are read synchronously (`whereText`, the death watch): mirrored. `interrupt` and `allowGiveTo` become messages. |
| The stash and the take-back by code | `Hive.stash`, `takeBackGear` over `body.stashAll`, `body.takeBack` | Already asynchronous: one request and its answer. |
| A member's plan steps | `Member.tasks` (`TaskStore`, cached in memory, one writer) | The worker is the writer; the steps the hive shows come with the mirrored status. |
| Queue, memory, spawn records, the budget's ledger | files under `BRAIN_MEMORY_DIR`, each under a lock file (`src/brain/memory/files.ts`) | Cross processes already: `npm run agent -- --add` and parallel eval runs rely on it. Each process opens its own view. |
| The package holds | `HELD` in `src/build/packageTools.ts` | The root decides who holds a package; a worker asks it. |
| The settlements at work | `SETTLEMENTS_IN_PROCESS` in `src/build/packageTools.ts` | The process that planned one tells the root what a sub-agent reads of it (ended, done, the plots' states); the root passes it to every worker. |
| The keep-clear registry | `src/body/keepClear.ts` | The root holds the list and passes every change to the workers; reads stay local and synchronous. |
| The planner's world API | `src/build/worldApi.ts`, served from the root's bot | Stays in the root. Sub-agents get no world API today either. |
| Trace writers | one file per agent (`cliHive.ts`) | The worker writes its agents' files. It passes each record on, trimmed, for the dashboard and for the hive's `agent_task_end`. |
| The dashboard's hub | `src/control/hub.ts`: `tap`, `subJoined(body)`, `subStores` | Stays in the root, fed by the passed-on records and the mirrored bodies. No second service, no further port. |
| The path budget, the load meter | `src/body/pathBudget.ts`, `src/core/processLoad.ts` | Per process by design: each process shares its own thread among its own bots. Nothing to do. |
| Console lines | `say` | Passed to the root, so one terminal shows the team. |

Three reads of the brain loop are synchronous and are answered by the hive: a tool handler's
`pending()`, `context()` and `holdFinish()` (`src/brain/toolHandler.ts`; read in `src/brain/loop.ts`
in three places). For an agent in a worker these become requests to the root, so the interface
allows a promise there. The texts do not change.

## 3. The design

```text
  root process (npm run agent)                         worker process 1..k (child of the root)
  ---------------------------------------              ---------------------------------------
  root agent(s): body and brain                        up to N sub-agents: body and brain each
  the hive: members, notes, waits, plans, limits       (joinServer + TaskAgent, as cliHive makes
  up to N agents in all, the roots among them           them today), their trace files
  dashboard hub and service, world API                 its own path budget and load meter
  keep-clear list, package holds (the one writer)      copies of the keep-clear list
            ^                                                      |
            +---------------- Node's IPC channel ------------------+
                 (the pipe child_process.fork opens; JSON messages; no port)
```

- **Who runs where.** The root process keeps the root agents and takes sub-agents until it holds N
  agents. The next sub-agent goes to a worker process with fewer than N that is not full; if there
  is none, a new worker is started, up to the number of processes allowed. A team of N or fewer is
  one process and runs exactly today's code. The choice is one pure function (`placement.ts`),
  tested without a server.
- **The worker** is `src/brain/spawn/worker.ts`, started with `child_process.fork` under the same
  `--import tsx` and the root's environment as it stands after `.env` and the dashboard's settings.
  It builds its own model client (with its own view of the budget's ledger), its own task router
  and its own stores from that environment, as `cli.ts` and `cliHive.ts` do. For each sub-agent it
  joins the server, makes the body and the `TaskAgent`, and writes the trace file.
- **The hive stays whole, in the root.** A member is local (as today) or remote. Three seams in
  `hive.ts`: how a member's agent is made (a `TaskAgent`, or a handle over the channel), how its
  body is reached (the body, or a mirror), and where its plan steps are read. Everything else of
  the hive (spawn limits, names, notes, waits, the planning step, re-plans, stuck notices, close,
  stash order, records) is the same code for both.
- **The mirror.** A worker sends, per agent and when it changed, at most twice a second: position,
  dimension, health, food, inventory, the agent's state and task, its model use, when it last ran a
  program, the current task's steps. Deaths and an owner's heard lines come as events at once. The
  hive's synchronous reads take the mirror. It is at most half a second old; the hive's own death
  watch polls every half second today.
- **Messages.** Root to worker: join, start (the task, the parent, the plan, the routing context),
  stop, leave, interrupt, the give list, stash, take back, the answer to a tool call, keep-clear
  and hold updates. Worker to root: joined, the status, events, trace records, a tool call
  (`message_agent`, `wait_agents`, `plan_split`, `close_agent`, `list_agents`, and `pending`,
  `context`, `holdFinish`), gone, ended, its process's load.
- **The load limit, per process.** Every process measures itself with `processLoad.ts` as it is;
  a worker reports its busy share with its status. `noRoom()` asks the placement instead of the
  one thread: a process at 80 % takes no further agent, whatever N says, and the next goes to
  another or to a new process. Only when every allowed process is full is the spawn refused. The
  refusal's text names that ("every process of this team is busy") in place of "share one
  process": one model-facing line changes, on purpose.
- **Lateness.** `processLoad.ts` also keeps Node's event-loop delay histogram
  (`monitorEventLoopDelay`): median, 99th percentile and maximum per half minute, per process,
  written to the root's trace as a `process_load` record and shown in the dashboard's process
  summary. This is the figure the round is judged by.

### Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `BRAIN_AGENTS_PER_PROCESS` | 4 (to be confirmed by the sweep of step 1) | The most agents one process holds, 1 to 16. At `BRAIN_MAX_AGENTS` or above, the team is one process as before this round. |
| `BRAIN_MAX_PROCESSES` | the lesser of what the team needs (`BRAIN_MAX_AGENTS` / N, rounded up) and the machine's cores less one | The most processes of one team, the root's among them. 1: one process as before. |

Why 4 as the first figure: in the showcase a building agent took 5 to 6 % of the thread on
average and the nine together 92 % in the worst five seconds. Four agents then average about a
quarter of a fast core and stay under half in the peaks, which leaves a machine half as fast the
same room. `BRAIN_MAX_AGENTS` is 4 by default, so a default installation never starts a worker.
The owner's showcase (a root and ten sub-agents) becomes three processes: 4, 4 and 3 agents.
Step 1 measures this figure instead of deriving it; if the sweep says 3 or 6, the default follows.

### In the box (Docker)

The owner's rule: agents normally run in the container, and this must run there the same.

- A worker is a child process of the agent **inside the same container**. The box has no Docker
  socket and gets none; no container starts another. `compose.agent.yaml` and the image do not
  change: the same user, read-only file system, no capabilities, the same mounts for every worker.
- The channel is the pipe that `fork` opens: no port, so nothing new to bind, to forward
  (`BOX_IN_PORTS`, `BOX_OUT_PORTS`) or to check a `Host` header on. The dashboard stays the one
  service on 8770.
- `pids_limit` is 2048; a worker is one process with a handful of threads.
- Stopping: tini passes SIGINT to the whole process group (as a terminal's Ctrl-C does), so the
  workers get it too. A worker ignores SIGINT and SIGTERM and stops on the root's word, so the
  order of today holds (tasks stopped, things into the chests within 20 s, out of the game) inside
  the 30 s of `stop_grace_period`. When the channel closes without a word (the root crashed or was
  killed), a worker stops its agents, lets its bots leave and exits: no bot plays on alone.
- Cores: the placement reads `os.availableParallelism()`: in a container the CPUs of Docker's VM
  (whether Node also reads a container's own CPU limit is checked in step 5; the box sets none).
  Memory: about 220 MB a worker and 55 MB a bot; the owner's showcase as three processes
  comes to about 1.3 GB instead of 0.75 GB.
- What the box protects does not change: a program that got out of its sandbox lands in the same
  container as today, with the same mounts and the same key in its environment. Workers do not
  separate agents from each other more than one process did. One container per worker would; it
  needs the host to start containers and is not part of this design.

### What does not change

- Eval runs: the eval's hive (`src/eval/agents/hiveSession.ts`) stays in one process, as the owner
  said of 12d ("eval runs stay as they were"). The harness places its bots by command in its own
  process. It can follow in a later round.
- Root agents of a team (`--bot Alex --bot Sam`) stay in the root process.
- The model's tools, their schemas and the request snapshot. Tool texts, except the one refusal.
- The memory, queue and plan files and their format.

## 4. Costs and risks

| Cost | Size |
| --- | --- |
| New code | `worker.ts`, the channel with typed messages and request/answer, the remote member (mirror, handle), `placement.ts`; about 900 lines. |
| Changed code | `hive.ts` (three seams, `noRoom`), `cliHive.ts` (start and wire the workers), `toolHandler.ts` and `loop.ts` (three reads may be promises), `keepClear.ts` and `packageTools.ts` (pass changes on, ask the root for a hold), `processLoad.ts` (lateness), `settings.ts`, `.env.example`, `AGENTS.md`; about 300 lines. |
| Tests | The hive's existing unit tests run again over remote members through an in-memory channel; `placement` and the channel on their own; one server test with a real worker (two sub-agents, a message, a wait, a close, a kill of the worker); about 500 lines. |
| Memory at run time | 220 MB per worker. |
| Start of the first agent in a new worker | 0.5 to 0.9 s more, once per worker. |

Risks, in the order of their weight:

1. **The hive's synchronous reads on a mirror.** `list_agents`, a spawn's "it joined at" and the
   stuck notice read a status up to half a second old. The join's answer carries the first
   snapshot, so a new sub-agent's place is exact.
2. **The three asynchronous reads in the loop.** A small change in a central file. The texts stay
   the same; the brain's unit tests and the request snapshot guard it.
3. **A worker that dies.** Its members are reported to their parents as "left the game" through
   the path a lost connection takes today (`Hive.gone`), and a re-plan decides. Their things stay
   with them, as after a kick.
4. **Package holds across processes.** One request to the root per `work_packages`. If it fails,
   the agent lists without a hold, which costs at worst a lost claim (the planner service decides
   claims), as before w6.
5. **More processes to look into.** `kill -USR1 <pid>` works per process; the console names the
   worker of each sub-agent when it joins, and the `process_load` records carry the pid.

## 5. Steps, each one checked before the next

1. **The sweep that sets N** (no model, no cost): one process with 2, 4, 6, 8 and 10 bots that
   walk and dig on a pool server for two minutes each; busy share and lateness per size. Needs a
   pool server other than the one the showcase holds.
2. **The seams in the hive**, every member still local: no behaviour changes, all tests as before.
3. **The channel, the worker, the remote member**, with the unit tests and the server test.
4. **Keep-clear, holds and settlements** across processes.
5. **The box**: the same team through `npm run box`, with the processes listed inside the
   container and a stop by `docker stop`.
6. **The measured run**: ten sub-agents over at least two processes on a pool server, the lateness
   per process beside the same team in one process; then the round's record, `AGENTS.md` (sections
   6 and 14) and `.env.example`.

Not committed to `main` and not pushed without the owner's word.
