# Evals and replays

An eval measures the agent: a fixed task, a start that can be repeated, and a result that code
checks. This is how the project finds out whether a change helped, and how the complete runs to
the dragon were made.

## What an eval run is

A **scenario** is a task in words, a start (a place, a kit of items), a condition that says when
it is done, and a budget of seconds and model calls. An **agent** is who plays it. One run puts
one agent into one scenario and ends as success, failure or timeout, decided by the condition on
the world, never by the model's word.

```bash
npm run eval -- --list
```

lists both. There are about 140 scenarios, from "craft a wooden pickaxe" to the whole game. Their
ids start with a family, among them: `t` tools, `n` Nether, `e` ender pearls and the stronghold,
`g` the End fight, `w` tasks and chat, `bw` building, `z1` whole runs.

| Agent | What plays |
| --- | --- |
| `brain` | The agent that `npm run up` starts, with an eval's own defaults (no sub-agents, no personality). |
| `director` | The same, with a fresh conversation for each milestone. |
| `script` | Hand-written programs for some scenarios, no model: shows what the body can do, and costs nothing. |
| `smoke`, `idle` | Self-tests of the harness. |

## Running one

```bash
npm run eval -- -s t1-wooden-pickaxe -a brain
```

- **Where it runs.** The eval makes a Minecraft server for itself and removes it afterwards, so
  it never touches a world you keep, your singleplayer world least of all. Docker needs room for
  one more server, about 3.8 GB, and `.env` needs `MC_EULA=TRUE`, as for every server the project
  starts.
- **More runs.** `-n 5` runs it five times, `-p 2` two side by side, each on its own server.
- **A named server.** With `MC_SERVER=3` in front, it runs on that pool server as it is.
- **Without a model.** `-a script` plays the scenarios it has hand-written programs for,
  `t1-wooden-pickaxe` among them, with no model and no key: a good first check that Docker and
  the harness work.

> [!WARNING]
> An eval with a model costs money, and the dashboard's spending limit does not stop it: a
> scenario's own budget does. `npm run eval` also runs the agent as a process on your PC, not in
> the container. To have the runs in the container, put `npm run box --` in front:
> `npm run box -- npm run eval -- -s t1-wooden-pickaxe -a brain`.

## A whole run

`z1-dragon-from-nothing` is the whole game: a new player with an empty inventory, until the
dragon is dead and the bot is home through the exit portal.

```bash
npm run eval -- -s z1-dragon-from-nothing -a brain
```

- Every run gets a server with a new world of a random seed, and the bot joins at the world's
  spawn as a player does. No command sets it up.
- The budget is ten hours and 3,000 model calls. A run is stopped after four hours if it was never
  in the Nether and saw no lava lake, and after eight hours without 7 blaze rods and 12 ender
  pearls unless it was in the End. Most successful runs took between three and a half and five hours.
- The agent sees only what a player would (`vanilla` perception).
- When the run is over, the world is kept beside the trace (the newest ten, `EVAL_KEEP_WORLDS`).
  `EVAL_WORLD_SEED` names the seed, to play the same world again.
- With `EVAL_SPAWN_CHECK=on` a world whose spawn lies mostly in ice, snowy mountains, desert,
  jungle or badlands is thrown away before the agent starts, and the run gets a new one (five at most). The
  runs in the cloud do this unless told otherwise.

In the newest measurement (30 December 2026, eight hours a run) 12 of 24 whole runs finished the
game. How often it works depends much on the model: the [model comparison](./benchmarks/models.md)
shows it, with what a run costs.

## What a run leaves

Everything goes to `runs/<time>_<scenario>_<agent>/`:

| File | Content |
| --- | --- |
| `run-01.jsonl` | The trace: every model call, program, result, event and check, one record a line. |
| `summary.json` | The outcome of each run. |
| `run-01.world/` | A whole run's world as it ended. |

While it runs, an eval serves the same [dashboard](./dashboard.md) as an agent, on a free port it
does not print: the container's page lists a run in the container (`npm run box --`), and
`npm run control` on your PC one that runs on the PC. Afterwards the dashboard's
**Run statistics** view compares runs: milestones reached, deaths by cause, progress over time.
The statistics are kept outside the repository, in `~/.cache/voxelborne`:

```bash
npm run stats -- list
```

`npm run stats -- remove <id>` takes a run out, and `npm run stats -- backfill runs` reads traces
in again. A run started with `--check` leaves no record: use it for a run that only tries
something. Runs that are to be shown on the [Benchmarks](./benchmarks/index.md) pages are written
there with `npm run stats -- export` ([Data and evidence](./benchmarks/data.md#adding-runs)).

## Replaying a run

**In the dashboard.** The **Replay** tab of a running agent plays a trace file back: the hotbar,
the plan and what the agent was doing, on a timeline you can scrub.

**As a recording of the game.** A whole run can be recorded from the bot's view, with the
ServerReplay mod that the project's servers carry:

```ini
EVAL_RECORD=players
```

The recording lands beside the trace when the run is over (`run-01.replay/`), one file for the
whole run, in the format of [ReplayMod](https://www.replaymod.com/), where you can watch it and
export a video. A run whose server is killed leaves no recording.

**As a video with the overlay.** This lays the agent's hotbar, the armour it wears, its current
step, the chat's lines and a boss's health bar (read from the recording) over a video that you
exported from ReplayMod (its renders have no HUD and no chat of their own; `--no-gear` leaves the
armour out, `--no-boss` the boss bar):

```bash
npm run overlay -- video.mp4 --trace runs/<run>/run-01.jsonl --replay <recording>.mcpr
```

The result is `runs/overlay/<name>.mp4`. It needs ffmpeg and Chrome, Chromium or Edge on the
machine, and the dashboard built there once (in `pipeline/ui`: `npm ci`, then `npm run build`).
The item icons and the chat's font are read from your own Minecraft client (version
1.21.11); without it the items are tiles with names and the chat is in a system font.

## The arena

The arena is a repeatable fight in a Nether fortress, at several levels and as short drills, with
drills against drowned in a lake too, to measure how the agent fights and flees:

```bash
npm run arena -- easy
```

`npm run arena` alone lists the levels and drills. `npm run arena:lives -- <run directory>` prints
a finished run again, life by life.
