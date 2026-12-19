# Troubleshooting

What goes wrong most often, by where you see it. The project refuses in words rather than fall
back silently: read the red line first, it usually names the fix.

## Where to look

| Place | What it tells |
| --- | --- |
| The terminal of `npm run up` | Refusals at the start, and the agent's own log. |
| The dashboard, **Agents**, tab **Trace** | Every program, result and event of the running task. |
| `logs/latest.log` in the game's own directory | The log of your game and of the world it serves: who joined, and why a player was kicked. |
| `npm run server:logs` | The log of the project's own server, when you use it. |
| `npm run box:logs` | The last lines of the box's own log and of its dashboard's. The agent's own log is in the terminal of `npm run up`. |
| `runs/` | The trace file of every agent and eval run, to read afterwards. |

## Starting

**"No Minecraft server answers at ..., and none is started."**\
Nothing is open at the game port. Open your world to LAN there, with the port typed in and not
left empty: [the steps](./worlds-and-servers.md#a-singleplayer-world-opened-to-lan). Then run the
command again. For the project's own server instead, set `MC_EULA=TRUE` in `.env`; nothing sets
it for you.

**The game's chat names another port than 25565.**\
The **Port Number** field was left empty, so the game took a random port, and the agent does not
look there. An open world keeps its port: leave the world (**Save and Quit to Title**), open it
again, and type `25565` into **Port Number** before you choose **Start LAN World**.

**The game says "Port not available" when I open the world to LAN.**\
Something else holds the port, mostly the project's own server from an earlier start:
`npm run server:down` stops it. Or open the world at `25566` and start the agent with
`npm run up -- --server 2`.

**`npm run up` started a server instead of joining my world.**\
Nothing answered at the port, and `.env` has `MC_EULA=TRUE`: then the project's own server is
started there. Stop the command and the server (`npm run server:down`), open your world to LAN at
the port, and start again.

**"Docker does not answer"**\
Start Docker Desktop and run the command again. Nothing is started on your PC instead.

**"... RCON_PASSWORD is not set in .env"**\
Only the project's own server asks for it. Copy the line from `.env.example`. It is the password
of the server's console; any word of your own will do.

**"... one more does not fit"**\
Docker has too little memory for one more Minecraft server of the project's, which takes about
3.8 GB. Raise Docker Desktop's memory (Settings, Resources; with WSL 2 on Windows the limit is
WSL's: `memory=` under `[wsl2]` in the file `.wslconfig` in your home folder, then
`wsl --shutdown`), or stop servers you do not need:
`npm run servers:status`, `npm run servers:down`. A singleplayer world opened to LAN needs none
of that memory.

**"... Set MC_EULA=TRUE in .env to accept the Minecraft EULA ..."**\
A command that starts a server of the project's own said this: `npm run server:up`, an eval, the
server tests. Each such server needs the line, and nothing sets it for you.

**"The agent is not started on this PC: AGENT_RUNTIME is docker"**\
You ran `npm run agent` directly. Use `npm run up`, which starts the agent in its container. The
queue's commands (`--add`, `--list`, `--cancel`) are not refused.

