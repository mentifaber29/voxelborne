# Round hog1: a hoglin that cannot strike the bot is struck from where the bot stands

On main at `460f0423` (head2), in the main checkout. The owner's word of 2026-12-14 (translated): "start the fix round for the
hoglin loop, where it is looked at exactly what happened and why he never got out of it." The case is run 55 of the cloud batch
tobycm5 (`vb-tobycm5-55-toby`, `z1-complete-minecraft`, the code `a555372c`, Toby, vanilla perception). The evidence was read
first: the run's trace and its ServerReplay recording (`runs/cloud/tobycm5-55/`, not committed). The test servers were made by
`npm run test:file` for each run and removed afterwards; the logs stay in the session's scratchpad and are not committed.

In short:

- **The case**: at 174.7 min the bot stood on the top of the pearl hunt's own look-out pillar, one block wide, and a hoglin
  came onto a cliff's ledge at the same level with three blocks of air between them. The hoglin stood at its ledge's end, its
  middle 3.1 off the bot's, until the run's end at 180.0 min (its three hours): it never struck and the bot never struck it.
  The body was held by `off_the_rim` once and by `defend` 27 times in those 5.4 minutes; the model's 12 programs there had the
  body for 53 to 135 ms each. It gave up at 180.0 min, 13 seconds before the run's time limit (10,800 s), with 9 blaze rods and
  no pearl.
- **Not 33 minutes**: the first report counted from the first `defend` at a hoglin, 146.8 min. The defends and `off_the_rim`s
  from 146.8 to 172.0 were meetings with five other hoglins on the way, three of them killed (7, 1 and 7 hits), the longest
  some 70 seconds; the hunt walked on after each. Between them the pearl hunt searched for a warped forest
  twice for its whole 8 minutes without finding one. The loop is the last 5.4 minutes.
- **The cause**: 13d's rule holds the sword at a deadly edge for a hoglin's blow (`rimFence.ts holdForTheBlow`: the sword only
  in the window after its swing, never by the quiet rule), because a hoglin's blows come every 2.2 s and a swing between them
  lowers the shield just before the next. It asked only whether the hoglin's blow from where it stands would carry the bot over
  the edge, which from a pillar's top is always so. It did not ask whether the hoglin can strike at all. This one could not:
  out of its reach, no floor to come nearer on. So the sword waited for a blow that never came, and nothing else of the rim's
  rules had anything to do on a pillar's top (no stand clear of the push, no block to fence with, no way back but the pillar).
  `defend` begins for any hostile within 3.5 and gap1's hand-over begins it again at once, so the body never came free.
- **The change**: `hoglinGap.ts`. The hold stands back for a hoglin (zoglin) that is out of its reach of the bot and has no
  floor to strike from: then 6k's quiet rule strikes (the sword at one that has not swung for 1.5 s in reach, the shield up
  between the strokes), as it does for every other mob that cannot reach the bot. Knob `hoglinGapKnobs.strike` (`HOG1=off`).
- **Measured** on the run's place, laid from its recording (`hog1.itest.ts`): see "Tests".

## What happened, from the trace and the recording

Times are the trace's in minutes since the run's start; the recording's piece `2026-12-14--<time>.mcpr` begins at
the trace's 150.0 min.

