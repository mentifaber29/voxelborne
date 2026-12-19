---
name: setup
description: Sets Voxelborne up on this machine together with the user and starts it for the first time. Looks first at what is already there (Node.js, Docker, the packages, .env, a model key, whether a Minecraft world answers at the game port), says what is missing, then installs or changes one thing at a time and only with the user's yes, and at the end starts the agent with npm run up, in a singleplayer world that the user opens to LAN or on the project's own Minecraft server. Use it when the user has cloned the repository and says "Make it work", or asks to set up, install, get running or start the project for the first time, asks what it needs, or a first start fails. Not for changing the project's code (AGENTS.md has that) and not for everyday use once it runs (the guide has that).
license: MIT
compatibility: Needs a shell in the repository's folder. The first look runs on Node.js when it is installed. The agent's container was tried with Docker Desktop on macOS and on Windows, the first start only on macOS; the container is untested on Linux. The agent in a singleplayer world opened to LAN was tried on macOS.
---

# Setting Voxelborne up

The user has cloned this repository and wants it to run. You set it up **with** them: you look at
what the machine has, say what is missing, and do one agreed step at a time. They keep the overview
and they decide. They may never have used Node.js or Docker, so say in a sentence what a thing is
for before you ask whether to install it.

Talk to the user in the language they write in. Their first sentence may be the guide's own
English one, so change to their language as soon as they write in it. Commands, file names and
settings stay as they are. All paths here are from the repository's root.

What the project needs is written for people in `guide/getting-started.md`, and what its red
messages mean in `guide/troubleshooting.md`. This file is the order of the work and its rules.
Where it and those pages differ, the pages and the code are right.

The work has seven sections, in this order: the look (1), the overview (2), what is missing (3),
the world (4), the first start (5), a first task (6), the hand-over (7). A "step" below is one
single thing you do in them, such as one install or one command.

## Rules

They hold for the whole setup, whatever the user's first sentence was. "Make it work" asks for the
look of section 1. It is a yes to nothing else.

- **Look first.** The look only reads. Nothing is installed, written or started before the user
  has seen the overview of section 2.
- **One step, one yes.** Before each step that changes the machine or the repository, say what it
  does, the exact command, and what it leaves on the machine: where, and how much when you know
  it. Wait for the yes to that step. Afterwards check that it worked and say what the check
  showed.
- **Install from the source.** Use a tool's own site or a package manager the machine already has
  (Homebrew, winget, apt and the like), never a script from somewhere else. A step that asks for
  administrator rights, a graphical installer or a licence to accept is the user's own to do: say
  what to do, wait, and look again.
- **The world is the user's.** The agent plays in a Minecraft world as a second player: it mines,
  builds, fights and dies there, and what it changes stays changed. Say so before the first
  start. Which world that is, and opening it to LAN in the game, are the user's own to choose and
  to do (section 4). You never open, copy, move or edit a world's files, and you change nothing
  in the user's Minecraft.
- **The Minecraft EULA is the user's to accept.** Only the project's own server asks for it
  (section 4): it starts only with `MC_EULA=TRUE` in `.env`, and that line means that the user
  accepts Mojang's licence (<https://aka.ms/MinecraftEULA>). A singleplayer world opened to LAN
  needs no such line: do not ask for it there. Where it is needed, give them the link and let
  them set the line. You write it for them only when both hold: they tell you, after they had
  the link, that they accept the Minecraft EULA and ask you to write the line; and no key is in
  the file yet (the `.env` part of section 3 says when that is). A blanket "make it work", "do
  everything" or "I accept whatever" is not that.
- **The model key is the user's secret.** Never ask for it in the chat, and never write it, also
  when they insist. Once a key may be in `.env`, never open, print, search or edit the file: no
  `cat`, no editor tool, no diff. The look tells you whether a key is there and never its value,
  and that is all you need. If the user pastes a key into the chat, do not repeat it: tell them
  to revoke that key at the provider, since it has been through a chat, and to put a new one into
  `.env` themselves.
- **Keep the container.** The model writes code that this project runs, so the agent runs in a
  container by default. Do not get past a failed start by setting `AGENT_RUNTIME=node`, opening a
  port, or changing the compose files or the code. Running without the container is the user's
  decision, after they have read "Running without the container" in `guide/safety.md`.
- **Leave what is theirs.** Do not stop or remove containers that run, do not overwrite a `.env`
  that exists, do not delete `server-data/`, `memory/` or `runs/` (worlds, the agent's memory,
  traces), and run no cleanup such as `docker system prune` or `git clean`.
