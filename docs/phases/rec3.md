# Round rec3: one recording a run, no pieces

The owner, 2026-12-16, while making the video of tobycm9's run 13 (the run of rec2): "one recording only for
one run, or in general. no splitting etc. the fixes brought in especially for it, like the transition for bosses
etc., can be removed. the cloud run should also be adapted accordingly, so that it no longer wants to push
pieces into the bucket or so".

## The case

The run was recorded in six pieces of 30 minutes (`EVAL_RECORD_PIECE=30m`, the cloud's default since cloud1,
chosen so that a Spot VM taken away left the pieces before the one it was writing). For a video that cost:

- A seam of about 0.55 s between two pieces. The pieces' starts are 1800.049 s apart and a piece is about
  1799.99 s long (`metaData.json` of the six), so about 0.05 s lie in no file; and the owner's time keyframe
  set at each piece's very start is at 500 ms of the recording (7000 ms in the first piece, the login's gap),
  the earliest place ReplayMod's viewer went to. Why the viewer begins there was not read in its code.
- Six camera paths and six renders instead of one, and the sound recorded six times.
- rec2: a piece that began in the End had no boss bar and its replay ended at the dragon's first hit.

## The change

- `src/server/replayRecording.ts`: `RecordSetting` is the mode alone; `EVAL_RECORD_PIECE` is not read (an old
  `.env` that still has it records one file and is not refused); the mod's config is always `max_duration: "0s"`,
  `restart_after_max_duration: false`.
- `src/server/replayPieces.ts`, its test and its call in `tidyTestServer` (rec2) are removed.
- `src/cloud`: `RunPlan.record` is a boolean, a job's env has `EVAL_RECORD=players` and no piece, `--record` takes
  `on` (the default; `whole` of before too) or `off` and refuses a length in words.
- `cloud/vm/run.sh`: the copy every minute no longer reaches into the server's `recordings`; the recording is
  beside the trace once the eval has released its server and goes with the run's last copy.
- `.env.example`, the guide (settings, evals, cloud, commands) and `AGENTS.md` say one file.

## Tests

`npm run typecheck`; the unit tests of `src/server`, `src/eval/ownServers.test.ts`, `src/cloud`, `src/core/guide.test.ts`.
No run was recorded with the round's code.

## Open

- A server or VM that is killed leaves no recording (the owner knows: such a run is started again from nothing).
- How long the mod packs hours of recording at the bot's leaving, against the release's ten minutes, is not
  measured; nor what ReplayMod does with a recording of three to five hours. To be tried on one run before the
  next batch.
- A job written into a batch before the round still carries `EVAL_RECORD_PIECE` in its env; a run of the new code
  ignores it, a run of that batch's own commit (`again`, `more`) records in pieces as before.
