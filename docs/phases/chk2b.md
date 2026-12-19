# Round chk2b: the arena's reset puts the bot in the middle of its cell

Branch `rework/phase-chk2` (the same as chk2's, its tip `308495d4` in main), worktree `.worktrees/chk2`. Server tests
with `npm run test:file -- --keep`, one job at a time behind the CPU gate, beside old1, old3, old4, old5 and chk3b.
Scratch, not committed: `.lab/` (the lab `arenaReset.itest.ts`, the job scripts, every job's output in
`logs/<job>.log`).

## 1. The case

chk2's open point 1: the arena's reset (`src/body/testing/arena.ts`) leaves the bot up to 0.3 off its cell's middle.
chk2 traced it in lookAudit8b: after a case that left a pillar under the bot at the arena's middle, the next case
started 0.295 east of the middle, and from there pillarUp7h's first jump met the next column's ceiling ("climbed 0 of 2
... rose 0.20 in 1 s"). chk2 made the pillar right from off the middle (`pillar.ts`, `pillarKnobs.centreUnderCeiling`);
this round makes the reset right, so that every case after a pillar starts where its test was written for. The owner's
word through the coordinator: every server test is to pass every time, not by luck.

## 2. The cause

`reset()` fills the box (the barrier shell, air inside, the stone floor), kills, clears, gives the effects, sets the
time and then teleports the bot to the middle, all over RCON, and waits until the client stands within 0.3 of the
middle, on the ground, with an empty inventory and stone under it. The server runs each RCON command between its ticks
and sends the teleport's position packet at once, but the fill's block changes only with its next tick's chunk updates.
When the teleport comes before that tick, the client for one tick or more stands in its old view of the box: inside the
pillar the last case left at the middle. 8e's push out of a wall (`pushOut.ts`, as a player's client pushes
itself out of a block) then moves it 0.1 a tick toward the nearest free side, and the ground's friction carries it on
to 0.295 (chk2's trail: 0.100, 0.191, 0.241, 0.268, 0.283, 0.291, 0.295). The ready check takes 0.295 as the middle, and
it may take the bot while the push is still on: in the lab the line's reset returned 13 times with the bot 0.314 east
and 0.214 north of the middle, past the check's own 0.3 (it had passed the check on the way), and 15 times 0.295 east.

How often depends on the machine's load: the server's ticks against the RCON commands' timing. During a reset and the
second after it the server made 15 to 19 ticks in 1.8 to 1.9 s (about 9 a second on this machine beside the other
rounds' servers), so a tick was about 110 ms and the teleport fell before the fill's tick in 0 of 36 resets of one lab
job and in 9 of 32 of the next (section 4.1).

A second way to the same place came up with this round's first fix: after a death. walls7d resets the arena after a rep
in which the bot died on its own pillar of five at the middle (z1n-s5's kind). After the respawn the client kept its old
view of the box until the teleport, however long the reset waited (20 of 20 resets in the lab, section 4.1), so the push
could come all the same; in walls7d the fix's reset then found the bot at (8200.205, 200.000, 8200.795), 0.295 off on
both axes, and failed after 8 s ("arena reset did not settle"), where the line's 0.3 had let the next rep start there.

## 3. The change

### 3.1 Two ways, measured

Both in an uncommitted `arena.ts` on `308495d4`, behind one experimental knob of three values, in my lab
`arenaReset.itest.ts`: per reset the state a case leaves first ("hall": 7h's hall, a ceiling 3 thick over 17 x 17, its
two cells over the middle dug and the bot on a pillar of two at the middle, as pillarUp7h leaves it; "pillar": the
pillar of two alone; "plain": the bot on the floor 3 east, nothing left; later "dead": the bot killed on a pillar of
five at the middle and respawned, as walls7d leaves it), then `reset()`, the arms in turn each rep; recorded the offset
(the largest of x, y and z) when `reset()` returns and 1 s later, the client's moves after the teleport, the position
packets, the reset's time, and from the second job on whether the client still read the box otherwise when the teleport
was due.

- "wait": before the teleport, wait until the client reads the box as the fill left it.
- "again": after the ready check, wait until the client stands still for two ticks, and teleport again while it is more
  than 0.01 off (3 teleports at most).

| Job (test server) | Kind, resets an arm | Line: pushed off (largest) | "wait": pushed, box unseen at the teleport's time | "again": pushed at return, second teleports | Median ms line / wait / again (largest) |
| --- | --- | --- | --- | --- | --- |
| ar-1 (5) | pillar 12, plain 12 | 1 of 24 (0.314) | 0 | 0, 2 | 842 / 859 / 959 (1440) |
| ar-2 (3) | hall 16 | 2 of 16 (0.295) | 0, 11 of 16 | 0, 2 | 847 / 885 / 951 (1480) |
| ar-2 (3) | pillar 16 | 3 of 16 (0.295) | 0, 12 of 16 | 0, 2 | 845 / 878 / 953 (1492) |
| ar-2 (3) | plain 16 | 0 of 16 | 0, 0 | 0, 0 | 844 / 848 / 934 (969) |

"wait" left no push in 72 resets; the client had not read the rebuilt box when the teleport was due in 23 of the 32
resets after a pillar, so without the wait those 23 were each a chance of the push (the line had 5 of 32). "again" also
ended every reset at the middle, but each push it caught cost a second teleport and the bot's standstill first: those
resets took 1.37 to 1.49 s.

### 3.2 The choice: wait for the rebuilt box, and teleport again where the wait cannot help

The wait goes to the cause: it keeps the client from standing in the last case's blocks at all, at -9 to +64 ms on a
reset's median against the line (every table here), and the bot is never moved by the push. "again" corrects the result
after the push, at about 0.5 s a time, and its standstill check is what decides; alone it would leave the push to happen
and the reset to watch for it. So the wait came first (commit `3f93e815`).

The death in walls7d (section 2) is a case the wait cannot see: the client's old view of the box stays until the
teleport whatever the reset waits, so the wait runs to its cap and the push can still come after it. For that case the
reset teleports again, the measured "again" arm kept as a net behind the wait (`6fb9a9c3`): once the client has taken
the last teleport (its position packets counted), stands still on the floor with the inventory empty, and is more than
0.01 off, the teleport is sent again, three times at most. In the lab's 20 resets after a death the net sent the second
teleport three times, each where the push had come, and every reset ended at the middle (section 4.1). The wait's cap
went from 3 s to 1 s (`0c83d4ca`): in the lab the client read the rebuilt box at most 72 ms after the rebuild began (the
poller's last stale read at 306 to 372 ms of a reset whose first 300 ms are its pause) in every reset but those with the
wait after a death, and there the 3 s were waited in vain each time.

The ready check takes the middle within 0.01 (it took 0.3): what is not there after 8 s fails the reset as before, with
the bot's place to three decimals.

### 3.3 What changed in `arena.ts` (for the merge with old3's and old4's changes)

All in `src/body/testing/arena.ts` (commits `3f93e815`, `6fb9a9c3`, `0c83d4ca`, `5840bb0d`; nothing else of the
harness):

- `import { Vec3 } from "vec3";`
- `export const arenaKnobs = { centre: ... }` after the `Arena` interface, with the round's comment (`ARENA_CENTRE=off`:
  the line).
- In `openArena`, before `reset`: `rebuiltSeen()`, which polls `bot.blockAt` over the box (x and z from -12 to 12, y
  from -1 to 8: stone at y -1, air above) every 25 ms until it reads as the fill left it, 1 s at most; a cell of a chunk
  the client does not have counts as read; nothing to wait for out of the overworld.
- In `reset`, after `time set day` and before the teleport: `if (arenaKnobs.centre) await rebuiltSeen();`. The teleport
  is a local `teleport()` (the same `tp` command as before); a `forcedMove` listener counts the teleports the client
  took (removed in a `finally`).
- The ready loop: `within` is 0.01 with the knob, 0.3 without; the rest of the check (on the ground, the inventory
  empty, stone under the feet) is split out as `settled`; with the knob, a bot that is settled, still since the last
  poll, has taken every teleport sent and is not in the middle is teleported again, 4 teleports in all at most.
- The error of a reset that did not settle shows the bot's place with `toFixed(3)` (was `toFixed(1)`).

The order of the reset's commands, its sleeps (300 ms before, 400 ms after) and its 8 s are unchanged.

## 4. Measurements

### 4.1 The offsets the reset leaves, line against fix

The lab `arenaReset.itest.ts` on the committed code, the line (`ARENA_CENTRE=off`) and the fix in turn each rep. "Over
0.01": the reset returned with the bot more than 0.01 off the middle in x, y or z (the same 1 s later in every case);
"pushed": the client moved by itself after the teleport.

| Job (commit, test server) | Kind | Line: over 0.01 (largest) | Fix: over 0.01, second teleports | Median ms line / fix (fix's largest) |
| --- | --- | --- | --- | --- |
| ar-3 (`3f93e815`, 2) | hall, pillar, plain, 12 each | 0 of 36 | 0 of 36, - | 939, 948, 975 / 959, 967, 966 (3580) |
| ar-4 (`3f93e815`, 2) | hall 16 | 6 of 16 (0.314) | 0 of 16, - | 832 / 888 (907) |
| ar-4 | pillar 16 | 3 of 16 (0.314) | 0 of 16, - | 835 / 876 (906) |
| ar-5 (`6fb9a9c3`, 2) | dead 10 | 1 of 10 (0.314) | 0 of 10, 1 | 894 / 3920 (4254; the wait's cap was 3 s) |
| ar-5 | pillar 10 | 6 of 10 (0.314) | 0 of 10, 0 | 833 / 869 (904) |
| ar-6 (`5840bb0d`, 11) | dead 10 | 0 of 10 | 0 of 10, 2 | 882 / 1922 (2388) |
| ar-6 | hall 10 | 2 of 10 (0.295) | 0 of 10, 0 | 843 / 884 (910) |
| ar-6 | pillar 10 | 4 of 10 (0.314) | 0 of 10, 0 | 835 / 899 (910) |
| ar-6 | plain 10 | 0 of 10 | 0 of 10, 0 | 834 / 831 (847) |
| **all** | | **22 of 128** | **0 of 128**, 3 (each after a death) | |

Every push on the line was the whole push, 0.295 east or 0.314 east and 0.214 north, never a part of it, and none came
after a case that left nothing at the middle (plain: 0 of 22). ar-3 ran at a quieter time and saw no race at all; its
one fix reset of 3.58 s was a hall reset in which the wait ran to its then cap of 3 s (open point 1). After a death the
client read the rebuilt box only after the teleport in 20 of 20 resets with the wait (the last stale read at 3354 to
3396 ms with the 3 s cap, 1325 to 1393 ms with the 1 s cap), so there the wait costs its whole second and the net does
the work: 3 of 20 pushed, each caught by one second teleport. Every reset with the wait, the net or the experimental
"again" (128 here, 144 in section 3.1) returned with the bot at the middle to the thousandth. Without a death the fix
costs -9 to +64 ms on a reset's median (ar-1 to ar-6).

### 4.2 lookAudit8b with the line's pillar (`PILLAR_CENTRE=off`)

lookAudit8b's 12 tests a run, with chk2's pillar fix off (`PILLAR_CENTRE=off`) in every run; the line also with
`ARENA_CENTRE=off`. pillarUp7h and pillarUp7hKnock are the two cases that follow a pillar.

| Arm | Runs (commit, test server) | pillarUp7h | pillarUp7hKnock | The rest of the file |
| --- | --- | --- | --- | --- |
| line | la3-line-1 (`3f93e815`, 2), -2 (`6fb9a9c3`, 2), -3 (`6fb9a9c3`, 1), -4 (`3f93e815`, 11) | 4 of 4 | 3 of 4 (la3-line-1: "climbed 0 of 2 (the jump and place under the feet did not take, once (rose 0.20 in 1 s))", chk2's signature) | green in all 4 |
| fix, first form (the wait only) | la3-fix-1 to -4 (`3f93e815`, 2, 6, 6, 6) | 4 of 4 | 4 of 4 | green in all 4 |
| fix as committed | la4-fix-1 to -4 (`5840bb0d`, 1) | 4 of 4 | 4 of 4 | green in all 4 |

chk2 had the line at 2 of 4; here it went 3 of 4, because the push comes only when the teleport falls before the fill's
tick (section 4.1: 0 of 36 in one lab job, 9 of 32 in the next). The fix went up in all 8 runs. The line's arms of
`6fb9a9c3` run the same code as `3f93e815`'s with `ARENA_CENTRE=off` (the knob takes the wait, the net and the 0.01 away
together).

### 4.3 Neighbours, once each

Each file once on the fix and, where it was red, once on the line (`ARENA_CENTRE=off`) beside it. These are old red
files of old3 and old4; I say only whether this change moves them.

| File | Fix (commit, test server) | Line | Moved by this change? |
| --- | --- | --- | --- |
| `lookAudit8b.itest.ts` (default knobs) | 12 of 12 (`3f93e815`, 6); 12 of 12 eight times more with `PILLAR_CENTRE=off` (section 4.2) | section 4.2 | no red to move |
| `pillarUp7h.itest.ts` | 3 of 3 (`3f93e815`, 6) | not run | no red to move |
| `cosmetics.itest.ts` | 4 of 5 (`3f93e815`, 6): "standing, the watcher sees it look round slowly ...": `slowly: 8.1° in 50 ms` (limit 8), the gate's idle 70.7 %; again 5 of 5 (`6fb9a9c3`, 6) | 5 of 5 (`6fb9a9c3`, 6) | no: the look round starts where the reset leaves the bot either way and measures the turn only; the red is chk2's open point 3 (the watcher's bunching under load, section 7) |
| `walls7d.itest.ts` | `3f93e815`: the reset after rep 2 of z1n-s5 (the bot dead on its pillar) failed, "did not settle: bot at (8200.205, 200.000, 8200.795)" (section 2); with the net 3 of 4 (`6fb9a9c3`, 6): z1n-s5 red, alive 1 of 3 (died in reps 2 and 3, "flee_group: 4 zombie"), the reset after each death settled; the same at `5840bb0d` (7): 3 of 4, alive 1 of 3, the resets after both deaths settled | 3 of 4 (`0c83d4ca`, 11): z1n-s5 red, alive 2 of 3, walls 2, 0, 1 | the first form of the fix made it worse (a failed reset), the committed one does not: z1n-s5's red is the zombies' fight on the pillar on both arms, every rep of both arms starting on the pillar at (0.5, 5.0, 0.5) (the test puts the bot there itself) |
| `survival.itest.ts` | 43 of 47 (`6fb9a9c3`, 6) | 40 of 47 (`5840bb0d`, 1) | no. The fix's four reds are four of old4's eight (section 2 of `docs/phases/old4.md` on main: "a flight that gets nowhere (4m)", the tower top and its edge, the 1-wide tunnel), red on the line too; this branch does not have old4's changes. The line's three more reds ("attacking a mob that a reflex has just killed": the defend reflex timed out; "withering with two mobs close": no reaction in 10 s; "right after a start under a roof": its goTo "taken over" at once) follow tests that leave nothing at the arena's middle, so the reset's place is the same on both arms there: one run each, under load, not attributed |

## 5. Tests

- `npm run typecheck`: clean, at every commit and at `5840bb0d`.
- Unit tests: `arena.ts` has none of its own (a harness of the server tests). The whole suite once at `5840bb0d`, with
  no server job of mine running: 5,241 tests, 5,234 pass, 2 fail, 5 skipped. The two are
  `src/brain/town/managers.test.ts` ("the site managers are started once ..." and "a manager whose process ends badly
  ..."), the known reds on Windows (chk2 had the same two).
- Server tests: the lab (section 4.1, 256 resets on the committed code, 216 more on the experimental arms), lookAudit8b
  13 times (section 4.2), the neighbours (section 4.3). All with `npm run test:file -- --keep`, one job at a time behind
  the CPU gate.

## 6. Model-facing text

None. The harness only; the error of a reset that did not settle shows the bot's place to three decimals now (it showed
one). No model reads it.

## 7. Open points, each with a recommendation

1. **One wait of 3 s without a death** (ar-3: a hall reset of 3.58 s, the wait at its then cap; not seen again in the 72
   fix resets without a death of ar-4 to ar-6, whose poller would have named the cell the client still read otherwise).
   Cause not found. With the cap of 1 s it costs at most a second, and the net catches a push after it. Recommendation:
   nothing now; if a reset's time shows it again, run the lab (`.lab/arenaReset.itest.ts`, kept in the worktree).
2. **After a death the client reads the arena's box only after a teleport** (20 of 20 in the lab). mineflayer keeps its
   chunks on a respawn into the same dimension (`lib/plugins/blocks.js`, the `respawn` handler returns when the
   dimension and the world's name are the same), and the client's view of the rebuilt box did not change before the
   teleport, however long the reset waited. In the harness this costs the wait's whole second after a death (1.9 s
   against 0.9 s a reset) and the net does the work. Whether a bot in a game reads stale blocks near its respawn point
   the same way is not measured. Recommendation: nothing in the harness; if a death of a whole run ever points at blocks
   read wrong right after a respawn, measure it on a test server first (die, change a block beside the spawn point, read
   it).
3. **cosmetics' look round went red under load once more** (chk2's open point 3: `slowly: 8.1° in 50 ms` against 8, with
   the gate's idle at 70.7 %; green in the two runs after it, line and fix). This is the evidence that point waited for.
   Recommendation: chk2's, in the round that owns `cosmetics.itest.ts`: take the turn over 400 ms of the clock, or
   assert on the presenter's sent look beside the watcher's.
4. **survival's line run had three reds more than its fix run** ("attacking a mob that a reflex has just killed",
   "withering with two mobs close", "right after a start under a roof"), each after a test that leaves nothing at the
   middle, so not the reset's (section 4.3). Recommendation: watch them in the next whole runs of the file on main; with
   old4's changes there, any of them red again is a case for the round that owns the file.
5. **walls7d's z1n-s5 is red on both arms** (alive 1 or 2 of 3: the bot dies on its pillar to the four zombies).
   Recommendation: none here; old3's file.

## 8. Files

| File | Change |
| --- | --- |
| `src/body/testing/arena.ts` | `arenaKnobs.centre` (`ARENA_CENTRE=off`: the line), `rebuiltSeen` and the wait before the teleport, the second teleport as the net, the ready check's 0.01, the error's three decimals (section 3.3) |

## 9. Test servers

Every job of this round ran on a test server left up by an earlier `--keep` run: test servers 1, 2, 3, 5, 6, 7 and 11
(29 jobs; the jobs that found no free one waited and tried again, `.lab/job2.sh`). I made, stopped or cleared none; they
stay up as they were. No RCON of mine to a server another job held: the lab and the tests opened RCON only on the server
their own job had claimed.

## The coordinator's review

The review merged main `87c8378e` (old2, old4, old3, old1) into the branch (`6c371a95`), with no conflict. `npx tsc --noEmit` is clean. `arena.ts` has no unit test of its own. The round's run of the whole suite has only the two known `managers.test.ts` reds.

### The code read
`src/body/testing/arena.ts` only. It is the harness, and the bot's behaviour is unchanged.
- **The wait:** `rebuiltSeen()` waits, at most 1 s, until the client reads the box as the fill left it.
- **The teleport:** it is sent after that wait. A `forcedMove` count sends it again, up to 4 in all, when the settled bot is still off the middle; that is the case after a death.
- **The ready check:** within 0.01 (0.3 with `ARENA_CENTRE=off`).
- **Unchanged:** the reset's commands, sleeps and 8 s deadline.

### Server test
On test server 7 with old1's runner, beside z25's runs, every file green:

| File | Result |
| --- | --- |
| `lookAudit8b` | 12 of 12 |
| `walls7d` | 4 of 4 |
| `survival` | 47 of 47 |
| `cosmetics` | 5 of 5 |
| `pillarUp7h` | 3 of 3 |

The end line read "5 of 5 file(s) run: none failed".

- With old3's and old4's fixes on main, `walls7d`'s z1n-s5 and survival's reds of the round's runs are green here.

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Point 3:** cosmetics' look round went red once under load in the round's runs, at 8.1° against 8. It was green here. It is watched in the next all-servers run. If it is red again, the measure moves to the bot's sent look, as chk2 recommended.
