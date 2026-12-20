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

- `vines19f5.test.ts`, the walk down the open wall's ladder (126), failed now and then on Windows and on Linux alike,
  before the round too, and its cause was not found in the round: pub12b below has it.
- 23 more test files plan a way with one `compute()`. Each holds as long as its process sets navigation up
  for one bot at most; one that sets it up for more gets parts of ways on a busy machine, as the ladder test did.
- Other test files may wait for something that does not hold the loop and have been lucky so far: they would show as
  cancelled tests on Node 22 and get the same import.
- With the loop held, a test that waits for something that never comes hangs until the job is ended, where Node 22
  cancelled it before.
- The typecheck needs more than 2 GB of heap. On a runner with 7 GB of memory (GitHub's for a private repository) it
  ended with "heap out of memory"; on the public repository's runner it passes. The workflow is unchanged.
- On a Windows machine that ran the suite before the round, the directory `\w\server-data-3` is still on the
  checkout's drive, empty; nothing removes it.

## pub12b: the ladder test's search runs to its end

The CI's run on the public repository after pub12 (Linux, Node 22): of 6,264 tests 6,259 pass, 4 are skipped, none is
cancelled and one fails, the ladder test of `vines19f5.test.ts`, as in both runs before it: the line's walk is
"reached" after 15 ticks at the height it began at.

The cause: the test's planner called the path search's `compute()` once and took its answer for the way. The same
file's `navPlanned` sets navigation up for a bot at each call, so the file's process is one of several bots, whose
searches compute in slices (`src/body/pathBudget.ts`, w12: a share of each 50 ms window, smaller the busier the
thread). On a busy machine the one `compute()` came back after 15 to 20 ms as "partial" with the part of the way
found so far (17 of 21 nodes, 26 of 33 in the runs written out); a walk over a part that ends on the rim is over
after a few ticks. The planner now calls `compute()` until the search is over, as `navPlanned` does. The longer
limit tried in pub12 could not help: the slice replaces the search's own limit for each call.

Checked on Windows with eight copies of the file run at once, the plans written out: before, one of the 80 tests
failed and searches came back partial; after, in two such runs, all 160 tests pass, 378 searches were carried on
after a part and every plan was a success.

## pub12c: the trail test's ticks are 50 ms apart

The CI's run on the public repository after pub12b (Linux, Node 22): of 6,264 tests 6,259 pass, 4 are skipped, none is
cancelled and one fails, another one than before: `src/body/trail25e.test.ts`, "a teleport, lava, a ride and the way
out of the Nether end the piece", with 'teleport' where 'lava' is expected. The ladder test passes. The same test had
failed once in a run of the whole suite on Windows.

The cause: the test reads the trail's pieces by their place in the list. The list is kept in the order the pieces
began (`prunePieces` in `src/body/trail.ts`), and of two pieces that began in the same millisecond the one that
ended later comes first. The test's ticks came microseconds apart, so its first piece and the one after the teleport
began in one millisecond; whenever the next millisecond came before a later tick ended the second piece, the two were
listed the wrong way round. The test now has a clock of its own that moves 50 ms at each tick, as a game's ticks are
apart.

Checked on Windows with the one test run 20,000 times in a file: in its form of before 63 fail, each with the wrong
order read at one of the test's three places (27, 21 and 15 times); in the new form none, and the clock is the real
one again after the test. The typecheck.

Left as it is: `prunePieces`. Nothing in the game reads the order of the pieces (a route over them joins them by
their cells, `trailRoute`), and which pieces are kept does not depend on it. In a game two pieces can begin in one
millisecond only where ticks come back to back, which the library makes up after a stall (four at most).

The whole suite with the change, on Linux and Node 22: of 6,264 tests 6,260 pass, 4 are skipped, none fails and none
is cancelled. It ran as the unit tests alone on a runner with 7 GB of memory, where the typecheck does not pass
(above); the suite takes 29 minutes there, 11 on the runner of the runs before. On Windows and Node 24, in this
round's checkout: 6,246 pass, 5 are skipped and 13 fail, none of them a test this round or the two before it touched.
Ten are tests that compare source text and meet the CRLF line ends this checkout has had on disk since before pub11,
two are the site managers' (process signals on Windows) and one is a long test at its time limit (`magmaColumn8h`).

## pub12d: the turn test turns as a planning loop does

The CI's run after pub12c (Linux, Node 22): of 6,264 tests 6,259 pass, 4 are skipped, none is cancelled and one
fails, one that had passed in the six runs before: `src/body/pathBudget.test.ts`, "a planning loop's turn: the event
loop let go at once while the window has room, else until the next window", at its last line, "the next window has
room". The trail test and the ladder test pass.

The cause: `pathTurn` waits for the end of a spent window by a timer of as many whole milliseconds as are left, and
the test asked for room in the next window after that one turn. A timer of Node goes by a clock of whole
milliseconds and can come a part of a millisecond before the window's end as `performance.now()` has it; the window
is then still the spent one. Measured on Linux with Node 22, a turn at a spent window 1,200 times in a process, twice:
289 and 359 of them ended before the window's end, by 1.6 ms at most, and with four such processes at once 117 to 189
of 800. All but two of those were given nothing (the window ended in the moment after), and each had room after one
more turn. On Windows with Node 24 none of 1,200 came early.

Nothing in the game takes one turn for enough: every loop that plans back to back turns while its search's result is
a part (`nav.ts`, `edge.ts`, `lavaBridge.ts`, `swim.ts`, `reflexes.ts`), and a search given nothing returns its part
at once, as it does whenever the window is spent. Such a loop makes one more turn of about a millisecond.
`pathBudget.ts` is left as it is.

The test now reads what the turn asks its timer for off the call (the rest of the window in whole milliseconds, by
the time before and after the call) and then turns as a planning loop does until the search is given something,
within the 200 ms it allowed before. A turn that does not wait still fails it (tried with the wait set to 0: "asked
for 0 ms with 49 ms of the window left").

Checked on Linux with Node 22 with the test in both forms many times in a file: alone, the form of before fails 90 of
400 and the new one none of 400; four such files at once, five times: the form of before fails at its last line 218
to 273 of 1,200 each time, the new one none of 6,000. (In three of the five, each file's first test also failed the
zero timeout's 250 ms while the four processes started on two cores; with another test first, none did. The test here
is its file's eighth.) The changed file five times there and on Windows: 8 of 8. The typecheck.
