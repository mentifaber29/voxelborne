# Plan: the dashboard redesigned, and a Control page that starts servers and agents

Status (2026-11-26): **all seven stages are built** and on the working branch
([docs/phases/ui1.md](../phases/ui1.md), [docs/phases/ui2.md](../phases/ui2.md),
[docs/phases/ctl1.md](../phases/ctl1.md), [ctl1b.md](../phases/ctl1b.md),
[ctl1c.md](../phases/ctl1c.md), [ctl1d.md](../phases/ctl1d.md), [ctl2.md](../phases/ctl2.md),
[ctl3.md](../phases/ctl3.md), [ctl4.md](../phases/ctl4.md), [ctl5.md](../phases/ctl5.md)). **The
dashboard's address is now the supervisor's: `http://127.0.0.1:8780/`** (`npm run supervisor`, or
`npm run hub`, which also brings the box up); the
box's own page at 8770 still shows the agents, without Control. Stages 3 to 7 were each read
here and by an independent review before their merge (eight reviews in all): no way to pass a
command, a path or a variable to Docker or to a run's arguments, no way found to read a browser's
key or to run a page that is not the build's under the supervisor's address; every point the
reviews found was fixed first. **Live since 2026-11-26: pool server 9 was started and stopped
from the page, and both worked** (see [the first live test](#the-first-live-test-2026-11-26)); what
it found, a start that makes the container again without the card saying so, is built (ctl1d).
**Not done live yet: a restart or a settings change of a server, an agent or an eval launched from
the page, a preset started, the difficulty set over RCON, and of stage 6 a recorded run and the
team's board (its reset and a recording from the card ran on server 9), and all of stage 7 (the box
started or stopped from the page, `npm run hub`, a check, a service, the setup, the backfill).** Those
are tested against a recorded Docker, a recorded RCON and a starter that starts nothing (the
container's mechanics with throwaway containers that only waited; the guard that ends a program
with the supervisor by hand on Windows). **What is left is the owner's:** the live tries and the
way of this branch onto the line; the recordings from the bots' view are planned for the main
session ([replay-bot-view.md](replay-bot-view.md)).

Two things a launch depends on that the page says but cannot decide: the supervisor builds and runs
the code of the checkout it was started in (and needs that checkout's `.env`), and a run is refused
on a server whose lock is held, also by a run the coordinator started.

What the owner wants (translated): the dashboard looks old and small although it is Svelte and
TypeScript; it should be modern in the way of OpenClaw's control UI (larger, with proper cards and
buttons), and it should be the one place where servers and agents are put together with all their
settings and started, so that no command has to be run but the one that starts the page: start a
server, Fabric on or off, ServerReplay with or without, two agents as a team with sub-agents. Every
view that exists stays.

## The owner's decisions (2026-11-25)

| Question | Decision |
| --- | --- |
| How the page reaches Docker | A supervisor process on the PC. No container gets the Docker socket ([docs/docker.md](../docker.md) stays true). |
| From where the page is reached | This PC only (127.0.0.1), no login. |
| Who may act on the supervisor | A browser that a person at the PC paired: a one-time code from the supervisor's terminal, then a key the browser keeps (decided after stage 3's first review; "The supervisor's secret" below). |
| Who serves the page | The supervisor on the PC, the whole dashboard at `http://127.0.0.1:8780/`; the box is a source of data only (decided after the second review). |
| The page's language | English, as it is. |
| The agents' limits | Unchanged: `BRAIN_MAX_AGENTS` 2 to 10 for a process (roots and sub-agents together), `MAX_PLAYERS` 8 on a server, no limit per agent. The page shows these limits; the agent's code is not changed for it. |

## What was wrong with the page (before stage 1)

- A body of 13 px, and 97 of 112 font sizes at 10 to 12 px; no scale for type, space or radius.
- Two header bars one above the other, and side columns of a fixed 260 and 330 px on any screen.
- All settings (agents, budget, prices, build presets) in the 330 px column.
- The planner wrote its selection over the whole hash, so a reload could open another view.
- Nothing in `src/control/` starts or stops a process or a container: the page changes settings,
  the budget and tasks, and nothing else.

## 1. The page's structure

A sidebar names the pages; each page has one header.

