# pub12: the unit tests on Linux and on Node 22

## The case

The CI (`.github/workflows/build.yml`: the typecheck and the unit tests on Linux with Node 22) had not run for nine
months; the project was developed on macOS and then on Windows, with Node 24. Its first run on the public repository
(2026-12-19) passed the typecheck and failed the unit tests: of 6,264 tests 7 failed and 53 were cancelled.

To tell what the publication's rounds had to do with it, the suite of the commit before them was run the same way, on
Linux with Node 22 and with Node 24:

| Run | Tests | Pass | Fail | Cancelled |
| --- | --- | --- | --- | --- |
| the commit before the publication's rounds, Node 22 | 6,237 | 6,155 | 4 | 74 |
| the commit before the publication's rounds, Node 24 | 6,237 | 6,228 | 5 | 0 |
| the first public commit, Node 22 | 6,264 | 6,200 | 7 | 53 |
| after clean1c, Node 22 | 6,264 | 6,191 | 5 | 64 |

One failure came from the publication's rounds, a digest test of clean1 whose own inputs differed on Node 22; clean1c
mended it (`docs/phases/clean1.md`). Everything else was there before: tests that hold only on Windows, tests that
measure the wrong moment, and a difference between Node 22 and Node 24. None of it is a fault of the code under test,
and this round changes tests only.

## The causes and the changes

- **Node 22 ends a test file early** (the cancelled tests, all of them; none on Node 24). A test that waits for
  something that does not hold the event loop (the timer that cuts a slow model call is unref'd, so is the looks'
  thread) is cancelled on Node 22 with "Promise resolution is still pending but the event loop has already resolved",
  and every test after it in the file with it. `src/core/testing/keepLoop.ts` holds the loop with one timer until the
  file's tests are over; the eleven files that were cancelled in one run or another import it: `offLoop28c3`,
  `offLoop28c4`, `router`, `rt2`, `rt5`, `spawn/workers`, `talk/addressee`, `talk/rt6`, `talk/rt7`, `talk/voice` and
  the supervisor's `programs`. The timers in the code stay unref'd: they must not keep an agent's process alive.
- **A lag watch read a turn too early** (`offLoop28c3.test.ts`, `offLoop28c4.test.ts`: "the line held the loop 11 ms").
  The line's arm waits for the agent to have seen the change and reads the watch at once. After a stall both the
  wait's timer and the watch's own tick are overdue; where the wait's came first, the watch was read before it had
  counted the stall. Three arms now sleep 100 ms first, as the arms beside them did already.
- **The hand-over to escape_lava timed at the wrong place** (`lavaHandover10z.test.ts`: "escape_lava 190 ms after the
  cut", on Windows too). The test polled for the reaction's interrupt and took the time when its poll came back, which
  is after the escape's first work has let the thread go: 170 ms and more on a slow machine, with the hand-over itself
  20 ms after the cut. The time is now the interrupt's own.
- **Three tests of the supervisor held only on Windows.** `boxControl.test.ts` gave the same checkout as `C:\checkout`
  and `C:/checkout`, which are two names elsewhere: off Windows the second way of writing is a slash at the end.
  `programs.test.ts` asked whether taskkill's path is absolute by the rules of the system it runs on: it is a Windows
  path and is now read as one. `supervisor.test.ts` had a remake make the world's directory `/w/server-data-3`, which
  no test may make on Linux (and which, on Windows, was made on the checkout's drive at every run): it is a temporary
  directory now.

## Checked

- The fourteen changed test files and the ladder test below, 153 tests, on Windows with Node 24: all pass.
- The same files on Linux, three times each: Node 24, all pass in all three; Node 22, no test cancelled, all pass in
  two and in the third the ladder test below failed alone.
- The typecheck. The whole suite with the round's changes ran in the CI after the commit (pub12b below).

## Open

- **`vines19f5.test.ts`, the walk down the open wall's ladder (126), fails now and then** on Windows and on Linux
  alike, before the round too: the line's walk ends as reached after 15 ticks at the height it began at. In 20 runs
  with the plan written out the plan was the same every time (success, 21 and 33 nodes) and the test passed; a failing
  run's plan was not seen. A longer limit for the plan's search did not help and was taken back. The cause is not
  found.
- Other test files may wait for something that does not hold the loop and have been lucky so far: they would show as
  cancelled tests on Node 22 and get the same import.
- With the loop held, a test that waits for something that never comes hangs until the job is ended, where Node 22
  cancelled it before.
- The typecheck needs more than 2 GB of heap. On a runner with 7 GB of memory (GitHub's for a private repository) it
  ended with "heap out of memory"; on the public repository's runner it passes. The workflow is unchanged.
- On a Windows machine that ran the suite before the round, the directory `\w\server-data-3` is still on the
  checkout's drive, empty; nothing removes it.
