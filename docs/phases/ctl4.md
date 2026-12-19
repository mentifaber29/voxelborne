# Round ctl4: ServerReplay's recording, the world's reset and the team's board

Branch `claude/ctl4-stage6-0e1f93`, cut from `07127c8` of `claude/ui-redesign-composition-a59675`
(`git merge-base --is-ancestor 07127c8 HEAD` held before anything was done). Stage 6 of
[docs/plans/dashboard-control.md](../plans/dashboard-control.md); it builds on [ctl1c](ctl1c.md),
[ctl1d](ctl1d.md), [ctl2](ctl2.md) and [ctl3](ctl3.md).

All three parts are built. Nothing of it was tried live while it was built (section 6 lists what was
to be tried first). **Tried since on server 9 (section 9): the reset, and a recording's start,
status and stop from the page. All work; the stop was refused at first and fixed.**

## 1. ServerReplay: what the mod does (read, not guessed)

Read from the mod's source at the commit of its version (`senseiwells/ServerReplay`, branch `1.21.11`,
commit `1c4f5ed`, `modVersion = "3.3.1"`; the recorder code is the Arcade library it bundles,
`arcade-replay-0.8.1-beta.37`), and the reply texts checked against the mod as the pool installs it
(`server-data-9/mods/ServerReplay-3.3.1+1.21.11.jar`, its `fabric.mod.json` says `3.3.1+1.21.11`).

- **Commands** (`ReplayCommand.kt`):
  - `replay start players <targets>`
  - `replay start chunks from <cx> <cz> to <cx> <cz> [in <dimension> [named <name…>]]`
  - `replay start chunks around <cx> <cz> radius <r ≥ 1> [in <dimension> [named <name…>]]`
  - `replay stop players <targets> [<save>]`, `replay stop chunks named <name> [<save>]`,
    `replay stop chunks all [<save>]`, `replay stop all [<save>]` (save is true when left out; false
    throws the recording away)
  - `replay status`, `replay reload`, `replay marker add ...`, `replay download|view ...`,
    `replay encoding default set ...`. There is no list command.
  - Coordinates are **chunk** coordinates. A name is allowed only after `in <dimension>`; without one
    the mod names the recording `Chunks (x, z) to (x, z)`. The name is a greedy string at the start but
    a quoted-or-plain word at the stop, so a name of plain characters avoids quoting.
- **Permission**: `server-replay.commands.replay`, else op level 4. The server's console and RCON have
  level 4, and start, stop and status never ask for a player: **they work over RCON**. Only `view`
  needs a player.
- **Answers**: start: `Successfully started chunk replay: <id>`, `Failed to start chunk recorder,
  already exists`; players: `Successfully started N recordings`, `Failed to start any recordings`;
  stop: `Successfully stopped chunk recording '<name>'`, `No such recorder with name '<name>' exists`,
  `Successfully stopped all recordings.` (said even when none ran). Status: `Replay Status:`, then `Not
  Currently Recording Players` or `Currently Recording Players:` with a line each, the same for chunks,
  and `Currently Saving:` with a name each; a recorder's line is Apache's `ToStringBuilder` of it
  (`...[name=<name>,recording_length=...,chunks_world=...,raw_size=...]`).
