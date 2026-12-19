# Round w7b (Windows): one dashboard for all agent processes and eval runs

A follow-up to [w7](w7.md), on the same branch `rework/w7-dashboard`. The branch first took
`rework/windows-parallel` at a53a6f7 (w2 to w5 and w7 merged; a fast-forward, nothing to resolve).

What the owner wants (his words): "it would at least be practical to have everything in one, so that
I can simply choose the current server in the dashboard and don't always have to switch tabs".

After w7 each `npm run agent` had its own page on 8770 to 8779, and eval runs (`npm run eval -a brain`,
six at a time on the pool) had none, so the test runs did not show at all.

## 1. Checked first

- **Who must be found.** A process has a page only if it has a control service. `npm run agent` had
  one (`src/brain/cli.ts`, one `Control`), `npm run control` had one, and an eval run had none. An
  eval run is one `runOnce` (`src/eval/runner.ts`). In a sequential eval, the runs follow each other
  in one process. With `--parallel`, each run gets a worker process of its own (`worker.ts`). So a
  service per run, started and stopped in `runOnce`, covers both cases. The parent process of
  `--parallel` runs no agent.
- **What an eval run knows where.** `runOnce` has the scenario, the run's number, the server (pool
  number, host and port), the bot's name and the trace file. The agent adapter
  (`src/eval/agents/brainAgent.ts`) has the agent's body, stores and queue. The eval's hive
  (`hiveSession.ts`) has the sub-agents' bots and stores. All records of a run, the agents' included,
  go through the run's one `TraceWriter`. A record of a sub-agent or a teammate carries `bot`.
- **The locks.** Each server has a lock (`src/server/lock.ts`, `~/.cache/voxelborne/locks`),
  shared by all checkouts and worktrees. The registry goes beside it for the same reason.
- **The settings and the budget** are files in a checkout's memory directory (`BRAIN_MEMORY_DIR`,
  default `memory/` of the checkout). Two checkouts therefore have two files, which is why the
  settings go to the chosen process (section 2) and not always to the page's own.

## 2. How the processes find each other

**A registry**, as the coordinating session suggested. Each process with a control service writes
one JSON file into `~/.cache/voxelborne/control` (`CONTROL_REGISTRY_DIR`) once its service
listens: id, pid, machine name, port, kind (`agent`, `eval`, `control`), label, server (host, port,
pool number), checkout and start time. It removes the file when it stops, and from an `exit`
handler too. A file whose pid no longer runs on this machine is removed by the next listing. A
broken file is skipped for a minute (it may be half written) and then removed. A file from another
machine (a shared home) is never checked or removed.

**Every service is a hub.** There is no master process. Whichever process served the page lists all
of them:

- `GET /control/summary`: one process in a few lines (agents with state, task, plan step, position,
  tokens; the process's tokens, the last record's time). It is read from the views the hub keeps
  fresh every second, so asking every two seconds reads no bot.
- `GET /control/peers`: the registry's processes with a summary from each, asked on 127.0.0.1 at the
  entry's port with a 1.5 s timeout. A process is listed while its port answers as that process (the
  summary's id matches the entry's). A refused port, or one that answers as another id (a reused pid
  and port), is left out at once: that is how a process that is closing, or one killed on a machine
  where its pid was reused, leaves the list. One that does not answer in time stays, marked "busy",
  with the last summary it gave (an event loop busy with pathfinding).
- `/control/peers/<id>/<rest>`: the page's own id (and `self`) is this service's own `/control/<rest>`.
  Any other id is passed to that process's `/control/<rest>` (the event stream included, unbuffered),
  127.0.0.1 only, at the port its entry names. A write is checked here exactly as before: JSON only,
  from the page's own Origin or the UI's dev server, and refused when read-only. It then goes on
  without the browser's Origin and Referer, as `/api` does to the planner. The peer still refuses a
  write when it is read-only itself. A nested `peers/...` is refused (no chains of hubs), and an
  unknown id is a 404.

