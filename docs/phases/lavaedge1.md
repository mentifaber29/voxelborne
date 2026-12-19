# Round lavaedge1: lava touched as the server touches it

On main, in the shared checkout (sessions head1/strike1, gap1 and float1 worked in `reflexes.ts`, `nav.ts`, `lavaGuard.ts` and
others at the same time; only lavaedge1's files and hunks are in its commit). No eval run, no model call. Server tests on test
servers the runner made (`npm run test:file`). Scratch, not committed: the session's scratchpad (`le1log/`, the drills'
samples) and the runs' output.

Files: `src/body/lavaFlow.ts` (the server's rule: `lavaEdgeKnobs`, `serverTop`, `lavaTopsOf`, `lavaTouchCell`, `topOverFeet`;
`boxInLava`, `boxCells` and `lavaOverTheFeetBeside` on it), `src/body/lavaGuard.ts` (`serverTopsAt`, `lavaTouchAt` with the
way's sweep, the hair `LAVA_HAIR` and `lavaGuardEdge`, `wayHair`; `followWay`, `decide` and `pushBrake` on them),
`src/body/lavaHurts.ts` (new: the watch of the server's lava hurts), `src/body/reflexes.ts` (the watch installed; an unanswered
lava hurt starts `escape_lava`), `src/body/lavaEdge1.test.ts` (new, unit), `src/body/lavaEdge1.itest.ts` (new, the drills),
`docs/DEVELOPMENT.md` (the roadmap), this record.

## 1. The case

tobycm1 run 40 (`vb-tobycm1-40-toby`, 2026-12-13, the cloud's kept batch of "Complete Minecraft", bot Toby): "Toby burned to
death" in the Nether after 130.3 min. From the trace's last seconds (`runs/cloud/tobycm1.deaths.md`, section 4):

- -5.0 s: `lava_guard` "at -28.90,52.00,58.76 on the ground (speed 0.118): forward would touch the lava at -30,52,57 in 8
  ticks; every key let go, sneak held". The cell (-30, 52, 57) is a lavafall: falling lava from y 51 to 54, a column diagonal to
  the body's cell (-29, 52, 58).
- -4.8 s: `step_held`. The body slides on and comes to rest at x -28.961, z 58.2996: its box (half width 0.3) reaches z
  57.9996, 0.0004 into the column's row, and x -29.261, 0.261 into its column. By a corner, 0.0004 deep.
- -4.3 s: a hurt typed `lava`, 20 to 18.1, reaction none. Then hurts typed `on_fire` of about 2.4 every half second, reaction
  none: the body stood still in the lava's cell.
- -0.3 s: `eat_burning` at health 0. Dead. No `escape_lava` began: by the body's reading the body was not in lava.

The owner's word (2026-12-13, passed on by the session that started this one): "4 must be fixed too: he must not stand in lava
because of rounding problems in the distance."

## 2. The server's rule (as the 1.21.11 game behaves)

- **Lava hurts through one step alone**, the lava cell's effect on a body in it: the body's freezing is cleared, it is
  set alight, and then it takes the lava's hurt (4 points, set on fire for 15 s). That step looks at no shape: whoever
  it is taken for burns.
- **It is taken for every cell the body's box enters in a tick.** The server walks the cells of the box at
  the tick's end **deflated by 1.0E-5** (the box at the movement's end, shrunk on every side by 1.0E-5 as a float,
  9.999999747378752E-6), swept from the movement's start
  to its end (a movement under 1.0E-5 is the box's cells alone), each cell once a
  tick. The movements are the ones the player's packets told this tick, else the old position to the new.
- **A fluid's cell counts where the movement enters the fluid's box**: the fluid's box is the cell
  from its floor up to its y plus the fluid's height, reckoned as a float (height 1 with the same fluid above, else the
  fluid's amount divided by 9; a falling lava's amount is 8),
  and the test is the line of the body box's middles from the movement's start to its end against
  the fluid's box grown by the body's half sizes **less 1.0E-7**.
- The game's reading for the swim and the push (whether a body is in lava for those) shrinks by 0.001, and that is the
  number the body had everywhere. It is not what burns.

So a body burns when its box reaches into a lava cell by more than 1.0E-5 on a side and its feet are under the lava's top by
more than 1.0E-7, or when its move of the tick passed through such a cell.

## 3. The cause

Every reading of the body shrank the box by 0.001 before it asked whether it is in lava: `boxInLava` (and with it
`inLavaNow`, `escape_lava`'s trigger in the reflexes' tick, the nav's recentre, the drills' measure), `boxCells`,
`lavaGuard.ts`'s `lavaTouchAt` (every preview of the guard), and `lavaOverTheFeetBeside` read the top 0.001 under the feet as
none. A body that reaches into a lava cell by 0.00001 to 0.001 was dry for all of them and burning for the server. The guard
lets the keys go when the preview of the next ticks touches, and the let-go's rest lies a little short of that touch: anywhere
up to 0.001 inside the cell it counted as dry. Run 40's rest was 0.0004 inside. Nothing answered a lava hurt either: the
reflexes' one answer to lava is a body that reads as in it.

Offline, in the body's own physics with the guard installed (the lab bot of `lavaEdge1.test.ts`, run 40's place: the body at x
0.039 north of a lavafall's cell at (-1, 1, -1), forward held): 601 starts over 0.3 blocks in steps of 0.0005, the guard as it
was: the body rests in the lava by the server's rule from 8 of the 601, never deeper than 0.00100. Run 40's rest is one of the
starts that do.

## 3b. The change

- **The rule** (`lavaFlow.ts`, `lavaEdgeKnobs.server`): `lavaTouchCell` is the server's test: the cells of the box shrunk by
  `INSIDE_SHRINK` (1.0E-5), swept from where the body was when that is told (`from`), each lava cell's box from its floor to
  the server's top (`serverTop`: the float sum of the game, 1 with lava above), and the line of middles against it grown by the
  half sizes less `FLUID_SHRINK` (1.0E-7). `boxInLava` (and so `inLavaNow`, `inLava` of the reflexes, the nav's recentre),
  `boxCells` and `lavaOverTheFeetBeside` (`topOverFeet`) read it. The knob off: the 0.001 of before, word for word.
- **The guard** (`lavaGuard.ts`): `lavaTouchAt` reads lava by its state ids with the server's tops and is the same test; every
  tick of a preview (`followWay`) is swept from the tick before, as the server sweeps a movement. And a hair: the previews ask
  with the box grown by `LAVA_HAIR` (0.01), so that the let-go's rest stays clear by more than the body's own rounding and the
  server's float sums; not for a body already within the hair of a lava cell (`wayHair`: there the hair would make every way
  touch, its way out too), and not where it leaves no way: a decision of the hair's that finds none (`plan` `none`: every
  preview's rest within the hair, so the steering's keys would go on into the lava) is made again by the server's rule alone,
  and so is a push's brake the hair finds none for (`decide`, `pushBrake`). `lavaGuardEdge.hair` off: the server's rule alone.
