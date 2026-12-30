# nest1: a nest of cave spider spawners left at once, a single one broken, the web cut out of

Rounds of 2026-12-27 and 2026-12-28, on `main` at daaf0a5a. A whole run died in a cobweb between three cave spider spawners. The owner's
first words (translated): "Look at the death more closely: why was he stuck in the web, he was not supposed to walk through there; why did
he not cut the web? What is the behaviour with cave spiders and spawners in general, is he always to break it at once? What is it with
several spawners? Perhaps the reflex to break should trigger only when just one is in sight, and with several rather go round that area, so
flee at once."

After the report (sections 1 to 3, 5a and 6 below) the owner set the rule (2026-12-28, translated): "But did he see several spawners or
only one? If there are more spawners somewhere else that is irrelevant when they are behind corners. With one he should at least act so
that he does not die, so when he is stuck cut the web at once instead of only waiting in it and doing nothing, or break the spawner as
fast as possible and then kill the spiders."

Files: `src/body/nest.ts`, `src/body/nest1.test.ts`, `src/body/nest1.itest.ts` and the fixture
`testing/fixtures/sites/nest1-three-spawners.json.gz` (new); `spawners.ts`, `cobweb.ts`, `webCut.ts`, `reflexes.ts`, `descend.ts`,
`stripPlan.ts`, `stripMine.ts`, `blocks.ts`, `api.ts`, `body.ts`.

## 1. The death

A local whole run (`z1-complete-minecraft`), minute 46: full iron, a shield, an iron sword, 20 health at the start. `mc.stripMine` dug its
stair down along the west wall of a big cave with mineshaft bridges, straight toward three cave spider spawners: S1 (-335, -4, -317),
S2 (-325, -3, -318), S3 (-312, -3, -309); 10.1, 15.8 and 24.4 blocks apart. Read from the trace and from the server's recording:

| second | what |
| --- | --- |
| 0 | S2 (26 off) and S3 (29 off) already told to the model. `break_spawner` starts toward S2 from 15.5 off. No cave spider is alive yet |
| 1 | gives way: "4 mobs that strike about it" |
| 2 | again from 10.9 off, gives way after 0.8 s: "2 mobs at hand". Seven cave spiders by now |
| 5 to 40 | `defend`, `flee_group` from 4 spiders into a dead end, walled in, healed from 11.2 to 19; S1 is told in between |
| 40 | the walls open; `break_spawner` again 3 ms later, at S1, 7.3 off, eight cave spiders alive |
| 41 | the walk cuts the web (-333, -3, -316) with the sword in 0.4 s and goes on |
| 42.3 | digs the next web from the rim beside it; a bite knocks the bot 0.9 north, into the pocket of webs |
| 43 to 63 | hangs in the web (-333, -3, -317), another one under it; a flight, "no rock to dig into", 11 s of `fight_close`, a flight, a fight |
| 63 | dead: about 28 bites of 0.9 in 58 s, S1 and S2 spawning all the while |

