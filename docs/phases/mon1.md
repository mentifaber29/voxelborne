# Round mon1: no way ends in an ocean monument's reach; the way down outside it; Mining Fatigue known; the boat's way round it

Branch `rework/phase-mon1` from main `186f6f1d`, worktree `.worktrees/mon1` (`.env` copied, `node_modules` a junction). Server
tests with `npm run test:file -- --keep`, one job at a time behind the CPU gate (`tools/coordinator/gate.mjs`): the facts on
test server 3 (127.0.0.1:25803), the drills and the neighbours on test server 1 (127.0.0.1:25801), each left up at the end (section 7).
Scratch, not committed: the session's scratchpad `mon1/` (the edit scripts, the drafts) and the job logs `mon1-facts1.log`,
`mon1-smoke.*`, `mon1-drill1.*` to `mon1-drill12.*`, `mon1-neighbours*.*`, `mon1-airpocket-*.log`, `mon1-units.log`, `mon1-units-rerun.log`,
`mon1-eval-1.log`, `mon1-eval.log`.

In short (line: all four knobs off, 4o2's code; fix: all on; at the tests' world's monument, the reflexes on, vanilla
perception):

| Case | Line | Fix |
| --- | --- | --- |
| Part 1: a goTo to the monument's middle, boat and swim, 6 reps each | ended in the elders' 50 12 of 12, out of the boat there 6 of 6, 22 beams, Mining Fatigue 7 of 12 | 0 of 12 in the 50 (ends 63 to 76 from the nearest elder), 0 beams, no effect |
| Part 2: the search's way down to a start's column under the monument, 4 reps | 0 of 4 in the stronghold, the effect 4 of 4, 32 beams, 1 death | 4 of 4 in the stronghold (278 to 286 s), down at the zone's edge and under the sea bed, no effect, no beam, no death, lowest air 10 |
| Part 3: a dive under Mining Fatigue III, 2 reps | no word of it; 150 s at the sea bed, no block broken | the observation's line; refused at once with the words and the time left; air 18, health 20 |
| Part 4: a boat past the monument, 4 reps | 15.3 s in the 50, the effect 4 of 4 | 0 s in the 50, no effect; 22 s and 102 blocks more (3 of 4 at the target, 1 cut 10 short by a guardian at the target) |