- **Model calls cost money.** Say so before the first start, and give the agent no task without
  the user's yes.
- **Setup is local.** It changes `.env`, `node_modules/` and what Docker holds, and a first start
  adds the agent's own folders (`runs/` and `memory/` here, `~/.cache/voxelborne/` in the user's
  home folder): nothing that is committed. Do not commit or push.

## 1. The look

```bash
node .agents/skills/setup/scripts/look.mjs
```

The script only reads: the versions of Node.js, npm and Docker, Docker's memory, the project's
containers that already run and the folder they were started from, the free disk space, whether
the packages are installed, whether `.env` has what a start needs, and whether the game port and
the dashboard's port answer. Of a key it says only whether it is set or empty, never the value.
It cannot see the game: of the world it knows only whether something answers at the game port.
`--json` gives the same as data.

Each line has a state:

| State | Meaning |
| --- | --- |
| `ok` | There, and enough. |
| `missing` | A start fails without it. |
| `decide` | Only the user can settle it. |
| `info` | Good to know; nothing to do. |

Three lines are about the project's own Minecraft server alone: the Minecraft EULA,
`RCON_PASSWORD`, and Docker's memory. Where the EULA is not accepted, the password is empty or the
memory is less than a server needs, the look says so as `info`: nothing to do, unless the user
chooses that server (section 2). One state differs: with the EULA accepted and nothing answering
at the game port, a start would bring that server up, so an empty password and too little memory
are `missing` there.

When `node` is not found, or the script fails on an old Node.js, that is the first finding:
Node.js is missing. Look at Docker by hand meanwhile with `docker --version` and `docker info`,
which only read too, and run the script once Node.js is there.

When `node` cannot find the script, you are not in the project's folder: ask the user where they
cloned it. The `Repository` line names the folder the look found: run the steps that follow in that
folder. Where that line is not `ok`, the folder lacks the project's files.

## 2. The overview

Tell the user what you found before anything changes, short enough to read at a glance:

- **There**: what is fine. Say here too what already runs from this folder: containers of this
  project, a port that answers. They stay as they are.
- **Missing**: what a start needs and the machine does not have.
- **Yours**: what only the user can do. That is the world (which one, and opening it to LAN in
  the game), making the model key, any install that asks for administrator rights, accepting the
  EULA where the project's own server is chosen, and what is to happen with another copy of the
  project that already runs on the machine (section 5).

**Where the agent is to play** is asked here, before anything is installed: the answer decides
what is missing. Tell the user the two ways and let them choose:

- **A singleplayer world of theirs, opened to LAN.** The usual way. It needs Minecraft Java
  Edition in version 1.21.11 on this machine. The look cannot see the game, so ask whether they
  have it. Nothing more is installed for it.
- **The project's own Minecraft server**, which the start runs in Docker with a new world. For a
  user who has no game at hand (the agent plays without anyone watching), or who wants the agent
  in a world of its own that goes on without their game. It needs two things more: the Minecraft
  EULA accepted by the user (the rule above), and 6 GB or more of memory for Docker.

Asked which, advise the first to a user who has the game, and say what is known of it: it is the
newer of the two, tried on macOS with single agents on short tasks, while the project's long runs
were all made on its own servers. Where the look says that something answers at the game port
already, a start plays there: ask only whether that is the place they mean.

Then the plan for their way: the steps you propose, in order, a line each, with who does it. The
exact command and what a step leaves on the machine come with that step's own question. Ask
whether to begin with the first. When nothing is missing, go on to section 4.

## 3. What is missing

Keep this order: Node.js, Docker, the packages, `.env`. Run the look again after each step.

### Node.js, 22 or newer

It runs every command of the project.

- A version manager the user already has (`nvm`, `fnm`, `volta`, `mise`, `asdf`): install the
  current LTS release with it.
- Else a package manager the machine has: `brew install node` on macOS with Homebrew,
  `winget install OpenJS.NodeJS.LTS` on Windows. On Linux take the distribution's package only
  when it is 22 or newer.
- Else the installer from <https://nodejs.org/>, which the user runs.

An older Node.js may be there for something else of the user's: ask before you replace it (a
version manager keeps both). A new shell may be needed before `node --version` shows the new one.

### Docker

It runs the agent's container, and the project's own Minecraft server where that is used.

