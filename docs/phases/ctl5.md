# Round ctl5: the box, the checkout's programs and maintenance from the page

Branch `claude/ctl5-stage7-e7ef6e`, cut from `1cba52c` of `claude/ui-redesign-composition-a59675`
(`git merge-base --is-ancestor 1cba52c HEAD` held before anything was done). Stage 7, the last, of
[docs/plans/dashboard-control.md](../plans/dashboard-control.md); it builds on [ctl1c](ctl1c.md),
[ctl2](ctl2.md), [ctl3](ctl3.md) and [ctl4](ctl4.md).

All five parts are built: A (the box), B (`npm run hub`), C (Checks), D (Services), E (Maintenance).
**Nothing of it was tried live** (section 6): no box was started or stopped, no program was started,
no server touched. The page was looked at once, reading only, with a supervisor of this round's own
(section 5).

## 1. What each command does (read from its source, not guessed)

| Command | What it starts | Ports | What it does to a Minecraft server | How it ends |
| --- | --- | --- | --- | --- |
| `box:up` (`src/container/box.ts up`) | makes the memory, ledger, cache and `runs/` directories; `docker compose -f compose.agent.yaml up -d --build --wait` (the image built from the checkout, cached when unchanged); a box that runs already: `up -d --no-recreate --wait dashboard` only | the dashboard on 127.0.0.1:8770 (`BOX_CONTROL_PORT`) | none | the containers run until `box:down` |
| `box:down` | refused while runs of the box (compose one-offs) run, unless `--force`; forced: `docker stop <run>` each, then `compose down` | | none (a run's agents get Ctrl-C) | |
| `box:ps`, `box:logs` | `compose ps --all`; `compose logs --tail 100 box dashboard` | | none | |
| `test:body` (`src/server/testBody.ts`) | takes the lock of MC_SERVER's server (`ServerLock.acquire`, job `npm run test:body`), then `tsx --test --test-concurrency=1 --test-force-exit src/**/*.itest.ts`, one file after another | none of its own | bots join; the tests set blocks, items, the difficulty | its child ends; the lock is given back; on SIGTERM it stops the child's tree (taskkill on Windows) |
| `test:shards` (`testShards.ts`, `shardPlan.ts`) | per server asked: skips a held lock, asks the server over RCON (`list`) whether it answers, takes its lock (job `npm run test:shards`); per file: sets the difficulty over RCON to `MC_DIFFICULTY` (easy), runs the file with TAP into `runs/itest_<time>/server-<n>.log`, kills a file at its limit; writes `runs/itest-durations.json` | none | RCON `list` and `difficulty`; bots join | prints per file `[server n] <file>: P passed, F failed in <t>` and a last `Tests N \| passed P \| failed F \| ...` line; locks given back per shard |
| `up` (`src/up.ts`) | builds the dashboard if stale; `--servers`: `servers:up`; `/v1` (`python -m building_inference.main`) unless 8766 answers; a control service with the dashboard (8770 or the next free port) inside `npm run agent` (agents mode, an agent on the PC) or `npm run control` (`--no-agent`) or with `npm run admin` (`--mode admin`); the planner (8768 or a free port) in agents mode | 8766, 8770+, 8768+, 18770+ (the agent's world API) | agents mode: the agent plays; admin mode: see `admin` | Ctrl-C or the end of one child stops all (`taskkill /T /F`) |
| `admin` (`src/build/adminRun.ts`) | needs `MC_VANILLA=build-assist`; `/v1` unless it answers (not with `--drafter hut`); the admin backend in-process: an observer bot (PlannerEye, spectator) joins, an RCON connection, a world API on a free port that places by `setblock`/`fill`; the planner (8768, else a free port) with placement `world`; reads `arm`/`disarm`/`status` from stdin; `--settle`/`--area` run one settlement without the page | 8766, 8768, a free one | joins; places by RCON while the window is open (`--arm` seconds, default 3,600). **Takes no lock** | Ctrl-C or the observer gone; stops its children |
| `world-api` (`src/build/worldApiCli.ts`) | an observer bot (`WORLD_API_BOT`, PlannerEye) joins MC_SERVER's server; a world API on `WORLD_API_PORT` (8767) | 8767 | joins as a player; no RCON, places nothing. **Takes no lock** | Ctrl-C or the bot's end |
| `pipeline:setup` (`src/build/pipelineSetup.ts`) | finds a Python ≥ 3.12; `pipeline/.venv`; `pip install --upgrade pip` and `pip install -e ".[dev]"` (network); writes `pipeline/.env` from `.env.example` when missing (no key, `--provider openai\|anthropic`); unless `--skip-ui`: `npm ci` and `npm run build` in `pipeline/ui` | none | none | when done |
| `stats` (`src/stats/cli.ts`) | `where`: the store's file (`RUN_STATS_FILE`, default `~/.cache/voxelborne/run-stats.jsonl`, `off` for none); `list`; `backfill [folders]`: every `run-NN.jsonl` under them (default `runs/`) into the store, a run it has as it is untouched; last line `added a, updated u, unchanged s, without a run_start k, failed f; the store has t run(s)` | none | none | when done |

## 2. What was built

### Part A: the box from the page (`src/supervisor/boxControl.ts`)

- **State** (`GET /box`): the box's and its dashboard's containers (`docker ps -a -q` of the project's
  non-one-off containers, then `inspect`): running, health, status, the image each runs and the
  checkout compose started it from (its `working_dir` label); whether Docker has this checkout's image
  (`docker image inspect`); the runs that start, run or stop in it (Running's list); the server locks
  a process of the box holds (lock holder's hostname `voxelborne-box`); what the supervisor does to it now
  and the last start or stop.
- **Start** (`POST /box/start {}`, 202): box.ts's own code: `boxDirs` (new export) makes the
  directories, `composeEnv(process.env, findBox(), .env)` is compose's environment, `boxUpWords`
  (new export; `box:up` now uses it too) gives the words: a running box is left as it is and only its
  dashboard brought up, else `up -d --build --wait`. Project by name (`-p voxelborne-box`) and
  compose.agent.yaml by its full path, as the runs already did. Refused while the box and its
  dashboard are up, or a start or stop is under way. Nothing of the request reaches it.
- **Stop** (`POST /box/stop {force?, runs?}`, 202): `box:down`'s rule. Refused while a run of the box
  runs or starts, or a process of the box holds a server's lock, unless forced; **a forced stop carries
  the ids of the runs its question named and is refused when the box holds others now**. A start under
  way of the supervisor's is never cut (cancel it first). Forced: each run's container `docker stop`
  (as box.ts; one that fails to stop is said, and `compose down` goes on as in box.ts), then
  `compose down`. While it stops, Runs refuses a new start in the box (`RunsOptions.boxStopping`).
- **Log** (`GET /box/logs?lines=k`): `compose logs --no-color --tail k box dashboard`, each line with
  the secrets hidden first, colours and control characters out, cut to 1,000 characters.
- **Where**: a card on the Overview (`BoxCard.svelte`, always), and on Running while the box is not up
  or is being started or stopped. The card shows the image the box runs and the checkout it was
  started from, and the Stop's question says when that is another checkout ("it is stopped for that
  checkout too"). Runs' refusal for a box that is down now names the card.

### Part B: one command (`npm run hub`)

`"hub": "tsx src/supervisor/cli.ts --hub"`. The supervisor's own start; `--hub` is the only argument
it takes (`hubArgument`, config.ts; anything else is refused). Once it listens, it asks the box's
state and, when the box or its dashboard is not up, does the page's Start (by "this PC", an activity
line `box-start`, and its end `box-ended`), in the background; a failure is a line, not its end.
When the box's state cannot be read at all, it starts nothing and says so. **Nothing is registered
with Windows.** An autostart, if wanted, would be a shortcut to `npm run hub` in the user's Startup
folder (`shell:startup`), made by the owner by hand: it needs a terminal window to show the pairing
code and Ctrl-C, and runs as the owner. Not built.

### Parts C, D, E: the programs (`src/supervisor/programs.ts`)

The only place in the supervisor where a program other than `docker` is started. The closed list:

| id | file and arguments (an array, `shell: false`) | directory | arguments from the page | servers |
| --- | --- | --- | --- | --- |
| `test-body` | node, `[tsx cli, src/server/testBody.ts]`; env `MC_SERVER`, `MC_PORT`, `RCON_PORT` of the server | checkout | `server` 1 to 9 | up, free; the tool takes its lock |
| `test-shards` | node, `[tsx cli, src/server/testShards.ts, --servers, "a,b"]` | checkout | `servers`: 1 to 9 distinct pool numbers | each up, free; the tool takes the locks |
| `inference` | the pipeline's Python, `[-m, building_inference.main]`; `pipelineEnv({PYTHONUNBUFFERED})` | the pipeline's folder (`inferenceDir`) | none | none |
| `planner` | Python, `[-c, "from settlement_planner.service.app import run; run()"]`; `pipelineEnv` with port 8768, placement `agents`, world API `http://127.0.0.1:8767`, `/v1`, the owner's budget at the box's dashboard (`SUPERVISOR_DASHBOARD_URL`) | the pipeline's folder | none | none |
| `world-api` | node, `[tsx cli, src/build/worldApiCli.ts]`; env server's ports, `WORLD_API_PORT=8767` | checkout | `server` | up; its lock free or held by an agent's run (`npm run agent ...`); no eval or arena run of the page starting or playing there; **no lock taken** (the owner's answer 1, section 9) |
| `admin` | node, `[tsx cli, src/build/adminRun.ts, --server, n, --drafter, real\|hut, --arm, 3600\|600\|0, --planner-port, 8768]` (3600 unless chosen) | checkout | `server`, `drafter`, `arm` | up, free; **the supervisor holds its lock** |
| `pipeline-setup` | node, `[tsx cli, src/build/pipelineSetup.ts, (--skip-ui), --provider, openai\|anthropic]` | checkout | `skipUi`, `provider` | none |
| `stats-backfill` | node, `[tsx cli, src/stats/cli.ts, backfill]` (its default folder, the checkout's `runs/`) | checkout | none | none |

- `checkArgs` refuses any field a program does not take, and any value outside its set (422): no
  path, file name, variable, `--settle`, `--area` or port. The node is the supervisor's own
  (`process.execPath`), the tsx CLI the checkout's (`TSX_CLI` of testBody.ts), the Python
  `pipelinePython()`.
- **One of each at a time**; the two checks one at a time between them; the planner and the admin
  mode not together (both 8768); `pipeline-setup` not with a Python service of the supervisor's (it
  installs into their venv). A service whose port answers already, not started here, is not started
  again ("something answers on `127.0.0.1:<port>` already"). The admin mode is refused without
  `MC_VANILLA=build-assist`, the Python services without the pipeline's Python; both are said on the
  card before a click.
- **State** (`GET /programs`): each program, whether something listens on its port (a TCP connect,
  nothing sent), the latest start of this supervisor's (who, when, pid, state, exit or signal, the
  lock it holds, counts made from its output), and why it cannot start now; the pool's servers (up,
  lock) for the choices.
- **Output**: each line with the secrets hidden first (also when a secret is split across two chunks:
  lines are cut first, then hidden), colours and control characters out, cut to 1,000 characters; the
  last 2,000 lines in memory, at most 8 MiB in `SUPERVISOR_DIR/programs/<id>.log` (written anew at each
  start, mode 600). The secrets are .env's (the checkout's, else the environment's), pipeline/.env's,
  the providers' key variables and the token, read at each use. A card shows only counts (files done,
  passed, failed, broken, the `itest_<time>` folder's name matched strictly, whether the summary
  came); the text is in the Output panel, opened by a click (`GET /programs/<id>/output?lines=k`).
- **Stop** (`POST /programs/<id>/stop {}`): only the running program of that id that this supervisor
  started; never a pid from a request. Windows: `taskkill /pid <pid> /T /F` (a fixed program, an
  array): the tree, at once. Elsewhere: the program is started as a process group's leader
  (`detached`), SIGTERM to the group, SIGKILL after 10 s. For a check the answer and the question say
  that the servers' locks are the tool's to give back: a tool ended this way on Windows leaves its lock
  file, which reads as free once its process is gone (lock.ts `holderState`).
- **The supervisor's end** (Ctrl-C): no start is taken; each running program is stopped as above;
  waited for up to 8 s; the locks it holds given back. **A supervisor killed otherwise leaves them
  running** (seen in section 5: on Windows a process killed does not take its children with it) and a
  new one does not find them: a service shows as "answers on its port, not started here", a check's
  locks as held by its tool.
- **Activity**: `program-start` and `program-stop` (with the program's id, a new checked field
  `program` of the closed set, and the server when it passed its check), `program-ended` (ok, failed,
  or cancelled when stopped; the exit code when it is 0 to 255).
- **Where**: Control, Checks (`ChecksPanel.svelte`: the servers that are up and free as checkboxes,
  "Run on server n" for one, "Run spread over a, b" for several, each after a question that says what
  the tool does to the servers); Control, Services (`ServicesPanel.svelte`: the four services, the
  setup and a card for `npm run up`); Settings, Maintenance (`MaintenancePanel.svelte`, below). A
  program's card is `ProgramCard.svelte`; the output `OutputPanel.svelte` (also the box's log).

