# Round mp1: a team over several processes

Branch `rework/phase-4`, on top of `2f200901` (w13). The design the owner agreed to on 2026-11-30:
[docs/plans/team-processes.md](../plans/team-processes.md). One commit on that branch
(`mp1: a team over several processes, in the box as on the PC`); not pushed, `main` untouched.

## 1. The case

The owner's village run of 2026-11-30 (server 6: MrBob and ten sub-agents) was one Node process.
w12 made its one thread hold, and one core stayed the ceiling. The owner asked for the general
answer, so that other machines do not meet the same wall: more Node processes with a maximum of
agents each. And he added one requirement while the design was written: it has to run in the box
(Docker) the same, because his agents normally run there.

Measured on that run while it went on (w12 in the tree, read with `ps`, nothing touched): a root
and 8 sub-agents at work in the one process, 28 to 92 % of a thread (mean 51 %, twelve samples in
a minute), about 720 MB.

## 2. What was built

| File | What |
| --- | --- |
| `src/brain/spawn/processes.ts` | The two settings (`BRAIN_AGENTS_PER_PROCESS`, default 4; `BRAIN_MAX_PROCESSES`, default by the team's size and the cores less one) and `place()`: the main process fills first, then a worker each; with all at their count, where the fewest are; a process measured 80 % busy takes none; "none" only when every process is measured full. Pure. |
| `src/brain/spawn/channel.ts` | Requests with answers and notes over any `Port`: the pipe of `child_process.fork`, or two ports joined in memory for tests. No port of the network. |
| `src/brain/spawn/workerSide.ts` | A worker process's side: joins a bot, makes and runs its `TaskAgent`, tells the hive a mirror (place, health, inventory, the agent's state and task, model use, plan steps; when changed, every 250 ms, and before every record and tool call the hive acts on), its deaths and heard lines, every trace record; passes its agents' spawn tools on to the hive. |
| `src/brain/spawn/workers.ts` | The main process's side: `WorkerPool` (which process takes the next sub-agent, starting workers, each one's load and lateness, the record) and the remote member as the hive sees it (`RemoteBody` over the mirror, the agent as a handle). |
| `src/brain/spawn/workerMain.ts` | The forked process's entry: its own model client (budgeted into the same ledger file), task router and stores from the main process's environment; ends on the main process's word or when the pipe closes; ignores SIGINT and SIGTERM. |
| `src/brain/spawn/hive.ts` | Three seams: a member's agent is a `MemberAgent` (a `TaskAgent`, or the handle), its plan steps a `MemberTasks`, a `JoinedBody` may carry `remote`. `HiveOptions.room`, `remoteStores`, `afterStop`. `remoteContext` and `remoteHint` answer the spawn tools of an agent in a worker. Nothing else of the hive changed. |
| `src/brain/toolHandler.ts`, `src/brain/loop.ts` | `ToolHandler.prepare?(what)`: awaited right before the loop reads `pending`, `context` or `holdFinish`, and only where the handler has it. Only a worker's handler has it; `combineHandlers` gives a pair one only when a part has one. Four guarded lines in the loop; no text changed. |
| `src/brain/spawn/cliHive.ts` | The pool for `npm run agent` when the settings allow more than one process: forks `workerMain.ts` with `BRAIN_WORKER` (what it is, no secret) in its environment; the record `<stamp>_processes.jsonl` (also written for one process, so the two can be compared). |
| `src/body/keepClear.ts`, `src/build/packageTools.ts` | The registries of a process pass their changes on: the ground kept clear; the package holds and the settlements at work (`shareWithTeam`, `fromTeam`, `teamNewsNow`). A settlement asked for in another process is kept as what a sub-agent reads of it. |
| `src/core/processLoad.ts` | The event loop's lateness beside the busy share (`processLateness`: median, 99th percentile, worst turn over the last half minute). |
| `src/control/hub.ts`, `src/control/wire.ts` | A sub-agent's plans may be a read-only view (`Pick<TaskStore, "get">`). The dashboard shows a worker's agents as before, from the mirror and the passed-on records. |
| `src/brain/testing/scriptedModel.ts` | A scripted model behind HTTP in the OpenAI-compatible format, for runs whose agents are in processes of their own. |