- **macOS and Windows**: Docker Desktop, from <https://www.docker.com/products/docker-desktop/>.
  The user installs and starts it: the installer asks for administrator rights, and Docker Desktop
  has a licence of its own to accept (free for personal use and small companies; its terms say who
  needs a paid plan). On Windows it uses WSL 2 by default.
- **Linux**: Docker Engine with the compose plugin, as <https://docs.docker.com/engine/install/>
  says. It needs root, so each command is the user's to run or to agree to. Tell them first that
  the agent's container is untested on Linux ("Platforms" in `guide/troubleshooting.md`).
- **Another engine** behind the `docker` command may work. The look's Docker line ends with the
  system the engine reports, which is "Docker Desktop" for Docker Desktop. The project is tried
  with Docker Desktop only: say so and let the user decide.
- **Memory**: the agent's containers need little, about 0.75 GiB with one agent at work
  (measured once). Only the project's own Minecraft server needs more: for that way give Docker
  6 GB or more; the look prints what it has, and that server's start itself asks for 5.3 GiB of
  it. In Docker Desktop: Settings, Resources. With WSL 2 on Windows the limit is WSL's: `memory=`
  under `[wsl2]` in the file `.wslconfig` in the user's home folder, then `wsl --shutdown`.
- **"Installed, but it does not answer"**: Docker is not running. The user starts it; wait, and
  look again.
- **"This user may not use it"** (Linux): the account is not in the `docker` group. Putting it
  there needs root and gives that account root's power over Docker: say so, and leave the step
  to the user.

### The packages

```bash
npm install
```

About 700 MB in `node_modules/`, a minute or two, nothing compiled. npm keeps what it downloads
in its cache in the user's home folder too.

### `.env`

`.env` holds the settings and the model key. It is never committed.

- **None there**: copy the template with `cp .env.example .env` (Windows:
  `copy .env.example .env`). The copy holds no secret, and `RCON_PASSWORD` already has the
  template's local value.
- **One there**: leave it and do not open it; it may hold a key. The look says what it lacks.

A start needs the model key in it, with its provider's lines; the project's own server needs one
line more. The user edits the file in any editor; tell them the exact lines. The template has
each line already, some with a `#` in front: the `#` goes, and the value comes right after the
`=`.

1. The provider's lines, from this table. OpenAI is the default and needs only its key.
2. The key itself. Advise a key made for this project alone, with a spending limit at the
   provider.
3. Only where the user chose the project's own server (section 2): `MC_EULA=TRUE`, by the EULA
   rule above. `npm run up` asks for it when it has to start that server. Where a world or a
   server already answers at the game port it starts none and does not ask.

| Who answers the model calls | Lines in `.env` |
| --- | --- |
| OpenAI | `OPENAI_API_KEY=` and the key |
| Anthropic | `BRAIN_PROVIDER=anthropic`, `ANTHROPIC_API_KEY=` and the key |
| Google | `BRAIN_PROVIDER=gemini`, `GEMINI_API_KEY=` and the key |
| OpenRouter | `BRAIN_PROVIDER=openrouter`, `OPENROUTER_API_KEY=` and the key, `BRAIN_MODEL=` and a model |
| A server of the user's own | `BRAIN_PROVIDER=compatible`, `BRAIN_BASE_URL=` and its address, `BRAIN_MODEL=` and a model; `BRAIN_API_KEY=` only when the server asks for a key |

Only the key of the provider in use is needed; the other providers' lines stay as they are. The
model has to support tool calls. `guide/models-and-cost.md` has the default models and what a run
costs.

**Who writes what, and when.** The key's line is always the user's to write, all of it. A line
that is no secret (the provider's name, a model, or `MC_EULA=TRUE` by the EULA rule) you may write
when they ask you to, but only in a `.env` that you copied from the template in this session, and
only before a key is in it. Such a file holds no secret, so an ordinary edit of that one line is
fine; change the line that is there and append no second one. Once the user has put a key in, or
in a `.env` that was there before you came, every line is theirs to write. So settle first what
you are to write, and tell the user that the key goes in last.

Then look again: the line of the model key has to be `ok` (`info` for a provider that needs no
key), and the EULA's too where the project's own server was chosen.

## 4. The world

The agent needs a Minecraft world to play in. `npm run up` looks at the game port, 25565 unless
`.env` names another, and uses what answers there as it is. What is to do here depends on the way
the user chose in section 2.

**A singleplayer world of the user's, opened to LAN.** It needs Minecraft Java Edition in version
1.21.11, exactly that version, which is the user's own to have and to start. It is not the
game's newest: a user whose launcher starts a newer one sets 1.21.11 up there beside it (the
launcher keeps several versions side by side; its screens were not read for this file, so say
what you know of them as your own memory). Nothing more is installed, and the EULA's line is not
needed. Before they open a world, say what the rule above says: the agent changes the world it
plays in. Which world is theirs to choose:

