# Commands

Every command of the project, by what it is for. All are run in the repository's directory.
Arguments for a command come after `--`: `npm run agent -- --list`.

## Start and stop

| Command | What it does |
| --- | --- |
| `npm run up` | Starts the agent in its container, with the dashboard, in what answers at the game port: your singleplayer world opened to LAN, or a server. With nothing there and `MC_EULA=TRUE`, it starts the project's own server first. With [building](../building.md) on, the build services too. Ctrl-C stops the agent. |
| `npm run up -- -- --goal "<task>"` | The same with a first task. What follows the second `--` goes to the agent. |
| `npm run up -- --server 2` | At port 25566 instead of 25565: a world opened to LAN there, or pool server 2. Server *n* is port 25565 + *n* - 1 up to 9, then 25600 + *n*. |
| `npm run up -- --no-agent` | The dashboard (and the build services) with no agent. |
| `npm run up -- --mode admin` | The planner's [admin mode](../building.md#admin-mode). |
| `npm run box:down` | Stops the agent's container and its dashboard. Refused while a run is in it; `-- --force` stops the runs first. |
| `npm run server:down` | Stops the project's own Minecraft server, when one runs. Its world stays on disk. |

## The agent and its queue

The queue's commands work whether an agent runs or not. `npm run agent -- --help` prints the full
list of options.

| Command | What it does |
| --- | --- |
| `npm run agent -- --add "<task>"` | Adds a task to the queue. `--urgent` puts it first; `--team` gives it to whichever agent of a team is free; `--bot <name>` names the agent. |
| `npm run agent -- --list` | Every task with its state, and a team's board. |
| `npm run agent -- --cancel <n>` | Takes a task off by its number or id in `--list`. A running one is stopped. |

Options of the agent itself, given after the second `--` of `npm run up`:

| Option | Meaning |
| --- | --- |
| `--goal "<task>"` | A task to do now. |
| `--bot <name>` | The bot's name. Repeat it for a [team](../teams.md). |
| `--owner <player>` | A player who may give tasks and orders. Repeat it for several. |
| `--listen auto\|owners\|addressed` | Which chat lines the agent reads. See [Tasks and chat](../tasks-and-chat.md#what-it-hears). |
| `--resume` | Also puts tasks back in the queue that a limit or an error stopped. |
| `--until-empty` | Ends when the queue is empty instead of waiting. |
| `--no-shelter` | While waiting, does not dig in for the night. |
| `--perception open\|vanilla` | What the agent perceives. See [How it works](../how-it-works.md#only-what-a-player-can-do). |
| `--max-agents <n>` | Agents in the game at once, sub-agents included. |
| `--director` | A fresh conversation for each milestone instead of one per task. |

`npm run agent` itself starts an agent as a process on your PC and is refused unless
`AGENT_RUNTIME=node` is set. See [Safety](../safety.md#running-without-the-container).

## Servers

These are for the project's own servers. A singleplayer world opened to LAN needs none of them.

| Command | What it does |
| --- | --- |
| `npm run server:up` | Starts the project's Minecraft server (pool server 1). `npm run up` does this itself when nothing answers at the game port. |
| `npm run server:down` | Stops it. |
| `npm run server:logs` | Follows its log. |
| `npm run servers:up -- 4` | Starts pool servers 1 to 4 (at most 16). |
| `npm run servers:status` | Which pool servers are up. |
| `npm run servers:down` | Stops pool servers 2 and up; `-- --all` stops server 1 too. |

## The container

| Command | What it does |
| --- | --- |
| `npm run box:up` | Builds the image and starts the container with its dashboard. `npm run up` does this itself. |
| `npm run box:down` | Stops it. Refused while a run is in it; `-- --force` stops the runs first. |
| `npm run box:ps` | Its containers and their state. |
| `npm run box:logs` | The last lines of its log and of the dashboard's. |
| `npm run box -- <command>` | Runs a command of the project inside the container, for example `npm run box -- npm run eval -- ...`. |

## The dashboard

| Command | What it does |
| --- | --- |
| `npm run supervisor` | The dashboard with the [Control page](../dashboard.md#the-control-page-and-the-supervisor) at `http://127.0.0.1:8780/`. |
| `npm run supervisor:pair` | A new pairing link for a browser; `-- --list` shows the paired ones. |
| `npm run hub` | The supervisor, which also brings the container up. |
| `npm run control` | The dashboard alone, as a process on the PC. |

## Evals and runs

| Command | What it does |
| --- | --- |
| `npm run eval -- --list` | Lists the scenarios and agents. |
| `npm run eval -- -s <scenario> -a <agent>` | One [eval run](../evals.md) on a server of its own. `-n` runs, `-p` side by side, `--check` for a run that is not counted. |
| `npm run arena -- <level or drill>` | A run in the fortress arena. |
| `npm run arena:lives -- <run directory>` | An arena run again, life by life: how each life ended, the hits, the flights. `--json` for the same as JSON. |
| `npm run stats -- list` | The runs on record. Also `backfill`, `remove <id>`, `where`. |
| `npm run stats -- export --set <id>` | Writes runs into a series of the [Benchmarks](../benchmarks/data.md#adding-runs) pages. Nothing is published by it. |
| `npm run overlay -- <video> --trace <trace> --replay <recording>` | Lays the agent's overlay over a video exported from ReplayMod. |
| `npm run cloud -- <command>` | [Runs in the cloud](../cloud.md): `setup`, `image`, `run`, `status`, `start`, `again`, `more`, `fetch`, `sweep`, `delete`, `ssh`. |

## Building

| Command | What it does |
| --- | --- |
| `npm run pipeline:setup` | Sets up the Python environment of the build services, once. |
| `npm run admin -- --server 1` | The planner's admin mode alone, without the rest of `npm run up`. |
| `npm run world-api` | An observer bot that serves the world to the planner, alone. |

## Development

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks the types. |
| `npm test` | The unit tests. No server needed. |
| `npm run test:body` | The server tests, on a test server made for the run. |
| `npm run test:file -- <file>` | One or more server test files, the same way. |
| `npm run test:shards` | The server tests spread over several test servers. |
| `npm run test:servers` | The test servers that exist; `-- clear` removes the ones no job holds. |

The guide's own website is built in the directory `guide`: `npm ci`, then `npm run dev` for a
local preview or `npm run build`.
