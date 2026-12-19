# Round hold1: the first whole batches in the cloud, and what they needed

2026-12-08, the day cloud1, seed1 and seed2 were built. The owner started the first real batches:

> start 24 complete runs in the vms now. use clara as the profile for all of them and, as discussed, use
> 24 different seeds that can later be started again in just the same way with other profiles. [...]
> if a vm is stopped by google, just restart it fresh. check every now and then that everything is still
> running correctly. don't restart runs that died. [...] only when all 24 runs are through and
> everything is saved and deleted can you then do exactly the same again, but use benny as the profile.

and, seven hours in, with two of Clara's runs still going:

> Can you already start the new Benny runs on the corresponding vms and then just let them run in parallel
> to the remaining Claras? And when Clara is finished, the remaining bennys there too? So that in all the
> same 24 worlds were played again

## What was built for it

- **`again --standard`** (`f6c87d78`): the lost runs' new tries on VMs that Google does not take
  away, whatever the batch's first VMs were. Built when the Spot VMs were taken away far more often
  than the plan had assumed (below); not used, the owner's word being Spot and a new start.
- **A batch's statuses that cannot be read** (`fb7b11a8`, `statusesOf` in `src/cloud/cli.ts`). Once
  one read of `<batch>/*/status.json` failed, and "failed" was read as "no status": 19 runs
  that were over looked like runs that never started, and the watcher called `again`. `again` read
  the statuses itself a few seconds later, whole, and started nothing; had its read failed too, 19
  finished runs would have been started anew with a model. Now a read that fails is tried again
  (four times) and then refused; only "matched no objects" is a batch whose VMs said nothing yet.
- **Runs held back** (`3848b217`): `run --hold 6,14` writes those runs into the batch (`Job.held`)
  and does not start them; their state is `held`, which `again` leaves alone (a held run is not one
  whose start failed), and `npm run cloud -- start <batch> [numbers]` starts them under their own
  names. `status` counts them. The quotas are asked for the VMs that are started, not for the
  batch's size.
- **`--code-of <batch>`**: the batch runs the commit that batch ran (its archive is in the bucket),
  not the commit the PC is at. Two batches that are compared run the same code even when the PC's
  side of `npm run cloud` moved on in between, as it did here.
- **The watcher** (`tools/cloud/watch_batch.py`, written while the runs went; a tool beside
  `npm run cloud`, not a command of it yet): every four minutes the batch's status; lost runs
  started again; a VM that stays after its run swept; a running run whose trace was not copied for
  ten minutes reported; with a second batch named, a held run started once that batch's run of the
  same number is over and its VM gone. Its guards since that failed read: a run once seen over stays over, a
  read that takes that back is skipped, a run is started again only when seen lost twice.

`src/cloud/plan.test.ts` (hold1): a held run's state, `again` leaving it, a run's number read from
the batch (not from its VM's name: a batch's name may hold digits and dashes), the numbers of
`--hold`. `npm run typecheck` clean.

## Batch clara1 (24 runs of Clara, each in a world of its own; commit `36263b50`)

`npm run cloud -- run --bots Clara x 24 --profiles cloud/profiles --label clara1`.
All 24 VMs were made and their runs started in about six minutes (six at a time): the first 24
VMs at once.

State, seven hours in: 22 runs over, two still going (06 in its seventh try, 14 in its
third).

- **Two successes**: run 23 after 181 minutes (229 model calls; the Nether at minute 56, back at
  135, the End at 174) and run 02 after 292 minutes (393 calls). Neither VM was ever taken away.
- **Two at the five hours' limit**: run 13 in the End since minute 277, destroying crystals when
  the limit ended it; run 21 (second try) back in the Nether at minute 282.
- **18 deaths**, twelve of them in the Nether: four in lava after a ghast's hit (08, 16, 09, 19),
  four by fire at the fortress (blazes; once with a wither skeleton, once with magma cubes: 22,
  20, 04, 10), three at endermen while hunting pearls (07, 03, 15), one by piglins with an iron
  helmet on (01). In the Overworld: three by zombies (11 at night with no armour, 18 and 24 deep in
  caves), a pillager (05, minute 6) and a drowned (17, minute 21) with no armour, a warden in the
  deep dark (12).
- **The server** kept its ticks beside the working agent for hours: 9.9 ms mean over run 23's
  three hours, no sample behind. A VM used 3.8 of 7.9 GB and 5.1 of 19 GB of its disk.
