# Round fw3: check runs out of the statistics, a job killed outright, the Control page in new worlds

The owner, 2026-12-04, on what fw1 and fw2 had left open: "yes, adapt the control page too, a hard
abort should be handled cleanly too. check runs shouldn't go into the statistics either. and tests
don't necessarily need a box, because no model with real requests runs there".

Four points, three of them work:

1. The dashboard's Control page starts evals in new worlds.
2. A job that is killed outright leaves nothing behind and loses no world.
3. A run that only checks the harness or the code is no run of the statistics.
4. The server tests stay on the PC: no model answers there, so nothing of them needs the box.
   Nothing built; AGENTS.md says it.

## 1. Check runs

Every eval run saved a record to the run statistics (`~/.cache/voxelborne/run-stats.jsonl`), the
checks of fw1 and fw2 among them: a script agent's 30 seconds stood beside the whole runs.

- `npm run eval -- --check` (or `EVAL_CHECK=1`) marks a run as a check. So does the agent itself
  when it is a test of the harness (`selfTest` on `smoke` and `idle`). `checkRun` in
  `src/stats/runHook.ts` decides.
- The run is played and traced as always. Its `run_start` carries `check: <why>`, the trace ends with
  `run_stats {skipped}` and no record is saved. The collector returns nothing for such a trace
  (`src/stats/record.ts`), so a backfill from traces skips it too.
- `npm run stats -- remove <id or label> [...]` takes runs out of the store: every line of a run
  named by its id or its label, written anew under the store's lock (`removeRecords`).
- Through the box the mark goes as the `EVAL_` settings do.

The store was cleaned with it: five records of this day's checks removed (the rename's smoke run
`smoke-names-2026-12-04` and fw1's and fw2's four), one whole run left. The file as it was is in
`~/.cache/voxelborne/review-tools/run-stats.before-fw3.jsonl`.

## 2. A job killed outright

A job that is stopped (Ctrl-C, SIGTERM) takes its test server down itself. One that is killed
(`kill -9`, the terminal's process gone) ran nothing more: the server stayed up with its world
until the next job claimed the slot and deleted both, and a run of it in the box played on against
that server (fw2's open point: with a model, on the model's money).

**The guard** (`src/server/testServerGuard.ts`). Each claim of an eval or a test runner starts a
process beside itself: detached, in a session of its own, tied to the job by nothing but a pipe it
reads. The job writes `released` into the pipe when it has given the server back, and the guard
ends. A pipe that closes without that word means the job is gone, however it went, and the guard
does the job's part (`clearAbandoned` in `src/server/testServers.ts`):

- takes the slot's lock (a dead holder's is taken over; a slot another job holds by now is left);
- removes the containers labelled `voxelborne.test.slot=<t>`: the runs of the box that play on it
  (`boxedRun` gives each the label through `docker compose run --label`);
- takes the server down, again and again until no container is left (a `compose up` that was
  under way when the job died brings one back);
- keeps a whole run's world where the run would have kept it, with a note `outcome: "aborted"`;
- deletes the data, gives the lock back and writes a line to `~/.cache/voxelborne/test-servers.log`.

The guard is asked for by the caller (`ClaimOptions.guard`): the eval and the test runners pass
`startGuard`, the unit tests and the supervisor none. Never with `--keep`.

**When the guard is gone too.** The claim writes `if-gone.json` into the server's data directory:
where the world is to go. Whoever clears the slot later (the next claim, `npm run test:servers --
clear`) reads it and keeps the world there (`tidyTestServer(..., "as-left")`).