**Ports.** `npm run agent` and `npm run control` try `CONTROL_PORT` (default 8770) and the nine after
it, then any free port, so a busy range no longer leaves a process without a page. An eval run
always takes a free port: six at once would fill 8770 to 8779, and 8770 is the owner's.
`CONTROL_PORT=0` means any free port, and `off` means no service and no entry, as before. Only
`npm run agent` and `npm run control` print their address. An eval run prints nothing, so the
console of six workers stays as it was.

**Settings and the budget go to the chosen process.** On the overview, the right column is the page's
own service's settings file. With a process chosen, its file is used, which in another checkout is
another file. That checkout's `npm run agent` is the one that reads it.

**An eval run only shows.** `Control.observe` is the same service without the settings file in the
run's environment (it shows what the run actually uses: its variables, else the defaults) and
without the budget's client. The scenario's budget limits a run, as before. Tasks and cancels from
the page go to its agents' queues, as for `npm run agent`. Its settings panel says so.

## 3. What was built

### The control service (`src/control/`, 443 lines of code, 495 of tests, new)

- `registry.ts` (179): `Registry` (`register`, `list`, `get`), `registryDir`, `serverRef` (the pool's
  number for a loopback host on one of the pool's game ports), `systemPidProbe`. It only checks
  whether a pid runs, without `ps`, because asking `ps` per entry every two seconds would cost a
  process each time on Windows.
- `peers.ts` (128): `Peers.view()` (the list with summaries, the last summary kept for a busy one),
  `Peers.proxy()`.
- `evalRun.ts` (136): `EvalRunControl.start` (null with `CONTROL_PORT=off` or when it cannot start: the
  run goes on without it), `writer()` (the run's `TraceWriter`, each record also to the hub), `tap`
  (by `bot`, else the run's bot; leaves out the harness's `tick`, `tick_error` and `state` samples;
  `run_start` gives the process its perception profile), `addRoot`, `watchHive` (wraps the hive's
  `join` and `stores`), `attachHive`, `stop`. `RunControl` is the interface the adapters see.

Changed in `src/control/`: `types.ts` (+90: `ProcessKind`, `ServerRef`, `RegistryEntry`, `AgentSummary`,
`ProcessSummary`, `PeerView`, `PeersView`; `ProcessView` gained `id`, `kind`, `label`, `serverRef`),
`hub.ts` (+52, -6: `summary`, `processId`, `expectRoot`, the last record's time, the process's model
from an eval run's first `brain_start`; `RootAgent.addTask` returns `unknown`, read loosely,
because the eval's `StayingAgent` is typed that way), `server.ts` (+32: the routes above),
`wire.ts` (+113, -38: `Control.observe`, the ports, the registration, `stop` leaves the list first),
`cli.ts` (`npm run control` is kind `control`).

### The dashboard (`pipeline/ui/src/agents/` and `Shell.svelte`)

- `ProcessPicker.svelte` (37, new): "Showing" in the header. Its options are the overview and every
  process, grouped by server (pool servers in order, then other addresses, then "No server"). Each
  option is one line: label, its agents' states, the number of sub-agents, "this page", "busy".
- `OverviewPanel.svelte` (90, new): one card per server, with each process's label, kind, pid, start,
  last record, calls, tokens and dollars, and its agents (sub-agents indented) with state, task, plan
  step, position and tokens. A row opens that process. The registry's path is at the foot.
- `processes.ts` (46, new): grouping and the selector's lines.
- `control.svelte.ts` (+181, -45): `target` (the overview or an id), `peers` (asked every two seconds),
  `select(id)` (closes the stream, clears the views, loads the chosen process's state and opens its
  stream; a generation counter drops answers for the process shown before). All calls and the trace
  link go to `/control/peers/<id>` for another process. The choice is kept in `sessionStorage`
  across a reload. A chosen process that leaves the list returns the page to the overview with "...
  ended; this is the overview." When the page's own service fails twice, `ownGone` turns on and
  `elsewhere()` lists the other processes' own pages (`npm run control` first).
- `AgentsApp.svelte`: the picker in the header; the overview layout (overview and the page's own
  settings); w7's three columns for one process, its settings panel re-made for each process (the
  form is seeded once); a banner with links when the page's own process ended.
- `ProcessPanel.svelte` (label, kind, writes "through this page's service"), `SettingsPanel.svelte`
  (the eval note), `AgentDetail.svelte` (the trace link), `types.ts` (the new types),
  `Shell.svelte` ("all servers" on the overview).

### Lines changed outside `src/control/` and the UI

- `src/eval/runner.ts` (+6, -1): the import; `EvalRunControl.start` at the top of `runOnce`; the
  run's trace through `control.writer` (a plain `TraceWriter` without it); `control` in the agent's
  context; `control.stop()` in `finishRun`, which every end of a run goes through.
- `src/eval/agents/agent.ts` (+3): `AgentRunContext.control?: RunControl` (a type import).
- `src/eval/agents/brainAgent.ts` (+4, -1): `ctx.control?.addRoot(...)` for each generation of the
  staying agent and for each member of a team.
- `src/eval/agents/hiveSession.ts` (+7, -3): the hive's options in a variable, `watchHive` around them,
  `attachHive`.
- `src/brain/cli.ts` (+1, -1): `control.start` also gets the server's address and the label
  `npm run agent: <bots>`.
- `README.md` (+35, -4): the Layout line, `CONTROL_PORT` and `CONTROL_REGISTRY_DIR` in the table, and
  "All processes on one page" in "The dashboard". `.env.example` (+6, -2).

`src/brain/loop.ts` is not touched. None of the Mac's files (`src/body/**`, `src/eval/setup.ts`,
`src/eval/scenarios/index.ts`, `src/brain/apiReference.ts`, `packs/nether.md`, `packs/obsidian.md`).
Nothing in `src/build/**`, and nothing in `pipeline/ui`'s planner components or `lib/` (the w5
session's). With `CONTROL_PORT=off` an eval run takes the path it took before: no service, a plain
`TraceWriter`, no `control` in the context.

## 4. Findings

1. **Two of w7's processes had kept running.** At this round's start, port 8790 still held w7's
   offline demo and 8770 held w7's `npm run control` (both started from this
   worktree). w7's record and report said they were stopped. Stopping them stopped the shell around
   them, and the `node` child of `npx tsx` went on. 8770 was therefore taken by my process until
   now. Both are stopped (checked by command line, then `Stop-Process`). For background runs here:
   check with `Get-NetTCPConnection` and the command line afterwards.