The brain eval `r3-ocean-stronghold` on the fix: success in 1146.6 s, no death, 54 model calls (its stronghold had no monument
near: the round's code read no zone there). Unit suite: the round's 16 pass; the suite's 3 failures are not the round's (5).

## 1. The case and the facts

The owner (2026-12-08): a whole run in the cloud, its stronghold search's way ended over an ocean monument, the bot got out of its
boat there and died. The trace is not on this PC and was not fetched (the brief's word); which of the search's walks it was is
reasoned in 1.2.

### 1.1 The game's facts, read on the server (`src/body/monumentFactsMon1.itest.ts`, test server 3, 2026-12-08)

- The tests' world (TEST_SEED) has e3's stronghold (4o2) at (3680, 11376) and the nearest ocean monument at (3936, 11456), 268 off
  (the server's locate, the harness's only). Its blocks' chunks: x 3904..3968, z 11424..11488; the sections holding them start at
  y 32 and 48; its blocks from y 38 to 60; the sea's top cell 62; the floor 45 off the middle gravel at y 39.
- Its three elders: (3919.6, 44, 11469.6), (3935.8, 52, 11458.9), (3949, 42, 11464). No guardian was loaded when it was read
  (they come with the chunks' spawning; the drills summon six).
- An elder's Mining Fatigue (the game's rule: every 1200 ticks, III for 6000 ticks, to every survival player within 50;
  no sight needed): a rider in a boat 40 off an elder got III for 6000 ticks 5.5 s into the
  wait; one standing on a block out of the water 40 off got it after 58.1 s; a rider 56 off got none in 65 s. **It reaches a
  rider**, so part 4 was built.
- The dig times (the body's own estimate, prismarine-block): stone with an iron pickaxe 0.4 s dry, 1.9 s under water standing;
  under Mining Fatigue III 138.9 s dry and 694 s under water. A dig under water under the effect ends long after the air (15 s
  of air, then 1 heart a second).
- From 146 west of the middle (the drills' start) the bot's client knew two of the three elders (the third, 159 off, beyond the
  entity tracking); from the zone's edge all three.

### 1.2 Which of the search's walks it was

Every walk of `mc.findStronghold` that ends over water ends with the bot getting out into the water there (`rowTo` arrives, the
boat broken or left, the bot afloat): the legs of 160 toward the crossing and the start's column, the walk to the throw's spot at
the crossing (`crossingSpot`, range 1.5), the walk to the start's column (range 0.5) and the stair begun at the water's top. In a
monument's zone each of these ends in its guardians' beams and its elders' Mining Fatigue, and the next step there is a dig under
water (the stair, a dive) that the effect makes last longer than the air. The likeliest is the start's column or the crossing in
the zone (as e3's start in 4o2, three deaths to guardians by a monument at its start); a leg's end in it is the rarer case. All
three are covered here: goTo moves the end out (part 1), the column's way down goes outside (part 2), and no dig under water is
begun under the effect (part 3).

## 2. The change

Four knobs in `monumentKnobs` (`src/body/monument.ts`), each on by default, each switched off by its environment variable set
to `off` (`MON1_END_OUT`, `MON1_DESCENT_OUT`, `MON1_FATIGUE`, `MON1_BOAT_ROUND`); all off is 4o2's line. No new error code (the
refusals are `cannot_dig`), no tool, no prompt line.

**The zone** (`monument.ts`): `monumentNear` reads what 4o2's `monumentBox` read, the loaded chunks' palettes (the sections that
hold prismarine, prismarine bricks, dark prismarine or sea lanterns, now with their heights) and the guardians and elder guardians
among the bot's entities, as a player's client has them (vanilla perception as in 4o2: no locate, no block out of the loaded
chunks). `monumentZone`: 4o2's box (blocks widened by 16; the guardians seen only while no block is known: one swum out of the monument
is the reflexes' (4o2's swim-away), drill 7: a guardian east of it took a boat's way's end 146 east of the middle into the zone,
and the ride ended 117 short) joined with the elders' 50: round the three elders when
all three are known, widened by their wander (`ELDER_WANDER`, 8: an elder swims about its room; drill 1 read the zone's west edge
live from 3861 to 3874, and drill 6's dive at an edge of the elders' bare 50 got the effect 39 s in), else round the blocks' box
(an elder may be anywhere in it). `outToEdge`: a point in the zone moved out to
its edge, a block out, where the line from it to the bot leaves the zone (so the way there from the bot stays out of it); the
bot inside the zone too, the edge nearest the bot, its shortest way out (drill 4: a bot a block inside a zone grown since its
last look was sent to the edge nearest the column, round the zone's corner). `reachTop` and `tunnelTop`: the highest feet's y out of every elder's 50 (with their
wander, 8) in a column and along a straight tunnel; from the blocks' lowest section (a margin of 2) when the elders are not all
known. Under the tests' monument's middle that is y -16.
`zoneNear` (the zone near a point, the look every way's end and the ride use): guardians near the point and no block within the
look's range, the blocks are looked for 64 further out (`MONUMENT_SPAN`; a monument is 58 across and its guardians swim out of
it), and with them found the zone is their monument's; none found, the guardians' 16 as 4o2 read them (drill 8: a way's end 146
east of the middle, 114 from the blocks, read in the zone by a guardian swum out east of it; two of four rides ended 55 and 81 short
of it). `diveSpot`: the way down's spot, the edge point (`outToEdge`), or the bot's own cell when the bot is out of the zone and
within 16 of that point (`DIVE_SLACK`): the edge moves with the elders as they swim (drill 8: from 3859 to 3870 between a dive
cut for air and the next program, then a swim to the new point and a dive from the sea's top again; drill 6: a walk from the sea
bed to a point 9 off found no path); out of the zone the spot is out of their reach as well.

**Part 1, no stop in the zone** (`endOut`):
- `nav.ts` `walkThere` (goTo with x and z): an end over water in the zone is moved out to its edge on the bot's side, looked at
  again after a boat ride and after a swim (the zone's chunks and elders come in on the way); the result carries `monument`, the
  words (section 3).
- `boatWater.ts` `row`: the way's end moved out the same way, looked at again each leg; and in its `finally`, before the bot gets
  out, a boat in the zone rides out to its nearest edge first (`rideOutOfZone`, at most 20 s, not cut by the program's cut: it is
  the way out of the beams), so the bot never gets out of the boat in the zone, whatever ended the ride.
- `swim.ts` `swimAcross`: the swim's end moved out when the zone is looked at again on the way (every 40 blocks, 4o2's).
- `strongholdSearch.ts`: a crossing in the zone is walked to at its edge and thrown at from there; a walk whose end was moved out
  and that ended short says so (`monument: ...`), and counts as a failed walk (a leg toward something beyond a monument goes half a
  leg 35 degrees off, as after any failed leg, instead of coming back to the same edge for ever).

**Part 2, the way down outside** (`descentOut`):
- `swim.ts` `diveInto`: the dive point is out of the whole zone, on the side the bot comes from (`diveSpot`), not only out of the
  guardians' 16 at the nearest edge (4o2): a dive point at the far side of the zone meant a swim through it. With the dive
  point so moved, 8h's check of the water over the target's own column (a flooded cave's, no air at its top) is not made: the
  dive is down the edge's column from the sea's top, the target reached by the tunnel under the sea bed (drill 5: an aquifer at
  y 1 to 10 under the monument's middle refused every dive at the edge as a flooded cave's). And a bot at the dive point
  already, under the water too (a dive cut there and taken up again), goes down from where it is, no swim across first (drill 6:
  the way across from the sea bed found none and the search stopped); under the water within 8 of the point (the zone's margin
  for the elders' wander: the edge moved past the bot with an elder since the dive began) the same (drill 11: from the sea bed 5
  off the moved point the swim across found none, twice).
- `swim.ts` `digTunnel`: for a target in a monument's zone, a leg down that found no path or did not end in 60 s is tried once
  more with its end anywhere within 4 of the column (`GoalDownTo.spread`, `DOWN_SPREAD`; drills 6 and 9: at the zone's west
  edge, x 3855 to 3863, the legs down from y 18 stuck under the dive's spot, while the dives at 3847 and 3870 went down to y -19;
  the pathfinder had taken the bot 5 east and 4 south round it). Still out of the elders' 50 that near the edge (the zone's
  margin is 8). That failing too, up to 3 legs across toward the target at the bot's height, each out of the elders' reach all
  along it (`acrossOutOfReach`, `ASIDE_LEGS`), then down again (drill 10's reading under a bot stuck there: water all over a 7
  by 7 two under its feet at y 18, an aquifer under the zone's west edge, which the tunnel never digs into).
- `strongholdSearch.ts` `descend`: a start's column in the zone with water over it (`outsideWay`): the walk goes to the zone's
  edge on the bot's side (`diveSpot`; legs from afar, `legTo`, the old legs' code moved into a function; a walk there that goTo's
  own look ended short at a wider zone's edge, fewer elders tracked from that point, goes on to the dive: drill 8, the search
  stopped at the edge in 30 s; a bot under the water there takes no walk, the dive's own swim to its spot: drill 10, from the
  sea bed 8 inside the zone grown with an elder the walk found no path 9 times and the search stopped), the End's kit is checked there
  (20g's `descentRestock`, there instead of near the column), then one `goTo` to the column at the tunnel's depth with
  `underWater: "dive"`: down through the water at the edge with 4o's door breaths (8a's door made when none is carried, as
  before), the hole sealed over the head, the shaft down and the tunnel under the sea bed to the column at `min(bed - 4,
  tunnelTop)` (never under y -56). Two failed dives, or one refused for Mining Fatigue, stop the search with the words. Below the
  ground already (a block over the head that is not a tree's): when its level keeps out of the elders' reach all the way to the
  column (`tunnelTop`), or the bot is more than 8 from the zone (a cave of its own), the walk to the column goes on at its own
  level ("below"), with no stand looked for over it (14x's `columnStand` could pick a stand up in the elders' reach); else
  (`belowPlan`, pure; drill 6: the tunnel's way down failed in the dive's sealed hole at the edge at y 18, and the walk at that
  level took the bot 20 into the elders' 50 and their Mining Fatigue) the tunnel on from where the bot is, down out of their
  reach first (`tunnelOn`, goTo's way `tunnel`), counted with the dives' failures.
- `scanUp`: the column's climb stops under the elders' 50 (`reachTop` at the column) and turns down, with the words.

**Part 3, Mining Fatigue known** (`fatigue`; `src/body/miningFatigue.ts`, new):
- `watchFatigue` keeps when each Mining Fatigue packet came (mineflayer keeps only the packet's duration), from the first
  observation on, and the bot's deaths; `fatigueOf` gives the level and the seconds left, none for an effect from before the
  last death (the game ends every effect at a death; mineflayer keeps the old one in `bot.entity.effects` after the respawn:
  drill 4's fix arm, all four reps refused at their start for a fatigue left from the line's last rep, which had died).
- The observation (`observe.ts` `fatigue`, rendered by `src/brain/render.ts` under the health line): the effect, its level and
  time left, what it means, where it comes from (section 3).
- Refused under Mining Fatigue III, with the words and the time left (`fatigueRefusal`, error `cannot_dig` where it throws): the
  dive (`diveInto`), each leg of its tunnel (`digTunnel`), an air pocket dug under water (`airPocket.ts` `pocketWays`: only the
  pocket already there, `rise`, is offered), and the search's dive, stair, probes and climb (a stop with the words). Under I or II
  nothing is refused (II is 0.09 of the speed; III 0.0027).
- Milk: not built (the brief's word); open point 1.

**Part 4, the boat's way round** (`boatRound`; the effect reaches a rider, 1.1): each leg of `row` decides its way by the zone
(`legByZone`, pure, exported for its unit test) on the ride's zone: the zones seen from the boat (128 round it) joined while they
overlap (`zoneOfRide`: a look with an elder beyond the client's tracking gives the blocks' 50, a later look a smaller box; joined,
a corner got out to stays out of the next leg's zone). From deep in the zone (more than its band of 2, its margin over the
elders' 50, in) straight out to its nearest edge; the way's end in it moved out to its edge on the boat's side (with `endOut`);
else, when the straight way crosses it, by a corner of it (4o2's `wayRound`, the swim's way round, with a corner within 4 of the
boat counted as the one it is at: the ride stops up to 2.5 off where it was sent) and `boatRoute` takes no cell in it (`avoid`).
A boat in the band goes round the zone less the band. At a corner no landing is looked for and the ride goes on to the next leg
after a leg of a block or more (7m ended a ride after a leg shorter than 4). 7m's rules otherwise as they were.

`reflexes.ts` is not touched: neither the boat's nor the water's lines needed a change (the guardians' swim-away, 4o2's, is kept
as it is; open point 4).

## 3. Model-facing text

No tool, tool description, prompt line or `apiReference.ts` line changed: the request snapshot and `apiReference.test.ts` are
untouched (both pass in the whole suite). What the model reads that is new, all behind the knobs:

- **The observation's line** (`fatigue`, under the health line; `miningFatigue.ts` `fatigueLine`), while the bot has Mining
  Fatigue: `MINING FATIGUE III, 4 min 50 s left: digging is near impossible (a block takes hundreds of times as long; under water
  the air runs out long before it breaks). Elder guardians give it to every player within 50 blocks (an ocean monument), again each
  minute while you stay within 50: get out of their 50 and let it run out before you dig.` Under I or II: `...: digging is slow.`
  and the same second sentence. About 75 tokens, only while the effect is on.
- **The refusals** (`fatigueRefusal`, the error's message or the search's stop): `<what>: not begun under Mining Fatigue III
  (4 min 50 s left), with which a block takes hundreds of times as long to dig and the air runs out first. It comes from elder
  guardians within 50 blocks: get out of their 50 and let it run out first`; `<what>` is `diving to (x, y, z)`, `the tunnel to
  (x, y, z) at {...}`, `the staircase down at the start's column (x, z) from y N`, `the column's climb at (x, y, z)` or `the dive
  to the start's column (x, z) at (x, z)`.
- **goTo's result** gains `monument` when its end was moved: `the end (x, z) lies in an ocean monument's reach (its guardians beam
  within 16, its elder guardians' Mining Fatigue within 50 stops every dig): the way ends at its edge (x, z), N short`.
- **The body's notes** (in the result's notes, as 7m's and 4o2's): `the way's end (x, y, z) lies in an ocean monument's reach: it
  ends at its edge (x, y, z) instead`, `round an ocean monument's reach by (x, y, z)`, `in an ocean monument's reach at (x, y, z):
  out to its edge (x, y, z) first`, `rode out of an ocean monument's reach before getting out: ...`; the swim's air notes `the swim's end (x, z) lies in an ocean monument's reach: it ends at its edge (x,
  z)`; the dive's `dived at (x, z), out of an ocean monument's reach (its guardians' 16, its elder guardians' 50), N from the
  target's column` (4o2's said "guardians' reach").
- **The search's step lines** (in `mc.findStronghold`'s result): `the start's column (x, z) lies in an ocean monument's reach (its
  guardians beam within 16; its elder guardians' Mining Fatigue within 50 stops every dig): down at (x, z) outside it, and under
  the sea bed to the column at y N`, `down outside the ocean monument and under the sea bed to (x, y, z)`, `the dive at (x, z):
  ...`, `below the ground at (x, y, z) by an ocean monument, over the depth out of its elder guardians' 50: the tunnel on from
  here to the start's column (x, z) at y N`, `under the sea bed to (x, y, z)`, `the tunnel from (x, y, z): ...`, `up to y N: over it an ocean monument's elder guardians' reach (within 50 their Mining Fatigue stops every dig): the column
  down from y M`, `a leg toward the way down outside the ocean monument's reach at (x, z) (N off): ...`, and the stops `no way
  down outside the ocean monument's reach to the start's column (x, z): ...`, `no way under the ocean monument's reach to the
  start's column (x, z): ...`, `no way to the way down outside ...`, and a walk's
  `monument: <goTo's words>`.

The brain eval (section 5) met no monument on its way, so no model has read these words in a run yet (open point 14).

## 4. Measurements

All on the tests' world's monument (3936, 11456), the bot started in the water 146 west of its middle (79 west of the elders'
50) with r3's kit, iron armour on, six guardians summoned fresh over its roof each rep, day, vanilla perception. Drills 3 and 4
(the numbers below) ran with the reflexes on, as a run has them; drills 1 and 2 ran with the test arena's default, the reflexes
off (named where they are used). "In the 50": within 50 of an elder as the bot's client had them at that moment (they swim
about their rooms: the zone's west edge read live was 3861 to 3874 over drill 1, 3869 at the facts' read). Guardian hits:
the damage events whose cause is a guardian (type 23, the beam; 43 a guardian's thorns on the sword's hit).

### Part 1: a goTo to the monument's middle (`mc.goTo({x: 3936, z: 11456})`), then 20 s held (line: drill 3; fix: drill 7, the zone with the elders' wander; 6 reps a row)

| Arm, way | Way's end | Nearest elder at the end | Out of the boat in the 50 | Guardian hits | Mining Fatigue | Lowest health | Deaths | Seconds |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| line, boat | 6 of 6 at the middle (1 off) | 8.1 to 11.0 | 6 of 6 | 18 (1 to 6 a rep) | 3 of 6 | 17.6 | 0 | 24.5 to 26.2 (5 of 6 cut right after getting out: `swim_away` 4, `defend` 1) |
| line, swim | 6 of 6 in the 50 (13 to 41 off the middle) | 14.5 to 43.2 | (no boat) | 4 | 4 of 6 | 17.6 | 0 | 110.5 to 131.9 (all 6 cut by `swim_away` in the 50) |
| fix, boat | 0 of 6 in the 50: 78 to 84 off the middle | 63.1 to 74.5 | 0 of 6 (all got out at x 3852 to 3859) | 0 | 0 of 6 | 20 | 0 | 12.8 to 17.2, mean 13.8 |
| fix, swim | 0 of 6 in the 50: 76 to 84 off | 64.0 to 76.4 | (no boat) | 0 | 0 of 6 | 20 | 0 | 38.2 to 52.4, mean 43.2 |

The fix's boat rowed 58 to 59 blocks (the line 141) to the zone's edge as the ride knew it (the blocks' 50 at x 3853: from the
start the client tracks two of the three elders) and got out there. Drill 3 (the fix before the elders' wander was kept in the
zone, the same 6 and 6 reps): the same 0 of 12 in the 50 and no hit, but the ends 53.0 to 69.2 from the nearest elder (the bare
50 and the 16), the swims' last look moving the end 7 to 18 east to the smaller zone's edge (boat 17.5 to 31.0 s, swim 43.9 to
62.4 s). The zone's later changes (zoneNear's wider look, diveSpot) do not touch this goTo: its end has the monument's blocks in
its look, and it makes no dive. Every fix rep's result carries the words (`monument: the end (3936,
11456) lies in an ocean monument's reach ...: the way ends at its edge (3859, 11456), 77 short`). Drills 1 and 2 (reflexes off,
the same goTo): the line's boat 12 of 12 at the middle and out of the boat there, 64 guardian hits, the lowest health 6.4; the
line's swim 6 of 6 at the middle, 27 hits, fatigue 6 of 6, lowest health 5.9; the fix's boat 12 of 12 and swim 6 of 6 at the
edge, 0 hits, 0 fatigue (their holds drowned a little with no reflex to surface: 6 drowning hits, health 18, both arms alike).

### Part 2: the search's way down to a start's column under the monument (`mc.findStronghold`, its point preset under the middle; line: drill 4, fix: drill 12; 4 reps a row)

The start's column (3936, 11456) is the monument's middle; a room of stone bricks at y -24 to -16 under it stands in for the
stronghold (out of the elders' 50 with their wander), the bot starts at WEST with r3's kit and a boat, and a rep ends at the
first stronghold block seen, a death, the search's stop or its cap (line 8, fix 15 minutes). The ground of the shaft, the
tunnel and the stair is put back before each rep.

| Arm | In the stronghold | Seconds | Where it went down | Lowest air | Doors set | Mining Fatigue | Guardian hits (beams) | Lowest health | Deaths |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| line | 0 of 4 | 82 to 369 (rep 4 dead at 82) | never: out of the boat at the column in all 4; its stair there stopped on the water in reps 1 to 3 ("every direction is blocked here: ... water") | 4 | 0 | 4 of 4, 52 to 76 s in | 32 (1, 6, 11, 14) | 2.4 | 1 (rep 4, 14 beams) |
| fix | 4 of 4 | 278.2 to 286.2, mean 280.7 | at (3849, 11457), 87 west of the column and out of the zone, then the tunnel under the sea bed at y -14 to -18 | 10 | 6 to 8 (all taken back, 3 carried before and after) | 0 of 4 | 0 | 20 | 0 |

The fix's way: the boat to the zone's edge as the ride knew it (out at x 3845 to 3846), the dive where the bot was (`diveSpot`),
4o's door breaths at the sea bed, the hole sealed (the drill's check then read cobblestone only and said "none"; the dive seals
with the first seal block carried, here the dirt dug from the sea bed; drill 10 read a cobblestone seal at (3866, 35)), the
shaft to the tunnel's depth and the tunnel to the column, where the room's bricks came in sight. No step of it within 50 of an
elder: no effect in any rep.

How the fix got there (the same drill, fix only, each on the code of its time; no death in any): drill 4, 0 of 4 (an
effect from the line's last rep, kept past its death by mineflayer, refused every dive at once); drill 5, 0 of 4 (the dive at the
edge refused as a flooded cave's: an aquifer at y 1 to 10 under the middle); drill 6, 0 of 4, the effect in 3 (the zone's bare
50: the effect at its edge; a walk at y 18 into the reach); drill 8, 1 of 2 (the walk to the spot ended short by goTo's own look;
the spot jumping with the elders); drill 9, 1 of 4 (three stuck at y 18 over an aquifer at the zone's west edge, x 3855 to
3863); drill 10, 2 of 4 (a walk from the sea bed with no path; the aquifer again, the wider leg down no path either); drill 11,
0 of 1 (a swim across from the sea bed with no way; stopped for the fix). Every one of these is a rule of section 2 with its
drill. The legs across over the aquifer (`acrossOutOfReach`) came last and were
not reached in drill 12: all four dives went down at 3849, west of it.

### Part 3: a dive under Mining Fatigue III (`/effect give ... mining_fatigue 300 2`, then `mc.goTo({x, y: 25, z}, {underWater: "dive"})` at the start, 150 s, then 40 s held; drill 3, 2 reps a row)

| Arm | The observation | The dive | Where, after 150 s / 40 s more | Lowest air | Lowest health | Deaths |
| --- | --- | --- | --- | --- | --- | --- |
| line | no line | ran to the program's limit (150 s), no block dug; 4 doors set in rep 1 for air at the sea bed | y 37 (the sea bed) both times | 11, 12 | 20 | 0 |
| fix | `MINING FATIGUE III, 4 min 59 s left: digging is near impossible ...` | refused at once (0 s): `cannot_dig: diving to (3790.5, 25, 11456.5): not begun under Mining Fatigue III (4 min 59 s left), with which a block takes hundreds of times as long to dig and the air runs out first. It comes from elder guardians within 50 blocks: get out of their 50 and let it run out first` | at the top, y 62 to 63 | 18 | 20 | 0 |

Drill 2 ran the same with the reflexes off: the fix's bot, left in the water after the refusal with no reflex, sank and drowned
both times in the 40 s held (the line's sat at the sea bed beside its doors). With the reflexes on nothing was needed: the
refusal leaves the bot at the top, as a player's program that ends there. The line's cost is the program's whole time with no
dig made (a block of stone under water under III: 694 s, 1.1).

### Part 4: a boat past the monument (`mc.goTo({x: 4082, z: 11456})`, the straight way over its middle; line: drill 3, fix: drill 9; 4 reps a row)

| Arm | At the target | Seconds | Rowed | In the 50 | Nearest elder | Mining Fatigue | Guardian hits | Deaths |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| line | 4 of 4 | 50.1 to 53.6, mean 52.4 | 287 to 289, mean 288 | 15.0 to 16.0 s, mean 15.3 | 9.1 to 10.7 | 4 of 4 | 0 | 0 |
| fix | 3 of 4 (1 off); rep 4 cut 10 short by `defend` (a guardian 15 off at the target) | 73.9 to 75.4, mean 74.8 (rep 4: 72.7) | 388 to 391, mean 390 | 0 s | 60.4 to 80.7 | 0 of 4 | 2 (reps 3 and 4, a guardian by the target, 146 east of the middle; none by an elder) | 0 |

The fix rows round the zone's south side by two corners (x 3853 and about 4010 at z 11539: the zone of the blocks' 50, the two
elders of the start's tracking) and up to the target: 102 blocks and 22 s more (two fifths longer). The guardians by the target
swam there from the monument (the drill kills the guardians within 260 at each rep's start and summons six over its roof; more
spawn in it): a mob for the reflexes, not the zone. Drill 3's fix (before the zone's wider look): 76.6 s, 389 blocks, 0 s in
the 50, fatigue 0 of 4. Drills 7 and 8 (before `zoneNear` looked for the blocks further out): a guardian swum out east took the
target into the zone: of their 6 reps 5 ended 55 to 117 short of it (one of them cut by `swim_away`), 1 at it; none in the 50. Drill 2 (reflexes off, before
`legByZone`): line 51.5 s, 287 blocks, 16.9 s in the 50, fatigue 3 of 4; fix 0 s in the 50 and no fatigue, but 87.5 s: rides
sent 0 blocks leg after leg when a corner or the grown zone's edge lay a block or two off the boat (the cause of `legByZone`'s
band and its corner within 4).

