# Voxelborne

Voxelborne is an autonomous agent for Minecraft (Java Edition 1.21.11). A large language model
plays the game through a [Mineflayer](https://github.com/PrismarineJS/mineflayer) bot: it gets a
task in plain words, up to "Kill the ender dragon", and works on it with no human input. It plans,
writes short programs against a library of game actions, reads what happened and decides the next
step.

**NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**

> [!WARNING]
> **It runs code that a language model writes, and every model call costs money.** Run it in the
> Docker container it starts in by default, use a model key made for it with a spending limit, and
> read [Safety](./safety.md) before other people can join the world it plays in.

## What it can do

- **Play survival from nothing**: wood, stone, iron and diamond tools, food, armour, a Nether
  portal, blaze rods, ender pearls, the stronghold, the End and the dragon fight.
- **Play as a player does**: no operator or cheat command. Reach, line of sight and, if you
  choose, what it perceives are those of a survival player.
- **React to danger on its own**: reflexes for mobs, lava, falls and drowning take over between
  the model's decisions.
- **Keep track**: a plan with steps that code checks, a queue of tasks, and a memory of places and
  lessons for each world.
- **Talk in the game's chat**: it takes tasks from its owners, answers questions and comes when
  called.
- **Work with the model you choose**: OpenAI, Anthropic, Google, OpenRouter, or a server of your
  own that speaks one of their formats.
- **Show what it does**: a dashboard with a live view, costs, replays and run statistics, and an
  eval harness of about 140 scenarios.

Teams of agents, sub-agents and building (houses, settlements, towns) exist and are experimental.

## Where it stands

Voxelborne is an alpha and a hobby project. Things break and change without notice.

- Each stage of the game passes as its own scenario of the eval harness.
- Whole runs from an empty inventory, with no human input, have killed the ender dragon at least
  54 times so far (as of 30 December 2026). In the newest measurement 12 of 24 whole runs finished
  the game, played by four Claude models with eight hours a run. The
  [Benchmarks](./benchmarks/index.md) have every run.
- All of these runs were made on the project's own servers. Playing in a singleplayer world of
  yours, which is now the usual way to start, is new (December 2026) and was tried with single
  agents on short tasks.

## What you need

- [Node.js](https://nodejs.org) 22 or newer
- Docker (Docker Desktop on Windows and macOS)
- An API key for a model, or a model server of your own
- Minecraft Java Edition 1.21.11: the agent plays in a singleplayer world of yours that you open
  to LAN. Without the game it can play on a local server that the project starts instead.

[Getting started](./getting-started.md) takes you from there to a running agent, by hand or
[with your coding agent](./getting-started.md#with-a-coding-agent) in one sentence.

## Contents

**Start**

- [Getting started](./getting-started.md): install, open your world, start, give the first
  task, stop
- [How it works](./how-it-works.md): the model, its programs, the plan, the reflexes

**Use**

- [Tasks and chat](./tasks-and-chat.md): giving tasks, the queue, talking to the agent in the game
- [Models and cost](./models-and-cost.md): providers, models, local servers, the budget
- [Dashboard](./dashboard.md): what each view shows
- [Worlds and servers](./worlds-and-servers.md): your singleplayer world, the project's own
  server, new worlds, several servers
- [Safety](./safety.md): what protects your machine and what does not

**Advanced**

- [Teams and sub-agents](./teams.md): several agents on one task
- [Building](./building.md): houses, settlements and towns
- [Evals and replays](./evals.md): scenarios, results, statistics, recordings
- [Runs in the cloud](./cloud.md): many whole runs at once, a VM for each

**Benchmarks**

- [Benchmarks](./benchmarks/index.md): what the agent has been measured to do
- [Whole survival runs](./benchmarks/whole-runs.md): from an empty inventory to the dragon
- [Search for a fast run](./benchmarks/fast-runs.md): the runs that had three hours to finish the game
- [Model comparison](./benchmarks/models.md): the same task with different models
- [How it is measured](./benchmarks/method.md): conditions, what counts, time and cost
- [Data and evidence](./benchmarks/data.md): downloads, the format, how runs are added

**Reference**

- [Commands](./reference/commands.md): every command and its options
- [Settings](./reference/settings.md): every setting of `.env`
- [Files and ports](./reference/files-and-ports.md): what lies where
- [Troubleshooting](./troubleshooting.md): what the refusals mean, known limits

**Contribute**

- [Extending](./extending.md): knowledge packs, profiles, model providers, and the way into the code
