# Worlds and servers

Where the agent plays: in a singleplayer world of yours that you open to LAN, which is the usual
way, or on a server, the one the project starts for you or one of your own.

## What `npm run up` looks at

Before it starts the agent, `npm run up` looks whether something answers at the game port,
`localhost:25565` unless you chose another.

- **Something answers**: it is used as it is. That is your singleplayer world, opened to LAN at
  that port, or a server that runs there.
- **Nothing answers**: with `MC_EULA=TRUE` in `.env`, the project's own server is started in
  Docker and waited for. Without that line the command stops and names both ways.

So a world has to be open before the agent is started. The two ways side by side:

| | Your singleplayer world | The project's own server |
| --- | --- | --- |
| You need | Minecraft 1.21.11 and a world | Docker with 6 GB of memory, and the Minecraft EULA accepted |
| The world | Yours, in the game's own saves | One of the agent's own, in `server-data/` |
| It is there | While you have the world open | Until you stop the server, with or without your game |
| You are | In it already | A player who joins under **Multiplayer** |
| Runs so far | Single agents on short tasks | Nearly all of the project's runs, the whole games to the dragon among them |
| [Build aids](./building.md#build-aids), admin mode | No | Yes |

## A singleplayer world opened to LAN

The agent joins a singleplayer world of yours as a second player, with no server of its own and
no mod. The world has to be open at the port the agent looks at:

1. Open the world in Minecraft 1.21.11, press Esc and choose **Open to LAN**.
2. Type `25565` into **Port Number**. Left empty, the port is a random one and the agent does not
   find the world. The game's chat names the port once the world is open. To change it, leave
   the world (**Save and Quit to Title**) and open it again: an open world keeps its port.
3. Under **Settings for Other Players** set **Game Mode** to Survival and **Allow Cheats** to
   off: the agent is a survival player and uses no operator or cheat command. Then choose
   **Start LAN World**.
4. Start the agent: `npm run up`.

The game lets the agent's bot in without an account, so nothing has to be set for that.

What to know about this way:

- **The world is yours, and the agent changes it.** It mines, builds, fights and dies there as a
  player does, and nothing puts back what it changed. Use a world you do not mind, or make a
  backup first: **Edit**, then **Make Backup**, in the game's world list.
- **The game runs version 1.21.11.** The agent is made for this version and speaks no other: a
  world that is open in another version turns it away. Do not load a world that you play in a
  newer version into 1.21.11 for this: that is a downgrade, and the game itself warns that it can
  corrupt the world.
- **Difficulty and game rules are the world's own.** The project's runs were made on Easy.
- **The world is open only while you play it.** Every time you load it, open it to LAN again
  before you start the agent. When you leave the world, the agent loses its connection and has to
  be stopped and started again.
- **Keep to one port for a world.** The agent knows a world again by the world itself and by the
  port it was open at. Opened at another port, the same world is a new one to it, and it starts
  there without the places, notes and tasks it had.
- **Others can join.** While the world is open, anyone in your local network can join it. See
  [Safety](./safety.md).
- **What does not reach it**: the [build aids](./building.md#build-aids) and the planner's admin
  mode, which work through the console of the project's own servers. Evals and the project's
  tests never run in your world either: they make servers for themselves.

**When the port is taken.** The game answers "Port not available" when something else holds port
25565, mostly the project's own server from an earlier start. Stop that one with
`npm run server:down`, or open the world at `25566` and start the agent with
`npm run up -- --server 2`. The number is the one of [Several servers](#several-servers): server
*n* looks at port 25565 + *n* - 1 up to server 9, then at 25600 + *n*.

> [!NOTE]
> This way is new, of December 2026, and little tried beside the project's own servers. On macOS,
> an agent in its container joined such a world in four starts, took orders and a task from its
> player in chat, and worked tasks of up to six minutes; none of the starts was kicked. Long
> tasks, a night with monsters, a death, teams and building were not tried in one yet.

## A server the project starts

With nothing at the game port and `MC_EULA=TRUE` in `.env`, `npm run up` starts the project's own
Minecraft server in Docker and waits for it.
[Getting started](./getting-started.md#on-a-server-instead) has the two things it needs.

That server is never stopped by the command. Its world stays up for the next start; stop it with
`npm run server:down`, read its log with `npm run server:logs`. To play along, join it with your
client: **Multiplayer**, **Direct Connection**, `localhost:25565`.

What the server is:

| | |
| --- | --- |
| Software | Minecraft Java Edition 1.21.11 in Docker, downloaded on your machine once you accept the EULA |
| Type | Fabric with the ServerReplay mod, which records nothing unless asked. `MC_SERVER_TYPE=VANILLA` gives the plain server. |
| Mode | Survival, difficulty `easy` (`MC_DIFFICULTY`) |
| Players | 8 at most (`MC_MAX_PLAYERS`, read when the server is made) |
| Accounts | Offline mode: no Microsoft account is checked, so the bots can join |
| World | `server-data/` in the repository's directory |

> [!WARNING]
> Offline mode means anyone who reaches the game port can join under any name, and the port is
> open to your local network. Do not forward it to the internet. See [Safety](./safety.md).

## A new world

- **In the game**: make a new singleplayer world and open it to LAN, as above.
- **On the project's own server**: stop it with `npm run server:down`, delete `server-data/`, and
  run `npm run up` again with nothing else open at the port. The new world gets a random seed. To
  choose it, set `MC_SEED` in `.env` before that start; the seed is read when the world is made.

The agent's memory is kept for each world apart. In a new world it starts with no places and no
notes, but it keeps the helper functions it saved. A task stays with the world it was given or
begun in and goes on when the agent is in that world again; only a task given before the agent
joined and not begun yet (`--add`, a `--goal` at the start) comes along into the world it joins.

## A server of your own

Any server that answers at the game port is used as it is. It needs two things:

- **Version 1.21.11.**
- **Offline mode** (`online-mode=false` in `server.properties`): the bot joins without an account.

For a server at another address set `MC_HOST` and `MC_PORT` in `.env`. The agent needs no
operator rights there and uses no operator or cheat command.

What does not reach a server of your own are the [build aids](./building.md#build-aids), which
work through the console of the project's servers.

> [!NOTE]
> A dedicated server of your own is covered by unit tests and was not tried in a real setup yet.
> A singleplayer world opened to LAN, which the start takes for one, was.

## Several servers

One server takes one job at a time: an agent, an eval run or a test hold a lock on it while they
run. For more at once, the project keeps a pool of up to 16 local servers of its own.

```bash
npm run servers:up -- 4
```

```bash
npm run servers:status
```

```bash
npm run servers:down
```

- `servers:up -- 4` starts servers 1 to 4. Each needs about 3.8 GB of Docker's memory; the
  command refuses to start more than fit.
- `servers:down` stops servers 2 and up; add `-- --all` to stop server 1 too.
- A command uses server 1 unless told otherwise: `MC_SERVER=3` in the shell or in `.env`, or
  `npm run up -- --server 3`.
- Server 1 keeps its world in `server-data/`, server *n* in `server-data-<n>/`.

The ports of each server are in [Files and ports](./reference/files-and-ports.md#ports).

An eval run does not need the pool: it makes a server for itself and removes it afterwards. See
[Evals and replays](./evals.md).

## Watching from another PC

The game port is open to your local network, so a client on another PC can join at
`<this PC's address>:25565`: your singleplayer world while it is open, or a server. The dashboard
is not open: it answers on this machine only.