2. **Why "busy" rather than "gone"** for a port that takes the connection and says nothing: the
   agent's event loop can be busy for seconds (pathfinding, a large program). Dropping such a
   process would make it blink in and out of the list.
3. **A pid that Windows reuses** keeps a dead process's file until that pid ends too. The process
   still leaves the list (its port refuses or answers as another id), so only the file stays.
   Telling a reused pid apart needs the process's start time (`ps`, as the server locks do), which
   was too costly here.
4. **An eval run's console** printed `MaxListenersExceededWarning: ... 11 physicsTick listeners` in
   the live check. The control service adds no listener to a bot: the hub only calls the body's
   `snapshot()`. Not looked into further.

## 5. Tests

Unit tests (`src/control/`, in `npm test`), 12 new, 38 in all:

- `registry.test.ts` (4): an entry is written, listed and removed, and removing twice is harmless; a process that is gone leaves and its file is removed, while another machine's entry is
  untouched and an unknown pid state stays; a broken file is skipped and then removed, and so is an
  entry whose id does not match its file name; the directory and the pool numbers.
- `peers.test.ts` (3, two or three real services on a shared temporary registry): every page lists
  all processes with summaries (agents, tokens, server); a chosen process's state, its event stream
  (state first, then a record as it is written) and a task and a cancel through the page's service,
  where a foreign Origin gets 403, a non-JSON body gets 415, a nested `peers` gets 400 and an
  unknown id 404; a closed service leaves at once (proxy 502, 404 once its file is gone), a hanging
  one stays "busy" with its last summary, and a port that answers as another process is left out.
