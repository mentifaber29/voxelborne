# Round keep1: a batch in the cloud kept going, each new run in a new world

## The case

The owner's word of 2026-12-13 for the batch tobycm1 (24 runs of Toby, `z1-complete-minecraft`, three hours
each): the runs are to find the fastest run, not to see whether one gets there at all. "when one is finished
or over the limit, a new run should start there right after the data is saved, with exactly the
same settings, so that basically all 24 are running all the time", and: "but it should always be a new world
for a new run". New runs until a time the owner set, the last ones started then running to their end.

Until this round a batch's runs were the ones it was started with: `again` starts a run whose VM was taken
away (in its own world), and a run that ended is never started again (hold1).

## The change

- `moreRuns` in `src/cloud/plan.ts`: the next runs of a batch, numbered on after its first tries (25, 26, ...
  after 24; a later try `-r2` is no run of its own). Each is the job of one of the runs the batch was started
  with, in turn (run 25 is run 1's, 26 run 2's): the bot, its profile, the code, the scenario, the time limit
  and every setting, on a VM of its own, in a new world (a seed drawn on the PC where that job names one, so
  the batch's `batch.json` holds every run's world). The job says whose settings it has (`like`); a held run's
  settings are taken without its hold.
- `npm run cloud -- more <batch> [count]` (`src/cloud/cli.ts`): writes the new runs into the batch and starts
  them; the quotas are asked first, the code must still be in the bucket; `--dry-run`.
- `tools/cloud/watch_batch.py <batch> <minutes> --keep N --until <YYYY-MM-DDTHH:MM>Z`: every two minutes,
  when fewer than N runs are going (a run whose newest try is not over; a lost one counts, `again` starts it
  in the same pass; a VM whose run is over counts until it has deleted itself, as it holds its place in the
  project's quotas of 24 VMs till then), `more <batch> <missing>`. After the time nothing is added; DONE when the last run is
  over. A run that failed by itself is an ALERT once (`<batch>.alerted.txt`), so the watch can be started
  again past it; three failed `more` in a row are an ALERT. The watch runs on the PC: the PC has to stay
  awake (`caffeinate`).
- Nothing on the VM changes: a run is still one VM from its start to its end, its data under its own VM's
  directory, so `status`, `fetch`, `sweep`, `again`, the statistics' backfill and `--seeds-of` work as before
  (`--seeds-of` of a kept batch names the added runs' worlds too).

## Tests

- `src/cloud/plan.test.ts`: the numbering past a later try, the first runs' settings in turn, a new seed
  each, a held first run, a batch kept going twice, a batch of before seed2 (no seed: its VM draws one).
- In the cloud without a model (batch keep1t, the agent `idle`, `z1-complete-minecraft`, `--check`, six
  minutes a run, `--keep 2`): run 02's Spot VM was taken away a minute after its start and started again
  by `again` in its world (`-r2`, the same seed); run 01 ended at its limit and run 03 was added a minute
  later with run 01's settings and a new seed, run 04 the same after run 02's second try; after the time
  nothing was added, the watch ended DONE with four runs at their limit and no VM left.
- `npm run typecheck`, `src/core/guide.test.ts` (the command in the guide).

## Open

- A new run is going three to six minutes after the one before ended (the watch's two minutes, a new VM,
  its start); the VM is not used again.
- The watch is a process on the PC; asleep or offline, nothing is added and nothing lost is started again.