- **Config** (`config/server-replay/config.json`, as in `server-data-9`): `automatically_record` false,
  `player_predicate` `{"type":"none"}`, `chunks` `[]` (entries `{name, dimension, from_x, from_z, to_x,
  to_z}` started at the server's start when `automatically_record` is on), `chunk_recording_strategy`
  `always` (records while unloaded; pausing exists only in the Flashback format), `max_duration` `0s`
  and `max_file_size` `0 B` (no limit), `recover_unsaved_replays` true (a recording the server did not
  save is rebuilt at its next start), `chunk_recorder_load_radius` -1 (the whole area is loaded at the
  start).
- **Files**: `recordings/` beside `config/` in the server's data directory: chunks in
  `recordings/chunks/<name>/<yyyy-MM-dd--HH-mm-ss>.mcpr`, players in
  `recordings/players/<uuid>/<date>.mcpr`. ReplayMod's `.mcpr` (a zip). While it records: a directory
  `<date>` and `<date>.tmp`/`.cache` beside it; the `.mcpr` is written after the stop, on a writer
  thread of its own (the command answers at once). **How large they get the source does not say**;
  the status shows a recording's `raw_size`, the log `Successfully saved replay <name> to <path>,
  compressed to <size>`.
- **When a recording ends**: a player's when the player disconnects (saved); a chunk area's only by its
  stop, by the config's limits (none set), or at the server's stop (saved; a JVM killed before the save
  ends is rebuilt at the next start).

## 2. What was built

### A. The recording (`src/supervisor/replay.ts`, `rconLock.ts`, `supervisor.ts`, `runs.ts`)

- **Chunk areas only.** A run's bots join after the supervisor has given the lock back, and RCON to a
  server a run holds mixes the run's answers (one buffer per server). A player recording needs the player
  online, so it cannot be started in the locked step before a run. A chunk area can. Recording a run's
  bot itself would need the mod's own `automatically_record` with a `player_predicate` naming the bot,
  written into the server's config and reloaded: left out (section 7, a question for the owner).
- **The commands**, made in `replay.ts` from closed sets and bounds only: `replay start chunks around
  <cx> <cz> radius <r> in <dimension> named <name>`, `replay stop chunks named <name>`, `replay
  status`. cx and cz whole numbers within the world's border (1,874,999 chunks), r 1 to 8 (3x3 to 17x17
  chunks, all loaded at the start), the dimension one of three, the name one of two forms the supervisor
  makes: `page` (the card's) and `run-<the run's 12 hex id>`.
- **RCON under the lock** (`rconLock.ts sendUnderLock`): difficulty.ts's rule made general and its
  code reused (`lockTargetOf`, `releaseFully`): the lock taken with `tryAcquire`, another job's lock
  means nothing connected and nothing sent, one connection, the commands in order, closed, the lock
  given back for sure; one to four commands, each checked once more against a pattern of the
  supervisor's own (one line, `[a-z0-9 _:.,'-]`), the job a `supervisor: ...` text. The password is
  `RCON_PASSWORD` read at the moment it is needed, given to the RCON client only.
- **From a server's card** (`Supervisor.recordings`, `startRecording`, `stopRecording`): the page's one
  recording of an area, started and stopped (saved); refused when the server is not up, still starting,
  runs without ServerReplay (Fabric with `server-replay:` among its mods, read from the container), when
  an action runs on it, and when another job holds its lock. The state of each server says what this
  supervisor started there (`recordings`); `GET .../recordings` asks `replay status` under the lock only
  when the lock is free (else it says whose the server is and asks nothing), lists the files and names
  the directory.
- **A run that records** (`record`, `recordAround`, `recordRadius` in the run's description, runOnly,
  every kind): refused before its 202 on a server without the mod. Its locked step is one taking of the
  lock with the difficulty (an eval's, when set) and the recording's start, each answer checked (the
  start must say `Successfully started chunk replay`); then the last look, then the container. The area
  is around `recordAround` (blocks), else the eval's `--origin`, else 0,0, in the overworld. The review
  (`beforeLines`) says each step. No flag and no variable reach the run.
- **How a run's recording ends**: chunk recordings do not end by themselves, so **the supervisor stops
  it** once the run's container has ended and the server's lock is free: looked for every 30 s while a
  recorded run of this supervisor is listed, and at each look of the list; a lock another job holds
  means it is tried again later; a server that is down saved it at its stop (nothing to send); a stop
  of a name that is gone is said and done. It is tried once more by a supervisor started again (an ended
  run stays listed). A run whose container then failed to start has its recording stopped at once. Each
  end is an activity line (`run-recording-end`).
- **No download and no deletion** from the page: the files are listed (kind, recorder, file, size,
  time, at most 400 newest, the rest counted; entries being written counted), and the directory named.
  Listed only where the mod's config writes to its default directories; another path in its config is
  said, not followed. No link is followed.

### B. The world's reset (`src/supervisor/worldReset.ts`, `Supervisor.resetWorld`)

As the coordinator's `~/.cache/voxelborne/coordinator/reset-world-inner.sh` does it (read only:
the script is not in the repository; `reset-world.sh` runs it under the server's lock through
`lockrun.ts`): the server stopped, `world` moved to `world.prev`, **the `world.prev` before it deleted**,
the server started again from compose.yaml so that the seed makes a new world. Built as one fixed action:

- **Under the supervisor's own lock** (job `supervisor: reset world of server <n>`), taken before the
  202 and given back for sure at the end, so that no job takes the server in the minutes it takes.
- Its container stopped and removed as Stop does it (`stopServer`, compose down), the world moved, the
  server started with its saved settings and waited for as Start does (`executeStart`, compose up
  `--wait`, 900 s).
- **Refused** (nothing done): the lock held by another job (never forced), a run starting on it, an
  action under way, a world that is another checkout's, no world, a `world` or `world.prev` that is a
  link or a file, a `level-name` in server.properties other than `world`, and when the servers up
  afterwards would not fit into Docker.
- **What "the world" is**: the directory `world` of the data directory. compose.yaml sets no `LEVEL`,
  so `level-name=world` (read in all nine `server.properties`). On the pool's Fabric servers the Nether
  and the End are inside it (`world/DIM-1`, `world/DIM1`, seen in `server-data-9` and `server-data-2`);
  a vanilla server (itzg's `TYPE=VANILLA`) keeps the same layout (not seen: every data directory of the
  pool is a Fabric server's now). Everything else stays:
  server.properties, mods and their config, ServerReplay's `recordings/`, logs, ops, whitelist.
- A failed stop leaves the world where it was and the older `world.prev` too; a failed move leaves the
  server stopped and says so ("Start brings it up with the world it had").
- **The page asks first** (`ask()`): it says the server is stopped, that the world moves aside, and
  **names the `world.prev` that is deleted, with its time, "for good: that cannot be undone"**; or that
  there is none, so nothing is deleted; what stays; that a remade container follows when settings
  differ. A held server's button is disabled. The card shows `world.prev` with when it was moved aside.

### C. The team's board (`src/control/hub.ts`, `server.ts`, `types.ts`; `pipeline/ui/src/agents/BoardCard.svelte`)

- What existed: the board is `board.json` per world (`src/brain/team/board.ts`), written by the agents
  and by `npm run agent -- --add "..." --team` and `--cancel b<n>`; the control service knew only the
  `board` field of a queue's task (which board task it is). The Queue card adds and cancels a task for
  one agent through `POST /control/agents/<name>/tasks` and `.../cancel`.
- The hub now holds a process's board (`attachBoard`), attached by `npm run agent` for a team and by a
  team scenario of an eval (`brainAgent.ts teamSession`). The state carries `board` (null for one agent);
  the board is looked at with every poll (1 s) and sent as an event of its own (`board`) when it
  changed, also by another process's write.
- Each task's state (waiting, held, done, given up, cancelled), who holds it (and whether the claim was
  renewed in time), who posted it and for whom, a part's parent, an ended one's summary; what each agent
  last said of itself; how many wait and how many are held.
- **It can add and cancel**, as the Queue can: `POST /control/board/tasks {goal}` (as `--add --team`,
  posted once per goal) and `POST /control/board/tasks/<b n>/cancel {}` (as `--cancel b<n>`), with the
  Queue's checks: JSON, the dashboard's own origin, a goal of 1 to 2,000 characters, none on a read-only
  service, an id `b<digits>`. The card asks before a cancel.

## 3. Decisions that touch security

| What | Decided | Why it is safe |
| --- | --- | --- |
| New supervisor routes | `GET /servers/<n>/recordings`, `POST /servers/<n>/recordings/start {cx, cz, radius, dimension}`, `POST /servers/<n>/recordings/stop {}`, `POST /servers/<n>/reset {}` | Under the paired key, as every route; a write is JSON of at most 16 KiB with only its own keys; the server's number 1 to 9; every value from a closed set or bound (`chunkAreaOf`); no path, command, name or variable from the request. Each write is an activity line (`recording-start`, `recording-stop`, `server-reset`), the refused ones too |
| RCON | Only in `sendUnderLock`, only while the supervisor holds the lock itself; the commands made in `replay.ts`/`difficulty.ts` from closed sets and checked again against a pattern; never while another job holds the lock | One buffer per server: a held lock means nothing is connected. The status is asked only when the lock is free, and the lock is taken for it |
| A run's recording step | One taking of the lock with the difficulty; the lock's job matches `RECORD_JOB`, which Running may clear if it is left behind, as the difficulty's | The same rule and code as the difficulty; the last look after it is kept |
| What moves or removes files | The reset: `world` renamed to `world.prev`, an older `world.prev` deleted (`fs.rmSync`, recursive) | Both paths from the data directory the pool's constants give (`poolServer(n).dataDir` in the main checkout, or the container's own writing of the same directory) and two fixed names; a link or a file in either place refuses the reset; another checkout's world is refused; only under the supervisor's own lock, never forced; the page names what is deleted |
| What is read from the disk | server.properties (level-name, at most 256 KiB), ServerReplay's config.json (its two paths, at most 256 KiB), `recordings/` two levels deep, at most 400 files listed | Fixed names under the data directory; no link followed |
| What is passed on | The recordings' names and files are given as the disk has them, cut to 100 characters; a recorder of the status that is not one of the supervisor's two names is shown as "another's" | A chunk recording's name can be chosen by anyone with op on the server |
| The team's board writes | Two new routes of the **control service**, `POST /control/board/tasks` and `.../cancel` | **No new way through the supervisor's front**: the supervisor passes `/control/...` writes on as it already does for the Queue's (`front` in `http.ts`: its own Origin, JSON, no key, no cookie, no Authorization on), and the service checks them as the Queue's. What a write can do is the CLI's `--add --team` and `--cancel`, which `npm run agent` takes from any shell of the PC |
| The board's view | Goals up to 2,000 characters, summaries 600, outcomes and "doing" 300 | Data, shown as text; the board file is the agents' |

## 4. Checked

- `npx tsc -p tsconfig.json --noEmit`: clean.
- `npx tsx --test "src/supervisor/*.test.ts" "src/control/*.test.ts" "src/server/*.test.ts"
  "src/container/*.test.ts"`: **365 pass** (344 before; 21 new: `worldReset.test.ts` 5,
  `replay.test.ts` 7, `runsRecord.test.ts` 6, `control/board.test.ts` 3). `src/brain/team` and
  `src/eval/agents`: 17 pass.
- In `pipeline/ui`: `npm run check` 0 errors, 0 warnings; `npm run build` built.
  `tests/test_planner_ui.py`: 28 pass.
- **The page, read only**, on a supervisor of my own (port 8782, a temporary directory, the box's
  dashboard at 8770 behind it), paired with a code of `npm run supervisor:pair`:
  - the nine cards as before, with "Recordings" (servers with the mod) and "Reset world…": disabled on
    the eight servers the coordinator held, enabled on server 9 (stopped, lock free); "Before:
    world.prev (moved aside `<time>`)" on the servers that have one;
  - server 9's Recordings: "server 9 is not up", none started, the directory
    `...\server-data-9\recordings`, no recording yet; the form is shown only once a server is up (found
    and fixed here: it was shown for a stopped server; and the panel was dropped from the address at a
    reload, also fixed);
  - server 9's "Reset world…" opened its question ("There is no world.prev yet, so nothing is
    deleted. What stays: ..."), and was cancelled;
  - Launch: "Before the start" now also for an agent's run, with "Record this run" and, when ticked,
    the area's centre and radius; the review was not shown (the worktree has no .env);
  - the board could not be seen: the box ran two z1 evals, each one agent.
  - The activity held only the pairing and the unpairing. The supervisor was ended and its directory
    removed; server 9 stayed a stopped container.
  - I did not open Recordings on a server that was up: with a free lock it would have asked `replay
    status` over RCON.

## 5. Tests, part by part

| Part | Test |
| --- | --- |
| Commands from closed sets; answers as the mod writes them; files listed, bounded, no link followed, another config path said | `replay.test.ts` "the commands ...", "the answers ...", "the files ..." |
| The card's start, status and stop under the supervisor's own lock (the real lock code, a recorded RCON that reads the lock at each send), given back | `replay.test.ts` "from the card ..." |
| Another job's lock: nothing connected, nothing sent, the status not asked | `replay.test.ts` "another job's lock ..." |
| Only on a server up with the mod; a body outside the sets refused first | `replay.test.ts` "only on a server ..." |
| rconLock: no password, a foreign command or job: nothing tried | `replay.test.ts` "rconLock ..." |
| A recorded eval: one locked step, the area around its origin; an agent's run; refused before 202 without the mod; the start not confirmed; the container failed: stopped at once; the run's end: stopped once the lock is free, once; the server down meanwhile | `runsRecord.test.ts` |
| The run's options are no flag and no variable | `runDescription.test.ts` "every option set once" (the three set; the arguments and variables unchanged) |
| The reset: order, under its own lock, world.prev replaced; no container; the refusals with nothing done; a failed stop; paths and links | `worldReset.test.ts` |
| The board: in the state, its event, post and cancel with the Queue's checks, read-only | `control/board.test.ts` |

## 6. Not tried live: what must be tried first (server 9, the owner's to allow)

1. **The mod's answers over RCON**, once, by hand or from the card on server 9 up with the mod and free:
   `replay status` (the exact text, and how a recorder's line looks: the parser takes `name=` or
   `name = `), `replay start chunks around 0 0 radius 1 in minecraft:overworld named page` (the answer
   `Successfully started chunk replay: ...`), `replay stop chunks named page` (the answer, and the
   `.mcpr` in `server-data-9/recordings/chunks/page/` a moment later, its size for a few minutes).
2. Whether the RCON answer of `replay status` comes whole in one packet (it is several lines).
3. A recorded agent run on server 9: the step's two commands under the lock, the recording during the
   run, its stop after the run's end (within 30 s of the end), and the file.
4. **The reset** on server 9: the stop, `world` to `world.prev`, the start, a new world from the seed;
   then a second reset, which deletes the first `world.prev` (the question must name it).
5. The team's board with a team run (`npm run agent -- --bot A --bot B`) behind the dashboard: the card,
   a post and a cancel from it, and the agents taking the posted task.

## 7. Left out, and questions for the owner

- **Recording the bot itself** (a player recording that follows it, which ends by itself when it
  leaves): needs `automatically_record: true` and a `player_predicate` naming the bots in the server's
  `config/server-replay/config.json`, then `replay reload`, before the run, and the config set back
  after it. That is the supervisor writing a mod's config in a live server's data directory. Not built;
  **the owner's question: is that wanted, or are chunk areas enough?**
- **Download and deletion** of recordings from the page: not built (a recording can be large and a
  deletion is data going away). The page names the directory.
- **A run's area in the Nether or the End**: a run's recording is in the overworld only; the card can
  record any of the three.
- A lock of the reset left behind (its file held open by another program at that moment) is tried
  again in the background for ten minutes; it is not one Running can clear (a reset under way holds the
  same lock), so after that a restart of the supervisor frees it.
- A preset started while a reset runs on its server is refused at its server step or its run step (the
  server is busy, and its lock is the reset's), as any start is.
- The plan's table and the README are not changed here (the merge brings them up to date).

## 8. After the review

The branch at `34f4c9f` was read by the session that started this round and by an independent reviewer:
two high, four medium and six low points. Each is fixed here, with tests, unless said otherwise. Nothing was
tried live; no RCON was sent, no server touched. Checked afterwards: `tsc` clean; the four suites **382
pass** (365 before); `src/brain/team` and `src/eval/agents` 17 pass; `npm run check` 0 errors, 0 warnings;
`npm run build` built; `tests/test_planner_ui.py` 28 pass.

**A new module: `src/supervisor/recordingKeeper.ts`.** Points 3, 5 and 6 asked for one owner of what the
supervisor records and of its own uses of a server's lock; it is that, for the page's recording and a run's
alike. The runs make it (`Runs.keeper`), and the supervisor's start gives the same one to the Supervisor
(`useKeeper`, cli.ts): one file, one queue per server, one watch.

| Point | What was done |
| --- | --- |
| 1, high: the panel took the lock at every refresh | `GET .../recordings` takes no lock and sends nothing: the files, what the supervisor tracks, the directory, the disk, and the last status asked with its time. The status is `POST .../recordings/status {}` (activity `recording-status`). It is refused unless the server is up, healthy and with the mod, no action runs on it, and its lock is free. It is sent at most once every 10 s per server; a sooner ask gets the last answer and takes nothing. The panel loads once per server opened (`shownFor`, as SettingsPanel) and on Refresh; "Ask the server" is a button. No timer asks the server. Test: `replay.test.ts` "review, point 1: many looks …" (20 looks at the state and 20 GETs: no lock taken, nothing sent; the 10 s bound) |
| 2, high: a Docker error in the background ended the supervisor | `Runs.track` catches what it is given (a line through `warn`). The keeper's watch catches each try and tries again later. `cli.ts` has a last `unhandledRejection` handler: one line through `errorLine` with the secrets, and the process goes on. Test: `runsRecord.test.ts` "review, point 2 …" (Docker fails in the watch: kept, stopped at the next look). The handler itself is not run by a test (it is cli.ts's, which no test starts) |
| 3a: the difficulty checked after both were sent | `sendUnderLock` has `beforeSend` and `afterAnswer`: the difficulty's answer is checked before the start is written, and a throw sends nothing further. The recording is tracked from the moment its start is written. Tests: `replay.test.ts` "rconLock … a throw after an answer sends nothing further"; `runsRecord.test.ts` "review, point 3a …" |
| 3b: an unknown outcome was untracked | Tracked as `unknown` ("may be recording") and stopped like a recording that runs. A run's is stopped at once, since its run does not start. The page's is shown with Stop, and the start answers 502 "it may be recording; the card shows it with Stop". **Decided otherwise for the page's:** it is not stopped by itself. The person who started it decides, as for a confirmed one. Tests: `replay.test.ts` "review, point 3b and 5 …", `runsRecord.test.ts` "… a start whose answer never came …" |
| 3c: a pending stop dropped with its run | The keeper keeps a stop apart from the run's entry; a run that is gone from the list counts as ended. Test: `runsRecord.test.ts` "review, point 3c …" |
| 3d: an unexpected answer was done after one try | Tried again with the waits of point 6. After five answers that are neither "stopped" nor "no such recorder", the stop is said as failed in the activity, kept shown as "its stop was not confirmed", and offered as a Stop on the card. Test: "review, point 3d …" |
| 3e: an unhealthy server counted as stopped | Only a server with no running container, or one started again since the recording began, ended it (`follow`). An unhealthy one is tried over RCON. Test: "review, point 3e …" |
| 3f: nothing stopped after a restart | `recordings.json` in SUPERVISOR_DIR holds server, name, run, area, since, the container's start and the state. It is read at the start, and the watch begins then with no page open. A file that cannot be read is said and never written over (presets.ts's rule). Test: "review, points 3f and 6 …" |
| 3g: a recording through another job's use | Unchanged in what it does (no RCON to a held server). The card, the panel and Running now say it: "still recording, its stop is due: waiting for the server's lock; next try at …" (`RecordingView.state`, `waiting`; `RunsView.recordings`) |
| 3h: a run's recording could not be stopped from the page | `POST .../recordings/stop {name?}`: the page's (`page`) or a name the keeper tracks on that server, checked against those, never free text. Each tracked recording has "Stop and save" on the panel |
| 3, disk | The listing gives the bytes under `recordings/` and the disk's free bytes (`fs.statfsSync`). A start (the page's or a run's) is refused under 5 GiB free. The run's option and Launch's review say that the file grows until it is stopped. Tests: `replay.test.ts` "disk …", `runsRecord.test.ts` "refused before its 202 … under 5 GiB" |
| 4a: a failed start after the move | The card says: "server n's world is world.prev now, and the server did not come up (…). The next step is Start, not Reset: a Reset now would delete that world.prev". Test: `worldReset.test.ts` "a failed start after the move …" |
| 4b: the request was not tied to its question | The body is `{previous}`: the time of the world.prev the question named, or null. Refused with 409 when the disk says otherwise, checked again under the lock. The page sends what it asked about. Test: "tied to what the question named …" |
| 4c: only the 202 was recorded | The end is a line `server-reset-end` (ok or failed, `replaced`: an older world.prev was deleted, with the asking browser's label). Activity shows "the older world.prev deleted" |
| 5: the page's recording could become unstoppable | The keeper's file, and `follow` at each look at the pool (the container's start compared), so the state follows the server. On a server that is up with the mod and has no tracked page recording, the panel also offers "Stop the page's recording" (a stop of nothing says so). A start answered "already exists" is taken up as recording, with Stop. Tests: "review, point 3b and 5 …" |
| 6: the supervisor's own takings of a lock were neither in order nor bounded | One queue per server (`serial`) for the page's start, stop and status, a run's step and its last look (inside the queue together), and a run's recording's end, so these never refuse each other. Waits of 30 s, 1, 2, 5, 10 minutes, then 10 minutes. After an RCON client gave up, at least a minute. Nothing is tried on a server with no running container, or while a start of this supervisor is under way there. Runs whose end is done are kept in the file, never sent again. The retry at each `GET /runs` is gone. A reset is refused while the queue uses the server. Tests: "review, point 6: a stop waits …", "… one queue per server …", "review, points 3f and 6 …" |
| 7, low: the reset | All done. The older world.prev is moved to `world.prev.deleting`, `world` to `world.prev`, then the aside one is deleted; a failed second move puts the first back. A move is tried again for about 3 s on EPERM, EBUSY or EACCES. The file work is `fs.promises`. The container and the world.prev are read again under the lock. The reset is refused while a run's container plays on the server (`Runs.playsOn`), on a lock file that cannot be read, on a `world.prev.deleting` left behind (removed by hand: no question named it), and on an unreadable or over-large `server.properties`. The last `level-name` holds. An empty `dataDir` is none. **Decided otherwise:** `wantedAll()` is read before the lock is taken, not inside a try after it, so that nothing between the taking and `launch` can throw without the lock being given back (the re-read under the lock gives it back on its own refusal). Tests: `worldReset.test.ts` "refused …", "the move …" |
| 8, low: locks left behind | `SUPERVISOR_JOB` (rconLock.ts) names every job text of the supervisor. Running may clear such a lock of this supervisor's process while nothing of the supervisor uses the server (`ownUses`: its queue, a server's action such as a reset, a start's locked step). The reset's message now says "Running can clear it". Tests: `runsReview5.test.ts` (the difficulty's, as before), `worldReset.test.ts` "a lock not given back …" |
| 9, low: the listing | `recordings` itself and each level are checked for a link. Another checkout's world is not listed and the listing says so. All files are sorted before the newest 400 are kept and the rest counted. At most 20,000 files are read, and the listing says when it stopped. A read error is a text, not a 500. Test: `replay.test.ts` "the files …" |
| 10, low: the board | A heartbeat alone (a renewed claim, a member's place, time and health) is no change. A claim gone stale is one (`fresh`, computed in the hub, which the page shows). Names are cut to 40 characters, members and team to 20, `tried` to 10. Open tasks are bounded to 100, the rest counted (`moreOpen`). One read of the file per look (`TeamBoard.snapshot`). Test: `control/board.test.ts` "review, point 10 …" |
| 11, low: a fixed area | Said where the option is ticked and in Launch's review: one fixed area that does not follow the bot; an eval's later runs start 512 blocks east each; the file grows until it is stopped. Added to the live list below |
| 12, low: tests | `runsRecord.test.ts` asserts the exact message now. New: `stage6Http.test.ts` (key, method, body, query, unknown fields, Origin, activity lines). Also new tests for a failed move, a failed start after the move, a lock not given back, `world` as a link, a link inside `world.prev` (the link goes, its target stays), an RCON timeout (the page's start and a run's stop), the cases of 3 and 5, and Runs' real RCON path through `sendUnderLock` with the lock's own code and a recorded connection. The race at the CPU gate (`runsEval.test.ts:79`, 14399999 for 14400000) was one value of "now" read twice; it is read once for the deadline and the first wait |

**Added to what must be tried live first (section 6):**

6. The recorder's dummy player at the area's centre: whether it counts for sleeping through the night or
   for mob caps (a recorded run could play differently).
7. The page's "Ask the server" while a run is about to start on the server: the status takes the lock for
   a moment, and an eval exits at once on a busy lock (`src/eval/cli.ts`). The 10 s bound and the click keep
   this rare; whether the button should also be refused while the coordinator might start a run is the
   owner's to judge (it cannot be known from here).

## 9. The live test (server 9, 2026-11-26)

The owner allowed the recording and the reset to be tried on server 9, by a supervisor of the test's
own (port 8781, a temporary directory, this branch's code after the merge, `37d54c4`). So that the
original world could not be lost, a stand-in `world.prev` (two text files) was made first: that is
what the reset deleted. The test ended early at a refused stop; what follows is what ran.

**The reset: worked** (38 s from the click to healthy).

- The question named the `world.prev` with its time and "deleted for good: that cannot be undone".
- The lock `supervisor: reset world of server 9` was taken and given back.
- The original world was `world.prev` afterwards (the SHA-256 of its `level.dat` as before the test),
  the stand-in gone, no `world.prev.deleting` left, a new `world` made from the seed ("Selecting
  global world spawn" in the log), the container new with the same mount, variables and hash.
- The toasts and the activity (the taking, and the end with "the older world.prev deleted") agreed
  with Docker and the disk.

**The recording: start and status worked; the stop from the page was refused.**

- The panel open for 80 s: one GET at its opening, **no lock taken** (watched every 50 ms).
- "Ask the server": the lock held for 62 ms; the page showed "no chunk area; no player". A second
  click at once sent nothing; two requests 2.6 s apart: the second got the first's answer, no RCON.
- Record (0, 0, radius 1, the overworld): the mod answered `Successfully started chunk replay: page`;
  the status then said "chunk areas: page; no player". No player joined in the log.
- **"Stop and save": refused (409)** with "RCON_PASSWORD is not set in the checkout's .env". The
  Servers part (start, status) read the password from the supervisor's environment, where the main
  checkout's `.env` is loaded when the supervisor's own checkout has none; the runs' side, whose
  keeper does every stop since section 8, read only the checkout's own `.env`, and a worktree has
  none. **Fixed:** one source for the whole supervisor (`cli.ts rconPassword`: the checkout's `.env`
  as the file says it now, else the environment), with a test.
- The server stopped from its card while it recorded: the mod saved the recording at the stop
  (`recordings/chunks/page/2026-11-26--<time>.mcpr`, 78,733 bytes for about three minutes of nine
  chunks); the panel's list said 77 KiB.

Also found, and fixed with it:

- The card and the reset's question said "moved aside `<time>`" for `world.prev`: the time is the
  directory's own, when that world was last written (a rename keeps it). They say "as of" now.
- The stop's question did not say that a recording was under way. It says now that ServerReplay
  saves it at the stop.
- For a server with no container the panel said "This server runs without ServerReplay". It says
  that the server is not up.
- Two tests went by the wall clock and each failed from a certain hour of that day on (the test
  box's fixed times against the runs' real clock in `noteEnd`; a file's time left at "now" in the
  listing's test): both are off the clock now.

Seen and left: while a recording is written the panel's total counts finished files only ("0 B"
with about 420 KB in a `.tmp`); during the reset the card showed its buttons.

After this first pass the original world was put back as `world` (two renames, its `level.dat`'s
SHA-256 as before the test), and the test went on with the fix (`2dae58c`).

**The second pass, with the fix: the stop from the page works.**

- Start of server 9 with no container (compose made one): healthy after 33 s, the card "up" 7 s
  later; the log said `Preparing level "world"` and no new spawn: the original world was loaded,
  not made new. The mount, the variables and compose's hash as before.
- Record: the lock held for 0.8 s; `Successfully started chunk replay: page`. For about three
  seconds the card and the panel said "may be recording (its start's answer did not come)" while the
  answer was still on its way, then "recording".
- **"Stop and save"**: the page said "the recording page stopped; ServerReplay writes its file now
  (recordings/chunks/page)"; the mod `Successfully stopped chunk recording 'page'` and "compressed
  to 79.1 KiB". The `.mcpr` (80,977 bytes) was on the disk half a second after the click and in the
  panel's list 0.7 s after it, the total and the free space as the disk's. The lock was held too
  briefly for a watch every 50 ms to see, and none was left.
- A second recording, and the server stopped from its card while it recorded: the question now
  says "The recording under way ends with it: ServerReplay saves it at the stop"; the mod saved it
  (80,729 bytes); the card showed no recording afterwards.
- Started once more and stopped with `docker stop`, so that a stopped container is left as before
  the tests. No recording started by itself.

Two small things from this pass, fixed: the text for a start whose answer is not there yet reads
"may be recording (no answer to its start yet)", since it is also shown for the moment the answer
is on its way; the panel reads the files again when its server comes up or goes down (it kept "1
being written" after the stop until a refresh). That read is a GET: no lock, nothing asked of the
server.

**After the tests** (checked here): server 9 is a stopped container with its original world (155
MB), no lock, every other container running as the coordinator has it. Left on purpose in
`server-data-9`: the test's world as `world.live-test-2026-11-26` (3.8 MB) and three recordings under
`recordings/chunks/page/` (about 80 KB each).

**Tried live now:** the reset; a recording's start, status and stop from the page; the save at a
server's stop. **Still not tried live:** a recorded run and its end, a second reset in a row with a
real `world.prev`, the team's board, and section 6's question about the recorder's own player (none
joined in the log for a chunk area).
