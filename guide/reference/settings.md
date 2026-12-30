# Settings

Every setting is an environment variable. All but the few a start needs have a default in the
code, so `.env` holds only what you set. This page lists all of them by topic. `.env.example`, the
template of `.env`, has just the few lines a start needs; to change any other setting, add its line
to `.env`, as `NAME=value`.

## Where settings live

| Place | What it is for |
| --- | --- |
| `.env` in the repository | The normal place. Copy `.env.example`, put in your key, and add a line for each setting you change. Never committed. |
| The shell | A variable set in the shell wins over `.env`: `MC_SERVER=3 npm run up`. A key, token or password does not reach the agent in the box this way: the box takes those from `.env`. |
| A flag of a command | Wins over both, for the settings that have one (`--owner`, `--perception`, ...). |
| The dashboard's **Settings** | The spending limit, the prices, and the defaults of the next agent. `.env` wins where both set a value. |
| `pipeline/.env` | The models of the [build services](../building.md). |

To start, only one line matters: the key of your model provider (with a provider other than
OpenAI, `BRAIN_PROVIDER` too: see [Models and cost](../models-and-cost.md)). The project's own
Minecraft server needs one more, `MC_EULA=TRUE`; a singleplayer world opened to LAN does not.

"Default" below is the value when the line is absent or empty, but where a row says what an
empty line does, and for three settings of the building part that take an empty line as it is:
`WORLD_API_PORT` (any free port), `BUILD_STRUCTURES_DIR` (no folder, so no structure is read) and
`WORLD_API_BOT` (an observer with no name). Where an eval run has another
default than the agent of `npm run up`, the table says so.

## World, server and connection

The agent joins what answers at the game port: a singleplayer world opened to LAN there, or a
server. The settings of the project's own server are read only when that server is used.

