# Safety

Voxelborne runs JavaScript that a language model writes, holds a key that spends your money, and
plays in a world that is open to your network. This page says what stands between those and you,
and where the protection ends.

## Two layers around the model's code

**The sandbox.** Every program the model writes runs in an empty JavaScript context that holds
only the game actions and a log: no files, no network, no processes, no timers. That keeps
accidents away. Node.js does not call this mechanism a security boundary, and neither does this
project.

**The container.** So the agent itself runs in a Docker container by default, "the box". A
program that got out of the sandbox would land there:

- as an ordinary user, not root, with no Linux capabilities,
- on a read-only file system,
- with no access to Docker,
- seeing only these directories of your PC:

| Mounted | Access |
| --- | --- |
| `.env` | read-only |
| `memory/` (the agent's memory, the dashboard's settings, the spending record) | read and write |
| `runs/` (traces) | read and write |
| `~/.cache/voxelborne` (server locks, run statistics) | read and write |
| `structures/`, `llm-providers.json`, the game client's jar for the icons | read-only |

`npm run up` starts the box itself. Without Docker it starts nothing and says why; it never falls
back to running the agent on your PC.

## What the container does not protect

- **The network is open.** The agent has to reach the model's API. It also reaches your PC's own
  local ports, among them the console of the project's Minecraft servers when one runs.
- **The agent holds your model key.** It reads `.env` to call the model.
- **The mounted directories are writable.** A program that got out could read and change the
  agent's memory and the traces.
- **It costs money.** No container stops a task that spends more than you meant.

What follows from that:

1. **Use a model key made for this project**, with a spending limit at the provider.
2. **Set the spending limit in the dashboard** before a long task. See
   [Models and cost](./models-and-cost.md).
3. **Keep other secrets out of `.env`.** The box does not pass your shell's keys and tokens into
   the container, but everything in `.env` is readable there.

## Running without the container

`AGENT_RUNTIME=node` in `.env` runs the agent as a plain process on your PC. The model's programs
then run with your own rights, with only the sandbox between them and your files. Nothing chooses
this for you; set it only when you accept that.

## The world and who can join it

**The agent changes the world it plays in.** It is a player there, with a player's means: it
digs, builds, kills and dies, and nothing puts back what it changed. Let it into a world you do
not mind, or make a backup of the world first.

**The world is open to your local network.** A singleplayer world opened to LAN is reachable from
your network for as long as you play it, and the game lets in players whose account it cannot
check: that is how the agent's bot gets in. The project's own server runs in **offline mode** for
the same reason, and its game port is open to your network too, so that you can watch from
another PC. Either way, anyone in your network can join under any name.

- **Do not forward the game port to the internet.**
- **Leave Allow Cheats off** when you open a world to LAN. The setting is for the players who
  join, and the agent needs no operator or cheat command.
- **Name the agent's owners** once anyone else can join: `BRAIN_OWNERS=YourPlayerName`. With
  nothing set, every player may give the agent tasks and ask it for its items. But a name is no
  proof here: someone who joins under an owner's name is an owner.
- **Treat other players' chat as untrusted input.** The model reads the lines it hears. Someone
  can try to talk it into things, as with any language model that reads text from strangers.

The console of the project's servers (RCON) and the dashboard answer on your own machine only.

## Platforms

The container setup is tried on Docker Desktop for Windows and macOS. On Linux the container does
not reach ports that are published on `127.0.0.1` of the host the same way; that path is
untested.
