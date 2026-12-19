# Plan: runs recorded from the bots' view, and a run's start against the supervisor's short locks

Status (2026-12-08): part 1 is **built for the server an eval makes for one whole run** (round rec1,
[`../phases/rec1.md`](../phases/rec1.md): `EVAL_RECORD=players`, the third way below, with points 1,
2 and part of 4 of "To find out first" answered there). The rest is as written: a pool server's
recording mode at a reset, the page's setting, and part 2.

Status (2026-11-26): **not built. For the main session**, on the line, where the pool's own files
(`compose.yaml`, the servers' data directories, the eval's and the coordinator's code) can be changed
and tried; not for the dashboard's session. This file was written on the working
branch of the dashboard's redesign.

It closes the two questions stage 6 of [the dashboard's plan](dashboard-control.md) left to the owner
([docs/phases/ctl4.md](../phases/ctl4.md), sections 7 and 8).

## What the owner wants (2026-11-26)

- **His bot runs are recorded from the bots' view**, each bot followed wherever it goes, **never a
  fixed point or area**. (He had taken the ServerReplay mod to record "the whole server, whatever is
  loaded"; it has no such mode, and a bot's own recording is what comes closest: everything in its
  view distance, through every dimension.)
- The best solution, not the one that fits the supervisor's limits: files of the pool's servers and
  the runs' own code may be changed for it.
- Unchanged from 2026-11-21 (`compose.yaml`'s comment): no files are made until he wants them. So
  recording is something that is switched on, per server or per run; whether "on" becomes the
  default for his full runs is his to say (decisions, below).

## What is there today

- The mod is installed on every pool server that is Fabric with ServerReplay (`compose.yaml` pins
  `server-replay:3.3.1+1.21.11`); it records nothing by itself.
- On the working branch (stage 6, not on the line): the page can record **a chunk area** of a server
  (start, stop, list) and has "Record this run", which records an area of at most 17x17 chunks
  around the run's start in the overworld. A bot that walks away, or goes to the Nether, is out of
  the picture: for a z1 run that is nearly all of it. The supervisor stops such a recording by RCON
  after the run, under the server's lock, with a file of its own to remember it by
  (`src/supervisor/recordingKeeper.ts`): all of that exists because a chunk area never ends by
  itself.
- Nothing records a coordinator's run (`z1run.sh`, `lockrun.ts`): those do not go through the page.

## What is known of the mod, and how

| | How it is known |
| --- | --- |
| Two kinds of recording and no third: a **player's** (what that player's client is sent: its view distance, every dimension, one file a player) and a **chunk area's** (a fixed area of one dimension) | read in the mod's source at 3.3.1 and checked against the installed version (ctl4.md, section 1) |
| `replay start players <targets>` needs the player online; answers `Successfully started N recordings` or `Failed to start any recordings`. `replay stop players <targets> [save]`, `replay stop all`, `replay status`, `replay reload` | read in the source; **not tried** |
| A player's recording **ends by itself when the player disconnects**, and is saved. At the server's stop every recording is saved; after a killed JVM it is rebuilt at the next start (`recover_unsaved_replays` true in the pool's config) | read in the source; the save at a server's stop **seen live** for a chunk area (server 9) |
| The mod can record by itself: `automatically_record` with a `player_predicate` in `config/server-replay/config.json` of the server's data directory (the pool's: `false` and `{"type":"none"}`); `chunks` there lists areas started at the server's start | the fields read in `server-data-9`'s file and in the source; **which predicates exist was not read**, and none was tried |
| Limits in the same file: `max_duration` (`0s`) and `max_file_size` (`0 B`), both off | read in the file |
| Files: `recordings/players/<uuid>/<date>.mcpr`, `recordings/chunks/<name>/<date>.mcpr` beside `config/`; ReplayMod's format | read in the source; the chunk path **seen live** |
| The commands work over RCON (op level 4), start and status of a chunk area answered as the source says | **tried live** on server 9, 2026-11-26 |
| A chunk recording of 9 chunks for three minutes: 79 KB. **How large a bot's recording of hours gets, and what it costs the server's tick, is not known** | to measure |

## 1. Recordings from the bots' view

### Three ways, and the one to take

1. **The run starts it**: after its bot joined, the run (which holds the server's lock and speaks
   RCON already, `src/eval/runner.ts`, `src/eval/agents/spawn.ts`) sends `replay start players
   <bot>`. No file is written, and it works for the coordinator's runs. Against it: every place a
   bot joins needs the call (a team's bots, sub-agents that join later, a bot that rejoins after a
   kick), `npm run agent` has to speak RCON for it, and a call that is missed is a bot that is not
   recorded with nothing saying so.
2. **The mod records by itself, switched by its config, per run**: before a run its config is set to
   record and `replay reload` is sent under the lock; after the run it is set back. No call at a
   join. Against it: a file of a running server is written twice per run, the "set back" is one
   more thing that can be left undone (the supervisor's review of stage 6 found eight ways a
   recording could outlive its run), and it needs RCON before and after.
3. **The mod records by itself, as a setting of the server, written while the server is down.**
   The config says "record every player who joins" from the server's start; nothing is sent to the
   server and nothing is set back while it runs.

**Take the third.** A pool server holds one run at a time (its lock), so "every player who joins" is
that run's bots: the one bot of a z1 run, a team's bots, and every sub-agent, with no list of names.
Each recording ends when its bot leaves, so nothing has to stop it and nothing can be left running.
It needs no RCON at all, so no lock is taken for it and question 2 below does not arise for
recordings. And the moment to switch it is there already: **the owner's rule is a fresh world for
every full run, and the reset has the server stopped**; that is when the file is written.

### What to build

- **A server's recording mode**: `off` (the mod not installed), `installed` (as today: records
  nothing by itself; the card's chunk areas work), **`players`** (the mod records every player who
  joins).
- **One function that writes it**, in `src/server/` so that the pool's commands and the supervisor
  share it: reads `server-data-<n>/config/server-replay/config.json`, changes only
  `automatically_record` and `player_predicate` (and the limits, if decided), writes it back;
  refused while the server's container runs, and done under the server's lock. The path is the
  pool's constants; nothing of a request is in it. A server that never ran has no such file yet:
  find out whether the mod fills in what a file leaves out, else the server is started once first.
- **For the coordinator's runs**: his reset (`reset-world-inner.sh`, outside the repository) calls
  it between the stop and the start, by a small command of the pool (`npm run servers:replay -- <n>
  players|installed`, or an option of a reset that moves into the repository with this). Which runs
  get it is one line in `z1run.sh`.
- **For the page** (the working branch's supervisor): the server's ServerReplay setting gets the
  third value (`src/supervisor/settings.ts`, the Configure panel, presets' server settings). It is
  applied where a start is prepared and at "Reset world", both with the container down; the card
  says "records every player" and, when the file is not yet what the setting wants, "applied at its
  next start" (it is a file, not a variable of the container: compose's hash does not see it, so
  the "its next start makes the container again" line of ctl1d does not cover it). **"Record this
  run" as an area goes** from Launch and the presets, with the supervisor's stop of a run's
  recording; the card's chunk areas stay for what they are good for (one place, a build).
- **What becomes of the files**: a bot's recording of hours on eight servers fills a disk. The
  recordings follow the world: at a reset `recordings` becomes `recordings.prev` and the
  `recordings.prev` before is deleted, exactly as `world.prev`. A server then holds the recordings
  of its run and of the run before, and a dead run's recording is there as long as its world is.
  The reset's question on the page names both deletions.
- **The run's record names its recording** (later, with the run statistics): the bot's uuid and
  the file's time are enough to find it.

### To find out first (an hour, on a free server, before anything is built)

1. Which `player_predicate`s 3.3.1 has (its source: the config's predicate types), and the exact
   JSON for "every player". If the owner's own account is not to be recorded when he watches: the
   predicate that leaves a name or an operator out.
2. That a config with `automatically_record: true`, written while the server is down, records a bot
   that joins after the start, with no command; and what the file must hold at least.
3. One real run recorded: **the file's size per hour** and **the server's tick and CPU with and
   without it** (`tools/coordinator/cpuprobe.mjs`; the CPU gate of the owner's runs is the measure).
   This decides whether "on for every full run" is affordable on eight servers at once.
4. What a recording does when the bot dies and respawns, changes the dimension, is kicked and
   rejoins (one file or several), and when the server is stopped or dies (the Watchdog crash of
   server 2 on 2026-11-26 is the case to think of).
5. That the recording opens in ReplayMod and shows what is wanted (the bot's surroundings, the
   camera free in them).

### The owner's to decide

- **On for every full run, or switched on per run?** (After the measurement of 3.)
- **How long recordings are kept**: with the world (proposed above), or by a size per server.
- **A limit as a net** (`max_duration` a little over a scenario's time limit, or `max_file_size`),
  or none.
- **His own account**: recorded when he joins to watch, or left out.

## 2. A run's start against the supervisor's short locks

**What happens today** (read on the working branch; the same code is the line's):

- `npm run eval` on one server (`src/eval/cli.ts`, `runSequential`) and `npm run agent`
  (`src/brain/cli.ts`) **end at once with code 2** when the server's lock is taken.
- The eval's parallel path leaves a server out that was taken meanwhile and goes on with the rest.
- The coordinator's `tools/coordinator/lockrun.ts` **waits already**: it tries again every 15
  seconds, without end. A run started through it is not lost to a short lock of the supervisor's,
  only delayed. How much this part matters is therefore a question of how the owner's runs are
  started (`z1run.sh` is outside the repository): through `lockrun.ts`, hardly at all.

The supervisor takes a server's lock for moments of its own: the difficulty before a run it starts,
the mod's status on a click (62 ms, measured on server 9), a chunk recording's start and stop. Each
is rare and short, but a start by `npm run eval` or `npm run agent` that meets one ends, and from
the page that cannot be ruled out.

**The change.** A start that finds the lock held by a job of the supervisor's **waits and tries
again** instead of ending: every second for 20 seconds, then it ends as today. The supervisor's jobs
say so in the lock (`job` begins with `supervisor: `). Not for `supervisor: reset world of server
<n>`: that one holds the lock for the whole reset, and a run must not start into it; it ends at
once, as today. Any other holder: as today.

**Where.** One function beside `ServerLock.acquire` in `src/server/lock.ts` (so that the two callers
do not each grow a loop), used by `src/eval/cli.ts` and `src/brain/cli.ts`; `lockrun.ts` stays as it
is. A line on the console while it waits ("server 6 is held by the supervisor for a moment (replay
status): trying again"). Tests with the lock's own test probe: a supervisor's lock that goes within
the wait (the start goes on), one that stays (ends with code 2 after the wait), a reset's and
another job's (end at once).

With part 1 built, the supervisor takes a lock for recordings only at the card's chunk areas and the
status click; the difficulty's step stays.

## Order, and what it touches

1. The hour of finding out (part 1), on a free server, with the owner's go for that server.
2. Part 2: small, the line's code only, with its tests.
3. Part 1 on the line: the function, the pool's command, the reset's call; one z1 run recorded and
   looked at.
4. Part 1 on the page: only once the working branch is on the line (the supervisor's setting, the
   card, the reset's recordings, "Record this run" as an area taken out), by the dashboard's rules
   (fixed actions, closed sets, the file written only with the container down).

Not part of this, and still open in [the dashboard's plan](dashboard-control.md): the memory check
that counts against Docker's total, the limit of eight servers that is in no code, and the working
branch's own way onto the line.
