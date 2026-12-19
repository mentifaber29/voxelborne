# Round zone1: out of an outpost's or a bastion's zone at once

Branch `rework/phase-zone1` from main `7f651a3b` (24c3 merged), worktree `.worktrees/zone1` (`.env` copied, `node_modules` a
junction). Beside 24d2 (`gatherFood.ts`), 24c4 (`blazeCage.ts`) and mon1 (the water and monument files): none of their files
touched; `gatherFood.ts`'s `undergroundAt` (imported by `reflexes.ts` before) is passed into `outpost.ts` from `reflexes.ts`,
not imported there and not changed (section 6). Server jobs one at a time behind the CPU gate
(`tools/coordinator/gate.mjs`). Scratch, not committed: the session's scratchpad `zone1/` (the job scripts `seedTest.ts`,
`runSeed.sh`, `runTest.sh`, `modelRun.ts`, `runModel.sh`, the job chains `chain*.sh`; the tables `table.py` and
`modelTable.py`; the logs `*.log`; the
clara1 spawn's place `clara-spawn.json.gz`, recorded on the seed's server; the edit scripts `edit*.py`).

## 1. The case

The owner, 2026-12-08 (translated): "How does the bot behave about no-go zones when it more or less spawns in them? At the world's
spawn at the start of an End run, or when it goes into the Nether and the portal is by a bastion: does it leave at once? I had a
death by an outpost where it spawned and died shortly after; it should leave such areas as fast as it can, at once, above all at
the world's spawn."

The death: cloud batch clara1, run 05, "a pillager" at minute 6 (`docs/phases/hold1.md`); benny1's run 05 died in the same world
in its first minute. The seed (the owner, through the coordinator): 8076292985874565138. The traces are in the owner's bucket,
not on this PC; the world was read on a test server made with the seed (section 2).

What was there (read in the code, main `7f651a3b`):

- **An outpost's zone** (7q, 17a, 17a2, `outpost.ts`) forms from the outpost's target (a carved pumpkin on a hay bale) in sight
  within `SIGNS_FAR` (96), or from pillagers in sight within `SEEN_WITHIN` (48): two first seen `MEETINGS_APART_MS` (30 s) apart
  or `MANY_AT_ONCE` (4) at once. Radius 64 to 80. From outside, `goTo` into it is refused, paths cost more inside it, gatherFood
  and collect keep out of it, the flights take refuges outside it. **From inside, the only way out was the reflex
  `leave_outpost`, and only with a pillager within `LEAVE_FROM` (32)**, none at hand (3), not low, not within 15 s of a failed
  walk out. With no pillager near, the bot stayed and worked inside the zone.
- **A bastion's zone** (14e, 14l, 14r, 15k, `bastion.ts`) forms from its blocks in sight, a gilded blackstone or a brute; radius
  48 to 64. From inside every rule was "out of it, not deeper" (goTo, paths, searches, flights), and **nothing walked the bot
  out**. 14r: a portal in a zone is not blocked (the walk to it and the step in are allowed).
- **At the world's spawn** the body knows an outpost only by what it sees: `lookForPillagers` every `LOOK_MS` (1 s),
  `lookForSigns` every `SIGN_LOOK_MS` (5 s), in the `vanilla` profile from the eyes and in sight. Nothing makes the bot look
  round at the join; the model's first program comes after its first turns (z23a: 91 s).

## 2. The clara1 05 world, read

A test server on slot 8 made with the seed (`seedTest.ts`: the runner's `claimTestServer` with `seed` and `slots: [8]`, kept),
read with harness commands only (`locate`, the spawn point, a spectator reader bot of the harness), never the agent's bot:

- **The world's spawn** (0, 72, 0); a new player is put within some 10 of it: (0.5, 72, -4.5) for the drills' bot, (-6.5, 77,
  -3.5) for a reader, (9, 73, -7), (10, 75, 9), (8, 78, -3) and (-9, 71, -1) for the four model runs' bots (section 5.1).
- **The outpost**: `locate` gives (48, ~, 64), 80 from the spawn (a second one at (128, ~, -160), 206 from it). Its tower (144
  dark oak logs, x 34-46, y 76-93, z 51-63) has its middle at (40, 57), **73.1 from the new player**. The ground rises from the
  spawn (y 72) over a wooded hill (y 86 to 100 at 28 to 52 along the line) to the tower's foot (y 86 to 96).
- **No target piece** (no carved pumpkin on hay within 160): nothing can form 17a's zone from the outpost's blocks. Its 8 wall
  banners (y 89) are all hidden from the spawn (63 to 82 off, no line of sight from the new player's eyes nor from the world's
  spawn) and are not used anyway (17a2).
- **Its pillagers spawn close to the spawn.** The outpost's spawn override is its structure's whole box, and the pillagers first
  known near the bot (a pillager is sent to the client when it comes within its tracking range, so one first known at 33 off was
  spawned there) came into being on the hill between: (8.5, 90, 22.5), 33.4 off the start, 46.7 off the tower (spawn-b line rep 2,
  at 7.4 s); (11.5, 92, 32.5) (fix rep 4); (33.5, 97, 32.5) (spawn-a line rep 1). So the box reaches to some 27 of the new
  player's start. Over an hour of the server's natural spawning some 40 pillagers stood about the outpost and the hill (the
  drill's `known` lines); the lay case kills them before a model run, as a fresh world has few.
- **A look round at the spawn finds nothing**: no outpost block is in sight from there (the `look` case, from both the new
  player's and the world spawn's eyes). The zone can form only from pillagers seen, and they come one at a time.

## 3. The cause

Two things together, read on the world and the drill (section 5.1):

1. **The zone does not form.** In that world the line's zone needs two pillagers first seen 30 s apart within 48 and in sight
   (or four at once), as no target exists. In 12 reps of six minutes at the spawn (the model's first minutes' rhythm, section
   5.1) the line formed **no zone at all**; one pillager came into sight in one rep in three. A zone that never forms cannot be
   left, and the body's other zone rules (goTo, collect, gatherFood, the flights' refuges) never come in.
2. **A zone the bot is in held it only with a pillager within 32.** With none near yet the bot stayed and worked inside, as the
   brief read; at the spawn of a whole run that means the bot works at the edge of the outpost's spawn box until its pillagers
   come.

And at the bastion: nothing walked the bot out at all.

## 4. The change

One knob object, `zoneLeaveKnobs` in `outpost.ts`, every field on by default; `ZONE1=off` (the environment) turns all off: the
line.

- **`outpost`** (`outpost.ts` `leaveWanted`, `judgeLeave`, `leavePoints`, `leaveOutpost`): `leave_outpost` in a known zone
  **with or without pillagers about**. With none within `LEAVE_FROM`: only at the zone's height (not `SURFACE_BELOW` (4) or more
  under its floor: mining under it stays allowed, as `BELOW`'s rule), not with a mob at hand (`LEAVE_AT_HAND`), not low, and not
  again within `LEAVE_ALONE_AGAIN_MS` (60 s) of such a walk that did not get out. With pillagers about (7q's case) the way out
  is now the side away from them first (`leavePoints(..., awayFirst)`: the points whose way from the bot runs most nearly away
  from them, none whose way runs toward them while another is left). Above ground (`gatherFood.ts undergroundAt`, which
  `reflexes.ts` passes in as `below`: `outpost.ts` importing `gatherFood.ts` closed an import cycle, section 6) the zone's
  **column** counts as in it whatever its floor: a zone's floor is the lowest of what was seen, and pillagers seen on a hill put
  the valley beside it more than `BELOW` under it (the clara hill: seen at y 90 to 101, the spawn at y 72).
- **`firstDays`** (`zonesOf`, `lookForPillagers`): one pillager first seen before the world's day `PATROL_DAY` (5) forms the zone.
  A sighting now carries the world's day (`bot.time.day`, the client's count of the time of day). The rationale, the game's own
  rule: its patrol spawner walks no patrol before day 5 (and only by day), and a raid is the player's own doing; a pillager of
  the first days is an outpost's. In any random world, no world-fixed value. This is how the body can know the clara outpost soon
  enough: at its first pillager in sight, not at the second 30 s later.
- **`meantHold`**: neither walk out while the bot stays within `MEANT_HOLD_NEAR` (6) of the end of a walk the model meant into
  the zone (`goTo` with `{outpost: true}` or `{bastion: true}`, 14r's walk to the portal and its step in), `MEANT_HOLD_MS` (120 s)
  at most: the model's errand there is its own word.
- **`bastion`** (`bastion.ts` `judgeBastionLeave`, `bastionLeaveWanted`, `leaveBastion`): the new reflex **`leave_bastion`** in
  a bastion remnant's zone (not a fortress's, not a city's): the pathfinder's way to the nearest place `BASTION_LEAVE_PAST` (8)
  past its edge (`GoalOutOfZones`), `BASTION_LEAVE_MS` (40 s), stopped at low health. The walk digs as any walk and places no
  block (no scaffold, no tower): a reaction's blocks are `clean_up`'s to dig back (`tidy.ts`), and in the drill's walk back a
  block the walk out had set 14 off the portal took the bot back there, out of the hold, and out of the zone again (section
  5.3). Not before what saves a life, the flights and a fight at hand; not at low health (21b's heal hold and the flights, whose
  refuges are outside the zone); **not while `mc.enterPortal` runs** (the arrival's gold, lava cover and step out of the portal
  come first, `arrival.ts`); not by a meant walk's end (14r's walk back to the portal); not again within
  `BASTION_LEAVE_AGAIN_MS` (30 s) of a walk that did not get out.
- **`arrivalLook`** (`bastion.ts watchBastions`): for `ARRIVAL_LOOK_MS` (30 s) after the bot came into the Nether, the watcher's
  look for a bastion's blocks has `ARRIVAL_LOOK_RAYS` (20,000, the searches' look round) instead of `BLOCK_LOOK_RAYS` (6,000).
  The watcher's log of its looks (a temporary line, not committed) at the drill's arrival portal: every 4 s, 2 to 8 ms each;
  with 6,000 rays 0, then 1 brick for 17 s, the zone only when the model's first `pearlHunt` looked round (20,000 rays, 5
  bricks, 21 s); with 20,000 the watcher's own look saw 2 at once and 6 at 4 s: the zone at 4 s. This is the bastion's side
  of "the body must know the zone soon enough"; the outpost's is `firstDays`.