### Part D: what was not made a button

- **`npm run up`**: it starts a dashboard of its own on the PC beside the box's (8771 when 8770 is the
  box's) and, in agents mode, an agent on the PC, outside the box, while Launch starts agents in the
  box. Its card says so and names the pieces that stand for it: `/v1`, the planner, the admin mode.
- **`npm run admin`'s `--settle` and `--area`** (free text and coordinates) are not offered. Its
  stdin is not given: `arm`/`disarm` cannot be typed, so the placement window is what `arm` says at the
  start: 60 minutes unless 10 or "shut" is chosen, the tool's own default, opened in the same click
  that starts it (the owner's answer 2, section 9).

### Part E: Maintenance (`src/supervisor/maintenance.ts`)

`GET /maintenance`: the store's file as `stats where` says it (`statsFile`), whether it exists, how
many runs it holds and how many lines were not read (`readStore`, in the supervisor's process), the
folder a backfill reads (the checkout's `runs/`), the last backfill and its counts read from its last
line. Backfill is the program `stats-backfill`. On the Settings page for a paired browser on the
supervisor's own page only.

## 3. Decisions that touch security (read these twice)

1. **New routes** (http.ts head lists them): `GET /box`, `POST /box/start {}`, `POST /box/stop
   {force?, runs?}`, `GET /box/logs?lines`, `GET /programs`, `POST /programs/<id>/start {args}`,
   `POST /programs/<id>/stop {}`, `GET /programs/<id>/output?lines`, `GET /maintenance`. All behind a
   paired browser's key, reads too; writes JSON with no query, the own-origin rule as before; `<id>`
   only of `PROGRAM_IDS` (a 404 otherwise, before anything).
2. **The programs that can be started and their arguments**: the table of section 2, written in
   `PROGRAMS`; nothing else. `spawn` with an array, `shell: false`, `windowsHide`. The fixed
   Python `-c` text of the planner is the one `npm run up` uses.
3. **The environment**: the supervisor's own (its .env loaded at its start) for the node programs, as a
   person's shell would have it; `pipelineEnv` (no secrets but the two model keys) for the Python
   services, as `npm run up` gives it. Only the server's ports, the fixed ports and the planner's fixed
   settings are added.
4. **Locks**: the checks take theirs themselves and keep their own RCON rule (testShards sets the
   difficulty and asks `list`); the supervisor sends nothing and takes no lock for them, it only
   refuses a server that is not up, busy, or whose lock is held or unreadable. **The admin mode takes no
   lock of its own, so the supervisor holds the server's lock for it** from before the start to its end
   (job `supervisor: admin mode on server n`, in `SUPERVISOR_JOB`): it places by RCON, and an eval
   started beside it would play in a changed world. Running does not offer to clear such a lock while it
   is held (`supervisorBusy` includes `programs.holds`). **The world API takes no lock** (the owner's
   answer 1, section 9): it only reads, beside an agent's run; the page keeps evals and arena runs off a
   server it observes, and a run the coordinator starts by itself cannot know of it.
5. **What is stopped**: only what the supervisor started, by the program's id; the tree on Windows by
   `taskkill /T /F`. The box's runs only with force and only those named by the question.
6. **What is written**: `SUPERVISOR_DIR/programs/<id>.log` (bounded, secrets hidden); box:up's
   directories (as `npm run box:up`); what the programs themselves write (`runs/itest_*`,
   `runs/itest-durations.json`, `pipeline/.venv`, `pipeline/.env`, the UI's build, the statistics'
   store). `pipeline:setup` asks first and says what it writes.
7. **Output shown**: only in panels opened by a click; cards carry counts. The admin mode's output
   could carry what the planner's model wrote; it is hidden for secrets and cut like every line.

## 4. Checked

- `npx tsc -p tsconfig.json --noEmit`: clean.
- The four suites: **409 pass** (383 before): `programs.test.ts` 12, `boxControl.test.ts` 9,
  `stage7Http.test.ts` 5, one more case in `runs.test.ts`, `activityReview5.test.ts` extended.
- `pipeline/ui`: `npm run check` 0 errors, 0 warnings; `npm run build` built.
- `tests/test_planner_ui.py`: 28 pass.
- No test starts a program (a fake starter and killer), takes a real lock (a fake acquire) or opens a
  port (a fake `listens`); the box against the test Docker (`fakeBox.ts`, which now knows `compose
  up/down/logs`, `image inspect` and `stop` by name). No test reads the time of day.
- By hand, once, outside the suites: `systemStarter` and `systemKiller` on a node that started a second
  node: before the stop both ran, after it neither (`taskkill /T /F`; the child's exit code 1).

## 5. The page, looked at (2026-11-26, reading only)

A supervisor of this round's own on port 8782, `SUPERVISOR_DIR` a fresh directory,
`SUPERVISOR_DASHBOARD_URL=http://127.0.0.1:8770`, paired with a code from `npm run supervisor:pair`;
nothing was clicked that acts. The activity held the pairing and the unpairing only. Afterwards the
supervisor was ended and its directory removed; the pool (eight servers up, three eval runs in the
box) was as before.

- **Overview, the box**: up, box and dashboard healthy; the three runs of the coordinator in it with
  their servers; the locks its processes hold (servers 1, 2, 5); the dashboard's address. **Found and
  fixed**: the card first named this worktree's image as "not built yet: Start builds it", while the
  box runs the main checkout's image. It now shows the image the box runs and the checkout it was
  started from, and this checkout's image only when it differs. (Since the owner's answer 3, a box of
  another checkout is neither started nor stopped from here.)
- **Checks**: servers 1, 2, 4 to 8 "in use" (the coordinator's locks), 3 free, 9 not up, as
  `servers:status` would say; both cards "not started here".
- **Services**: ports 8766, 8767, 8768 free; four cards with their options. **Found and changed**: the
  admin mode's missing `MC_VANILLA=build-assist` was said only at a click; the card says it now.
- **Settings, Maintenance**: the store `~/.cache/voxelborne/run-stats.jsonl`, 219 runs; the
  backfill would read this worktree's `runs/`.
- Seen on the way: stopping the shell that ran the test supervisor left the supervisor running (a
  Windows process killed does not end its children); it was ended by its pid.

## 6. Not tried live

Nothing of this round acted on the machine. Before relying on it, try in this order (each the
owner's to allow):

1. Box: Start with the box down (the build and `--wait`), Start with only the dashboard down, Stop with
   no run, Stop forced with a run of the page's (an agent on a free server), the log.
2. `npm run hub` with the box down, and with it up.
3. Checks: `test:body` on a free server, stopped from the page after a file (then its lock reads free,
   the server's difficulty may be left as a test set it); `test:shards` over two free servers to its
   end (the counts and the `itest_` folder against the tool's own summary).
4. Services: `/v1` and the planner (their ports, the planner through the supervisor's `/api`), the
   world API on a free server and beside an agent's run (the observer joining, an eval of the page
   refused there meanwhile), the admin mode with `MC_VANILLA=build-assist` (its window open with the
   start, and shut after it).
5. `pipeline:setup` in a checkout without `pipeline/.venv`.
6. The backfill against the main checkout's `runs/`.
7. The supervisor's Ctrl-C while a program runs (its stop, the locks given back).

## 7. Left out

- **Left out**: `npm run up` as a button (section 2, Part D); `admin --settle/--area`; typing
  `arm`/`disarm` into a running admin mode; `stats list` on the page (the count is shown, not the
  list); a Windows autostart (Part B says what it would be); finding programs again after a
  supervisor that was killed (section 2).
- **Not changed here**: the plan's table and the README (the merge brings them up to date).
- The three questions this section asked are answered by the owner: section 9.

## 8. After the review

The branch at `d82e4b7` was read by the session that started this round and by an independent reviewer:
no way found to inject anything or to leak a secret; fifteen points about what a Start or a Stop can do
to running work, leftovers and load. Each is done here, with tests, unless said otherwise. Nothing was
tried live; no box, program or server was touched. The load on the PC was kept low (only the files
changed were run while working; the four suites once at the end with `--test-concurrency=4`; `tsc`,
`npm run check`, `npm run build` and the planner's page tests once each, one after the other).

| Point | What was done |
| --- | --- |
| 1: a Start could make a running box again | `start()` acts only on what Docker said without an error: the box's project containers (`look()`, no `.catch`); a Docker that did not answer is a 503 and nothing is started. A box that runs gets only `up -d --no-recreate --wait dashboard`. `BoxView.known` says whether the look worked; the card offers Start and Stop only then. `bringBoxUp` (now in boxControl.ts) starts nothing when the state is not known. Test: "point 1: Docker does not answer with the box up …" |
| 2: a supervisor that ends hard left `admin` and `world-api` running with their lock gone | Every program is started through **`src/supervisor/programGuard.cjs`**, a fixed node script and the only thing `programs.ts` spawns (`node programGuard.cjs <file> <args…>`, an array). The guard starts the program and ends its whole tree as soon as its stdin, a pipe from the supervisor that is never written, closes: when the supervisor stops the program (it closes the pipe) and when the supervisor is gone however it ended (the system closes the pipe). On Windows the guard runs `taskkill /pid <pid> /T /F` by its full path and reads its answer; elsewhere SIGTERM to the program's group, SIGKILL after 10 s. **Tried by hand on this PC (Windows 11, Node 26), outside the suites:** a parent started a node that started a second node through the guard; the parent was ended with `Stop-Process -Force` (TerminateProcess, as Task Manager does): three seconds later the guard, the program and its child were all gone. And the stop through the pipe: the guard ended both and exited with 1. The supervisor ends on SIGINT, SIGTERM, SIGHUP (the console closed) and SIGBREAK (Ctrl-Break) alike; a second one is said and changes nothing; the programs are stopped first, before the server closes and before anything that can wait (the presets' starts, the runs, a server's action). The card for a port that answers without a start of this supervisor says it may be left from an earlier one |
| 3: the secrets were made anew for every line, with a `git` in the way | cli.ts finds the pipeline's folder and Python once at the start; the secrets are kept and made again only when the time or size of the checkout's `.env`, pipeline/.env or the providers file changed (`fileStamp`). Nothing on the way of a line or of a look spawns a program. The handlers of `data`, `exit`, `close` and `error` are each in a `try` (`watch`): a throw there is said and does not end the supervisor |
| 4: load from the page's timer | The box's look is kept 5 s on the server (`VIEW_MS`; a start or a stop looks afresh), and it uses Running's list of a moment ago (kept 5 s in cli.ts). The page asks `/box` and `/programs` only while a part that shows them is open (`supervisor.need()`: the Overview's box card, Running, Checks, Services) and never more often than every 5 s, also while the box builds (the box's card asks every 5 s while a start or a stop runs; the page no longer looks every 1.5 s for it). Test: "a look is kept 5 s …" |
| 5: Start skipped box:up's `.env` check; a box of another checkout | Refused without `<checkout>/.env` as a file, as `box:up` refuses; where the supervisor looks for `.env` (cli.ts), a directory is none. Refused when the box's containers are another checkout's (their compose working directory), naming it. `BoxView.envFile` says it on the card. Tests: "point 5: …" |
| 6: a server reserved by a run | `servers(fresh)`: a start asks the pool afresh and `runs.startingOn(n)` and `runs.playsOn(n)`, as the reset does; such a server is refused ("a run is starting on server n or plays on it") and not offered on Checks and Services. Test: "the servers' rule on a fresh look …" |
| 7: the `test:body` card never counted | A sample of this PC's Node 26 through a pipe (two files, a suite, one failure): it writes the spec reporter, not TAP (`✔ a (0.36ms)`, `▶ s`, `  ✖ c`, `✖ s` closing the suite, `ℹ pass 3`, `ℹ fail 1`, `ℹ duration_ms`, then `✖ failing tests:` listing them again). `countLine` counts the `✔`/`✖` lines but a suite's own closing line, takes `ℹ pass/fail/cancelled` as the end's counts and stops at `ℹ duration_ms`; TAP's `# pass` is still read. test:shards: cancelled ones count as failed, as its own summary does, and its last line's totals are taken. The card shows "files done" for test:shards only. Test: "progress: …" (the sample's lines) |
| 8: two box requests at once | `busy` is taken before the first await and given back on a refusal; the card does not send a second click while one is on its way. Test: "point 8: two requests at once are one …" |
| 9: what a Stop binds | (a) A forced stop carries the servers of the locks its question named, and is refused when the box's processes hold others (`{force, runs, locks}`). (b) Every one-off of the project that runs counts, as `box:down` counts them (one not in Running's list shows as "a one-off of the box's `<service>` service"). (c) After the runs were stopped, the box is looked at again: a run or a lock that came in meanwhile stops the stop before `compose down`, and the card says what was stopped and what came. (d) The supervisor's end waits for a box action under way, so that its `box-ended` line is written. Tests: "point 9b …", "point 9c …", "Stop forced with the runs and the locks named …" |
| 10: a program's stop on Windows | The stop closes the pipe (the guard ends the tree and reads `taskkill`'s answer). Should it still run 15 s later, the supervisor runs `taskkill` itself (`spawnSync`, by its full path under the system's `System32`, read). A stop that fails is said (`stopProblem`, a console line) and the program is "running" again, so Stop can be asked again. `close()` waits the grace and 2 s more; it gives back only an ended program's lock and says on the console what did not end. Tests: "stop: …", "the supervisor's end: …" |
| 11: locks at a start and an end | A throw between the taking and the entry (the output directory, the file) gives the lock back; every give-back is `releaseFully`; `closing` is asked again after the awaits, so a start whose looks were under way at the end spawns nothing. Tests: "a throw between the lock and the entry …", "the supervisor's end: …" |
| 12: `pipeline-setup` beside a Python service of another | Refused while 8766 or 8768 answers, whoever started it. Test: "… setup not while a Python service of anyone's answers" |
| 13: output | The file is closed when the program's streams have ended (`close`), or 5 s after its exit when a child of its own holds them; a line that comes after the end is kept in memory above the end line, never after it. The supervisor's own lines start with `[supervisor]`; a program's line that starts so is kept as `[program] [supervisor] …`. Unicode's direction controls (U+061C, U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069) are taken out, the pattern made from code points. **What the hiding does not cover**: a value that is not in `.env`, pipeline/.env, the environment or under a providers file's key variable (a key a program reads from elsewhere); a key a program prints masked or cut (`sk-…abcd`), or escaped (JSON, URL-encoded, base64); credentials inside a URL under a variable whose name does not end in KEY, TOKEN, SECRET or PASSWORD; values shorter than four characters. Tests: "output: …", "output after the exit …" |
| 14: a check killed on Windows | Left as it is, written down: a tool ended by `taskkill` leaves its lock file. `lock.ts` reads it as free once its process is gone, but on Windows it cannot tell a reused pid (there is no `ps` there), so when Windows gives that pid to another process before a job takes the lock over, the lock reads as held until then, and the page cannot clear it (it is neither the box's nor the supervisor's). The stop's answer says so. `lock.ts` is not changed |
| 15: tests | All of the above, and `bringBoxUp` ("npm run hub's step …"), `startedFrom`/`ownCheckout`/`image.running` (the test Docker names images and checkouts now), the guard's file and taskkill's path. `activity.ts` takes the program ids from `programIds.ts`, the one list `programs.ts` uses |

Checked afterwards: `tsc` clean; the four suites **419 pass** (409 before; with `--test-concurrency=4`); `npm run check` 0 errors, 0 warnings; `npm run build` built; `tests/test_planner_ui.py` 28 pass.

**Decided otherwise, or left:**

- Off Windows the supervisor's own fallback after the grace sends SIGTERM to the guard, not to the
  program's group (the program leads a group of its own under the guard): the guard's SIGKILL of the group
  after 10 s does that part. Not tried: this PC is Windows.
- A program's text that comes after its end is kept in memory only, above the end line; the file ends with
  the end line.
- The Checks and Services tabs no longer carry a count (it needed `/programs` on every look).

## 9. The owner's answers (2026-11-26)

The owner answered the three questions of section 7; built on this branch after the merge of the round
(7aa1855), with tests.

1. **The world API runs beside an agent's run, without the lock.** It only reads, and the planner needs
   it on the server where the agents build. `world-api` no longer has the supervisor hold the server's
   lock (`holdsLock: false`, `besideAgents`). It starts on a server that is up and whose lock is free or
   held by an agent's run: a lock whose job is `npm run agent ...` (src/brain/cli.ts writes it so, on the
   PC and in the box alike). It is refused when the lock is held by anything else (an eval, a job of the
   coordinator's, a check, the supervisor's own reset or admin mode) or cannot be read, when a server
   action of the supervisor's is under way, and when a run of the page of kind eval or arena is starting
   or plays there (`Runs.evalStartingOn`, `Runs.evalPlaysOn`; another's run of no known kind counts as
   not an agent's). The other way round: while this supervisor's world API runs on a server
   (`Programs.observes`), the page refuses to start an eval or an arena run there (`RunsOptions.observerOn`,
   asked at the start and again before the container, after the gate and the build); an agent's run
   starts. **A run the coordinator starts by itself cannot know of the observer**: the server's card and
   the service's card say that an observer is on that server, and that is all that can be done from here.
   The cards say that it takes one of the server's 8 player places. The admin mode keeps the supervisor's
   lock as before. Tests: `programs.test.ts` "the owner's answer 1 …", `runsEval.test.ts` "the owner's
   answer 1, the other way …".
2. **The admin mode opens its placement window with its start, in the same click.** Start sends
   `--arm 3600` unless another value is chosen (the tool's own default); the choice is one small select,
   60 minutes preselected, 10 minutes and "shut" the others. Start asks no question of its own; the card
   says before the click what it does ("the planner may place blocks by server commands on server n for
   the next 60 minutes; then placement is shut; for more, start it again"). No arm or disarm later from
   the page. Test: `programs.test.ts` "the owner's answer 2 …" (the default and both other choices).
3. **A box that another checkout started is not stopped from here.** Stop is refused like Start, naming
   the checkout; the card offers neither and says where the box was started and that it is started and
   stopped there (`npm run box:down` in that checkout, or its own supervisor). Test: `boxControl.test.ts`
   "the owner's answer 3 …".

Checked: `tsc` clean; the four suites **423 pass** (419 before) with `--test-concurrency=4`; `npm run check` 0
errors, 0 warnings; `npm run build` built. Nothing was tried live.
