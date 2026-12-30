# path1: a run's long path searches in its trace

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). The owner's words after
[`down2`](down2.md), section 9: write the searches down, and look with them at why mc.goTo did not get to its boat. No behaviour
is changed: goTo, its order of ways and the standstill watch are as they were.

## 1. The case

In down2's second wave (city E, `ac5-warden-called`) mc.goTo stood 30 s twice and was cut by the standstill watch (10k) before its
boat was looked at. The trace had no line of what the walk searched meanwhile.

## 2. What was added

`src/eval/searchLog.ts`, wired in `src/eval/runner.ts`: the record `path_search` in the trace of every eval run (the cloud's
too; `npm run agent` writes none). It only listens: to the path library's events, and to the searches beside the walk through a
pass-through that hands every slice on as it came. One record a goal, and only where

- the searches for it came to 2 s or more together, or
- the walk was "stuck" (its next step not reached in 3.5 s) twice or more on the way to it.

A record says who searched (`walk`, the walk's own; `plan`, a whole way planned beside it; `bridges`, a plan with lava bridges), the
goal, the bot's place, the time and the number of searches, why one under way began anew (`again`), how often the walk was stuck,
and how the last search ended. Unit tests: `src/eval/searchLog.test.ts`.

**How much it is.** Two replays of the run of 7 minutes each: 5 and 6 records, 0.9 and 1.1 kB, in traces of 101 and 108 kB (before
the `stuck` count was added). At that rate a whole run of five hours gets about 50 kB; the 60 whole-run traces of the
cloud over 3 MB are 5.4 MB in the mean. The rate of a whole run was not measured.

## 3. The case replayed

No model; test servers of the tests' seed, city E, the run's kit; scratch tests, not in the repository.

1. **The run's programs in the eval harness, in order, twice.** Call 1 went down by boat twice. But the run was not met: in the run
   a shrieker had warned in its fourth program, whose walk was refused; in the replays none did, that walk dug a tunnel, and call 1
   went another way through it. down2's replays of call 1 did not know that shrieker either.
2. **Call 1 with the body told of that shrieker and its warning, three times.** Now the walk took the run's way, past the very cell
   the run was cut at. Down by boat 3 of 3, the longest stand 15.0, 14.7 and 16.2 s.
3. **Call 1 from the place where the run made its second plan, five times.** The first: the boat, the longest stand 16.4 s. From the
   second on the machine was overloaded by other work (mostly 126 to 811 cells searched a second and not 1,700 to 3,600): one
   reached the boat after 17.8 s, and **three were cut by the watch**. In the one read closely the server set the body back to
   the same place again and again and the walk was "stuck" every 3.5 s. A sixth try waited for a quiet machine, and its server did
   not come up in time: not run.

## 4. What it says

- **In the run's first stand the walk itself hung, not a plan beside it.** The trace has the event loop's load every 5 s. On a
  quiet machine a plan or a bridge search holds it at 83 ms (the median of 141 seconds), the walk's own search at 49 to 52.
  The run stood from about 285 s to its cut at 314.8 s, and all six values up to 311.6 s are 49 to 54. The second stand (92 to 94)
  can be either.
- **Why its search went on so long there is not known.** On a quiet machine the walk's searches from the same cell ended within
  about a second.
  The run's own load shows no overload (20 physics ticks a second, no pause over 85 ms in the stand), so section 3's cuts under
  load are another case. The next run that has it will say it: that is what the record is for.
- **The boat comes late even when all goes well.** goTo asks for it when the walk on foot has failed. At this place that took a plan
  out of its 10 s and a bridge search of 3.4 to 6 s, the bot standing: 14.7 to 16.4 s in four of four on a quiet machine, half of
  the watch's 30. The watch knows nothing of a boat still to come, so 14 s more of any hanging in the same place cut the call.

## 5. Checks

`npm run typecheck`; the unit tests of the round (7), the guide's and the setup skill's. `npm test` on a machine under load: 6,390
of 6,407 passed, 13 failed, 4 skipped. None of the 13 is in a file that imports what the round changed. Their eleven files were
run again when the load was lower, with the round and on the commit before it:

- eight fail in both: four digests of numbers (`biomeClean1`, `boatMotionClean1`, two of `vanillaStepClean1`), three checks of the
  supervisor (`boxControl`, `programs`, `supervisor`) and one of timing (`offLoop28c4`);
- four pass in both: `offLoop28c3`, `trail25e` and two of `vines19f5`;
- one of timing, `lavaHandover10z`, failed once more with the round while the commit before passed; run alone it passed five times of
  five in both.

The `stuck` count was added after the two replays in the eval harness; it was seen in the traces of [`mode10`](mode10.md)'s runs.

## 6. Open

- The run's stand of 30 s was not made again on a quiet machine.
- The boat before the watch's cut is a change of goTo's order (5t) or of the watch (10k), which every task has: not made, the
  owner's to decide.
