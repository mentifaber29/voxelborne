# Round ag1: the Agents tab lists agents, and Launch starts agents beside agents

On main after `0a1a105e`, in the shared checkout (other sessions' rounds seat1, wall3 and mount1 worked in `AGENTS.md`,
`src/body` and `src/supervisor` at the same time; only ag1's files and hunks are in its commit). No model was asked and no
container started: the supervisor was checked by unit tests and by its own server and page over a recorded Docker.

## 1. The cases

- The dashboard's Agents tab (and the Overview's "Processes by server") listed `npm run control · this page` on every
  page of the box: the box's dashboard container (`voxelborne-box-dashboard-1`, `npm run control`), which serves the page
  and keeps the settings and the budget but has no agent and no server. Chosen, it showed "No agents: the settings and the
  budget are here", and nothing could be done with it there.
- Launch on the Control page (the supervisor, 127.0.0.1:8780) refused an agent on a server where an agent plays: "in use
  by npm run agent (Toby): one run per server". A further agent could be started from the page only where none played,
  though `npm run agent -- --beside` (ct3) seats one beside an agent process.

## 2. The owner's word (2026-12-11)

The Agents tab is for agents, not for every process: the dashboard's own process comes out. More agents are to be started
from the page where agents play already, as where none does; and where the Control page can start them, it stays there
(no start on the Agents tab).

## 3. The change

- **The lists** (`pipeline/ui/src/agents/processes.ts`): `listed` (any process but kind `control`) and `listedProcesses`;
  `byServer` leaves the dashboard's own process out unless asked for `all`. Agents (overview and picker) and the Overview
  page (its cards and its count of processes) list agents' and evals' processes only; Usage (`all`: its spending is the
  ledger's) and the Settings page's picker (`all`: whose settings file) keep it. An address or a remembered choice of the
  dashboard's process opens the overview, saying it is the dashboard's own. The empty state says "No agent runs" and points
  to Launch.
- **Launch beside an agent** (`src/supervisor/runs.ts` `refuseServer`, `besideOf`, `preview`, `start`): an agent's run (kind
  `agent`) on a server whose lock an agent process holds (`isAgentJob`: `npm run agent (...)`, not this supervisor's own
  step) starts with `--beside` (ct3's seat: no lock of its own while that one runs, the lock taken when it ends). A running
  container there is in the way only when it is no agent's (`agentContainer`: the supervisor's own agent runs, another's by
  its command: `src/brain/cli.ts` or `npm run agent`). Refused as before: an eval or arena run on a server an agent holds,
  an agent on a server an eval holds or where an eval's container plays, a start while another starts there. Refused anew:
  a bot of a name that plays there already (the lock's names and the containers' bots, case ignored: a second player of the
  name would end the first one's connection) and "Record this run" beside (a recording's start takes the server's lock).
  The review (`preview`) shows the arguments with `--beside`, the started run's command too.
- **The form** (`pipeline/ui/src/supervisor/LaunchForm.svelte`, `runText.ts`): the server's option says "one more agent
  beside npm run agent (Toby)"; a note under it says what beside means; the review's Starts line and the launch question
  say beside; the duplicate name and the recording are said before Launch. The server field's help and the card's note
  name the case.

## 4. Tests and checks

- `src/supervisor/runsBesideAg1.test.ts` (6): the names of an agent's lock; a start beside an agent with `--beside` in the
  container's command and the listed run's command; beside `npm run up`'s agent container (another's, its command an
  agent's); a free server as before; the review with and without; refused: beside an eval, an eval beside an agent, a name
  twice, a recording beside, an eval's container on the server.
- The supervisor's 35 test files: 297 of 302; the three that fail are the Windows paths that fail on macOS before this
  round too (`stop and remake ...`, `the guard and taskkill ...`, `the state: up, partly, down ...`).
- `npm run typecheck`, `svelte-check` (0 errors) and `vite build` of the dashboard.
- In the browser: the dashboard's dev server against the box's running dashboard (8770): Agents and Overview without the
  dashboard's process ("No agent runs", 0 processes), Settings' picker with it, an old address of it to the overview with its
  note. The supervisor's own HTTP server and page over a recorded Docker (server 1 held by `npm run agent (Toby)` of the
  box with its container, server 2 by an eval, server 3 free; a scratch script, not committed): server 1 offered as "one
  more agent beside", server 2 refused, "toby" refused as a name twice, the review's arguments and both command lines with
  `--beside`, the question "Launch Ada on server 1, beside the agent there?", and the started run listed on Running beside
  Toby's with `--beside` in its command.

## 5. In the game (the owner's go of 2026-12-11)

A second supervisor of the round's code beside the owner's (`SUPERVISOR_PORT=8781`, `SUPERVISOR_DIR` in the session's
scratchpad: its own id and pairing; the owner's supervisor on 8780 untouched), the browser paired with it. Pool server 3
(port 25567, the tests' seed, its world of 2026-12-04; no world of the owner's at that port in `worlds.json`, so no open
task was carried) started from its Servers tab. Then from Launch, with the box's image built from the checkout:

- Leo on server 3, no goal: joined; the server's lock `npm run agent (Leo)` on `voxelborne-box`.
- Emma, the form offering "Server 3 — one more agent beside npm run agent (Leo)", goal "Collect 3 logs.": the review's
  arguments and the question with `--beside`; joined ("runs beside npm run agent (Leo)"), the lock still
  Leo's; the task finished in 40 s (6 birch logs, 3 model calls in all).
- Leo stopped from Running: left the game; Emma held the lock 4 s later. Emma stopped: left the game, the lock file
  gone.

Seen beside it, not this round's: Leo heard Emma's status line as an owner's ("Emma (owner): need a few logs, back in a
sec"): with no owner named every player is one, and an agent of another process that nobody named is a player (section
14 of AGENTS.md); Leo, waiting, said nothing to it. Agents started beside each other from Launch meet this every time.
Leo's container ended with exit code 137 and Emma's with 1, both after "Stopping..." and in order (each left the game and
freed its lock).

## 6. Open points

- Agents beside each other hear each other's lines as players' (above): nothing tells an agent the names of those that
  sit beside it or that it sits beside.
- A second agent in the box takes the next free dashboard port (8771 and on) and shares the one published world API port
  (section 14 of AGENTS.md).
- A preset's run goes through the same `start`, so a preset's agent on a server an agent holds starts beside it too: not
  tried.
