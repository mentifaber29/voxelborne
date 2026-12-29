# Voxelborne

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

An autonomous LLM agent for Minecraft. A freshly spawned bot gets a task in plain words, up to
"Kill the ender dragon", and works through it with no human input: it plans, writes small
programs against a library of game actions, sees what happened and decides the next step.
Built in TypeScript on [Mineflayer](https://github.com/PrismarineJS/mineflayer) for Minecraft
Java Edition 1.21.11.

**NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.**

> **Alpha, a hobby project.** Things break and change without notice. A whole run from an empty
> inventory, with no human input, has killed the ender dragon at least 40 times so far (as of
> 17 December 2026), but often not at the first try: most runs still end at their first death.
> The single stages pass on their own.
>
> **It runs code that an LLM writes, and every model call costs money.** Run it in the Docker
> container it starts in by default, and use a model key with a spending limit. See
> [Safety](guide/safety.md).

## What it does

- Plays survival from nothing: wood, stone, iron and diamond tools, food, armour, a Nether portal
  cast with buckets, blaze rods, ender pearls, the stronghold, the End and the dragon fight.
- Plays as a player does: no operator or cheat command. Reach, line of sight and, if you choose,
  what it can perceive are those of a survival player.
- Reacts on its own to danger (mobs, lava, falls, drowning) with reflexes that take over between
  the model's decisions.
- Keeps a plan with checkable steps, a queue of tasks, and a memory of places and lessons per
  world.
- Talks with players in the game's chat and takes tasks from its owners. Teams of agents,
  sub-agents and building (houses, settlements, towns) exist and are experimental.
- Works with OpenAI, Anthropic, Google, OpenRouter or a local OpenAI-compatible server.
- Comes with an eval harness of about 130 scenarios and a dashboard with a live view, replays and
  run statistics.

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
