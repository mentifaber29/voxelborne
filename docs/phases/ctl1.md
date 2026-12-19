# Round ctl1: the supervisor, its way through the control service, and the Servers page

Branch `claude/ctl1-supervisor-ac93b4`, from `2a03f89` on `claude/ui-redesign-composition-a59675`.
Stage 3 of [docs/plans/dashboard-control.md](../plans/dashboard-control.md).

Since round [ctl1b](ctl1b.md) the token described here is no longer the dashboard's: a browser paired
at the PC holds a key of its own, the control service passes it on and holds nothing, and no
container gets the supervisor's directory. The token file stays, for `npm run supervisor:pair` alone.

What the owner wants (translated): one Control page from which servers and agents are put together
and started, so that no command is needed but the one that starts the page. This round builds its
first part: the pool's servers, started, stopped and configured from the page. Launching agents and
runs is stage 4; a world's reset and ServerReplay's recording are stage 6.

## 1. What was built

- **The supervisor** (`src/supervisor/`, `npm run supervisor`): an HTTP service on 127.0.0.1 only
  (`SUPERVISOR_PORT`, default 8780) that answers in JSON. It is the only place that reaches Docker
  for the page; no container gets the Docker socket.
  - `GET /state`: the nine places of the pool, each with its container (or none), its phase (not
    created, stopped, starting, up, unhealthy, out of memory), its ports, the lock's holder, memory
    and CPU, its world's directory and whether the world exists, the settings it runs with (read
    from the container's environment) and the settings wanted for it, and what a restart would
    change. The out-of-memory check is `servers:status`'s, but reads only the log written since its
    last look: the first look at eight servers took 4 s, the next ones 3 s (`docker stats` is most
    of it); the CLI reads every server's whole log at each call (16 s).
  - `GET /servers/<n>/logs?lines=<1..1000>`: the last lines of a server's log.
  - `PUT /servers/<n>/settings`: type (FABRIC or VANILLA), ServerReplay installed or not, seed,
    difficulty, kept per server in `servers.json` of the supervisor's directory
    (`~/.cache/voxelborne-supervisor`, `SUPERVISOR_DIR`). A server without its own has today's:
    `.env`'s values, else compose.yaml's defaults.
  - `POST /servers/<n>/start`, `/stop`, `/apply` (`{force}`): start one server (with its wanted
    settings), stop and remove one (its world stays), make one again with its settings (its world
    stays where the container had it). An action is answered at once (202) and runs on; the state
    says how it ended. One action at a time per server.
- **One Docker side for the CLI and the supervisor.** `servers.ts`'s Docker code moved into
  `src/server/dockerPool.ts` (the containers, the memory check, `planStart`/`executeStart`, `remake`,
  `stopServer`, the out-of-memory check, `docker stats`). `npm run servers:up/down/status` call the
  same functions and print the same lines (`src/server/servers.test.ts`; live, below). `servers:up`
  could only start servers 1 to n; the supervisor starts any one.
- **The mods** are compose.yaml's pinned list (`MC_MODRINTH_PROJECTS`'s default), read from the file
  and split into the base (`fabric-api`) and ServerReplay with the library only it needs
  (`fabric-language-kotlin`). A VANILLA server keeps compose's own list, as `MC_SERVER_TYPE=VANILLA`
  in `.env` always had it. What compose gets for a server's settings is four variables, built in
  `settingsEnv` (`src/supervisor/settings.ts`); the server's ports and world come last.
- **Through the control service** (`src/control/supervisorProxy.ts`, wired in `server.ts` and
  `wire.ts`): `/control/supervisor/<rest>` goes to `SUPERVISOR_URL` (default
  `http://127.0.0.1:8780`), as `/api` goes to the planner. Under `/control`, so the page and the
  UI's dev proxy need nothing new. Without a supervisor: 502 with the line "start it on this PC with
  npm run supervisor".