- A world they do not mind, or a new one, is the right choice. Asked which, advise a new world
  for the first start.
- For a world they care about, the game makes a backup in its world list (**Edit**, **Make
  Backup**).
- A world that they play in a newer version of the game is not for this: loading it in 1.21.11
  is a downgrade, and the game itself warns that this can corrupt the world. Advise a new world
  then, made in 1.21.11.

The user does this in the game and tells you when it is done:

1. Open the world in version 1.21.11, press Esc and choose **Open to LAN**.
2. Type `25565` into **Port Number**. Left empty, the game picks a port at random and the agent
   does not find the world.
3. Under **Settings for Other Players** set **Game Mode** to Survival and **Allow Cheats** to
   off, then choose **Start LAN World**. The game's chat then says "Local game hosted on port
   [25565]".

When the chat names another port, the field was left empty. The port cannot be changed while the
world is open (the game's menu no longer offers **Open to LAN**): the user leaves the world with
**Save and Quit to Title**, opens it again and does the steps once more, with the port typed in.
Do not point the agent at the random port instead: its container reaches the PC only at the ports
of the project's own servers, 25565 and the ones that `--server` names.

Run the look again: the world's line now says that something answers at the port. Tell the user
what follows from this way:

- The world is open only while they play it. Every time they load it, it has to be opened to LAN
  again, at the same port, before the agent is started.
- When they leave the world, the agent loses its connection. It is stopped then and started
  again later.
- While the world is open, anyone in their local network can join it. `guide/safety.md` says what
  to do before others can.

When the game answers "Port not available", something else holds the port: mostly the project's
own server from an earlier start, which the look's "Already running" names as
`voxelborne-server-mc-1`. It is the user's to stop, with `npm run server:down`. Or the world is
opened at port `25566` and the agent started with `npm run up -- --server 2`, then and at every
later start; the look still asks port 25565 then, since it reads only `.env`.

**The project's own server.** For a user who has no game at hand (the agent plays without anyone
watching), or who wants the agent in a world of its own that goes on without their game. Nothing
is to do for it now: `npm run up` starts that server in Docker when nothing answers at the game
port. It needs two things more than the first way: `MC_EULA=TRUE` in `.env`, by the EULA rule,
and 6 GB or more of memory for Docker (section 3). Say before the start who can reach that
server: its game port is open to the local network and it checks no account, so anyone there can
join under any name. `guide/safety.md` says what to do before others can.

"A singleplayer world opened to LAN" and "A server the project starts" in
`guide/worlds-and-servers.md` have the two ways in full.

## 5. The first start

**When the project already runs on this machine.** The look names this project's containers that
are up and the folder they were started from. The server, the agent's container and the dashboard
have one name and one set of ports on a machine, whatever the folder.

- **From this folder**: nothing is in the way. `npm run up` uses the world or server that answers
  and the container that runs, and starts only what is missing.
