# airstop1: the plugin's stop in the air over a deadly drop

Round of 2026-12-17, on `main` at 736fe9da, while the cloud batch tobycm12 (Haiku 5.5 at effort high, code `736fe9da`) still
ran: its traces, logs and recordings were read from the bucket and nothing of the batch or its watcher was touched.

The owner's question that began it (2026-12-17, translated): "was the lava only the result because he was pushed in there,
or did e.g. the lava guard not hold". The investigation of the batch's eleven lava and fire deaths is
`runs/lava-tobycm12/report.md` (German). Two of them, runs 01 and 49, had the same cause: the pathfinder's own stop in the
middle of a jump, over a shaft down to lava. The owner's word after the report (translated): "pathfinder stop, but check
this and confirm it once more very exactly that nothing else set it off there".

Files: `src/body/nav.ts` (`airStopKnobs`, `AIR_HOLD_TICKS`, `deadlyUnderTheBox`, `keepTheRecentringOnTheFloor`'s two new
parts), `src/body/jumps.ts` (`jumpFlightKept`: 11e's flight of a bot), the unit test `src/body/airstop1.test.ts` (new), the
fixture `src/body/testing/fixtures/sites/airstop1-01.json.gz` (new: run 01's shaft read from its recording at 4109.0 s), the
server test `src/body/airstop1.itest.ts` (new), this record, the roadmap's entry.

## 1. The cases

**Run 01** (tobycm12, 68.6 min, the Nether, a basalt delta). The model's `mc.goTo({x: 0, y: 100, z: -172}, {range: 4})`, a
staged walk (38 blocks off). The fall record's ticks (times before the death, position, keys after the tick's listeners; `c`
is sneak):

```
-6.46  -29.8 80   -148.1  g  fs
-6.42  -29.7 80   -148.3  g  fs
-6.36  -29.5 80.4 -148.7  a  fjs     the sprint jump north over the shaft (-30, 73..80, -150)
-6.31  -29.5 80.8 -149    a  fs
-6.26  -29.4 81   -149.2  a  fs
-6.21  -29.3 81.2 -149.5  a  -       the stop: no key, no speed (the guard: "speed 0.000")
-6.16  -29.4 81.2 -149.5  a  bc      the placement's edge walk: back and sneak
 ...   (ten ticks of bc, z -149.5 to -149.3)
-5.71  -29.4 78.6 -149.3  a  -
-5.36  lava at (-29.4, 73, -149.3), 8.3 down
```

The lava guard at -6.18: "at -29.35,81.17,-149.48 in the air (speed 0.000): back would touch the lava at -30,73,-150 in 16
ticks; nothing keeps it off: the keys as they are". At the stop the body's box (0.6 wide) was over the shaft's cell alone,
and within 0.2 of its middle on both axes: the stop moved nothing, so 5q's guard (which acts on a stop that moved the body)
had nothing to look at. The edge walk carried the body 0.18 back toward the block it had left, its box's face at z -149.3
touching the block's side; it slid down it into the lava.

**Run 49** (117.7 min, the Nether, during the reflex `take_cover`, which walks through the plugin too). The first stop in the
air recentred the body over the open column; 5q set it back over the block it left (-5.835: "in the air at 141.32,-212.16:
stopped over the block it left, 141.75,-212.16, not 141.32,-212.50"). The next tick the plugin stopped again and put it on
its cell's middle, x 141.75 to 141.5 and z -212.16 to -212.5 (both more than 0.2 off), over the open column; 5q acts once in
an airtime (5t's rule, n4 run C's kick) and let it be. Then back and sneak, and 34.6 down into the lava.

## 2. What stopped the body: confirmed, and what is not known

**The speed was taken by the plugin's `fullStop`** (mineflayer-pathfinder's `index.js`: every key let go, the speed across
set to 0, the position put on its cell's middle on an axis more than 0.2 off). Every other writer was looked at:

- **The bot's speed across** is written in `src/body` by `castPortal.ts` (its cast only), `ontoItsBlock` in `nav.ts` (on the
  ground only), `intoTheMiddle` in `nav.ts` (a floor block and 1.5 s with no key: runGoal's wedged watch), 11e in `jumps.ts`,
  `pushOut.ts` (a box in a wall: not so), `mount.ts` and the boat and horse rides (not riding). mineflayer itself writes it
  only from the server's packets (a teleport, a velocity, an explosion): the recording has none for the bot in that second.
- **11e** (`keepJumpsOnTheirLanding`) runs after the plugin's listener; had it held the flight, it would have pressed forward
  toward the landing (no `f` in the samples) or let go of every key each tick (the `bc` acted: the body drifted with them).
  It is armed only for a jump onto a landing between lava, which this was not.
- **The back key** is pressed literally only by `boatDrop.ts`, `castPortal.ts` and `cubeFight.ts`, none of them at work.
  nav's `backOffDeadlyEdge` only lets back go. Back and sneak together, toward a target, is the plugin's `moveToEdge`, the
  walk to a block's edge before a bridge placement.
- **The lava guard** said "nothing keeps it off: the keys as they are": it changed no key. Its one way out in the air, the
  retreat to its anchor (the middle of the last cell the body stood on within 0.2 of it on both axes, `keepAnchor`; tried
  only within 2 of the body), was not there: the run's sprint came onto the take-off block diagonally (on the ground at
  -29.87, -148.10, 0.37 and 0.40 off that cell's middle) and never near a middle in its last ticks, so the anchor lay farther
  back. On the server (section 5) the same jump with an anchor 1.98 off is carried back onto the block by the retreat's first
  push (the 0.019 the run's drift lacked); with the anchor more than 2 off the guard says the run's words and the body follows
  the run's way into the lava.
- **No reflex** began before the lava (`escape_lava` at -5.30 is the first reaction), and 5q did nothing in 01.
- **No block changed** within 24 blocks of the shaft in the recording from 4108.0 s to the placement at 4110.33 s: the
  plugin's reset on a block update near its path (`block_updated`) did not happen.
- **The replay** (`airstop1.test.ts`, the fixture of 01's own shaft, mineflayer's physics, the listeners in the bot's order):
  with only the plugin's two stops and its edge walk, the body follows the run's samples to a hundredth (the stop at
  -29.35, 81.17, -149.48; the drift to z -149.30; down at -29.37, 73, -149.30 against the run's -29.4, 73, -149.3).
- **The real plugin does it by itself** (the server test's `plugin@4`, section 5): its own parkour jump over the run's shaft,
  a new goal at the arc's top (the plugin plans from the cell its position floors to in the air). In that tick it took the
  speed with nothing to recentre, the next tick it walked the edge (sneak and back, its look away from the target), and the
  line came down in the lava at z 0.70 relative to the shaft, the run's -149.30.

**Not known: which of the plugin's ways called the first stop.** The `-` tick is a `fullStop` with no edge walk in the same
tick, and the next tick a placement's start (a second `fullStop` and `moveToEdge`). In the plugin's code that is its arrival
at a node with a dig or a placement next, a path's end (the goal reached: a stage of the staged walk ends with the plugin's
own stop, since walk1's hand-on wants the ground), or its `stop()`. Its plain reset (`resetPath`: a goal set, a block update,
"stuck") lets go of the keys but keeps the speed, and the samples show the speed gone in that tick (the position at -6.16 did
not move on). The trace keeps no path of that second (the fall record's path is a later one), so which of these it was cannot
be read. The edge walk's direction (toward +z, back over the block left) says that the next path began at the cell the body's
position floored to in the air, (-30, 81, -150), with that cell's floor (the shaft's open top) taken for the reference block.
The fix does not depend on which way it was.

## 3. The change

`nav.ts` `keepTheRecentringOnTheFloor`, a listener after the plugin's (5q's), with `airStopKnobs.on` (`AIRSTOP1=off`: the
line):

- **A stop that only took the speed** (01): in the air, the body not moved by the listeners, its speed across not 0 after
  the tick's physics (5q's capture, the first listener) and exactly 0 after the plugin's listener (no physics between: a
  listener took it), not once already in this airtime, not in water or lava, no
  11e flight kept (`jumpFlightKept`), and every cell under the box a deadly drop (`deadlyUnderTheBox`: `deadlyColumn` from the
  level the feet come down on, 21 open or down to lava or fire; water stops it). Then the body is set back over the block it
  left by 5q's own rule (within half a block, its box 0.05 over the block's edge, the box free there, the feet not below the
  block's top), and held.
- **5q's set-back over a deadly drop** (49): where 5q sets the body back over the block it left and the stop's place was
  over a deadly drop, it is held too.
- **The hold**, until the body is on the ground, in a liquid, dead or `AIR_HOLD_TICKS` (30) are over: every tick after the
  plugin's listener the keys forward, back, left, right, sprint and jump let go (sneak kept: the edge walk's), and a further
  stop of the plugin's that moves the body (no speed across, within 0.75, at its height) undone to where the body was. This
  puts nothing anywhere new: n4 run C's kick came of set-backs into a block's side, and the body here stays where 5q put it.

Everywhere else everything as before: on the ground, over a drop that is not deadly, with 11e's flight, a stop that moved the
body by more than 0.75 or not at its height, and 5q's set-back where the stop's place has ground under it.

## 4. Tests

- **Unit** (`airstop1.test.ts`, 4 tests): `deadlyUnderTheBox` at the shaft; 01's jump from the fixture (line: into the lava,
  5q silent; fix: down on the block at y 80, never under its top, the words said); 49's pair a tick earlier (line: 5q sets it
  back, the second stop into the lava; fix: held, both words); the same jump over the shaft floored three down (nothing
  done). The tests of 5q and 10o (`ledgeFall10o.test.ts`, `caveLava7p.test.ts`, `nav.test.ts`) pass as before.
