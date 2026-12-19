# Round flow1: a step back from lava that runs toward the body

On main at `94a8e02d`, in the shared checkout (another session's round burn1 worked in `lavaEscape.ts` and `reflexes.ts` at the
same time; only flow1's hunks are in its commit). No eval run, no model call. Server tests on test servers the runner made
(`npm run test:file`). Scratch, not committed: the session's scratchpad `tc1/21/` (run 21's trace, server log and the
recording's piece 3) and `flow1/` (the drills' samples and the runs' output); the recording read with
`~/.cache/voxelborne/review-tools/replay_blocks.cjs` (block changes round a point from a ServerReplay `.mcpr`).

Files: `src/body/lavaComing.ts` (new: the decision, `lavaComingKnobs`, the watch of fresh lava and of the bot's own buckets,
the step), `src/body/reflexes.ts` (the reaction `step_from_lava`: the tick's read, the cut of what is under way, the take-over,
in `LIFE_SAVING`; the lava cuts it as it cuts `out_of_fire`), `src/body/lavaComingFlow1.test.ts` (new, unit),
`src/body/lavaComingFlow1.itest.ts` (new, the drills), `src/body/lavaFall12s.itest.ts` (its escape cases with the step off,
`FALL12S_COMING=on` the step's measure), `AGENTS.md` (the module in the map), `docs/DEVELOPMENT.md` (the roadmap), this record.

## 1. The case

tobyclara1 run 21 (2026-12-11, the cloud's batch of 24 whole runs of `z1-dragon-from-nothing`, bot Toby with Clara's profile,
line `94a8e02d`): "Toby burned to death" at (14, 41, 32) in the Nether after 69 min and 78 model calls, a minute after it came
through its portal in iron armour and a golden helmet.

Read from the run's recording (piece 3, seconds from the piece's start) and the trace:

- 506.5 s: the bot through the portal. 507.9 s: a lava spring of the new Nether at (24, 90, 51) begins to run; it falls about
  half a second a block and spreads west and downhill over the slope below, a cell every half second, up to x 9 to 11 at z 49
  to 51 by 537 to 539 s.
- The model's `goTo` toward (-8, 40, 56) after `firm_ground` walked the bot from (7.5, 42, 44.5) to (7.48, 41, 49.19), toward
  that front.
- About 539.6 s: the lava guard let every key go ("would touch the lava at 7,42,50 in 4 ticks"). The body stood a cell before
  the front, the program waiting on its walk.
- 540.65 s: lava runs into (7, 42, 49), the head's cell; 541.15 s into (7, 41, 49), the feet's.
- Only then `escape_lava` (the reflexes' one answer to lava was a body in it): it walled the wrong side first (0.8 s), then
  walked and swam out. 4.5 s in the lava, health 20 to 3.7; burning, no water in the Nether, dead about 11 s later.

Nothing reacted to lava coming toward a body that stands still: the guard holds the body's own moves only (`lavaGuard.ts`),
the walks' rules hold their steps (`caveLava.ts` `lavaBesideStep` a cave walk's), and `escape_lava` waits for the lava to be in
the box.

## 2. The owner's word

After the round's look at the recording (2026-12-11): "Yes, fix it." A player who sees lava run toward them steps back before
it is there.

## 3. The change

`lavaComing.ts`:

- **Fresh lava.** Every block update near the bot (within 10) from another block to lava is kept for `FRESH_MS` (3 s): lava
  that runs (a front, a fall). Lava that only changes its level, and lava that has stood since before, is not fresh: a pool, a
  stable flow beside a walk stay the walks' business.
- **Its run.** From a fresh cell the lava's run is walked as the game's flowing fluid spreads: down where the cell under takes
  it (the run whole again where it lands), else sideways while its level leaves run (7 cells from a source in the Nether, 3 in
  the Overworld), never up, into cells with no collision.
- **The decision** (`lavaComing`): a fresh cell whose run reaches a cell of the body (the feet's or the head's) within
  `COMING_STEPS` (4) cells: 2 s ahead in the Nether, 6 s in the Overworld. Not lava within `POUR_NEAR` (8) of the bot's own
  bucket poured or filled within `POUR_MS` (30 s; the inventory's `lava_bucket` to `bucket` and back), and none at all while
  `castPortal` or `obsidian` runs (their pours are the work's).
- **The stand** (`standAway`): within `STAND_RING` (3), on its level, one up or one down: a full floor that is no lava, magma or
  other hurting block, the body's two cells open and clear of lava, fire, water, cobweb and the hurting plants, no lava on the
  straight way at the feet's or the head's level; the one the run reaches last (8 cells and more alike), then the nearest; only
  one the run reaches later than the body's cells now.
- **The step** (`stepFromLava`): `walkToCell` to it at a sprint, 3 s at most, the guard's let-go ending it (`edgeStops`).

`reflexes.ts`: the tick reads it when the body is in neither lava nor fire; it cuts what is under way as a hurting block does (a
flight runs on); the take-over `step_from_lava` comes after the lava and the fire and before the magma and the hurting blocks,
and is one of `LIFE_SAVING`. Lava reached all the same cuts it (as it cuts `out_of_fire`, 11c): `escape_lava` next. No stand
found: none again for 1.5 s. The knob `lavaComingKnobs.step` (`LAVA_COMING=off`: as before the round).

The guard is untouched: it still holds every move into lava, the step's walk too.

## 4. Tests

Unit (`lavaComingFlow1.test.ts`, 11): the run's left by level and dimension; the body's cells; the run's steps (down where it
can, sideways while its run lasts, round a wall, never up); the run's case (a front a cell east at the head's height on a step
and on the floor beside); none for lava that stands, a run spent, the bot's own pour, a cell no longer lava, a front further
than 4 or the Overworld's short run; a fall over the body; the stand (away from the lava, never on magma, none in a pit, not
across the lava); the watcher on a fake bot (fresh lava kept, a level change not, the own pour, the knob off).