- **From another folder** (the look's "Another copy runs"; an older clone, for example): do not
  start from this folder yet. A start here would use that copy's server, world and dashboard; it
  may stop that copy's container and build it anew from this folder; and `npm run box:down` and
  `npm run server:down` here would stop that copy's. Tell the user what runs and from where, and
  let them decide: they stop the other copy themselves, in its folder, and you go on here; or the
  other copy is the one they use, and nothing more is set up here. You stop nothing.

Tell the user before the start:

- **What it does.** It takes what answers at the game port for the world, builds the agent's
  container, and the agent joins the world as `Toby` and waits for a task. With the project's own
  server instead, it first starts a Minecraft server in Docker with a new world in
  `server-data/`.
- **What it brings.** About 1.2 GB of Docker image for the agent's container, built on the
  machine. The first start takes several minutes and needs the internet; later ones are much
  faster. The project's own server adds about 1.3 GB and its own files. The start also makes the
  agent's folders: `runs/` (a trace and the logs of every run) and `memory/` (what the agent
  remembers, the dashboard's settings, the record of what was spent) in the repository's folder,
  and `~/.cache/voxelborne/` in the user's home folder.
- **What it costs.** The model is called when the agent works on a task or says something in the
  chat, and each call is paid at the provider. A default start makes one short call by itself:
  when it has joined, the agent says once in the chat that building is switched off, in its own
  voice.
- **What stays.** When the command ends, the agent leaves the world. The box and its dashboard,
  two small containers, keep running until `npm run box:down`. So does the project's own server
  where it was started, until `npm run server:down`.

```bash
npm run up
```

The command runs until it is stopped. Ask which way the user wants:

- **They run it** in a terminal of their own, in the repository's folder, and tell you what the
  last lines say. That is the way for every later day too: they see everything, and Ctrl-C stops
  it.
- **You run it** as a background command of your shell tool, with its output kept where you can
  read it. Say that it ends when your session ends, and that you stop it by the handle your tool
  gave you for it and touch no other process. If your tool cannot keep a command running, the
  user runs it. Never detach it from your session (`nohup`, `disown`, a window of its own): a
  process that nobody sees is one that nobody stops.

A good start prints lines that begin with `[up]`. One of the first says that a Minecraft server
answers at the game port "and is used as it is": that is the user's world. By the way of the
project's own server, the first start says there that nothing answered, "so the project's own
server is started there", and after some minutes that "pool server 1 is up" (a pool server is the
project's word for a server of its own). Then come `dashboard http://127.0.0.1:8770/` and
`starting the agent in the box`, then the agent's own lines, and at last `nothing to do; waiting`.
Some lines of a default start are notes and no failure, though they are red where the output has
colour: "Building is off", which the start says and the agent says again in its own words, and
"No budget is set".

When a red line says "No Minecraft server answers" instead, or a line says that the project's own
server is started where the user meant their world, the world was not open at the port. Stop the
command and go back to section 4. A server that this start brought up keeps running and holds the
port: tell the user, and let them stop it.

A start that failed ends the command. Where the start itself refuses, its last line says in words
what is missing (in red, where the output has colour). Where the agent or the build of its
container failed, the last line is `[up] stopping: agent ended (1)` (or another number) and the
cause stands above it: the agent's own line, or Docker's, before npm's `npm error` lines. Find that
line under "Starting" in `guide/troubleshooting.md`, mend that cause with the user, and start
again. Do not try one variation after another.

Run the look once more: the game port and port 8770 answer now.

## 6. A first task

Only with the user's yes, and a small one: `Craft a wooden pickaxe.` Suggest a budget first: a
task has no limit of its own, and the dashboard at <http://127.0.0.1:8770/> takes one in tokens or
dollars under Settings. The user sets it. There are four ways to give the task:

- **In the game.** The user is in the world already and writes the task as a line in the chat.
  On the project's own server they join first: Minecraft Java Edition 1.21.11, Multiplayer,
  Direct Connection, `localhost:25565`. The game is the user's own; the look does not check for
  it.
- **In the dashboard**, without the game: the agent's **Queue** card there.
- **From the shell**, while the agent runs: `npm run agent -- --add "Craft a wooden pickaxe."`
- **With the start**: `npm run up -- -- --goal "Craft a wooden pickaxe."`

The dashboard shows what the agent does and what it has spent.

## 7. The hand-over

End with a short summary:

- what is on the machine now that was not there before (each tool with its version,
  `node_modules/`, `.env`, the Docker image and containers, the folders `runs/`, `memory/` and
  `~/.cache/voxelborne/`; with the project's own server its image too and the world in
  `server-data/`), and what the user did themselves;
- the dashboard at <http://127.0.0.1:8770/>, and that a spending limit is set there under Settings
  before a long task;
- stopping: Ctrl-C ends the agent and `npm run box:down` stops its container. The user's world is
  their own save and stays as the agent left it. With the project's own server,
  `npm run server:down` stops it and its world stays in `server-data/`. Where the start runs as a
  command of your session, say so: it ends with the session. Offer to stop it now, so that the
  user starts it in a terminal of their own;
- the next time: the world is opened to LAN again, at the same port, and then `npm run up` (with
  `-- --server 2` where the world is at 25566). With the project's own server: Docker running,
  then `npm run up`, which uses the server when it still runs and starts it again with the same
  world when not;
- where to read on: `guide/README.md`;
- whatever is still open.

## When it does not go as written

- **Something fails that this file does not name.** Show the user the line, read
  `guide/troubleshooting.md`, and say what you would try before you try it.
- **The machine cannot hold it**: no disk space, a machine on which nothing may be installed, or,
  for the project's own server, Docker with less memory than the look asks for it and no more to
  give. Say so plainly and stop; do not work round it.
- **The user stops halfway.** Say what is on the machine already and where it is, so that they
  can take it off again.
