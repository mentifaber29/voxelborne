# The agent in a container (the box)

The model writes JavaScript that the agent runs (`run_program`, `src/body/program.ts`). It runs in a
`node:vm` context with an empty global object: no `require`, `process`, files, network or timers, and
`eval` off. That keeps an accident away from the PC, but Node itself says `vm` is no security boundary,
and once other players write chat or signs that the model reads, somebody may try. In the box, a program
that got out of the sandbox is in a container: an ordinary user without root, a read-only file system, no
Linux capabilities, and of the PC only the directories listed [below](#what-the-box-shares-with-the-pc).

The agent itself does not change. It is the same code with the same commands, and it does not know
whether it runs on the PC or in the box. Two files of the agent were changed for it, the run statistics'
store and the shared files' lock ([below](#what-changed-in-the-agents-code)).

## Start

Docker is needed (Docker Desktop on Windows and macOS), and `.env` as for the agent on the PC.

```bash
npm run box:up        # builds the image, starts the box and its dashboard: http://127.0.0.1:8770/
npm run box -- npm run agent -- --goal "get a stone pickaxe"
npm run box -- npm run eval -- -s t1-wooden-pickaxe -a brain
npm run box -- eval -s t1-wooden-pickaxe -a brain       # a script's name alone does the same
npm run box:ps        # the box's containers, the runs among them
npm run box:down
```

**`npm run up` does all of it** (round sw2, [`phases/sw2.md`](phases/sw2.md)): the box is the agent's
place by default (`AGENT_RUNTIME=docker`), so `npm run up` starts the box when it is not up and the
agent in it, as `npm run box -- npm run agent -- ...` would, in a container named
`voxelborne-up-agent-<pid>`; `npm run box:up` is not needed before it. With building switched on
(`BRAIN_BUILD`, round sw1) it starts `/v1` and the planner on the PC too and gives the agent their
addresses. When Docker does not answer it says so in red and starts nothing; it never starts the agent
on the PC instead. Ctrl-C stops the agent and the services; the box stays up, as the servers do.
Since round up1 ([`phases/up1.md`](phases/up1.md)) it brings the Minecraft server along too: one that
answers at the agent's game port is used as it is, and when none answers the pool server of that
number is started on the PC (never in the box, which has no Docker) and waited for before the box
and the agent start.

`npm run box -- <command>` runs the command in a container of its own and ends with it; Ctrl-C reaches
the agent as on the PC. The image is built again before each command (a few seconds when only code
changed), so a run always has the checkout's code as it is now, as on the PC. `--no-build` before the
command leaves that out.

A variable set for one command goes into its container as it does on the PC:
`MC_SERVER=3 npm run box -- npm run eval -- ...` (the names the agent reads: those starting with
`MC_`, `BRAIN_`, `EVAL_`, `BUILD_`, `RCON_`, `CONTROL_`, `PIPELINE_`, `OPENAI_`). Any other one is
named: `npm run box -- -e CAVE=1 npx tsx --test src/body/program.test.ts`. Nothing else of the shell
goes in, and no key, token or password at all: those are `.env`'s ([the key](#the-key)).

**An eval's servers (fw2).** An eval makes the server each run plays on and removes it afterwards
(fw1: a whole run gets a world of a random seed, every other scenario a new world of the tests'
seed). That takes Docker, and the box has none and gets none. So `npm run box -- npm run eval -- ...`
is two halves: the eval's own command runs on the PC, makes the servers there, and starts each run
(`src/eval/worker.ts`) in a container of the box, as every command of the box runs. The model's
programs run only in that container. The run is told its server and its trace through a file under
`runs/` and answers through another (`run-NN.task.json`, `run-NN.result.json`, gone when the run
is), so `--out` must lie under `runs/`. A whole run's world is beside its trace afterwards, as on
the PC. The box's forwarder passes on the test servers' ports (25801 to 25808, 25901 to 25908); a
box started before fw2 does not, and the eval says so: `npm run box:down`, then `npm run box:up`.
With a server named (`MC_SERVER=3 npm run box -- npm run eval -- ...`, `--resume`) the whole
command goes into the box as it did before. `src/eval/boxRuns.ts` has the PC's half.

**When the PC's half is killed outright (fw3).** No channel leads into a run's container, so the
container is found from outside: it carries the label `voxelborne.test.slot=<t>` of the test server
it plays on (`docker compose run --label`). The server's guard on the PC
(`src/server/testServerGuard.ts`), which outlives the eval, stops the labelled containers, takes
the server down and keeps a whole run's world beside its trace, noted as `aborted`. The run's two
files stay beside the trace then.

**Runs of the Control page in a new world (fw3).** The same division with the supervisor as the
PC's half: it makes the run's server, starts the run's container (`voxelborne-run-<id>`) with
`EVAL_GIVEN_SERVER` and, for a whole run, `EVAL_GIVEN_SEED`, and removes the server when the
container has ended. The eval in the container makes no server and keeps no world; it plays on the
one it was given. The box must pass on the test servers' ports, as above; the page says so
otherwise.

In Git Bash on Windows, a path of the container in a command (`/data/...`) is rewritten to a Windows
path unless `MSYS_NO_PATHCONV=1` is set; PowerShell leaves it alone.

The Minecraft servers stay where they are (`npm run servers:up`, `compose.yaml`). The box is a Docker
project of its own and never starts, stops or changes a server itself. Its dashboard's Control page asks
since round ctl1c the supervisor on the PC, which serves the dashboard and reads the box's dashboard as
data ([below](#the-supervisor-and-the-box)).

Without the launcher the same is plain Docker; the launcher only adds what compose cannot find out
(the commit, the memory directory seen from a worktree, the client jar, the time zone):

```bash
docker compose -f compose.agent.yaml up -d --build --wait
docker compose -f compose.agent.yaml run --rm agent npm run agent -- --goal "get a stone pickaxe"
```

## What is in the box

```text
PC                                        the box (one network, one list of processes)
                                          ┌──────────────────────────────────────────────┐
browser ── 127.0.0.1:8770 ───────────────►│ box        the port forwarder, nothing else  │
                                          │ dashboard  npm run control                   │
Minecraft servers (compose.yaml)          │ agent …    one container per command:        │
  127.0.0.1:25565.. game  ◄───────────────│            npm run agent, npm run eval, …    │
  127.0.0.1:25575.. RCON  ◄───────────────│                                              │
                                          └──────────────────────────────────────────────┘
```

- `box` holds the network and the process list that the others join, and runs the port forwarder
  (`src/container/portForward.ts`). It reads no file of the agent and no `.env`.
- `dashboard` is `npm run control`: the dashboard without agents, on the one port Docker publishes
  (on the PC's 127.0.0.1 only). Every page lists every agent process and eval run of the box and
  reaches them, as it does on the PC.
- `agent` is one command. Each has its own file system; all share the box's network and processes.

Because they share those, the agents are to each other what they are on one PC: a dashboard finds
the others on 127.0.0.1, and a server lock's holder can be checked by its process id.

## What stays the same, and how

- **Addresses.** In the box, `127.0.0.1:25565` is still pool server 1 and `127.0.0.1:25575` its
  RCON: the forwarder listens on every pool port (servers 10 to 16 on 25600 + n and 25700 + n since
  pool1; the image's copy of `src/server/pool.ts` names them, so a change there needs the image built
  again) and passes each connection on to the same port of the PC, unchanged and without delay
  (`TCP_NODELAY` on both sides). So `MC_SERVER`, the server
  locks' names, the world's memory directory (`127.0.0.1-25565`) and every label are the same.
  What listens at such a port on the PC need not be a pool server: a singleplayer world that its
  player opened to LAN there is reached the same way (lan2: agents in the box played in one at
  25566, [`phases/lan2.md`](phases/lan2.md)).
- **`.env`.** Mounted as a file and read by the agent itself, as on the PC, so the same rules of
  precedence hold (a port in `.env` gives way to `MC_SERVER`, one set for the command does not).
- **Memory, settings, budget.** The directory `npm run agent` uses on the PC (`BRAIN_MEMORY_DIR`,
  else `memory/`), and for an eval run the owner's ledger (`EVAL_LEDGER_DIR`, else the main
  checkout's `memory/`, found from a worktree too).
- **Traces.** `runs/` of the checkout the command was started from.
- **Run statistics and server locks.** `~/.cache/voxelborne/`, the same files as the PC's jobs
  use. A job on the PC and a job in the box see each other's locks.
- **The dashboard.** The same page, with the item icons from the owner's Minecraft client jar.
- **The commit** a run's statistics name, and **the time zone** of file names and the clock in the
  output.

## What the box shares with the PC

| On the PC | In the container | |
| --- | --- | --- |
| `.env` | `/app/.env` | read-only |
| `memory/` (`BRAIN_MEMORY_DIR`) | `/data/memory` | the agent's memory per world, settings, budget |
| the owner's ledger (`EVAL_LEDGER_DIR`) | `/data/ledger` | an eval run's model calls |
| `runs/` | `/app/runs` | traces |
| `~/.cache/voxelborne/` (`BOX_CACHE_DIR`) | `/home/node/.cache/voxelborne` | server locks, run statistics |
| `structures/` (`BUILD_STRUCTURES_DIR`) | `/app/structures` | read-only |
| `llm-providers.json` (`BRAIN_PROVIDERS_FILE`) | `/app/llm-providers.json` | read-only; your own LLM providers, no key in it |
| the Minecraft client jar (`MC_CLIENT_JAR`) | `/data/minecraft-client.jar` | read-only, for icons |

Nothing else: not the checkout, not `.git`, not the servers' worlds, not the home directory. The code
is in the image. The list of the box's processes with a dashboard is a Docker volume of the box; the
PC's processes keep their own list, so a dashboard on the PC shows the PC's processes and the box's
dashboard the box's.

## The key

The models' keys stay in `.env`, as on the PC: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`,
`OPENROUTER_API_KEY`, `BRAIN_API_KEY`, and the variable an entry of `llm-providers.json` names. The box
mounts the file read-only into the containers that run the agent; the agent reads it with `dotenv`.

- It is in no image: `.dockerignore` lets only named directories into a build and leaves every `.env`
  out; the Dockerfile and `compose.agent.yaml` name no key (a test keeps that so:
  `src/container/box.test.ts`). An image built here can be pushed or handed on without a secret in it.
- It is in no container's environment as Docker shows it (`docker inspect`), and on no command line.
- The box takes no key from the shell. On the PC a key set in the shell wins over `.env`'s; `npm run box`
  passes none on (no variable whose name ends in KEY, TOKEN, SECRET or PASSWORD) and says so when the
  shell's differs from `.env`'s. The first run from this project's own terminal showed why: the shell
  held another, invalid `OPENAI_API_KEY`, and the run ended with a 401 although `.env`'s key was good.
  `-e OPENAI_API_KEY` before the command passes the shell's on purpose.
- `.env` is ignored by git; `.env.example` carries no value.
- The container named `box` (the forwarder, the one with a published port) does not get the file.

What the box does not do: hide the key from the agent. The agent calls the model, so its process holds
the key, and a program that got out of the sandbox could read it there. Against that:

- Use a key of its own for the agent (a project key), with a spending limit at the provider. Then the
  worst case is that limit, and the key can be revoked without touching anything else.
- The step after that is a small proxy in a container of its own that holds the key and passes the
  model's calls on; the agent would then hold none. Not built.

## What the box does not protect

- **The network.** A container can open connections: to the model's API, and to the PC
  (`host.docker.internal`), where it reaches what listens on the PC's own address, the servers' RCON
  among it (its password is in `.env`). An allowlist of destinations is not built.
- **What it shares.** A program that got out could read and write the directories of the table above:
  the agent's memory, the traces, the locks, `.env`.
- **The other runs in the box.** They share the process list and the user.
- **Docker itself.** A container is not a virtual machine; a flaw in the kernel or in Docker is
  outside of this. Docker Desktop runs containers in its own VM, which is one more wall on Windows
  and macOS.

The Docker socket is never mounted, and no container is privileged.

## The supervisor and the box

**The page is the PC's; the box is data** (round ctl1c). The supervisor (`npm run supervisor`,
`src/supervisor/`) is a process on the PC, on its 127.0.0.1:8780 only. It reaches Docker; no container
does. It serves the whole dashboard there, `http://127.0.0.1:8780/`: the page from the checkout's own
build, the agents' data passed on from one dashboard (`SUPERVISOR_DASHBOARD_URL`, default the box's at
127.0.0.1:8770), the build pipeline's from the planner, and the Control page's servers itself. No
container can take the supervisor's port: the box's network is its own, and its forwarder passes out
only the pool's ports and the planner's. `compose.agent.yaml` names nothing of the supervisor (a test
keeps it so: `src/container/box.test.ts`).

Why: whoever listens on the box's 127.0.0.1:8770 is the address a browser that opened the box's
dashboard trusts, and a program that got out of the sandbox in an agent's container shares the box's
processes, network and user with the dashboard: it can end the dashboard and listen there itself (or
start an agent while it is down, which takes 8770 by itself). A browser paired there would have sent
it its key. So the page that holds the key is served by the supervisor, and nothing the box sends is
ever more than data to it:

- What the supervisor passes on from the dashboard (`/control/...`) and the planner (`/api/...`) comes
  back only as JSON, an event stream, a trace or schematic (as downloads) or a PNG, with fixed
  headers, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: sandbox`; a page, a script,
  a redirect or anything else is answered 502 (`src/control/answerFilter.ts`). The key, cookies and
  Authorization are never sent on; a write is checked first (the supervisor's own Origin, JSON) and
  goes on without an Origin.
- The page and its files come from the build only, under a content policy: its own scripts and nothing
  inline, its own address for every request, no worker, no frame around it, styles from its own files
  (the overlay's one `<style>` by its hash).
- A browser is paired with a one-time code (printed by the supervisor at its start when none is
  paired, or by `npm run supervisor:pair`; 8 characters, 40 bits, 10 minutes, once, dead after five
  wrong tries) and gets a key that it keeps in the storage of the supervisor's address and sends to
  the supervisor alone. The supervisor keeps the keys' hashes in its directory
  (`~/.cache/voxelborne-supervisor`, `SUPERVISOR_DIR`, on the PC alone, refused inside any
  directory the box mounts into a container), with its admin token for `npm run supervisor:pair`.
- A control service (the box's dashboard, `npm run control`, an agent's) has nothing of the
  supervisor: it answers `/control/supervisor/...` with a 404 that names the supervisor's address, and
  its page's Control view links there.

What a program that got out of the sandbox in an agent's container can still do:

- **Answer wrong data.** It can take the box's dashboard's place (above) or list a process of its own
  in the registry, and so answer what the supervisor's page shows of the agents: their state, their
  events, the runs, the usage. That is data on the page, never a page or a script under the
  supervisor's address.
- **Read what the dashboard shows anyway**: the agents' state, the traces, the budget, as before.
- **Spend a pairing code's tries.** Under Docker Desktop a container reaches the PC's loopback
  services through `host.docker.internal`, the supervisor's port among them, so it can send codes to
  `POST /control/supervisor/pair` with the Host the supervisor expects. A code has 40 bits and dies
  after five wrong tries: guessing one is out of reach, spending them is not (a new one:
  `npm run supervisor:pair`). Paired browsers are not affected.
- **Write the server locks.** The lock directory is the shared cache: a program can delete a lock,
  forge one, or put something else in its place. "free" and "in use by" on the page are what the lock
  files say; a place that holds no lock file shows as "unreadable", and a stop or a restart of that
  server then needs force.

What it cannot do:

- act on the supervisor: every request about the pool, the runs, the presets and the activity needs a paired browser's key,
  reads too, which lives only in the storage of the supervisor's address and goes only to the
  supervisor; no container and no control service holds one, and the admin token is in no container.
  So it cannot start a run (which would spend the model's budget), list, stop or remove one, or read
  a run's log through the supervisor;
- put a page or a script under the supervisor's address, or frame it;
- run a command, or name an image, a compose file, a path, a mount, a port or a variable: every value
  the supervisor takes is a server's number 1 to 16, one of a closed set (FABRIC or VANILLA; peaceful,
  easy, normal or hard), a boolean, or a seed of at most 64 letters, digits and `-_.+`; the mods are
  compose.yaml's pinned list with or without ServerReplay; a run's description is checked value by
  value (below);
- reach Docker otherwise (no socket in any container), or a container other than the pool's servers and
  the box's runs;
- reach the supervisor from another machine.

The Vite dev server (`npm run dev` in `pipeline/ui`) is no place for the key: the supervisor takes no
development origin, so the Control page is tried on the supervisor's own page after `npm run build`.

### The runs the supervisor starts (stage 4)

The Control page's Launch starts an agent, or a team of several bots in one process, in the box, and
Running lists every run of the box (`src/supervisor/runs.ts`, `src/supervisor/runDescription.ts`,
[docs/phases/ctl2.md](phases/ctl2.md)). What the supervisor does for a start:

```text
[docker compose -p voxelborne-box -f <checkout>/compose.agent.yaml build --quiet agent]
   (the box, the server and its lock are looked at again here; a cancelled start stops here)
docker compose -p voxelborne-box -f <checkout>/compose.agent.yaml run --detach --no-deps
  --name voxelborne-run-<id> --label voxelborne.run.supervisor=<this supervisor's id> --label voxelborne.run.id=<id> ...
  -e MC_SERVER=<n> -e <every other variable of the description>=<checked value> ...
  agent node --import tsx src/brain/cli.ts --bot=<name>... [--goal=<text>] [--until-empty] [--resume] [--director] --out=runs[/<label>]
```

- **The same container as `npm run box --`**: the box's `agent` service of the checkout the supervisor
  runs from, with the same mounts (`composeEnv` and `findBox` of `src/container/box.ts`, which both
  use) and the same `.env`, read by the agent itself; the run needs that checkout to have a `.env`.
  The image is built from the checkout first, as `npm run box --` does, unless the form says not to
  (`--no-build` there); the page says which before the start. The build is a step of its own, so
  that the server is looked at again after it (a first build takes minutes).
- **Detached, named and labelled by the supervisor**: the supervisor's own id (12 hex digits, kept in
  its directory as `supervisor-id`), the run's id (12 random hex digits), who asked (the paired
  browser's label), when, the server, the bots and the checked description. The containers are the
  state: a restart of the supervisor finds its runs again from their labels. A run is a supervisor's
  own only with its own id: a second supervisor's runs (another checkout or directory) are another's
  to it. The project is named with `-p`, so `COMPOSE_PROJECT_NAME` in a shell or `.env` cannot give
  a run another project's labels.
- **The agent started directly**, without `npm run` (which builds a shell line from its arguments) and
  without a shell: Docker is called with an array of arguments, and each value is one word of the
  form `--flag=value`, so a goal with quotes, `$(...)`, newlines or a leading `-` is the goal.
- **Every option, explicitly, and only the description's variables** (since the review of ctl2): the
  run gets each option on or off, default or not, so what the page's review shows is what runs.
  `MC_SERVER`; the model's (`BRAIN_PROVIDER`, `BRAIN_MODEL`, the two efforts, `BRAIN_PLANNER_MODEL`,
  `BRAIN_COMPACT_AT_TOKENS`); the sub-agents' (`BRAIN_MULTIAGENT`, `BRAIN_MAX_AGENTS`,
  `BRAIN_MAX_DEPTH`, `BRAIN_MAX_SPAWNS_PER_TASK`); `MC_PERCEPTION`, `BRAIN_CHAT`, `MC_VANILLA`,
  `BRAIN_BUILD`; the build aids' (`BUILD_PLACE`, `BUILD_PLACE_RADIUS`, `BUILD_SUPPLY`,
  `BUILD_SET_STATE`, `BRAIN_JOIN`); `BRAIN_IDLE_SHELTER`, `BRAIN_OWNERS`, `BRAIN_LISTEN`, `BRAIN_TEAM`. A variable the
  process holds before it starts wins over `.env` (dotenv never replaces one) and over the dashboard's
  settings file (which fills only what the environment leaves unset), so neither decides anything
  for such a run; `.env` only gives the form its first values. Never a key, a token or a password:
  the run reads them from `.env` in the box, and the page says only whether that file sets a
  provider's key. The shell's own variables are not passed on, unlike `npm run box --`.
- **Kept after its end** (no `--rm`), so that its log and exit code can be read; the supervisor keeps
  the newest 20 of its own ended runs and removes older ones, and a container of its own that was
  made but never started, at its next start; Remove takes one away. A run that `npm run box --`
  started removes itself when it ends. Kept logs have no size limit on Docker's disk.
- **A start under way can be cancelled** until its container is made (an image build under way runs
  to its end), and the supervisor's own end cancels the starts under way instead of finishing them.
- **Stop is Ctrl-C**: `docker stop` sends the service's stop signal (SIGINT), the agent ends its task
  and frees the server's lock; after 30 s Docker kills it. A run the supervisor did not start (the
  coordinator's) is stopped or removed only with force, after the page's question.
- **One run per server**: refused while the server's lock is held or cannot be read (a file that is no
  lock counts as unreadable), while a start for it is under way (taken before the first wait, so two
  at once cannot both pass), or while a run container of the box names it; and refused when the box
  or the server is not up. At most two starts wait at once. A list of the box's runs that Docker
  cannot give is an error, never an empty list.
- **A lock the box left behind**: a run killed after its grace period, or by memory, leaves its lock,
  whose holder's machine is the box's, so the PC reads it as held for good. When a process of the box
  holds a server's lock while no run container of the box is, or may be, on that server, Running says
  so and offers to clear it, after a question; the supervisor looks again at that moment and removes
  only that file, only if it still holds the same token. Since ctl7 a start on that server clears it
  itself, the same way, and the Launch form shows the server as free.
- **Stop, remove and a log act on the box's runs only**: a container is a run when its labels say
  compose project `voxelborne-box`, service `agent` and one-off, checked again after Docker's
  own filter; a request names a run by the id the list gives it, never by a container's name. The box
  itself, its dashboard and the pool's servers are never a run.

What a program that got out of the sandbox can do about the runs: what it could before. It shares the
box's process list and user with the runs, so it can signal or disturb an agent's process from inside
(as it could any run's); it can write a lock file so that a start is refused. It cannot reach the
supervisor's run routes without a paired key, and the run containers' labels and names are written
by the supervisor through Docker, which no container reaches.

### Eval and arena runs, presets and the activity (stage 5)

Launch also starts an eval run and an arena run ([docs/phases/ctl3.md](phases/ctl3.md)). The container
is the same as an agent's; its command is the eval's or the arena's CLI, started directly:

```text
agent node --import tsx src/eval/cli.ts --scenario=<id> --agent=<name> --runs=<n> [--origin=<x,z>] --out=runs[/<label>] [--perception=<p>]
agent node --import tsx src/eval/arena/cli.ts <level|drill> --agent <name> --runs=<n> --out=runs[/<label>] [--perception=<p>]
```

- The scenario, the agent and the arena's level or drill are of closed sets read from the checkout's
  code when the supervisor starts (`src/supervisor/evalCatalog.ts`: the eval's registry, its agents,
  the arena's levels and drills). The variables are the description's, every one of them: an eval's
  are `MC_SERVER`, `EVAL_BOT_USERNAME`, `MC_PERCEPTION`, `NETHER_START_AT`, `OCEAN_STRONGHOLD_AT`,
  `ARENA_GROUND`, `ARENA_WATCHER`, the model's, the sub-agents', `BRAIN_CHAT` (off unless chosen, as an
  eval's default is), `MC_VANILLA`, `BRAIN_BUILD`, the build aids', `BRAIN_JOIN` and
  `BRAIN_IDLE_SHELTER`, and `BRAIN_OWNERS`, `BRAIN_LISTEN` and `BRAIN_TEAM` empty (no options of an eval, but read by its
  `loadBrainConfig`). `--parallel` is not offered: it spreads one eval over several servers by
  itself, which a run of one server does not describe.
- What an eval is to the owner's money, said in the review and the question per agent: the brain's two
  agents (`brain`, `director`) record their calls in the owner's ledger as an eval's, where the budget's
  limit does not stop them; the others call no model. The eval ends any run at its
  scenario's limits of time and calls, which the page says per run. Those limits come from the
  catalogue read at the supervisor's start: a start is refused (with the line to restart the
  supervisor) once the eval's code in the checkout changed since, also when it is noticed after the
  gate.
- **Before the container**, as the owner's script does before a long run, each said in the review and
  each its own option: the CPU gate (`src/supervisor/cpuGate.ts`, the rule of
  `tools/coordinator/gate.mjs`, with a longest wait of 5 minutes to a day and the start's cancel, which
  ends the wait at once; a start at the gate holds its server but not a place among the two starts at
  once; past the gate it takes a place, or waits up to two minutes for one and then looks at the gate
  again, all within the gate's longest wait), then the image's build, then the server's difficulty
  (`src/supervisor/difficulty.ts`): the supervisor takes the server's lock with the lock's own code
  (`src/server/lock.ts`) for the file every look reads (`MC_HOST`, else 127.0.0.1, and the game's
  port), sends one RCON command, `difficulty <peaceful|easy|normal|hard>`, to 127.0.0.1 on the pool's
  RCON port with the password read from the checkout's `.env` at that moment, checks that the server's
  answer says that difficulty, and gives the lock back; when another job holds the lock nothing is
  sent and the start fails. A lock file another program holds open at that moment is removed when it
  is free (tried for 3 s, then every 2 s in the background for 10 minutes); until then the start fails
  and says so, and Running can clear that lock (only one of this supervisor's difficulty step, held by
  this process). Then the server and its lock are looked at once more, and the container starts. The
  password is in no answer, label, log line or activity line.
- **Presets** are entries of one file in the supervisor's directory (`presets.json`, no container's
  reach): a name of 1 to 40 letters, digits, spaces, `-` and `_` (no file name and no path), the run's
  checked description, and the server's settings if wanted. At most 50, in a file of at most 256 KiB,
  read whole only when it is such a file and written whole; a file that cannot be read is never
  written, a broken entry is kept as it was. A preset is checked again whenever it is read and when it
  starts. Starting one does what the single actions do, in order and with their checks, never with
  force: the server's settings saved only on a server that is not up and has no action under way (one
  that is up with other settings stops the start; its restart stays a click on Servers), the server
  started and waited for until it is healthy, the server's running settings read fresh and held
  against the preset's, then the run's start as Launch's, after the same question. The start carries
  the digest of the plan its question was asked on (the preset's revision and every step as shown);
  the supervisor plans again and starts nothing when the two differ. One start per server: a preset's
  start is refused while another preset's or a run's start names the same server. At the supervisor's
  end no start is taken, the presets' starts and the runs' waits are cancelled, then the rest is
  waited for.
- **The activity** (`activity.jsonl` in the supervisor's directory) holds a line for each action asked
  for from the page, the refused and failed ones too, written before the answer is sent, and for what
  came of a start after it was taken (the gate, the build, the difficulty, the container, the run's
  end, a preset's start's end): when, which paired browser, which action, on what (a server's number,
  a run's id, a preset's name and id, a rename's name before, a browser's label), how it ended, a run's
  exit code and a count. Only values the supervisor made or checked; never a message, a goal or
  anything of `.env`. Kept: the newest 2,000 lines. Shown: 500 at a time, newest first, older ones a
  page further back. A refusal repeated is one line with its count, and a browser's refusals past 20
  in a minute are one "refused requests" line; an action that was done is always a line of its own. A
  crash in the middle of a line costs that line only.

## Settings

In `.env` (see `.env.example`) or set for a command:

| Variable | Default | |
| --- | --- | --- |
| `BOX_CONTROL_PORT` | `8770` | the box's dashboard, on the PC and in the box |
| `BOX_CACHE_DIR` | `~/.cache/voxelborne` | locks and run statistics shared with the PC |
| `BOX_UPSTREAM_HOST` | `host.docker.internal` | where the Minecraft servers are |
| `BOX_OUT_PORTS` | `8768 8766` | ports besides the pool's that the box reaches on the PC (the build planner's and the design service's; a model server's is added by `npm run box:up`) |
| `BOX_WORLD_API_PORT` | `18770` | the port into the box on which the planner on the PC reaches the world API of the agent's bot (127.0.0.1 only; sw2). Since eyes1 the planner's one world API only: a settlement made on its page, one of before the round |
| `AGENT_RUNTIME` | `docker` | where the agent of `npm run up` and `npm run agent` runs; `node` is a process on the PC and is set by hand |
| `SUPERVISOR_PORT` | `8780` | the supervisor on the PC (127.0.0.1 only), which serves the dashboard; nothing of it is in the box |
| `SUPERVISOR_DASHBOARD_URL` | the box's, `http://127.0.0.1:8770` | the dashboard the supervisor's page reads the agents' data from |
| `SUPERVISOR_DIR` | `~/.cache/voxelborne-supervisor` | the supervisor's settings, the paired keys' hashes and its admin token; on the PC alone, mounted into no container |
| `BOX_PROVIDERS_FILE` | `llm-providers.json`, if there is one | the providers file to mount (set by `npm run box`) |
| `TZ` | the PC's | the containers' time zone |

`CONTROL_PORT`, `CONTROL_REGISTRY_DIR`, `MC_LOCK_DIR`, `BRAIN_MEMORY_DIR`, `BRAIN_PROVIDERS_FILE`,
`EVAL_LEDGER_DIR`, `BUILD_STRUCTURES_DIR` and `MC_CLIENT_JAR` name places on the PC; in a container they are set to the
container's places (`compose.agent.yaml`), and the PC's directories behind them are the volumes above.
`RUN_STATS_FILE` is read from `.env` as it is: `off` works, a path on the PC does not (move the
directory with `BOX_CACHE_DIR` instead).

## Differences to know

- **Stopping a run.** Ctrl-C in its terminal, or `docker stop <name>` (`npm run box:ps` shows the
  names), which is sent as Ctrl-C: the agent ends as it does on the PC and frees its lock (0.4 s for an
  agent that waits). The image's first process, `tini -g`, passes the signal to the whole command as a
  terminal does; through `npm run` alone it never reached the agent, which was then killed after 30 s
  with its lock left behind. Killing the terminal's process on the PC does not stop the container.
- **Paths.** What a run prints and records are the container's paths: `/app/runs` is `runs/` of the
  checkout, `/data/memory` its memory directory. A run's record in the statistics names its trace so.
  An eval on its own servers (fw2) prints the PC's paths and writes them into `summary.json`: its
  half on the PC does that.
- **Stopping the box** (`npm run box:down`) cuts the network of every run in it, so it is refused
  while runs are in the box (`-- --force` stops them first). `npm run box:up` leaves a running box as
  it is for the same reason. A run shares the box's processes too (`pid: container:voxelborne-box`):
  when the box's container is stopped by another hand before its runs (Docker Desktop's stop of the
  project, `docker stop voxelborne-box`), every run in it is killed at once with exit code 137 and
  leaves its lock (ctl7: tried with two containers; the next start on that server clears the lock).
- **A lock left behind.** A job in the box checks a lock's holder only if that is in the box too, and
  a job on the PC only one on the PC. A lock whose job was killed on the other side counts as held
  until its file is deleted (`~/.cache/voxelborne/locks/`); the message names the holder.
- **Runs on the PC and in the box at the same time** share the server locks, the ledger, the queues,
  the memory and the statistics, once both sides run this code ([what
  changed](#what-changed-in-the-agents-code)). A run on the PC from a snapshot older than it still writes
  a lock without its machine's name and takes the box's process ids for its own: while such runs last,
  give the box its own ledger and memory (`BOX_LEDGER_DIR`, `BOX_MEMORY_DIR`).
- **The dashboard's port.** A dashboard on the PC and the box's cannot both have 8770: set
  `BOX_CONTROL_PORT` while both run.
- **A model server on the PC** (Ollama at `http://127.0.0.1:11434/v1`, an entry of `llm-providers.json`
  or `BRAIN_BASE_URL`): in the box that address is the box. `npm run box:up` reads the addresses and has
  the forwarder pass their ports on to the PC, so the same address works. The forwarder's ports are
  fixed when the box starts: after adding such a server, `npm run box:down` and `npm run box:up`.
  Without the launcher, name the file and the port yourself (`BOX_PROVIDERS_FILE`, `BOX_OUT_PORTS`).
- **Memory.** The agents' processes use Docker's memory, beside the servers'. On Docker Desktop that
  is the VM's limit (Settings, Resources, or `.wslconfig`).
- **The build pipeline.** `/v1` and the planner run on the PC (`npm run up` starts them when building is
  on) and the box reaches both (ports 8766 and 8768). The planner's way back to the world API of the
  agent's bot is a port the box publishes on the PC's 127.0.0.1 and its forwarder passes on to the
  agent (`BOX_WORLD_API_PORT`, 18770; `npm run up` sets the agent's `AGENT_WORLD_API_PORT` to it): one
  port, so one agent process in the box answers the planner there. Since eyes1 that way is the
  planner's one world API only (a settlement made on its page, one of before the round): the ground of
  a settlement an agent asks for is read by that agent, which fetches the planner's questions over the
  way out (8768) and answers them from its own bots, so every agent process in the box reads its own. The box's ports are fixed when it
  starts: a box started before sw2 is renewed by the first `npm run up` with building on, when no run
  is in it. Tried without a model (sw2): both services answer inside the box, and a listener on the
  port in the box answers from the PC. The dashboard's pipeline view reaches the planner on port 8768.
- **Linux.** `host.docker.internal` is the Docker bridge there, where a port published on 127.0.0.1
  (the servers' RCON, `compose.yaml`) does not answer. Not tried on Linux.
- **The coordinator's tools** (`tools/coordinator/lockrun.ts`, the snapshot runs) start processes on
  the PC as before. From a snapshot, `npm run box -- ...` works like from a checkout: the image is
  named after the checkout's directory, so two code states never run each other's code.
- **Disk.** An image is about 1 GB; images of different checkouts share all but the code's layer.
  `docker image prune` removes the ones a rebuild left behind.

## What changed in the agent's code

Two places, both for files that the PC and containers reach at the same time.

`saveRecord` in `src/stats/store.ts`: a run's record is now appended under the store's lock
(`run-stats.jsonl.lock`, the lock the ledger and the queues use). The store relied on an append being one
write that the file system keeps whole. A disk of the PC does; a directory of the PC shared into Docker
Desktop does not, also between two containers: three containers saving 120 records each at the same
moment kept 182 of 360, with the lock 360 of 360. A save waits for the lock however short the process's
own wait is, and appends without it rather than lose the record if the lock stays busy for 15 s. On the
PC nothing changes but the lock file that exists for a few milliseconds.

`src/brain/memory/files.ts`, the lock and the write that the ledger, the queues, the board, the memory
files and the statistics use:

- A lock file names its machine beside the process id (`<pid> <machine>`), and the lock of another
  machine's process is never taken for a dead one's: it goes when it is 10 s old, as a lock of another
  machine always did. The box and the PC number their processes apart, so each took the other's lock for
  a dead one's and both changed the file at once: the PC and the box raising one counter for 10 s lost 83
  of 573 changes. Now none of 1,337 in 30 s. Code from before reads the new text as no process id and
  leaves such a lock alone.
- A lock that its holder is removing at this moment on the other side reads as busy, not as an error
  (in the box "no such file", on Windows "not permitted": 4 and 2 times in 10 s). If it stays so for the
  whole wait, the error is thrown as it is.
- On Windows, replacing a file waits up to 250 ms for a reader to let go. The PC could not replace a
  file while the box read it (196 of 710 writes failed with EPERM, as a ledger's would while the box's
  dashboard reads it); now none of 357. A write that still fails leaves no temporary file behind.

With the real parts, the PC and the box each saving 150 records and recording 150 model calls from the
same moment on: 300 of 300 records in the statistics, 300 of 300 calls in the ledger. Between two
processes of the PC alone the lock was already right (524 of 524).

## Measured (2026-11-24, Windows 11, Docker Desktop 29.9, WSL 2; eight servers and runs busy beside it)

- **Start.** The first build 40 s, `npm run box:up` with the image built 14 s, a command's own
  rebuild after a code change a few seconds. The forwarder holds 130 MB, the dashboard 150 MB.
- **The way to a server.** A round trip from the box to a port on the PC's 127.0.0.1 through the
  forwarder: 0.5 ms (median of 400; 0.9 ms at the 95th percentile), against 0.04 ms on the PC itself.
  A game tick is 50 ms.
- **Writing a trace line.** A trace line is written at once (`fs.appendFileSync`, so that a crash
  leaves a usable trace). Into a directory of the PC that takes 1.6 ms in the box (median; 2.2 ms at
  the 95th percentile) instead of a few microseconds. Four runs of 2.5 to 5 hours wrote 1.3 to 1.6
  lines a second, 8 or 9 in a busy second (99th percentile), 20 at most: about 2 ms of a second on
  average, 15 ms in a busy one, in pieces of 1.6 ms. Nothing was changed for it.
- **A directory under Windows' Temp** took 47 ms a write (the virus scanner, most likely): keep the
  shared directories out of it.
- **A run.** `t1-wooden-pickaxe` with the brain agent on server 9 from the box: success after 41 s, 5
  model calls, 4 programs of the model run in the box; the server's tick 4.7 ms (6.2 at most). Then
  `npm run agent` with two tasks, a stone pickaxe and a furnace: both finished, 14 model calls, in under
  two minutes. A view of the bot (`look`, 512 x 288) rendered in 0.64 s.

## Checked

In the box, on the date above. First without a Minecraft server (all eight were in use):

- the dashboard from the PC: the page, its files, the state, the live stream, the item icons; a
  request under another host name is refused (421), a write from another origin too (403), and
  nothing answers on the PC's LAN address;
- two processes in the box: both in one list, the second reached through the first's page, its port
  not open on the PC; `docker stop` ends one as Ctrl-C does and takes it off the list;
- `MC_SERVER=3`: server 3 (127.0.0.1:25567), RCON 127.0.0.1:25577, the world `127.0.0.1-25567`, as
  on the PC; the commit, the time zone, the memory and ledger directories;
- a server lock: taken and freed in the shared directory; a second container is refused while the
  first holds it and takes it over after the first was killed;
- the forwarder to a port bound to the PC's 127.0.0.1 only, as the servers' RCON is;
- the container: user `node`, no capabilities, no new privileges, a read-only file system, `.env`
  read-only, no `.env` in the image;
- the unit suite in the box (`npx tsx --test "src/**/*.test.ts"`: 1,830 tests with the line's of the same day, 1,827
  passed, 3 skipped, none failed), the sandbox's among them (`src/body/program.test.ts`: "the sandbox has no way
  out to the host"). One test of the dashboard's list depended on two processes not registering in the
  same millisecond, which a fast disk does; it failed in one of two runs there and has its own clock now;
- stopping: `npm run box:down` is refused while a run is in the box, `npm run box:up` leaves a
  running box and its runs' network as they are, and `-- --force` ends the runs as Ctrl-C does;
- new code (up2): a run's container is built from the checkout at every start. The box's own two
  containers, the forwarder and the dashboard, are renewed by `npm run up` when they are of another
  commit than the checkout and no run is in the box; `npm run box:up` names the two commits and
  leaves the box.

Then on server 9, with the box's dashboard on port 8770:

- an eval run (`MC_SERVER=9 npm run box -- npm run eval -- -s t1-wooden-pickaxe -a brain`): RCON and the
  game through the forwarder, the scenario's setup, success; its lock in the PC's lock directory under
  the box's name and gone at the end; its trace in `runs/`; its record in the PC's statistics with the
  commit; its model calls in the ledger as an eval run's; the run in the dashboard's list while it ran;
- `npm run agent` with a task: the plan, the queue and the budget in the dashboard, the live stream, the
  trace's download, the overlay with item icons; a second task given from the PC through the dashboard
  (and refused from another origin), taken and finished; `--list` in the box; its memory on the PC
  (`knowledge.md`, `profile.md`, places, plans, queue, journal);
- the dashboard in a browser: the Agents view with the agent's hotbar and health, the Runs tab with all
  the PC's earlier runs;
- `docker stop` of the agent: ended as by Ctrl-C in 0.4 s, the lock freed, off the list; and a lock that
  a killed run left is taken over by the next one;
- the bot's own view rendered and written as a PNG;
- after the line's LLM providers came in (llm1 to llm4): the image with their packages, a providers file
  mounted and its entry read in the box, the port of its server on the PC added to the forwarder and
  reached, and the line's own live check of a provider (`src/brain/llm/cacheCheck.ts`) from the box: two
  calls, the second read from the cache.

Not checked: the same scenario on the PC beside it for comparison, two agents in two containers on one
team board, and Linux.