| When (min) | What | Source |
| --- | --- | --- |
| 146.76 to 146.97 | `defend` at a hoglin 2.3 off at (-392, 36, 411): two blows on the raised shield, the rim guard fenced the push twice, "killed it with 7 hits". The hunt goes on. | trace |
| 149.35 to 149.68 | `off_the_rim` then `defend` at a second hoglin at (-438, 44, 465): "killed it with 1 hits" after 6. | trace |
| 149.68 to 157.57 | `mc.pearlHunt`: "no warped forest in sight or seen: the search outward", 473 s, "stopped: time; pearls 0 of 12". | trace |
| 160.81 to 160.96 | `defend` at a third hoglin at (-674, 54, 703): two blows (20 to 16.4), "killed it with 7 hits". | trace |
| 161.84 | `defend` at a fourth, 3.2 off: "it went out of reach after 2 hits" in 3 s. The hunt goes on. | trace |
| 161.90 to 169.79 | `mc.pearlHunt` again: 473 s, none found. | trace |
| 170.86 to 172.04 | A fifth hoglin (#25499) at (-915, 74, 823): `defend` "it still lives after 5 hits" (20 s), two `off_the_rim`s with a clutch drop of 4 between them, "it went out of reach after 1 hits", "after 0 hits". The hunt goes on at 172.07. | trace |
| 174.57 | The search's walk ends at (-917, 44, 736), a shelf at y 45 beside the lava sea. | trace, `fortress_search` |
| 174.57 to 174.66 | The search puts up its look-out pillar: five netherrack (607 to 602 carried) at (-918, 46..50, 735). The bot on its top at y 51. | trace `state`; recording |
| 174.66 | `off_the_rim` cuts the hunt: "hoglin 7.8 blocks away coming at the bot, its blow's push (6 across) over a deadly edge from where the bot stands". The hoglin (#25857) at (-924.1, 50, 739.1), on the cliff's foot south-west. | trace |
| 174.66 to 174.92 | off_the_rim: "no fence (no 4 blocks beside it stop the push)", "no stand within 3 where it is not", "the way back to (-912, 44, 747) did not get there", "the shield toward it, held up as it came: it still lives after 0 hits". | trace |
| 174.92 | `hand_over`: "off_the_rim ended with hoglin near". `defend` begins: "hoglin 3.1 blocks away". | trace |
| 174.92 to 180.02 | The hoglin at (-920.8, 51, 736), from 178.4 at (-920.9, 51, 736.2). 27 `defend`s: 13 end at their own 20 s with "hoglin at hand, its blow's push over a deadly edge: no stand within 2 where it is not; it still lives after 0 hits", 13 are stopped after 0.4 to 13.8 s with "it held up the next program", one is cut by the run's end. Health 20 throughout, no `hurt`. | trace |
| 175.02 to 179.80 | The model's 12 programs: `mc.pearlHunt` (2), `mc.attack` at the hoglin, `mc.goTo` east (3), `mc.pillar(5)` (2), `mc.equip` of something else into the off hand (2), `mc.place` of a block between them (2). 10 interrupted after 60 to 135 ms by "reflex defend: hoglin 3.1 blocks away"; the two `mc.equip` ran (one failed: no iron pickaxe; the other put netherrack into the off hand, and the shield reflex put the shield back). Nine `observe` calls between them. | trace |
| 180.02 | `finish(success: false)`: "Progress became impossible at a persistent hoglin-defense reflex on a cliff edge: it could neither safely attack nor release control for movement". 22 model calls in the loop. | trace |

The ground there (the recording at 1500 s of its piece; x from west to east at z 735 and 736, `#` a block, `.` air):

```text
           -925 -924 -923 -922 -921 -920 -919 -918 -917 -916
y 52..54     #    #    #    .    .    .    .    .    .    .      the cliff
y 51         #    #    #   [H]   .    .    .   [B]   .    .      H: the hoglin on (-922, 50, 736), its middle at x -920.8
y 50         #    #    #    #    .    .    .    #    .    .      the ledge's end (z 736) | the pillar's top block (z 735)
y 46..49     #    #    #    #    .    .    .    #    .    .      the pillar
y 45         #    #    #    #    #    #    #    #    .    .      the shelf (z 735: to x -918)
y 32..44                                             .    .      open
y 31                                                 L    L      the lava sea
```

- **Where the bot stood**: on its own pillar's top, one block, 5 over the shelf to the west and 20 over the lava sea to the
  east. Not a cliff's edge it had walked to: the pearl hunt's search builds such a pillar to look round, and the hoglin came
  while it stood on it.
- **How many hoglins**: one in the loop (#25857). A piglin walked about 22 off on the cliff's top and was neutral (the golden
  helmet). The four hoglins before were elsewhere and earlier.
- **What the hoglin did**: it walked to the end of its ledge and stood. Its box (1.4 wide) hung 0.2 over the ledge's end; from
  its middle to the bot's it was 3.1 on x. A hoglin strikes within 1.83 a side (`rimFence.ts HOGLIN_REACH`, read from the
  game's attack box in 13d). It did not swing once: no `hurt` in the trace, health 20 in every sample.
- **What the bot could reach**: the eyes were about 2.4 from the hoglin's box, within a player's 3. Every `defend` there ran
  its 20 s without "it went out of reach" (that end comes after 2 s out of reach): the sword had it in reach all the time.

## Why it did not come free

Each module did what it was written to do; together they held.

1. **`off_the_rim`** (`rimCharge.ts`, 11d) answers a hoglin coming at the bot where its blow's push (6 across) carries the bot
   over a deadly edge. From a pillar's top every push does. It looks for a stand within 3 clear of the push (none: the top is
   one block), a fence (`rimFence.ts`, 11p: none, "no 4 blocks beside it stop the push"; the top has no block beside it to
   click), the way back along the trail (none on foot: the trail's point is the shelf under the pillar), and then braces with
   the shield toward the hoglin.
2. **`defend`** (`reflexes.ts defendFight`) begins for a hostile within 3.5. Its step out of the push (`edge.ts`, 10z) finds
   "no stand within 2 where it is not". Its fight with the shield (`shield.ts fightMeleeWithShield`) strikes in two windows:
   within 0.7 s after the mob's swing, or by 6k's quiet rule when the mob has not swung for 1.5 s. The second window is closed
   by `holdForBlow` while **13d's hold** (`rimFence.ts holdForTheBlow`) says so: a hoglin whose open blow from where it stands
   carries the bot over a deadly edge. The first window never opened: the hoglin never swung. So the fight held the shield up
   for its 20 s and ended "it still lives after 0 hits".
3. **gap1's hand-over** (`handOver.ts`): a reaction that ends with a hostile that strikes within 5 hands over to the reflexes'
   tick at once, and the tick began `defend` again (3.1 is within 3.5).
4. **The model's programs** wait for a reaction to let go, at most 20 s (`body.ts SETTLE_LIMIT_MS`), then the reaction is
   stopped ("it held up the next program") and the program starts. The hand-over's tick then read the hoglin at 3.1 and
   `defend` cut the program 60 to 135 ms in. A program's `mc.pillar(5)` got one jump (the observation after it: y 51.4, "in
   the air"); `mc.goTo`, `mc.attack` and `mc.place` got nothing.
5. **Nothing counts a defend that repeats**: stuck1's watch of the body's loops (`reactionLoop.ts`) holds chores only, and an
   eval run's stuck check only writes to the trace.

Neither side could end it: the reflex would not strike and would not let go, and the hoglin would not leave a target it saw.

## What a player does there

A player on a pillar with a hoglin that stands across a gap and cannot get at them hits it from where they stand, or ignores
it. The body's own rules say the first already: 6k's quiet rule was written for "one that cannot reach the bot: the sword then
too" (`shield.ts`, an enderman that stood out of reach through 30 s of a raised shield). 13d took that rule away for a hoglin
at a deadly edge for a reason that does not hold here: its next blow comes 2.2 s after the last, and a quiet swing lowers the
shield just before it. A hoglin with no blow to come has no next blow.

The other ways were weighed and not taken:

- **Let go of it** (no `defend` at a hoglin that cannot come): the hunt's walk would go on with a live hoglin 3 blocks off,
  and the first block the walk puts toward the cliff is a floor for it.
- **A count of defends that repeat**: a general mechanism, and what it would do at its limit is the same question again.
- **Down the pillar, or higher up it**: the hoglin stands where it stood, and the shelf under the pillar is its ground too.

## The change

`src/body/hoglinGap.ts` (new, pure) and four lines in `rimFence.ts holdForTheBlow`:

- `standForIt(blockAt, feet, reach)`: a floor a hoglin could strike a body at `feet` from. A block (or water) whose top its
  feet would be on at the three levels its blow reaches from (one under the body's feet, at them, one over), the cell over it
  no block, and near enough that the hoglin's middle, up to half its box (0.7) past the floor's edge, comes within its reach
  (1.83) of the body's on x and on z: the block's edge within 2.52. The block under the body's own feet does not count (it
  gets there only over another floor, or it is there and in reach already). A cell of the look that is not loaded: "unknown".
- `noBlowToCome(...)`: the hoglin is out of its reach where it stands (`inHoglinReach`) and `standForIt` finds none, with all
  of the look loaded.
- `holdForTheBlow`: for a hoglin or zoglin whose blow would carry the bot over, no hold when `noBlowToCome`; the trace says
  so (`rim_fence`: "... out of its reach of the bot, no floor for it to strike from: the sword not held for its blow (the
  quiet rule)", at most every 10 s).

What does not change: where 13d's hold was written for (z11r-s2's rim one wide: the hoglin stands on the bot's own floor, a
floor within its reach, held as before); the stand, the fence, the step back in, the pair's wait, `off_the_rim`'s start; a
wither skeleton's hold (14q); `mc.attack`, which gives a hoglin up at such a stand before any fight (`attackRim.ts`, the
owner's word of 19d: "near an edge no hoglin is attacked"; that word was said of the program's chase toward a hoglin, and the
chase is not touched). A block that bridges the gap is a floor for it the moment it stands: held again.