**"brain agent needs OPENAI_API_KEY in .env"** (or another provider's key)\
The key of the provider in `BRAIN_PROVIDER` is missing. See
[Models and cost](./models-and-cost.md).

**`[up] stopping: agent ended (1)`** (or another number)\
The agent, or the build of its container, failed, and the command ended. The cause stands above
this line: the agent's own line, or Docker's, before npm's `npm error` lines. Look for that line
on this page.

**"... is in use by ..."**\
Another job holds that server: one server takes one agent, eval run or test at a time. Wait for
it to end, stop it, or use another server (`npm run up -- --server 2`).

**A second copy of the repository on the same PC.**\
The agent's container, the dashboard and the project's own server have one name and one set of
ports on a PC, whatever folder a command is run in. `npm run up` in a second copy joins the same
world and may build the first one's container anew from the second folder, and
`npm run box:down` and `npm run server:down` there stop the first one's. Work with one copy, or
stop the first before you start the second.

**The first start takes long.**\
It builds the agent's container image, and for the project's own server it downloads that server
too. Later starts are much faster.

**The server "answers, but it ran out of memory".**\
A server that ran out of memory takes no player any more, though Docker still calls it healthy.
The message names the command: `docker restart <container>`.

## In the game

**The agent does not show up in my world.**

- Is the game Minecraft Java Edition **1.21.11**? The agent joins no other version.
- Is the world open to LAN at the port the agent looks at? The game's chat said "Local game
  hosted on port [25565]" when you opened it. A world you loaded again is closed until you open
  it to LAN again.
- What did the terminal say? A start that found the world says that a Minecraft server "answers
  at 127.0.0.1:25565 and is used as it is".

**The agent is gone since I left the world.**\
The world is open only while you play it. Stop the agent (Ctrl-C), open the world to LAN again at
the same port, and start the agent again.

**My client cannot join the project's own server.**\
The client has to be Minecraft Java Edition **1.21.11**, at `localhost:25565`. When the server is
full, raise `MC_MAX_PLAYERS` ([Teams](./teams.md#sub-agents)).

**The agent does not react to what I write.**

- Are you an owner? With `BRAIN_OWNERS` set, only the named players are.
- Is someone else online? Then the agent reads only lines to it: put its name in the line, or
  whisper (`/msg Toby ...`).
- Give it a few seconds: every answer is a call of the model.

**It refuses to build.**\
Building is off by default. See [Building](./building.md#switching-it-on).

**It stands in a hole at night.**\
With no task it digs in at dusk and comes out in the morning. Give it a task, or start it with
`--no-shelter`: `npm run up -- -- --no-shelter` (or `BRAIN_IDLE_SHELTER=off` in `.env`).

**It died.**\
That is part of the game. It respawns and goes on with its task; whether it fetches its items is
its own decision.

**It does the same thing again and again.**\
A model can go in circles. Cancel the task (the dashboard's queue, or
`npm run agent -- --cancel <n>`) and give it again in other words, or in smaller steps. A stronger
model or a higher `BRAIN_REASONING_EFFORT` helps more than anything else.

## Cost and the model

**A task ended as stopped at a limit.**\
The spending limit was reached. Raise it or reset the count in the dashboard's **Settings**, then
start the agent with `--resume`: `npm run up -- -- --resume`.

**The dashboard shows tokens, but no dollars.**\
The model has no price. Add it under **Settings**, **Prices**.

**Every call is expensive.**\
Check that the provider's prompt cache works: `npx tsx src/brain/llm/cacheCheck.ts`. See
[Models and cost](./models-and-cost.md#checking-the-prompt-cache).

**Errors from the model's API.**\
A call that fails is tried again by itself. What no retry mends (a wrong key, a model name the
provider does not know, a model without tool calls) stops the task, with the provider's message
in the terminal.

## Dashboard

**`http://127.0.0.1:8770/` does not answer.**\
The dashboard's address is in the terminal of `npm run up`, in its line `[up] dashboard ...`:
8770, or the port in `BOX_CONTROL_PORT`. The agent's own line "Dashboard: ..." further down
names its port inside the container, which your browser does not reach. When the port is taken
on your PC, the box does not come up and the start says so; with `AGENT_RUNTIME=node` the next
free port is taken instead. `npm run box:ps` shows whether the container runs.

**Items are shown by name, with no icons.**\
The icons are read from your own Minecraft client. Install the client's version 1.21.11 with the
launcher, or name its jar in `MC_CLIENT_JAR`, and start the container again (`npm run box:down`,
then `npm run up`).

**The Control page says "no supervisor".**\
Start it: `npm run supervisor`, and open the address it prints. See
[Dashboard](./dashboard.md#the-control-page-and-the-supervisor).

## Platforms

- **macOS and Windows**: the agent's container was tried with Docker Desktop on both, the first
  start (`npm run up`) on macOS only. The agent in a singleplayer world opened to LAN was tried on
  macOS only.
- **Linux**: the agent's container reaches the game through `host.docker.internal`, which is
  untested there. `AGENT_RUNTIME=node` avoids the container, at the price named in
  [Safety](./safety.md#running-without-the-container).

## Still stuck

Open an issue with the red line, the command you ran, and your platform. A trace file from
`runs/` helps most; look into it first, since it contains the chat of your world.