### Every line of `reflexes.ts` touched

- Line 147: the import of `bastion.ts` gains `BASTION_LEAVE_MS, bastionLeaveWanted, leaveBastion`.
- Lines 2333-2335: 7q's comment over `leave_outpost` gains "zone1: with none about too"; `leaveWanted` gets the time and the
  underground check, `leaveOutpost` the same check as `below` (`undergroundAt`, imported at line 119 before this round):
  ```ts
  // 7q: in a pillager outpost with pillagers about (none at hand): out of it, not after them (outpost.ts); zone1: with none about too.
  const leaveWhy = sealed ? null : leaveWanted(bot, hostiles, bot.health <= fleeAt(bot, hostiles), Date.now(), () => undergroundAt(bot));
  if (leaveWhy) return this.takeOver("leave_outpost", leaveWhy, 45000, (ctx) => leaveOutpost(ctx, { low: () => bot.health <= fleeAt(bot), below: () => undergroundAt(bot) }));
  ```
- Lines 2336-2338 (new, right after `leave_outpost`, so in the same place of the tick: after the life-saving reactions, the
  creeper's and the brute's flights, the group flights, 17a's pillager pair and `break_spawner`; before the ghast, the shooters,
  the low-health branch and `defend`):
  ```ts
  // zone1 (bastion.ts bastionLeaveWanted, the owner's word of 2026-12-08): in a bastion's zone, out of it at once, as from an outpost's.
  const bastionWhy = sealed ? null : bastionLeaveWanted(bot, hostiles, bot.health <= fleeAt(bot, hostiles));
  if (bastionWhy) return this.takeOver("leave_bastion", bastionWhy, BASTION_LEAVE_MS + 5000, (ctx) => leaveBastion(ctx, { low: () => bot.health <= fleeAt(bot) }));
  ```
- Lines 5275-5276: `RUNNING` gains `leave_bastion` (no shield raised beside it; the magma and hurting-block cuts skip it; it is
  among the reactions a floating floor lets go at once), with a one-line comment.

### Model-facing text

No tool description, prompt line or event word changed: the zone's own event ("outpost", "bastion") keeps its words. New
reaction words (the model reads them as a `reflex` event in the next result):

- `leave_outpost`'s why with no pillager about: "in the pillager outpost about (x, z), no pillager about yet: out of it at once,
  before they come (it spawns them day and night)". Its outcome is 7q's line as before.
- `leave_bastion`'s why: "in the bastion remnant's zone about (x, z) (`<what was seen>`): out of it at once, away from its middle
  (its brutes keep to it and come for a player they see within 16)"; its outcome: "out of / not out of the bastion remnant's zone
  about (x, z): A to B from its middle (its edge R) in N s[, stopped at low health][; why][; keep out of it: search and hunt
  elsewhere]".

The request snapshot and `apiReference.test.ts` are untouched (both pass in the full suite, section 6).

### The drills

- `src/body/zone1.itest.ts`: the cases `where` and `look` (the clara world read), `lay` (the clara spawn's place laid back from
  the place file, the mobs about killed, the time 0), `spawn` (a new player at the clara spawn, the model's first minutes'
  rhythm: 60 s standing, then `mc.collect("*_log", 24, {maxDistance: 40})` again after each cut, 3 s a turn, to 360 s or a death;
  natural spawning on; vanilla perception; `ZONE1_VISIT` adds one pillager with a crossbow at a place and second) and `site17a`
  (17a's z17b-s2 outpost laid on the tests' seed, its targets on hay; the bot started inside its zone 31 to 32 from the tower,
  east, south, west, north; the same rhythm).