- **The hurt** (`lavaHurts.ts`, `lavaEdgeKnobs.hurt`): every `damage_event` for the bot typed `lava` (24, `DAMAGE_TYPES`) is
  kept 10 s. In the reflexes' tick a lava hurt of the last 2 s counts as lava when no `escape_lava` is under way and none was
  within `LAVA_HURT_SLACK_MS` (0.5 s) before it (a hurt told just after an escape ended is that escape's last tick), and the
  body still stands at a lava cell: its box within `LAVA_NEAR` (0.05) of one by the server's rule (`standsAtLava`, whatever
  the knob). Then `escape_lava` starts ("a lava hurt that nothing answered (not in lava by the body's reading)").
- **The owner's limit** (2026-12-13, passed on during the round): what the body does while it burns stays as it is (burning
  in the blaze cage, in its walls, the fire after the lava): no new flight and no new way out for fire alone. So the watch
  reads hurts typed `lava` only (never `on_fire`, `in_fire`, `fireball`, `hot_floor`), and only for a body still at lava: a
  body that left the lava and burns keeps the fire's reactions. `LAVA_EDGE=off` (both knobs off) runs any drill as before the
  round, for the measure of section 4.

Model-facing: only the reflex event's reason in the new case (the reaction and its event are `escape_lava`'s, which the model
reads in the next result as before); a body the old reading had in lava gets the old reason, "in lava".

