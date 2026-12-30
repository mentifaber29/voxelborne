# Voxelborne

**An autonomous, LLM-powered AI agent for Minecraft. Give it any task in plain words: it plays,
gathers, builds, teams up, and beats the game from nothing.**

[![Java Edition 1.21.11](https://img.shields.io/badge/Java_Edition-1.21.11-3c8527)](guide/getting-started.md)
[![TypeScript](https://img.shields.io/badge/TypeScript-Mineflayer-3178c6)](https://github.com/PrismarineJS/mineflayer)
[![Models](https://img.shields.io/badge/LLM-OpenAI_%7C_Anthropic_%7C_Gemini_%7C_OpenRouter_%7C_local-8957e5)](guide/models-and-cost.md)
[![MIT license](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

<table>
<tr>
<td width="62%" align="center">
<a href="https://youtu.be/Fsrps9R0d_k"><img src="https://i.ytimg.com/vi/Fsrps9R0d_k/maxresdefault.jpg" width="400" alt="Watch the whole run on YouTube"></a>
<br>
<a href="https://youtu.be/Fsrps9R0d_k"><b>▶ Watch the whole run on YouTube</b></a>
<br>
From an empty inventory to the ender dragon in 2h 42m 58s, with no human input.
</td>
<td width="38%">

https://github.com/user-attachments/assets/cf78e84a-5ade-4706-9ebc-80987b3b1e30

</td>
</tr>
</table>

You say what you want, in the game's chat or on the command line. Voxelborne plans the way itself,
writes small JavaScript programs while it plays, reads what happened and decides the next step,
with no human input. There is no fixed list of tasks: whatever a survival player can do, you can
ask for.

**NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**

## What you can ask for

| | For example |
| --- | --- |
| **Beat the game** | "Kill the ender dragon." |
| **Get and make things** | "Get a diamond pickaxe." · "Put 16 iron ingots into the chest next to me." |
| **Build** | "Build a small stone house with a chimney here." · "Build a village of five houses and a well, with a road between them." |
| **Work as a team** | "Use three agents: get 64 iron ingots into the chest at spawn." |
| **Play along** | "Follow me." · "Give me 16 cobblestone." · "Get on the horse." · "What are you doing?" |

## What it does

- **Beats the game from an empty inventory.** At least 54 ender dragon kills so far (as of
  30 December 2026), one of them [on video](https://youtu.be/Fsrps9R0d_k): a random seed, 2h 42m 58s.
  In the newest measurement 12 of 24 whole runs finished the game, played by four Claude models with
  eight hours a run. Every run is in the [Benchmarks](guide/benchmarks/index.md).
- **Plays by a player's rules.** No operator, no cheat commands. Reach and line of sight are
  enforced. The whole runs were played without X-ray: the agent knew only what it saw and heard. For
  your own tasks that is a setting, `MC_PERCEPTION=vanilla`; by default it also finds blocks behind
  walls.
- **Splits work among agents.** It starts sub-agents as further players in the world, each with a
  part of the task and a plan of its own. Several agents can also play as a team with a shared
  board of tasks.
- **Builds block by block.** From a schematic file, or designed by a model for the place: a house, a
  settlement with roads and a wall, a town in districts. Code checks the result against the plan.
- **Talks with you.** It takes tasks, answers questions and reports in the game's chat, in your
  language, and every agent has a personality of its own.
- **Looks after itself.** About eighty reflexes for mobs, lava, falls and drowning take over between
  the model's decisions.
- **Keeps track.** A plan with steps that code checks, a queue of tasks, and a memory of places and
  lessons for each world.
- **Runs on the model you choose.** OpenAI, Anthropic, Gemini, OpenRouter, or a local
  OpenAI-compatible server.
- **Shows and measures it all.** A live dashboard with costs, a spending limit and replays, and about
  140 repeatable eval scenarios.

> **Alpha, a hobby project.** Things break and change without notice, and not every task succeeds.
> Teams and building are newer and less tested than a single agent; building is off until you
> [switch it on](guide/building.md).
>
> **It runs code that an LLM writes, and every model call costs money.** Run it in the Docker
> container it starts in by default, and use a model key with a spending limit. See
> [Safety](guide/safety.md).

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer, Docker (Docker Desktop on Windows and macOS),
a model API key, and Minecraft Java Edition 1.21.11 with a singleplayer world for the agent to
play in.

**With a coding agent.** Clone the repository, open the folder in your coding agent and write:

```text
Make it work
```

The agent follows the [setup skill](.agents/skills/setup/SKILL.md) of this repository. It first
only looks at what your machine has and tells you what is missing. Then it goes one step at a
time, each with its command and only after your yes, and at the end it starts the agent in your
world. Entering your model key and opening your world stay yours. If your agent does not find
the skill by itself, write `Read .agents/skills/setup/SKILL.md and follow it.`

**By hand.**

```bash
npm install
cp .env.example .env
```

In `.env` set your key, `OPENAI_API_KEY` by default. Then open a singleplayer world in Minecraft
1.21.11, press Esc, choose **Open to LAN**, type `25565` into **Port Number** and start the LAN
world. The agent plays in that world for real, so take one you do not mind, best a new one made
in 1.21.11. Then:

```bash
npm run up
```

This finds your world at the port and starts the agent's container and its dashboard at
<http://127.0.0.1:8770/>. The agent joins as `Toby` and waits. Tell it in chat what to do, or give
it a task with the start:

```bash
npm run up -- -- --goal "Get a diamond pickaxe."
```

Ctrl-C stops the agent. [Getting started](guide/getting-started.md) has every step in detail.

**On a server instead.** With no game at hand, or for a world of the agent's own, `npm run up` can
start a local Minecraft server in Docker: set `MC_EULA=TRUE` in `.env` too (this accepts the
[Minecraft EULA](https://aka.ms/MinecraftEULA)) and run it with no world open. See
[Worlds and servers](guide/worlds-and-servers.md).

## Documentation

The guide is in [`guide/`](guide/README.md):

| | |
| --- | --- |
| **Start** | [Getting started](guide/getting-started.md) · [How it works](guide/how-it-works.md) |
| **Use** | [Tasks and chat](guide/tasks-and-chat.md) · [Models and cost](guide/models-and-cost.md) · [Dashboard](guide/dashboard.md) · [Worlds and servers](guide/worlds-and-servers.md) · [Safety](guide/safety.md) |
| **Advanced** | [Teams and sub-agents](guide/teams.md) · [Building](guide/building.md) · [Evals and replays](guide/evals.md) · [Runs in the cloud](guide/cloud.md) |
| **Benchmarks** | [Results](guide/benchmarks/index.md) · [Whole survival runs](guide/benchmarks/whole-runs.md) · [Model comparison](guide/benchmarks/models.md) · [How it is measured](guide/benchmarks/method.md) |
| **Reference** | [Commands](guide/reference/commands.md) · [Settings](guide/reference/settings.md) · [Files and ports](guide/reference/files-and-ports.md) · [Troubleshooting](guide/troubleshooting.md) |
| **Contribute** | [Extending](guide/extending.md) · [AGENTS.md](AGENTS.md), the map of the code |

## How it works

```text
   task in words
        |
      brain     the LLM loop: plans, calls tools, reads results
        |
      body      runs the model's programs in a sandbox; game actions, reflexes
        |
  Mineflayer bot  <-->  Minecraft: your world opened to LAN, or a server
```

The brain (`src/brain`) is the conversation with the model: its main tool runs a JavaScript
program, others keep the plan, the memory and the chat. The body (`src/body`) runs that program
against the `mc` library (`mc.goTo`, `mc.mine`, `mc.craft`, ...), enforces what a player can do,
and holds the reflexes. A plan step with a check, and an eval run's success, are checked by code
on the world, never taken from the model's word.

## Development

```bash
npm run typecheck
npm test              # unit tests, no server needed
npm run test:body     # server tests, on a Minecraft server made for the run (Docker)
```

[AGENTS.md](AGENTS.md) describes the architecture, the conventions and how to add things.
The directory `pipeline/` holds the optional building pipeline (Python) and has its own
[README](pipeline/README.md).

## License and trademarks

[MIT](LICENSE), copyright (c) 2026 mentifaber29. A few files write parts of two MIT-licensed
packages again; their notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Voxelborne is an independent hobby project made and maintained by mentifaber29, who alone is
responsible for it. Questions and reports go to the issue tracker of this repository.

Minecraft is a trademark of Mojang Synergies AB. This project is not an official Minecraft
product and is not approved by or associated with Mojang or Microsoft. It contains no game
files, textures or sounds: you need your own copy of the game, and the server software, where
you use the project's own server, is downloaded on your machine once you accept its EULA: the
game's server from Mojang and, by default, the Fabric loader and the ServerReplay mod with its two
libraries (the mods from Modrinth).
