# Round fw1: tests on servers of their own; every eval run in a new world

The owner, 2026-12-04, after three whole runs that had been started on pool servers the old way:
a whole run is to start "like a completely normal player, in a random-seed world that has never
been loaded before", with nobody setting the bot down by command: "I see no reason why a new world
shouldn't simply be taken for every run; I'm not interested in what the world is, but in what the
agent fails at, and at most I only need the world's info to reconstruct something for the fix".
And for the tests: "yes, build it in like that ... and also that my eval runs can then always run
in fresh new worlds."

## 1. How it was

- **The eval** played on a pool server as it stood (`MC_SERVER`, default 1): a world of the seed
  `mcagent-eval` (`MC_SEED` in `.env`) that every earlier run and test had played in. A run's start
  was made by command (`prepareBot`, `src/eval/setup.ts`): survival mode, inventory and effects
  cleared, `spreadplayers` to a random cell of a grid, time and weather set, health and food
  filled, the spawn point set. The End was reset only by the End-fight scenarios; a fresh world for
  a whole run was made outside the eval (the supervisor's reset, a coordinator's script).
- **The server tests** (`src/**/*.itest.ts`) ran on the same pool servers, built their arena into
  the sky at (8200, 200, 8200) and laid their recorded places into those worlds, and set time,
  weather, difficulty and inventories by command. Some use real places of the seed, so the seed was
  a setting that must not be changed, kept in `.env`.

## 2. What it is now

Three parts, one round.

**The tests' seed is the code's.** `TEST_SEED = "mcagent-eval"` in `src/server/pool.ts`. `MC_SEED`
is the seed of a pool server in normal use only; `.env.example` and `compose.yaml` leave it empty,
which is a random world. The supervisor's own default for a pool server it makes stays `TEST_SEED`.

**Test servers** (`src/server/testServers.ts`). A runner makes the server it runs on and removes
it afterwards; it never touches one it did not make.

