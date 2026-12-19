# Round seed1: the same world again, and 24 VMs at once

The owner, 2026-12-08, after the first run with a model in the cloud ([`cloud1.md`](cloud1.md)):

> for my tests I'd also like to always have 24 vms running in parallel, but for the next tests then
> use the same world again, reset, to analyse differences in personalities. is it possible to always
> create the same minecraft world anew on the server ?

## The same world

Since fw1 a whole run's world is of a seed drawn for it (`randomSeed`), and nothing could name one.

- `EVAL_WORLD_SEED` (`namedWorldSeed` in `src/eval/ownServers.ts`): the seed of every whole run's new
  world. Each run still makes its own server and its own world, new; only the seed is the owner's.
  A value that is no whole number is refused before a server is made. A short scenario stays in
  the tests' world.
- `npm run cloud -- run --seed <n>` puts it into every job of the batch (`runEnv`), so `again`
  starts a lost run in the same world. A run's seed is in its `run-NN.world.json` and in its
  trace (`fresh_world`), so the world of any run of before can be played again.
- What a seed fixes: the land, the structures (villages, the fortress, the stronghold), the
  world's spawn. What it does not: where in the spawn's radius a player is set down (a few
  blocks), mobs, weather, the dragon's moves. Two runs in one world are the same task, not the
  same game.

## 24 VMs at once

The plan's three quotas (cores, addresses, instances) allow 24 VMs. A fourth was overlooked: a
VM's balanced boot disk counts against the region's `SSD_TOTAL_GB`, 500 GB in this project. 24
VMs of 30 GB are 720 GB: the 17th would have failed.

- A VM's disk is 20 GB (`DEFAULT_DISK_GB`; the image takes 5 GB, a whole run's world was 120 MB
  at most, five hours of recording are about 1 GB): 24 VMs are 480 GB. The image was made again
  at that size (`voxelborne-run-20261208-0338`), since a VM's disk cannot be smaller than its
  image's; `run` says so when `CLOUD_DISK_GB` is less than the image's size.
- `quotaShortfalls` (`src/cloud/plan.ts`): `run` reads the region's and the project's quotas and
  refuses a batch that does not fit, with the quota, how many VMs fit and the ways out, before
  its first VM (in a dry run too). What runs already counts.

## Tests

`src/eval/ownServers.test.ts` (seed1): three runs of one named seed, each on a server of its own;
unset a seed drawn for each; a short scenario on the tests' seed; a seed that is no number refused
with no server made. `src/cloud/plan.test.ts` (2): the seed in every bot's job; 24 VMs of 30 GB
refused at `SSD_TOTAL_GB` and of 20 GB not, 25 VMs refused at instances, addresses and cores, what
is in use counted. `npm run typecheck` clean.

## Tried in the cloud (2026-12-08)

- While the image's VM was up, `SSD_TOTAL_GB` said 20 in use: the balanced disk counts there.
- `CLOUD_DISK_GB=30 npm run cloud -- run --bots <24 names> --dry-run` was refused ("24 VM(s) need
  720 GB ..., 16 VM(s) fit"); with 20 GB the same batch passed.
- Batch `sd1` (`--bots Clara,Benny -a idle --no-personality --seed 4711 --hours 0.04 --record off
  --check`, no model asked): both runs said `fresh_world` with seed 4711; both worlds' `level.dat`
  say seed 4711 and the spawn at 16, 71, 0; the bots joined at 26, 73, -3 and 18, 73, 0. Both VMs
  ran on the 20 GB image and deleted themselves.

## Open

- 24 VMs at once were not started: the quotas are read, the most VMs seen at once is still three.
  Google takes about one Spot VM in a hundred hours away, and the first run with a model lost its
  VM in its first minute; `again` is the answer.
- A batch is started six VMs at a time, so 24 take about six minutes to start.

## seed2: a batch's worlds again, run by run

The owner, the same day, to the answer above (one seed for all 24):

> no, I did mean that every vm gets a different new seed, so that I then have 24 different worlds,
> but in the next run take these same 24 seeds again. so my sequence would then be 24 times clara on
> 24 vms with 24 different seeds. after that the same, but 24 times benny again with the same 24
> worlds.

- A whole run's seed in the cloud is no longer drawn on its VM: `npm run cloud -- run` draws one for
  each run (`dealSeeds` in `src/cloud/plan.ts`, never one twice in a batch) and writes it into the
  run's job (`EVAL_WORLD_SEED`), so `batch.json` in the bucket has a batch's worlds, and a run
  started again by `again` plays its first try's world.
- `--seeds-of <batch>` gives a new batch that batch's seeds in its order (`seedsOf`: the first
  tries'): its third run plays the world of that batch's third run. Fewer runs take the first
  worlds; more are refused, and so is a batch whose jobs name no seed (one of before seed2).
- `--seed <n>` stays: one world for every run. Both together are refused.
- `status` says each run's seed.

`src/cloud/plan.test.ts` (seed2): seeds dealt new, again from a batch with a run started again in
it, fewer and more runs, one for all, a batch of before; the seed in a status line.

Tried (no model, the agent `idle`, `--check`): batch `sd2` (`--bots Clara,Clara`: seeds
-6020686283403274026 and -3078528235245297754 drawn), then batch `sd3` (`--bots Benny,Benny
--seeds-of sd2`). Each run's `run-01.world.json` says its job's seed, run 1 of both the first and
run 2 of both the second. The bots joined at -6, 79, -8 and -3, 94, 1 in the first world and at
-12, 63, 198 and -10, 64, 218 in the second: the world's spawn, and where in its radius a player
is set down is the game's draw (up to about 20 blocks apart). All four VMs deleted themselves.

Open: the spawn's radius (the game rule `spawnRadius`) is left as the game has it, so two runs in
one world do not start on the same block.