The owner's question, answered in the code: an eval run and a run with one agent do not change. No
hive without `--multiagent`; the eval's hive (`hiveSession.ts`) gets no pool; a team of
`BRAIN_AGENTS_PER_PROCESS` or fewer (the default `BRAIN_MAX_AGENTS` is 4) starts no worker; the
loop awaits nothing new unless its handler has `prepare`; no prompt, tool or tool text changed
(`openaiRequests.snapshot.json` untouched). One model-facing line is new, and only with a pool: the
refusal when every process is full ("of the N agents in the game, each of its 3 processes is full
(...)") in place of "share one process".

## 3. A fault the tests found

In a worker the `TaskAgent` is made when the hive starts it, after the hive has told the bot's give
list (the parent and the sub-agents it may hand items to). A `TaskAgent` sets the give list to its
owners when it is made, so the family's list was overwritten: a sub-agent in a worker could not
have handed anything to its parent. The worker now keeps the hive's last word and says it again
after making the agent (`workerSide.ts`, `giveTo`). Found by `workers.test.ts`'s first team test.

A second one of the same kind: the hive read a mirror that was up to a tick old when a record or a
tool call made it act (a parent's `now` message right after its sub-agent's task began saw
`task: null` and did not interrupt). The worker tells the mirror before every record and before
every tool call and `prepare`.

## 4. Measured

All on the MacBook Air (10 cores, 4 fast), pool server 1, while the owner's run held server 6.

**The sweep behind N** (`perProcess.series.ts`: K bots in one process, each walking and digging in
programs, 120 s a size, w12's path budget on):

| Bots | Busy % | Late p50 ms | Late p99 ms | Late max ms |
| --- | --- | --- | --- | --- |
| 2 | 19.5 | 0.9 | 13.5 | 81.6 |
| 4 | 42.6 | 0.8 | 27.3 | 72.9 |
| 6 | 45.8 | 0.8 | 29.0 | 79.8 |
| 8 | 53.7 | 0.8 | 39.3 | 86.3 |
| 10 | 75.4 | 1.7 | 42.5 | 204.3 |

Four keep the thread under half and the 99th percentile near half a game tick; ten leave the loop
204 ms late at worst (four physics ticks). The busy share grows less than the bots do between 4
and 8 because w12's budget holds the searches back: the cost shows as lateness and slower plans.
Hence the default 4, which also leaves a machine half as fast some room.

**The team** (`team.series.ts`: `npm run agent` itself, a root and ten sub-agents walking and
digging for 150 s, a scripted model; each process's own record, a sample every 30 s):

| Run | Process | Agents | Busy % mean (most) | Late p99 ms mean (worst) | Late max ms mean (worst) |
| --- | --- | --- | --- | --- | --- |
| one process (`BRAIN_MAX_PROCESSES=1`) | main | 11 | 61.8 (84.0) | 68.2 (95.1) | 394.3 (876.0) |
| three processes (the default) | main | 4 | 22.8 (48.8) | 26.8 (108.0) | 66.6 (133.5) |
| | worker 1 | 4 | 41.8 (62.7) | 44.8 (82.5) | 64.0 (89.0) |
| | worker 2 | 3 | 34.5 (51.6) | 27.6 (63.4) | 47.3 (77.3) |

In one process the thread passed w12's 80 % once and the loop stood for 876 ms at worst; over
three, no process passed 63 % and the worst turn was 134 ms. Both runs ended by themselves with
all ten parts reported (exit code 0, 88 model requests each). A typecheck and a test file ran on
the machine during the three-process run, none during the other, so the comparison is not kind to
the three.

Memory: an empty worker 205 to 225 MB (three starts), 0.5 to 0.9 s to start; with four working
bots about 450 to 470 MB.

**A worker killed** (`TEAM_KILL=1`, five sub-agents, two a process): `kill -9` of worker 1 after
30 s. The main process said "worker process 1 is gone (its pipe closed), and with it TeamBot_s2,
TeamBot_s3", their parent was told each had left with its task open, the other three parts ended
and reported, exit code 0, no process left.

**The main process killed** (`kill -9` of the CLI with a worker holding two bots): the worker was
gone within one second.

## 5. In the box

See section 7 for what was run there.

- A worker is a child process in the same container: no Docker socket, `compose.agent.yaml` and
  the image unchanged, the same user, read-only file system and mounts for every process.
- The pipe is `fork`'s: no port, nothing to forward. The dashboard stays the one service.
- tini passes a stop to the whole group; a worker ignores the signal and ends on the main
  process's word, so the hive's order holds inside the 30 s of `stop_grace_period`.
- `BRAIN_AGENTS_PER_PROCESS` and `BRAIN_MAX_PROCESSES` are passed into a run by their prefix
  (`src/container/box.ts`), as every `BRAIN_` setting.

## 6. Tests

- `src/brain/spawn/workers.test.ts` (16): the channel; `place()`; the settings; `prepare` only
  where a handler has it; what crosses of a root's options; the keep-clear relay; and a hive with
  its sub-agents on a `WorkerSide` behind a pipe in memory, the stores as files each side opens:
  spawn and report, messages both ways with `now`, the finish hold and close, a death and a dead
  worker, the spread over three processes with each one's load, no room, the hand-over chest, the
  take-back, the deepest agent's tools, depth 2 from a worker.
- `src/build/packageTools.test.ts`: one more, holds and settlements told between processes.
- `src/brain/spawn/spawn.test.ts` (the hive of one process, 1,582 lines) is untouched and green.
- `npm run typecheck` clean. `npm test`: 3,079 tests, 3,072 pass, 3 fail, all three in
  `src/supervisor` (Windows paths on macOS, known before this round).
- By hand: `perProcess.series.ts`, `team.series.ts` (section 4).

## 7. The box, run

On the Mac's Docker Desktop (10 CPUs, 15.6 GiB), the image built from this working tree
(`npm run box:up`, the box's dashboard on 8775 so as not to meet the owner's run on 8770), the
Minecraft server on the host (pool server 1) through the box's forwarder.

**The team in the container** (`npm run box -- -e TEAM_SUBS=5 -e TEAM_SECONDS=60 -e
BRAIN_AGENTS_PER_PROCESS=2 npx tsx src/brain/spawn/team.series.ts`): one run container. `docker
top` of it showed the CLI and its two `workerMain.ts` children, all as uid 1000; `docker inspect`:
`user=node`, read-only root, `CapDrop [ALL]`, no `docker.sock` among its mounts. The team ended by
itself, all five parts reported, exit code 0:

| Process | Agents | Busy % mean (most) | Late p99 ms mean (worst) | Late max ms mean (worst) |
| --- | --- | --- | --- | --- |
| main | 2 | 21.0 (52.2) | 21.4 (50.5) | 55.4 (94.6) |
| worker 1 | 2 | 19.9 (24.6) | 36.1 (70.0) | 58.3 (113.7) |
| worker 2 | 2 | 19.1 (20.0) | 45.0 (66.1) | 136.3 (232.5) |

**`docker stop`** (the CLI as the container's own command, `npm run box -- npm run agent -- --bot
TeamBot --goal ... --multiagent`, the scripted model on the host behind `BOX_OUT_PORTS`, a
temporary memory directory mounted): stopped 40 s in, with a root, one sub-agent in the main
process and four in two workers. The CLI said "Stopping...", every task ended as stopped, the five
sub-agents left the game (one after 6 s, putting its things into a chest), the totals were printed
and the root's task stayed running in its queue for the next start. `docker stop` returned after
6 s, of the 30 s the container allows.

One thing met on the way, not of this round: a lock left by a process killed with `kill -9` on the
host (my own test of section 4) is held for good from inside the box, where the holder's pid
cannot be asked for. On the host the next job takes such a lock over. I removed that file by hand.

## 8. Open

- An eval run's team stays one process (the owner's word for 12d: eval runs stay as they were).
  The harness places its bots by command from its own process; a pool for it is a round of its own.
- Root agents of a team (`--bot` twice) stay in the main process.
- A worker whose agents have all left stays until the team ends (about 220 MB each).
- The dashboard shows a worker's agents among the main process's. Each process's load is in
  `<stamp>_processes.jsonl`, not on the page, and the two settings are not on the settings page.
- The chat lines' language (chat1) is copied from the main process to the workers, not back: an
  owner's line that only a sub-agent in a worker hears does not change the others' language.
- One container per worker would separate a team's agents from each other; it needs the host to
  start containers and was left out by design.
