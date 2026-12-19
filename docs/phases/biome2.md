# biome2: a whole run starts anew in another world when its spawn lies in a bad biome

2026-12-15. The owner's word, through the coordinating session: a whole run whose spawn lies on ice, in snowy
mountains, in a desert or in a jungle loses too much time there and is to start anew right away, in another world. The
biomes are biome1's (the client's own names, `src/body/biome.ts`), and the ground round the spawn is judged, not the
spawn's block alone: a desert's edge with a forest beside it is played.

## 1. The rule

`src/eval/spawnBiomes.ts`:

- **Avoided** (`AVOIDED_BIOMES`, by the owner's four groups): ice `frozen_ocean`, `deep_frozen_ocean`, `ice_spikes`,
  `frozen_river`; snowy mountains `snowy_slopes`, `frozen_peaks`, `jagged_peaks`; `desert`; jungle `jungle`,
  `sparse_jungle`, `bamboo_jungle`. **Left out on purpose**, for the owner to decide: `snowy_plains` and `grove` (snowy
  but flat, trees, animals, villages) and the badlands (far from wood too, but not named).
- **The ground** (`surveyGround`, `surveySpawn`): one column for each cell of the game's biome grid (4 by 4) within 64
  blocks of the spawn (about 805 columns), the cell at the column's top block (land, a tree's crown, the water's top),
  named as the F3 screen names it. Before it the run waits until the client has every chunk of that circle
  (`waitForSurveyGround`, 20 s at most): `joinAsPlayer` waits for mineflayer's 5 by 5 chunks only, and 15 to 34 chunks of
  the circle were still missing then on the test server.
- **The verdict** (`spawnVerdict`, `SPAWN_RULES`): the world is thrown away when more than two in three of the columns
  whose biome is known are avoided. A straight edge through the spawn is one half; two in three is the spawn some 14
  blocks inside the avoided side. Fewer than half the columns known (chunks that never came): nothing is judged and the
  world is played. The fifth world is played whatever it is.

## 2. The change

- **The run** (`src/eval/runner.ts`, `RunOptions.freshWorld.check`): after `joinAsPlayer` and before the agent is
  started, the survey; a `spawn_biomes` record (the seed, the try, the shares, the groups, the verdict, how long the wait
  took). A world thrown away ends the run there (`rejectWorld`): the bot leaves, no `run_end`, no statistics, no model
  call; `RunResult.worldRejected` says why. A world played gets its `fresh_world` record only then (with `try` after the
  first), so `fresh_world` always names the world played; the tries before it stand first in the trace, each as its
  `spawn_biomes`, and in `RunResult.worldsRejected`.
- **The eval** (`src/eval/ownServers.ts`): a run whose world was thrown away gives its server back with nothing kept
  and claims a new one with a new seed (also after a seed named with `EVAL_WORLD_SEED`: only the first world is the one
  named), five worlds at most; the console says each world thrown away and why. The world played is kept beside the
  trace as before, its `run-NN.world.json` naming the worlds thrown away (`worldsThrownAway`). A server given to the eval
  (fw3, the Control page) is played as it is.
- **The switch** `EVAL_SPAWN_CHECK` (`on`, off by default; `.env.example`, `guide/reference/settings.md`,
  `guide/evals.md`): a local eval plays every world as before unless it is set.
- **The cloud** (`src/cloud`): `npm run cloud -- run` sets it in a whole run's job where the seed is drawn; a seed
  named (`--seed`, `--seeds-of`) is played as it is, and `--any-spawn` plays every world (`guide/cloud.md`). The VM's
  `status.json` names the world played (`seed`, from the trace's `fresh_world`; `cloud/vm/run.sh`), and `status`,
  `again` (the lost run in the world it played, with no check) and `--seeds-of` (the worlds the runs played, the newest
  try's word) go by it. A VM of before the round says no seed: everything is as before for it. `run.sh` is fetched from
  the code's archive with every run, so **the cloud's image need not be made again**. The status rows keep their form
  (`tools/cloud/watch_batch.py` reads them).
- **A knob for a measurement** (no setting): `BIOME2_AVOIDED_MOST` (-1 throws every world away but the last) and
  `BIOME2_TRIES`.

## 3. Tests

- `src/eval/spawnBiomes.test.ts` (unit): the groups and what is left out; the shares; the verdict at the edges (one
  half and two in three played, 0.67 not, the last try, too little known); the columns; the switch; the survey on a fake
  client (a column's top block, a chunk not loaded); the chunks waited for; the knobs.
- `src/eval/ownServers.test.ts` (unit, fake servers): three worlds for a run whose first two are thrown away (the first
  the seed named, each a server of its own, nothing kept but the third, the earlier tries handed to the next, the
  world's note); five at most; the eval stopped between two worlds; no check unless asked, none for a short scenario.
- `src/cloud/plan.test.ts` (unit): the job's switch, the status's seed in the rows, `again` and `--seeds-of`.
- `src/eval/biome2.itest.ts` (a test server, the tests' seed): at snowy slopes, a jungle and a plain that `locate biome`
  finds, the bot set down as a joined player, the circle waited for, 120 columns each asked of the server
  (`execute if biome` at the column's top block), the verdict.
- An eval from end to end, no model: `EVAL_SPAWN_CHECK=on BIOME2_AVOIDED_MOST=-1 BIOME2_TRIES=3 EVAL_MAX_SECONDS=60
  npm run eval -- -s z1-dragon-from-nothing -a idle --check --out <scratch>`.

## 4. Results

On 2026-12-15, on test servers made for the runs.

- `biome2.itest.ts` 1 of 1:
  - snowy slopes (-4256, -3744): 806 columns, all known; snowy_slopes 81 %, snowy_plains 17 %, stony_shore 1 %:
    thrown away;
  - jungle (2720, -6048): jungle 30 %, birch forest 42 %, stony shore 19 %, ocean and river: played;
  - plains (1456, 2544): forest 48 %, plains 42 %, river 10 %: played;
  - 120 columns asked at each, none the server says otherwise; after mineflayer's wait 16, 15 and 34 chunks of the circle
    were missing, none after 0.8 to 1.0 s more.
- The eval from end to end (`idle`, no model, a check run), 1 run: three test servers one after the other, each with a new
  world. The first two worlds were thrown away by the knob (0 % and 5 % avoided: the knob throws every world away), their
  servers removed with nothing kept; the third was played as the last (`play_last`, 7 % jungle) for its 60 s and kept
  beside the trace. The trace: `spawn_biomes` of tries 1 and 2 first, `joined_as_player`, `spawn_biomes` of try 3 (the
  wait 0 s: the chunks were there after the join's own wait), `fresh_world` with the third seed and `try: 3`, then the run
  as before. `run-01.world.json` names the seed played and the two thrown away, `summary.json` has `worldsRejected`, the
  statistics none (a check run). The VM's `played_seed` of `run.sh` read the third seed from this trace. No test server
  was left.
- Unit tests: `spawnBiomes.test.ts` 8 of 8, `ownServers.test.ts` 20 of 20, `plan.test.ts` 13 of 13. `npm test` 6,092 of
  6,102: the five known failures on this Mac (28c3, 28c4, boxControl, programs, supervisor.test) and `lavaHandover10z`,
  which passed alone (2 of 2). `npm run typecheck` clean; `bash -n cloud/vm/run.sh` clean.

## 5. Open

- The rule is the owner's four groups as named; `snowy_plains`, `grove` and the badlands are played. The threshold
  (more than two in three of 64 blocks round) is this round's choice, measured on three places, not on a batch.
- Not seen in the cloud: no run was started. What share of drawn worlds is thrown away, and what the minutes of the new
  servers cost a batch (a new server and world take one to two minutes on the PC), is not known.
- The new worlds' minutes come out of the VM's room for the start (`START_ROOM_SECONDS`, 30 minutes before the VM's
  `timeout` ends the eval): four worlds thrown away at one to two minutes each fit; the run's own time limit counts from
  the world played, as before.
- `more` gives its new runs their first run's settings: a batch of `--seeds-of` adds runs with new seeds and no check.
- A run's ServerReplay recording of a world thrown away is deleted with its server, but in the cloud a finished piece
  that the VM's minute copy catches before the release could reach the bucket beside the run's (the pieces are 30
  minutes long, a world thrown away lives some 30 seconds of the bot's).
- A run that finds no server for its next world goes back to the lanes' queue and starts at its first try again.