- **The recording**: a piece of 30 minutes is 24 MB on average (the 100 MB estimated from a
  four-minute run was four times too much); the batch is about 2.5 GB in the bucket.
- **Spot VMs taken away: 27 in seven hours**, on 15 of the 24 runs (run 06 five times, run 16
  three times), hour by hour: 1, 4, 6, 10, 3, 2, 1. Four of them were first tries more
  than three hours old. The plan's figure (1 to 3 % of five-hour runs) was wrong by an order of
  magnitude that day in `europe-west4-a`: about one VM in eight an hour at the worst. Each
  was started again in its world from nothing, as the owner said. No run that was ever taken away
  succeeded; twelve of the fifteen died in a later try.
- A new try's start failed once (06's third: the tunnel said "not authorized"); the VM was deleted
  and the next `again` started the run.

## Batch benny1 (the same 24 worlds; `--seeds-of clara1 --code-of clara1 --hold 6,14`)

Started beside Clara's last two runs: 22 runs at once, runs 06 and 14 held until Clara's
run of that number is over (24 VMs being the quotas' most). Same seeds run by run, same commit.
Its first end: run 05 died in its first minute, in the world where Clara's run died in its sixth
by a pillager.

### clara1 at its end

The last two runs after the state above: run 14 (third try) ended `agent_error` at minute 195, in
the Nether with its whole kit and 20 health: OpenAI answered turn 736 with HTTP 400, "Invalid
prompt: your prompt was flagged as potentially violating our usage policy" (the reasoning models'
content filter, no limit of use); the retry takes only failures on the way, so the task ended. Run
06 (seventh try) died at minute 262 with rods and pearls: `mc.findStronghold` rowed over an ocean
monument, stopped the boat in its middle for a stronghold seen, and the guardians killed the bot in
the water (the way round a monument, 4o2, is the swim's only; not built for the boat).

| Outcome | Runs |
| --- | --- |
| The dragon killed | 2 (23 after 181 min, 02 after 292 min) |
| The five hours' limit | 2 (13 in the End, 21 in the Nether) |
| `agent_error` | 1 (14, the model's refusal) |
| Died | 19 |

51 tries for the 24 runs: 27 VMs taken away, none after the first seven hours. Every final run has its trace,
summary, logs, seed and recording in the bucket (124 pieces of recording, 4.9 GB with the lost
tries); no VM was left.

### benny1 at its end

Run 14 was started by the watcher and run 06 by hand, each when Clara's run of
that number was over. 46 tries for the 24 runs: 22 VMs taken away (nine of them at once),
none after its first four hours.

| Outcome | Runs |
| --- | --- |
| The dragon killed | 1 (19 after 272 min) |
| The five hours' limit | 3 (13, 14, 23) |
| Gave up | 1 (18 at minute 275: its own pillar had dug the Nether portal's frame, round frame1) |
| Died | 19 |

The deaths: eight in the Overworld before the Nether (a pillager in the first minute, 05; zombies,
02, 21, 16, 09; drowned, 11, 03; a warden, 07), ten in the Nether (wither skeletons with a blaze at
the fortress, 20, 04, 10, 06; endermen, 01, 12, 24; a ghast's fireball and a fall, 22; hoglins and
lava, 08; a blaze's fire and a fall, 17) and one after it (a witch in a cave, 15, with rods and
pearls). Every final run's files are in the bucket (123 pieces of recording, 4.3 GB); no VM was left.

### The two side by side

The same number is the same world. Both died in 19 of 24; Clara killed the dragon in worlds 02 and
23, Benny in world 19. Benny died earlier: eight of his deaths were in the Overworld before the
Nether (six within half an hour), six of Clara's. One batch each is no measure of a personality:
the worlds are the same, the mobs, the VMs taken away and the model's answers are not.

## Open

- The Spot VMs' rate decides what a batch costs and how long it takes: a run that needs five hours
  in one piece seldom got them. `again --standard`, a batch of standard VMs (`run --standard`), or
  another zone are the ways; the owner has not decided.
- A run started again begins from nothing; nothing takes a run up where its VM was taken away.
- The watcher is a script of the session's, with the bucket's name and the batch names' shape
  assumed; `npm run cloud -- watch` would be its place.
- A run cut at five hours in the End (13) says the limit is tight for a run that is on its way.
- What the batches showed and nobody mended yet: the boat's way over an ocean monument (clara1's
  06), a model's refusal that ends a task (clara1's 14: a 400 is not tried again), a flight that
  cuts the model's own walk away again and again with no way of its own (benny1's 05).