### The neighbours (fix only, 1 rep each, one job on test server 1, 50 minutes)

`WATEREXIT7M_REPS=1 BOATTOP11O_REPS=1 BOATEDGE16G_ARMS=fix BOATEDGE16G_REPS=1 BOATCRAFT15E_ARMS=fix BOATCRAFT15E_REPS=1
STRONGHOLD_14X_ARMS=fix STRONGHOLD_14X_REPS=1 STRONGHOLD_23B_ARMS=fix STRONGHOLD_23B_SIDE_ARMS=fix STRONGHOLD_23B_REPS=1 npm run
test:file -- --keep` with `underwater.itest.ts airPocket.itest.ts waterExit7m.itest.ts boatTop11o.itest.ts boatEdge16g.itest.ts
boatCraft15e.itest.ts stronghold14x.itest.ts stronghold23b.itest.ts`: 66 tests, 63 passed, 2 skipped (14x's `under` and `above`,
which its env leaves out), 1 failed:

- `airPocket.itest.ts` 21e, "the same with 14s's climb by hand under way: the climb closes the water's way over its head
  itself, the air kept": 14s's `dig_out` climb (no pickaxe, a stair by hand) stopped for the air, the surface reflex swam the
  bot up, the water's way not closed, the least air 6 (the test wants more than 8). No mon1 code is on that way: no monument
  near the sky arena, no Mining Fatigue (airPocket.ts's change only takes the dug pockets away under the effect). Run again on its own (`airPocket.itest.ts`, test
  server 1): with the knobs on it failed the same (19 passed, 1 failed), and with all four knobs off (`MON1_END_OUT=off
  MON1_DESCENT_OUT=off MON1_FATIGUE=off MON1_BOAT_ROUND=off`, 4o2's way) too (18 passed, 2 failed: 21e the same, and once "gravel
  dropped on the bot in a shaft under water", the surface reflex before the head's dig, which passed in both runs with the knobs
  on). So it is the line's, not this round's: open point 12.