- **Server** (`airstop1.itest.ts`): the run's shaft from the fixture laid under the sky arena's floor (the take-off block,
  the shaft one wide down to its lava 7 under the floor's top, the landing one up beyond it, the trench west), the plugin's own
  walk from the run's place on the ground with nav's movements and its parkour jump over the shaft, the lava guard's anchor
  more than 2 off as the run's sprint left it. At a tick in the air (`<kind>@<tick>`): `stops01` the run's two stops and the
  edge walk done in the plugin's place among the listeners (as `edgeStop.itest.ts` does), `stops49` the same with a first
  stop that recentres over the shaft, `plugin` a new goal for the real plugin. See section 5.
- **The server tests round 5q and 11e**, run again with the fix on: `edgeStop.itest.ts` (5q's own, n4 C's kick among them)
  6 of 6, `ledgeFall10o.itest.ts` 5 of 5, `deltaLava11e.itest.ts` 14 of 14, `deltaFall.itest.ts` 7 of 7,
  `caveLava7p.itest.ts` 6 of 6, `bridgeStart10y.itest.ts` 20 of 20. `npm run typecheck` clean; `npm test` 6223 of 6232 with 4
  skipped and 5 failed, none of them the body's: two timing tests of 28c3 and 28c4 that pass alone, and three of the
  supervisor's (`boxControl`, `programs`, `supervisor`) that fail alone too and import nothing of `src/body`.
- **Before the shaft was laid whole** the drill had a hole over a lava pool and a jump pressed by hand: nav's step guard and
  the lava guard on the ground held that jump (not the plugin's planned one), and the body never left the floor. The
  plugin's planned jump is what those guards let through, as in the run.

## 5. Measurements

Server test, 2026-12-17, a test server of the tests' seed, two reps a case and arm (12 tests, all passed). Places relative to
the shaft's cell (x, y from the floor's top, z; the take-off block is z 1 to 2, the shaft 0 to 1):

| Case | Stop at | Line (knob off) | Fix (knob on) |
| --- | --- | --- | --- |
| `stops01@4` | 0.59, 1.17, 0.52 | 2 of 2 in the lava, down at 0.58, -7, 0.70 | 2 of 2 on the block, 0.59, 0, 0.75 |
| `stops01@5` | 0.63, 1.25, 0.25 | 2 of 2 in the lava (5q set it back, the second stop) | 2 of 2 on the block, 0.75 |
| `stops49@3` | 0.54, 1.00, 0.79 | 2 of 2 in the lava (5q, the second stop) | 2 of 2 on the block, 0.79 |
| `stops49@5` | 0.63, 1.25, 0.25 | 2 of 2 in the lava | 2 of 2 on the block, 0.75 |
| `plugin@4` | 0.59, 1.17, 0.52 | 2 of 2 in the lava, down at 0.60, -7, 0.70 | 2 of 2 on the block, 0.75 |
| `plugin@5` | 0.63, 1.25, 0.25 | 2 of 2 on the block, 0.89 (5q set it back; no second stop) | 2 of 2 on the block, 0.75 |

Never kicked, in no arm. The line of `stops01@4` is the run's tick for tick from the stop on: the guard's words ("no key would
touch the lava ... nothing keeps it off: the keys as they are"), the drift under sneak and back from z 0.52 to 0.70 (the run's
-149.48 to -149.30), the box's face on the take-off block's side and down it to the lava's floor. `plugin@4` is the real
plugin's own: in the tick of its new goal the speed taken and nothing recentred, then its edge walk (sneak and back), the run's
`-` then `bc`. In `plugin@5` its stop recentred the body over the shaft, 5q set it back, and the plugin made no second stop:
its edge walk carried the body on to 0.89. The fix's words in every fix row: "over a deadly drop, its speed taken: over the
block it left" (a stop at its place) or 5q's set-back with "(a deadly drop under it), no key until down", and from the next
tick "stopped again, held there over the block it left" where a second stop came.

With an anchor of the lava guard 1.98 off (the arena's middle, before the drill set it farther), `stops01@4`'s and
`plugin@4`'s lines came down on the block too, by 0.011 of the box: the guard's retreat in the stop's tick pushed 0.019 toward
it (section 2).

## 6. Open

- Which of the plugin's ways called 01's first stop (section 2).
- The stop in the air is the plugin's at a path's start, end or node; the plugin is not changed. A stop over a drop that is
  not deadly is left as it is (the body comes down into the drop: what 5q has done since 5t).
- 49's walk was a reflex's (`take_cover`) and 01's a model's goTo; the hold is the same for both. Not seen in a run yet.
- The lava guard's anchor (section 2): a body that sprints onto a block diagonally may never stand within 0.2 of its middle,
  and the guard's retreat in the air then has nothing near to go to. Not changed here: with the fix the body is held over
  the block it left before the guard is asked.