| Page | What it holds | Stage |
| --- | --- | --- |
| Overview (new) | servers, running runs and agents, the budget, a quick start from presets | 2 |
| Control (new) | Servers, Launch, Running, Presets, Activity | 3 to 6 |
| Agents | as now, the list on the left and the detail over the full width; all six tabs stay | 1 (shell), 2 |
| Run statistics | the Runs tab of before, its content unchanged | 1 (shell), 2 |
| Usage | unchanged in content | 1 (shell), 2 |
| Build pipeline | the planner with map, 3D and program; wider, foldable side columns | 1 (shell), 2 |
| Settings (new) | a page of its own: agent defaults, budget, prices, build presets, providers (only whether a key is set) | 2 |

Addresses name what is on screen (`#/agents/<process>/<agent>/<tab>`, `#/build?settlement=…&plan=…`);
the addresses of before lead to the same views. The overlay page (`/overlay`) is not touched: it is
drawn over a video.

## 2. The look

- Tokens in `pipeline/ui/src/app.css`: colours, a type scale (body 15 px), space in steps of four,
  radii, one control height. Built in stage 1.
- A small kit of the page's own components (`pipeline/ui/src/ui/`), no CSS framework and no icon
  package. Built in stage 1; shown at `#/kit`.
- Dark, as now. A light theme is possible with the tokens and not part of this plan (the charts,
  the map and the overlay would each need a look).

## 3. The Control page

- **Servers**: the pool's nine places as cards with state, ports, the lock's holder, memory, CPU and
  tick. Start, stop, logs, configure (Fabric or vanilla, ServerReplay installed or not, seed,
  difficulty), reset the world. Settings per server; today they hold for the whole pool (one
  `compose.yaml`, one `.env`).
- **Launch**: the server, the kind (agent or team, eval scenario, arena), the bots, the goal, the
  model, sub-agents, behaviour (perception, chat lines, vanilla mode, build tools). Before the
  start the page shows the command that does the same.
- **Running**: everything that runs, with open, logs and stop. What the supervisor did not start (a
  run of the coordinator) is shown and never stopped without an explicit force.
- **Presets**: saved compositions of servers and runs, started with one click.
- **Activity**: what was done from the page, and what it printed.

## 4. Behind it

- **The supervisor**: `src/supervisor/`, a process on the PC, on 127.0.0.1 only. It uses the code of
  `src/server/servers.ts` and `src/container/box.ts` and starts runs as detached containers of the
  box. Its state is the containers themselves (labels), so that a restart of it loses nothing.