- **The token.** The supervisor makes 32 random bytes at each start, writes them (hex) to
  `token` in its directory once its port is its own (a second supervisor never replaces the first's),
  and removes the file at its end if it still holds its own. The control service reads the file at
  each request (`SUPERVISOR_TOKEN_FILE`) and adds `Authorization: Bearer ...`; the browser never sees
  it.
- **The box.** `compose.agent.yaml` mounts the supervisor's directory read-only into the
  `dashboard` service alone, with `SUPERVISOR_URL` and `SUPERVISOR_TOKEN_FILE` set for it; not into
  `agent`, not into `box`. A directory, not the file: the token is replaced at each start, which a
  mount of the file would not show, and a missing file would be made a directory by Docker.
  `src/container/box.ts` adds the supervisor's port to the forwarder's outgoing ports (compose's
  default is now `8768 8780`), and makes the directory before `box:up`. What a program that got out
  of the sandbox can and cannot do with it: [docs/docker.md](../docker.md#the-supervisor-and-the-box).
- **The out-of-memory check** finds only the JVM's own lines (since the review, section 6).
- **The page** (`pipeline/ui/src/supervisor/`): the kit's `Tabs` with one part, Servers. The nine
  servers as cards (`ServerCard.svelte`): the state as a `Badge`, type and mods, difficulty, seed,
  the lock's holder, memory, CPU, the world, "Restart to apply: …" for a server that runs, "Its next
  start applies: …" for one that is stopped, an out-of-memory warning, and an action's failure.
  Start, Stop, Restart (only with something to apply), Logs, Configure. The settings
  (`SettingsPanel.svelte`): `Switch` for Fabric and ServerReplay (ServerReplay only with Fabric),
  `Field` for the seed and the difficulty; each change is saved at once, as the kit's `Switch` says a
  switch is (the server gets it at its next start, a running one when restarted). `ask()` before a
  stop or a restart; on a server a job holds the question names the run it cuts off, and "Stop it
  anyway" sends `force`. `toast()` for what an action came to, also when it ends later. An
  `EmptyState` with `npm run supervisor` when the supervisor does not answer. Everything that writes
  is disabled when the service is read-only. The log (`LogsPanel.svelte`): 100 to 1,000 lines.
  The address keeps the part and the open panel: `#/control/servers?server=9&panel=settings`. Only
  the kit's components and `app.css`'s tokens; no pixel size or colour of its own.

## 2. Security, rule by rule

| Rule | Code | Test |
| --- | --- | --- |
| The supervisor binds 127.0.0.1 only | `src/supervisor/http.ts` `listen(port, "127.0.0.1")` | `http.test.ts` (the address it listens on, as the system says it); live: no answer on the LAN address |
| The Host must be 127.0.0.1, localhost or [::1] with its port, checked first (421) | `http.ts` `hostAllowed` | `http.test.ts` "another Host is refused before the token is looked at" |
| A request with an Origin (a browser's) is refused (403); no CORS header is ever sent | `http.ts` | `http.test.ts` (both), `supervisorProxy.test.ts` (the supervisor's own headers do not come back) |
| Every request needs the token (401), compared in constant time (both sides hashed, `timingSafeEqual`) | `src/supervisor/config.ts` `tokenMatches`, `http.ts` | `http.test.ts` "no token, a wrong one, or another scheme"; `config.test.ts` |
| The token is made at each start, written only once the port is the supervisor's, read back only as 64 hex digits (a header can never be built from other text), removed only if still its own | `config.ts` `newToken`/`writeToken`/`readToken`/`removeToken`, `cli.ts` | `config.test.ts` |
| The token's directory lies outside every directory the box mounts into an agent's container (the cache and the locks, the memory, the ledger, `runs/`, `structures/`, from this checkout and the main one), links resolved; the supervisor refuses to start inside or around one | `config.ts` `agentDirs`, `realPath`, `dirRefused`, `cli.ts` | `config.test.ts` (each of them, one named by a variable, one through a link) |
| The token goes to the dashboard's container only, read-only | `compose.agent.yaml` | `box.test.ts` "the supervisor's token reaches the dashboard alone"; `docker compose config` (below) |
| No route takes a command, a path, an image, a compose file or a variable's name. A server's number is "1" to "9" written plainly; type FABRIC or VANILLA; difficulty one of four; replay and force booleans; a seed of 1 to 64 of `A-Za-z0-9_.+-`; a body with any other key is refused | `src/supervisor/settings.ts` `checkSettings`, `serverNumber`; `http.ts` `forceOf`, `emptyBody`, `linesOf` | `settings.test.ts` "every value outside its closed set", "a server's number"; `http.test.ts` (routes, bodies, queries) |
| The mods are compose.yaml's pinned list, never a request's text | `settings.ts` `composeMods`, `settingsEnv` | `settings.test.ts` (the list, a list that is not `slug:version` refused, the exact variables) |
| Docker is called with `execFile` and an array of arguments, never a shell | `src/server/dockerPool.ts` `systemDocker` | every test runs a `DockerRun` that records the arrays (`src/server/fakeDocker.ts`) |
| A body is at most 16 KiB (413), a write is `application/json` (415) | `http.ts` `readBody`; `supervisorProxy.ts` `readRawBody` | `http.test.ts`, `supervisorProxy.test.ts` |
| An error is one line; a line of a stack in its message is left out. The token, and a value of `.env` whose name ends in KEY, TOKEN, SECRET or PASSWORD and is four characters or longer, are hidden in an answer, a log line, an error and a lock's texts, before anything is cut. Other values are not hidden. A request's unknown keys are not repeated | `config.ts` `secretValues`, `redact`, `errorLine`; `supervisor.ts` `launch`, `logs`, `lockViewOf`; `http.ts`; `settings.ts` `checkSettings` | `config.test.ts`, `http.test.ts`, `review.test.ts` (5), `settings.test.ts` (review 5) |
| The container's environment holds `RCON_PASSWORD`: only TYPE, MODRINTH_PROJECTS, SEED and DIFFICULTY are kept of it | `dockerPool.ts` `settingVariables` | `settings.test.ts`, `supervisor.test.ts` (the state holds no secret) |
| Stop and remake are refused on a held lock, and on a lock's place that cannot be read, unless forced (409); the lock is read again after Docker's answers, right before the action. Left: a job that takes the lock in the moment between that look and `docker compose`, or during its `--wait` | `supervisor.ts` `refuseHeld`, `dockerPool.ts` `stopServer` | `supervisor.test.ts` "stop and remake are refused", `review.test.ts` (3, 4); `servers.test.ts` (the CLI's) |
| The memory check of `servers:up` holds for start and remake, counting a start or remake that was taken and does not run yet | `supervisor.ts` `refuseMemory` | `supervisor.test.ts` (start), `review.test.ts` (2: at once, one after the other, apply), `servers.test.ts` (CLI) |
| A log is 1 to 1,000 lines, each hidden, then cut at 1,000 characters | `supervisor.ts` `logs`, `http.ts` `linesOf` | `supervisor.test.ts`, `http.test.ts`, `review.test.ts` (5) |
| The control service checks a write as its own before it goes on: read-only (403), a foreign Origin (403), JSON (415). This binds the page's way; it does not bind a caller that has the token (docs/docker.md) | `server.ts` `toSupervisor` (`writeRefused`) | `supervisorProxy.test.ts` "a write is checked as the service's own" (the supervisor gets none of them) |
| Only the path (plain names), the log's `lines`, the body and its type go on; no header of the browser's (cookie, Origin, its own Authorization); the answer goes back as JSON without the supervisor's headers, the token cut out of it | `supervisorProxy.ts` `passToSupervisor` | `supervisorProxy.test.ts` (first two tests) |
| `SUPERVISOR_URL` is loopback http only: a setting can never send the token to another machine; without it, the address is the supervisor's own port (`SUPERVISOR_PORT`, default 8780, outside the dashboards' 8770 to 8779) | `supervisorProxy.ts` `supervisorLink` | `supervisorProxy.test.ts` "the supervisor's address is loopback http only", "review 6" |
| `/control/peers/<id>/supervisor/...` is refused (400), also as `self`, encoded and as `//supervisor`; `/control/supervisor` is taken only written so | `server.ts` `toPeer`, `firstSegment`, `toSupervisor` | `supervisorProxy.test.ts` "a path that is not plain names", "review 10" |
| The control service's listener never throws: a path it cannot read is 400, the Host is checked first | `server.ts` `route`, `serveStatic` | `hostilePaths.test.ts` |
| A lock file is read only up to 16 KiB; a directory or a large file in its place is unreadable, not an error | `src/server/lock.ts` `readHolder`; `supervisor.ts` `lockOf` | `review.test.ts` (4) |

Why the supervisor is not reached through `/control/peers/<id>/...`: it is one for the PC, so the
page's own service reaches the same supervisor with nothing lost, and the way through another
process would carry the token through a process that may be an agent's (in the box, one in a
container without the token). Refusing it is the simpler answer and closes that way.

## 3. Checked

- `npx tsc -p tsconfig.json --noEmit`: clean. `npm test`: 1,952 tests, 1,950 passed, 2 skipped,
  none failed (37 of them new: `src/server/servers.test.ts` 4, `src/supervisor/settings.test.ts` 7,
  `supervisor.test.ts` 7, `http.test.ts` 7, `config.test.ts` 4, `src/control/supervisorProxy.test.ts`
  7, `src/container/box.test.ts` 1 more). `npm run check` in `pipeline/ui`: 0 errors, 0 warnings;
  `npm run build`: built.
- `docker compose -f compose.agent.yaml --profile run config`: the dashboard has the agents' nine
  mounts and `/run/supervisor` read-only, with `SUPERVISOR_URL=http://127.0.0.1:8780` and
  `SUPERVISOR_TOKEN_FILE=/run/supervisor/token`; `agent` and `box` have neither; the box's
  `BOX_OUT_PORTS` is `8768 8780`.
- Against the real pool, reading only (eight servers up, seven of them held by the coordinator's runs
  at the time; server 9 a stopped container):
  - `npm run servers:status` before and after the change: the same lines (only the locks and the
    containers the coordinator had changed meanwhile differ). Without `.env` in the worktree, so no
    RCON was sent.
  - The supervisor (port 8781, its directory in a temporary place, `.env` of the main checkout):
    no token 401, another Host 421, an Origin 403, nothing on the PC's LAN address; `/state` with
    the nine servers, their locks, memory, CPU and the settings read from each container, no
    password in it; server 9's log and server 1's (1,000 lines asked, 103 there); 5,000 lines 422.
  - A control service of its own (8791, temporary memory and registry directories) with the page:
    the nine cards, the address opening server 9's settings, the difficulty of server 9 saved (in
    the temporary directory) and the card saying "Its next start applies: difficulty", the log
    panel, a write from another origin 403, text/plain 415, the peers' way 400. A second one with
    `CONTROL_READONLY=on`: the badge "read-only", every switch, field, Start and Stop disabled, a
    start through it 403. The supervisor stopped: 502 with the start line, and the page's
    `EmptyState` with `npm run supervisor` and Try again.
  - Afterwards: the three processes ended, the temporary directories removed, nothing written in
    the home directory, the box and server 9 as they were.
