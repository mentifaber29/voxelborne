# Round fw2: an eval in the box makes its servers on the PC

The owner, 2026-12-04, on fw1's gap ("in the box there is no Docker, so an eval there runs on the
pool server the old way"): "yes, build the follow-up round, so that it works in the box too". His agents
normally run in the box, so fw1 as it stood missed his usual case: `npm run box -- npm run eval --
-s z1-dragon-from-nothing ...` still set the bot down by command in a pool server's old world.

## 1. Why the box cannot do it itself

The box is the container the agent's process runs in: an ordinary user, a read-only file system,
no capabilities, and no Docker socket. A Minecraft server is a container too, and to make one a
process must reach Docker. A box that reached Docker could start any container with any mount, so
it would no longer hold a program of the model that got out of its sandbox. The box stays as it is.

## 2. The change

`npm run box` itself runs on the PC. For an eval it now starts the eval in two halves
(`src/eval/boxRuns.ts`):

- **On the PC:** the eval's own command (`src/eval/cli.ts`), told by `BOX_EVAL_REQUEST` that its
  runs go into the box. It does what fw1's eval does on the PC: makes a test server for each lane or
  run (`ownServers.ts`, `testServers.ts`), holds its lock, stops it, keeps a whole run's world
  beside its trace, prunes old worlds, writes `summary.json`. It runs no program of the model and
  needs no model key.
- **In the box:** each run, `node --import tsx src/eval/worker.ts --task <file> --result <file>` in a
  container of the box's agent service (`docker compose run --rm --no-deps agent ...`, the variables
  passed on as for every command of the box). The task (scenario, agent, the test server, the
  seed, the trace's path as the box sees it) is a file under `runs/`, the result another; both are
  gone when the run is. `runs/` is the one directory of traces the box and the PC share, so
  `--out` outside it is refused.

Around it:

- `src/container/portForward.ts`: the box's forwarder passes on both ports of every test server
  (25801 to 25808, 25901 to 25908) besides the pool's. `forwardCli.ts` writes the ports that go out
  into its ready file; a box started before fw2 has only a date there, and the eval refuses with
  what to do (`npm run box:down`, then `npm run box:up`). No connection is opened to tell.
- `src/server/testSlots.ts`: the slots, names and ports on their own, so the forwarder's process
  reads them without the Docker and lock code of `testServers.ts` (which exports them as before).
- `src/eval/ownServers.ts`: where a run's process runs is a `RunStarter` (`forkedRun` on the PC,
  `boxedRun` in the box); output, the stop and the result's fallback are shared.
- `src/eval/worker.ts`: the file mode beside the channel of `fork()`; it acts only as a main module.
- The image is built once before the first run, not by every run.
- A server that is named (`MC_SERVER`, ports in the shell, another host, `--resume`; `-e
  MC_SERVER=3` counts) sends the whole command into the box as before fw2. Every command of the box
  that is not `npm run eval` goes as before.

## 3. Tests

Unit, each file alone: `src/eval/boxRuns.test.ts` (4, new: which command is an eval's and what the
PC's half is told; paths; the forwarder's ports and a box of before; a run's files, the docker
arguments, the result back, no answer, a stale answer, a trace outside `runs/`),
`src/container/portForward.test.ts` 9, `src/container/box.test.ts` 13, `src/eval/ownServers.test.ts`
12, `src/server/testServers.test.ts` 10, `src/eval/eval.test.ts` 28. `tsc --noEmit`: clean.

Live, 2026-12-04, on this Mac beside two whole runs on pool servers 1 and 3, from the worktree, the
box on port 8775, no model:

| Command | What happened |
| --- | --- |
| `npm run box:up` | image built, box and dashboard healthy; the ready file names the 16 test ports. |
| `npm run box -- npm run eval -- -s t1-wooden-pickaxe -a script` | test server 1 made on the PC, the run in a container of the box: success after 34.5 s; the server gone afterwards; 74 s in all. |
| `npm run box -- eval -s z1-dragon-from-nothing -a smoke --out runs/fw2-check` | a server of seed -9166907985513749557, the bot joined at (25, 64, -51) with no command sent (`fresh_world`, `joined_as_player`, no `rcon` record), the run over after 6.1 s; the world with that seed in `level.dat` beside the trace; `summary.json` with the PC's path; 43 s in all. |
| the same with `-a idle`, SIGINT to the terminal's process group after 25 s | the run's container ended (exit 130), the server and its lock gone, the world kept, no task file left. The run reads `harness_error ... ended (exit code 130) before it reported a result`, as a run cut on the PC does. |
| `MC_SERVER=1 npm run box -- --no-build eval -s t1-wooden-pickaxe -a script` | the whole command in the box as before: refused there, server 1 being another eval's. |
| `npm run box -- eval ... --out /tmp/fw2-out` | refused, with the directory to use. |

The two whole runs in progress: tick averages as before (7 and 12 ms); one P99 of 682 ms in the
run on server 1 within the 40 minutes of these checks.

## 4. Open

- **The Control page's runs** (`src/supervisor/runs.ts`): they name a pool server and run whole in
  a container, so a whole run started there is set down by command in that server's world. The
  supervisor reaches Docker and could be the PC's half; its runs are tracked as containers, which
  is why this is not a line's change.
- **Not run:** a run with a model through the box; `-p` with two servers from the box; Windows
  (the paths are made with `path.relative` and written with forward slashes; untried).
- **A kill of the PC's half** (not Ctrl-C) leaves the run's container playing until its server is
  taken down by the next job that claims the slot: a file is no channel that breaks. Closed in
  `docs/phases/fw3.md` (the server's guard stops the labelled container), as is the first point
  above (the Control page's runs).
- **Server tests from the box**: not asked for, not built.
- **`BRAIN_PROFILES_DIR`** and other settings that name a directory of the PC mean a path of the
  container in the box, as before fw2 (the image has `profiles/`).