**A slot on which a run still plays** (a running container with the slot's label) is not claimed
and not cleared, whoever holds its lock. That is for the supervisor's runs, which outlive it
(section 3). `npm run test:servers` says so.

## 3. The Control page

An eval of the page is one container of the box (`voxelborne-run-<id>`), and the box has no Docker.
The supervisor has, so it is the half that makes the server, as the eval's command on the PC is for
`npm run box` (`src/supervisor/ownWorlds.ts`, `runs.ts`).

- **The form.** An eval has World: "a new world, on a server made for the run" (the default) or "a
  pool server's world as it is". For a new world no pool server is chosen, nothing is recorded
  (ServerReplay records on a pool server), and the Review card says what happens before the start.
  `RunDescription.world` is `"new"` or `"server"`; a request without it means `"server"`, so
  presets and requests of before run as they did. A whole run is one run per start and takes no
  origin.
- **The start.** The supervisor claims a test server (a random seed for a whole run, else the
  tests'), holds its lock itself, and starts the container with `EVAL_GIVEN_SERVER=<t>` and, for a
  whole run, `EVAL_GIVEN_SEED=<seed>`, labelled with the slot and the seed. The eval in the
  container reads them (`givenServer`, `givenClaim` in `src/eval/ownServers.ts`): it makes no
  server and keeps no world; `--resume`, `-p` and more runs of a whole run are refused there.
- **The end.** A watch (every 10 s, and with each look at the runs) removes the server of a run
  whose container has ended. A whole run's world goes beside the trace that names its seed
  (`traceOfSeed`; else `runs/world-of-seed-<seed>/`), with a note, and older worlds are pruned.
- **A supervisor that starts again** (`resumeOwn`) takes the slots of its running runs over and
  those of whole runs that ended while it was away (the server still has the run's seed).
- The activity has two new lines: a run's own server made, and removed.
- A preset cannot start an eval in a new world yet; it is refused with the reason.

## 4. Tests

Unit, each file alone (two whole runs were in progress on pool servers 1 and 3):

| File | Result |
| --- | --- |
| `src/stats/stats.test.ts` | 24 of 24 (2 new: check runs, removal) |
| `src/server/testServers.test.ts` | 16 of 16 (6 new: the guard's hook, a job gone, another job's slot and a late `compose up`, the marker, a playing run, the release word) |
| `src/eval/ownServers.test.ts` | 15 of 15 (3 new: what a claim asks to be kept, a given server, a seed's trace) |
| `src/eval/boxRuns.test.ts` | 4 of 4 (the label in the run's arguments) |
| `src/supervisor/runsOwnWorld.test.ts` | 6 of 6 (new: the description, a whole run's flow, a short scenario and two starts, no room and an old box, a cancel while the server is made, a restart) |
| `src/server/testBody.test.ts`, `src/eval/eval.test.ts`, `src/eval/parallel.test.ts`, `src/container/box.test.ts`, `src/container/portForward.test.ts` | green |
| every test file of `src/supervisor`, `src/control`, `src/overlay` | green but for the three that are red on `0213b378` too (`programs.test.ts` taskkill, `boxControl.test.ts` the state, `supervisor.test.ts` stop and remake) |

`tsc --noEmit` clean; `svelte-check` in `pipeline/ui` 0 errors; the dashboard builds.

Live, 2026-12-04, on this Mac beside the two whole runs, no model in any of them:

| What | What happened |
| --- | --- |
| `npm run eval -- -s t1-wooden-pickaxe -a script --check` | success after 22.8 s; the trace has `check` and `run_stats {skipped}`; the statistics stayed at one record. The same through the box: 27.2 s, unchanged. |
| `kill -9` of the process group of a whole run (`-a idle`) on the PC | 6 s later: container, data and lock gone, the guard ended, its line in the log; the world beside the trace, the note `aborted`. |
| The same with the eval started by `npm run box --` | the same, and the run's container of the box stopped ("1 run container(s) stopped"). |
| `kill -9` of `npm run test:file` while its server was being made | cleared 6 s later, the `compose up` under way included. |
| `kill -9` of the runner alone while two test files ran | server gone after 6 s; the orphaned test processes ended within half a minute. |
| The Control page (a supervisor of the worktree on port 8785, its own directory): eval `z1-dragon-from-nothing`, agent `smoke`, a new world | server made (34 s), container run, server removed 2 s after its end, the world and its note beside the trace, six lines in the activity, no record in the statistics. |
| The same with `idle`, the supervisor killed by `kill -9` while the run played | server and run stayed up; `npm run test:servers -- clear` had nothing to clear; the supervisor started again held the slot's lock; Stop on the page: server gone 3 s later, the world kept. |

## 5. Open

- **Not run:** Windows (the guard is a detached process with a pipe there too; untried); the
  machine's memory killer. The suites whole and whole runs with a model: section 6.
- **A preset** cannot start an eval in a new world; Launch can.
- **A whole run from the page** is one run per start (one server, one seed).
- **No switch for `--check` on the page.** The agents `smoke` and `idle` are checks by themselves.
- After a hard kill a box run's two files (`run-NN.task.json`, `run-NN.result.json`) stay beside
  the trace.
- A page's run in a new world of the tests' seed that ended while its supervisor was away leaves
  its server to the next claim (nothing is lost: there is no world to keep).
- The Control page's two test programs are as they were.

## 6. The whole check on `main`, 2026-12-04 and 05

The owner's word: "check everything once. I mean run all the tests through completely once. at the
end 3 new eval runs again with the new setup". fw1 to fw3 were merged into `main` first (`a69bec18`),
the branches and the worktree removed.

| What | Result |
| --- | --- |
| Unit, every file alone (557 files) | 3,990 tests: 3,983 passed, 4 skipped, 3 failed, the three that are red on `0213b378` too. `src/body/reflexSpawn.test.ts` hung once in the whole pass (both tests passed, the process did not end) and passed alone three times; cause not found. |
| `tsc --noEmit`, `svelte-check`, the dashboard's build | clean, 0 errors, built |
| `pytest` in `pipeline/` | one failure, the road test that is red since w0 |
| `npm run test:shards` (400 files on 3 test servers) | 2,359 tests: 2,254 passed, 105 failed in about 60 files; `src/body/netherGold15b.itest.ts` killed at its limit of 120 min. 1025 min of wall time (718 expected). The three servers and their locks were gone afterwards. |

The server tests' failures are not looked into (the owner: no fix round here). The list with each
test's error is `runs/itest_2026-12-04/failures.txt`. By their texts, not confirmed by a
second pass: four are measuring files that end at once without their variable (`centreArms16h`,
`sprintArms16c`, `pushStandArms16d`, `useSlowArms15l`); about twenty are tests that do not know a
later rule (the table taken back, the wood reserve, a kit line's words: `body`, `brain`, `cook`,
`woodReserve`, `goldHelmet8r`, `room8j`); seven have one cause (`deltaFire11c`: "invalid operation"
when the test's kit puts the shield on); about thirty-five are fights and flights with chance in
them ("alive", "no fall into the lava"); about fifteen are long searches at real places that ran
into their limits (`stronghold12e`, `stripResume9p`, `spawnerFind9n`, `spawnerTour14f`, `wayFood14i`);
three are the building tests of `packages`, written for peaceful. The pass ran with the memory
pressure at its warning level and three servers at once; the last whole pass on this Mac
(2026-11-17, pool servers) had one failure, with three weeks of rounds between. Which of the
failures are the load's, which the new world's and which a round's is open: the red files alone
on one server would tell.

Three whole runs with the model (`z1-dragon-from-nothing`, `brain`, gpt-6-luna), each started with
`npm run box -- npm run eval -- ... --out runs/zp2-<name>` on 2026-12-05, `EVAL_BOT_USERNAME` and
`BRAIN_PROFILES_DIR=/app/runs/zp1-profiles` from the shell:

| Run | Test server, seed | Outcome |
| --- | --- | --- |
| zp2-clara | 1, -4779738946087293666 | died after 147.8 min, slain by a magma cube in a basalt delta on the way back to the portal, 7 rods and 11 pearls carried; gear 41.7, Nether 61.7, pearls 100.9, fortress 121.3, rods 130.5 min; 166 model calls. Its last 11 s: on a magma block, `off_magma` every second ("off it: the way to (368, 54, -309) walked") and on magma again, a cube's hit every second, no fight begun |
| zp2-walter | 2, 3878023843747460415 | died after 343.8 min, burned to death at the blaze spawner, 17 pearls and no rod; gear 34.1, Nether 90.3, pearls 220.8, fortress 339.1 min (found after four hours and 71 `findFortress` calls, 2,000 blocks from the portal); 667 model calls. Its last 28 s were one `mc.blazeCage`: in fire for 18 s from health 20, hit by fireballs and a blaze, no reaction begun |
| zp2-benny | 3, -8685452091224678682 | died after 4.1 min, slain by a drowned at a water crossing 350 blocks from the spawn, in a desert with no tree; no milestone, 12 model calls |

What the new way did in them: each run got its own server and world, the name and the profile
reached the run in the box, each server and lock were gone at the run's end, each world is beside
its trace (`run-01.world`), and the statistics have the three records. None of the three deaths
is looked into further. One thing seen and not looked into:
five seconds after joining, Benny's body began `dig_in` with "at night at the surface with nothing"
at a world time of 117 ticks, and lost 33 s to it; Clara and Walter did not.
