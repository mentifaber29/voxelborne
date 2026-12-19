# Round chk3b: a blaze's own blow is no shot; the cleanup test's damage applied

Branch `rework/phase-chk3` from chk3's tip `dedc69a3` (in main as merge `8dfa2a9d`), worktree `.worktrees/chk3`. Server jobs one
at a time behind the CPU gate, each with `--keep`, on whichever kept test server no job held (other rounds' jobs ran beside:
old1 to old5, chk2; test servers 2, 4, 5, 10 and 11 were mine at times; 11 was made by j65's runner when no kept one was free,
and stays up, as `--keep` leaves it). Scratch, not committed: the session's scratchpad `chk3/` (`job.sh`, `chain12.sh` to
`chain19.sh`, every job's log `j*.log`, the list `jobs.txt`, the whole unit suite's log `unit-chk3b.log`).

## 1. The case

chk3's open point 1: `blazeCrowd.itest.ts` "gathering what a fight left (5l)", "three blazes killed by the reflexes, rods lying
round from earlier kills too: once nothing is about, the bot gathers them all". Red again in the coordinator's review run (test
server 1), `timed out waiting for: the blaze killed`; red in chk3's runs of the file on `f86069d7` and chk3, and in chk3's drill
`gatherChk3.itest.ts` on every line (`7f651a3b` 5 of 8 reps with a blaze left alive, main 4 of 8).

The test: three blazes summoned at hand one at a time (NoAI, health 1), each striking the bot once by command (`damage {bot} 1
minecraft:mob_attack by` the blaze), the reflexes on; each is to be killed by the reflexes, then the rods gathered.

The coordinator's decision with the owner's standing word (2026-12-10: every test must pass, a red test is wrong behaviour): a
blaze that hits the bot at close range while it gathers, or that hovers near and does not move, is fought as a survival player
fights it, by the reflexes' blaze fight (5x, the defend reflex) within the owner's rules (the shield, healing before a fight, the
walls among many, no fight at low health); not hidden from with `take_cover` as if it had shot from afar. Find why the hit reads
as a shot from 4 blocks and mend it narrowly behind a knob, on by default.

## 2. Why the hit reads as a shot

`reflexes.ts`, the tick:

- `shotAt` (the branch "shot at from afar by something that hovers"): any hit within 3 s by a kind the reflexes do not chase
  (`NOT_CHASED`: the blaze, the ghast, the dragon) is read as a shot, whatever the damage's direct source was; with a shield and
  the bot standing (20c's `coverFromBlaze`) it is `take_cover` ("shot at by blaze from N blocks"), where the blaze is beyond the
  defend's 3.5 (`DEFEND_RANGE`) and in sight.
- The defend's target: `attacker` never is a blaze (`NOT_CHASED` is left out of it), and `nearestMelee` takes a blaze only within
  3.5 and the sword's reach (5n: "a hovering shooter only within the sword's reach").

So a blaze whose blow pushed the bot past 3.5 is a shooter to the reflexes: `take_cover`, "found no cover nearby" on the arena's
open floor, and then nothing; or, the bot walking (to a rod), not even that, and `pick_up` walks it farther off. A blaze that does
not move (NoAI) is never fought again; the test waits 20 s for its death.

What a blow is in the game: a blaze strikes with its body only below a distance of 2 (the game's rule for a blaze), and the
server names the blaze both as the cause and as the direct source of that hit; a fireball's hit names the fireball as the direct
source (`chaseStriker.ts blowOf`, 12r, already notes the blows from the packet). A blow pushes the bot a block to three away, more
when the bot was walking.

Read off the drill (`gatherChk3.itest.ts`, extended for this round: per blaze whether the server named the hit its blow, and how
far off it was half a second after): every hit in the drill was named a blow (a blaze killed before the command came had
none). Each blaze stood 1.0 to 5.1 from the bot when its blow came (the ones left alive on the line 1.6 to 3.3), and half a
second after it 1.9 to 6.7 (the ones left alive 3.4 to 5.1): the push, and a walk to a rod under way. Each one left alive got
`take_cover` "shot at by blaze from 4 blocks" (or "from 7": the push and the walk carried the bot that far before the tick read
it), in two reps a `pick_up` walk away instead. 18 of the line's 24 reps (j35, j45) ended so.

## 3. The change

`blazeBlow.ts` (new), knob `blazeBlowKnobs.blow` (on):

- `blazeBlowFrom(blows, hostiles, now)`: the blaze whose own blow (the noted blows, `chaseStriker.ts watchBlows`) landed within
  `BLOW_REMEMBERED_MS` (10 s, as long as the blows are kept) and that is within `BLOW_FOUGHT_WITHIN` (8, the defend's
  `ATTACKER_RANGE` for any mob that struck) now; the one that struck last first.
- `hitWasBlow(blows, lastAttacker)`: the last hit was that blaze's blow (noted from the same packet), not its fireball.

`reflexes.ts`, the tick (three lines):

- `blowStruck` read once (not from inside walls: `sealed`, `sealedAround`);
- `shotAt` leaves out the hit that was that blaze's blow (a blaze that struck and then shot is read by its shot as before);
- the defend's target: `attacker ?? blowStruck ?? nearestMelee...`: the blaze is the defend's as a mob that struck is.

The defend fights it as it fights a blaze (`defendFight`: the shield fight in the sword's reach, else `mc.attack`'s chase with the
guard), after every branch that stands before the defend in the tick: low health (heal first, no melee: 21b), the crowd's
break-off (5l, chk3), the guard (5j), the walls among many. Untouched: a blaze's fireball (take_cover, shoot_back, the guard, the
salvo's cover), a blaze across a deadly drop (7b: take_cover), a blaze at a program's stand (5j: the program's), one marked out
of reach (9z), a blaze that struck nothing (5n: only in the sword's reach).

First version and why it changed (measured, j36): 5 blocks and the 3 s of a hit the reflexes answer left a blaze alive in 5 of
12 reps: the bot 5.0 to 5.2 off half a second after the blow (on its walk to a rod), or the blow come while the defend before
it walked to its rod, a walk that ended 7 off more than 3 s later. Hence 8 (the defend's range for a mob that struck) and 10 s.

Model-facing text: no new words. Where the line said `take_cover: shot at by blaze from 4 blocks; found no cover nearby`, the
events now say `defend: attacked by blaze; killed blaze ...` (or `defend: blaze N blocks away` once the hit is older than 3 s),
the defend's words as before.

A damage command "by" a blaze reads as its blow wherever the blaze is (the server names it both cause and direct source): a
test's "shot" by command from within 8 is now the defend's. The tests that give such hits: `combat.itest.ts` and
`survival.itest.ts` from 10 blocks (beyond 8: as before), `blazeRest18j.itest.ts` from 7.85 at health 9 (the low-health flight
stands before the shot and the defend in the tick: as before), `blazeCrowd.itest.ts` and the drill at hand (the case).

## 4. The second red: the cleanup's walls (a test's setup)

The first run of `blazeCrowd.itest.ts` on the fix passed whole (j46); the second (j47) failed "the cleanup after a fight (5l)":
"in the Nether on netherrack, alight at health 10 among blazes: walled in; ...", `timed out waiting for: walled in`. Its
reactions: the guard ("a blaze's burst due from 4.1 blocks", ending at health 19), the guard again, `off_blaze_rim`; no
break-off. Where it passed (main j2, chk3 j10 and j22, j46) the first reaction was the break-off ("health 11/20 with blaze 4.1
blocks away, on fire, 1 shooter in sight", or the crowd's "10 lost in 5 s"), walled in at once. None of chk3b's lines is on
that path (the guard and the break-offs stand before the shot and the defend in the tick).

The case as a drill, `cleanupSetupChk3b.itest.ts` (the test's setup up to its walls, reps; j53 and j55 ran earlier forms of it
that did not read the command's reply, on the same body code):

- j53, the test's setup: walled in 5 of 12. In each of the 7 others the health was 19 or 20 as the reflexes started, a guard
  first at 2 to 3 s, no break-off (none is due at that health), no walls; in the 5 the break-off at 0.3 s, at health 10 or
  11.
- j62, the same with the damage command's reply read: 6 of 8 "Applied 10.0 damage" (health 20 to 10, walled in), 2 of 8
  "Target is invulnerable to the given damage type" (health 20 throughout, no walls). The damage is dealt moments after the
  bot's tp into the Nether, and the server refuses it then.

So the test's premise (health 10 alight among blazes) did not hold in those reps: the bot stood at full health among three
blazes, where by the owner's rules (5l, 5n: walls on a real loss or at low health only) no walls are due. The behaviour was
right for the state the bot was in; the setup did not make the state it names. The mend, in the test: the damage of 10 dealt
again every 0.5 s until the server applies it (at most 20 times), then the wait for the client to see it, the rest as before.
A first try of it (the damage after the fire, j55) was refused in 3 of 12 reps the same way.

Tried and dropped: the guard giving way to the low-health break-off (as chk3's `crowdFirst.ts` for the crowd's). Every rep that
began at health 10 or 11 began with the break-off (j53, j55, j62), so nothing showed that change was needed; it was not kept.

## 5. Measured

The drill `gatherChk3.itest.ts` (12 reps a run; a rep: the three blazes, each killed within 20 s or not):

| Arm | Runs | All three killed | A blaze left alive, and the reaction to its hit |
| --- | --- | --- | --- |
| line (`CHK3B_ARM=line`, j35, j45) | 2 | 3 of 12, 3 of 12 | 18 reps: `take_cover` "shot at by blaze from 4 blocks" or "from 7 blocks" 16, a `pick_up` walk 2 |
| first version (5 blocks, 3 s; j36) | 1 | 7 of 12 | 5 reps: 3 the bot 5.0 to 5.2 off; 2 the blow while the defend before walked to its rod |
| fix (j44) | 1 | **12 of 12** | none; every blaze by `defend: attacked by blaze`, killed 1.0 to 4.5 s after its blow |

Fisher's exact test, one-sided: 0 of 12 against 18 of 24, p about 1.5e-5. (j44 ran before a change of the code's shape with
the same behaviour: `blazeBlowFrom` returns the hostile itself.)

The cleanup's setup drill `cleanupSetupChk3b.itest.ts` (a rep: walled in, 6 blocks within 20 s, or not):

| Setup | Run | Walled in | The damage of 10 |
| --- | --- | --- | --- |
| the test's: dealt once (`CHK3B_WALLS_SETUP=test`) | j53 | 5 of 12 | not read; the 7 without walls at health 19 or 20 as the reflexes started |
| the test's | j62 | 6 of 8 | applied in 6, refused ("invulnerable") in 2: those 2 without walls |
| the test's | j65 | 12 of 12 | applied in all 12 |
| mended: dealt again until applied (`mended`) | j64 | **12 of 12** | refused first in 5, applied at the next try in each |

The refusals come and go with the server's timing (none in j65); where the reply was read, every refused rep went without
walls and every applied one walled in (in j64's first rep only after 17.3 s: see the open points). One-sided Fisher on the
reps without walls, 0 of 12 against 9 of 32: p about 0.04.

The files on the final code:

| File | Runs on the final code | Result |
| --- | --- | --- |
| `blazeCrowd.itest.ts` (the coordinator's "twice, every test green") | j66, j67 (the mended setup) | 10 of 10, 10 of 10 |
| the same, before the setup's last mend | j46 (the test's setup), j47 (the same), j56 (the first mend) | 10, 9 (the cleanup, section 4), 10 |
| `blazeRim11y.itest.ts` | j48 | 5 of 5 |
| `skeletons8v.itest.ts` | j72 | 15 of 15 |
| `blazeCage.itest.ts` | j73; j76 (the same file through a scratch wrapper that logs each reaction) | 7 of 9; 9 of 9, no reaction taken over |
| `blazeCage.itest.ts`, the knob off (the line), through the same wrapper | j77 | 9 of 9, no reaction taken over |
| `combat.itest.ts` | j74 | 20 of 21 |
| `nether.itest.ts` | j75 | 19 of 19 |
| `gatherChk3.itest.ts`, fix | j44 | 12 of 12 reps |

The three reds, read:

- `blazeCage` "the emergency: at health 7 in the closed cage ...": its first `cage()` (the build, spawner off) was interrupted
  by "reflex defend: blaze 0.9 blocks away". The defend's words say no hit came within its window: a blaze in the sword's reach
  is the defend's on the line too (5n's `nearestMelee`), so the run does not tell whether chk3b's reading took part. j76 (fix)
  and j77 (line) passed it, neither with any reaction taken over in the whole file.
- `blazeCage` "5y, item 3": `out.thinned` missing. The program's result came back truncated (`"truncated":true`) after a rough
  run (340 s, 126 hurts, 9 emergencies against j33's 110 s and 28); its own log says it thinned with 13 arrows. No reaction
  took over in it (`reactions []`), so chk3b's lines were not used.
- `combat` "shot at by a blaze from afar, a bot with a bow shoots back": `take_cover` by 20c2's salvo rule, "a blaze's salvo at
  the bot from 10 blocks over (1 fireballs came)", health 20/20: the fireball missed, so no hit and no shot branch; a blaze 10
  off strikes no blow, so `blazeBlowFrom` was null and the tick was the line's.

## 6. Tests

- `npm run typecheck` (`tsc --noEmit`): clean.
- `blazeBlow.test.ts` (new, 5 tests) and `chaseStriker12h.test.ts`: 8 of 8.
- The whole unit suite once (`npx tsx --test --test-concurrency=2 "src/**/*.test.ts"`, beside a server job): 5,234 tests,
  5,227 pass, 2 fail, 5 skipped. The two are `src/brain/town/managers.test.ts`'s ("the site managers are started once ...",
  "a manager whose process ends badly ..."), red before this round as in chk3, nothing of the body.
- Server tests: section 5.

## 7. Open points

1. **A damage command "by" a blaze reads as its blow wherever the blaze is.** A test that means a blaze's shot and gives it by
   `mob_attack by` the blaze from within 8 now gets the defend, not `take_cover`. The tests today give such shots from 10
   (combat, survival) or at health 9 (blazeRest18j, where the flight comes first). Recommendation: none in the code; a new test
   that means a shot gives it from beyond 8 (or by a fireball).
2. **The defend chases a blaze that struck within 10 s up to 8 off** (`mc.attack`'s chase with the guard), where before it was
   hidden from. Only measured with NoAI blazes in the drill and in the blaze files above; not seen in a whole run. Recommendation:
   watch the next whole runs' traces for `defend: attacked by blaze` before a burn or a fall; nothing to change now.
3. **blazeCage's emergency red (j73)** is not explained: the defend took a blaze at 0.9 during the build with the spawner off
   (a blaze left from the test before, most likely). The same path exists on the line, and j76 (fix) and j77 (line) passed it.
   Recommendation: if it comes back, run the file through a wrapper as j76 did (a test file that sets the knob, imports
   `blazeCage.itest.ts` and wraps `Reflexes.prototype.takeOver` to log each reaction with the blaze blows of the 10 s before it;
   not committed) and, should the blow reading be in it, leave the blaze cage's blazes to its program (`cagePhase(bot) === null`
   beside `!sealed`), as the stand's are (5j). Section 8: the cage phase's branch returns before `blowStruck`, so that guard
   would never be read; not added.
4. **blazeCage's "5y, item 3" can fail by its result's size**: a rough run's log makes the program's result too long and it
   comes back truncated, without `thinned`. Recommendation: a round of its own (the program's result kept short or the test
   reading the thinning from its log), not chk3b's.
5. **combat's "shoots back instead of taking cover"** depends on whether the blaze's first fireball hits (a miss is a salvo
   over: 20c2's cover first). Recommendation: a round of its own on the test or on 20c2's rule with a bow carried; not chk3b's.
6. **The cleanup's start can still be late**: in j64's first rep the walls stood only after 17.3 s (the test allows 20). Alight
   at health 11.2 with no blaze known yet as the reflexes started (chk3's `burnCrowdChk3` saw the same: they become known by
   their sounds and by sight a second or two in), the health came back over the break-off's mark before they were known, then
   the guard, and the walls when their fire had it at 9.7. Recommendation: none now; should the test go red so, the setup (the
   bot facing the blazes before the damage) is the place, since at health 14 a guard is the rules' answer.
7. **Other tests may deal damage by command moments after a tp into the Nether or the End** and meet the same refusal. Not
   swept. Recommendation: where one goes red with its health never lowered, deal the damage until applied, as here.

## 8. The review's two reds, after main's merge (`a00ff5f1`)

The coordinator merged main into the branch (`a00ff5f1`: old2, chk2, old4, old3) and ran blazeCrowd, blazeCage, combat, nether
and blazeRim11y on test server 6 beside z25's six whole runs: 62 of 65, two red, the same two as j73 and j74 above, both green
on main in its run of 2026-12-09 (one run each). The owner's rule: a red test is wrong behaviour unless shown otherwise. Asked
for: the knob behind a switch, the knob off against on, on one server, at least 4 reps an arm for each test, a mend where the
fix is worse, and main's side where the arms are alike.

**The switch.** `BLAZE_BLOW=off` starts `blazeBlowKnobs.blow` off (`blazeBlow.ts`); unset or any other value, on.
`blazeBlow.test.ts` sets it on before each test (it was after each, so its first test read the switch).

**How it was measured.** Three jobs, each one `npm run test:file` behind the gate, all three on test server 6 (the
coordinator's, kept). A rep is a scratch test file of its own (not committed) that sets the knob, imports `combat.itest.ts` or
`blazeCage.itest.ts`, and logs each reaction's start with the blaze blows noted in the 10 s before it (`blowsOn`);
`NODE_OPTIONS=--test-name-pattern=...` keeps the one test of the file. The arms alternate file by file (off 1, on 1, off 2,
...): each file sets the knob as `BLAZE_BLOW` would for a whole job, so both arms share one job, one server and its hour. j79's files also count every read of the knob (`blazeBlowFrom` reads it once a call: once each tick that reaches
`blowStruck`'s line) and whether a blaze's blow within 8 had been noted in the 10 s before that read (`blowNear`): the reads in
which chk3b could act. j80 runs the same two tests on main `1fd351c3`'s `src/body`, checked out in this worktree for the job
and put back after it: between `1fd351c3` and `a00ff5f1` only `src/body`, AGENTS.md and `docs/` differ, so that is main's code
entire.

| Test | line (`blow` off) | fix (`blow` on) | main `1fd351c3` |
| --- | --- | --- | --- |
| combat "... shoots back instead of taking cover" (j78: 4 an arm; j79: 12 an arm; j80: 12) | 11 of 16 | 13 of 16 | 10 of 12 |
| blazeCage "5y, item 3" (j78: 4 an arm; j79: 4 an arm; j80: 6) | 7 of 8 | 5 of 8 | 4 of 6 |

Fisher's exact test, two-sided, line against fix: combat p 0.69, the cage p 0.57.

**combat: a salvo that missed, in every arm.** Every red rep (5 line, 3 fix, 2 main) has the same first reaction: `take_cover`
by 20c2's cover after a salvo, "a blaze's salvo at the bot from 10 (or 11) blocks over (1 to 3 fireballs came)", at health 20:
the salvo missed, so no hit came and the shot branch had nothing to answer. Every green rep: the first fireball hit (health
18.4), then `shoot_back` "shot at by blaze from 10 blocks". No blaze blow was noted before any reaction (`blows []` in all 44
reps), and in j79's 24 reps the knob was read 15 to 54 times a rep, never with a blaze's blow noted (`blowNear` 0 in 24 of
24): `blazeBlowFrom` was null at every tick, and `shotAt` and the defend's target were the line's. Whether the test goes red is
whether the blaze's first fireball hits.

**blazeCage "5y, item 3": the cage's own ways, in every arm.** While a blaze cage call runs, the reflex tick returns at the cage
phase's branch (`reflexes.ts`, `if (caged) { ... return; }`, about 90 lines before `blowStruck`): chk3b's lines are not reached
in it. j79's eight reps read the knob 0 times in seven, and 3 times in the line's off 8 after the bot's death had ended the
call. The reds, by how they went:

| Way | Reps | What the test reads |
| --- | --- | --- |
| The thinning's walk to its spot (16746, 60, 14536) not walked: `walkFending`'s walk failed within 4.5 to 5.1 s, no mob at hand | fix 4 (j78), fix 7 (j79), main 1 (j80) | `thinned.arrows` 0; the build then among three blazes (98 hurts in fix 4) |
| `out_of_fire` cut the call ("standing in fire" where the reflex has it: a fire in the room's inner cells is the skill's, 5w); the next call began inside the room, so no thinning | fix 2 (j78) | no `thinned`; 25 cells open after 570 s among five blazes, 107 hits, 7 emergencies, lowest 4.7: the kind of the coordinator's red (103 hits, 6 emergencies, lowest 4.7, not closed). Fix 6 (j79) was cut the same way and passed: its second call thinned. |
| The bot died | line 8 (j79: `escape_lava` at health 8.3 beside the thinning's spot, then "fireballed by Blaze"); main 3 (j80: "slain by Blaze" in the room after 119 hurts) | the next call refused, no sword |
| The result truncated (before the merge) | j73 (fix) | no `thinned` in the 4,000 characters' preview (section 5) |

No reaction but `out_of_fire` (2) and `escape_lava` (1) took over in any of the 22 cage reps, none with a blaze's blow noted.

**Found.**

- Neither red is chk3b's, nor the merge's: both go red on main `1fd351c3` (combat 2 of 12, the cage 2 of 6), the same ways, and
  chk3b's code is not read where they go wrong (combat: no blow; the cage: the cage phase's return). The fix's arm is not worse
  within these numbers, and in these two tests it cannot differ from the line.
- No mend. `cagePhase(bot) === null` beside `!sealed` (open point 3) would stand after the cage phase's return and never be
  read: not added.
- The greens on main of 2026-12-09 were one run each: at these rates (combat about 1 red in 4 or 5, the cage about 1 in 3 or 4)
  one green is the likely draw.

**Tests of the review.** `npm run typecheck` clean. `blazeBlow.test.ts` 5 of 5 with `BLAZE_BLOW` unset and with `=off`; the
switch read by hand (`BLAZE_BLOW=off` false, `on` and unset true). The whole unit suite once (`npm test`, beside z25's runs): 5,257 tests, 5,249 pass, 3 fail, 5
skipped: `managers.test.ts`'s two as before (section 6) and `lavaHandover10z.test.ts`, "escape_lava 207 ms after the cut"
against its 150 ms; alone it passed 5 of 5 (3 with the knob on, 2 with `BLAZE_BLOW=off`): a wall clock's limit under the
machine's load, nothing of chk3b.

Scratch, not committed (the scratchpad's `chk3/`): `chain20.sh` to `chain22.sh`, `j78-arms.log`, `j79-arms2.log`,
`j80-main.log` (the swap's check in `j80-swap.txt`), the rep files in `wrappers/`, `parse2.py` (the tables above),
`unit-review.log`.

**Open points of the review.**

8. **combat's test against 20c2's cover after a salvo** (open point 5, now measured: 10 of 44 reps over the three arms, main's
   among them). The test wants `shoot_back` from a bot with a bow; 20c2's cover (the owner's word on 20c's question 1: after
   the first salvo walk on, not stand in its line) answers a salvo that missed with `take_cover`, a bow carried or not; a hit
   gets `shoot_back`. Which is right for a bot with a bow and a clear line is the owner's to say. Recommendation: a round of its
   own in which, with a bow, arrows, health over the flight's mark and a clear line within reach (the shot branch's own
   conditions), a missed salvo gets `shoot_back` as a hit does, and 20c2's cover stays for the rest. Not chk3b's.
9. **The thinning's walk fails in about 5 s** (3 of 22 cage reps, main's among them). `walkFending` keeps no error of the walk,
   so its log does not say why. Recommendation: a blaze cage round that writes the walk's error into the thinning's
   `stoppedBecause`, then reads the reps again.
10. **A fire outside the cage's inner cells cuts the call** (2 of 22), and the next call, begun inside the room, does not thin;
    the test reads only the last call. Recommendation: in that round, whether 5w's fire rule should also take the room's wall
    cells and the way in, or the test should read the first call's thinning.
11. **Two deaths in 22 cage reps** (line 8: in lava beside the thinning's spot, then fireballed; main 3: slain by a blaze in the
    room). Neither in the fix's arm, neither through chk3b's lines. Recommendation: the same round, from these two reps' logs.

## The coordinator's review

The review merged main into the branch twice. The first merge (`a00ff5f1`) brought old2, chk2, old4 and old3; the second brought old1, old5 and chk2b. `reflexes.ts` merged both times without a conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `blazeBlow`, `chaseStriker12h` and `fireNext`, 9 of 9.

### The code read
- **`blazeBlow.ts`:** a blaze whose own blow (cause and direct source the blaze) struck within 10 s, and that is within 8 blocks, is the defend's target. Its hit is not a shot.
- **`reflexes.ts` (three lines):**
  - The blow is read only when the bot is not walled in.
  - Everything before the defend in the tick keeps its place: low health, the crowd's break-off, the guard and the walls.
  - Fireballs are read as before.
- **Knob:** `blazeBlowKnobs.blow`, switched off with `BLAZE_BLOW=off`.
- **Model-facing text:** unchanged. Only the events' reaction names differ.

### Server test
blazeCrowd, blazeCage, combat, nether and blazeRim11y ran on test server 6, beside z25's runs: 62 of 65, 2 fail.

The round then measured the two reds on one server, with the knob off, the knob on, and main `1fd351c3`'s `src/body`. Reps passed per arm:

| Test | Knob off | Knob on | main `1fd351c3` |
| --- | --- | --- | --- |
| combat "shoots back instead of taking cover" | 11 of 16 | 13 of 16 | 10 of 12 |
| blazeCage "5y, item 3" | 7 of 8 | 5 of 8 | 4 of 6 |

- Neither arm differs from the other (Fisher's p 0.69 and 0.57).
- Both tests fail on main too, in the same ways.
- chk3b's code is never reached in the reds:
  - In the combat reps no blaze blow was noted, so the knob's branch never acted.
  - The cage call returns from the tick before chk3b's lines; the knob was read 0 times in 7 of 8 reps.
- So the reds are older than chk3b, and the merge's 2 of 2 was chance against a flaky base.

### Open points
All are taken with the round's recommendations, by the owner's standing word that every test is to be green. They go to round chk3c:
- combat: a missed blaze salvo, when the bot has a bow, arrows and a clear line, is answered by shooting back, as a hit is. Today 20c2's cover after the salvo takes it.
- blazeCage "5y, item 3":
  - the thinning walk's error is written into its stop reason;
  - the fire at the room's edge that cuts the call;
  - the two deaths in 22 reps.