- `evalRun.test.ts` (3): a run is listed under server 9 on a free port (not 8770 although
  `CONTROL_PORT=8770` is set), the settings file's multi-agent mode does not reach its environment,
  its root waits as "joining" before its agent starts, and it leaves the registry at its end;
  `CONTROL_PORT=off` gives none. The trace file gets every record while the hub leaves out the
  samples, assigns records by `bot` and takes the perception and the model. The root's bot, plan
  and queue, and a sub-agent's stores and bot through `watchHive`, reach the views.
- `wire.test.ts` (2): an agent process takes the next port when its own is busy, is listed with
  its server and bots, and is gone after `stop`; `CONTROL_PORT=off` gives no service and no entry,
  and `npm run control` is listed as kind `control`.

The whole suites, after the merge of a53a6f7 and these changes:

- `npm test`: 581 tests, 579 pass, 2 skipped (as before), 0 fail.
- `npm run typecheck`: clean.
- `pipeline/ui`: `npm run check` 0 errors, 0 warnings in 686 files; `npm run build` builds.
- `pytest` in `pipeline/` (the main checkout's venv, the worktree's `src`): 508 pass, 1 fail, the
  road test that has been red since w0 (`test_a_portal_three_above_the_old_survey_descends_in_legal_steps`).

### In the browser, without the game

A scratch script and the desktop app's browser. The script ran four processes of `Control` and
`EvalRunControl` on a scratch registry. Their agents were fake, writing records every three seconds,
and were labelled with servers 5 and 9 only: none connected to a server.

- The page of the dashboard-only process (8791) showed the overview: server 5 (DashB), server 9
  (DashA and the eval run with EvalBot), and "No server" (itself, "this page"). Each had its agent,
  state, task and plan step, position, the last record's time and the tokens.
- "Showing" → DashA: its agents, plan, queue and model calls, streamed live through 8791, with
  "writes: through this page's service". A task typed in DashA's queue from that page reached
  DashA's own service (8792), as `by dashboard`.
- → the eval run: kind "eval run", perception "vanilla" (from its `run_start`), the trace link, and
  the settings panel's eval note.
- The eval run's process was killed hard (`Stop-Process -Force`, so no exit handler ran). Within
  three seconds its file was gone, and the page returned to the overview with "eval
  s1-wood/brain, run 1 ... ended; this is the overview" and three processes.
- The page opened from DashA's own port (8792) listed the same three, with DashA as "this page".
  Choosing DashB and reloading kept DashB.
- The page opened from DashB's port (8793), then DashB killed: the banner "This page's process
  (npm run agent: DashB) has ended ..." with links to `npm run control` and DashA.

### In the game, on server 7