## 5. Tests

- `npm run typecheck`: passes (last on the round's final commit).
- The round's unit tests, `src/body/monumentMon1.test.ts` (13 tests: the zone and its guardians' part, `zoneNear`'s wider look on
  a fake client world, `outToEdge`, `diveSpot`, `reachTop` and `tunnelTop` against every elder, `outsidePlan`, `belowPlan`,
  `acrossOutOfReach`, `GoalDownTo`'s spread, `boatRoute`'s avoid, `legByZone`, the fatigue's level, time, death and refusal,
  the observation's line) with 4o2's `monument.test.ts` (3): all 16 pass.
- The whole unit suite once, `npx tsx --test --test-concurrency=2 "src/**/*.test.ts"` (between server jobs, log
  `mon1-units.log`): 5031 tests, 5023 pass, 5 skipped, 3 fail (exit 1, 1371 s), none of them mon1's. `pathBudget.test.ts`'s "a planning loop's
  turn" (a timing of the 50 ms window, 47 ms under the suite's load) passes alone. `src/brain/town/managers.test.ts`'s two
  tests of the site managers' child processes fail alone too: on Windows `child.kill("SIGINT")` ends the stand-in process
  without its handler, so the lines read "ended (SIGINT)" where the test waits for "its work is done"; the round touches
  nothing under `src/brain` but `render.ts`'s two lines, nothing of `pathBudget.ts`, `src/core` or `src/brain/town`.
- The request snapshot (`src/brain/llm/openaiRequests.snapshot.json`) and `apiReference.test.ts`: unchanged, both pass in the
  suite (no tool, tool description, prompt line or API line changed).
- Server tests: the facts (`monumentFactsMon1.itest.ts`, 1.1, test server 3), the drills (`monumentMon1.itest.ts`, section 4,
  test server 1: drills 1 to 12, the tables from drills 3, 4, 7, 9 and 12), the neighbours (section 4, 63 of 64 run pass; the one
  failure is 14s's climb, read in 4).
- The brain eval: `env -u OPENAI_API_KEY npm run eval -- -s r3-ocean-stronghold -a brain --keep` (gpt-6-luna, open perception, the
  scenario's own; the round's last code commit `dae00317`): **success 1 of 1 in 1146.6 s, no death, 54 model calls**
  (`runs/2026-12-09_r3-ocean-stronghold_brain`). Its stronghold lay under a deep frozen ocean at (-12880, -6528) with
  no monument near: the trace has no monument, fatigue, elder or guardian line, so the round's code read no zone there and
  changed nothing of the way. The model's way: the eyes, the search's dive at the sea bed over the stronghold's corridors,
  cut 36 times by the `surface` air reflex at 6 or 8 of 20 (doors placed and dug again; 4o's case of open point 7 without a
  monument), a boat to the shore and back, the success on the last dive at y 42 over the portal room (a frame 15.5 off). A
  first start before it ended as `harness_error` after 0 s with no model call (the start's spreadplayers found no ground near
  (3738, 11029); the eval does not count it).

## 6. Open points, each taken with its recommendation

1. **Milk** (the brief: not built). Recommendation: not built now. With parts 1 to 4 the bot does not stop, row or dig within the
   elders' 50, so the effect comes only by a swim or a reflex's flight into it, and it runs out in five minutes away from them.
   A bucket of milk (a cow, a bucket) is worth a skill only when a run's trace shows a stronghold or a way lost to the effect.
2. **A stronghold within the elders' 50.** Under the monument the column's top out of their 50 is y -16 (their wander kept); a stronghold's
   room above that line can be reached only through its own corridors from a part out of the reach. The search's climb turns
   down at that line and the column's way down goes outside and under it; nothing digs up into the reach. Recommendation: keep
   it so (no fight with the elders under water, the owner's guardian rule); a run that shows a stronghold whose every part near
   the start's column lies in the reach is the case to build its way for.
3. **The swim's way round** (`swimAcross`, 4o2's) goes round the guardians' box (blocks and guardians widened by 16), not the
   elders' 50: a long swim past a monument can take the effect (no beam). Only its end is moved out of the 50 here. With part 3
   the effect costs no dig under water (refused, with the words), only time. Recommendation: widen the swim's way round to the
   zone only when a run shows a swim through the 50; long ways go by boat (7m), whose way round is part 4.
4. **The guardians' swim-away reflex** (4o2, `reflexes.ts`) is untouched: it reads the guardians' 16 in sight and swims away
   from them, which can be into the elders' 50 (no beam there). Recommendation: keep it; in the drills (reflexes on) it took the
   line's bot out of the beams every time; the fix gives it no case.
5. **A land column in the zone** (a monument by a shore, the start's column on land within 50 of an elder): `outsideWay`
   takes only a column with water over it. On land the stair begins, and under the effect it is refused with the words (part 3).
   Recommendation: leave it until a run shows it; monuments stand in deep ocean, 50 from an elder is almost always water.
6. **Elders out of the client's tracking**: from 146 off the client knew 2 of the 3 elders, and the zone is then the blocks'
   box widened by 50 (16 blocks bigger to the west than the elders' 50): the way's end lies up to 16 further out, a few seconds
   of rowing. Recommendation: keep it (the safe side); the box shrinks to the elders' 50 once all three are known.
7. **The dive at the sea bed cut for air.** In most part 2 reps 4o's dive into the sea bed at the edge (a 27-deep swim down, three
   digs under water) ran the air down to 6/20 and the air reflex (`surface`) cut the program with a door breath; the search took
   it up again from where the bot was (diveSpot, the dive under the water within 8 of its spot), a minute or so and a door each
   time, no death and no drowning hit in the fix's reps. Recommendation: leave it (4o's dive and the air reflex are not this
   round's); a run that shows a dive lost to it is the case to measure 4o's air plan for the three digs against the reflex's
   trigger.
8. **An aquifer under the dive's spot.** The tests' world has water all over a 7 by 7 at y 16 under the zone's west edge
   (x 3855 to 3863): the tunnel never digs into water (4o's `dontCreateFlow`), and its leg down stuck there. The wider leg down
   (4) and up to 3 legs across out of the elders' reach (18 blocks) go round it; water spread further than that stops the search
   with the words, out of the reach (no effect, no death). Recommendation: keep it; a run that shows such a stop is the case for
   a spot moved along the edge.
9. **The zone moves with the elders.** It is the box of their positions now, widened by 58 (50 and 8 for their wander): its edge
   moved up to 14 between two programs in the drills. The rules for the dive (`diveSpot`: out of the zone within 16 of the spot,
   down where the bot is; under the water within 8 of it, the same) keep a dive where it began. Recommendation: keep; a zone
   from the blocks' 50 (fixed, 7 to 16 further out) is the way if a run shows the edge's moves again.
10. **Effects kept past a death elsewhere.** mineflayer keeps `bot.entity.effects` after a death (drill 4: a fatigue of 3 min 23 s
    read at the respawn); `miningFatigue.ts` now reads none from before the last death. Other modules read effects too (fire
    resistance, Weakness, Poison, Slow Falling and others, about 20 files). Recommendation: a round of its own that checks each
    reader after a respawn (a drill: an effect, a death, the reader at the respawn), with the same mark of the death.
11. **Guardians away from the monument.** The drills' guardians swam out of the monument (130 east of its middle by part 4's
    target): one cut a ride 10 short (`defend`), two hit a rider once each, out of the zone. They are mobs for the reflexes
    (4o2's swim-away, the defence), not the zone (`zoneNear` reads the zone from the monument's blocks when they are known).
    Recommendation: keep it so.
12. **21e's climb by hand fails on this branch's base, the knobs off too** (`airPocket.itest.ts`, "the same with 14s's climb
    by hand under way": 14s's `dig_out` stair stops for the air, the water's way stays open, the least air 6 against more than
    8; three runs, the same). No mon1 code is on its way. Recommendation: the coordinator runs it on main once; if it fails
    there too, a round of its own for 14s/21e (not touched here: `reflexes.ts` and the dig-out are outside this round's files).
13. **Two unit tests of the town's site managers fail on this Windows PC** (`src/brain/town/managers.test.ts`: "the site
    managers are started once ..." and "a manager whose process ends badly ..."), in the whole suite and alone: the stand-in
    processes end "(SIGINT)" where the tests wait for their handler's exit, as `child.kill("SIGINT")` does on Windows. The round
    touches nothing under `src/brain/town`. Recommendation: the coordinator runs the file on main once; if it fails there too,
    it is Windows's and goes to the round that owns the managers (ct3, ct12).
14. **The words not read by a model in a run yet.** The one brain eval (`r3-ocean-stronghold`, section 5) drew a stronghold under
    a deep frozen ocean with no monument near, so none of section 3's lines came up. Recommendation: no round of its own; the
    next eval series adds one run with a monument on the eyes' line: a short scenario beside `r3-ocean-stronghold` on the
    tests' world, r3's kit and goal, its start set east of the monument at (3936, 11456) (about (4100, 11470)) so that the
    eyes' line to e3's stronghold at (3680, 11376) crosses it; and the whole runs' traces are read for a `monument` line.

## 7. The test server, the commits

- **Test server 1** (127.0.0.1:25801, RCON 25901, the tests' seed): the smoke, drills 1 to 12, the neighbours and the two airPocket
  runs, every job with `--keep`; it was left up after the round's last server test. Jobs of other rounds took it while it held
  no job (zone1's `npm run test:file` on 2026-12-09, then drw2's), with the drills' marks in its world (the
  monument's zone at (3936, 11456), a stair and doors under the sea bed west of it, the arena in the sky).
- **Test server 3** (127.0.0.1:25803, RCON 25903): the facts (1.1), with `--keep`; a job of drw2 held it for a while and left it up with no job again.
- **Test server 4** (127.0.0.1:25804, RCON 25904): left up with `--keep` by another round's run with no job on it; the brain eval
  claimed it as the eval does ("left up by a run with --keep") and left it up again with `--keep`. The first start there ended as `harness_error` (no ground for the start); the second is the eval's run.
- Not touched: test servers 2, 5 to 8 and the pool; no RCON opened to a server another job held; no docker command that changes
  anything; no `test:servers -- clear`.

The branch's commits (`rework/phase-mon1` from main `186f6f1d`):

| Commit | Subject |
| --- | --- |
| `01f919e7` | no way ends in an ocean monument's reach, the way down outside it, Mining Fatigue known, the boat's way round it |
| `5cfc6ae6` | the boat's way by the zone decided per leg on the ride's joined zone (legByZone), its edge band; the drills with the reflexes on |
| `5085f9b0` | the elders' wander in the zone and the tunnel's depth, no effect kept past a death, the dive at the edge from where the bot is, roaming guardians out of the zone, the tunnel on from below ground |
| `edb451bf` | a way's end by a monument read with its blocks when only guardians are near it; the dive where the bot is out of the zone near its point; a walk moved out by goTo goes on to the dive |
| `7d947224` | the tunnel's leg down to a column in a monument's zone, blocked under the dive's spot, tried once within 4 of it; the drill reads what lies under a bot that ended below ground |
| `89b76b13` | no walk from under the water to the way down's spot (the dive's own swim); legs across out of the elders' reach when no way down under the tunnel |
| `b44a9fd4` | a dive cut under the water within the zone's margin of its moved spot goes down where the bot is |
| `dae00317` | the drill's seal check reads any solid block over the shaft's air (the dive seals with the first seal block carried) |
| this one | the record |

## The coordinator's review

The round's base was main `186f6f1d`. The review checked the branch as committed (`f5667c79`), then merged main into it (`ce6cea81`). main had nine merges since the base: 24c2, 24b4, 24c3, 24d2, 24c4, drw1, zone1 and others. The merge gave no conflict.

- `npx tsc --noEmit` is clean after that merge.
- **Unit tests:** `nav.ts` is central, so the whole suite ran at concurrency 2 (21 min): 5,067 tests, 5,060 pass, 5 skipped, 2 fail. The 2 are the known Windows reds of `src/brain/town/managers.test.ts` (child processes ended "(SIGINT)"), which the round did not touch.

### The code read
- **`nav.ts`:** only `walkThere`'s way to a column (x and z with no y):
  - `endOut` moves an end over water inside a monument's zone to its edge on the side the bot comes from;
  - it is read again after a swim and after a ride, once the zone's chunks are in;
  - the result's `monument` field says so.

  Nothing else of the walk changed.
- **`swim.ts`:**
  - The dive's spot and the wider leg down (`DOWN_SPREAD`) apply only when the target lies in a known zone.
  - The legs across (`ASIDE_LEGS`, at most 3) keep out of the elders' reach.
  - A dive or a tunnel is refused under the effect.
  - A swim with no monument about is as before.
- **`observe.ts` and `render.ts`:** one line, only while Mining Fatigue is on the bot.
- **`airPocket.ts`:** under the effect only the pocket that needs no dig.
- **Not touched:** `reflexes.ts`.
- **The knobs:** all four are on, and all four off is 4o2's line.

### Server test
`monumentMon1.itest.ts`, `MON1_PARTS=end,round,fatigue MON1_ARMS=fix MON1_REPS_END=2 MON1_REPS_ROUND=2 MON1_REPS_FATIGUE=1`, behind the gate, on test server 3 (kept with no job; it stays up). 4 of 4 tests pass:

| Part | Rep | Result |
| --- | --- | --- |
| end, boat | 1, 2 | ended 84 from the middle, out of the elders' 50 (nearest elder 69 to 70), in 12.9 and 12.8 s; out of the boat out of the 50; 0 hits, no fatigue |
| end, swim | 1, 2 | ended 78 and 84 from the middle (nearest elder 68.5 and 74.3), in 43.2 and 38.3 s; 0 hits, no fatigue |
| round, boat | 1, 2 | at the target in 73.7 and 74.9 s, 388 and 390 blocks rowed, 0 s in the 50; 0 hits, no fatigue |
| fatigue | 1 | the observation's line shown; the dive refused at once (`cannot_dig`) with the time left; lowest air 18 |

These agree with the record's fix arms. Part 2 (the long way down) was not run again in the review; the record's 4 of 4 stands.

### Model-facing text
- The `MINING FATIGUE ...` observation line, only while the effect is on.
- The `cannot_dig` refusals under the effect.
- goTo's `monument` field.
- The stronghold search's step lines.

No prompt, tool or API reference changed, and the request snapshot is unchanged. No model has read these words in a run where a monument was near (record's point 14): watch them in z25.

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Point 12** (`airPocket` 21e fails on the line too) and **point 13** (`managers.test.ts`) go to the final check before z25, which runs every server test against the line.
- **Point 10** (effects kept past a death in about 20 modules) is a candidate round. No run showed a way lost to it.
- **Points 1 to 9, 11 and 14** are kept as recommended.

Merged. swim1 and walk1, who waited for this merge to edit `nav.ts` and `swim.ts`, are told.