- `src/body/zone1Bastion.itest.ts`: 14e's z13o-s4 bastion laid on the tests' seed, the arrival portal at the run's first look at
  it (44 from its middle), its plane north-south so that the step out (`portal.ts stepOutCell`, the first free cell of its
  order) is to the west, toward the bastion; the real trip by `mc.enterPortal` from a sky platform in the overworld; the brute
  that killed z13o-s4's bot at its home and two piglins at two other brutes' homes; 15a's kit with a golden helmet; 20 s with
  no program (the model's turn), then z13o-s4's own `mc.pearlHunt({pearls: 14, minutes: 8})` again after each cut, to 150 s.
  `ZONE1B_BACK=1`: one fix rep that, once out, walks back to the portal (`goTo` to a cell 2 west of its opening), stands there
  20 s and goes through. Three things of the drill were mended on the way: the portal first stood along x, the step out went
  north and the frame hid the bastion (no zone in the line's 150 s, the fix's at 131 s from elsewhere: the first two reps,
  not counted); a program called while a reaction ran started after the drill's cut (`runProgram` waits for the body to
  settle), so the drill cuts until the model's loop is over; and the walk back with a range of 1 once ended in the portal's
  opening and the bot was carried to the overworld while it stood there.
- `src/body/outpost17a.itest.ts` (one change): its fight cases, "outside an outpost" by their own word, keep `firstDays` off as
  they keep the zone's sight knobs off: their summoned pillager at day 0 would otherwise form a zone and the case would measure
  `leave_outpost`, not the fight.

## 5. Measurements