| Variable | Default | Meaning |
| --- | --- | --- |
| `MC_EULA` | none | `TRUE` accepts the [Minecraft EULA](https://aka.ms/MinecraftEULA). The project's server does not start without it, and nothing sets it for you. A singleplayer world opened to LAN does not need it. |
| `MC_SERVER` | 1 | Which game port a command looks at, by the number of a server of the local pool (1 to 16): 1 is port 25565, 2 is 25566. Sets the console's port of that pool server too. |
| `MC_HOST` | `127.0.0.1` | The address of the world or server. |
| `MC_PORT` | by `MC_SERVER` | The game port, for a server that is not of the pool. Set in `.env`, it gives way to `MC_SERVER`; set in the shell, it wins. |
| `MC_USERNAME` | `Toby` | The bot's name (`--bot` wins). |
| `MC_VERSION` | `1.21.11` | The game version the bot speaks; `auto` takes the one the world or server reports. |
| `MC_SERVER_VERSION` | `1.21.11` | The version of the project's server. |
| `MC_SERVER_TYPE` | `FABRIC` | `FABRIC` (with the ServerReplay mod) or `VANILLA`. |
| `MC_SEED` | random | The seed of a new world of the project's server. |
| `MC_DIFFICULTY` | `easy` | The server's difficulty. `peaceful` has no hostile mobs. |
| `MC_MAX_PLAYERS` | 8 | Players the project's server takes. Read when its container is made. |
| `RCON_PASSWORD` | none | The password of the console of the project's server, which answers on this machine only. That server needs it; the example file sets a local value. |
| `RCON_PORT` | by `MC_SERVER` | The console's port, for a server that is not of the pool. Set in `.env`, it gives way to `MC_SERVER`; set in the shell, it wins. |
| `MC_LOCK_DIR` | `~/.cache/voxelborne/locks` | Where the per-server locks are kept. |

## Model

See [Models and cost](../models-and-cost.md).

| Variable | Default | Meaning |
| --- | --- | --- |
| `BRAIN_PROVIDER` | `openai` | `openai`, `anthropic`, `gemini`, `openrouter`, `compatible`, or the name of an entry in `llm-providers.json`. |
| `OPENAI_API_KEY` | none | The key for `openai`. |
| `ANTHROPIC_API_KEY` | none | The key for `anthropic`. |
| `GEMINI_API_KEY` | none | The key for `gemini`. |
| `OPENROUTER_API_KEY` | none | The key for `openrouter`. |
| `BRAIN_BASE_URL` | none | For `compatible`: the server's address. |
| `BRAIN_API_KEY` | none | For `compatible`: the key, when the server asks for one. |
| `BRAIN_MODEL` | the provider's default | The model. Required for `openrouter` and `compatible`. |
| `BRAIN_REASONING_EFFORT` | the model's default | `none`, `low`, `medium`, `high`, `xhigh` or `max`. With `anthropic`, `low` is the least. |
| `BRAIN_PROVIDERS_FILE` | `llm-providers.json` | The file that describes providers of your own. |
| `BRAIN_ROUTER` | `model` | How a new task's optional tools are chosen, whether it is of a kind the agent has special knowledge and skills for (the ender dragon, the wither, an iron golem, a warden or an ancient city), and which knowledge packs fit a plan step: by short model calls (`model`), or by the words of the task (`rules`). |
| `BRAIN_ROUTER_MODEL` | the playing model | The model of that call and of the chat lines' voice. A small one is enough. |
| `BRAIN_ROUTER_REASONING_EFFORT` | none sent | Its effort. Read only with `BRAIN_ROUTER_MODEL` set; without it the router's calls are the playing model's, at `BRAIN_REASONING_EFFORT`. |
| `BRAIN_PLANNER_MODEL` | the playing model | The model that decides whether a task is split among sub-agents. |
| `BRAIN_PLANNER_REASONING_EFFORT` | the playing model's while the planner is the playing model, else none sent | Its effort. |
| `BRAIN_COMPACT_AT_TOKENS` | 100000 | A conversation is summarised once a call's input reaches this size. 0 turns that off. |

## The agent

| Variable | Default | Meaning |
| --- | --- | --- |
| `AGENT_RUNTIME` | `docker` | Where the agent runs: `docker` (its container) or `node` (a process on your PC). See [Safety](../safety.md). |
| `MC_PERCEPTION` | `open` | What the agent perceives: `open` (everything in the loaded chunks) or `vanilla` (only what a player sees and hears). Options follow a colon: `open:radius=48,walls=off`, `vanilla:hearing=off`. |
| `MC_COSMETICS` | `on` | Looking around and wandering while idle: `on`, `looks` (no wandering) or `off`. |
| `BRAIN_MEMORY_DIR` | `memory/` (eval: a new temporary directory each run) | The agent's memory, one directory per world. |
| `BRAIN_IDLE_SHELTER` | `on` | While waiting for a task, the agent digs in for the night. |
| `BRAIN_STUCK` | `body` (eval: `watch`) | The stuck check: `body`, `on`, `watch` or `off`. It never ends a task. |

## Chat and owners

See [Tasks and chat](../tasks-and-chat.md).

| Variable | Default | Meaning |
| --- | --- | --- |
| `BRAIN_OWNERS` | every player (eval: none) | Players who may give tasks and orders, separated by commas or spaces. |
| `BRAIN_LISTEN` | `auto` (eval: always `addressed`) | Which of an owner's chat lines the agent reads: `auto`, `owners` or `addressed`. |
| `BRAIN_CHAT` | `on` (eval: `off`) | The agent says in public chat what it is doing. |
| `BRAIN_PERSONALITY` | `on` (eval: `off`) | Every agent has a profile and writes in its voice. |
| `BRAIN_PROFILES_DIR` | `profiles/` | Another directory of profiles. |
| `BRAIN_PLAYER_HITS` | `on` (eval: always `off`) | A player's hit is struck back once; repeated hits make that player a foe for five minutes. |

## Teams and sub-agents

See [Teams and sub-agents](../teams.md).

| Variable | Default | Meaning |
| --- | --- | --- |
| `BRAIN_MULTIAGENT` | `on` (eval: `off`) | An agent may start sub-agents for parts of its task. |
| `BRAIN_MAX_AGENTS` | 5 (eval: 4) | Agents in the game at once, 2 to 16. |
| `BRAIN_MAX_DEPTH` | 2 | How deep sub-agents of sub-agents go, 1 to 5. |
| `BRAIN_MAX_SPAWNS_PER_TASK` | 4 | Sub-agents one task may start, 1 to 20. |
| `BRAIN_AGENT_NAMES` | the shipped profiles' names but `MrBob` and `Toby` (eval: none) | The names sub-agents get, in order. Set and empty: none, and sub-agents are named `<root>_s<n>`. |
| `BRAIN_AGENTS_PER_PROCESS` | 4 | Agents one process of a team holds. |
| `BRAIN_MAX_PROCESSES` | by team size and CPU cores | Processes of one team. 1 keeps a team in one process. |
| `BRAIN_TEAM` | none | Names of teammates that run in another process. |
| `BRAIN_JOIN` | `spawn` | Where an eval puts a sub-agent: `spawn`, or `parent` (beside its starter, by command: a build aid). |

## Building

See [Building](../building.md).

| Variable | Default | Meaning |
| --- | --- | --- |
| `BRAIN_BUILD` | `off` (eval: `auto`) | The switch of the building part: `off`, `auto` or `on`. |
| `MC_VANILLA` | `strict` | `build-assist` allows the build aids below, inside building tasks only. |
| `BUILD_MATERIALS` | survival blocks | `any` lets the agent's own designs use blocks a survival player does not come by. |
| `BUILD_STRUCTURES_DIR` | `structures/` | The directory of schematic files the agent can build by name. |
| `BUILD_SETTLEMENT_PLOTS` | no ceiling | The most buildings one settlement plan may ask for. |
| `BUILD_SET_STATE` | `on` | Build aid: a placed block is set to its exact state by command. |
| `BUILD_PLACE` | `vanilla` | Build aid: `remote` places blocks from afar by command. |
| `BUILD_PLACE_RADIUS` | 40 | The reach of `remote`, 8 to 64 blocks. |
| `BUILD_SUPPLY` | `chests` | Build aid: `given` gives materials that no chest holds. |
| `BUILD_RCON_PORT` | none | For several agent processes with build aids on one server: the port of their shared console relay. |
| `BRAIN_TOWN_MANAGERS` | 2 | Site managers of a town that build at once, 1 to 16. |
| `BRAIN_TOWN_MANAGER_NAMES` | `<first>_m<n>` | Their names, in order. |
| `PIPELINE_PLANNER_URL` | set by `npm run up` | The settlement planner's address. |
| `PIPELINE_V1_URL` | set by `npm run up` | The design service's address. |
| `AGENT_WORLD_API_PORT` | set by `npm run up` | The port on which the agent's bot serves the world to the planner, for a settlement made on the planner's own page. A settlement the agent asks for needs no port. |
| `WORLD_API_PORT` | 8767 | The port of `npm run world-api`. |
| `WORLD_API_BOT` | `PlannerEye` | The name of its observer bot. |
| `PIPELINE_DIR` | this checkout's `pipeline/` when it has its Python environment, else the main checkout's | The build pipeline's folder, with its Python environment and its `.env`. |
| `PIPELINE_PYTHON` | the Python of that folder's `.venv` | The Python the build pipeline runs with. |
| `PIPELINE_BASE_PYTHON` | the first Python 3.12 or newer found | The Python `npm run pipeline:setup` makes that environment from. |

## Dashboard and supervisor

See [Dashboard](../dashboard.md).

| Variable | Default | Meaning |
| --- | --- | --- |
| `CONTROL_PORT` | 8770 | The dashboard's port of a process on your PC; when it is in use, the next free one up to 8779 is taken, then any free one. An eval run takes any free port. `off`: no dashboard. The container's dashboard has `BOX_CONTROL_PORT`. |
| `CONTROL_READONLY` | `off` | `on`: the dashboard only shows; no settings, limit or tasks from it. |
| `CONTROL_REGISTRY_DIR` | `~/.cache/voxelborne/control` | Where the processes with a dashboard list themselves. |
| `MC_CLIENT_JAR` | the launcher's own place | The Minecraft client's jar, for the item icons and the font of the overlay's chat lines. |
| `SUPERVISOR_PORT` | 8780 | The supervisor's port. |
| `SUPERVISOR_DIR` | `~/.cache/voxelborne-supervisor` | The supervisor's own files. |
| `SUPERVISOR_DASHBOARD_URL` | the container's dashboard | The dashboard whose data the supervisor's page shows. |

## The container

| Variable | Default | Meaning |
| --- | --- | --- |
| `BOX_CONTROL_PORT` | 8770 | The port of the container's dashboard. |
| `BOX_CACHE_DIR` | `~/.cache/voxelborne` | The directory of locks and run statistics that the container shares with the PC. |
| `BOX_UPSTREAM_HOST` | `host.docker.internal` | Where the container finds the Minecraft servers: this PC. |
| `BOX_OUT_PORTS` | `8768 8766` | Further ports of the PC the container reaches: the build services'. |
| `BOX_WORLD_API_PORT` | 18770 | The port on which the planner reaches the agent's bot in the container, for a settlement made on the planner's own page. |

## Evals

See [Evals and replays](../evals.md).

| Variable | Default | Meaning |
| --- | --- | --- |
| `EVAL_BOT_USERNAME` | `EvalBot` | The bot's name in an eval run. |
| `EVAL_KEEP_WORLDS` | 10 | How many whole runs' worlds are kept beside their traces; `all` keeps every one. |
| `EVAL_WORLD_SEED` | a new seed each run | The seed of a whole run's world, to play one world again. |
| `EVAL_SPAWN_CHECK` | off | `on`: a whole run whose spawn lies mostly in ice, snowy mountains, desert, jungle or badlands gets a new world first. |
| `EVAL_MAX_SECONDS` | the scenario's budget | A tighter time limit for a run. |
| `EVAL_RECORD` | off | `players`: a whole run's server records its bots, one file a run. |
| `EVAL_CHECK` | off | `1`: runs leave no record in the statistics, as with `--check`. |
| `EVAL_LEDGER_DIR` | `BRAIN_MEMORY_DIR` | Where eval runs record their model calls for the **Usage** view. |
| `RUN_STATS_FILE` | `~/.cache/voxelborne/run-stats.jsonl` | The file of the run statistics; `off` keeps none. |
| `OVERLAY_BROWSER` | an installed Chrome, Chromium or Edge | The browser that draws the overlay for `npm run overlay`. |
| `OVERLAY_FFMPEG` | `ffmpeg` on the PATH | The ffmpeg it uses. |

## Runs in the cloud

See [Runs in the cloud](../cloud.md).

| Variable | Default | Meaning |
| --- | --- | --- |
| `CLOUD_PROJECT` | the project `gcloud` is set to | The Google Cloud project. |
| `CLOUD_ZONE` | the zone `gcloud` is set to, else `europe-west4-a` | The machines' zone. |
| `CLOUD_BUCKET` | `<project>-runs` | The bucket for the runs' data. |
| `CLOUD_SERVICE_ACCOUNT` | `run-vm@<project>.iam.gserviceaccount.com` | The machines' service account. |
| `CLOUD_TAG` | `run-vm` | The machines' network tag: the firewall rule for SSH names it. |
| `CLOUD_MACHINE` | `e2-custom-4-8192` | The machine type: 4 cores and 8 GB hold one server and one agent. |
| `CLOUD_DISK_GB` | 20 | A machine's disk. |
| `CLOUD_HOURS` | 5 | A run's time limit in hours. |
| `CLOUD_KEY_FILE` | `~/.config/voxelborne/run.env` | The key file on your PC that is copied to each machine. |
