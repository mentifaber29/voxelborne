# Round swim1: across water the bot swims as a player does

Branch `rework/phase-swim1` from main `7f651a3b` (main merged in at drw1's merge `e7dcc2a0`, mon1's `1a5875dc` with zone1 and
rcl1, walk1's `4ccac5ba`, drw2's and rcl2's `1343d27c`, and mrg2's `d2cb9f5a` with shaft1, frame1 and pvp1, and held1 at the end), worktree
`.worktrees/swim1`
(`node_modules` a junction). Server tests one job at a time behind the CPU gate (`tools/coordinator/gate.mjs`), beside mon1,
drw1, zone1 and walk1: the first jobs with `npm run test:file -- --keep`, then (after it took another round's kept server
twice, section 6) by a scratch runner, `testOn.ts`, which does `npm run test:file`'s own steps on test server 6 only.
Scratch, not committed: the session's scratchpad `swim1/` (the offline physics sims `sim.mjs`, `run1.mjs` to `run6.mjs`;
the table `table.py`; the scratch trees `tc/` and `td/` of 4.2 and 4.3; the drills' outputs `*-run.txt`, `*-flee.txt` and
their per-tick samples in `line/`, `fix1/`, ...).

## 1. The case

The owner's word of 2026-12-08: "often, when he wants to go somewhere across water, he doesn't swim at all, but moves along
very slowly at the water's surface ... he basically can't flee as soon as he's in the water, because he's so slow". Across
water a player sprint-swims, in the swimming pose just under or at the surface, at 3.9 b/s (4o measured it, `SPRINT_SWIM`); the
bot floats at the surface at walking pace, above all in a flight.

## 2. The cause, measured on the line