## 4. Tests and measurements

Unit (`lavaEdge1.test.ts`, 10): the rule at run 40's stand (0.0004 into the column's cell by a corner touches, 0.000005 does
not, the old reading took neither) for `lavaTouchCell`, `boxInLava`, `lavaTouchAt` by state ids and `boxCells`; the top in
floats (feet under it by more than 1.0E-7 touch); a tick's path past a lava cell's corner whose two ends are clear touches;
soul sand's floor beside a source (`lavaOverTheFeetBeside`) either way, a full block's not; run 40's walk in the body's own
physics with the guard (the start set so that the old guard rests 0.0004 inside: the line in the lava by the server's rule
with one let-go, the fix never and a hair off, the bare rule without the hair never either; 17 starts round it, the line in
the lava from at least 5, the fix from none); the hair (none for a body already within it, none with the knob off; a drift at
the cell 0.015 off at 0.008 a tick, whose let-go rests 0.0026 off, gets the let-go, and in the physics with forward held never
touches; with the hair's decision alone it was `none`, the steering's keys); the watch
(the lava's id is the server's, the latest unanswered hurt, none under an escape, none within the slack after one); the
owner's limit (no hurt kept but the bot's own typed lava: `on_fire`, `in_fire`, `fireball`, `hot_floor`, `mob_attack`,
`campfire` none; forgotten at a death; `standsAtLava` at run 40's stand and half the margin off, not twice the margin off,
not away from the lava, with the knob on and off). Offline sweep (a scratch test, not kept): 601 starts over 0.3 blocks, the
line in the lava by the server's rule from 8, the fix from none; the fix's nearest rest 0.01000 off, the line's deepest
0.00100 in.

The 38 unit files on lava (afterLavaBurn1, blazeRim11y, bodyNowSync1, castPour12u, caveFlight17e, deltaLava11e, enderGravel23a,
forestLava10x, ghastShore24b3, iceSheet10s, jumps10c, kinCave12r, lavaCellStep16m, lavaEdge1, lavaEscape, lavaExit17g,
lavaFall12s, lavaFrame9o, lavaGuard, lavaGuardLip1, lavaLoop6z, lavaPearl10o2, lavaPearl14v, lavaShore9v, ledgeFall10o,
ledgeFight14a, longJump12k, noMove10j, perchRim12i, portalPocket, rawCorner11a, runLipLip1, streamWalls22e11, swimStroke,
useSlow, vines19f4, vines19f5, voidDeath19h3): 316 of 316; after the hair's fallback the 37 of them that use the guard or the
lava's rule (all but vines19f5): 309 of 309.

Server (`lavaEdge1.itest.ts`, two runs of the file on test servers the runner made, the second after the owner's limit; 2
reps an arm each run). The place: a box of barriers in the Nether at (1600, 70, 1600), nether wart blocks, a lavafall at
(1599, 70..74, 1599) down a closed shaft, the body's cell (1600, 70, 1600) diagonal to it, as in run 40; the run's kit (iron, a
golden helmet, a shield, 8 ender pearls, blocks, porkchops), Resistance III in every arm (the line lives to be measured), the
reflexes on, the vanilla profile, no mobs. Arms: line (`lavaEdgeKnobs` both off), watch (the hurt's watch alone), fix (both).

| Drill | Line | Watch | Fix |
| --- | --- | --- | --- |
| stand (put at run 40's stand, `mc.wait(6000)`) | 4 of 4 burn standing: 9.05 to 9.15 s in the lava by the server's rule, 1 hurt typed lava and 18 typed on_fire, 17.9 lost, no reaction | 4 of 4 out: escape_lava by the hurt 0.3 s in, 0.43 to 0.61 s in the lava, 1.6 to 3.6 lost | 4 of 4 out: escape_lava "in lava" 0.25 s in, 0.43 to 0.53 s, 4.8 to 6.8 lost (the program's wait ran after it, so more of the fire's time was counted) |
| walk (forward held at the column, the guard under it) | 4 of 4: the guard's let-go rests the body 0.0004 into the column's cell, as run 40's; 6.45 to 6.53 s in the lava, 12.2 to 13.1 lost, no reaction | 4 of 4 out by the hurt, 0.29 to 0.42 s, once 1.06 s (see below) | 4 of 4 never in the lava: the let-go a tick earlier, the body at rest 0.215 off the cell, no hurt |
| walled: fire | out_of_fire "standing in fire in its walls", one punch, 0.2 lost | the same | the same |
| walled: afterLava | 1 hurt typed lava, 11 typed on_fire, 5.2 lost, no reaction | the same, no escape_lava | the same, no escape_lava |
| walled: beside the lavafall | out_of_fire in its walls, one punch, 0.2 lost | the same | the same |

In every walled rep: never in the lava, no escape_lava, no step out of the walls, no death, the reactions alike in all arms.
escape_lava's way out of a corner touch was an ender pearl in every rep (10x's rule: the pearl first, see section 5). The
watch's 1.06 s: escape_lava remembered the rep before's escape from the same cell within 30 s ("out of the same lava again",
6z), covered the column's cell with a block, and the lavafall then ran over the floor and reached the body 4 s later (3 more
lava hurts, a second escape). The drill's artifact: the file now forgets the escapes between reps.

