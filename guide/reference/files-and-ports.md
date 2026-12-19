# Files and ports

Where the project keeps its data on your machine, and which ports it uses.

## In the repository's directory

None of these is committed.

| Path | Content |
| --- | --- |
| `.env` | Your settings and the model key. |
| `llm-providers.json` | Model providers of your own, when you have any. It holds no key. |
| `server-data/` | The world of the project's own Minecraft server, when you use it. Pool server *n* has `server-data-<n>/`. Your singleplayer world is not here: it stays in the game's own saves. |
| `memory/` | The agent's memory. See below. |
| `runs/` | Traces. An agent writes `runs/<time>_agent_<bot>.jsonl`, one for each bot and sub-agent, an eval run a directory `runs/<time>_<scenario>_<agent>/`. |
| `structures/` | Schematic files (`.schem`) the agent can build by name. |
| `pipeline/.env`, `pipeline/.venv/` | The settings and the Python environment of the build services. |

To start over completely, stop everything and delete `memory/`, and `server-data/` if you used
the project's own server. Keep `memory/settings.json` and `memory/budget.json` if you want to
keep the dashboard's settings and the count of what was spent.

## The agent's memory

`memory/` has one directory for each world, named after the world's seed in hashed form, and a
few files that belong to no world.

| Path | Content |
| --- | --- |
| `memory/settings.json` | The dashboard's settings: limits, prices, agent defaults. |
| `memory/budget.json` | The record of what was spent. |
| `memory/helpers.json` | Helper functions the agents saved. They go with the agent into every world. |
| `memory/worlds.json` | The worlds seen, and each server's last one. |
| `memory/world-<id>/places.json` | Named places, shared by the world's agents. |
| `memory/world-<id>/containers.json` | What the agents saw in chests. |
| `memory/world-<id>/sites.json` | Where buildings stand or are planned, so that no agent gathers blocks there. |
| `memory/world-<id>/builds/<bot>/` | The plan of each building the bot built itself, so that it can take it down later. |
| `memory/world-<id>/board.json` | A team's shared tasks. |
| `memory/world-<id>/queue.<bot>.json` | A bot's queue of tasks. |
| `memory/world-<id>/plans.<bot>/` | One plan file for each task. |
| `memory/world-<id>/journal.<bot>.json` | The tasks a bot has ended, with their outcomes. |
| `memory/world-<id>/agents/<bot>/knowledge.md` | What the bot learned, written by itself. You may edit it. |
| `memory/world-<id>/agents/<bot>/profile.md` | Who the bot is, written by you. See [Personality](../tasks-and-chat.md#personality). |

## In your home directory

| Path | Content |
| --- | --- |
| `~/.cache/voxelborne/` | The servers' locks, the run statistics (`run-stats.jsonl`), the list of running dashboards. |
| `~/.cache/voxelborne-supervisor/` | The supervisor's files: the servers' settings, the paired browsers. |
| `~/.config/voxelborne/run.env` | The key file for [runs in the cloud](../cloud.md). |

## Shipped with the project

| Path | Content |
| --- | --- |
| `profiles/` | The personalities the project ships, one file for each name, and `_default.md`. |
| `packs/` | Knowledge packs: facts and helper programs the agent reads on demand. |
| `.env.example` | The template of `.env`: the few lines a start needs. [Settings](./settings.md) lists every setting. |
| `llm-providers.example.json` | The format of providers of your own. |

## Ports

Only the game ports are open to your local network. Everything else answers on this machine
alone (`127.0.0.1`).

| Port | Service |
| --- | --- |
| 25565 | The game port: where the agent looks for your singleplayer world opened to LAN, and the port of the project's own server (pool server 1). Pool server *n*, 2 to 9: 25565 + *n* - 1. |
| 25575 | The console (RCON) of pool server 1. Pool server *n*, 2 to 9: 25575 + *n* - 1. |
| 25610 to 25616 | The game ports of pool servers 10 to 16 (25600 + *n*). |
| 25710 to 25716 | Their consoles (25700 + *n*). |
| 25801 to 25812 | The game ports of the test servers that evals and tests make for themselves. |
| 25901 to 25912 | Their consoles. |
| 8770 | The dashboard: the container's (`BOX_CONTROL_PORT`), or that of a process on your PC. A second process on your PC takes the next free port, up to 8779, then any free one; an eval run takes any free port. |
| 8780 | The supervisor. |
| 8766, 8768 | The build services: the design service and the planner. |
| 8767 | The world service of `npm run world-api`. |
| 18770 | The world service of the agent's bot in the container, for a settlement made on the planner's own page. |
| 5273 | The local preview of this guide's website. |