**What was in sight** (the owner's question; rays through the recorded place, `blockInSight` from the eyes): at the first and at the last
start of `break_spawner` S2 and S3 in plain view and S1 hidden, though it was the nearest at the last (9.6 off); in the web all three. So
the death is a case of several in sight.

**How it got into the web.** No walk was planned through that web. `break_spawner` led the bot to the rim of the webs round S1 and cut a
lane through them; the knockback of a bite did the rest. The web rules (20e to 20e6) keep the walks out of uncut webs and did so here;
nothing keeps the bot from standing beside one while it is bitten.

**Why the job was not cut at the first bite.** 20e's rule has the walk to a spawner give way to a blow, but `spawnerWalkCut` counts it as
a walk only while the spawner lies beyond the dig's reach (4.5 from the eyes). At the first bite S1 was 4.1 off, with webs between: the bot
was still walking and cutting, the rule read "no walk" and let it go on. (Reckoned from the places; measured in section 5.)

**Why the web was not cut.** The rule for it is `cut_web` (`webCut.ts`). It works again since web1, and a web takes 0.4 s with the sword.
It waits while a known mob that strikes is within 3 blocks (`cobwebKnobs.handFirst`), and in all 302 samples of the 19.8 s in the web a
cave spider was. So it never began. The wait is from 20e: at 8y's place the cut first lived 1 of 2 and the fight first 3 of 3, against a
zombie and a spider. Three or more biting cave spiders with a live spawner beside them are another case: the fight has no end there.

## 2. The rules as they are

- A known spawner of a killing kind within 16 is put out of action at once (`break_spawner`, before the defends and the chores): mined
  with any pickaxe, else its room lit. The owner's word of 2026-11-23 (8g), after a death beside a skeleton dungeon's spawner with a
  pickaxe in the bag. It starts in sight, or unseen within 6; not with two mobs at hand; no walk with two or more mobs about the spawner
  (8p) or a blow in the last 3 s (20e). A flight from a group comes first.
- After a walk that gave way it starts again as soon as those tests pass: no pause, no count of the tries. After a try that failed: 20 s.
- **Several spawners: the code does not know the case.** Each tick asks the nearest one only. The flights avoid a refuge in a spawner's
  reach (`outsideSpawners`); no walk, no stair and no strip mine keeps out of it.
- The game's side, read in the 1.21.11 client: a spawner works while a player is within 16 blocks, tries up to 4 mobs every 10 to 40 s,
  and holds at 6 of its kind near it. Two within 32 of each other have ground where both work.

## 3. How it went so far

775 whole runs, `break_spawner` in 67 of them, 133 starts (one spawner can take several):

| kind | runs | starts | broken | dead within 2 minutes (runs) |
| --- | --- | --- | --- | --- |
| zombie | 12 | 15 | 12 | 2 |
| skeleton | 13 | 18 | 13 | 0 |
| spider | 6 | 6 | 4 | 0 |
| silverfish | 24 | 26 | 24 | not looked at |
| cave spider | 22 | 68 | 9 | 3 |

- At dungeons the rule mostly works at the first try. At cave spiders it takes three tries a run, and 9 of the 68 broke one.
- By time: while webs could be cut (before dig1, 2026-12-12) 6 of 8 runs broke the cave spider spawner and none died. From dig1 to web1
  (2026-12-19, no web could be cut) 2 of 13 broke it and 2 died. Since web1 there is this run only.
- The other two deaths: tobycm12's run 110 (7 starts in 4 minutes at one spawner, the last with 11.5 health; the job ran on through 16
  bites from 4.4 off, the gap of section 1 again; its webs could not be cut then) and tobycm7's run 36 (no shield; the spawner broken in
  1.4 s, dead in the fight with the spiders already there).
- **Several spawners were known in 7 of 775 runs** (four with cave spiders), and in 1 of the 3 cave spider deaths.
- In the world several are common for cave spiders. 22 kept worlds of different seeds, the share of spawners with another one near:

| kind | spawners | within 16 | within 24 | within 32 |
| --- | --- | --- | --- | --- |
| cave spider | 587 | 25 % | 47 % | 62 % |
| zombie | 688 | 5 % | 10 % | 18 % |
| skeleton | 365 | 5 % | 12 % | 19 % |
| spider | 369 | 4 % | 13 % | 22 % |

## 4. The rule as built (every part on by default)

