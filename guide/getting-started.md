# Getting started

From a fresh checkout to an agent that works on its first task, in a singleplayer world of yours.
Most of the time goes into the first build of the agent's container, which takes a few minutes.

## With a coding agent

If you work with a coding agent, clone the repository, open the folder in the agent and write:

```text
Make it work
```

The agent follows the setup skill that comes with the repository, in the file
`.agents/skills/setup/SKILL.md`. It first only looks: which of the things below your machine has
and which are missing. It tells you, and then goes one step at a time, each with the command it
would run and only after your yes. At the end it starts the agent, as [Start](#start) does.

Four things stay yours, whatever you tell it:

- **The model key.** You make it and put it into `.env`. The agent never asks for it and does not
  open `.env` once a key may be in it.
- **Your world.** You choose it and open it to LAN in the game yourself. The agent tells you the
  steps.
- **The Minecraft EULA**, if you let the agent play on the project's own server and not in a
  world of yours: accepting it is yours.
- **Installs that ask for administrator rights**, Docker Desktop above all.

An agent that reads `AGENTS.md`, or the skills in `.agents/skills/`, finds the skill by itself. To
any other, write: `Read .agents/skills/setup/SKILL.md and follow it.`

The rest of this page is the same way by hand.

## Before you start

You need:

- **[Node.js](https://nodejs.org) 22 or newer.**
- **Docker**, running. On Windows and macOS that is Docker Desktop. It runs the agent's
  container; the game stays outside it.
- **A model API key.** OpenAI is the default; [Models and cost](./models-and-cost.md) has the
  others. Make a key for this project alone and set a spending limit on it at the provider.
- **Minecraft Java Edition, version 1.21.11**, and a singleplayer world for the agent to play in.
  It has to be this version exactly, and it is not the newest one: the launcher keeps several
  versions side by side, so set up 1.21.11 there beside the one you play.

> [!NOTE]
> The agent joins your world as a second player and plays there for real: it mines, builds,
> fights and dies, and what it changes stays changed. Give it a world you do not mind, or make a
> new one for it. For a world you care about, make a backup first: in the game's world list,
> **Edit**, then **Make Backup**.
>
> If you play a newer version of Minecraft, make a new world in 1.21.11 for the agent. Loading
> one of your worlds there would be a downgrade, and the game itself warns that this can corrupt
> the world.
>
> No game at hand, or the agent should have a world of its own that runs without your game? Then
> let it play [on a server instead](#on-a-server-instead).

## Install

```bash
npm install
cp .env.example .env
```

On Windows, `copy .env.example .env` does the same as the second line.

Open `.env` and set one line:

```ini
OPENAI_API_KEY=<your key>
```

The file explains its few other lines, and you can leave them as they are. Every other setting has a
default and is listed under [Settings](./reference/settings.md).

## Open your world

The agent finds your world at a network port of your PC, so the world has to be open there:

1. Start Minecraft **1.21.11** and open your singleplayer world.
2. Press Esc and choose **Open to LAN**.
3. Type `25565` into **Port Number**. With the field left empty, the game picks a port at random
   and the agent does not find the world.
4. Under **Settings for Other Players**, set **Game Mode** to Survival and **Allow Cheats** to
   off. The agent is a survival player and uses no operator or cheat command.
5. Choose **Start LAN World**. The chat says "Local game hosted on port [25565]".

Stay in the world: it is open for as long as you play it.

If the chat names another port, the field was left empty. The port cannot be changed while the
world is open: leave the world with **Save and Quit to Title**, open it again and do the steps
once more, with the port typed in.

## Start

```bash
npm run up
```

This one command does the rest, in this order:

1. **It looks for your world** at port 25565 and uses it as it is.
2. **The agent's container** ("the box") is built and started, with the dashboard.
3. **The agent** starts in that container. It joins your world as `Toby` and waits for a task.

The first start builds the agent's image. That takes a few minutes; later starts take seconds.
The command's last lines name the dashboard's address and say that the agent is starting. The
agent's own lines follow. A dashboard at another port among them is the agent's own, inside its
container, and does not answer in your browser: the dashboard is <http://127.0.0.1:8770/>. Some
red lines of a default start are notes, not failures: "Building is off", which the start says and
the agent says again, and "No budget is set".

If the command stops with a red message instead, the message says what is missing. One of them
says that no Minecraft server answers at the port: then the world is not open to LAN yet, or it
is open at another port. When the last line is `[up] stopping: agent ended (1)` (or another
number), the agent or the build of its container failed, and the cause stands above it: the
agent's own line, or Docker's, before npm's `npm error` lines.
[Troubleshooting](./troubleshooting.md) lists them all.

## Give it a task

`Toby` is now a player in your world. Write in chat what it should do:

```text
Craft a wooden pickaxe.
```

The agent says that it took the task, says in a few words what it is doing as it goes, and reports
when it is done. You can ask it where it is or what it is doing, and tell it to come to you. While
you are the only other player, it hears every line; [Tasks and chat](./tasks-and-chat.md) has the
rest.

A task can also come with the start:

```bash
npm run up -- -- --goal "Craft a wooden pickaxe."
```

What follows the second `--` goes to the agent.

## Watch it

- **In the game**: stand next to it. It plays as a player does, so what you see is what it does.
- **In the dashboard**: <http://127.0.0.1:8770/>. It shows the plan, every program the model
  wrote with its result, the inventory, and what the model calls have cost so far. Set a spending
  limit there under **Settings** before a long task: without one, only the task's end or your
  stop ends the spending.

## Stop

Press Ctrl-C in the terminal. The agent ends in order and leaves your world; a task under way
stays in its queue and goes on first at the next start.

The world is open only while you play it. When you leave it, the agent loses its connection:
stop the agent then too.

The box stays up, so the next `npm run up` is quick. To stop it too:

```bash
npm run box:down
```

## The next time

1. Open your world and open it to LAN again, at the same port. The game does not keep a world
   open from one session to the next.
2. Run `npm run up`.

The agent knows the world again and goes on where it stopped: with what it remembers of the
world, and with the tasks that are still open.

## Where your data is

| Place | Content |
| --- | --- |
| Your world | In the game's own saves, like every singleplayer world. The project keeps no copy of it. |
| `memory/` | What the agent remembers, one directory for each world. |
| `runs/` | A trace of every run: each model call, program and event. |

## On a server instead

The agent can also play on a Minecraft server that the project starts on your PC, in Docker. That
is a world of the agent's own, which runs without your game, and the way to run the agent with no
game at all. It asks for two things more:

1. Give Docker at least 6 GB of memory: one Minecraft server takes about 3.8 GB, and Docker needs
   1.5 GB beside it.
2. Set a second line in `.env`:

   ```ini
   MC_EULA=TRUE
   ```

   It accepts the [Minecraft EULA](https://aka.ms/MinecraftEULA). The server does not start
   without it, and nothing sets it for you.

Then run `npm run up` with no world open at the port. It starts the server first and then the
agent as above; the first time, the server is downloaded, which takes a few minutes more. To play
along, join with your client: **Multiplayer**, **Direct Connection**, `localhost:25565`.

The server keeps running when the command ends, and its world is in `server-data/`. Stop it with:

```bash
npm run server:down
```

[Worlds and servers](./worlds-and-servers.md) compares the two ways and has the rest.

## Next

- A harder task: "Get a diamond pickaxe." takes the agent from nothing through the iron age.
- [How it works](./how-it-works.md) explains what you see in the dashboard.
- [Safety](./safety.md) says what the container protects, and who can join your world while it is
  open.