- **How the page reaches it**: the supervisor serves the page itself (the build of `pipeline/ui`), so
  the page's requests to it stay under its own address (`/control/supervisor/...`). The agents' data
  (`/control/...`) and the planner's (`/api/...`) it passes on from the box's dashboard and from the
  planner through a filter: only JSON, an event stream, a trace or a schematic as downloads and a
  PNG come back, with fixed headers. The supervisor takes fixed actions with checked values, never a
  command line, and only from a paired browser. (As first planned and built, a control service
  passed the page's requests on with a token; "The supervisor's secret" says why that went.)
- **One command**: `npm run hub` starts the supervisor, which brings the box and its dashboard up
  when they are down (built, ctl5); as a Windows autostart, none: nothing is registered with Windows.
- **One description of every option**: a schema (type, bounds, default, the flag or the variable)
  that the form and the supervisor's check both read, so that a new flag is written once.
- **Tests**: every composition must give exactly the command the README documents; a smoke run on a
  free pool server.

## 5. Every command, and where it goes

| Command | In the page |
| --- | --- |
| `servers:up/down/status`, `server:logs` | Control, Servers |
| `agent` with every flag | Control, Launch |
| `agent --add/--list/--cancel` | the Queue card (exists); new: the team's board |
| `eval`, `arena`, `arena:lives` | Control, Launch |
| `box:up/down/ps/logs` | the supervisor does it; a card for the box in Overview (built, ctl5) |
| `admin`, `world-api`, `pipeline:setup`, and `up`'s `/v1` and planner | Control, Services (built, ctl5); `npm run up` itself is no button (it starts a second dashboard and an agent outside the box), `admin`'s `--settle` and `--area` are not offered |
| `stats` | Settings, Maintenance: the store and its backfill (built, ctl5) |
| `test:body`, `test:shards` | Control, Checks (built, ctl5) |
| `dev`, `start` (the POC of before) | not planned |

## 6. Stages

| # | What | State |
| --- | --- | --- |
| 1 | Tokens, the kit, the sidebar, the addresses; no view's function changed | built (ui1) |
| 2 | The views moved over: Overview, Agents, Settings, Usage, Run statistics, Build pipeline | built (ui2) |
| 3 | The supervisor and the Servers page | built (ctl1, ctl1b, ctl1c, ctl1d); server 9 started and stopped live; no live restart yet |
| 4 | Launch for an agent or a team, Running, logs, stop | built (ctl2); no agent launched live yet |
| 5 | Eval and arena, presets, activity | built (ctl3); nothing started live yet; `--parallel` left out |
| 6 | ServerReplay's recording, world reset, the team's board | built (ctl4); the reset and a recording from the card tried live on server 9; a recorded run and the board not yet |
| 7 | The box, one command, the server tests, the pipeline's services, maintenance | built (ctl5); nothing of it tried live yet; no autostart, as planned |

Stages 1 and 2 (the page) and stage 3 (the supervisor) do not need each other.

### Where the stages are kept

The owner (2026-11-25): nothing of this goes into `rework/phase-4` until he says so. The working
branch is `claude/ui-redesign-composition-a59675`: each stage is built on a branch of its own cut
from it and merged into it after a review, the parts that touch security read twice.

So that stages 2 and 3 can be built at the same time, the three new pages have their place in the
menu and an address already (`#/overview`, `#/control`, `#/settings`), each a file of its own with
nothing in it yet, and the two stages write different files:

| Stage | Writes | Leaves alone |
| --- | --- | --- |
| 2, the views | `pipeline/ui/src/` but for `supervisor/`; `pipeline/ui/vite.config.ts`; `src/control/route.ts` with its test; `pipeline/AGENTS.md` | everything else under `src/`, `compose*.yaml`, `docker/`, `package.json` |
| 3, the supervisor | `src/supervisor/` (new), `src/server/`, `src/container/`, `src/control/` but for `route.ts`, `compose.agent.yaml`, `docker/`, `.env.example`, `package.json`, `docs/docker.md`, `pipeline/ui/src/supervisor/` | the rest of `pipeline/ui/` (the shell, `app.css`, the kit) |

Each stage writes its own record (`docs/phases/ui2.md`, `docs/phases/ctl1.md`); this plan's table
and the README are brought up to date at the merge.

## The supervisor's secret (decided by the owner, 2026-11-25; built)

Decided in two steps, each after a review, and built (ctl1b, ctl1c):

1. **The secret is the browser's**: a one-time pairing code from the supervisor's terminal (or
   `npm run supervisor:pair`), a key the browser keeps and sends, only its hash on the PC, nothing of
   it in any container or control service.
2. **The page that holds the key is the PC's**: the supervisor serves the whole dashboard at its own
   address (`http://127.0.0.1:8780/`) and passes the agents' data on from the box's dashboard through
   a filter; the control service passes nothing to the supervisor, and the box has nothing of it.
   The second review showed why step 1 alone was not enough: whoever listens on the box's
   127.0.0.1:8770 is the origin a browser paired there trusts, a program that got out of the sandbox
   can become that listener (one user, one process list, one network), and the dashboard passed a
   process's answer on unchanged, so a page with a script could be put under its address. A port on
   the PC cannot be taken from a container.

What a program that got out of the sandbox can still do: answer wrong data (the page shows what it
is sent), spend a pairing code's five tries through `host.docker.internal` (a new code is one
command), and read what the dashboard shows anyway. What it cannot: act on the supervisor, or put a
page or a script under the supervisor's address. A code is typed only at the supervisor's own
address; the page and the commands say so.

What follows is the reasoning of before step 1, kept for the record.

Section 4 says the supervisor asks for a token "that only the dashboard's container is given". Stage
3 built that, and its review (2026-11-25) showed that it does not keep a program out that got out of
the sandbox in an agent's container:

- The agents' containers share the box's network. Such a program calls the dashboard on
  127.0.0.1:8770 as the browser does, and the dashboard adds the token. A write to the control
  service is checked by what a browser sends (the Origin, JSON), which a program simply leaves out.
- The containers share the box's process list and its user, so the token is most likely readable
  through `/proc/<pid>/root` of the dashboard's process; with it the supervisor is reached even when
  the dashboard is read-only.
- Under Docker Desktop a container reaches the PC's own loopback services through
  `host.docker.internal`, so a control service on the PC is no safer a place for the token.

