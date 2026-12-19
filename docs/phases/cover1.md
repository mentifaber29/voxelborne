# Round cover1: take_cover does not run back to the danger

Branch `rework/phase-cover1`, base main `f3546ef2`.

The owner's word of 2026-12-14, on the death of cm4gd-03: "yes, take_cover should not run back to the danger."
His standing rule for every flight since 2026-12-07 (22e): a flight
always runs away from the danger, never toward the mobs and never unprotected through the group; where it cannot go on, the
walls, a pillar, or as a last resort the fight with the shield.

## 1. The case

cm4gd-03 (`runs-cm4/snap-a555372c/cm4gd-03/.../run-01.jsonl`, the line `a555372c`, gpt-6-luna, vanilla perception): "Toby
withered away" after 87.5 min at (-16, 77, 53) in the Nether, 8 blaze rods carried. Times are seconds before the death (the
trace's `t` 5248633 ms).

The kit at the reaction's start: a golden helmet, iron chestplate, leggings and boots, a shield in the off hand (131 of 336;
two more carried), an iron sword, **120 cobblestone (held, slot 2), 38 netherrack**, 16 gravel, 16 cooked meals. Health 17.4,
alight.

| t (s) | What happened |
| --- | --- |
| -27 to -18 | `mc.pearlHunt` walks north and then north-west, away from blaze #15040, which stays at (-42.6, 81.3, 73.8): 30.6 from it at -26.4, 42 at -21.3. The bot bridges (cobblestone held, looking north-west and straight down: yaw 134, pitch 90) |
| -17.54 | the blaze's fireball hits it at (-18.3, 79.2, 28.5), "shield down": 20 to 18.4, alight |
| -16.52 | at (-17.9, 79, 27.8): the hit's push carried it 0.8 off the middle of its bridge's newest block, onto that block's corner |
| -16.04 | `take_cover`: "shot at by blaze from 52 blocks" (20c's cover: hit by a blaze, standing). 1 ms later `onto_its_block`: "from -17.93,27.80 onto -19,78,28": the walk back has begun. No spot and no wall in that millisecond |
| -15.55 to -13.56 | on the way south: (-17.9, 79, 29.1), (-15.1, 79, 31.5), (-14.5, 79.8, 35.1); three hurts of the fire |
| -9.98 | `take_cover` ends at its walk's 6 s: "found no cover nearby; went 24 blocks back the way it came". The bot near (-13.5, 78, 51.6): 39.2 from the blaze (36.2 a second later), 13 nearer than where it was shot |
| -9.45 | `sound_turn`: "turning toward wither_skeleton heard 9 blocks away"; known 0.4 s later |
| -8.95 to -8.19 | a meal begun and cut: "wither_skeleton 2.7 blocks away, in reach" |
| -8.16 | `defend` at wither skeleton #15104; its blow at -7.91 (14.4 to 11.9), the Wither |
| -5.61 | a second blaze, #15102 at (4.5, 86, 55.3), 18 off: its fireball, 10.2 to 8.6 |
| -5.00 | `defend` "killed it with 4 hits ... health 6/20"; `fight_close` at the second wither skeleton, its blow at -4.91 |
| -1.30 | `fight_close` "killed it with 4 hits ... health 1/20" |
| -0.58 | `break_off` "health 0.6/20 ... walled in with a roof to heal": the walls' plan, 8 to place |
| 0 | "Toby withered away" (the Wither and the fire) |

What was known of the two wither skeletons. The model's observation at -16.06 lists them among "7 in sight of 91 loaded"
(a line from the eyes, whichever way the bot looks): #15104 at (-7.3, 82, 40.7), 17 off, and #15103 at (0.5, 82, 38.7), 21.6
off, on a fortress bridge beside the way the bot had come (the trail passed 6.8 across from #15104). The body's reading is
stricter (`mobKnown.ts`: in the view, kept 3 s; heard within 3 s with an open line; a hit; in reach). The bot looked north-west
and straight down, the two stood south-east behind it, their last sound was 5 s old, and `sound_turn` at -72 to -67 had found
"nothing seen there". So the reflexes did not know them at -16.04. They knew them at -9.02, a second after the walk had
brought the bot within 9.

## 2. Why no cover, why no wall

**No spot out of the blaze's sight.** take_cover looks at the trail's points within 20 and at the cells 2, 4 and 6 round the
bot, on its level. The bot stood on its own bridge off a slope of netherrack with the blaze 52 off and 2 higher: every one of
them in its sight. The outcome's words say so ("found no cover nearby").

**No wall, with 120 cobblestone in the hand.** `buildCover` was asked and built nothing, within the same millisecond. It sets
its blocks in the cell beside the feet's toward the shooter. The bot stood at (-17.93, 79, 27.80): its position floors to the
cell (-18, 79, 27), and the blaze was south (dz 46 against dx 25), so the wall's cell was (-18, 79, 28). The bot's box (0.6
wide: z 27.50 to 28.10) reached 0.10 into that cell. It was held on the corner of its bridge's block (-19, 78, 28), the only
block under it. A block is never set into the bot's own body (`wayOut.ts` `placeRefusal`, 7i), and the step aside before a
placing (`placeAside.ts`, old2) is only for the feet's own column. So `place` refused the first block at once ("is where the
bot's own body is: a player places no block into itself"), `buildCover` stops at the first block that fails, none was placed,
and it returned nothing. The run's world was not kept (only its seed), so the cells round the stand are not read: this is the
trace's position against the code, and the drill's case `wall` (section 6) shows the same refusal on a test server.

**The walk.** With no spot and no wall, the line's last answer is "in the open a target that moves is harder to hit than one
that stands: back along the trail": to the oldest of the trail's last 40 points that is 6 or more off and beside no deadly
drop. The trail led north-west away from the blaze, so its oldest point lay toward the blaze, and the walk went there for its 6
s. Only a walking shooter (13w: a skeleton, a pillager) had a test of the way back (`wayNearerShooter`); a blaze had none, and
no mob by the trail was read at all.

## 3. What "toward the danger" means here

The danger, as the order names it:

- (a) the shooter the cover is taken from, of any kind;
- (b) the other shooters the cover already reads (`alsoFrom`: 18j's blazes beside, 8v6's);
- (c) the hostile mobs the reflexes know of (`fleeAway.ts` `awayMobsOf`: `mobKnown.ts`'s reading within 24, as every flight
  since 22e2 reads them; not a ghast, the dragon, a neutral mob or a small cube).

"Toward" is read on the trail, from its end back, point by point (`coverBack.ts` `backTowardFrom`):

- toward a shooter: the straight way from where the bot stands to the point comes more than 2 blocks nearer the shooter than
  the bot stands now (across; the closest point of that line). This is 13w's `wayNearerShooter` with a wider slack: 13w's 0.5
  stays where it is, for a walking shooter's spots and way back. Two blocks, because the bot's own spot against its trail's last
  points wobbles by a block and a hit's push adds to it: with 0.5 a trail's first point back would count as toward a blaze that
  the bot is walking away from.
- toward a known mob: 22e2's reading (`towardWhich`): a point nearer one within 8 than the bot is, or within 8 of one that is
  farther off, or level with or past one that is within 8; a mob more than 3 above or below the point bars nothing.

The first point that leads toward a danger cuts the trail: it and every older point are no way back. The walk goes to the
oldest point after it that the line would take (6 or more off, beside no deadly drop or lava, 13w's side test), so "back the
way it came" is kept as far as it keeps from them.

## 4. The change

Two knobs in the new `src/body/coverBack.ts` (`coverBackKnobs`), both on by default; both off is the line `f3546ef2`.

### 4.1 `away` (`COVER1=off` for the line): the walk back never toward the danger

In `coverFrom` (`src/body/reflexes.ts`), only in the branch that walks "back the way it came": no spot out of the shooter's
sight, no wall built, not 8v6's `stay`. When take_cover begins, the search for a spot, the wall's place in the order, every
health threshold, the shield rules, the blaze cage and 13w's rule are as they were.

1. The line's point is chosen as before. With the knob on, the trail's last 40 points are read against the danger
   (`backTowardFrom`, section 3). Where the trail leads toward none of it, or the line's point lies after the cut, nothing
   changes, down to the words.
2. Where the cut takes the line's point: the oldest point after the cut that passes the line's own tests is walked to. The
   outcome's words are the line's ("found no cover nearby; went N blocks back the way it came").
3. No such point, and the shooter walks (13w's kinds): 13w's own flight and words, unchanged ("found no cover on its side;
   ...").
4. No such point otherwise, in the owner's order:
   - **Another way, away from the danger** (`coverLegAway`). The dry cells the bot can walk to within 16 (`reachableCells`,
     from the block it stands on) by cells none of which is toward a danger (`coverBar`: a cell more than 2 nearer a shooter
     than the bot is, or toward a known mob by 22e2's `awayBar`), outside the zones a flight keeps out of (spawners, bastions,
     outposts). Of those the best that is 6 or more across, 3 or more farther from every shooter and every known mob than the
     bot is now, on no magma or campfire, beside no deadly drop or lava (the cover's own `fallsToDeath`, for a ghast its
     burst's floor too) and beside no fire (`fireBeside`): the most gained (up to 12) less a quarter for each step
     (`pickAwayCells`). One leg there on the flight's walking rules (no digging, no block placed) with the barred cells shut
     (`awayMovements`), 6 s at most, the walk back's time. Words: "found no cover nearby; the way back leads toward the blaze:
     went 11 blocks away from it" (or "toward another shooter", "toward wither_skeleton 17 blocks away").
   - **The wall** of carried blocks was asked before any walk, as on the line (n2's order); 4.2 mends the case in which it
     built nothing.
   - **Else no walk.** The reaction ends where the bot stands; the guard's shield is beside whatever runs next, as after 8v6's
     `stay`. Words: "found no cover nearby; the way back leads toward the blaze, and no way leads away: no walk, the shield
     beside" (the last three words only with a shield carried).

The body says what it decided as the event `cover_back`, which the eval's trace now records (`src/eval/runner.ts`): the point
that leads toward what, the way back kept or none, the leg's cell or that there was none.

The ghast: a cover from a ghast reaches this branch only through the triggers that still take one from it (bare in its
sight, at low health with it shooting). There too the way back no longer leads toward it; the leg away is a walk, and with
none the reaction ends at once and the program goes on, which is the owner's "keep moving" (no standing in a reaction).

### 4.2 `wall` (`COVER1_WALL=off` for the line): the wall where the body reaches into its cell

In `buildCover`, before the wall's cell is chosen, not with 8v6's `stay` (nothing but the clicks there) and only on the
ground: the cell the bot stands on is read as the walk reads it (`nav.ts` `supportingCell`: the block under its box nearest
its middle). When that is in another column than the one its position floors to (it stands over a block's edge), or its box
reaches into the column of the cell the wall would go into (`wallInBody`), it first steps to the middle of the block it stands
on, at a sneak, so that no step leaves the block (`caveFlight.ts` `toNookMiddle`, 20a4's: 1.2 s at most), and the wall is
built from there. The body says so in `cover_back`. The outcome's words are the line's ("built 2 blocks of cover; out of its
sight").

### 4.3 What the model reads

Only take_cover's own outcome where a new branch is taken: the two new sentences of 4.1. No prompt line, no API reference
line, no error text and no observation line changed; the request snapshots are untouched.

### 4.4 Files

- `src/body/coverBack.ts` (new): the header with the case and the rule, the knobs, the constants and the pure decisions
  (`wayNearer`, `backTowardFrom`, `coverBar`, `gainFrom`, `pickAwayCells`, `towardWords`, `wallInBody`).
- `src/body/reflexes.ts`: `coverFrom`'s walk back (the cut, the shorter way, the leg, the end with no walk), the new
  `coverLegAway`, `buildCover`'s step to the middle.
- `src/eval/runner.ts`: the event `cover_back` into the trace.
- `src/body/testing/arena.ts`: `ARENA_EVENTS=cover_back` prints the bot's events of those names in any server test (to see in
  a neighbour's log whether a new branch was taken there).
- `src/body/coverBack.test.ts`, `src/body/cover1.itest.ts` (new); `AGENTS.md` (section 6's table).

## 5. Unit tests

`src/body/coverBack.test.ts`, 10 tests, all green (`npx tsx --test src/body/coverBack.test.ts`):

- cm4gd-03's trail and blaze: the line's point is 13 nearer the blaze; the way back is cut at its first point 6 off, and no
  way back is left.
- The same trail without the blaze and with the run's two wither skeletons as known mobs: cut where the trail passes within
  8 of the nearer one; a shorter way back is left that keeps 7.4 or more from both.
- A way back away from the shooter is kept whole; one across its line too, and a second shooter (`alsoFrom`) on that side
  refuses it ("another shooter").
- The slack: 1.5 nearer is no way toward it, 3 nearer is; 13w's 0.5 reads the same function.
- A trail that first leads away and then toward: cut at the turn, the way back kept to the turn.
- A mob 8 higher bars nothing; a known mob 4 off on the trail is not walked past.
- `coverBar`: the bot's own cell never shut; cells nearer the blaze and by the wither skeleton shut; away and across open.
- `pickAwayCells`: the most gained soonest; none under 6 across, under the gain or on a bad floor; none between two dangers.
- `wallInBody`: the run's stand (0.10 across the border) is in the wall's cell; the cell's middle and 0.2 off it are not.

## 6. The server test: the line against the fix

`src/body/cover1.itest.ts`, run as `COVER1_REPS=5 npm run test:file -- --keep src/body/cover1.itest.ts` (26 min, on a test
server; 45 reps, 45 green). The drill is not the run's place (its world is not kept) but its shape, on a stone floor in the sky
of the overworld:

- The bot in the run's kind of kit (full iron, an iron sword, a shield in the off hand, an iron pickaxe, 16 cooked beef; 32
  cobblestone only in the case `wall`), vanilla perception, the reflexes on. It walks 22 blocks by `mc.goTo` (the trail), then
  stands in the model's rhythm of programs (`mc.wait` 6 s, 4 s between).
- A blaze without AI 46 from the walk's end and 2 above it, in the direction the bot came from (or across, case `mob`). The
  drill fires its fireballs for it (blaze-owned small fireballs, as blazeRim29a's: three 0.3 s apart every 8 s, the first 2 s
  after the walk; none while the bot is more than a blaze's 48 blocks off).
- The cases (`COVER1_CASE`): `open` the run's: two armed wither skeletons with their AI beside the trail, 19 and 22 back
  (out of their 16 blocks at the start, not known to the reflexes); `end` the same in a corridor 3 wide that ends 3 behind the
  bot, no floor beside it (no way but back); `mob` the blaze across the trail, a husk without AI by the trail 18 back, known
  (heard with an open line every 1.5 s); `wall` as `open` with 32 cobblestone and the bot 0.3 across its cell's border toward
  the blaze, as the run's stand (set there by the harness, knockback resistance for the rep so that the first hit leaves it
  there).
- The arms (`COVER1_ARMS`): `line` both knobs off, `fix` both on; in `wall` also `away` (the walk rule on, the wall's off).
- A rep is 26 s from the walk's end. 5 reps an arm.

One MEASURE line a rep. The first take_cover of each rep:

| Case | Arm | Its outcome (5 of 5 the same) | Took | From the blaze: start, end | From the trail's mob: start, end |
| --- | --- | --- | --- | --- | --- |
| open | line | "found no cover nearby; went 21 (23) blocks back the way it came" | 5.3 to 6.0 s | 46.4, **25.0** to 25.2 | 19, **1.1** to 4.4 |
| open | fix | "... the way back leads toward the blaze: went 11 (12) blocks away from it" | 2.2 s | 46.3, **57.0** to 58.9 | 19, 29.9 to 32.0 |
| end | line | "... went 21 (23) blocks back the way it came" | 5.0 to 5.2 s | 46.2, **25.0** to 25.2 | 19, 3.1 to 6.7 |
| end | fix | "... the way back leads toward the blaze, and no way leads away: no walk, the shield beside" | 1 ms | 46.3, 46.0 to 47.8 | 19, 19.1 to 22.8 |
| mob | line | "... went 21 blocks back the way it came" | 4.1 to 4.7 s | 46.5, 50.5 | 18, **4.1** to 4.2 |
| mob | fix | "... went 10 blocks back the way it came" (the shorter way) | 2.0 to 2.8 s | 46.3, 47.1 | 18, **8.5** to 8.6 |
| wall | line | "... went 21 blocks back the way it came" (32 cobblestone carried, no wall) | 4.3 to 4.6 s | 45.7, **25.0** | 19, 1.4 to 4.5 |
| wall | away | "... the way back leads toward the blaze: went 11 blocks away from it" | 2.2 s | 45.7, 57.0 | 19, 28.7 to 33.0 |
| wall | fix | "built 2 blocks of cover; out of its sight" | 0.9 to 1.0 s | 45.7, 46.0 | 19, 14.3 to 19.2 |

The whole 26 s of each rep (sums over the 5 reps; the lowest health as the median and the worst rep):

| Case | Arm | take_covers | Fireball hits | Wither skeleton blows | Lowest health: median, worst | Nearest a trail mob came | Died |
| --- | --- | --- | --- | --- | --- | --- | --- |
| open | line | 14 | 21 | **17** | 8.1, **1.5** | 0.1 to 0.5 | 0 |
| open | fix | 8 | 10 | **0** | 17.7, 17.7 | 18.9 | 0 |
| end | line | 14 | 18 | **14** | 8.9, **3.7** | 0.1 to 0.6 | 0 |
| end | fix | 27 | 16 | 2 | 17.4, 16.9 | 0.3, 0.5 in two reps; 18.9 in three | 0 |
| mob | line | 5 | 7 | (a husk without AI) | 18.4, 17.7 | 3.0 to 4.0 | 0 |
| mob | fix | 20 | 13 | | 17.7, 17.2 | 8.5 | 0 |
| wall | line | 10 | 16 | **9** | 11.2, **4.0** | 0.0 to 0.8 | 0 |
| wall | away | 10 | 9 | 0 | 17.7, 17.7 | 18.8 | 0 |
| wall | fix | 5 | 9 | 0 | 17.7, 17.7 | 3.9 in one rep, 14.1 and more in four | 0 |

What the reps show:

- **The line reproduces the run** in all three cases with the blaze behind the trail: no cover, a walk of 21 to 23 blocks back,
  21 nearer the blaze, onto the two wither skeletons (within a block of the bot in every one of the 15 reps), 40 blows of
  theirs in 15 reps, `defend` and `fight_close` at them, the health down to 1.5, 3.7 and 4.0 in the worst reps within 26 s. No
  rep died in its 26 s (the run's death came 10 s after the walk at health 14 with a second blaze; the drill's bot starts at
  20).
- **The fix on open ground** (`open`, and `wall`'s arm `away`): in 10 of 10 reps a leg of 11 or 12 blocks away from the blaze,
  never nearer it than where it was hit, the wither skeletons never within their 16 blocks: no blow of theirs, half the
  fireball hits (the leg carries the bot out of the drill's 48 blocks; a real blaze may follow).
- **The fix with no way but back** (`end`): no walk in 5 of 5; the reaction ends in a millisecond and begins again at the next
  hit (27 starts in 5 reps, 4 to 6 a rep), the shield beside. The fireball hits are the line's (16 against 18), their pushes
  move the bot up to 3 blocks on, to the corridor's end. In two of the five reps one of the wither skeletons (their AI on; they
  wander) came upon the standing bot and struck once (`defend`, the lowest health 16.9 and 18): 2 blows against the line's 14.
- **The fix with a known mob by the trail** (`mob`): the way back is cut 10 short of the line's and ends 8.5 from the husk in
  5 of 5 (the line: 4.1, in 5 of 5). Hit again there, the bot walks "back" between the two ends of the kept piece (6 blocks a
  time, across the blaze's line), 20 take_covers in 5 reps against the line's 5, and takes more fireballs than the line's bot
  (13 against 7), which stood out of the drill's shots beside the husk. Twice a later take_cover there took the new branch
  ("went 12 blocks away from it").
- **The wall** (`wall`): on the line no block is set in 5 of 5 first take_covers with 32 cobblestone carried, the run's refusal
  (3 of the 5 reps built it at a later take_cover, after the walk, from a stand inside a cell). On the fix the body steps to
  its block's middle (0.30 off it, then 0.00 to 0.08) and the wall stands within a second in 5 of 5, out of the blaze's sight
  where it was hit; one take_cover a rep, the fireball hits of the first salvo only.

Single trial reps before the count (not counted, `logs/trial1..6.log` of the round's scratch): the same outcomes; one earlier
design of `end` with a floor beside the corridor is the open point of section 9 (a cover spot whose walk leads toward the
shooter).

## 7. Neighbours

On the fix (both knobs at their default, on), one job at a time after the coordinator's gate, on the round's test server (slot
2), 2026-12-14, 72 minutes in all. Every job ran with `ARENA_EVENTS=cover_back`, so each log says whether a new branch was taken
("`cover_back`" below: the count of the round's events in the whole job). Where a drill has no assert, the count is what it
measured.

| Drill | What ran | Result | `cover_back` |
| --- | --- | --- | --- |
| 20c `farBlaze20c` (far, the fix arm, 3 reps) | a blaze 23 off with its AI at the bot on a fortress bridge | alive 3 of 3; take_cover 4 times: "built 2 blocks of cover; out of its sight" 3, "found no cover nearby" once (20c2's open point 6: behind its own wall, no trail point back) | 0 |
| 13w `pillagerDune13w` (cover, 4 reps) | a bare bot at health 6 and a pillager; the way back past it | 3 of 4 dead; with both knobs off 3 of 4 dead too (4 reps): the same on the line. 13w's words kept ("found no cover on its side; ran 25 blocks to dry open ground") | 0 (and 0) |
| 13w `pillagerDune13w` (walk, 3 reps) | the run's 60 s | alive 3 of 3 | 0 |
| 8v4/8v6 `besideBlaze8v4` (wait and cover, arm fix6, 2 reps each) | a skeleton out of reach and a blaze 5 off; 8v6's `stay` | alive 4 of 4; 20 take_covers | 0 |
| 18j `blazeRest18j` (fix, 3 reps) | the rest after the flight in the blazes' sight | alive 3 of 3 (the lowest health 8.8 in each: the start's 9) | 0 |
| 7n `coverEdge7n` (fireball, ghast; 2 reps each) | a ghast's burst through a floor over the lava sea | 4 of 4 green | 0 |
| 11i `coverBack11i` (climb, top; 2 reps each) | the way back inside a water column | 4 of 4 green | 0 |
| 10v `knockEdge10v` (all seven cases, 2 reps each) | a skeleton's and a zombie's push at a ridge and on a bridge | 14 of 14 green | 0 |
| 18d `skeletonNoWay18d` (pillar, gap) | a skeleton out of reach | alive 2 of 2 (no take_cover began) | 0 |
| 20c4 `shotSight20c4` (walk, front; the fix arm, 2 reps each) | shots heard and seen in the vanilla profile | alive 4 of 4 (no take_cover began) | 0 |
| 9z `skeletonReach9z` (all six cases) | a skeleton across a gap from the bot's own bridge | 6 of 6 green; "found no cover nearby; went N blocks back the way it came" among its endings (the way back leads away from it: the line's walk and words) | 0 |
| 29a `blazeRim29a` (blaze, the run's way in the trail, the fix arm, 3 reps, asserted) | a blaze 43 off at the bot on a tower's top over the lava sea; take_cover's way back down the spine | 3 of 3 green (no fall): "its push would carry the bot over a deadly edge: 7 back the way it came ..." as on the line | 1 (see below) |
| 29a `blazeRim29a` (shots, the same) | the drill's whole volleys | **3 of 3 into the lava; with both knobs off 2 of 3**: 29a's own open point 1 (the volley's third fireball hits 0.6 s after the first, during 10v's step off the edge; every arm died of it in 29a's record). No `cover_back` in any of the six reps: nothing of this round acted | 0 (and 0) |

No drill's result differs from the line's, and outside the round's own drill a new branch was taken once:

- **29a, blaze, rep 3**: `cover_back` "the wall's cell (-49, 51, -35) held the bot's own body: onto the middle of (-48, 51, -35)
  first, 0.04 off it, then 0.04". The bot stood on soul sand, where the cell it stands on is one higher than its position
  floors to, and the first version of the wall's rule read that as "over its block's edge". A step of nothing, but not meant.
  Mended (the rule compares the column only) and run again: 29a blaze 3 reps, and the round's `wall` case 3 reps on the fix
  (below).

After that mend:

| Drill | Result | `cover_back` |
| --- | --- | --- |
| cover1 `wall`, the fix arm, 3 reps | 3 of 3 "built 2 blocks of cover; out of its sight" in 0.9 to 1.0 s, as in the count of section 6 | 3 (the step to the middle, each rep) |
| 29a `blazeRim29a` (blaze, the trail, the fix arm, 3 reps) | 3 of 3 no fall, alive; the way back and the wall as before ("7 back the way it came, to (-47, 51, -34); built 2 blocks of cover, still in its sight") | 0 |

The walk rule's own branches (a shorter way back, a leg away, no walk) were taken in no neighbour: where their take_cover walks
back, the way leads away from its shooter (9z, 29a) or 13w's rule has the case (13w). The round's drill is their only server
test.

## 8. Other traces: how often the walk back went toward its shooter

The traces read for a take_cover that ended "found no cover nearby; went N blocks back the way it came" (the
wins' archive and cm4's runs in `wins-cm4` and `runs-cm4/snap-a555372c`: 70 trace files; the scan reads each
reaction's start and end, the shooter's place from the hurt that named it, and the bot's place from the nearest state or hurt
record). 11 such endings in 6 runs:

| Run | The run's end | Minute | Shooter | From it at the start | At the walk's end | Walked | |
| --- | --- | --- | --- | --- | --- | --- | --- |
| cm4gd-03 | dead 10 s after the walk | 87.2 | blaze | 52.0 | 39.2 | 24 | **nearer** |
| z25b | win | 101.7 | blaze | 26.4 | 16.3 | 13 | **nearer** |
| z25b | win | 101.9 | blaze | 20.4 | 6.5 | 17 | **nearer** |
| z30e | win | 114.1 | blaze | 29.5 | 24.0 | 25 | **nearer** |
| cm4ge-02 | timeout | 113.8 | blaze | 7.7 | 8.0 | 1 | the same |
| cm4ge-02 | timeout | 114.0 | blaze | 8.0 | 8.0 | 0 | the same |
| cm4b-02 | timeout | 104.5 | blaze | 4.8 | 8.5 | 5 | farther |
| cm4e-02 | (no end in the trace) | 113.2 | blaze | 17.2 | 18.7 | 21 | farther |
| cm4gc-02 | | 92.8 | blaze (a salvo) | not in the trace | | 20 | unknown |
| cm4ge-02 (2) | timeout | 114.1, 114.2 | blaze (a salvo) | not in the trace | | 0, 0 | unknown |

Distances are across (x and z), from the shooter's place at the hurt that named it; "nearer" is by more than 1.5.

Of the 8 walks whose shooter's place the trace has, **4 ended nearer the shooter** (by 5.5 to 13.9 blocks), 2 at the same
distance (walks of 0 and 1 block) and 2 farther. One of the four was followed by a death 10 s later (cm4gd-03); the three
others are in runs that killed the dragon. An earlier, wider scan (the coordinator's snapshots of older series too) had three
more such endings: z23d (farther), z20g-s8 and z27d (the shooter's place not in the trace).

**The wins.** Two of the archive's wins have a way back that would now go elsewhere: **z25b** (two walks, 10.1 and 13.9 nearer
its blaze, the second ended 6.5 from it) and **z30e** (one walk, 5.5 nearer). There the bot now walks a leg away from the
blaze, or a shorter way back, or stays; nothing else of those runs is touched (no other win has such an ending). What each of
the three would have done is not replayed: the traces have no world.

The 13w branch ("found no cover on its side; ...") and every ending with a spot or a wall are not counted here: they are
unchanged.

## 9. Open points

- **The order of the wall and the way away.** The brief's order for a way back that leads toward the danger is: another way
  away, then the wall, then staying. The code keeps the line's place for the wall: `buildCover` is asked before any walk
  (n2), so with blocks carried the wall comes first and the leg away only where no wall could be built. Kept so because the
  wall ends the shooter's sight where the bot stands and the leg leaves the bot in it, and because a wall-first take_cover is
  what every run with blocks has had since n2. In the drill the two orders end alike (`wall`: the arm `away` walks 11 away and
  builds its wall at the next take_cover, the arm `fix` builds at once; 9 fireball hits in 5 reps each, no blow). Turning the
  order round for this one case is a small change if the owner wants it literally.
- **The mobs by the way back count only when the reflexes know them** (`mobKnown.ts`). In cm4gd-03 the two wither skeletons
  were in the model's observation (a line from the eyes) and not known to the body (behind its back, last heard 5 s before):
  the mob rule alone would not have cut that walk. The shooter rule did the work there (the way back led toward the blaze from
  its first point), and the leg away would have gone north-west, away from all three. A way back that leads toward no shooter
  and onto a mob the body does not know is walked as before. Reading the model's wider list here would be a change of what the
  reflexes react to (the owner's rule: reflexes only on what is seen), so it was left.
- **"No walk" ends at once, and take_cover begins again.** With no way away the reaction ends within a millisecond; the trigger
  still holds, so it begins again up to three times in 10 s and then once for each new hit (5j's hand-back rule,
  `handBack.ts`). In the drill's corridor that was 4 to 6 short take_covers in 26 s. Each cuts a running program once, as
  before; the model reads the new words each time. rloop1's hold does not come in (it needs 5 starts in 90 s with no hurt
  between; here each later start follows a hit). Whether the model does something useful with "no way leads away" is not seen:
  no model was asked.
- **Hit again, a shortened way back shuttles.** The trail takes in the walk back itself, so the next take_cover's "way back"
  is the piece just walked, and the bot goes to and fro between the kept piece's two ends (the drill's `mob`: 6 blocks a
  time, 20 take_covers in 5 reps against the line's 5, 13 fireball hits against 7). The line does the same in kind where it is
  hit again after a walk back (the drill's `open` and `end` lines: 14 take_covers in 5 reps each); the cut only makes the piece
  shorter. Never toward the danger, but no gain against a shooter that goes on shooting either. Not changed: a rule for the
  second walk would be a new one.
- **A cover spot whose walk leads toward the shooter is unchanged.** The order kept the spot search as it is. The drill's first
  corridor (trial 3) showed it: a cell behind the corridor's wall was out of the blaze's sight, the way to it led 21 blocks
  toward the blaze out of the corridor's mouth, and both arms walked it ("still in its sight"). The drill's floor beside the
  corridor was taken away for that reason. 13w tests the way to a spot for a walking shooter only (`wayNearerShooter`); a blaze
  has no such test. A question for the owner: should a spot's way be held to the same rule.
- **The wall in the run's own place is not proven.** The step to the block's middle takes the body out of the wall's cell: from
  the middle of (-19, 79, 28) the wall's cell is (-19, 79, 29), and a block there needs a face to click at (the block under
  it, or one beside it). On the tip of the bot's own bridge that may all have been air: the world is not kept. Then
  `buildCover` still builds nothing and the new walk rule decides (a leg away over the cells it can walk to, or no walk). The
  drill's wall stands on a floor.
- **`inSightOf` and a shaped block in the eyes' own cell.** A first design of the wall case held the bot at the border with an
  iron bar in its cell; take_cover then ended "out of its sight 0 blocks from where it was hit" while fireballs hit it: the
  ray from the shooter stops at the bar's cell. Not this round's; seen, not changed.
- **A ghast as the shooter** (bare in its sight, or at low health with it shooting): no walk toward it; a leg away, or the
  reaction ends at once and the program has the body. That reads as the owner's "keep moving", but no drill of this round has
  a ghast in this branch (7n's cover from a ghast ends at a spot or off the edge first).
- **The leg away is one leg of 6 s**, to a cell within 16 that the search reaches by walking (no digging, no bridge, no
  pillar). On a bridge over a void it finds the bridge's own cells only; beside a deadly drop none (`fallsToDeath`). Then: no
  walk.
- **With no trail point at all** (a start after a jump of the trail, a respawn) the line's bare "found no cover nearby" is
  unchanged: no leg away is tried there (nothing led toward the danger).
- **The drill's blaze** has no AI (it never follows; the drill's fireballs come only within a blaze's 48 blocks), the wall
  case's stand is made by the harness (a tp 0.3 toward the blaze with knockback resistance for the rep), and the trail's mobs
  are placed where the run had them relative to the trail, on a flat floor. No model, no Nether, no fortress.

## 10. Checks and state

- `npm run typecheck` (`tsc --noEmit`): clean.
- The round's unit tests (`src/body/coverBack.test.ts`): 10 of 10.
- The whole unit suite once, at the end, at concurrency 1 (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`), on
  Windows beside the owner's runs: 5980 tests, 5973 green, 5 skipped, 2 red in 32.8 min. The two reds are the known ones of
  Windows, both in `src/brain/town/managers.test.ts` ("the site managers are started once ...", "a manager whose process ends
  badly ..."); nothing of the body is red.
- The server tests: sections 6 and 7. No eval run: the change is in the body's reflexes, and what the model reads changes only
  in take_cover's two new outcome sentences (4.3). What the model does with them is not seen.
- Test servers: the round's jobs made the test servers of slots 5 and 2 (ports 25805/25905 and 25802/25902) and left both up
  with `--keep`; no job of the round holds them now. Nothing else was touched.
- Scratch of the round, not committed: `%TEMP%\cover1` (the trial and measure logs, the neighbours' logs under `logs\nb`, the
  scan and sum scripts, the copy of cm4gd-03's trace).

Commits on `rework/phase-cover1` (from `f3546ef2`): `5a056368` (the change, its unit tests and the drill) and this record.
Not merged, not pushed.

## The coordinator's review (2026-12-14)

**Merged** into main with `--no-ff` (f6491369), beside cell1, rloop1, settle1, dive1 and endbow1. The merge had no
conflict.

- **The owner's word is built as he said.** The way back along the trail is kept only up to the first point toward the
  shooter, another shooter or a known hostile mob. Then one leg away, or no walk.
  - The knob is `COVER1=off`.
  - The model reads only the two new outcome sentences.
- **The second fix belongs to the same death.** The run's wall was refused because the body reached 0.10 into the wall's
  cell (reproduced: 5 of 5 line reps built nothing). Stepping to the block's middle first is narrow and has its own knob
  (`COVER1_WALL=off`).
- **The round found and fixed its own mistake.** On soul sand the wall rule took a step of nothing. Its neighbour drill
  showed it, the rule now compares the column only, and the drill ran again.
- **Open points left as they are, for the owner:**
  - a cover spot whose walk leads toward the shooter;
  - take_cover beginning again after "no walk";
  - the shuttle of a shortened way back.
- **Checks by the coordinator on the merged main** (cell1, rloop1, settle1, dive1, endbow1 and cover1 together):
  - `npm run typecheck` is clean.
  - The unit files of coverBack, fleeAway, settle1, cell1, dive1, endbow1, reactionLock and guide: 86 of 86 pass.
  - On a new test server (removed afterwards), 5 of 5 tests pass:

    | Drill | Result |
    | --- | --- |
    | `cover1.itest.ts` open, fix arm, 2 reps | "the way back leads toward the blaze: went 11 blocks away from it", both reps |
    | `cover1.itest.ts` wall, fix arm, 2 reps | "built 2 blocks of cover; out of its sight" in 1.1 s, both reps |
    | `cell1.itest.ts` cell, fix arm, 1 rep | the zombie in the cell struck at 1.1 s and 1.8 s; alive, lowest health 7.5 |

- **The round's test servers** (slots 2 and 5, left up with `--keep`) were removed by the coordinator.
