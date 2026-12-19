# Round chk3c: combat's far blaze from its first hit; the cage's thinning keeps its spot, its fire is the skill's, arrows block no block, a slit's cell is filled

Branch `rework/phase-chk3` at chk3b's review `a2f14450`, worktree `.worktrees/chk3`. Server jobs one at a time behind the CPU
gate, each `npm run test:file -- --keep` on whichever test server no job held (test server 5 for c01 and c02, 3 for c03 to
c05, 1 for c06 onwards). Scratch, not committed: the session's scratchpad `chk3c/` (`job.sh`, `run.sh`, `tally.py`, `stats.py`,
`table.py`, every job's log `c*.log`, the list `jobs.txt`) and the wrapper files `src/body/zzChk3c*.itest.ts`.

Docker Desktop was found down on 2026-12-10, between c10 (ended on test server 1) and c07, whose first start
failed with "Docker is not reachable": no Docker process, the `docker-desktop` distribution stopped, the PC up since 2026-12-09
(Windows error reports; whether one was Docker's was not read). This round started Docker Desktop again, as the
coordinator did on 2026-12-09; every container came back `Exited (255)` (test servers 1, 2, 3, 5, 6, 7, 8 and 11, the box and
its dashboard). The round started none of them; its next job's claim made test server 1 anew, as the runner does with a free
slot.

The coordinator's brief said main `cc2eaf3e` was merged into the branch already; it is not an ancestor of `a2f14450` (`git
merge-base --is-ancestor` says no; `cc2eaf3e` is on main, `rework/phase-25b` and `rework/phase-old4`). This round merges
nothing (the brief's rule): the round is on `a2f14450`.

## 1. The asks

The owner's word of 2026-12-10, as the coordinator passed it on: every server test green; a red test is wrong behaviour unless
the evidence shows the setup or an outdated assertion.

1. `combat.itest.ts` "shot at by a blaze from afar, a bot with a bow shoots back instead of taking cover". 20c2 (the owner's
   word of 2026-12-04): after a far blaze's first salvo the bot gets out of the blaze's sight; a missed salvo
   answered by `take_cover` is the rule as it stands and stays. Make the setup deterministic so that the case is a hit, keep the
   assertion for the hit, cite 20c2 and the owner's word in the test's header and here, change nothing on a miss. In a dragon
   run the bow lock (lifted for ghasts only) still holds.
2. `blazeCage.itest.ts` "5y, item 3" (the far spawner, three blazes about it, the bot at its stairs' foot):
   - the thinning's walk that failed within about 5 s (chk3b: 3 of 22 reps): write the walk's error into the thinning's stop
     reason, read the reps again, fix the cause narrowly;
   - a fire outside the room's inner cells that cut the cage's call, and the next call that did not thin. The owner's rule of
     2026-12-03 (18j/18k): while the cage is built the reflexes do not act, or not all of them and not sensitively; the one
     exception is low health (wall in, heal, build on), and that emergency must always come. Find what is right within it (the
     cage's own fire handling covering the wall cells and the way in, for one), or mend the test where it is the test's reading;
   - the two deaths of chk3b's 22 reps (j79's line rep 8, j80's main rep 3): fix them where they are the body's.
3. Measure line against fix behind knobs where behaviour changes, at least 6 reps an arm on one server; then the whole
   `blazeCage` and `combat` files, 2 of 2 green. Typecheck, the unit tests of what is touched, the whole unit suite once.

## 2. combat: the far blaze's case starts at its first hit

chk3b's section 8 read the red: in every red rep of 44 (5 line, 3 fix, 2 main) the first reaction was 20c2's `take_cover` after
a salvo that missed ("a blaze's salvo at the bot from 10 (or 11) blocks over (1 to 3 fireballs came)", health 20); in every green
rep the first fireball hit (health 18.4) and `shoot_back` "shot at by blaze from 10 blocks" answered it. Whether the test went
red was whether the blaze's first fireball hit. A miss answered by cover is 20c2's rule, and the test's words ("shot at ...
shoots back instead of taking cover") are about a bot that was hit.

The setup (`combat.itest.ts`, the test's body and the file's header): the blaze is summoned as before, and the reflexes start
only once it has hit the bot (`lastAttacker` names a blaze, at or after the summon). A salvo that missed before that is the
blaze's own (the reflexes are not running), and it fires again until one hits: the bot stands in iron 10 off. Then the
assertion as it was: the first reaction `shoot_back` (or `defend` if it came within reach), "shot at by blaze ... with N hits
of M arrows", arrows used.

c05 ran it 8 times (each rep a wrapper of its own that logs each reaction with the bot's last hit): 8 of 8 green, every first
reaction `shoot_back` "shot at by blaze from 11 blocks" at health 18.4, 0.3 s after the blaze's hit. The blaze's first salvo hit
in 5 of 8; in the other three the hit came 31, 49 and 57 s after the summon, so a wait of 60 s would go red now and then by the
blaze's aim. So, when no hit of the blaze's has come within `COMBAT_FIRST_HIT_MS` (60 s; an environment variable of the test
only), its fireball's hit is dealt by command (`damage {bot} 5 minecraft:fireball by` the blaze, 10 off; again until applied):
the hit the reflexes read as from a real fireball (`lastAttacker` is the blaze either way; a blaze's hit from beyond 8 is a shot,
chk3b section 2). c09 ran that way at once (`COMBAT_FIRST_HIT_MS=0`, 4 reps on test server 7): 4 of 4 green, each first reaction
`shoot_back` "shot at by blaze from 11 (once 12) blocks" 0.3 s after the hit, at health 16.5 or 17.9. The whole file's two runs
(c07, c08; section 6) had the blaze's own hit within 20 s.

Nothing in `src/body` changed for it: a miss is answered by `take_cover` as before, and in a dragon run the bow lock
(`bowLock.ts`; lifted for ghasts only, 13o) keeps the bow from a blaze as before.

## 3. blazeCage "5y, item 3": what the reps showed

How it was read: a wrapper per rep (a scratch test file that imports `blazeCage.itest.ts`, keeps the one test with
`--test-name-pattern`, and logs each program's start and result, each reaction and interrupt with where the bot stood against
the cage's room, the bot's place, health and feet each second, every `blaze_cage` trace line, each "blocked" cell with the entity
in it, and the death). c01 and c02 (20 reps, test server 5) ran the line as it was (`a2f14450` and the walk's error in the stop
reason); c03, c04, c06 and c10 alternate the line (every chk3c knob off) and the fix rep by rep, each in one job on one server
(c03 and c04 test server 3, c06 and c10 test server 1).

**The walk that failed (chk3b's 3 of 22).** Not seen again: in 41 reps of the line and 19 of the fix the thinning's walk to
its spot (16746, 60, 14536) was walked every time (17 steps; no stop reason "not walked" in any log). The walk's error now
stands in the stop reason (`the way to the spot (...) not walked: <the walk's error>`), so the next time says why.

**A fire at the thinning's spot cut the call (2 of 29 line reps).** c01's reps 3 and 4: the bot stood on the thinning's spot
under the build's phase (set when the thinning starts) with a fire of a blaze's fireball in its cells; 5w makes a fire the
skill's only in the room's inner cells, so `out_of_fire` cut the call ("standing in fire", at (16746.5, 60, 14535.8) and
(16746.5, 60, 14536.5)). Rep 3's next call stood within range already and shot from "here" (4 arrows, 9.9 s). Rep 4's out_of_fire
walk ended in the pit north of the spot (59, 48.9 s), its next call walked towards the room with no cage phase (the walk to the
room without a fender sets none) and was cut by `defend` at the stairs (56.9 s); its third call thinned from (16746, 61, 14535).
Both reps passed.

**The pushes off the spot (the lava death of j79's line rep 8, and the pit).** The spot (16746, 60, 14536) is a basalt cell with a
pit a step off its north edge (16746, 59, 14535) and lava beside the pit's floor (16746, 58, 14534); the fortress's wall west of
the spot turns the fireballs' pushes north. Shot after shot the pushes moved the bot from the middle (z 14536.5) to the north
edge and over it. c02's rep 19: at z 14535.9 from 30 s, at 14535.7 from 49 s, in the pit at 57.6 s, walled in there at health
9.3 with 1 of 7 blocks ("xxx+xxx", the pit's walls). c02's rep 20: in the pit at 39.5 s, 41 s at the lava's edge with no wall
placed, health down to 4.1. In the pit within the thinning in 12 of 41 line reps (c01 4, by out_of_fire's walk; c02 14, 19,
20; c04's line 3, 5 and 7; c06's 8, 11 and 13; c10's 14 and 16), in none of the fix's 19.
chk3b's j79 line rep 8 went on from there into the lava: `escape_lava` at health 8.3, then "fireballed by Blaze" at (16745.4,
59, 14534.5). That death is the body's: the owner's word of 2026-11-27 (11y: a blaze's fireballs push; the bot does not stand
where a push carries it over a deadly edge).

**Arrows hold blocks back.** `occupant()` counted every entity but players, items and orbs, so an arrow stuck in a cell (the
thinning's own arrows in the fortress's fences and walls, a cell the room's wall takes) made the cell "blocked". c02's rep 20 went
red so: "1 cells left open ((16764, 65, 14542) (arrow in it))" after 270 s. In vanilla a block is refused only where an entity
that blocks building stands, and no projectile does.

**A slit's fence dug and its cell not filled (c01's rep 5, the line; c06's fix rep 8).** At the build's end the slits beside the
fence posts of the walls' top row are closed (5y, `closeSlits`): a cap over the fence where a stand reaches it, else the fence
dug and a full block put into its cell. Nearly every rep swaps one fence so ("1 fences swapped for a block"). In two reps the
three tries to fill the dug cell all failed within about a second ("the fence at (16768,65,14537) dug for its slit and its cell
not filled: open" in c01's rep 5; the same at (16768,65,14541) in c06's fix rep 8, standing on the spawner), and the room, closed
with the fence, was open where it had stood: "not closed" with "0 cells left open ()" (the dug fence's cell is no cell of the
plan), out through the wall, red. c01's rep 5 was first read as an arrow in the cell (a blocked rim over it before); c06's fix rep
8 had the projectiles' rule on, so the cause is another or more than that. The tries' outcomes were not in the trace; a blaze at
the wall's outer side, a shot's shield wait or a late block update are what a try that fails at once can meet. The mend
(section 4) tries again for a while and writes each failed try with what was in the cell to the trace.

**The deaths in the room (j80's main rep 3, c03's line rep 1, c10's line rep 14).** j80's main 3 died in the room ((16767.6, 63,
14539.9), "slain by Blaze") after 119 hurts in 290 s; its wrapper had no trail. c03's line 1 has one: the thinning killed 1 of 6
(stopped at health 11.9), six blazes came into the room during the build, two emergencies walled in and healed to 20 (8 of 8
blocks each), and the third began at health 9.7 with three blazes at hand (1.8, 2.1 and 3.0 off): fought at hand first (24c3: 2
strokes in 1.3 s, health to 7.5), a step aside, walled in with 5 of 6 blocks ("++++mm": two cells with something in them), not
enclosed, health 1.6, dead at 130 s. c10's line 14: six emergencies in the build, each walled in and healed to 20; the seventh
began at 13.0, burning, two blazes at hand (2.0, 2.2): fought first (2 strokes, to 11.0), walled in at its own cell with 4 of 8
("++mm++xx"), not enclosed; burning on at about one a second, "2 sides will not close" (to another stand at 7.4), then "out of
its walls ... walled in again" at 5.4, 4.4 and 2.8, no meal, dead at 259.8 s ("burned to a crisp while fighting Blaze"). Both
are 24c3's case (the build's emergency among the blazes at hand in the room, its point 1) under its rules and 24c4's (the fight
at hand first; the meal before the walls when the emergency begins burning at 6 or under). All three on the line's arm; none in
the fix's 19 reps, which is no measured difference (2 of 41 traced line reps). No narrow cause showed that a change within the
owner's rules would mend, and 24c3's recommendation for its point 1, the owner's standing word, is to leave it. Not changed
(open point 1, with what c10's rep adds).

**The first fix for the pushes left no spot.** chk3c's first version kept the thinning off any spot with lava within two cells
and down to two under the feet. In the drill's deltas no spot was left: c03's fix rep 1 did not thin ("no spot outside the
spawner's 16 in sight of it on foot") and went red. Replaced by keeping the spot (section 4).

## 4. The change

Four rules, each behind a switch; all on by default.

- **The cage's fire is the skill's under the build's phase** (`cagePhase.ts` `cageFireKnobs.own`, `CAGE_FIRE=off` for the line;
  `reflexes.ts`, `blazeCage.ts`). Within the owner's rule of 18j/18k (while the cage is built the reflexes do not act, not
  sensitively; the emergency at low health always comes, and it is the skill's own):
  - the skill's fend (the thinning's loop, the way in, the build's steps and walks, the slits) punches out a fire in the bot's
    body's cells first, wherever the bot stands (`fireInBodyOut`: one hit, as 9r's `fireAtFeetOut` and a player do), and a walk
    is cut for such a fire (`fend.cut`); the thinning's shots and meals are cut for it too (`cutForFire`), so the next pass
    punches it;
  - the reflex tick stands back from such a fire under the build's phase for `cageFireKnobs.ms` (1.5 s) from its first tick
    (`fireIsTheCages`, pure); still there after it (the skill held elsewhere), `out_of_fire` comes as before. In the room the
    fire is the skill's as before (5w).
  The punch is a trace line only (`blaze_cage`: "the fire at (x,y,z) in the bot's cells punched out (build phase)"); the fend's
  answer is unchanged.
- **The thinning keeps its spot** (`blazeCage.ts` `thinChk3cKnobs.keep`, `CAGE_CHK3C=off` for the line). Once at its spot, the
  thinning walks back onto the spot's middle (`walkTo`, centred, with the fender) before its next shot, meal or heal when a push
  took the feet more than `KEEP_OFF` (0.35) off it side to side or under its level (`offSpot`, pure); a shot under way is cut
  when a push takes the feet `KEEP_CUT` (0.5) off (the edge's support ends at 0.8). Not back on it: the thinning stops ("pushed
  off its spot and not back on it"). Each walk back is a trace line ("the thinning: pushed off its spot to (...), back on it").
  11y's rule (no stand where a push carries the bot over a deadly edge) is kept by not letting the pushes add up.
- **A projectile holds no block back** (`blazeCage.ts` `thinChk3cKnobs.projectiles`, `CAGE_CHK3C=off` for the line):
  `occupant()` passes over an entity of the type `projectile` (arrows, fireballs), as vanilla's placement does.
- **A slit's dug cell tried again** (`blazeCage.ts` `slitChk3cKnobs.again`, `CAGE_CHK3C=off` for the line): after the three
  tries, the fill of a fence's cell dug for its slit is tried again for `FILL_AGAIN_MS` (8 s), the slits' emergency and the fend
  first, a pause of 0.3 s when the fend had nothing to do, and at least 2 s of tries after an emergency there (walled in and
  healed meanwhile; this last part came after c10, so it ran in c07 and c08 only); each failed try (`blocked` with what is in the cell, `failed`, no
  stand) goes into one trace line ("the slit's cell at (x,y,z): N tries failed (...), filled at the next" or "not filled"). The
  note the model reads stays as it was.
- **The walk's error in the thinning's stop reason** (no switch: it only says why). `walkFending` takes an optional `failure`
  that gets the walk's own error (not a cut for a mob).

**Model-facing text.** Two of the thinning's stop reasons are new or longer, and they reach the model in the cage's result
(`thinned.stoppedBecause` and the log's "thinned from range" line): "the way to the spot (...) not walked: `<the walk's error>`"
(the error appended) and "pushed off its spot and not back on it" (new). Changed on purpose: they say why the thinning stopped.
Nothing else the model reads changed; the fire's punch and the walks back are trace lines only.

## 5. Measured

c04, c06 and c10: the line (every chk3c knob off: `cageFireKnobs.own`, `thinChk3cKnobs.keep`, `thinChk3cKnobs.projectiles`,
`slitChk3cKnobs.again`) and the fix (all on), alternating rep by rep in each job, 19 reps an arm: c04 on test server 3 (7 a
side), c06 and c10 on test server 1 (6 a side each). c04 and c06 ran before the slit's rule was written (the fix's three other
rules on), c10 with it.

| Rep | Test | Thinning: killed of seen, arrows, s (stop) | Pushed off, walked back | In the pit (16746, 59, 14535) | Reaction took over | Build: s, hurts, emergencies, lowest health |
| --- | --- | --- | --- | --- | --- | --- |
| c04 line 1 | pass | 3 of 4, 12, 30.4 (enough) | |  | | 73, 6, 0, 12.5 |
| c04 fix 1 | pass | 3 of 5, 9, 24.0 (enough) | 0 | |  | 64, 11, 0, 17.7 |
| c04 line 2 | pass | 1 of 6, 9, 30.4 (health 14.7, 5.8 lost in 5 s) | |  | | 90, 25, 0, 12.7 |
| c04 fix 2 | pass | 0 of 5, 3, 13.6 (health 17.2, 7.4 lost in 5 s) | 0 | |  | 189, 76, 4, 6.6 |
| c04 line 3 | pass | 2 of 6, 15, 54.5 (health 8.1, 5.6 lost in 5 s) | | at 40.6 s | | 176, 62, 3, 7.2 |
| c04 fix 3 | pass | 2 of 6, 12, 40.2 (health 11.8, 4.3 lost in 5 s) | 3 | |  | 270, 114, 6, 1.8 |
| c04 line 4 | pass | 1 of 6, 9, 29.8 (health 14.2, 6.3 lost in 5 s) | |  | | 175, 56, 3, 8.1 |
| c04 fix 4 | pass | 2 of 4, 19, 62.8 (time) | 3 | |  | 97, 31, 0, 11.4 |
| c04 line 5 | pass | 3 of 4, 13, 35.8 (enough) | | at 30.7 s | | 71, 17, 0, 14.9 |
| c04 fix 5 | pass | 0 of 6, 12, 58.9 (health 12.2, 4.6 lost in 5 s) | 3 | |  | 221, 91, 4, 7.9 |
| c04 line 6 | pass | 3 of 4, 13, 32.7 (enough) | |  | | 75, 16, 1, 10.7 |
| c04 fix 6 | pass | 3 of 5, 12, 43.8 (enough) | 2 | |  | 180, 65, 3, 6.2 |
| c04 line 7 | pass | 2 of 5, 13, 40.1 (health 11.3, 4.6 lost in 5 s); 1 of 3, 3, 9.6 (health 12.5, 4.6 lost in 5 s) | | at 27.5 s; over the lava at 47.6 s | `off_magma` at 49.8 s | 103, 27, 1, 9.9 |
| c04 fix 7 | pass | 3 of 5, 13, 33.3 (enough) | 0 | |  | 122, 36, 2, 9.7 |
| c06 fix 8 | **red** (a slit not filled) | 1 of 4, 9, 30.5 (health 13.1, 5.9 lost in 5 s) | 1 | |  | 200, 86, 4, 4.4 |
| c06 line 8 | pass | 2 of 5, 12, 37.8 (health 11.7, 2.6 lost in 5 s) | | at 30.8 s | | 108, 39, 1, 10.0 |
| c06 fix 9 | pass | 1 of 6, 14, 38.4 (health 14.1, 5.6 lost in 5 s) | 2 | |  | 191, 62, 4, 4.3 |
| c06 line 9 | pass | 3 of 5, 11, 28.5 (enough) | |  | | 90, 32, 0, 10.5 |
| c06 fix 10 | pass | 3 of 6, 12, 32.7 (enough) | 1 | |  | 131, 44, 2, 9.6 |
| c06 line 10 | pass | 3 of 5, 9, 24.9 (enough) | |  | | 61, 6, 0, 18.1 |
| c06 fix 11 | pass | 3 of 4, 16, 40.6 (enough) | 1 | |  | 68, 22, 0, 8.5 |
| c06 line 11 | pass | 2 of 5, 14, 38.8 (health 14.2, 5.6 lost in 5 s) | | at 39.7 s | | 175, 56, 3, 8.5 |
| c06 fix 12 | pass | 2 of 4, 10, 33.7 (none in a line) | 1 | |  | 64, 16, 0, 14.4 |
| c06 line 12 | pass | 3 of 5, 14, 35.4 (enough) | |  | | 68, 18, 1, 2.1 |
| c06 fix 13 | pass | 3 of 4, 12, 34.2 (enough) | 1 | |  | 74, 22, 0, 14.2 |
| c06 line 13 | pass | 2 of 5, 10, 30.5 (health 13.9, 6.3 lost in 5 s) | | at 21.4 s | | 208, 72, 4, 8.1 |
| c10 line 14 | **red** (died in the room) | 2 of 6, 14, 40.4 (health 10.6, 6.3 lost in 5 s) | | at 40.6 s | | none: dead at 259.8 s in the build's seventh emergency |
| c10 fix 14 | pass | 2 of 3, 9, 29.2 (health 14.7, 5.6 lost in 5 s) | 1 | |  | 63, 16, 0, 14.7 |
| c10 line 15 | pass | 3 of 4, 13, 34.0 (enough) | |  | | 152, 48, 2, 7.7 |
| c10 fix 15 | pass | 3 of 4, 9, 23.7 (enough) | 0 | |  | 63, 11, 0, 16.4 |
| c10 line 16 | pass | 2 of 6, 14, 51.4 (health 11.2, 5.6 lost in 5 s) | | at 30.6 s | | 99, 31, 0, 11.2 |
| c10 fix 16 | pass | 1 of 5, 16, 48.0 (health 12.8, 4.9 lost in 5 s) | 3 | |  | 91, 40, 0, 10.8 |
| c10 line 17 | pass | 2 of 4, 9, 30.7 (none in a line) | |  | | 139, 50, 1, 4.6 |
| c10 fix 17 | pass | 2 of 5, 14, 40.6 (health 11.2, 5.6 lost in 5 s) | 2 | |  | 123, 39, 2, 10.2 |
| c10 line 18 | pass | 3 of 4, 11, 29.0 (enough) | |  | | 63, 6, 0, 16.9 |
| c10 fix 18 | pass | 3 of 4, 11, 28.8 (enough) | 1 | |  | 58, 15, 0, 14.5 |
| c10 line 19 | pass | 3 of 4, 12, 31.4 (enough) | |  | | 178, 63, 3, 8.5 |
| c10 fix 19 | pass | 3 of 5, 13, 37.2 (enough) | 1 | |  | 68, 25, 0, 11.6 |

"Hurts" are the cage's own count of hits while building (`hits.building`, the thinning's included); "lowest health" is the
cage's `lowestHealth`; both from the cage's last result, so the rep that died has none.

**The pushes.** In the pit within the thinning: line 8 of 19 (c04 3, c06 3, c10 2; with c01 to c03's line reps 12 of 41), fix 0
of 19. Line c04 7 went on from the pit over the lava's cell (feet at (16746.5, 59.6, 14534.9), lava under them) onto a magma
block, and `off_magma` cut the call; its second call thinned from where it stood (j79's line rep 8 died on that way). With the
fix 26 pushes of more than 0.35 were walked back, every one back on the spot within the 4 s; no rep's thinning stopped for being
pushed off. The thinning itself is alike in both arms: 45 killed with 227 arrows on the line, 40 with 225 in the fix.

**The build after it.** After c04 the fix's arm looked rougher (hurts 424 against 209, emergencies 19 against 8, Mann-Whitney on
the hurts p about 0.07); c06 (252 against 223) and c10 (146 against 198 on the line's five reps that have a count, emergencies
2 against 6, the fix's lowest 10.2 against 4.6) took that back. Over the 19 pairs (the line's dead rep left out): the median
hurts 31.5 on the line, 36 in the fix, Mann-Whitney two-sided p about 0.58. Read rep by rep the build's hurts follow the blazes
the thinning left and the ones that came into the room. In the build the fix changes only that a projectile in a cell is no
mob, the fire's rule (met once in the room, c06's fix rep 8, where the fire was the skill's already by 5w) and the slit's
fill.

**The reds.** c06's fix rep 8: the slit's fill (section 3), before the slit's rule. c10's line rep 14: the death in the room
(section 3). None in the fix's arm since the slit's rule (c10's six reps; the rule's trace line never came: every slit was
filled at its first try).

**The fire's rule** was met in two of the fix's reps (c06's 8 and 11, section 7 point 4); no `out_of_fire` and no other reaction
took over in any of the fix's 19 reps (the line: c04's rep 7 `off_magma`).

## 6. Tests

- `npm run typecheck`: clean.
- Unit tests of what is touched: `src/body/cagePhase.test.ts` (the fire's rule: the pure decision and the reflex tick) and
  `src/body/blazeCageChk3c.test.ts` (new: the switches on by default, `offSpot`'s cases), 7 of 7.
- The whole unit suite on the final code (`npx tsx --test --test-concurrency=2 "src/**/*.test.ts"`, beside c07): 5,265 tests,
  5,258 pass, 2 fail, 5 skipped. The two are `src/brain/town/managers.test.ts`'s, red before this round (chk3, chk3b). An earlier
  run of the suite in this round (before the slit's rule) had `src/body/pathBudget.test.ts`'s "a planning loop's turn" red as a
  third, and the file alone was red 4 times beside a server job and three whole runs; green in the final run. Neither
  `pathBudget.ts` nor its test differs from `a2f14450`: a timing test under load.
- Server tests, the final code, each a job of its own on test server 1:
  - c07: `blazeCage.itest.ts` and `combat.itest.ts` whole: 9 of 9 (one skipped, as on the line: "taken down when done") and
    21 of 21, rc 0, 1,334 s.
  - c08: the same again (on test server 4): 9 of 9 (one skipped) and 21 of 21, rc 0, 1,384 s.
  - c09: combat's far blaze with its hit by command at once (`COMBAT_FIRST_HIT_MS=0`), 4 reps (test
    server 7): 4 of 4 (section 2).
- The drill's arms (section 5): c04, c06 and c10, 19 reps an arm; c05 (combat's far blaze, 8 reps, section 2).

## 7. Open points

1. **The build's emergency among blazes at hand in the room** (24c3's point 1; the deaths of j80's main rep 3, c03's line rep 1
   and c10's line rep 14, section 3). Not changed: no narrow cause within the owner's rules showed, and 24c3's recommendation
   for it, the owner's standing word, is to leave it. All three came on the line's arm (2 of 41 traced line reps against 0 of
   19 of the fix: no measured difference). What c10's line rep 14 adds: from 7.4, burning, the heal's walls were left three
   times ("out of its walls at ..., walled in again at ...") and it never ate, because the heal eats only once it is walled in
   (`keepWalledIn` "wait": a stroke at hand, then the next pass); 24c4's meal before the walls (burning at `MEAL_FIRST_AT`, 6,
   or under) acts at the emergency's start only, and this one began at 13.0. **Recommendation:** the owner's word on 24c4's
   meal before a wall-in again within the heal (burning at 6 or under, out of its walls or its sides given up), behind 24c4's
   knob, measured on 24c4's `walls` drill; and the drill's wrapper to log what is in an "m" cell of the emergency's walls (on
   the line a projectile counts there too).
2. **The retry that did not thin** (c01's rep 4, section 3): after `out_of_fire`'s walk into the pit, the next call's walk to
   the room set no cage phase (the walk to the room without a fender sets none), and `defend` cut it at the stairs. One rep,
   passed; with the fire's rule the call is not cut there in the first place. Not changed.
3. **The walk that failed** (chk3b's 3 of 22) did not come again in this round's reps; its error now stands in the stop reason.
4. **The fire's rule was met twice** (c06's fix reps 8 and 11): rep 11's on the way from the spot to the room (48.8 s, at
   (16746, 61, 14537), where the line's c01 reps 3 and 4 were cut), punched out within the walk; rep 8's in the room, where
   it was the skill's already (5w). The reflex tick's 1.5 s of standing back was never what put a fire out: no `out_of_fire`
   came in any fix rep.
5. **The fix's build ran rougher on the mean** (section 5). Read rep by rep it follows the blazes the thinning left and the
   ones that came; no rule of the fix acts in the build but the projectiles' (no such cell met) and the fire's (met once in the
   room). Watch it in the next whole runs' cage traces.
6. **The unit suite's reds are no part of this round:** `src/brain/town/managers.test.ts`'s two (red before this round, chk3
   and chk3b), and `src/body/pathBudget.test.ts`'s "a planning loop's turn" ("the next window has room") now and then under
   load (section 6; green in the final run, its files as at `a2f14450`).
7. **main `cc2eaf3e` is not in the branch** (the head of this record): the merge of main is the coordinator's.
8. **Docker Desktop was down and was started again by this round** (the head of this record). The box, its dashboard and the
   test servers this round did not make (2, 3, 5, 6, 7, 8, 11) were left as Docker brought them back, `Exited (255)`; test
   server 1 is this round's, left up (`--keep`).

## The coordinator's review

The review merged main `987d385e` (old4c, 25a) into the branch. `reflexes.ts` merged without a conflict.

- **On main `cc2eaf3e`:** the round's note says it is not in the branch. It is not on main either: that id was a slip in the coordinator's message. The branch's base `a2f14450` is in main.
- `npx tsc --noEmit` is clean.
- **Unit tests:** `cagePhase`, `blazeCageChk3c` and the `blazeCage*` files, 53 of 53.

### The code read
- **`reflexes.ts`:** only the fire line. `fireIsTheCages` gives the cage's skill a moment (1.5 s) on a fire in the bot's cells during the build. After that, `out_of_fire` comes as before. This keeps 18j and 18k, the fend that punches the fire out.
- **`blazeCage.ts`:**
  - the thinning walks back to its spot after a push, rule 11y (never in the pit beside lava);
  - `occupant()` skips arrows and fireballs, as vanilla does;
  - a slit's dug cell is tried again for 8 s.
  - Each sits behind a knob (`CAGE_CHK3C`, `CAGE_FIRE`).
- **`combat.itest.ts`:** only the setup. The reflexes start at the far blaze's first hit, with a fallback by command after 60 s. The assertion keeps 20c2, the owner's word of 2026-12-04: a missed salvo is answered by cover.
- **Model-facing text:** two stop reasons of the thinning. One gains the walk's error; one is new, "pushed off its spot and not back on it".

### Server test
On test server 6 with old1's runner:

| File | Result |
| --- | --- |
| `blazeCage` | 9 of 9 (1 skipped, as on the line) |
| `combat` | 21 of 21 |

The end line read "2 of 2 file(s) run: none failed".

### Open points
- **Point 1, the deaths in the room:** burning, out of its walls, never ate. This is 24c3's point 1, left by the owner's standing word. The round's narrower reading, a meal before a re-wall in the heal when burning at health 6 or under, behind 24c4's knob, is noted for a later round with a measure. It is not built now.
- **Points 2 and 3:** noted.
- **Point 4, Docker:**
  - Docker Desktop stopped by itself. The round started it again; nothing else was touched.
  - The box and its dashboard and test servers 8 and 11 stayed down. The box is renewed at the next series' start.