What such a program gains is bounded: start, stop, remake and configure the pool's nine servers with
values from closed sets; no command, no path, no other container, no world deleted. It can already
reach the servers' RCON (its password is in the `.env` its container reads). From stage 4 on the same
way would start runs, which spend the model's budget.

The way that closes it: the secret is the browser's, not the dashboard's. The supervisor shows a
pairing link at its start; the page keeps the key in the browser and sends it with every request to
the supervisor; the control service passes it on and holds nothing, and no container has it. One
click at the first use of a browser, which is a light login where the owner had chosen none.

## Limits, and what is not checked yet

- **The owner's example does not fit in full.** At most 10 agents in a process and 8 players on a
  server: two bots get up to 6 sub-agents at once between them, not 5 each. Sub-agents are started
  by the model while it works (`plan_split`); there is no limit per agent.
- **A team is one run.** Several bots run in one process (`--bot` repeated). A second agent process
  on the same server is refused by the server's lock.
- **ServerReplay.** The switch decides whether the mod is installed (the container is made again,
  the world stays). Since stage 6 the page records a chunk area of a server and a run can be
  recorded ("Record this run"): an area around the run's start, not the bot, so a bot that walks
  away leaves the picture. Recording the bot itself needs the mod's config written in the server's
  data directory and is not built (the owner's question, below). No download and no deletion of
  recordings from the page.
- **Fabric to vanilla.** Whether mod files stay in the data directory after the switch is not
  checked.
- **Live so far: one server started and stopped from the page** (server 9, below). A restart, a
  settings change, a refused start and a forced stop are tested against a recorded Docker only.
- **The box needs no restart**: since ctl1c it has nothing of the supervisor. A dashboard on the PC
  (`npm run control`) and the box's list different processes (two registries); the supervisor shows
  the one named by `SUPERVISOR_DASHBOARD_URL`, the box's by default.

## Stage 6 (ctl4): what is there, and what is the owner's

Built and merged (2026-11-26); the record is [docs/phases/ctl4.md](../phases/ctl4.md), its section 8
what the review found and what was done.

- **Recordings** (Servers, a card's Recordings): a chunk area of a server recorded and stopped from
  the page, the files listed with their sizes and the disk's free space, the mod's own status on a
  click ("Ask the server"). A run started from the page can be recorded; the supervisor stops that
  recording once the run has ended and the server's lock is free, also after it was started again
  itself (what it records is kept in `recordings.json` in its directory). Every RCON command only
  while the supervisor holds the server's lock; nothing asks a server on a timer.
- **Reset world** (a card's button): the server stopped, `world` moved to `world.prev`, the
  `world.prev` before it deleted last, the server started with a new world from the seed. The page
  asks first and names what is deleted; the request is tied to what the question named.
- **The team's board** (Agents, for a process that runs a team): the tasks with their state and who
  holds each, what waits, and a task posted or cancelled as `npm run agent -- --add --team` and
  `--cancel` do.

Tried live on server 9 (2026-11-26, ctl4.md section 9): **the reset worked** (the question, the
move, the deletion of the `world.prev` before, the new world, the lock, the activity), and **a
recording's start, status and stop from the page work** (the mod's answers as read from its source;
no lock taken by an open panel; the file on the disk half a second after "Stop and save"; saved by
the mod when the server is stopped while it records). The stop was refused at first: the supervisor
had two sources for the RCON password, one of them empty in a worktree; fixed, then tried again.
Still to try: a recorded run and its end, and a team run with the board.

The two questions stage 6 left are answered by the owner (2026-11-26) and planned in
[replay-bot-view.md](replay-bot-view.md), **for the main session, not built here**:

- **His bot runs are recorded from the bots' view, never a fixed area.** Planned: a server's setting
  that makes the mod record every player who joins, written into the mod's config while the server
  is down (at the reset before a run); no RCON, nothing to stop. "Record this run" as an area then
  goes from Launch; the card's chunk areas stay.
- **A run's start against the supervisor's short locks** (the status click, the difficulty's step):
  `npm run eval` and `npm run agent` wait a moment for a lock of the supervisor's instead of ending;
  the coordinator's `lockrun.ts` waits already.

## Stage 7 (ctl5): what is there, and what is the owner's

Built and merged (2026-11-26); the record is [docs/phases/ctl5.md](../phases/ctl5.md), its section 8
what the review found and what was done.

- **The box from the page**: its state, Start as `npm run box:up` (only on what is known: a Docker
  that did not answer starts nothing, a box that runs gets only its dashboard, another checkout's
  box is not started into), Stop as `box:down` (refused while a run or a lock of the box is there;
  forced only for the runs and locks its question named, looked at again before `compose down`), its
  log. A card in the Overview.
- **`npm run hub`**: the supervisor's start, which then brings the box up when it is down.
- **Programs of the checkout, started by the supervisor**: the two server tests (Control, Checks),
  the pipeline's `/v1` service, the planner, the world API, the admin mode and `pipeline:setup`
  (Control, Services), the statistics' backfill (Settings, Maintenance). A closed list of eight in
  `src/supervisor/programs.ts`, each started through a guard (`programGuard.cjs`) that ends the
  program's whole tree when the supervisor is gone, however it ended; arguments from closed sets
  only; one of each at a time; the output bounded, with the secrets hidden, shown on a click.

Nothing of it was tried live; ctl5.md's section 6 lists what to try first and in which order.

The owner's answers (2026-11-26), built and merged (ctl5.md, section 9):

- **The world API runs beside an agent's run, without the lock.** It only reads, and the planner
  needs it where the agents build. It starts on a server whose lock is free or an agent's run's
  (`npm run agent ...`), and is refused for any other holder (an eval, a job of the coordinator's, a
  check, a reset); while it observes a server the page starts no eval or arena run there. A run the
  coordinator starts by himself cannot know of the observer: the cards say that one is there.
- **The admin mode opens its placement window with its start**, in the same click and with no
  question of its own: starting it by hand is the check (60 minutes unless 10 minutes or "shut" is
  chosen). When the time is over the mode is started again; no arm or disarm later from the page.
- **A box that another checkout started is not stopped from here**, as it is not started from here:
  both are refused and name the checkout.

## The first live test (2026-11-26)

One test was approved: start and stop pool server 9 from the page, by a supervisor of the test's own
(port 8781, a temporary directory, the box's dashboard read only). Its record, with the times and
everything it found, is [docs/phases/ctl1d.md](../phases/ctl1d.md), section 1.

- **The first try ended before the first click**, as its brief said it must: a start would have
  made server 9's container again (`VIEW_DISTANCE` 10 on the container, 12 in `compose.yaml` since
  969162a), and the card had not said so. The owner then said: yes, with view distance 12.
- **The second try: Start, Stop and Start again from the card all worked.** The card, the Logs
  panel, the Overview and the Activity agreed with Docker; the world was loaded each time, never
  made new; the stop asked first and offered no "anyway". Up in 37 s by Docker, the card about 8 s
  later. No RCON was sent. Server 9 was left a stopped container, now with view distance 12.
- **Built from it (ctl1d): the card says when a start makes the container again**, and what that
  changes: compose's own hash of today's compose.yaml, .env and the wanted settings against the one
  on the container. Seen against the real pool, reading only. Read by an independent reviewer
  before its commit; fourteen points fixed first (among them: compose.yaml is read again when it
  changes, a preset's plan says the remake too). Found on the way and fixed: with two tabs of the
  page open, the one without a key took the other's new pairing away.

Decided by the owner and changed (ctl1d, section 6): **the same directory written another way is
this checkout's.** A stopped container that the coordinator made was started as it was, with no
setting applied, because Docker writes its world's directory with forward slashes and this checkout
with backslashes. The pool's rule (`planStart`, which `npm run servers:up` shares) now goes by the
directory, and compose gets it as the container has it, so that nothing is remade for the writing
alone. Not tried live.

Left as they are, for the owner to decide:

- **The memory check counts against Docker's total, not what is free.** Eight servers ran, which is
  the owner's limit for this PC, and the page let the ninth start (2.8 GiB a server plus 1.5 GiB
  fits ten into 31 GiB; about 3.6 GB were free before, 2.6 GB with server 9 up). The limit of eight
  is in no code.
- **A container made by the page names the supervisor's checkout** in compose's labels (server 9's:
  this worktree). compose goes by the project's name, so the main checkout still finds it.
- Small ones on the page: the pairing link's "paired already" text after a first pairing, "paired"
  shown for two seconds after the unpairing, the card "up" 7 to 8 s after Docker.