The knob: `hoglinGapKnobs.strike` (`HOG1=off`: the line).

## Tests

- `npm run typecheck`: clean.
- Unit, `src/body/hoglinGap.test.ts` (9 tests, on the run's place from the fixture and on made-up ground): the place is as the
  recording has it; there 13d's reading holds (the blow's push over a deadly edge) and the hoglin is out of its reach; no floor
  lets it strike, so the hold stands back, and with the knob off it holds; a block that bridges the gap (the model's last
  programs asked for one) is a floor for it, held again; a hoglin in its reach is waited for whatever the floor; a rim one
  wide keeps the hold; how far a floor counts on x, on z and by level; the pillar's own blocks, a wall, water, an unloaded
  cell. And on the rims 13d's hold was written at (the fixtures of z11r-s2's rim, z11a's corner, z10s's ledge and plateau,
  at the stands their drills use) a floor is found: held as before.
- The unit tests of the rim's rules beside it, unchanged and green (41 tests with the above): `rimBrace13d.test.ts`,
  `rimPair13s.test.ts`, `witherRail14q.test.ts`, `rimFence11p.test.ts`, `rimFenced19d5.test.ts`.
- Server, `src/body/hog1.itest.ts` (`npm run test:file`, a test server made for each run): the fixture
  `hog1-tobycm5-55-pillar` (25 x 30 x 25 from the run's recording at 175.0 min) laid at its own coordinates in the Nether
  inside a shell of barriers; the run's kit; the bot on the pillar's top where it stood; the hoglin summoned where the run
  first saw it, its AI on; a program (`mc.wait`) again 3 s after each time it ends; the reflexes on; 75 s a rep or 12 s past
  the kill. Two starts: "coming" as in the run (the reflexes on as it comes: `off_the_rim` first), "stood" (the reflexes on
  once it stands at its ledge's end: `defend` from the first tick). In every rep of every arm the hoglin walked to its
  ledge's end and stood 3.1 to 3.3 off, as in the run, and never struck; the bot's health 20, never off its stand.

  | Arm | Reps | The hoglin | The bot's hits | Reactions | A program's longest hold of the body once it stood there |
  | --- | --- | --- | --- | --- | --- |
  | line, coming | 4 | alive after 75 s | 0 | off_the_rim, then 5 to 6 defends ("it still lives after 0 hits", "it held up the next program") | 50 and 53 ms (read in two of the reps) |
  | fix, coming | 4 | killed 9.1 to 9.8 s after it was summoned | 7 | off_the_rim alone (its own shield fight) | 11.8 and 11.9 s, to the drill's end (read in two of the reps) |
  | line, stood | 3 | alive after 75 s | 0 | 5 to 7 defends | 52 to 301 ms |
  | fix, stood | 4 | killed 6.9 to 7.1 s after it stood there | 7 | one defend: "killed it with 7 hits, the shield between its swings; picked up nothing; left porkchop ..." | 11.2 to 12.3 s (to the drill's end) |

  A fourth rep of "line, stood" did not begin: the hoglin had not come to its ledge within the set-up's 30 s (it once took 27
  s to see the bot from the cliff's foot); the wait is 90 s since. The meat falls from the ledge's end to the shelf 5 under the
  pillar; the kill's pickup (10g, 14h: no block dug, no drop over 2) leaves it, as it should from a pillar's top.
- Server, 13d's own drill as the check that its hold is as it was: `src/body/rimBack12t.itest.ts` (z11r-s2's rim one wide, a
  hoglin coming). With its asserts on, 1 of 2 (rep 2: the third blocked blow's push carried the bot off the rim, 9.9 into the
  lava, alive at health 2.7). So both arms were measured, 4 reps each with the asserts off: `HOG1=off` 2 of 4 fell into the lava
  (one died), the fix 2 of 4 fell (none died); the new rule's line was in no rep's trace (the hoglin there is in its reach or
  on the bot's own floor). It is the drill's known rest (12t: "2 of 6 dead on the fix"; 13s: "13d's residual, alike on both
  trees"), alike with and without this round, and not this round's to mend.
- Not run: the whole of the server tests; the other rim drills (`rimFence11p.itest.ts`, `hoglinRim11d.itest.ts`,
  `shoreRim12t.itest.ts`: their stands are read offline in the unit test above); a run with a model.

## Open points

- **A hoglin that cannot come and that the sword does not reach** (across a gap of the same width but a level up or down, or
  behind a block the eyes do not see past) is not this case and is not changed: `defend` there ends "it went out of reach
  after 0 hits" after 2 s and begins again while the hoglin stands within 3.5, and a program between them gets as little as
  here. It was not seen in this run (at 172.00 min one such `defend` ended so and the hoglin walked off).
- **Nothing ends a `defend` that repeats without a hit or a hurt.** This round takes away the one cause the run showed; the
  hand-over and the settle limit are as they were.
- The look-out pillar itself is not changed: on its top every push is over a deadly edge, and `off_the_rim` cuts the hunt for
  any hoglin that comes within 8.
- The reading of a floor takes whole blocks' tops: a hoglin's way over slabs or stairs at half levels is read by the block's
  cell, which is the wider reading (more floors found, the hold kept).
- A baby hoglin has a smaller box and reach; it is read as a grown one (the wider reading).
- The run would not have reached the dragon with the fix either: at 174.7 min it had 9 rods and no pearl, and its time limit
  was 180 min.
- `rimBack12t.itest.ts` is red about every second rep on this checkout with or without hog1 (above): a blocked blow's push off
  z11r-s2's rim. A follow-up of its own.
- No run with a model.