- One thing found on the way: the page's first look showed the part's tabs squeezed to a line in
  the page's scrolling column; the page's children no longer shrink.

## 4. Not checked

- **No server was started, configured or stopped live.** Every number 1 to 9 had a container (eight
  up, held or used by the coordinator's runs, and server 9 stopped), so none had "no container and
  no lock". The start, the settings change, the restart and the stop are checked in the unit tests
  with a Docker that records the calls, not against Docker. So it is not checked what itzg's image
  does with a changed type or mod list in an existing world (the plan's "Fabric to vanilla"), nor
  the time a start takes from the page.
- **Stop on a held server, live.** Not tried: the lock could have been freed between the look and
  the request, and the stop would then have stopped a server of the coordinator. The question on
  the page was not clicked either (`ask()` was checked in ui1).
- **The box.** Not restarted (runs are in it): its dashboard does not reach the supervisor until
  **the owner restarts the box once, when no run is in it** (`npm run box:down`, `npm run box:up`).
  Then to check: the box's Control page shows the pool; and whether an agent's container can read
  the token through `/proc/<pid>/root` of the dashboard's process (docs/docker.md assumes it can).
- The order of a log's lines when a server writes to stderr too: `docker logs` gives the two
  streams apart and they are put one after the other.
- On Windows, ending `npm run supervisor` from another program's shell does not reach the node
  process (it went on until it was stopped by its pid); Ctrl-C in its own terminal was not tried.
  Its token stays behind when it is killed; the control service then says the supervisor does not
  answer, as it should.

## 5. Outside this round's files

- The plan's table of stages and the README: to be brought up to date at the merge (stage 3 built).
- The shell, `app.css` and the kit needed no change.
- The CLI (`npm run servers:up`) does not read the supervisor's settings: a server it starts gets
  `.env`'s, and the page then says "restart to apply" if they differ. That keeps the CLI as it was;
  whether it should follow the page's settings is the owner's decision.
- Seen in the live state: the coordinator's server 2 runs with a mod list without versions
  (`fabric-api,fabric-language-kotlin,server-replay:3.3.1+1.21.11`), so some checkout's compose.yaml
  or `.env` differs from this one's pinned list.

## 6. After the review

Two reviews read 62a030d (the starting session's and an independent one) and found no way into
Docker; they found eleven points. Each was fixed with a test that fails without the fix: the new
tests were run against 62a030d in a worktree of their own, where the control service's test ended in
a crash, eight of the nine tests of `src/supervisor/review.test.ts` failed (the ninth adds a test
that was missing, apply's memory check), and the out-of-memory test failed.

| # | Found | Fixed | Test |
| --- | --- | --- | --- |
| 1 | `GET //` and `GET /static/%` threw in the control service's request listener and ended the process (an agent's and an eval run's too); the path was read before the Host was checked | The Host first; the URL read in a `try` (400); `serveStatic` decodes in a `try` (400); a path the routes cannot decode is 400; the listener catches what is left | `src/control/hostilePaths.test.ts` (requests written by hand; the service answers afterwards) |
| 2 | Two starts close together both passed the memory check | A start or remake under way counts | `review.test.ts` "2: a start taken but not yet running", "2: apply checks the memory" |
| 3 | `apply` read the lock once, before its Docker calls; `start` did not look again before compose | `apply` reads the lock again right before the remake; `start` looks at the containers again right before compose and leaves one that came up meanwhile. What remains: a job that takes the lock between that look and `docker compose`, or during its `--wait` (up to 900 s for a new world) | `review.test.ts` (3) |
| 4 | The lock directory is writable from every container: a directory in a lock's place broke `/state` and every stop; a huge file was read whole; a long job text could pass the proxy's 4 MiB | `readHolder` reads a lock only if it is a file of at most 16 KiB (else "unreadable", as a broken one was); the supervisor reads each lock in a `try` and shows it as `unreadable`, for which a stop or a restart needs force; a lock's job and directory are cut at 200 characters, their secrets hidden. docs/docker.md says that a lock can be deleted or forged from a container | `review.test.ts` (4) |
| 5 | A line was cut before its secret was hidden (log lines, failures, 500 errors); `checkSettings` repeated unknown keys, so a guess of a secret came back as "[hidden]"; a stack line inside an error's message came back | Hidden first, then cut (`errorLine`, `logs`); unknown keys are counted, not repeated; lines of a stack are left out | `review.test.ts` (5), `http.test.ts` "review 5", `settings.test.ts` "review 5", `config.test.ts` "review 5" |
| 6 | Without `SUPERVISOR_URL` the token went to 8771 whatever `SUPERVISOR_PORT` said; 8771 is in the dashboards' own range (8770 and the next nine) | The default address from `supervisorPort`; the default port is 8780 everywhere (config, compose.agent.yaml, box.ts, .env.example, docs, tests) | `supervisorProxy.test.ts` "review 6", `config.test.ts`, `box.test.ts` |
| 7 | `dirRefused` checked two of the directories the agents' containers get | Every directory compose.agent.yaml mounts into an agent's container, links resolved | `config.test.ts` "review 7" |
| 8 | The out-of-memory check matched the bare word anywhere: a player called `OutOfMemoryError` (offline mode, the game port open to the LAN) or a chat line marked a server for good | Only the JVM's own lines (`java.lang.OutOfMemoryError` at a line's start, after `Exception in thread` or `Caused by:`) and logged lines at ERROR, WARN or FATAL that name the class; chat and joins are INFO, and a name has no dots. The CLI uses the same function | `src/server/pool.test.ts` (the 4o2 log still, and seven lines that must not count) |
| 9 | Looks overlapped (the cache counted from a look's start, a look takes 3 to 4 s); the first look read each whole log (up to 256 MiB, nine at once); a failed read moved on and missed what was before it | A look under way is shared, a finished one reused for 1.5 s after its end; the log's last 20,000 lines since the last look, at most 32 MiB, three servers at once; a failed read is tried again from the same place. An error older than the last 20,000 lines at the first look is not found | `review.test.ts` (9) |
| 10 | `action in writes` was true for `constructor`; the peers' refusal and `//supervisor` cut the path two ways; the proxied answer had no `nosniff`; the "binds 127.0.0.1" test matched a constant; a 502 named the token file's path | `Object.hasOwn`; `/control/supervisor` taken only written so, the peers' refusal reads the first part that is not empty; `nosniff`; the test reads the listening address; the 502s name the variable, not the path | `http.test.ts` "review 10", `supervisorProxy.test.ts` "review 10" |
| 11 | The record and docs/docker.md said more than the code | Section 2 corrected row by row; docs/docker.md: what the token gives with `CONTROL_READONLY=on`, the way through a control service on the PC (`host.docker.internal`), the locks, what is and is not hidden | — |

The page shows an unreadable lock as such and sends a stop or a restart of that server with force
only after its question, as for a held one.

Not changed, on the review's word: how the token reaches the dashboard (the mount, the control
service adding it). Whether the secret moves into the browser is being asked of the owner.

Checked after the fixes: `npx tsc -p tsconfig.json --noEmit` clean; `npm test` 1,971 tests, 1,969 passed, 2 skipped, none failed; `docker compose -f compose.agent.yaml config`: the supervisor's directory in the dashboard alone, `BOX_OUT_PORTS` `8768 8780`; `npm run check`
in `pipeline/ui` 0 errors, 0 warnings; `npm run build` built. Nothing live: no supervisor was started
again, and no Docker action beyond the tests' recorded ones.