**The live check ran on server 7, not 9.** Server 9, the one assigned first, was not running (Docker
had servers 1 to 7), and `npm run servers:up -- 9` would also have started server 8, the w5
session's. The coordinating session gave this round server 7 for the check instead. All
processes ran from this worktree with `env -u OPENAI_API_KEY` and `--env-file=<main checkout>/.env`
(w7's finding 1). No RCON was sent to any other server. The processes, on the real registry
(`~/.cache/voxelborne/control`):

| process | port | lock | what it did |
|---|---|---|---|
| `npm run control` | 8770 | none | the page |
| `npm run agent -- --bot W7bA` | 8771 | server 7's real lock | waited, empty queue, no model call |
| `npm run agent -- --bot W7bB` | 8772 | a scratch `MC_LOCK_DIR` (allowed for this check while W7bA held the real one) | waited, no model call |
| eval `t0-collect-log`, `brain` | 52620 | a scratch `MC_LOCK_DIR` | success in 12.3 s, 2 calls, 26,352 in (13,114 cached), 218 out |
| eval `t1-wooden-pickaxe`, `brain` | a free one | a scratch `MC_LOCK_DIR` | success in 18.8 s, 4 calls, 55,397 in (40,521 cached), 382 out |

The two eval runs cost about $0.0036 at the settings' prices. They were not charged to the budget,
whose badge stayed at 0.

In the desktop app's browser, at http://127.0.0.1:8770/:

- **The overview** showed "Server 7 (127.0.0.1:25571)" with both agent processes (W7bA at 164, 64,
  81 and W7bB at 158, 64, 73, both waiting, no task), and "No server" with `npm run control` as
  "this page".
- **Switching.** "Showing" → W7bA, then → W7bB: each process's own agent, position, health and
  food, world, model, "writes: through this page's service". The stream was live through 8770 each
  time.
- **An eval run in the list.** `/control/peers` listed the first eval run (`t0`) within its first
  seconds, as "joining" and then "working": task "Collect at least 1 log of any wood type.", step
  "Mine one nearby oak log", position, 2 calls. It ended after 12.3 s, its entry left with it
  (`control.stop` in `finishRun`), and the page never caught it on screen. The second (`t1`) was in
  the overview a second after its agent started ("eval t1-wooden-pickaxe/brain, run 1", "eval run",
  EvalBot working, the goal, $0.0014). Chosen, it showed its plan (three steps, the first running,
  each with its check), the queue ("by harness"), the model calls, perception and the eval note
  in the settings.
- **A run that ends leaves the list.** When `t1` succeeded, its file was gone at once and the page
  returned to the overview: "eval t1-wooden-pickaxe/brain, run 1 on server 7 (127.0.0.1:25571)
  ended; this is the overview." Two processes were left.
- **A process that is killed leaves the list.** With W7bB chosen, its process was killed
  (`Stop-Process -Force`, no exit handler). Within five seconds the page was back on the overview
  with "npm run agent: W7bB on server 7 (127.0.0.1:25571) ended; this is the overview.", and its
  file was removed.
- **Any process's page lists all.** The page opened from W7bA's own port (8771) offered "npm run
  agent: W7bA · waiting · this page" and `npm run control`.

Afterwards W7bA and `npm run control` were stopped hard as well, because a background process here
cannot be sent Ctrl-C. The next listing removed their files, and the registry was empty. W7bA's
server-7 lock (its holder's pid was W7bA's) was removed by hand. The scratch locks are in the
scratchpad. Servers 8 and 9 stayed off.

## Not verified

- **Six parallel eval runs at once** (`--parallel 6`). The registry and the proxy were tested with
  four processes offline, and live with three at a time (two agent processes and one sequential
  eval run), not six. Each worker is one run, so six workers would be six entries.
- **The graceful end of `npm run agent` in a game** (Ctrl-C, `control.stop` in its `finally`): the
  live processes were stopped hard. A normal end went through `control.stop` only in the eval runs,
  and in the unit tests.
- **A task through the proxy in a game**: only offline (a fake agent's queue) and in the unit
  tests. The live agents were left without tasks, so that no model call was made for them.
- **A sub-agent hive in an eval run in a game**: `watchHive` is unit-tested with a faked hive.
- **Agents that are not the brain's** (script, smoke, POC) in an eval run: the run is listed and its
  records show, but its bot stays "joining" because no adapter of theirs tells the dashboard its
  body.
- **Another checkout's settings file through the proxy**: unit-tested only for this checkout's.
- **Another machine on a shared home**: its entries are listed, and left out because their ports
  are not on this machine. Not run.
- **Many pages at once**: each asks every listed process every two seconds. Not measured with more
  than one page and six processes.

## For the merge

- Commits on `rework/w7-dashboard` after a53a6f7 (not pushed).
- Outside `src/control/` and `pipeline/ui/src/agents/` and `Shell.svelte`, only the lines listed in
  section 3.
- After the merge, `cd pipeline/ui; npm run build` refreshes the page (the build output is ignored).