| part | knob for the line | what it does |
| --- | --- | --- |
| the nest | `NEST1=off` | two or more cave spider spawners within 32 blocks of each other (their reaches overlap) that the bot **has had in line of sight** are a nest. One around a corner that was never seen counts for nothing, in the `open` profile too, where the body knows it through the wall; one seen once counts for good. None of a nest is broken, a `break_spawner` under way is cut, and within 16 of one the bot walks out of the reach of all of them at once (`leave_nest`). Stairs, tunnels, new starts of the strip mine and `mc.collect` keep out, walks go round where they can |
| the model | (the same) | told once what the nest is, and that work goes on 20 or more blocks off; a spawner's own event says that the body leaves a nest's be. `mc.goTo` and `mc.mine` of a place inside are refused with the reason (`unreachable`), from inside only deeper in, so that the way out stays free. The way in all the same: `mc.keepSpawner` on each; a kept one makes no nest |
| the web | `NEST1_CUTFROM=off` | with three or more mobs at hand the web is cut before the fight, however long it takes. With one or two too when the cut is short (`cutBeforeFight`: up to 5 s, so two webs for a body that hangs, any number up to ten for one that stands, and health left after the bites meanwhile; not while a spawner is being broken; `NEST1_CUTSHORT=off` leaves this half out), else the fight first as before |
| one spawner | `NEST1_NEARER=off` | gone for at once as before. A dig at a cave spider spawner that failed for the place it was made from (rock before a web on the line to it, or a bite's knockback out of the reach) is tried again as soon as the fight lets it, not after 20 s, and then from beside the spawner; once, then the 20 s |

Zombie, skeleton, spider and silverfish spawners are as before.

## 5. The first part: the line and the suggestion measured

These tables are the prototype's, made before the owner's rule. Its nest counted every known cave spider spawner, seen or not. "Suggestion"
is the nest's rule alone, "the web cut first" the cut from three mobs at hand on alone, "recommended" both, "variant" a rule for a single
spawner (one try, then left) that was dropped.

`nest1.itest.ts` on a test server (difficulty easy, the game's spawners, natural spawns off): the box x -368 to -288, y -40 to 24, z -348
to -284 of the run's cave, cut from its recording as it was before the first `break_spawner`, laid at its own coordinates. The kit, the
health and the hunger are the run's (hunger 16 to 19: under 18 no health comes back), the reflexes on, and the run's program
(`mc.stripMine` for lava) again and again, 3 s after each end. No model. A rep ends with the death, 10 s farther than 32 from every
spawner ("out"), or at its time.

### In the web (the run's place at 42 s, health 16, six cave spiders round it; 45 s a rep)

The line's arm dies by the run's own chain of reactions (`flee_group`, "in a cobweb, no flight gets out", `fight_close`, `flee_group`).

| | line | the web cut first alone | recommended |
| --- | --- | --- | --- |
| dead | **4 of 4**, after 14 to 15.5 s | **0 of 4** | **0 of 4** |
| lowest health | 0 | 4.6, 2.8, 7.2, 9 | 9.8, 7.2, 3.7, 9.8 |
| longest stay in a web | to the death | 2.4 to 2.5 s | 2.4 to 4.4 s |
| hurts (the start's own counted) | 14 to 17 | 9 to 16 | 8 to 15 |

The suggestion alone does nothing here: `cut_web` still waits for the fight. So the cut is a part of its own.

### From the stair (the first start, 15.5 off, no spider yet; 80 s a rep, the suggestion's first 100 s)

| | line | suggestion (the last two with the web's cut) |
| --- | --- | --- |
| dead | 0 of 6 | 0 of 7 |
| lowest health | 8.6, 19.1, 5.9, 8.6, 18.2, 4.2 | 20 in all |
| bites | 13, 1, 18, 13, 1, 16 | 0 in all |
| in reach of a spawner | 83, 10, 81, 29, 35, 61 s | 0 to 2.4 s |
| `break_spawner` started, spawners broken | 20 starts, 2 of 18 broken | none |
| within 8 of a spawner | 5 of 6 reps, and mostly stayed | never, though the strip mine was started again and again |
| the lowest y in the rep | -7, -17, -13, -16, -30, -15 | -6, and -20 to -26 |

The line's nest is not always deadly: in two earlier reps with a full stomach (no part of the table) its lowest was 19.1 both times, once with two
spawners broken in 15 s. The suggestion loses nothing here: after 2 to 3 s it digs a new stair 20 blocks off and is deeper after a minute
than the line is after 80 s. A fifth pair did not begin (the test's hunger timed out on a busy machine).

### From the walls (the third start: eight cave spiders about, health 19; 60 s a rep)

| | line | suggestion | recommended | variant |
| --- | --- | --- | --- | --- |
| dead | **2 of 4**, both in a web, after 23 s | **0 of 4** | **0 of 4** | 0 of 4 |
| lowest health of the living | 15.6, 16.4 | 17.4, 19, 19, 19 | 19 in all | 16.5, 19, 19, 19 |
| hurts (the start's own counted) | 19, 6, 5, 21 | 4, 1, 2, 1 | 1, 1, 2, 1 | 5, 1, 1, 2 |
| in reach of a spawner | 7 to 23 s | 3.4 to 3.8 s | 2.9 to 3.4 s | 3.4 to 3.8 s |

### One spawner only (the same cave, the other two made cobwebs)

| | line | variant (one try, then left) |
| --- | --- | --- |
| from the stair: dead, lowest, broken | 0 of 4; 17.4, 18.2, 17.4, 16.5; **4 of 4 broken** | 0 of 4; 17.4, 17.4, 18.2, 20; 2 of 4 broken |
| from the walls: dead, lowest, broken | 0 of 4; 13.8, 15.6, 15.6, 18.1; 0 of 4 broken | 0 of 4; 17.4, **5, 5.9**, 13; 0 of 4 broken |

So the variant's own rule for a single spawner is dropped. From a quiet start the line breaks it every time for two to four bites, in
part because the job goes on through a bite once it is near; giving way there broke it half as often. With the spiders already there,
walking off with them behind the bot was no better and twice much worse (caught in a dead end). The gap of section 1 is real, but closing
it is no gain where the webs can be cut.

The recommended rule knows no nest with one spawner, so the bot does there what the line does, but for the web's cut. From the walls, the
hardest start: 0 of 4 dead, lowest 8.6, 18.2, 13.8, 7.8, none broken (the line above: 13.8 to 18.1). In only one of the four was the bot in
a web at all, so the lower numbers are not the cut's; this start scatters. With the recommended knobs on, the tests of the cases the old
rules were made for:

| test | result |
| --- | --- |
| `spawnerBare8g` (8g's skeleton dungeon, bare), walkin and inside | alive, lowest 16 and 16.5, the spawner broken after 9 and 3 s |
| `zombieDungeon8p`, perch and one | pass |
| `webSpawner20e` (one cave spider spawner behind webs), 3 reps | alive, broken in 3 of 3 after 28 to 32 s (web1's record: 35 and 36 s; more reps in section 6) |
| `stuckWeb8y` "web" (a zombie and a spider at hand: under three, the fight first as before) | alive 4 of 4, lowest 5.4 to 8 |

## 6. The second part: the owner's rule, tried and measured

The same cave, kit and server. "Line" is every knob of the round off.

### The web cut first, with one or two at hand too

The owner wants the web cut at once. 8y's place (`stuckWeb8y` "web": a zombie and a spider at hand, 11.3 health, the body hanging in four
webs) and the nest's web with one and two of its spiders (health 16, 40 s a rep):

| | line: the fight first | cut first, whatever is at hand | as built |
| --- | --- | --- | --- |
| 8y's place: dead | 0 of 8 | **5 of 8** | 0 of 8 |
| lowest of the living | 5.3 to 7.9 | 0.1, 0.4, 1.5 | 5.3 to 7.2 (the fight first there) |
| one spider: dead, lowest | 0 of 6; 9 to 11.6 | 0 of 6; 6.3 to 12.5 | 0 of 4; 8.1 to 11.6 |
| two spiders: dead, lowest | 0 of 6; 4.6 to 10.7 | 0 of 6; 6.3 to 11.6 | 0 of 4; 2.8 to 10.7 |
| longest stay in a web, one or two | 10.2 to 18.2 s | 2.4 to 4.1 s | 2.4 to 4 s |

The cause of the five deaths is the game's rule that a dig is five times slower for a body that is not on the ground: a web takes 0.4 to
0.5 s standing and 2.1 to 2.5 s hanging in one. Four webs were 8.6 s with the shield down, at about a bite a second. So "at once" is the
rule where the cut is short, and with three or more at hand always, since that fight has no end (section 5: 4 of 4 dead against 0 of 4).
A long cut with one or two at hand waits for the fight as before. The lowest 2.8 of the last column was lost in the fight and a flight
after the web, not in it.

### One spawner: pressed on through the spiders (tried, removed)

The bot goes on to the spawner through the bites, cuts what webs hold it, breaks it and fights what is left; 60 s a rep:

| | line | pressed on | and the web cut whatever is at hand | with three spiders about at most, health 15 or more |
| --- | --- | --- | --- | --- |
| from the walls, eight spiders about: dead | 1 of 20 | 1 of 6 | **4 of 6** | **2 of 6** |
| spawner broken | 6 of 20 | 1 of 6 | 3 of 6 | 0 of 6 |
| from the stair, quiet: dead | 0 of 20 | not run | 0 of 4 | 0 of 8 |
| spawner broken | 12 of 20 | not run | 3 of 4 | 7 of 8 |

The way through the webs takes 7 to 10 s at about 1.7 health a second among five to eight spiders, and with the spawner broken they are
still there. With the narrow gate the press began with few at hand and the others came up meanwhile. 7 of 18 dead against 1 of 20: removed.

### One spawner: the second try from beside it (as built)

What kept the line from the spawner on the quiet start was not the fight: digs that failed for the place they were made from ("4.5 from the
eyes", "deepslate is in the way"), and 20 s until the next. 60 s a rep, line and fix in turn; the last eight reps of the fix alone, after
the web's rule was mended (below):

| | line | as built |
| --- | --- | --- |
| from the stair: dead | 0 of 8 | 0 of 16 |
| spawner broken | 6 of 8 | 15 of 16 (every rep in which the job began) |
| lowest health | 20, 15.6, 18.2, 12.1, 17.4, 16.5, 6.8, 15.6 | 18.2, 16.5, 7.7, 9.4, 17.4, 17.4, 17.4, 17.4; 14.7, 18.2, 18.2, 15.7, 8.6, 15.7, 17.4, 15.6 |
| from the walls: dead | 1 of 8 | 1 of 8 |
| spawner broken | 3 of 8 | 1 of 8 |
| lowest health of the living | 12.1, 5, 15.6, 9.6, 14.7, 6.9, 18.1 | 14.8, 19, 15.6, 16.4, 9.4, 19, 17.4 |

In four of the first eight reps from the stair a bite had thrown the bot out of the dig's reach; the next try began 3.5 to 4 s later and
broke the spawner. From the walls the flight of the group comes first in both, as it should; the dead one of the fix was caught by seven
spiders in that flight, not at the spawner or in a web.

**A side effect of the web's rule, mended.** `webSpawner20e` (z20a-s1's spawner behind webs, 45 s a rep) broke it in 1 of 4 with the round's
first defaults. In one of them, with a single spider at hand, each bite threw the bot into the next web, and the short cut out of it broke
off `break_spawner` each time, five jobs in a row from 3.8 to 1.8 off the spawner. Now a short cut with one or two at hand leaves a running
`break_spawner` be, as the line does (`webCutWanted`'s `job`). Again, with line and fix on servers in turn: 8 of 12 broken in the line, 7 of
12 in the fix, none dead in either, lowest 5.6 and 13.5. So the 3 of 3 of the first part was luck, and the round neither helps nor harms
there.

### The nest, by sight (as built)

The three starts of section 5 again, line and fix in turn. A nest now counts only the spawners the eyes have had.

| | line | as built |
| --- | --- | --- |
| in the web, six spiders, 45 s: dead | **4 of 4** after 14 to 25 s | **0 of 4** |
| lowest health | 0 | 8.1, 10.7, 3.7, 10.7 |
| longest stay in a web | to the death | 2.5 s |
| from the walls, eight spiders about, 60 s: dead | 1 of 6 | **0 of 6** |
| lowest health of the living | 13.8, 0.6, 17.2, 16.5, 13 | 19, 18.2, 19, 19, 13, 19 |
| in reach of a spawner | 7 to 61 s | 3.3 to 13.3 s |
| from the stair, 80 s: dead | 0 of 4 | 0 of 4 |
| lowest health | 8.6, 9.4, 9.4, 20 | 20 in all |
| in reach of a spawner | 81, 83, 83, 7 s | 0 to 2.4 s |
| bites | 13, 11, 12, 0 | 0 in all |

With both parts of the measurements the run's own case, the web, is 0 of 12 dead with the cut from three on, and 8 of 8 dead in the line.

### Round it (all three spawners seen before, no spider yet)

From 21 off, a program of three calls, again and again until the last is done: `mc.goTo` into the nest, `mc.mine` of S1, `mc.goTo` of a
place beyond the nest, 22 from the nearest spawner; 150 s a rep.

| | line (2 reps) | as built (5 reps) |
| --- | --- | --- |
| the place beyond reached | 0 of 2 in 150 s | 5 of 5, after 64 to 81 s |
| lowest health, hurts | 10.3 and 9.4, 18 and 32 | 20 in all, none |
| nearest to a spawner | 0.9 and 2.2 | 17.9 to 18.3, once 15.4 |

The two calls into the nest were refused with the reason in every rep. Once the way still touched the reach: `leave_nest` cut that program
and the next one arrived. In two reps the first walk beyond ended "cannot swim there" and the second arrived. The line has two reps only:
the next start's inventory could not be emptied, a fault of the test after a line's rep.

The first two reps of the fix went 15.6 and 16 off along the rim, where `leave_nest` cut the walk; the ground a walk avoids is one block
wider than the reach since.

### After the last two changes, and with a model (2026-12-28)

The starts measured before the last two changes, again on the round's final code; the fix alone (the line's numbers are the ones above). The
machine was heavily loaded for a part of it (a load of 20 to 250 on ten cores, from other jobs beside the measurement):

| as built | reps | dead | lowest health of the living |
| --- | --- | --- | --- |
| in the web, six spiders, 45 s | 12 | **2** | 1.9 to 11.6 |
| from the walls, eight spiders about, 60 s | 4 | 0 | 5, 19, 19, 19 |
| from the stair, 80 s | 4 | 0 | 20 in all, no bite |
| one spawner, from the walls, 60 s | 6 | 1 (the spawner broken in 1) | 1.5 to 17.2 |

- **The web is 2 of 24 dead now, not 0 of 12.** In every rep the cut was over 5 to 5.6 s after the start, the longest stay in a web 2.4 to 3.2 s. Both
  deaths came after it, in `flee_group` (older than this round) with 10.7 and 11.6 health left: seven to eleven spiders behind it and a way
  west and down that was a dead end each time, near (-338, -9, -322) and (-346, -9, -319). Neither of the last two changes acts there: no
  spawner was being broken, and the dearer ground counts only for a bot outside a nest's reach.
- The one death at a single spawner: `flee_group` ran into a web twice, at 7.3 and 12.8 s, and the bites came during the cuts.
- **A run with a model** (claude-haiku-5-5, `z1-complete-minecraft` set down on the stair's end with the run's kit, 15 minutes, 39 calls):
  42 s in it had two of the spawners in sight, 15.5 off; `leave_nest` took it out of their reach in 1.7 s. The model then wanted the webs for
  a bow's string: `mc.collect` left the nest's 14 out and said so, and it climbed away from there, saved the nest as a place and went on at
  the surface. No bite, no web, the health never under 18.6.

### The older tests with the round's defaults

`spawnerBare8g` (walkin, inside) and `zombieDungeon8p` (perch, one) pass, two reps each; `stuckWeb8y` "web" alive 8 of 8; `webSpawner20e`
above.

## 7. What was decided, and why

- **By sight.** The owner's word: spawners behind corners do not count. Both profiles test the line of sight itself. Once seen a spawner
  stays seen, so a wall that comes between does not send the bot back in.
- **Cave spiders only.** Only their nest was measured. At zombie, skeleton and spider dungeons the old rule breaks the spawner at its first
  try in most runs, and two within 32 are the exception there (18 to 22 %, cave spiders 62 %).
- **The web at once, but for a long cut with one or two at hand** (section 6): the owner's aim is that the bot does not die.
- **One spawner: as fast as the fight lets it, not through the spiders** (section 6).
- The rule costs something: a nest is given up with what lies in it. The model can still have it, with `mc.keepSpawner` on each spawner.

## 8. Not proven

- One run with a model (section 6), and it never came near a web or a single cave spider spawner: those two are measured without a model only.
  A task whose place lies in the nest or behind it was not tried.
- The flight after the web (`flee_group`) runs into dead ends and into the nest's webs: three of the three deaths of the final code. Not
  touched by this round.
- One cave, one kit (full iron, a shield, an iron sword). Nothing bare, nothing in the dark of a closed corridor.
- `mc.exploreCave` and the skills with walks of their own are not refused; a nest is only dearer ground for them.
- The first spawner of a nest is gone for as a single one until the second comes in sight.
- One spawner with many spiders about is mostly not broken, as before.
- The second try from beside the spawner: 15 of 16 against the line's 12 of 20 from the stair, but the line went from 2 of 4 to 6 of 8
  between its series, so the size of the gain is not known. What shows is the failed digs mended.
- Four to eight reps an arm: enough for 4 of 4 against 0 of 4 and 5 of 8 against 0 of 8, not for small differences.

## 9. Checks

Typecheck clean. Unit tests: 6,314, 6,306 pass, 4 skipped, 4 failed (the later run; the four digests below); in the run before it
6,305 pass and 5 failed, none by this round: four digests of clean1 (`biomeClean1`,
`boatMotionClean1`, two in `vanillaStepClean1`) fail the same on the unchanged daaf0a5a on this machine (Node 26.7), and `portForward`'s
"bytes pass in both directions" came 572 bytes short once in the full run and passes 5 of 5 alone. The server tests by name:
`nest1.itest.ts` measures only (its MEASURE lines, no assertion on the outcome); an arm is run with
`NEST1_ARMS=line,fix NEST1_REPS=4 NEST1_AT=walls npm run test:file -- src/body/nest1.itest.ts`, a single spawner with
`NEST1_SPAWNERS=one`, the web with fewer spiders with `NEST1_AT=web NEST1_FOES=2`.