**The owner's limit, measured on the drills that pin it.** Four existing server drills, each run with `LAVA_EDGE=off` (the
line) and with the round on, on test servers the runner made, with their own knobs at their fixes (the behaviour of today):

| Drill | Line (`LAVA_EDGE=off`) | Fix |
| --- | --- | --- |
| `blazeCage21a` e (z21e's cage, built through while burning), 1 rep | alive, lowest 7.6, closed at 114.8 s, 2 emergencies, healed 44.6 s all in its walls, no flight, 5 fireballs, at most 2 blazes in the room | alive, lowest 4.4, not closed in 240 s, 7 emergencies, healed 103.4 s all in its walls, no flight, 11 fireballs, up to 3 blazes in the room |
| `blazeCage21a` f (z21f's cage), 1 rep | alive, lowest 4.9, closed at 142.3 s, 3 emergencies, healed 49.8 s in its walls, no flight, 8 rods | alive, lowest 13.7, closed at 53.3 s, 1 emergency, healed 5.3 s in its walls, no flight, 7 rods |
| `fireWalls13q` (walled in by the spawner, a fire set in its cell), 2 reps | out_of_fire punched the fire in its walls in both; never onto its walls; lowest 5.7 and 11.3 | the same in both; lowest 7.0 and 11.3; one roof jump let through where the blaze had moved off its path |
| `burnCrowdChk3` (burning among three blazes at health 12), 4 reps | break_off first in 4 of 4, 0.26 to 0.76 s | break_off first in 4 of 4, 0.25 to 0.51 s |
| `lavaBurn17j` land (burning after the lava, no mob), 2 reps | the meal in eat_burning, the fire out at 14.2 s, lowest 5.7 and 6 | the same, lowest 6 and 5.5 |
| `lavaBurn17j` cube (the same with a big magma cube about), 2 reps | walled in at once (break_off), the meals in the walls, lowest 5.7 and 5.4 | the same, lowest 4.4 and 5.6 |

In none of these runs did the lava guard act or escape_lava begin (no line of either in their outputs), and every file's
tests passed in both arms. Case e ran twice more in each arm (both on main after the merge of 29a, 29f and 29d, so a pair
of its own): the line closed at 40.6 s (lowest 7.9, 1 emergency) and never (lowest 5.1, 8 emergencies, 19 fireballs, once
walled in not enclosed); the fix closed at 124.9 s (lowest 1.8: an emergency's walls with blazes in two of their cells, 9.5
to 5.7 before they stood) and at 105.4 s (lowest 9.4), 3 emergencies each, once walled in not enclosed each. Over three
reps each arm closed the room twice; no flight, no escape_lava, no line of the lava guard in any rep. The cage's numbers
are the blazes' spread; nothing of the round acted there.

**The topic's server tests** with the round on (one run of the files, test servers the runner made): `lavaEscape` 8 of 8,
`runLipLip1` 6 of 6, `lavaDrill11j` 6 of 6, `lavaExit17g` 4 of 4 (20 skipped by its own switches), `lavaComingFlow1` 3 of 3,
`deltaLava11e` 12 of 14. Its two reds were walk-b 2 and walk-c 1: the walk touched the lava at (-587.7, 55.7, -1936.5) for 0.5
and 0.6 s, out by a pearl, alive (lowest 16.3 and 12.7), the cell and the touch of the line's flake that 12o (1 of 6 on the
line, 1 of 6 on its fix), 25b and flow1 recorded. The guard's lines are not in that drill's record, so it is not known whether
the hair took part; what it could have done (every preview's rest within the hair, the steering's keys on) is closed since
(the fallback of 3b, its unit test). Then walk-b and walk-c 5 reps each, `LAVA_EDGE=off` against the round with the fallback,
each arm on a test server of its own: 10 of 10 and 10 of 10, never in the lava, no pearl. On the final tree (the fallback in):
`lavaEdge1.itest` with the line and the fix 3 of 3, every number as in the table above; the whole `deltaLava11e` 13 of 14, the
red once more walk-c 1 at (-587.4, 55.7, -1936.4), 0.5 s, out by a pearl, alive. Then the whole file with 3 reps a case, each
arm on a server of its own, the guard's and the walk's lines logged (a temporary log, not kept): 21 of 21 on the line and 21
of 21 with the round; and walk-b and walk-c 6 reps each, 12 of 12 and 12 of 12. In all: the round's walk-b and walk-c touched
3 times in 36 reps (2 before the fallback), the line's 0 in 28 here and 1 in 6 in 12o's. The place: the walk crosses a magma
block at (-588, 55, -1936) with lava sources north and east of it at its level (their tops 55.889, under the feet at 56), and
the touch is the body off the magma's north edge into the source (-588, 55, -1937). There the round's rule and the old agree
(the feet over the top, a fall into the cell a deep touch either way), the hair does not reach down to it, and in the 36 reps
logged the lava guard said nothing at that rim in either arm: what holds the walk there is nav's own step and edge hold
(`stepLanding`, prismarine's `isInLava`; "the step would miss its landing; keys let go", "sneak held"). Not shown: what the
guard did in the reps that touched (none of them was logged).

## 5. Open

- **deltaLava11e's rim walk.** The touch off the magma block at (-588, 55, -1936) came 3 times in 36 reps with the round and
  none in 28 on the line in this round's runs (1 in 6 on the line in 12o's, once in 25b's, once in flow1's). Not told apart
  from chance, and not shown that the round takes part: the guard's lines were not recorded in a rep that touched.
- **A pearl for a corner touch.** escape_lava's first way with a pearl carried is the pearl (10x, the owner's word: "just
  always throw a pearl at once, that is the safest"), and so it is for a body that stands on its dry floor and reaches into a
  lava cell by 0.0004: a pearl (5 hurt, the pearl gone) where a step of a hundredth would do. Left as it is: the rule is the
  owner's. A question to the owner: a body that stands on a floor and only touches a lava cell from beside (its feet's cell
  dry) could step off it first. Answered the same day ("a step aside, not a pearl at once"): round lavaedge1b,
  `docs/phases/lavaedge1b.md`.
- **The fall's look.** `fallBreak.ts predictFall` asks prismarine-physics' `isInLava` (its own reading, 0.001 too) for a fall
  that ends in lava. Not touched: a fall's lava is a cell deep, not a hair.
- **The lava hurts after the first.** While the body stands in lava the server's later hurts come inside the cooldown a fire's
  hurt began and are told typed `on_fire` (run 40: one `lava`, eight `on_fire`), so the watch sees the first lava hurt of a
  stand only; it answers within its 2 s or not at all (in the drills within 0.3 s).
- **The guard's stop.** With the hair the let-go comes up to a tick earlier: run 40's walk now rests 0.215 off the cell where
  the line rested 0.0004 in. A walk along lava keeps 0.01 more room than before (a bridge one wide over lava: 0.19 to each
  side instead of 0.2); measured only on the drills named in section 4.
- **A lavafall's cell covered.** 6z's cover of the lava at the edge, for a second escape out of the same lava within 30 s,
  puts a block into a lavafall's cell, and the fall then runs over the floor round it (the watch's rep above). Not this
  round's; a player would not block a lavafall at its middle.
- Not seen in a game or a run with a model yet.
