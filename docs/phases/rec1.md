# Round rec1: a whole run's server records its bot with ServerReplay

The owner, 2026-12-08, about the runs in the cloud (round cloud1): the runs are to be recorded with
ServerReplay ("then have these recorded with serverreplay"), and the recordings are to be with
the run's other data, for the videos made later with the dashboard's overlay.

The mod has been on every pool server since 2026-11-21 and recorded nothing
(`automatically_record: false`). [`docs/plans/replay-bot-view.md`](../plans/replay-bot-view.md) had
the plan (2026-11-26) and an hour of finding out first; this round is that plan's third way for the
one case that needs no reset of a pool server: the server an eval makes for one whole run (fw1).

## What was found out (ServerReplay 3.3.1+1.21.11)

From the installed mod and a trial on a test server:

- The predicates of `player_predicate` are `all`, `none`, `has_name` (`names`), `has_op` (`level`),
  `has_uuid` (`uuids`), `in_team`, `is_fake`, and `not`, `or`, `and` over them. "Every player" is
  `{"type": "all"}`.
- A config with `automatically_record: true` and that predicate, written into a new data directory
  before the server's first start, records a bot that joins, with no command: the server's log
  says `Starting replay for EvalBot` at the join.
- `max_duration: "1m"` with `restart_after_max_duration: true` ends the recording after a minute
  and starts the next: `Stopped recording replay EvalBot, past duration limit 1m`, `Restarting
  replay for EvalBot`, `Successfully saved replay EvalBot to ./recordings/players/<uuid>/<time>.mcpr`.
- A recording that is being written is a directory `<time>.tmp/`; a finished one is the file
  `<time>.mcpr`. A minute of a bot standing at a new world's spawn (view distance 10) is 3.1 MiB,
  most of it the chunks sent at the start of a piece.
- When the bot leaves, its recording is saved (the second piece of the trial was whole after the
  run's process had been ended by a signal).

Not found out: the size of hours of a bot that travels, what the recording costs the server's
tick, and that a recording opens in ReplayMod and shows what is wanted (points 3 and 5 of the
plan's list). The first whole run recorded will say.

## The change

- `src/server/replayRecording.ts`: `recordSetting` reads `EVAL_RECORD` (`players`, else off) and
  `EVAL_RECORD_PIECE` (a time such as `30m`); `replayConfig` is the mod's whole config as it
  writes it itself, with the recording on; `writeReplayConfig` writes it into a data directory;
  `keepRecordings` and `keepServerLog` move a stopped server's `recordings/` and
  `logs/latest.log`; `recordingsSettled` waits until no file under `recordings/` has changed for
  eight seconds (ten minutes at most).
- `src/server/testServers.ts`: a claim can carry `record`; `startTestServer` writes the config
  between the directory's making and the container's start. The release waits for
  `recordingsSettled` before it stops a server that has recordings: `docker compose down` kills the
  container ten seconds after it told it to stop, and a long recording takes longer to pack.
  `tidyTestServer` keeps the recordings and the log beside the world it keeps
  (`besideWorld`: `run-NN.world` → `run-NN.replay`, `run-NN.server.log`), so the job's own release,
  the guard of a job that was killed and a later claim of the slot all do the same.
- `src/eval/ownServers.ts`: a whole run's claim is told to record when the setting says so; a
  short scenario's never (its world is the tests', not a run to record). The console says that
  the server records and, at the end, how many recordings of what size were kept, or that none was.

`compose.yaml` is not touched, so no pool server's container is made again.

## Tests

- `src/server/replayRecording.test.ts` (6): the setting; the config; written for players only;
  the recordings and the log beside the world, unfinished pieces included; the wait until the
  mod has stopped writing, and its giving up; a claim with a recording writes the config before
  the server starts and its release keeps recordings and log.
- `src/eval/ownServers.test.ts`: a whole run's claim is told to record with the setting, not
  without it, and a short scenario's never.
- `npm run typecheck` clean. `npm test`: 4,856 of 4,865 passed, 4 skipped, 5 failed. Three of
  the five fail at the commit before the round too, on this machine with the owner's agent and
  box running (`supervisor.test.ts` "stop and remake are refused while the lock is held",
  `programs.test.ts` "the guard and taskkill", `boxControl.test.ts` "the state"); the other two
  (`lavaHandover10z.test.ts`, `vines19f5.test.ts`) passed when run alone.

## Tried (macOS, Docker, no model)

`EVAL_RECORD=players EVAL_RECORD_PIECE=1m npm run eval -- -s z1-dragon-from-nothing -a idle --check`:
test server 1 with a new world, "it records every player who joins, in pieces of 1m"; after two
and a half minutes the eval was ended with SIGTERM. Beside the trace: `run-01.world`,
`run-01.world.json`, `run-01.server.log`, and `run-01.replay/players/<uuid>/` with two `.mcpr`
files (6.2 MB); the server and its data directory were gone.

## Open

- A run on a named server (`MC_SERVER`), a run of the Control page and `npm run agent` record
  nothing: the plan's function for a pool server (written at a reset, with the server down) is
  not built.
- An eval that is ended by a signal ends its run's process at once (`harness_error`, "the run's
  process ended (SIGTERM)"); the world and the recordings are kept, the trace has no end record.
- With `MC_SERVER_TYPE=VANILLA` there is no mod, and the setting does nothing without saying so.
- The dashboard does not know of a run's recordings.