Server (`lavaComingFlow1.itest.ts`): a box of barriers in the Nether at (1500, 70, 1500), a netherrack floor, the bot in its
middle in run 21's armour, the reflexes on, the vanilla profile, spawning off; the lava set half a second into the program.
`front`: a source on the floor 6 east, `mc.wait(15000)`. `fall`: a source in the air 6 over the floor 2 east. `walk`: a source
on the floor 5 east, a `goTo` 9 east toward it. Line `lavaComingKnobs.step` off, fix on, 2 reps each.

Two runs of the file (test servers 2 and 1), 2 reps an arm each, 4 in all:

| Drill | Line: in the lava | Line: time in it, health lost | Fix: in the lava | Fix: health lost |
| --- | --- | --- | --- | --- |
| front | 4 of 4 | 0.6 to 1.2 s, 5.8 to 14.6 | 0 of 4 | 0 (second run; the first run's 2 to 7 were the line rep's fire carried over, put out between reps since) |
| fall | 4 of 4 | 4.3 to 4.7 s, 22 to 27 | 0 of 4 | 0 |
| walk | 2 of 4 (the second run's goTo walked round the lava and timed out) | 0.5 to 2 s | 0 of 4 | 0 |

The fix's step came 2 s before the front (`front`: "4 cells of its run off", a step of 1.4 to (1499, 70, 1499), done in 0.3 to
0.4 s); in `fall` the column was read 4 cells of its run off while it fell, a first step out of its landing's run and a second as
its front came along the floor; in `walk` the step cut the goTo 1 to 2 cells of the run before the front (the line's walk went on
toward it or round it). No death in any arm: the box's lava is a single source, a body in iron gets out of it.

The existing lava server tests with the step on (the checkout had the other session's uncommitted `lavaEscape.ts` and
`lavaGuard.ts` too): `lavaEscape.itest.ts` 8 of 8, `caveLava7p.itest.ts` 6 of 6, `lavaExit17g.itest.ts` 4 of 4,
`forestLava10x.itest.ts` 1 of 1, `castPortal.itest.ts` 5 of 5 (its pours and the cast's own lava: no step), `obsidian.itest.ts` 7 of 7,
`castPour12u.itest.ts` 1 of 1, `lavaFall10w.itest.ts` 6 of 6 (lava falls in a cave and across a tunnel, the cast's look and the
strip mine), `lavaLedge8q.itest.ts` 4 of 4, `bucketFill10t.itest.ts` 6 of 6. `deltaLava11e.itest.ts` 13 of 14: walk-b's first rep walked into a lava
cell of the delta on the program's goTo (0.8 s, a pearl out, alive, lowest 13.2) with no `step_from_lava` in it (the lava there
stands; nothing ran); walk-b again, 4 reps with the step off and 4 with it on: 8 of 8, never in the lava, no step.
`lavaFall12s.itest.ts`: the portal and fall cases red on their first assertion, "in the lava, as the run": with the step the
bot was never in the lava (portal: z11m-s8's real arrival room, the spring's fall coming down beside the bot, alive, lowest 16.8
against the case's start of 18.1; fall: a step up onto the room's ledge, health 20); the pool case (the bot in the lava from the start) green. Those
cases measure the escape once in the lava, which still answers where the step finds no stand; so they run with the step off now
and `FALL12S_COMING=on` measures the step on the same places. Run again after
that change: the file as it stands 3 of 3 (the escape as before: portal 2 s in the lava, lowest 11.7; fall 1.7 s, 13; pool 2.2
s, 12.6); `FALL12S_COMING=on`, portal and fall 2 reps each, 4 of 4: never in the lava, portal's lowest 16.8 (the case starts
the bot at 18.1), fall's 20.

Unit: the file's 11 green; `npm test` 5471 of 5480, the 9 red: four of `src/supervisor` that fail on this Mac without the round
(Windows paths, taskkill, the box's state, a lock), and two of timing under the suite's load that pass alone 5 of 5 and 1 of 1
(`lavaHandover10z.test.ts`: escape_lava 329 ms after the cut, bound 150; `vines19f5.test.ts`, a physics drill). Typecheck clean.

## 5. Open

- Not seen in a game yet: the next batch of whole runs will show how often it fires and whether a step back ever walks into
  something worse (a mob, an edge the guard holds).
- The stand looks 3 cells round. A front wider than that (a lava sea's flood, a lake let out) gets one step after another
  while it comes; where no stand is the run's later than the body's, the body stands and `escape_lava` answers as before.
- Lava that appears without a block update the client reads (a chunk loaded with it running) is not fresh: the walks' rules
  only.
- The bot's own pours are known by its bucket. A pour by another agent of the team near it counts as lava coming.