Line: `zoneLeaveKnobs` all off (`ZONE1=off`, or the drill's arm "line"); fix: all on. Each drill alternates which arm comes first
(rep 1 line first, rep 2 fix first, ...). Times are seconds after the rep's start (the join for a model run).

### 5.1 The clara1 05 spawn (slot 8, the seed 8076292985874565138)

**The drill at the spawn** (`zone1.itest.ts` case `spawn`): a new player at (0.5, 72, -4.5), 73.1 off the tower, the empty
inventory, full health, the morning (`time set 300`: day 0), natural spawning on, the outpost's pillagers within 200 of the tower
killed before each rep (as a fresh world has few); 60 s standing (the model's first turns), then `mc.collect("*_log", 24,
{maxDistance: 40})` again after each cut, to 360 s. `spawn-b` with the final code, 4 reps an arm:

| arm | rep | zone at | out at | bolts | lowest | died | nearest the tower | pillagers in sight within 48 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| line | 1 | none | - | 0 | 20 | no | 59.0 | 0 |
| fix | 1 | none | - | 0 | 20 | no | 53.7 | 0 |
| fix | 2 | none | - | 0 | 20 | no | 57.0 | 1 (326.5 s, 44 off, a glimpse under the 1 s look) |
| line | 2 | none | - | **6** | **14** | no | 73.1 | 1 (7.4 s, 33 off) |
| line | 3 | none | - | 0 | 20 | no | 58.5 | 0 |
| fix | 3 | none | - | 0 | 20 | no | 60.1 | 0 |
| fix | 4 | none | - | 0 | 20 | no | 56.6 | 0 |
| line | 4 | none | - | 0 | 20 | no | 57.4 | 1 (110 s, 46 off) |

`spawn-a` (2 reps an arm, a first version of the fix: the walk out alone, no `firstDays`, no column rule): no zone, no bolt, the
lowest 20 in all four; one pillager in sight in line rep 1 (87 s, 45 off, on the hill at (33.5, 97, 32.5)).

So in 12 reps at the spawn the line formed no zone at all, and the outpost's pillagers came into sight in one rep in three. Line
rep 2 is the clara case: a pillager the outpost spawned on the hill 33 off the start, in sight at 7.4 s, shot the bot six times
(20 to 14) through four flights and an `arm_up`, until `defend` killed it at 156 s with a wooden sword; one pillager is no zone on
the line, so nothing kept the flights off the hill.

**The visit** (`ZONE1_VISIT=8.5,90,22.5,7.4`, `REP_S` 180, 4 reps an arm): that rep's pillager again, summoned with a crossbow where
it was first known, at the same second; natural spawning on besides.

| arm | rep | zone at | the walk out | out at | bolts | lowest | died | nearest the tower | logs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| line | 1 | none | - | - | 1 | 17 | no | 73.1 | 18 |
| fix | 1 | 8.0 | 8.2 to 18.9 | 17.1 | 0 | 20 | no | 73.1 | 9 |
| fix | 2 | 8.0 | 8.2 to 19.0 | 17.1 | 0 | 20 | no | 73.1 | 14 |
| line | 2 | none | - | - | **5** | 17 | no | **41.5** | 14 |
| line | 3 | none | - | - | 0 | 20 | no | 60.3 | 24 |
| fix | 3 | 7.5 | 7.7 to 18.4 | 16.8 | 0 | 20 | no | 73.1 | 21 |
| fix | 4 | 7.5 | 7.7 to 18.4 | 16.7 | 0 | 20 | no | 73.1 | 14 |
| line | 4 | none | - | - | 0 | 20 | no | 55.9 | 24 |

- The fix: the zone at the pillager's first sighting, 0.1 to 0.6 s after the summon (zone (9, 23), radius 64, the bot 28.8 off
  its middle), `leave_outpost` "no pillager about yet" 0.2 s later, out of the zone 8.9 to 9.0 s after that (29 to 73 from its
  middle, to about (-14, 71, -46)); no bolt, the lowest 20, in all four. The pillager 33 off was outside `LEAVE_FROM` (32), so it
  was the walk out alone that took the bot away before it came. The collect afterwards kept out of the zone (9 to 21 logs
  against 14 to 24).
- The line: never a zone. In two reps of four the pillager came for the bot: rep 1 one bolt and a flight of 27; rep 2 five bolts
  in seven flights, and the flights' refuges went **up the hill into the outpost's spawn box** (90 to 115 s: (7, 88, 18), (3, 95,
  28), (-21, 99, 51), 41.5 off the tower), where nothing marked a zone for them.
- How soon the zone forms after the join at the clara spawn: on the line not at all while one pillager at a time comes (two
  first seen 30 s apart are needed); with the fix at the first pillager in sight (7.5 to 8.0 s after the start here).

**Real-model runs** (`modelRun.ts`: the clara spawn's place laid back and the pillagers about killed, then a whole run's eval on
that server, `EVAL_GIVEN_SERVER=8`, `--check`, capped at 480 s by `EVAL_MAX_SECONDS`; the eval's own join, a new player of a new
name each run). Two runs an arm (traces in the worktree's `runs/zone1-model/`, not committed):

| run | arm | the join | nearest the tower | zone at | walks out | bolts | lowest | died | model calls |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Zc1 (R408) | line | (9, 73, -7), 71 off | **35.7 at 163 s**, (29, 85, 23) on the hill | none | - | 0 | 20 | no | 12 |
| Zc2 (R409) | fix | (10, 75, 9), 57 off | 56.6 at the join | 215 s, (60, 32), one pillager | 3: 215 s 33 to 73 in 9 s; 2 more at the edge of a second outpost's zone (133, -120) | 0 | 20 | no | 9 |
| Zc3 (R413) | line | (8, 78, -3), 68 off | 60.2 at 132 s | late, (35, 32), two pillagers (told at 480 s, in gatherFood's result) | - | 0 | 20 | no | 7 |
| Zc4 (R415) | fix | (-9, 71, -1), 76 off | 57.4 at 153 s | 152 s, (34, 24), one pillager | 3: 152 s 21 to 73 in 13 s; 180 s and 192 s at its edge, 2 s each | 0 | 20 | no | 18 |

- No run was hurt: in eight minutes of each the outpost's pillagers did not reach the bot. The model went for the hill's stone
  in three of four (Zc1 `goTo({x:28, z:24})` and 33 s of mining at 36 off the tower; Zc4 `goTo` toward it at 144 s), which is how
  the cloud runs came to the pillagers.
- On the line Zc1 stood 36 off the tower, inside the outpost's spawn box, with no zone known; Zc3's zone came only from a second
  pillager, at the end of a gatherFood that had taken the bot far east.
- With the fix both runs knew a zone at the first pillager in sight and were walked out at once (21 or 33 from its middle to 73),
  then kept out: the model's next programs that came back to its edge were walked out again in 2 s. In Zc2 the second zone was a
  second outpost: `locate` from (133, -120) gives one at (128, -160) (the world has two outposts within 210 of its spawn).
- The model was told in plain words (`leave_outpost`'s why and outcome in the next result, and the zone's own event); it went on
  with its task elsewhere (gatherFood west and east).

### 5.2 An outpost at a start: 17a's place (slot 7, the tests' seed)

`zone1.itest.ts` case `site17a`: 17a's z17b-s2 outpost laid in place (its targets on hay bales; the tower's middle (71.5,
14120.5)), the bot started 29 to 32 from the tower, east, south, west, north in turn, no pillager about, the empty inventory, full
health, the morning (day 0), vanilla perception; 60 s standing, then the collect again after each cut, to 180 s. The server
spawns no pillager there (a first rep without help: none in 180 s, its structure not this world's), so the drill emulates the
outpost: one pillager with a crossbow every 15 s on the ground at a random spot of the structure's box (x 48-95, z 14097-14144),
while fewer than 6 are known within 80 of the tower (the clara outpost: 3 to 6 new pillagers known a minute about its spawn).
6 reps an arm:

| arm | rep | start, off the tower | zone at (its middle, from) | first walk out (kind) | out at | s in the zone | bolts | lowest | died | pillagers spawned |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| line | 1 | east 31 | 1.0 ((93, 14112), target) | 85.9 (7q) | 97.3 | 94 | **8** | **8.8** | no | 7 |
| fix | 1 | east 31 | 0.4 ((93, 14112), target) | 0.5 (alone) | 12.2 | 12 | 0 | 20 | no | 7 |
| fix | 2 | south 32 | 15.1 ((68, 14125), 1 pillager) | 15.3 (alone) | 31.3 | 16 | 0 | 20 | no | 6 |
| line | 2 | south 32 | 90.8 ((62, 14119), 2 pillagers) | 160.1 (7q) | 163.8 | 71 | 0 | 20 | no | 7 |
| line | 3 | west 29 | 0.3 ((91, 14102), target) | none | 62.7 (the collect's walk) | 61 | **7** | 12 | no | 8 |
| fix | 3 | west 29 | 0.9 ((91, 14102), target) | 1.0 (alone) | 3.8 | 3 | **5** | 12.5 | no | 12 |
| fix | 4 | north 29 | 0.1 ((88, 14104), target) | 0.3 (alone) | 12.6 | 12 | 0 | 20 | no | 6 |
| line | 4 | north 29 | 3.5 ((88, 14104), target) | 60.4 (7q) | 74.2 | 69 | **7** | **9** | no | 12 |
| line | 5 | east 31 | 3.0 ((93, 14112), target) | none | never | 176 | 0 | 20 | no | 6 |
| fix | 5 | east 31 | 3.1 ((93, 14112), target) | 3.1 (alone) | 14.8 | 12 | 0 | 20 | no | 6 |
| fix | 6 | south 32 | 45.3 ((58, 14129), 1 pillager) | 45.5 (alone) | 53.5 | 8 | 0 | 20 | no | 7 |
| line | 6 | south 32 | 155 ((88, 14104), target) | none | never | 28 | 0 | 20 | no | 7 |

- **The line**: 22 bolts in six reps (8, 0, 7, 7, 0, 0), the lowest 8.8, 12 and 9 in three; the bot stayed in the zone it knew
  61 to 176 s (two reps never out in 180 s), until 7q's walk out with a pillager within 32 (three reps) or the collect's own walk.
  In each rep with bolts the pillagers followed the bot out (rep 1: a pillager 2.6 off shot it six times while the flight was
  held, "no way away but into the open cave", until `arm_up` and `defend` killed it at 168 s).
- **The fix**: 5 bolts in six reps (one rep), the lowest 12.5 there and 20 in five; the walk out began 0 to 0.2 s after the zone
  (the alone walk in all six), out 3 to 16 s later. The zone came from the target in sight from the east, west and north starts
  (0.1 to 3.1 s) and from one pillager from the south (`firstDays`, 15 and 45 s; the line's south reps knew it only at 91 and
  155 s).
- **The west start** (rep 3, both arms shot): the zone's middle is the targets' (91, 14102), 20 east of the tower (17a's
  `middle`), so its west edge lies within some 25 of the structure's box; out of the zone 72 off its middle, the bot stood 23 west
  of the box, where the spawned pillagers came for it (the fix: out at 3.8 s, the first bolt at 39 s, five in all through four
  flights; the line: seven). Section 8, point 10.
- No death in either arm.

### 5.3 A bastion at a portal (slot 7, the tests' seed)

`zone1Bastion.itest.ts` (section 4): the bot comes through the portal 42 from the bastion's nearest middle (14e's z13o-s4
bastion, the zone's middle (-397, -1023) r 48), 20 s with no program, then z13o-s4's pearl hunt again after each cut, to 150 s.
4 reps an arm in the order line, fix, fix, line, line, fix, fix, line, on the final code; the line `ZONE1=off` (all five knobs
off: base main's behaviour). The first two reps of the drill (the portal along x, section 4) and the fix reps before
`arrivalLook` (zone at 20.4 s, then out at 26.8 s) are not counted.

| arm | rep | zone at | first walk out | out at | s in the zone | meetings | brute hits | nearest brute | piglin blows | lowest | died | nearest the middle | reactions |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| line | 1 | 21.3 | - | 139.2 | 111.5 | 0 | 0 | 26.5 | 0 | 20 | no | 30 | early_gear 1 |
| fix | 1 | 0.8 | 10.6 | 17.3 | 16 | 0 | 0 | 30 | 0 | 20 | no | 42.1 | early_gear 1, leave_bastion 1 |
| fix | 2 | 4 | 7.7 | 13.3 | 9 | 0 | 0 | 28.6 | 0 | 20 | no | 42.1 | early_gear 1, leave_bastion 1 |
| line | 2 | 20.8 | - | 141.1 | 113 | 0 | 0 | 25.7 | 0 | 20 | no | 29.6 | early_gear 1 |
| line | 3 | 21.1 | - | 144.6 | 115.5 | 0 | 0 | 27.4 | 0 | 20 | no | 42.1 | |
| fix | 3 | 4 | 7.6 | 13.3 | 9 | 0 | 0 | 22.4 | 0 | 20 | no | 42.1 | early_gear 1, leave_bastion 1 |
| fix | 4 | 4 | 4.1 | 17.2 | 12.75 | 0 | 0 | 26.9 | 0 | 20 | no | 42.1 | leave_bastion 1 |
| line | 4 | 21 | - | 74 | 50.75 | 0 | 0 | 25.7 | 0 | 20 | no | 30.6 | early_gear 1 |

(Times in seconds after the arrival; "nearest the middle" from the zone's middle, the arrival cell's 42.1.)

- **The zone at the arrival**: the fix knew it at 0.8 to 4 s (the watcher's own look with `arrivalLook`'s 20,000 rays: 4 to 6
  bricks seen), the line at 20.8 to 21.3 s, when the model's first program (the pearl hunt) looked round with its 20,000 rays
  (5 bricks; 16 in rep 4): until then the watcher's 6,000 saw 1. A model that starts its turn at once would know it as soon as
  the fix; one that waits (the drill's 20 s, a model's turn) does not.
- **The fix**: one `leave_bastion` a rep, 0.1 to 9.8 s after the zone (in three reps after `early_gear`, which runs at the
  arrival: point 14), out of the zone 13.3 to 17.3 s after the arrival, 9 to 16 s in it; the hunt then went on outside, never
  nearer to the middle than the arrival cell.
- **The line**: 51 to 116 s in the zone (out at 74 to 145 s, by the hunt's own walks), and in three of four reps the hunt went
  to 30 of the middle (29.6 to 30.6), 18 inside the edge.
- No brute came out to the portal in either arm within the 150 s (the nearest 22.4 to 30 off; a brute comes for a player it sees
  within 16): no meeting, no blow, no hit, the lowest 20 in all eight reps, no death. What the fix changes here is the time in
  the zone (9 to 16 s against 51 to 116) and how near the middle the bot goes (42.1 against 29.6 to 42.1).

**The walk back** (`ZONE1B_BACK=1`, one rep of the fix): the zone at 4.7 s, `leave_bastion` at 10.6 s (after `early_gear`),
out at 17.3 s, its end at 24.5 s ("31 to 56 from its middle (its edge 48) in 14 s"); then the drill's `mc.goTo` to the cell
2 west of the portal's opening (14r: a walk to the visit's portal is one meant into its zones, `withBastionAllowed`, which now
notes where it ended): the walk ok, the bot 0.8 off the portal's cell, **no `leave_bastion` in the 20 s it stood there**
(`MEANT_HOLD_MS`, 120 s, near its end), then `mc.enterPortal`: the step in ok, the bot in the overworld. `early_gear` ran once
more at the portal (doors, a crafting table set down by it) and took the bot nowhere. Passed.

Two earlier tries of the walk back are the reasons for two of the changes of section 4. In the first (`bastionBack2`, before
`arrivalLook`), the walk out had set a block 14 off the portal; once the bot stood at the portal, `clean_up` (tidy.ts) walked it
back there to dig it (39.8 to 47.5 s), 14 off the portal and so past the hold's 6 of the walk's end, still in the zone; a second
`leave_bastion` walked it out again, and the step in failed ("no portal in sight within 16 blocks"). Since then the walk out
places no block. In the second (`back3`), the drill's walk back with a range of 1 ended in the portal's opening and the bot was
carried to the overworld while it stood there (no leave in the time it stood); the drill now walks to a cell 2 off the opening.

### 5.4 13w's pillager in a desert (z13l-s7), line against fix (slot 7)

`pillagerDune13w.itest.ts` as it is (its fixture, one pillager with a crossbow at its stand, the bare bot where the run's first
arrow hit it, the run's `goTo` west again after each cut, 60 s a rep, the outpost's own pillagers killed as they come), 3 reps an
arm; the line `ZONE1=off`. Its world is at day 0, as the run's was at 6.1 min, so with the fix its one pillager forms a zone at
its first sighting (`firstDays`).

| arm | rep | arrows | lowest | health at the end | reactions | the end, off the pillager | in its sight |
| --- | --- | --- | --- | --- | --- | --- | --- |
| line | 1 | 6 | 15.5 | 15.5 | flee 6 | 8 | 95 % |
| line | 2 | 5 | 17.5 | 17.8 | flee 3, off_hurting_block 1 | 13 | 94 % |
| line | 3 | 7 | 13.2 | 13.2 | flee 10 | 8 | 95 % |
| fix | 1 | 4 | 17 | 17.5 | leave_outpost 1, flee 4 | 8 | 100 % |
| fix | 2 | 1 | 17 | 20 | leave_outpost 1, flee 1 | 12 | 95 % |
| fix | 3 | 1 | 17.5 | 20 | leave_outpost 1, flee 1 | 10 | 96 % |

- The fix: one `leave_outpost` a rep, before 13w's flights; 6 arrows in all against 18, the lowest 17 to 17.5 against 13.2 to
  17.5; no death in either arm. The pillager (its own AI, a crossbow) follows the bot: the end lies 8 to 12 off it in both
  arms, in its sight (the drill's last measures, unchanged by the fix).
- The drill's own comment ("one pillager seen once, no outpost zone") describes the line before this round; left as it is (not
  this round's file). Section 8, point 3.

### 5.5 The neighbours, one rep of the fix each (slot 7)

The neighbours' own drills as they are, the fix (the knobs' defaults), one rep of each case asked, one job after another.

- **7q** (`outpost7q.itest.ts`, its two cases):
  - `outpost`: alive, the lowest 18.4; the zone at 0 s (two pillagers summoned at O at once, the first seen: `firstDays`; 7q's
    own runs knew it at 35 s); `leave_outpost` alone at 1 s ("no pillager about yet": none known within 32 yet), out to 70
    east of O by 12 s; 2 pillager hits (`fight_shooters` at 14 s on the two that followed it out), none after the first
    meetings; 0 of 535 samples within 48 of O; the far animals 8 to 0; told once. **One check failed**: "the outpost's animals
    taken once it was known (9 to 4)", the count within 40 of O. The bot was never nearer than 59 to O after the mark (its
    track), and its programs killed 8 animals (3 chickens, 5 cows), as many as the far ones lost; the count by O falls as they
    wander (7q's record: "animals wander", the same check failed on 7q's own branch runs). The line and the fix once more
    beside it, both passed (below).
  - `night`: alive, the lowest 7.2; hits zombie 19, pillager 5, skeleton 6, spider 3; 5 flights; `go_below` once, below at the
    end: passed. Its single pillagers (one every 40 s about the bot, in a world at day 0) formed zones at their first sighting:
    `leave_outpost` three times (21 s and 223 s "no pillager about yet", 33 s with one 12.7 off), between the waves' fights.
    Section 8, point 12.

- **17a** (`outpost17a.itest.ts`, its eleven cases, the arm `fix`): all eleven pass, no death.

  | case | zone | zone1's walk out | hits | lowest | what else |
  | --- | --- | --- | --- | --- | --- |
  | seen | 30.7 s (the run's -134.8 s), from the target, (89, 14099) r 64 | - (the run's way replayed, no reflexes) | 0 | 20 | |
  | walk | 22.4 s, from the target | `leave_outpost` alone at 42.3 s, cutting the run's `gatherFood` (the case ends with its program) | 0 | 20 | the nearest 69.2 off the outpost |
  | collect | at the start (the run's sightings), then (89, 14108) from the target, the bot 65.8 off it | alone at 17.9 s, right after `defend` killed the pillager that came: 56 to 73 from the middle in 5 s | 2 arrows | 15 | 11 logs, all 72 to 80 off the zone's middle |
  | single | - (the fight cases keep the zone off, section 4) | - | 0 | 17 | killed at 3.3 s |
  | pair | 16.1 s, from the target near (the bot fled into the outpost first, 1.4 off its middle, no zone known yet) | alone at 26.5 s, after the second flight | 0 | 20 | |
  | shield | - | - | 3 arrows | 16.4 | killed at 10.8 s |
  | cover | - | - | 1 arrow | 6 (its start) | `take_cover` ran 26 |
  | zombie, skeleton | - | - | 0; 1 arrow | 17; 14 | killed at 3.3 s; 3.1 s |
  | zombieIron, skeletonIron | - | - | 0; 2 arrows | 17; 12 | killed at 6.6 s; 6.4 s |

  The fight cases ran as before (no zone, no `leave_outpost`). In `walk`, `collect` and `pair` the zone the bot stood in was
  left at once by the walk out alone, where 7q's rule needed a pillager within 32. One thing seen in `walk`: the case stopped
  the reflexes 2 s after `leave_outpost` began, and its end reads "did not end at its time limit (an await in it ignored the
  abort)": `walkOut`'s walk (7q's, `nav.ts runGoal`) did not let go within the reflexes' 2 s grace. Section 8, point 13.

- **14e** (`bastion14e.itest.ts`, z13o and z13p, the arm `fix`): passed, no death.
  - z13o (the pearl hunt from (-365.7, 69, -1033), 150 s): the zone at 0.6 s ((-397, -1023) r 48, 13 blocks), as 14e's fix
    (0.3 to 0.8 s); **`leave_bastion`** at once, out at 6.2 s; no meeting, the brute never nearer than 31.5, the middle 43.3,
    never within 8 of the box; the hunt then **walked 261 blocks** (14e's fix: 1 to 10, its walks north across the lava stream got
    nowhere from inside the zone), to (-337, 71, -1039); no enderman killed, no pearl, in the 150 s.
  - z13p (the fortress search north from (109, 68, 2671), 180 s): the zone at 12 s ((141, 2639) r 48, 9 blocks; 14e's fix
    10.8 to 12.1 s); `leave_bastion` once, out at 22.5 s; no meeting, the brute never nearer than 38.7, the middle 37.7 (14e's
    fix 32.4 to 32.5), 3 s within 8 of the box; the search on west and north past the bastion's corner, 370 walked.
  - Once more on the final code (the walk out without blocks, `arrivalLook`), one rep: z13o the zone at 1.1 s, out at 5.6 s, the
    brute never nearer than 31.5, the middle 43.3, 305 walked (to (-357.5, 91, -1105), 72 north); z13p the zone at 12 s, out at
    22.7 s, the brute 36.3, the middle 37.7, 3 s within 8 of the box, 339 walked; one `leave_bastion` each, no meeting, passed.
- **14r** (`portalZone14r.itest.ts`, from the north, the arm `fix`): the walk home to the portal in the fortress's zone without
  the flag, at the portal at 16.3 s, 4.2 off its cell. The first rep **failed one assert**, "no fortress zone acting during the
  walk (north)": 1. Run again with its log, twice: with zone1 on (at 15.8 s, zones while walking 0: passed) and with
  `ZONE1=off` (15.6 s, 0: passed). In all three the program was cut at 2.3 s by `nether_gold` (no golden helmet in the Nether)
  and then `early_gear` (a new shield, the kit's at 19 %), whose walk to set a table down runs while the drill's program
  still waits; the drill counts the fortress zone whenever the pathfinder moves then. Neither reaction is a zone's, and with
  zone1 off the same cut came at the same second: the fail is the drill's count over another round's chore, not this round's
  (14r's own rep reached the portal at 9.0 s with one program, before those chores cut it).
  Once more on the final code, one rep: at the portal at 16 s, 4.2 off its cell, 2 programs, 42.6 walked, zones while walking 0:
  passed.
- **15k** (`ancientCity15k.itest.ts`, `cityGoTo`, the arm `fix`): passed; no city zone formed in that case (0 city blocks
  seen, a shrieker), `leave_shriekers` once, no warden, 158 walked. `leave_bastion` acts on no city's zone (section 7).
- **The 7q outpost case again**, the line (`ZONE1=off`) and the fix, one rep each:

  | arm | zone at | the first walk out | hits (after the first meetings) | within 48 of O | animals by O: mark, end | the far ones | result |
  | --- | --- | --- | --- | --- | --- | --- | --- |
  | line | 36 s (two pillagers 30 s apart) | 37 s, 7q's (a pillager 14.6 off) | 4 (2) | 4 of 309 | 9, 9 | 8 to 2 | passed |
  | fix (the first) | 0 s | 1 s, alone | 2 (0) | 0 of 535 | 9, 4 | 8 to 0 | the animals' count failed |
  | fix (again) | 1 s | 1 s, alone | 4 (0) | 0 of 379 | 9, 8 | 8 to 1 | passed |

  The fix knows the zone at the first pillager in sight, is out of it before the first meeting, and takes no hit after it. The
  first fix rep's loss by O was not the bot's (never within 48 of O, its kills as many as the far ones lost), and in the second
  the count held.

## 6. Tests

- `npx tsc --noEmit`: clean (last on the final code, after the full suite's last run).
- The unit tests of the decisions: `src/body/outpost.test.ts` (`zonesOf` with `firstDays`, `judgeLeave` alone, at the zone's
  height and under it, after a failed walk, at hand, low; `leavePoints` away first; `meantHolds`; `leaveWanted` with the
  underground check above, below and throwing) and `src/body/bastion.test.ts` (`judgeBastionLeave`: a bastion's zone only, not
  low, not at hand, not during `mc.enterPortal`, not by a meant walk's end, not again after a failed walk): all pass.
- The full unit suite, `npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, no killing timeout:
  - first on commit 14a16be6: 4,919 tests, 4,892 pass, 22 fail. 20 of the fails were files that did not load: `outpost.ts`
    then imported `gatherFood.ts` for `undergroundAt`, which closed a cycle through `bareCave.ts` (its `ROOF_SOLID` read before
    its initialization). Fixed in 6d7c58f3: `reflexes.ts` passes the check in (`below`), `outpost.ts` imports nothing new. The
    failed files again: 131 of 131 pass.
  - then on 6d7c58f3: **5,030 tests, 5,023 pass, 2 fail, 5 skipped**. The two fails are `src/brain/town/managers.test.ts`
    ("the site managers are started once ...", "a manager whose process ends badly ..."): on this Windows PC the managers'
    child processes end "(SIGINT)" where the tests wait for an ordered end; the same two fail when the file runs alone. This
    round changed nothing under `src/brain`, and the failures are about process ends, not the body.
  - The request snapshot ("OpenAI requests stay byte for byte ...") and `apiReference.test.ts` (the prompt's references and its
    budget) pass; neither was touched (no tool, prompt or API line changed).
- After the last code changes (the bastion walk without blocks, `arrivalLook`): `npx tsc --noEmit` clean; the 87 unit test files
  that import `bastion.ts`, `outpost.ts` or `reflexes.ts` (`grep` over `src/**/*.test.ts`): 539 tests, 539 pass; and the full
  suite once more on the final code, no killing timeout (2,508 s): **5,030 tests, 5,023 pass, 2 fail, 5 skipped**, the same two
  `managers.test.ts` cases as above and nothing else. The request snapshot and `apiReference.test.ts` pass there too.

## 7. Reading the other zones (14l, 8g, 15k)

- **14l, a fortress's zone after all the rods**: not held inside. `pearlHunt.ts` `leaveFortress` walks a hunt that begins inside
  one out of it (`GoalOutOfZones`), and the zone does not act during the cooloff that runs until the bot is outside
  (`bastion.ts fortressCooling`, the owner's word: "a small cooloff of 5 minutes or so can run until he is outside"). The rods
  done, the bot leaves the fortress by the hunt's own walk; left as it is. `leave_bastion` acts on a bastion's zone only
  (`zone.kind === undefined`).
- **8g, a spawner's reach**: no zone that holds the bot. A spawner in sight is told once (`spawners.ts`) and the reflexes put it
  out of action (`break_spawner`, the owner's "spawners broken, not locked"); a farm the model names is left be. Nothing keeps the
  bot in its reach; left as it is.
- **15k, an ancient city**: not built. Its zone lies in the deep dark under y 0, and the way out of it is a walk of a hundred
  blocks and more across the sculk, which is the shriekers' (a walk is a shrieker's trigger: 16f's `leave_shriekers` leaves their
  reach quietly after the first warning). A walk out at once from wherever the bot finds itself in a city is no rule that fits
  without a new mechanism (a quiet way out); 15k's "not deeper" stays (`outOfCities`). Recommendation in section 8.
- **The world's spawn**: the outpost watcher's sight is all round (`entityInSight`, `blockInSight`: a line of sight from the eyes
  within the reach, no frustum), so what a player would see by looking round at the join the body notes within a second
  (pillagers, `LOOK_MS`) or five (the outpost's blocks, `SIGN_LOOK_MS`) whatever way the bot faces. No look round is added: at the
  clara spawn nothing of the outpost is in a line of sight (section 2), and a turn of the head would not change it. What made the
  body late there was the rule that two pillagers are needed (`firstDays`).

## 8. Open points, each with a recommendation

1. **An ancient city's zone (15k) has no walk out.** Recommendation: leave it so. The way out of a city is a long walk across
   the sculk, the shriekers' trigger, and 16f already leaves their reach quietly. If the owner wants it, a later round could walk
   out by the bot's own way in (its trail), quietly, behind a knob of its own.
2. **`MEANT_HOLD_MS` (120 s) and `MEANT_HOLD_NEAR` (6).** A model that means to go into a zone (`{outpost: true}`, `{bastion:
   true}`, 14r's portal) is let be there for two minutes while it stays near where its walk ended; it moves on, and the leave
   comes back. Recommendation: keep; measured in the unit tests and the bastion drill's walk back (section 5.3).
3. **`firstDays` and the drills that summon one pillager at day 0.** The 17a fight cases keep it off (section 4); 13w's drill
   (z13l-s7: an outpost's pillager in a desert at minute 6, day 0) now forms a zone at its first sighting and `leave_outpost`
   runs before 13w's flight (section 5.4). Recommendation: keep: 13w's pillager was an outpost's (its run's outpost 35 to 55
   north), as the clara one was.
4. **`SEEN_WITHIN` (48).** At the clara spawn the pillagers that came were seen at 33 to 46; one at 44 was in sight for less
   than the watcher's 1 s look (spawn-b fix rep 2). Recommendation: keep 48 (7q's); a wider reach would form zones from the far
   side of a valley.
5. **The words "no pillager about yet" with one 33 off.** The rule is "none within `LEAVE_FROM` (32)"; a pillager just past it
   reads as none. Recommendation: keep the words (they say what the rule does), or a later round names the nearest one seen.
6. **The zone event's "1 pillager met here over 1 min"** for a zone of one pillager seen in the first days: 7q's words for a
   zone of meetings. Recommendation: keep them (no event word changed in this round); a later round may say "a pillager seen in
   the world's first days" if the model misreads it. None of the four model runs did.
7. **A pillager of day 5 or later** (a patrol's) still forms no zone alone, as before. Recommendation: keep.
8. **The model's programs touch a zone's edge again after a walk out** (Zc2 and Zc4: two more walks of 2 s each, 63 to 73 from
   the middle). Recommendation: accept; the walk out is short and the refusal of a goTo into the zone is the model's guide.
9. **17a's outpost on the tests' seed spawns no pillager** (the drill's first rep without the emulation: none in 180 s; 20,949
   cells differed when the site was first laid on slot 7). The drill emulates the outpost's spawning (`spawnBox`).
   Recommendation: keep the emulation for any drill on that place.
10. **A zone off the structure's middle.** 17a's zone has its middle on the outpost's blocks seen (the targets), which can lie 20
    off the tower; the walk out ends 8 past the edge (72 off the middle), and on the far side that can be some 23 from the
    structure's box (17a's west start: both arms shot, the fix 5 bolts, the line 7). Recommendation: keep it for this round (no
    death, fewer bolts than the line); if a run shows it, a later round can let the walk out end further out on the side of the
    tower, or count the tower's own blocks in the middle.
11. **The slots.** The runner's own pick (`npm run test:file -- --keep`) takes the first slot with no lock; the round pinned its
    slots instead (`seedTest.ts`): slot 8 for the clara seed (a free slot of another seed would have its server replaced), and
    slot 7 for the tests' seed once slot 6 was taken by walk1 (all eight slots were up; 7 had no lock and the tests' seed, so it
    was reused as it was, as `--keep` does). Recommendation: none needed beyond naming them (section 9).

12. **`firstDays` and pillagers that are no outpost's in the first days.** The game walks no patrol before day 5, but a raid
    can come earlier (a player's Bad Omen carried into a village), and the drills summon single
    pillagers at day 0 (7q's night, 13w): each forms a zone at its first sighting, and the bot walks out of it. Recommendation:
    keep. A raid's pillagers are as deadly as an outpost's and the walk out is short; the drills that mean a pillager outside
    an outpost turn the knob off, as 17a's fight cases now do.

13. **`leave_outpost`'s walk, aborted 2 s after its start, ended by the grace** (17a's `walk` case: the drill stopped the
    reflexes then). The walk is 7q's `walkOut` on `nav.ts runGoal`, the flights' too, and the same end is known of them
    (`flightHang9m.itest.ts`). Recommendation: leave it to the grace (`REACTION_GRACE_MS`, 2 s), which exists for it; this
    round makes the walk out more frequent, so if a trace shows a reaction held up behind it, a later round looks at runGoal's
    abort.

14. **`leave_bastion` waits for a chore under way.** At the drill's arrival `early_gear` (a spare pickaxe, doors) ran from 0.8 s
    in three of the four fix reps and in the walk back's, and the walk out began when it ended: 3.6 to 9.8 s after the zone
    (7.6 to 10.6 s after the arrival), against 0.1 s in the rep without it (section 5.3). Recommendation: keep; a chore is a
    few seconds, and a brute or piglin at hand brings the flights and the fight before either.
15. **What the arrival look sees.** With 20,000 rays the drill's portal saw 4 to 6 of the bastion's bricks where 4 make a zone; a
    portal whose step out faces away, or a wall between, still hides it until the model's first look round or the first walk
    (the portal along x: the frame hid it). Recommendation: keep the look as it is (2 to 8 ms a look) and not look round on
    the bot's behalf; a run that shows a portal in a zone not known would be the evidence for more.

## 9. Test servers kept

Both left up as the runner's `--keep` leaves them (no job holds them; `npm run test:servers` lists them so):

- **Test server 8**, ports 25808 (game) / 25908 (RCON), seed **8076292985874565138** (the clara1 05 world), made by this
  round. Its world: the clara spawn's place (laid back from the place file before each drill rep and model run) as the last
  model run (Zc4) left it, the players of the reader, the drills and the model runs in its player data, and whatever the
  outpost spawned since. Keep it for a later look at the clara spawn; it is no saved world of a run.
- **Test server 7**, ports 25807 / 25907, the tests' seed `mcagent-eval`, taken over as it was (up, no lock) once slot 6 was
  walk1's. Its world holds 17a's z17b-s2 outpost and the forest round it (laid by `site17a`, as 17a's drill lays them), 14e's
  z13o-s4 bastion with the round's arrival portal along z at (-366, 69, -1033) in the Nether and the overworld's platform and
  portal at (-2928, 201, -8264), 13w's dune, 7q's platform and 14r's and 15k's places, each as its drill left it. The
  forceloads the drills add are removed by their own `after` hooks; the runs stopped by hand (three of the bastion drill's,
  the first `site17a`) did not reach theirs, and the later runs of the same drills removed the same areas at their ends.

## The coordinator's review

The round's base was main `7f651a3b`. The review checked the branch as committed (`281f3c33`), then merged main into it (`d1c30417`). By then main had 24d2, 24c4 and drw1. The merge gave no conflict: drw1 changed no line of `reflexes.ts`.

- `npx tsc --noEmit` is clean after that merge.
- **Unit tests:** 539 of 539 across the 87 files that import `outpost`, `bastion` or `reflexes`, `outpost.test.ts` and `bastion.test.ts` among them.

### The code read
- **`reflexes.ts`:** only the zone lines, as the record names them:
  - the `bastion.ts` import;
  - `leave_outpost`'s call with the time and the underground check;
  - the new `leave_bastion` take-over right after it;
  - `leave_bastion` in `RUNNING`.

  Both walks out come after the life-saving reactions and the fights at hand (`LEAVE_AT_HAND`).
- **`zoneLeaveKnobs` (`outpost.ts`):** all fields on; `ZONE1=off` gives the line.
  - `firstDays`: the sighting stores `bot.time.day`. mineflayer computes it as the world's time of day over 24,000, the same count the game's patrol spawner reads (`getDayTime() / 24000`, no patrol before day 5). Sleep advances it as in the game.
  - A zone of one pillager seen in the first days is centred on that pillager.
  - 17a's fight cases keep `firstDays` off.
- **`meantHold`:** within 6 of the end of a walk the model meant into a zone, for 120 s at most. It covers `{outpost:true}`, `{bastion:true}` and 14r's walk to the visit's portal; the drill's walk back passed.
- **`leaveBastion`:**
  - It walks on a copy of the movements with no towers and no scaffolding blocks, so it places no block.
  - It does not run while `mc.enterPortal` runs.
  - The movements' copy still lets the pathfinder break blocks. `gold_block` and `gilded_blackstone` are not in `blocksCantBreak` (nav.ts `PROTECTED_BLOCKS`), and breaking them angers piglins. The same holds for every walk in a bastion before this round. Open point A.

### Server test
Behind the gate, on test server 1 (kept by an earlier job, none on it then; it stays up):

1. `zone1Bastion.itest.ts`, `ZONE1B_ARMS=fix ZONE1B_REPS=2`:
   - both alive, lowest 20;
   - zone at 5.4 and 4.6 s, out at 13.5 and 13.1 s (in the zone 7.8 and 8.3 s);
   - nearest the middle 42.1, brute hits 0, piglin blows 0.

   This agrees with the record's 5.3.
2. `zone1.itest.ts` `site17a`, `ZONE1_ARMS=fix ZONE1_REPS=2`:
   - **Rep 1, east start:** zone at 0.4 s (the target), out at 12.3 s, 0 bolts, lowest 20.
   - **Rep 2, south start: died at 113.5 s, 12 arrows.**
     - The zone came at 1.4 s from one pillager (`firstDays`, its middle (46, 14137)), and the walk out began at 1.5 s and was out at 11 s, 30 to 72 from that middle.
     - From 21.6 s the outpost's emulated pillagers followed it, 65 off the tower and out of every zone.
     - The bot carried no weapon and no food (the drill's empty inventory). `arm_up` had 2 planks.
     - The flight held about 25 times between 39.5 and 92.7 s: "no way away but into the open cave, out of gear for it: held; no pillar here: none of them within 16".
     - Meanwhile a pillager 7.2 to 7.5 off shot it from 20 down to 7.8. `take_cover` came at 7.8 and got 4 blocks; at 102.9 the flight ran, and three more bolts killed it.

**The death's cause** is 17e's cave lock in `reflexes.ts` (about 8820):
- Where no refuge outside an open cave is left, the flight is held.
- `outOfReachAfterStalls` acts only with a mob at hand, so a shooter 7.5 off leaves the bot standing in its line of fire.

That is a "0 blocks" end, which the owner's flee rule forbids. The record's line arm met the same hold in 5.2 rep 1 ("a pillager 2.6 off shot it six times while the flight was held"), so it is no new mechanism of this round. The round's change got the bot out of the zone in 11 s as meant. What the zone of one sighting does not hold back is the outpost's pillagers coming out after the bot (point 10 of the record).

**The decision:** the round's measurements stand: line 22 bolts against fix 5 in six reps each, and at the bastion 51 to 116 s in the zone against 9 to 16 s. Merged. The flight's hold under fire from a shooter becomes a round of its own (`held1`), with this rep's place as its case.

### Model-facing text
New reaction words of `leave_outpost` (no pillager about) and `leave_bastion` (its why and its outcome), as the record says. No tool, prompt, API line or zone event word changed, and the request snapshot is unchanged. Watch them in z25.

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Points 1 to 15** are kept as recommended. Point 10 (a zone's middle off the structure) now has the review's rep 2 beside the west start. It goes to `held1` as context: the hold killed there, not the zone.
- **Point A (the review's):** the walk out of a bastion may break gold blocks or gilded blackstone. No run or drill showed it. It is a candidate: add those blocks to `blocksCantBreak` in the Nether.

Merged.