`src/body/swim1.itest.ts` (new): a channel of still water laid in the sky (a platform walled with barrier, no way round), the bot
3.5 before it on the near bank, the run's kit (cobblestone to bridge with, iron armour but the helmet, a shield, a sword, food,
a door), one program as a model writes it, the reflexes on, six reps. Each rep one MEASURE line: arrived (on the far bank's
ground) and when, the seconds with the feet in water and the blocks a second there, the time in the swimming pose (the
client's, and the server's pose as it sends it in the bot's own entity data), the lowest air and the air reactions, the
server's corrections (position packets: rubber bands), the blocks placed, the hurts.

The line (`SWIM1_ARM=line`, the base `7f651a3b` itself, test server 4):

| Drill | Across | Arrived | In water | b/s in water | Pose | Air | Corrections, placed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| river-5 (goTo a block, 3 deep) | 6 of 6 | 2.89 to 2.99 s | 1.8 s | 2.3 | 0 | 20 | 0, 0 |
| river-7 | 6 of 6 | 3.63 to 3.70 s | 2.5 s | 2.4 | 0 | 20 | 0, 0 |
| river-12 | 6 of 6 | 6.14 to 6.20 s | 5.0 s | 2.2 | 0 | 20 | 0, 0 |
| sea-12 (10 deep) | 6 of 6 | 6.16 to 6.24 s | 5.0 s | 2.2 | 0 | 20 | 0, 0 |
| sea-30 | 6 of 6 | 17.55 to 19.20 s | 12.9 s | 2.2 to 2.3 | 0 | 20 | 0, 0 |
| sea-12-xz (goTo by column) | 6 of 6 | 6.18 to 6.24 s | 4.8 s | 2.3 | 0 | 20 | 0, 0 |
| sea-30-xz | 6 of 6 | 17.90 to 18.45 s | 16.8 s | 1.7 to 1.8 | 0 | 19 | 0, 0 |
| shallow (a pool 1 deep, 10 long) | 6 of 6 | 4.66 to 4.69 s | 3.5 s | 2.6 | 0 | 20 | 0, 0 |
| collect (river 7, logs only on the far bank) | 6 of 6 | 3.65 to 3.70 s | 2.5 s | 2.4 | 0 | 20 | 0, 0 |
| bank1 (river 7, the far bank one over the water's top) | **2 of 6** | 28.5, 33.3 s | 35 s | 0.0 to 0.2 | 0 | 15 | 0, 2 (a step each) |
| drowned-12 (river 12, a drowned 3 beside the way) | 0 of 6 | (the flight's reflex cut the program at the edge) | | | 0 | 20 | 0, 0 |

Never once the pose, on any way; no rubber band, no air lost. The three places the brief named, and what each costs:

1. **The pathfinder's ways through water: the owner's case.** Every goTo to a block across open water (rivers, the sea, a
   gathering's walk: `collect`) and every flight that walks by the pathfinder. The plugin's follower holds forward and jump in
   water and lets go of the sprint (mineflayer-pathfinder's `monitorMovement`); the body bobs a whole block at the surface
   (the samples: the feet from 0.2 under the top cell's floor to 0.84 over it, out of the water at each bob, sprinting in the
   air of each hop) at 2.2 to 2.4 b/s, 57 % of a player's swim. Cost: river 12 in 6.2 s where a player swims it in 4.4, sea 30
   in 18.7 s for 12.9 s of it in water.
2. **`swimWorse` sends a goTo back to the pathfinder** with a drowned or a guardian within 8 of the way (and the rest of its
   list). The pathfinder's way is place 1's float: the same 2.2 b/s, no worse. Its cost is place 1's.
3. **`swimAcross`** (a goTo by column with 8 or more of water on the line, `SWIM_ACROSS_FROM`): legs of 20, each a swim of its
   own (`goUnderWater` with `preferSurface`: the swim's own steering, jump held at the surface) to within 3 of the leg's end,
   a stop there, and before each leg a wait for 19 of 20 air with jump held (6 s at most). sea-30-xz: 1.7 to 1.8 b/s, the
   slowest of the three; its breath waits were short (the head stays out: the lowest air 19), the cost is the steering and
   the legs' stops. The flight's swim (`waterThreats.ts` `fleeDrownedLegs`: `goUnderWater` with `preferSurface` to land
   within 28, else `swimAcross`) is this steering too.

Two things kept the pose away, the second the one that makes the first not a key alone:

- **Nothing asked for it on those ways.** The pose is the swim's own under water only (`wantSwimming` from `followSwim`'s
  branch under water and `swimToward`): the plugin lets go of the sprint in water, the swim's surface steering holds jump.
- **The body could not hold the pose at the surface.** `underwater.ts` `enableSwimming` (4o) ended the pose when
  prismarine-physics' water box (the 1.8 box from 0.4 over the feet to 1.4) left the water: at the feet 0.6 over the top
  cell's floor. The game keeps it while the pose's own box (0.6 high) is in water (the game's swimming check: sprinting and
  in water, the pose's box shrunk by 0.001): to 0.89 over a source's floor. Between the two the swimmer's eyes (0.4 over the
  feet in the pose) are out of the water as the game counts them (0.6 and over), and a sprinting swimmer feels no pull down
  and, looking level, keeps its height (the speed up or down goes
  toward the look's). So a player lies at the surface, its eyes out, at the full 3.9 b/s with the full air; the line's body
  lost the pose there and sank, and a stroke offline with the line's rule dove again and again, 2.75 b/s, in the pose 67 % of
  the time (`swimFast.test.ts`).

## 3. The change

### 3.1 The knobs

`swimFastKnobs` in `src/body/swimFast.ts`, all on by default; all off is the line (`SWIM1_ARM=line` in the drill;
`SWIM1_ARM=fixnd` all on but `drowned`):

| Knob | What it turns |
| --- | --- |
| `pose` | `enableSwimming` keeps and begins the pose as the game does (3.2) |
| `walks` | the stroke on the pathfinder's ways across open water (3.3) |
| `ownSwim` | the stroke on the swim's own surface steering (`swim.ts`: `followSwim`, so `swimAcross` and the flight's legs) (3.4) |
| `breath` | `swimAcross` waits for air before a leg only when the air is low (3.4) |
| `drowned` | no stroke toward a drowned close ahead (3.5) |
| `hitEnds` | the server's end of the sprint (a sprint stroke at a mob) ends the stroke's sprint and pose (3.5) |

### 3.2 The pose as the game has it (`underwater.ts` `enableSwimming`, `pose`)

- The pose lasts while sprinting and the pose's box is in water (`poseInWater`: a water cell in the 0.6 box whose fluid's top
  reaches the box's floor, the game's test), not prismarine's box.
- It begins with sprinting, the feet's cell water and the eyes in water at the eyes of the pose the server has: 1.27 with
  shift held (mineflayer sends shift as `player_input` on 1.21.6 and over, so the server crouches the bot), else 1.62; by
  `eyeWater` (the game's probe a ninth under the eyes, the fluid's height), where the line looked at the eye cell's block.
- A tick that prismarine moved in the air while the pose's box was in water at its start (the band 0.6 to 0.89) is set to
  the game's water tick: its velocity from the tick's start (the push 0.02 by the input, the drag 0.9 across and 0.8 up and
  down, no pull: `waterTickVelocity`), `isInWater` set, and the air's larger push on the move (0.026 sprinting) taken back
  where the move was free (`airPushOver`), so the body goes at the game's 3.92 b/s, not 3 % over. The start of each tick is
  kept by a wrapper of `bot.physics.simulatePlayer` (`recordSwimTicks`), by the velocity object the tick applies (a preview's
  is another object), and only while the bot swims.
- The 0.9 drag and the lifted pull apply as before on the water's ticks; the look's steering as before.

### 3.3 The stroke on the pathfinder's ways (`swimStroke.ts`, `walks`)

`installSwimStroke(bot)`: a physicsTick listener after the plugin's own and nav's (setupNavigation installs it after its
listener; the plugin's follower sets its keys first each tick, the stroke's come after, and the lava guard settles the keys
once at the tick's end, so the follower's jump and the stroke's let-go in one tick send nothing). While the plugin walks (a
live path, forward held):

- **Where** (`waterStretch`, `surfaceOver`): the body's column is still water open to the sky (no flowing or falling water,
  no bubble column, no block box in it, two open cells of air over the top: no roof to lie under; 4o's swim under a ceiling
  and the flooded caves stay the line's), and the path's next nodes are float nodes at that surface (8k's `floatCell`). The
  stretch is the horizontal way through such nodes from the body; it ends at the first node that is not (the bank, a node
  under water) or with the path.
- **When**: it begins with `STROKE_FROM` (4) left, lets go `STROKE_EXIT` (1.5) before the stretch's end, so the plugin's
  float and the game's lift out of the water take the bank as before. Offline the stroke is faster from 4 on (5 blocks: 1.90
  against 2.15 s; 12: 3.65 against 5.15; 30: 8.10 against 12.85). It begins only where the water is two deep (`deepEnough`:
  no room to dive in a pool one deep; the plugin's walk on its floor stays). Not with food 6 or less or an item in use
  (the game's client sprints then neither; `sprintFoodAllows`, `usingItem`), nor riding.
- **The keys** (`strokeKeys`): jump let go; from the surface shift held until the momentum carries the feet `DIVE_DEPTH`
  (1.65) under the water's top (the feet's height and four ticks of the speed down, `SINK_AHEAD`: the water's drag 0.8
  leaves about that much), so the eyes go under and the body does not sink past the plugin's reach of its node (within 1
  of its height); the sprint once the eyes are under (the pose begins on both sides); in the pose the look up (0.8) from
  deep, level in the band (the feet 0.25 to 0.06 under the water's top: the eyes out as the game counts them), a little
  down (-0.15) over it. The yaw and forward stay the plugin's. A first rule (shift to a fixed 1.1 under the top) took a
  body that ran off the bank into the river, already sinking, to 1.19 under the top cell's floor in river-12's first fix
  arm: the plugin no longer counted its node reached and turned it back for a second. The shift waits while the server may
  still hold the body on the bank (`boxOverGround`, asked of the last tick's place, the one the server has when the key
  comes: on the ground, or the box less than the step height 0.6 over a block): the game backs a shifted body off an edge
  on the server's side too, and a shift sent in the first tick off the bank had the server put
  the body back on it (4.7).
- **A node gone past** (`passedNode`): the plugin's way through water is a partial plan made anew each tick, and each new
  one starts at the node nearest the body unless the body is between it and the next by the plugin's rule in three
  dimensions; and the plugin counts a node reached only within 0.35 across and 1 of its height. A body under the surface
  after a steep entry, or one just past a node, was turned back to it (collect, the second and third fix arms: the full
  plan came with the body 0.47 past its first node and 0.91 under it, and the body swam back 0.5 for 0.8 s). While the
  stroke holds, a node the body is past on the way to the next (within 0.6 of that line, its height 1.5 under to 2 over
  the feet) is shifted off the plugin's path (its own array, as it shifts it; never the last node) and the look turned to
  the next at once.
- **The stages of a long walk** (`strokeThroughStage`, `stageEndsAfloat`): nav.ts walks a way past 24 in stages of 8
  moves, each a goto of its own that the plugin ends with its full stop (the keys let go, the speed across set to nothing:
  kept, the owner's word in 17b3). A stage that ends afloat is swum through its end ("stage": no let-go before it) and the
  pose is held over the stop until the next stage's way comes (the glide: sprint and forward, `GLIDE_TICKS` 10 at most);
  the goto after it glides over the stop only ("glide"). The next stage's goto sets its goal between two ticks, and the
  plugin's `setGoal` lets go of every key there (its `resetPath`): nav's `gotoGliding` presses the sprint and forward again
  at once while the stroke glides (`keepGlide`), else the pose, which lasts only while the sprint is held, ends before the
  next tick (the scratch tree's first wired arm on the server, 4.2: at each stage's end the pose lost, the body sank and
  dove again). The speed the full stop takes is not given back. Offline (sea 40, stages of 8, 3 ticks between, the keys
  let go between two ticks as the plugin does): the line 18.85 s, the stroke letting go at each stage's end 14.80 s with 5
  dives, the glide without `keepGlide` 14.85 s with 5 dives, with it 13.65 s with one dive.
- **The let-go** (`letGoStroke`): shift, and the sprint while the feet are in water (out on the bank the plugin's sprint of
  that tick stays).

### 3.4 The swim's own ways (`swim.ts`, `ownSwim`, `breath`)

`followSwim` (the swim's steering: `goUnderWater`, so `swimAcross`'s legs, and the flight's swim to land in
`waterThreats.ts`) at the surface: where its plan's next cells lie at the surface of open water for `STROKE_FROM`
(`swimCellsStretch`: the plan's cells are the feet's cells of a body afloat as swim.ts's planner lays them: the top cell
of the water or the one under it for a swim begun afloat, the air cell over the top cell for one begun on the bank; one
deeper is under water and ends the stretch), the stroke holds the keys (`strokeTick(bot, left, "own")`), the steering's
yaw and forward;
elsewhere (under water, under a ceiling, the air's swims `forAir`, the lane back into the way) the line's steering, and the
stroke let go. A cell counts reached by its head's cell within 1 while the stroke holds (`swimCellReached`; the line's 0.7 of
the feet's cell for the rest). `swimAcross`'s legs of 20: a leg with another after it is swum through its end and the pose
kept over to the next leg (`strokeThroughLegs`, `legsThrough`); the last leg lets go `STROKE_EXIT` before its end as the
pathfinder's ways do. `breath`: the full breath before a leg (19 of 20 with jump held) and `goUnderWater`'s before a swim
from the surface wait while the stroke holds only under `BREATH_LOW` (10): its eyes are out in the band and the air comes
back as it swims.

Offline (the session's scratch harness `tc/src/body/scratch/ownSwim.ts`: the patch of 3.4 on a copy of the tree,
`swimAcross` over a flat sea in prismarine-physics with the pose's water tick of 3.2, no server): across 12 6.38 s (line)
to 4.06 s, across 30 21.28 s (line, 1.4 b/s with the breath's waits) to 9.82 s (3.5 b/s). The first try showed no stroke
at 12: the planner's cells lay at the top cell, not one under, and the stretch found none; `swimCellsStretch` now takes
both, and (4.2) the cell over the top cell of a swim begun on the bank.

The parts in `nav.ts` and `swim.ts` came in after mon1's merge (main `6d251d62` merged in, `1a5875dc`; the wiring `1da84184`),
the patch of the scratch trees (4.2) as it was: `setupNavigation` installs the stroke, `stagedGoto` wraps the staged walk
(`stagedWalk`, the stroke's stage mode let go however it ends) and its gotos glide (`gotoGliding`); `swimAcross` wraps its
legs (`swimLegs`, the leg's kept stroke let go with the last). mon1's parts there are untouched: the swim's end out of an
ocean monument's zone is chosen in `swimLegs` before each leg as before, the stroke only swims the cells `goUnderWater`
plans to it, and a stage's stroke ends with the stage's way (no stroke past a way's end, so none into a zone the way keeps
out of). `swim1.itest.ts` no longer installs the stroke itself.


### 3.5 Strokes at a drowned beside the swim (`swimStroke.ts`, `drowned`, `hitEnds`)

No stroke toward a drowned the bot knows of (mobKnown.ts) within `DROWNED_AHEAD` (5) of the feet and in front of them
(within 60 degrees of the look's yaw across, or straight under or over them: `drownedAhead`): `strokeTick` says false, the
steering lets the stroke go, and the way there is swum at the line's speed. A drowned behind (the flight from it) or beside
the way does not hold it back. Found by drw1's drill after drw1's merge (4.4): in `open1night` the drowned comes up between
the bot and the near shore, the flight swims to that shore past it and strikes it on the cooldown (drw1's `FlightStrikes`);
each stroke pushes it on along the look, ahead of the bot. At the line's 2 b/s the pushed drowned stayed ahead until the
next stroke; at the stroke's 3.9 b/s the body caught up with it before the cooldown had run and swam into its reach (the
packets of a scratch rep: the third stroke's push, 0.39 a tick, spent in a second while the bot made 3.9 b/s, the drowned's
blow 0.45 s after it). The fix's strokes are sprint strokes as well (the game's knockback bonus along the look, and the
server ends the sprint and with it the swimming pose: the bot does not send the sprint again while its key stays held), so
the second stroke pushed the drowned 0.70 a tick, the third, unsprinted, 0.39.

`hitEnds`: the server's end of the sprint is the stroke's too (`sprintEnded`: the bot's shared flags come with the
sprinting bit off after a packet with it on; a listener of `installSwimStroke`). The game's client predicts its own hit
(it runs the hit on its own side too), and a hit at full strength while sprinting sets the sprint off on both
sides; mineflayer keeps its key and sends nothing. In the scratch rep the server's pose went from swimming to standing at
the second stroke (1.5 s) and stayed so to the bank (6.2 s) while the client swam on in the band at 3.9 b/s: a speed no
player has there. Now the stroke's sprint key is let go, the pose ends, and the stroke dives for it again: in the band the
eyes are out, and the pose begins only with them under (the game's client sprints again in water only under it). An end
that comes within `ECHO_MS` (300 ms) after the stroke pressed the sprint again is the echo of a stop just before it (a
stage's new goal lets go of every key and `keepGlide` presses the sprint in the same tick) and is not read.

### 3.6 Model-facing text

None changed: no prompt line, tool description, error message or observation line. The trace and the record only.

## 4. Measurements, the line against the fix

Every drill six reps, the reflexes on, the server's own pose read from the bot's entity data. The arms in order (each a
server job behind the CPU gate; the test server named):

- **line**: `SWIM1_ARM=line` (all knobs off: the base's behaviour), test server 4; its flights flee-1/flee-2 on 4,
  flee-far-1/flee-far-2 on 2.
- **fix1**: the pose, the stroke on the pathfinder's ways with the first dive rule (shift to 1.1 under the top), wired from
  the drill (`installSwimStroke` in its `before`), test server 4.
- **fix2**: the dive rule of 3.3 and `passedUnder` (before `passedNode`), test server 2.
- **fix3**: as fix2 with the plugin's plans logged, test server 7.
- **fix4, fix5**: the stroke as committed in 48e540a6 (`passedNode`), test server 6.
- **tc1 to tc3**: the stroke wired in nav.ts and swim.ts, in a scratch tree before mon1's merge (4.2), test server 6.
- **td**: the same in a scratch tree with drw1's merge, the round's later commits copied in (4.3 to 4.6), test server 6.
- **fix6**: after mon1's merge, the wiring in the worktree (4.7); **fix7** with the shift's wait at the bank (4.7);
  **fix8** after walk1's merge, **fix9** after drw2's, **fix10** after mrg2's (4.7, 4.8), all on test server 6.

### 4.1 The pathfinder's ways (the stroke from the drill, before the wiring)

| Drill | line: arrived (in water, b/s) | fix4/fix5: arrived (in water, b/s) | pose (server) | lowest air | corrections |
| --- | --- | --- | --- | --- | --- |
| river-5 | 2.89 to 2.99 s (1.8 s, 2.3) | 2.86 to 2.95 s (1.8 s, 2.3) | 0 (under `STROKE_FROM` left after the entry) | 20 / 20 | 0 / 0 |
| river-7 | 3.63 to 3.70 s (2.5 s, 2.4) | 3.32 to 3.36 s (2.1 s, 2.8) | 1.1 s (1.0) | 20 / 19 | 0 / 0 |
| river-12 | 6.14 to 6.20 s (5.0 s, 2.2) | 4.63 to 4.72 s (3.5 s, 3.2) | 2.4 s (2.3) | 20 / 19 | 0 / 0 |
| sea-12 | 6.16 to 6.24 s (5.0 s, 2.2) | 4.63 to 4.74 s (3.5 s, 3.2) | 2.4 s (2.2) | 20 / 19 | 0 / 0 |
| collect | 3.65 to 3.70 s (2.5 s, 2.4) | 3.26 to 3.34 s (2.1 s, 2.8) | 1.1 s (1.1) | 20 / 19 | 0 / 0 |
| shallow | 4.66 to 4.69 s (3.5 s, 2.6) | 4.63 to 4.71 s (3.5 s, 2.6) | 0 (one deep: no dive) | 20 / 20 | 0 / 0 |
| drowned-12 | 0 of 6 across: `flee_drowned` cuts the goTo at the near bank | the same, 0 of 6 | 0 | 20 / 20 | 0 / 0 |
| bank1 | 2 of 6 across (28.5, 33.3 s; a step set each) | fix5: 3 of 6 (18.9 to 28.5 s; 3 steps); fix1 5 of 6, fix2 6 of 6 | 7.0 s (6.4) | 15 / 14 | 0 / 0 |

Every rep alive, no hurt, no air reaction. The time in water per crossing goes from 2.2 to 2.4 b/s to 2.8 to 3.2 b/s
counted over the whole wet stretch (the entry's plunge, the dive, the band, and the float after the let-go 1.5 before the
bank); in the band the body makes 0.16 to 0.17 a tick (3.3 b/s and over) with the eyes out. The intermediate arms on the
way there: fix1 river-12 5.34 to 5.43 s, sea-30 16.55 to 17.90 s (no glide: the pose lost at each stage's end); fix2
river-12 4.75 to 4.85 s and one rep 6.25 s (turned back mid-water for a second), collect 3.31 to 4.36 s (turned back
after the plunge in two reps); fix3 collect 3.30 to 4.46 s, the plugin's plans logged: a full plan arriving with the
body 0.47 past its first node and 0.91 under it (the cause of `passedNode`).

bank1 is the line's own trouble, not the stroke's: the plugin's way ends at the float node by the bank, its full plan
then turns back across the river (23 moves from the near bank), the walk's "stuck" resets after 3.5 s, and the goTo's way
out (a step set or dug, swim.ts `outOfWater`) comes only after those rounds; both arms swing between the banks for most
of the minute. With the stroke the swings are quicker (the pose 7 to 10 s in the reps that timed out); across 2 to 6 of 6
by arm and job, no trend that tells the arms apart.

### 4.2 The wired stroke, in a scratch tree before mon1's merge

The round's parts of `nav.ts` and `swim.ts` wait for mon1's merge (both files are mon1's too). Meanwhile they were a script
(the scratchpad's `patch_after_mon1.py`, its anchors checked against mon1's branch) applied to a copy of the tree (the
scratchpad's `tc/`: the worktree's `src` with the base's `nav.ts` and `swim.ts` patched), and the drill of that copy run on
test server 6 by a scratch runner (`testOn.ts`: `npm run test:file`'s own steps on one named slot). The first such arm
(tc1, the tree at d7ddde85) showed two faults, both mended in 8f638fc6, and tc2 and tc3 ran the tree at 8f638fc6:

- **A swim begun on land** lays its cells over the water one higher than one begun afloat: the air cell over the top cell
  (the feet's cell on the bank's level). `swimCellsStretch` took no such cell, so the own swim never stroked in sea-12-xz
  (pose 0) and only on the legs after the first in sea-30-xz. It now takes the top cell, the one under it and the one over.
- **The glide between stages** lasted one tick: the next stage's goto let go of every key between two ticks (above, 3.3),
  the pose ended, the body sank 1.2 and dove again at each stage's end (sea-30 rep 3: at 7.8 s, 10.5 s and 13.2 s).
  `keepGlide`.

| Drill | line: arrived (in water, b/s) | tc1 | tc2: arrived (in water, b/s) | tc2 pose (server) | lowest air | corrections |
| --- | --- | --- | --- | --- | --- | --- |
| sea-30 (pathfinder, stages) | 17.55 to 19.20 s (12.9 s, 2.2) | 15.52 to 16.87 s (11.0 s, 2.5 to 2.7) | 14.12 to 15.54 s (9.5 s, 2.9 to 3.1) | 8.4 s (8.3) | 19 | 1 in 6 |
| sea-12-xz (swimAcross) | 6.18 to 6.24 s (4.8 s, 2.3) | 6.20 to 6.27 s (4.8 s, 2.3; no pose) | 4.84 to 4.96 s (3.5 s, 3.1 to 3.2) | 2.5 s (2.5) | 19 | 0 |
| sea-30-xz (swimAcross, two legs) | 17.90 to 18.45 s (16.8 s, 1.7 to 1.8) | 12.21 to 12.87 s (11.0 s, 2.5 to 2.7) | 9.44 to 9.55 s (8.1 s, 3.6) | 7.0 s (7.0) | 19 | 0 |

Every rep across and alive, nothing placed, no hurt, no air reaction. sea-30's arrival holds the whole way's plan with the
bot standing (3.5 s on the bank, the line's too) and the plugin's full stop at each stage's end: the speed across from 0.175
a tick to 0.034 and back in about a second, three times on 30 (17b3: kept). In the band the body makes 0.175 a tick (3.5
b/s) with the eyes out and the air at 19 or 20.

The flight (`waterThreats.ts` `fleeDrownedLegs`, unchanged: its swim to land is `goUnderWater` with `preferSurface`, now
with the stroke), tc3, the reflexes on, by day, no program:

| Drill | line: on land after | tc3: on land after | hurts (line / tc3) | lowest health | nearest drowned | b/s in water | pose |
| --- | --- | --- | --- | --- | --- | --- | --- |
| flee-1 (8 out, one drowned 4 further out) | 4.7 to 5.3 s | 3.7 to 3.8 s | 0 / 0 | 20 / 20 | 4.1 to 4.2 / 4.1 to 4.2 | 1.7 to 1.9 / 2.4 | 0 / 1.9 s |
| flee-2 (two drowned) | 4.7 to 5.3 s | 3.7 to 3.9 s | 0 / 0 | 20 / 20 | 4.1 to 4.2 / 4.1 to 4.2 | 1.7 to 1.9 / 2.4 to 2.5 | 0 / 1.9 s |
| flee-far-1 (16 out, one 2.5 further out) | 13.9 to 19.4 s | 9.7 to 15.7 s (5 of 6 under 10.5) | 14 (1 to 3 a rep) / 14 (2 to 3) | 18.3 / 18.7 | 1.3 to 1.8 / 1.3 to 2.0 | 1.1 to 1.4 / 1.7 to 2.3 | 0 / 5.1 to 6.9 s |
| flee-far-2 (two) | 8.8 to 9.3 s | 5.8 s every rep | 0 / 0 | 20 / 20 | 3.2 / 3.2 | 1.8 to 1.9 / 3.0 | 0 / 4.0 s |

flee-far-1's hurts are the flight's choice of land, the line's as well: the far bank (15.5 off) is nearer than the near one
(17.5), so the swim to land goes past the drowned 2.5 out on that side ("the swim to land at (9712, 211, 9542)"), is cut
where it stands still with the drowned at hand and swum again. With the stroke it passes sooner and lands 4 to 9 s earlier,
with the same blows. That way past the danger is against the owner's rule of 2026-12-07 (never toward the danger, z22f):
an open point (6), for drw1's file.

### 4.3 The neighbours' server tests (one rep each, the fix; the line where the fix failed)

In the scratch tree of 4.2 (tc at 8f638fc6; `airPocket`, `floodedCave14t`, `floodedCave8a` and `underwater` in it too),
the lines and the series in a second one with drw1's merge (td: the worktree at e7dcc2a0 with the same patch and
`SWIM1_KNOBS`, an environment switch of the knobs for the scratch only), test server 6, the tests' own reps (2 each unless
said):

| File | Fix | Line (the scratch tree with every knob off) where the fix failed |
| --- | --- | --- |
| `swimRiver13f.itest.ts` | 10 of 10 pass. far-high-xz (the far bank 3 high) cut once by the air reaction at 6 of 20 (rep 2 of 2; then 0 of 6 more reps) | far-high-xz: the same cut in 1 of 6 (rep 6, 6 of 20): the line's (the plugin's float under the 3 high bank while swim.ts sets its step) |
| `water6m.itest.ts` | 5 of 6 pass; "from the seat in the falls ... still there 10 s on" fails 2 of 2 (GoalChanged: "something else took over the movement", then 14 moved in 10 s into the water) | fails as well: rep 1 arrived and then moved 15.4 in 10 s, rep 2 the same GoalChanged and 14 moved: the line's |
| `water6w.itest.ts` | 4 of 4 pass | |
| `waterExit7m.itest.ts` | 4 of 5 pass; boatonly failed 1 of 2 (rep 2 ended in the water: at night a string picked up in the river after go_below's walk), then 4 of 4 (boats back 1 of 4) | boatonly 2 of 2 and 4 of 4 (boats back 2 of 4): the boat's drop sinks out of reach as often on the line |
| `airPocket.itest.ts` | 16 of 17 pass; "21e: the same with 14s's climb by hand under way" fails (the floods list empty: dig_out's climb came up into the water at y 102 and the air reaction sealed the hole over the head at 6 of 20, not the climb) | fails the same (after drw1's merge, every knob off): no flood, the air reaction's seal at 6 of 20: the line's |
| `floodedCave14t.itest.ts` | all 5 pass (its own reps of its line and fix: least air 7 to 8, no drowning hurt) | |
| `floodedCave8a.itest.ts` | 9 of 9 pass | |
| `underwater.itest.ts` | 19 of 20 pass; "C: under the roof with a door: there and back" fails (at the gold under the roof the air reaction breathes from a door and swims up 30 to the air, four times: no gold, least air 4, no harm) | fails the same (after drw1's merge, every knob off): least air 4, interrupted by the air reaction: the line's |
| `crossing.series.ts` (4o2; with `swim1.itest.ts` and `SWIM1=none` on the scratch runner) | across 10, 30, 60 (both ways swim, 13f; no block laid, least air 19, no harm): 4.3, 9.5, 17.1 s | 5.6 to 5.7, 15.9, 33.9 to 36.3 s, least air 19 to 20 |

`underwater.itest.ts`'s "swimming at a player's speed" (4o's times against a player's), the line after drw1's merge (every
knob off) against the fix, one rep each: across a lake 40 long and 3 deep 18.7 s against 13.6 s (a player sprint-swimming
about 11.0 s; 4o's own swim 13.8 to 14.2 s, 16c's 18.6 s); the same by column with `underWater: "swim"` 23.7 against 13.3 s;
a cod 12 down and 8 across 6.8 against 4.7 s; to a block 20 under open water 4.3 s on both (a dive: no stroke).

### 4.4 drw1's drill of the drowned's strokes (`drownStrikeDrw1.itest.ts`), after drw1's merge

The coordinator's check: `DRW1=open1night,z24a DRW1_ARM=fix` (drw1's fix: the flight's strokes on the cooldown), with
swim1's knobs as the arm says, in the scratch tree td (4.3) on test server 6. drw1's `FlightStrikes` works beside the
stroke: every stroke landed, no blow before the first stroke in any rep, every rep on land.

| Arm (swim1's knobs) | Case | Reps | Blows before the 1st stroke | Strokes / landed | Kills | Blows in all (in the water) | Lowest | On land, s |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| line (every knob off) | open1night | 6 | 0 | 4 / 4 each | 6 | 0 | 20 | 6.3 to 7.3 |
| line | z24a | 6 | 0 | 1 / 1 each | 0 | 0 | 20 | 4.0 to 4.8 |
| stroke without `drowned` and `hitEnds` (the round's knobs before them) | open1night | 7 | 0 | 4 / 4 each | 7 | 1 (1) in 4 of 7 | 18.9 | 4.7 to 6.3 |
| the same | z24a | 7 | 0 | 1 / 1 each | 0 | 0 | 20 | 3.8 to 4.9 |
| fix (every knob on) | open1night | 6 | 0 | 4 / 4 each | 6 | 0 | 20 | 6.0 to 7.0 |
| fix | z24a | 6 | 0 | 1 / 1 each | 0 | 0 | 20 | 3.9 to 4.3 |

(The stroke's 7 reps of open1night and z24a: one rep for the coordinator's check and six more; a scratch arm with the
packets logged (4 reps of open1night) showed the blow in 2 of 4 and the cause of 3.5.) In open1night the drowned is between
the bot and the shore the flight swims to: with `drowned` the way there is the line's float until the drowned is dead (it
dies at about 4.5 s, the shore then under `STROKE_FROM` off), so the time on land is the line's. z24a's flight swims from the
drowned to the bank: the stroke holds, 3.9 to 4.3 s against 4.0 to 4.8 (drw1's own record, on its branch: 6.7 and 6.8 s on
land for its fix in these two cases).

### 4.5 The flights again, after drw1's merge (the scratch tree td, the round at e076e857)

The drill's four flights (4.2) with drw1's strokes in the flight, six reps an arm, test server 6:

| Drill | line: on land after | fix: on land after | hurts (line / fix) | lowest health | nearest drowned | b/s in water (line / fix) | pose (fix; server) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| flee-1 | 4.6 to 5.4 s | 3.7 to 3.9 s | 0 / 0 | 20 / 20 | 4.1 to 4.2 / 4.1 to 4.2 | 1.6 to 2.0 / 2.3 to 2.5 | 1.9 s; 1.8 to 1.9 |
| flee-2 | 4.6 to 5.5 s | 3.7 to 3.8 s | 0 / 0 | 20 / 20 | 4.1 to 4.2 / 4.1 to 4.2 | 1.6 to 2.0 / 2.4 to 2.5 | 1.9 s; 1.8 to 1.9 |
| flee-far-1 | 7.3 to 7.8 s | 7.4 to 7.9 s | 0 / 0 | 20 / 20 | 1.8 to 2.4 / 1.5 to 2.3 | 1.8 to 1.9 / 1.8 to 1.9 | 0.0 to 0.5 s; 0.0 to 0.5 |
| flee-far-2 | 8.9 to 9.3 s | 5.7 to 5.8 s | 0 / 0 | 20 / 20 | 3.2 / 3.2 | 1.8 to 1.9 / 2.9 to 3.0 | 3.9 to 4.0 s; 3.9 to 4.0 |

flee-far-1's 14 hurts of 4.2 (both arms) are gone with drw1's strokes, on the line as on the fix. Its flight still swims to
the land past the drowned (the line's choice, open point 4), and there `drowned` holds the stroke back: the line's float and
time. The other three flights swim from the drowned and land 1 to 3.5 s sooner.

### 4.6 The sprint end's echo (td at 5f0cc599)

`hitEnds` read the server's end of the sprint that a stage's new goal causes (the plugin lets go of every key, mineflayer sends
the stop, `keepGlide` presses the sprint in the same tick, and the server's flags of the stop come after the press) as a
stroke's end, and let the glide's sprint go. `ECHO_MS` (3.5). td with it, test server 6: drw1's drill 3 reps of open1night
and z24a, every rep alive, no blow, no blow before the first stroke, every stroke landed (4 and 1), on land; the ways
(river-12, sea-12, sea-30, collect, sea-12-xz, sea-30-xz, 6 reps) every rep across with the figures in water of 4.1 and 4.2.
That job ran beside the whole unit suite (started by mistake at the same time, then stopped): the plans on the bank took up
to 10 s (sea-30 arrived 17.8 to 20.9 s for the same 9.5 s in water), so its arrivals are not counted.

### 4.7 The round in the worktree after mon1's merge (fix6, at 1da84184)

Every drill six reps, test server 6, the worktree's own code (the wiring of 3.4's end; nothing installed by the drill):

| Drill | line: arrived (in water, b/s) | fix6: arrived (in water, b/s) | pose (server) | lowest air | corrections | placed |
| --- | --- | --- | --- | --- | --- | --- |
| river-5 | 2.89 to 2.99 s (1.8 s, 2.3) | 2.90 to 2.97 s (1.8 s, 2.3) | 0 | 20 | 0 | 0 |
| river-7 | 3.63 to 3.70 s (2.5 s, 2.4) | 3.30 to 3.90 s (2.1 to 2.6 s, 2.3 to 2.8) | 1.2 s (1.2) | 19 | **2** | 0 |
| river-12 | 6.14 to 6.20 s (5.0 s, 2.2) | 4.64 to 4.72 s (3.5 s, 3.2) | 2.4 s (2.2) | 19 | 0 | 0 |
| sea-12 | 6.16 to 6.24 s (5.0 s, 2.2) | 4.65 to 4.72 s (3.5 s, 3.2) | 2.4 s (2.3) | 19 | 0 | 0 |
| sea-30 | 17.55 to 19.20 s (12.9 s, 2.2 to 2.3) | 14.31 to 15.33 s (9.5 s, 2.9 to 3.1) | 8.4 s (8.4) | 19 | 1 | 0 |
| sea-12-xz | 6.18 to 6.24 s (4.8 s, 2.3) | 4.79 to 4.95 s (3.5 s, 3.1 to 3.2) | 2.5 s (2.4) | 19 | 0 | 0 |
| sea-30-xz | 17.90 to 18.45 s (16.8 s, 1.7 to 1.8) | 9.45 to 9.57 s (8.1 s, 3.6) | 7.0 s (7.0) | 19 | 0 | 0 |
| shallow | 4.66 to 4.69 s (3.5 s, 2.6) | 4.65 to 4.74 s (3.5 s, 2.6) | 0 | 20 | 0 | 0 |
| collect | 3.65 to 3.70 s (2.5 s, 2.4) | 3.28 to 3.40 s (2.1 s, 2.8) | 1.1 s (1.1) | 19 | 0 | 0 |
| bank1 | 2 of 6 across (28.5, 33.3 s) | 6 of 6 across (19.3 to 37.0 s) | 5.8 s (5.5) | 16 | 0 | 5 (a step each but one) |
| drowned-12 | 0 of 6 (the flight's reflex) | 0 of 6 (the same) | 0 | 20 | 0 | 0 |

| Flight | line: on land after | fix6: on land after | hurts | lowest health | nearest drowned | b/s in water (fix6) | pose (fix6; server) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| flee-1 | 4.6 to 5.4 s | 3.7 to 3.8 s | 0 / 0 | 20 / 20 | 4.1 to 4.2 | 2.4 | 1.9 to 2.0 s; 1.8 to 1.9 |
| flee-2 | 4.6 to 5.5 s | 3.7 to 3.8 s | 0 / 0 | 20 / 20 | 4.1 to 4.2 | 2.4 to 2.5 | 1.9 s; 1.8 to 1.9 |
| flee-far-1 | 7.3 to 7.8 s | 7.2 to 7.7 s | 0 / 0 | 20 / 20 | 1.1 to 2.0 | 1.8 to 1.9 | 0.0 to 0.5 s; 0.0 to 0.3 |
| flee-far-2 | 8.9 to 9.3 s | 5.8 s every rep | 0 / 0 | 20 / 20 | 3.2 | 3.0 | 4.0 s; 3.8 to 4.0 |

(The flights' line is 4.5's, after drw1's merge; the ways' line is 2's, the base: mon1's and zone1's changes act only in a
monument's zone and at outposts and bastions, none of which a drill has.)

The three corrections were one fault, the dive's shift at the entry: in each the server put the body back on the bank in
the tick it left it ("moved wrongly" in the server's log), with the shift sent in the first tick off the ground; the reps
whose shift came a tick later had none. The game backs a shifted body off an edge on the server's side as well, so the
dive's shift now waits while the server may still hold the body there (`boxOverGround` in 3.3, 0dbf3c7d): fix7 below.

fix7 (the worktree at 0dbf3c7d, the shift's wait at the bank in), six reps, test server 6:

| Drill | fix7: arrived (in water, b/s) | pose (server) | lowest air | corrections | placed |
| --- | --- | --- | --- | --- | --- |
| river-5 | 2.90 to 3.00 s (1.8 s, 2.3) | 0 | 20 | 0 | 0 |
| river-7 | 3.24 to 3.32 s (2.1 s, 2.9) | 1.1 s (1.0) | 19 | 0 | 0 |
| river-12 | 4.60 to 4.69 s (3.5 s, 3.2) | 2.4 s (2.3) | 19 | 0 | 0 |
| sea-12 | 4.55 to 4.70 s (3.5 s, 3.2) | 2.4 s (2.2) | 19 | 0 | 0 |
| sea-30 | 14.66 to 15.90 s (9.3 s, 3.1) | 8.3 s (8.2) | 19 | 0 | 0 |
| collect | 3.20 to 3.26 s (2.1 s, 2.9) | 1.1 s (0.9) | 19 | 0 | 0 |
| sea-12-xz | 4.81 to 4.97 s (3.5 s, 3.1 to 3.2) | 2.5 s (2.4) | 19 | 0 | 0 |
| bank1 | 3 of 6 across (26.6 to 28.8 s) | 8.1 s (7.5) | 15 | 0 | 3 |

No correction left in 48 reps (fix6: 3 in 90). bank1 swings between 2 and 6 of 6 by job on both arms (4.1, open point 1).

After walk1's merge (fix8, the worktree at 4ccac5ba: a stage's goto through `walkStage`), six reps, test server 6:

| Drill | fix8: arrived or on land (in water, b/s) | pose (server) | corrections |
| --- | --- | --- | --- |
| river-12 | 4.60 to 4.67 s (3.5 s, 3.2) | 2.4 s (2.2) | 0 |
| sea-30 (stages) | 14.70 to 15.64 s (9.3 s, 3.1) | 8.3 s (8.2) | 0 |
| sea-30-xz | 9.44 to 9.60 s (8.2 s, 3.6) | 7.0 s (7.0) | 0 |
| flee-1 | 3.6 to 3.8 s, one rep 4.8 s (2.4 to 2.5, that rep 1.9); no hurt, health 20 | 1.9 s (1.9) | 0 |

walk1's ways as a neighbour (`WALK1_ARMS=fix WALK1_REPS=1 WALK1_WAYS=flat,cave WALK1_GAPS=`, the coordinator's command): flat
69 m in 12.8 s and the cave's floor 76.6 m in 15.7 s, no sprint stop, every stage handed on (8 of 8), no hurt; 3 of 3 pass.
flee-1's slow rep: the stroke let go 1.5 before the bank with the body 0.19 under the water's top (rep 1: 0.06), the bank's
first lift missed (the body drifted 0.1 off the wall as it rose) and the second taken a second later; 1 in 18 flee-1 reps
after drw1's merge (open point 10).

### 4.8 The neighbours in the worktree (after mon1's and walk1's merges)

drw1's drill (`DRW1=open1night,z24a DRW1_REPS=3 DRW1_ARM=fix`, the worktree at 0dbf3c7d): every rep alive and on land, no
blow before the first stroke and none after it, every stroke landed (open1night 4 of 4 and the drowned killed, on land
after 6.3 to 7.1 s; z24a 1 of 1, on land after 3.9 to 4.2 s); 6 of 6 pass.

mon1's drill, part 1, the swim way, the fix arm, one rep (`MON1_PARTS=end MON1_ARMS=fix MON1_WAYS=swim MON1_REPS_END=1`, the
coordinator's command, on the scratch runner): ok in 17.7 s, the swim ended at (3852, 61, 11457), 84 from the monument's
middle, out of the elders' 50 (the nearest 64); no guardian hit, health 20; 2 of 2 pass. No swim leg into the zone.

The brief's neighbours once more on the worktree at 4ccac5ba (after walk1's merge; the knobs on as by default), test server 6,
the tests' own reps:

| File | Result | Against the line |
| --- | --- | --- |
| `swimRiver13f.itest.ts` | every test passes (13f's open water swum, not bridged; the drowned by the way) | |
| `water6m.itest.ts` | 5 of 6; the seat in the falls fails (rep 1 GoalChanged, rep 2 ok and then 16.5 moved into the water in 10 s) | the line's failure (4.3) |
| `water6w.itest.ts` | every test passes | |
| `waterExit7m.itest.ts` | every test passes (death, boatonly, far, crossing, drownedboat) | |
| `airPocket.itest.ts` | every test passes but 21e (the climb by hand closing the water's way over its head) | the line's failure (4.3) |
| `floodedCave8a.itest.ts` | every test passes (the sheet of falling water, z2b-s3's places) | |
| `floodedCave14t.itest.ts` | every test passes (open, column, last, door, above) | |
| `underwater.itest.ts` | every test passes, "C: under the roof with a door" too this time (it failed on both arms in 4.3); across the lake 40 long 13.4 s (line 18.7, a player sprint-swimming 11.0), by column 13.5 s with no block laid | |
| `crossing.series.ts` (with `SWIM1=none`) | across 10, 30, 60: 4.3 to 4.4, 9.5, 17.1 s, no block laid, least air 19, no harm; 6 of 6 | line (td, 4.3): 5.6 to 5.7, 15.9, 33.9 to 36.3 s |

wn1 (13f, 6m, 6w, 7m) 24 of 25 and wn2 (underwater, airPocket, 8a, 14t) 53 of 54: the two failures are the line's.

After drw2's and rcl2's merge (1343d27c: drw2 strikes a drowned in reach from the shore and beside the surface reflex's way up,
with drw1's `FlightStrikes`; nothing of it in the stroke's files), test server 6:

- The flights, 3 reps each: flee-1 3.7 to 3.8 s, flee-2 3.7 to 3.8 s, flee-far-1 7.3 to 7.8 s, flee-far-2 5.8 s; no hurt,
  health 20, no correction; the pose and the speeds of 4.7.
- drw2's drill, the fix arm, one rep of each case (`DRW2_ARM=fix DRW2_REPS=1`): shore1, shore2, z23e, cornered and deep all
  alive, every stroke landed, 0 s in the water on the shore cases; the only blows (shore1, shore2, cornered: one each) at 0.0
  to 0.1 s, before the reflexes' first tick, as drw2's own record has them for its fix (its open point on the drill's
  start); 5 of 5 pass.
- drw1's drill, one rep of open1night and z24a: no blow, every stroke landed, on land after 6.7 and 3.9 s; 2 of 2 pass.

After mrg2's merge (d2cb9f5a: main e201dc84 with origin/main; shaft1's `outOfWater` up to the water's top with the swim's own
steering, which strokes there only on a stretch of open surface of `STROKE_FROM`; frame1's exclusion in nav.ts; pvp1 in
reflexes.ts; no conflict in the round's files), test server 6, one rep each as the coordinator asked and the round's drills
three:

- `floodedPit.itest.ts` (shaft1): stone, sand and lid all out of the pit; 3 of 3 pass.
- drw2's drill `DRW2=cornered DRW2_REPS=1 DRW2_ARM=fix`: alive, 5 strokes landed, the drowned killed, one blow (at 1.0 s), to
  air 9.9 s with 5 drowning hurts, lowest 18.0: the stall under the roof that drw2's record has as its open point (the
  stroke never begins there: no open surface); 1 of 1 pass.
- `swim1.itest.ts`, 3 reps: river-7 3.25 to 3.30 s, sea-12 4.64 to 4.65 s, sea-30-xz 9.46 to 9.55 s, bank1 3 of 3 across
  (17.0 to 26.0 s, 2 steps), flee-1 3.7 s, flee-far-2 5.7 to 5.8 s; no hurt, no correction; 6 of 6 pass.

## 5. Tests

- `npm run typecheck` (tsc --noEmit): clean at every commit of the round, last after held1's merge (reflexes.ts' shooter
  flight only; its unit tests with the water's set, 137 of 137; no server test, nothing of it in water).
- Unit tests of the round: `swimFast.test.ts` and `swimStroke.test.ts`, 18 of 18 (the pose's water tick and box, the open
  surface, the dive's depth, the keys, the band, `passedNode`, the stage's end afloat, the legs, the own swim's cells and
  their reach, `drownedAhead`, `sprintEnded`, `boxOverGround`).
- The neighbours' unit tests after walk1's merge (airPocket, breathing, drownBank10q, drownStrikeDrw1, drownStuck8f,
  drownedCrossing13f, lowWater, monument, monumentMon1, nav, swim, swimFast, swimStroke, underwater, water6i, water6m,
  waterBridge13f, waterExit7m, waterThreats, walk1, and the four that run `setupNavigation` on a fake bot: fortressAccess10b,
  hurtingBlock16n, jumps10c, lavaCellStep16m): 252 of 252; after drw2's merge the water's set again with drownedReach and
  reclaimRcl2: 213 of 213; after mrg2's merge with floodedPit and the four fake bots: 261 of 261.
- The whole unit suite (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`), at d2cb9f5a: 5223 tests, 5214
  pass, 4 fail, 5 skipped. The four, rerun alone with the same result, are in files swim1 does not touch: `managers.test.ts`
  (src/brain/town, 2: the brief's known one; the site managers' processes ended by SIGINT on Windows) and
  `src/overlay/headless.test.ts` (2: ov2's, come in with mrg2's origin/main; it expects `/` in macOS's and Linux's browser
  paths and gets `\` on Windows). Earlier runs of the suite at 4ccac5ba and 1343d27c were stopped for the next merge.
- Server tests: `swim1.itest.ts` (every arm of section 4), drw1's `drownStrikeDrw1.itest.ts`, mon1's `monumentMon1.itest.ts`
  (part 1, the swim way), walk1's `walk1.itest.ts` (flat and cave), drw2's `drownReachDrw2.itest.ts`, shaft1's
  `floodedPit.itest.ts`, and the neighbours of 4.3 and 4.8.

## 6. Test servers

- Test server 4: the line and fix1 (the first jobs, `npm run test:file -- --keep`, which took the lowest free slot; 4 is
  drw1's since).
- Test server 2: fix2 and the line's far flights: the runner took it as the lowest free slot although another round had
  left it up with `--keep` (open point 7). Nothing of it was cleared or stopped; two jobs ran there, each alone.
- Test server 7: fix3 (the same way; zone1's since).
- From fix4 on every job ran on **test server 6** by the scratch runner (`testOn.ts`: `npm run test:file`'s steps with the
  claim held to slot 6), one job at a time behind the CPU gate. Once a queue script was started twice by mistake; its
  jobs serialised on the slot's lock (no two jobs on the server at once), one drill (the scratch tree's line of drw1's drill)
  ran twice and the second output is the one kept; the stray processes were stopped.
- **Kept: test server 6** (game port 25806, RCON 25906, the tests' seed, difficulty easy), left up with `--keep` at the
  round's end.

## 7. Open points, each with a recommendation

1. **bank1, out of the water onto a bank one over the water's top** (river 7): both arms swing between the banks for most of
   the minute (2 to 6 of 6 across by arm and job): the plugin's way ends at the float node by the bank, its full plan turns
   back across the river, and the goTo's way out (swim.ts `outOfWater`'s step) comes only after the stuck watch. The line's
   own trouble, untouched here. Recommendation: a round of its own on nav's way out at a bank one high (the step of
   `outOfWater` as soon as the plugin's full plan turns back across the water it just crossed), measured with
   `SWIM1=bank1`.
2. **The full stop at each stage's end** (17b3, kept on the owner's word): in water it takes the speed across from 0.175 a
   tick to 0.034, about half a second lost a stage (three on sea 30). walk1 (in main since db55e7e4) hands a stage on
   without it on the ground only. Recommendation: keep the stop afloat for now; measure a hand-on afloat with sea-30 as
   point 3 says.
3. **walk1's hand-on in water** (walk1's open point 4 leaves it to swim1). Merged (4ccac5ba): a stage's goto goes through
   walk1's `walkStage` inside `gotoGliding` (its `stage` argument; the walk's last goto stays the plugin's own), and
   `keepGlide` presses the sprint after it as before. walk1 hands a stage on only on the ground, so a stage that ends afloat
   keeps the plugin's stop and the glide over it (open point 2). Not taken here: a hand-on afloat would change walk1's rule
   (`stageHandsOn`) for a gain of about half a second a stage, and the glide already keeps the pose over the stop.
   Recommendation: if open point 2's measurement says it is worth it, a narrow round that lets `stageHandsOn` hand on a
   stage whose end the stroke swims through (stroke mode "stage"), measured with `SWIM1=sea-30` against walk1's ways.
4. **The flight's land past the drowned** (flee-far-1, and drw1's `open1night`): the flight's swim to land goes to the
   nearer shore even when the drowned is between, against the owner's rule of 2026-12-07 (never toward the danger, z22f).
   On the line too. Since drw1's strokes it costs no blow in either drill on either arm (4.4, 4.5), and `drowned` keeps the
   stroke from swimming into the drowned its strokes push ahead. Recommendation: a narrow round in `waterThreats.ts`
   (`fleeDrownedLegs`' choice of land) that weighs the drowned's side, measured with `SWIM1=flee-far-1` and
   `DRW1=open1night`.
5. **drowned-12** (a goTo past a drowned 3 beside the way): `flee_drowned` cuts the goTo at the near bank in both arms
   (0 of 6 across): the drill measures the reflex (6d's rule), not the swim. Recommendation: none for swim1; the drill stays
   as a check that the stroke adds nothing there.
6. **Neighbours that fail on the line alike** (4.3): water6m's seat (GoalChanged, then carried 14 into the water),
   airPocket's 21e (the air reaction seals the hole, not the climb) and underwater's "C: under the roof with a door" (the
   air reaction breathes from a door at the gold and swims up, four times; it passed on the worktree in 4.8, so it is
   flaky on both arms). Each measured on the line with the same failure. Recommendation: a look by the rounds that own them
   (6m, 21e, 4o and 14y); not swim1's.
7. **The test runner's slot**: `npm run test:file` takes the lowest free slot, and so a kept server of another round (it took
   test server 2 for two of this round's jobs before the scratch runner). Recommendation: a `--slot` option for
   `npm run test:file` (testServers.ts already takes `slots`).
8. **The whole way's plan before a staged walk**: the bot stands 3.5 s on the bank before sea-30's first move, the line's
   as well (19e3's tread keeps the head out when afloat). Recommendation: none here.
9. **A sprint hit outside the stroke**: mineflayer keeps its sprint key after any sprint hit, so the server has the bot
   walking where the client runs on (on land as in the water), until the key is let go. `hitEnds` mends it only while the
   stroke holds. Recommendation: a narrow round in vanilla.ts's hit (let the sprint go after a hit at full strength, as the
   game's client), measured with a fight drill that counts the sprint knockback (drw1's `cornered`, 7s's zombies).
10. **A lift onto the bank missed after the stroke** (flee-1, fix8 rep 5): the stroke lets go 1.5 before the bank wherever
   in the band the body lies (0.06 to 0.25 under the water's top); from its low end the body met the wall lower, rose off it
   and took the game's lift out of the water (the jump at a wall) a second later. 1 in 18 flee-1 reps, still sooner than the
   line's best. Recommendation: none now; if it shows in a run, a narrow change that holds the band's top (the look a little
   up) for the last ticks before the let-go, measured with `SWIM1=flee-1,river-7`.

## The coordinator's review

The round's last main was `e56571c1` (held1). After a PC restart the review merged main `86176528` into the branch (`74788f0e`; chk1's fix of ov2's path tests on Windows), with no conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** the whole suite at concurrency 2, before chk1's merge: 5,228 tests, 5,219 pass, 5 skipped, 4 fail. All 4 are known Windows reds:
  - 2 in `managers.test.ts`;
  - 2 in ov2's `headless.test.ts`, now fixed on main (chk1).

### The code read
- **`swimStroke.ts`:** takes jump, shift, the sprint and the pitch for a tick and gives them back. It acts only:
  - on a way that runs on through still open water from `STROKE_FROM`;
  - not with food 6 or less, an item in use, a vehicle, under a ceiling, in running water or a bubble column;
  - not toward a known drowned within 5 ahead.

  It lets go `STROKE_EXIT` before the stretch's end, so the plugin's own float and lift take the bank as before.
- **`underwater.ts` `enableSwimming`:** keeps the pose by the pose's own box, as the game does. With `swimFastKnobs.pose` off, its old branch is the line's, byte for byte.
- **`nav.ts`:** `stagedGoto` is wrapped; the stage mode always ends in its `finally`. A stage's goto still goes through walk1's `walkStage` (`gotoGliding`).
- **`swim.ts`:** the stroke is on `followSwim`'s surface branch only, and every other branch lets it go first. swimAcross's breath wait now needs only `BREATH_LOW` while the stroke holds. mon1's zone code in the legs is untouched.
- **Unchanged:** `reflexes.ts`, `waterThreats.ts`, the prompt, the tools and every model-facing text.
- **Wraps:** both walk1 (food ≤6) and swim1 (the tick's start) wrap `physics.simulatePlayer`; each calls the one before it.

### Server test
`swim1.itest.ts` with `SWIM1_ARM=fix SWIM1_REPS=2` on 7 drills, on a fresh test server 1 (kept): 7 of 7 tests pass.

| Drill | Review (fix) | The record's fix |
| --- | --- | --- |
| river-12 | 4.64, 4.65 s | 4.60 to 4.69 s |
| sea-30 (staged walk) | 13.6, 13.9 s | 14.3 to 15.9 s |
| sea-30-xz | 9.42, 9.46 s (3.6 b/s) | 9.44 to 9.60 s |
| collect | 3.25, 3.30 s | 3.20 to 3.40 s |
| flee-1 | on land after 3.66, 3.67 s, 0 hurts | 3.6 to 3.8 s |
| flee-far-1 | 7.31, 7.33 s, 0 hurts | 7.2 to 7.9 s |
| bank1 | 0 of 2 across | the line 2 of 6; the fix 3 to 6 of 6 by job |

In every rep: air at least 19, no correction, nothing placed.

### Open points
All are taken with the round's recommendations, by the owner's standing word.
- **Point 1 (bank1):** a bank one over the water's top is crossed 2 to 6 times of 6 on both arms, and 0 of 2 here. It is the line's trouble (the plugin's plan at the float node), not the stroke's.
  - It is a candidate round, bank1: step out with `outOfWater` once the plugin's plan turns back.
  - By the narrow-hardening rule it waits for a run that shows it. z25's traces are searched for program timeouts at a river's bank.
- **Point 4** (a flight's land past the drowned) is a candidate round too; it waits for a run.
- **Point 7** (`npm run test:file` takes other rounds' kept slots) is the known `--slots` candidate.
- **Points 2, 3, 5, 6, 8, 9 and 10:** kept as recommended.
  - Point 6's line reds (water6m's seat, airPocket's 21e) are compared in the final check against the line before the remote merge.

Merged.