| | |
| --- | --- |
| Slots | t of 1 to 8 |
| Compose project, container | `voxelborne-test-<t>`, `voxelborne-test-<t>-mc-1` (the pool's `compose.yaml`) |
| Data | `server-data-test-<t>/` of the main checkout, deleted with the server |
| Ports | game 25800 + t, RCON 25900 + t |
| Lock | the game port's, held from before the server is made until it is gone |
| Room | one more only if it fits into Docker's memory beside the pool and test servers that are up |
| Leftovers | a slot whose lock is free and that has a container or data: cleared by the next claim, or `npm run test:servers -- clear` |

- `npm run test:body`: all server tests on one test server (the tests' seed, difficulty `easy`).
- `npm run test:shards [-- --servers <count>]`: spread over several, by default as many as fit, at
  most four.
- `npm run test:file -- <file> [...]`: the files named, the same way (new; it stands where a
  single file under `lockrun.ts` stood).
- `--keep` on any of them: the server stays up for the next run with `--keep` (its world is then
  no longer new).
- `npm run test:servers [-- clear]`: what exists; `clear` removes every one no job holds.
- A test file started on its own (`tsx --test x.itest.ts`) is refused unless its port is a test
  server's (`loadEvalConfig`, for a process whose script is an `.itest.ts`).

**The eval on its own servers** (`src/eval/ownServers.ts`, `src/eval/cli.ts`).

- A **whole run** (`freshWorld: true` on the scenario: `z1-dragon-from-nothing`, `z1-first-100`):
  each run gets a server with a world of a random 64-bit seed. The bot joins at the world's spawn
  (`joinAsPlayer`): no command at all before the agent starts, and none after it (the success's
  advancement is not revoked: the world is the run's own). The trace has `fresh_world {seed}` and
  `joined_as_player {x, y, z, timeOfDay}`. When the run is over the server is stopped and its
  world moved to `<run directory>/run-NN.world`, with `run-NN.world.json` (seed, outcome, trace).
  Under one output root the newest `EVAL_KEEP_WORLDS` worlds stay (default 10; `all`). `--origin`
  is refused (there is no spot to choose), `--keep` is ignored.
- **Every other scenario**: one test server per lane with the tests' seed and the start by command
  as before; a lane's server is given back when its runs are done, and a new one is made after a
  run that ended as a harness error or disconnected. `-p K` is K lanes; a lane that gets no server
  gives its run to the others.
- **A named server is used as it is**, the way every eval ran before: `MC_SERVER` set (shell or
  `.env`), `MC_PORT` or `RCON_PORT` in the shell, an `MC_HOST` that is not this machine, `--resume`
  (the world to go on in is that server's). And where there is no docker program at all, which is
  the box: the pool server the host started.

The supervisor's two test programs start the same commands; `test-shards` passes the number of
servers chosen as the number of test servers (it had passed their numbers).

## 3. Decided here (the owner had left them open)

- Names: `test:file`, `test:servers`, `--keep`, `EVAL_KEEP_WORLDS`, `freshWorld`.
- Whole runs use the same slots as the tests (one kind of throwaway server, one count of memory).
- The box: no Docker there, so no test server. An eval in the box goes the old way on the pool
  server; the server tests do not run there.
- A whole run's world is kept by default, ten of them: a world of a 4-hour run is some hundred MB.

## 4. Tests

Unit (each file alone; the suite was not run beside the three whole runs in progress):

- `src/server/testServers.test.ts` (10, new): slots and ports, the refusal's text, the guard for a
  test process, the compose environment, the data directory's guard (never outside
  `server-data-test-<t>`; a link is unlinked, not followed), the memory count, claim and release
  with a fake Docker (lock before the server, leftovers cleared, `--keep`, no room, Docker down).
- `src/eval/ownServers.test.ts` (12, new): named or not, no docker program, lanes on short
  scenarios, a server and a seed per whole run with the world kept, no room for a second server, no
  server at all, a new server after a harness error, a stop, `--keep`, the kept worlds' pruning.
- `src/server/testBody.test.ts` (3, new): the arguments, a test file's environment.
- `src/supervisor/programs.test.ts`: 16 of 17; the red one (`taskkill` by its full path) is red on
  `0213b378` too, on macOS.
- Green beside them: `src/server/pool.test.ts` 16, `src/supervisor/settings.test.ts` 8,
  `src/supervisor/config.test.ts` 6, `src/supervisor/stage7Http.test.ts` 5,
  `src/supervisor/pool1.test.ts` 3, `src/eval/eval.test.ts` 28, `src/eval/parallel.test.ts` 8,
  `src/container/box.test.ts` 13. `tsc --noEmit`: clean.
- All 60 unit test files of `src/eval`, `src/server`, `src/supervisor`, `src/container` and
  `src/core`, one after the other: green but for three tests that are red on `0213b378` as well
  (`programs.test.ts` above; `boxControl.test.ts` "the state: up, partly, down ..."; and
  `supervisor.test.ts` "stop and remake are refused while the lock is held ..."). The body's and
  the brain's unit tests were not run: fw1 changes nothing there.

Live, 2026-12-04, on this Mac beside two whole runs on pool servers 1 and 3 (pool server 2
stopped for the room; Docker's memory holds three servers here):

| Command | What happened |
| --- | --- |
| `npm run test:file -- src/body/woodReserve.itest.ts` | test server 1 made (25801), the file run on it, the server stopped, container and data gone. The file itself: 0 of 1, `oak_planks 14 !== 20`, red since 9w ("the early_gear reflex makes doors of the planks during the test", `docs/phases/9w.md`). |
| `npm run test:file -- --keep src/body/inWall8d.itest.ts src/body/breathRespawn.itest.ts` | 4 of 4; the server stayed up, `npm run test:servers` listed it with its seed. |
| `npx tsx --test src/body/inWall8d.itest.ts` (port 25565 by `.env`) | refused, with the commands to use. |
| `npm run eval -- -s t1-wooden-pickaxe -a script --keep` | took the kept test server, success after 31.9 s. |
| `npm run test:servers -- clear` | container removed, data deleted. |
| `npm run eval -- -s z1-dragon-from-nothing -a smoke` | a server with seed -5021543703708682467; the bot joined at (3, 77, -3) with the world 111 ticks old; `fresh_world` and `joined_as_player` in the trace, no start command; the run ended after 6.3 s (the smoke agent takes a log and claims); the world with that seed in its `level.dat` beside the trace, the server gone. |

## 5. Open

- **Not run:** `npm run test:body` and `npm run test:shards` whole (the suite, kept away from the
  runs in progress); `-p` with two servers at once; a whole run with a model in its own world; a
  Ctrl-C in the middle of a live eval (the unit test covers the order); Windows.
- **Not looked at:** a pool server started with `MC_SEED` empty (the image's own behaviour; the
  test servers always get a seed).
- **The box** cannot make a test server (no Docker): AGENTS.md, section 14. For whole runs in the
  box in a new world the host would have to make the server (the supervisor reaches Docker).
  Built the same day for `npm run box`: `docs/phases/fw2.md`.
- **The dashboard's Control page** still asks for pool servers for the two test programs. Its
  eval runs play in new worlds since `docs/phases/fw3.md`, which also has the guard for a job
  killed outright.
- **The series files** (`*.series.ts`) run on pool servers as before.
- **`--resume`** of a whole run in its own world: the server is gone. Its world is beside the
  trace; laying it back into a server is not built.
- A whole run's first minutes are now a player's: wherever the world's spawn is, at whatever the
  ground is there. Runs before fw1 began at a random spot of one seed by day with full food, so
  times and first deaths of before and after are not one series.
- A run mode for many whole runs at once (the fastest kept, personalities per run) is not this
  round; `-n` and `-p` with `freshWorld` are its ground.
