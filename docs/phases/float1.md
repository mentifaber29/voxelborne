# Round float1: off a floating floor, the build cut off

The owner, 2026-12-13, to tobycm1's run 10-r2, which gave up on one gravel block over a lava lake (in the
coordinator's translation):

> Yes, standing on a floating gravel block he must not build, that is right. But then he has to take a step
> aside, or get away from there. If he wants to build, that is to be cut off and he has to get away. Only
> standing there and then giving up makes no sense.

## 1. The case

`runs/cloud/tobycm1/vb-tobycm1-10-toby-r2` (the batch tobycm1, "Complete Minecraft", vanilla perception),
`gave_up` at 129.9 min with full gear, health 20, 14 ender pearls and no blaze rod, in the Nether.

| Time | What happened |
| --- | --- |
| 126.3 min | `mc.goTo({x: -87, y: 32, z: -179}, {range: 12, timeoutMs: 90000})` from (-102, 46, -131), toward the fortress. |
| recording 379 to 386 s | The walk dug a shaft at (-81, 43..41, -158) and (-82, 42..35, -158), stood on a netherrack block hanging at (-82, 34, -158), and dropped three blocks onto the gravel at (-82, 31, -159). The trace's corner lines listed (-82, 35, -158) and (-82, 32, -159) as its landings before the descent. |
| 386.8 s | On the gravel. Lava under it (y 28 to 30) and at y 31 on every side, air up to a netherrack roof at y 37, the fortress's pillar of nether brick three blocks west (x -85 at z -159, -84 at z -160) with two cells of lava between, a slope of netherrack three blocks south-east, another floating gravel at (-81, 31, -161). The walk ended 20.6 from its goal (range 12); its next plan, made in mid-fall, said "no path from (-81.5, 32.9, -158.4)". |
| 3.6 min | About 20 programs. `mc.place("netherrack", {x: -82, y: 32, z: -161})` four times: "cannot_place ... had no effect; the position still holds air". `mc.pillar` and the lava bridge said 23a's refusal; `mc.placeNearby` "no spot nearby took the netherrack: ... had no effect"; crafting tables refused. `off_floating_floor` began about ten times, each "no floor that holds within 6 on foot". No pearl thrown: a program's throw under 14 is refused in an End run (`pearlsKept.ts`). |
| 129.9 min | `finish`, success false: no rods. |

Read offline on the fixture of this round (below): `floatingFloorAt` gives the gravel at (-82, 31, -159),
`floatingDangerUnder` "a floor of gravel over lava 1 below under the feet", `wayOffFloating` none. A jump
of one gap onto a floor that holds is not there, nor a wall beside the gravel to dig into: from this
gravel only a pearl gets the body off.

## 2. The causes

1. **23a's way off is on foot only.** `stepOffFloating` (floatingStep.ts) takes straight ways with no lava on
   them or beside the stand, within 6. Where there is none it says so and waits 20 s, again and again; nothing
   else in the body gets it off.
2. **The refusal's words led nowhere.** "step off it onto a floor that holds first" told the model what the body
   could not do, and `mc.place` swallowed the refusal: `placeAt` caught every error of `bot.placeBlock`, then read
   the world, found air and said "had no effect". The floating refusal sends nothing to the server, so the world
   never changes.
3. **How the walk came there: read, not reproduced (4.4).** From (-81, 48, -156) on (7580 to 7586 s of the trace)
   the walk dug down at (-82, 42..35, -158). The trace's `corner_centred` lines aim the plans' landings at
   (-82, 37..35, -158) and at the gravel, "-82,35,-158 -82,32,-159", again and again within 6 s. `work_slice_held`
   at 7582 s says the plugin's search was under way. So the bot walked the slices of a search still going on
   (status "partial": the best way found so far, which the plugin walks while it searches on). The best node so
   far was the gravel: its level is the goal's, 32. It is a dead end over lava, 20.6 from the goal. Then "no path
   from (-81.5, 32.9, -158.4)". The lava bridge's fallback then wanted 2 west from the gravel, and its first block
   was refused by 23a. What made the run search long there, where the test's walk plans its whole way at once, is
   not known. Before the walk an enderman or a creaking near held the fortress gaze for 20 s; nothing else differs
   in the trace.

## 3. The change

Two knobs, `float1Knobs` in `src/body/floatingFloor.ts` (`{ ways, cut }`, both on); both off is 10-r2's line.
23a's rules stay as they are: no block placed and none dug beside a floating block while the body stands on one.

### 3.1 The way off as a player gets off (`ways`; `src/body/floatingWayOut.ts`)

`getOffFloating(ctx)` tries three ways in order. None of them places a block.

1. **On foot.** 23a's `stepOffFloating`.
2. **The walk's planner.** `runGoal` to any cell whose floor is a full block that holds (no floating block, no
   magma) and whose feet and head cells hold no lava or fire (`plannerCells`). The cells lie within 5 rings, from
   one under the feet's level to two over it. The planner uses the plugin's own moves and prices: a simple jump
   over a gap (10c allows that over lava too), a dig into a wall, a way round. A walk veto refuses a plan with a
   block to place. 6 s at most.
3. **An ender pearl.** `aimPearl` (lavaPearl.ts) aims, within 16 and then within 32, at a landing that is no
   floating floor. Its new `accept` check holds for the aimed landing and for where every throw of the spread
   puts the body.
   - The pearl is thrown only when the aim holds, that is, every draw of the spread lands there. From a floor that
     still stands, a throw that may miss is no way.
   - No throw at 6 health or less: the landing takes 5.
   - In an End run before the End, the floor of 14 kept pearls holds as it does for a program's throw. The
     exception is a floor over lava or over a fall the health does not outlive (`floatingDangerUnder`): the
     owner's word of 10o2, "only in mortal danger", as escape_lava's pearl has it. A floor of falling blocks over
     lava with no other way off is that: one block set or dug beside it, and it goes.

`reflexes.ts` `off_floating_floor` runs it, with a limit of 16 s when the knob is on. With no way found, 23a's
quiet of 20 s holds as before. What the way off found last is kept, with the block it stood on, for the
refusal's words (`noteWayOff`).

### 3.2 The build cut off (`cut`)

- **The body is asked off at once.** A block refused on the floating floor records the ask (`buildAskedAt`).
  `floatingStill` then begins `off_floating_floor` within 3 s of the refusal, without its still wait of 0.5 s,
  and the reaction cuts the program that asked. The reaction's reason reads: "standing on gravel at (...) ...: a
  block asked to be placed there was refused, the build cut off".
- **The refusal's words.**
  - "no block placed while standing on gravel at (...) ...: the build is cut off and the body gets off it now (on
    foot, by a jump or a dig into a wall, else by an ender pearl); place from a floor that holds".
  - Where the way off this same block found none within the last 30 s: "the body found no way off it N s ago
    (`<its words>`) and tries again shortly; place from a floor that holds".
- **`mc.place` says the refusal as it is.** The vanilla hook's error carries `floating: true`, and `placeAt`
  throws it at once instead of reading the world and saying "had no effect".

These words are model-facing text (an error message and a reaction's reason). They were changed on purpose and
not measured with a model (4.5).

## 4. Tests and measurements

### 4.1 Unit tests

`src/body/float1.test.ts` has 4 tests:

- `plannerCells`: the ledge, a cell inside a wall, no gravel, no lava.
- `pearlWayRefusal`.
- `aimPearl`'s `accept`, on the fixture from the run's stand. Without it the nearest landing is the other
  floating gravel at (-81, 31, -161). With it the aim holds on a floor that holds, at 16 and at 32.
- The refusal's words with `cut` off and on; the ask; the way off's words for the same block and for another
  block.

The related unit tests pass too: `floatingFloor23a.test.ts`, `floatingHand23a2.test.ts`, `lavaPearl10o2.test.ts`,
`lavaPearl14v.test.ts` and `nav.test.ts`.

`npm run typecheck` is clean. `npm test` had 5864 tests with 8 failing, none of them this round's:

- `lavaHandover10z`, `veinFloor13b` and `vines19f5` pass when run alone (load).
- `offLoop28c3`, `offLoop28c4`, `boxControl`, `programs` and `supervisor` fail alone as well. They are in
  `src/brain` and `src/supervisor`, which this round does not touch.

### 4.2 The fixture

`src/body/testing/fixtures/sites/float1-10r2.json.gz` holds the box x -110..-62, y 26..60, z -182..-124 of the
Nether (101,185 cells, 23 states). It was read with `replaySite.ts` from the run's last recording piece
(`2026-12-13--<time>.mcpr`) at 360 s, before the walk's descent. At 400 s it differs only in the cells the
walk dug; the server test makes them air.

### 4.3 On a test server (`src/body/float1.itest.ts`)

The run's place is laid from the fixture, with its 43 floating gravel blocks laid as they float. The bot stands
on the run's gravel in the run's kit (14 pearls, 236 netherrack, a golden helmet and iron), in an End run, with
vanilla perception and the reflexes on. 3 reps per arm and case.

| Case | line (float1Knobs off) | fix |
| --- | --- | --- |
| `trapped`: no program | 3 of 3 on the gravel after 40 s. `off_floating_floor` at 0.8 to 1 s and at 21.5 s, each "no floor that holds within 6 on foot, 0.0 s": 10-r2's lines. | 3 of 3 off in 1.7 s. On foot none, the planner "no move from here" (0.0 s), then a pearl to (-88, 34, -148), 12.5 off (79 to 101 ms aiming). Landed on netherrack at (-87.3, 34, -147.4), health 20 to 15, 13 pearls left. |
| `place`: 10-r2's `mc.place("netherrack", {x: -82, y: 32, z: -161})`, then again every 3 s while on the gravel, 6 at most | 3 of 3 on the gravel. The first program was cut by the reflex at 0.8 s, the next five said "placing netherrack ... had no effect; the position still holds air". | 3 of 3 off in 1.2 s. The program's error at 0 s: "... the build is cut off and the body gets off it now ...". `off_floating_floor` at 0.3 s ("a block asked to be placed there was refused, the build cut off"), the pearl as in `trapped`. One program. |
| `jump`: as `trapped`, netherrack set into the lava at (-80, 31, -159), one cell of lava between | 3 of 3 on the gravel: 23a's way on foot takes no jump over lava. | 3 of 3 off in 1.5 to 1.6 s by the planner's jump to (-80, 32, -159), no pearl, health 20. |

No death, no lava, no fall in any rep. A first `jump` with the floor set south at (-82, 31, -157) took the pearl
in all three fix reps. The planner's jump there was not open: the hanging netherrack the walk stood on, at
(-82, 34, -158), is over the gap, and the plugin takes no jump with a block at head height over the gap. A
player's head would hit it too.

### 4.4 The walk, not reproduced

`walk` (from (-102.5, 46, -131.5), the run's start) and `walk2` (from (-81.5, 48, -155.5), where the descent
began) ran the run's `mc.goTo` on the fixture, 6 reps each (3 per arm; the arms do not differ for a walk).

- All 12 planned the whole way in 0.1 to 0.7 s, walked along the slope and arrived at (-79.5, 41, -175.3) within
  5 to 16 s.
- The one exception is `walk2`'s first rep: the start cell put its head in a fortress brick, and `free_head` cut
  it at once.
- None came onto the gravel.

The round first had a third knob that cut a staged walk's whole-way plan out of time back from a floating floor.
It was taken out: the run's plan was no such plan (3, point 3), and nothing showed it doing anything.

### 4.5 Not measured

- No eval run with a model: what the model does with the new words, and whether a run ends otherwise.
- `enderGravel23a.itest.ts` and `floatFloor23a.itest.ts` were not run again. Their reactions run
  `off_floating_floor` with the new way off where the way on foot finds none; with a way on foot they run as
  before.

## 5. The hold on a whole run's give-up (not changed)

`holdWholeRunGiveUp` (src/brain/loop.ts) holds a give-up with no death in a whole run only while
`WHOLE_RUN_HOLD_LEFT_MS` (60 min) or more of the deadline is left. tobycm1 ran under `EVAL_MAX_SECONDS` 10800
(3 h, `cappedBudget`), so every give-up after minute 120 passes unasked. 10-r2's came at 129.9 min with 50 min
left.

Proposed, not built: measure the threshold against the run's own span, a fifth of it and at most 60 min
(`min(WHOLE_RUN_HOLD_LEFT_MS, (deadline - startedAt) / 5)`). That is 36 min under a 3 h cap and 60 under z1's
five hours, as now. 10-r2's give-up would have been held. The owner's decision.

## 6. Open points

1. **The pearl under the 14 kept.** In 10-r2's place the only way off is a pearl, and the body throws it under an
   End run's floor of 14. Asked of the owner: a floor of falling blocks over lava counts as "mortal danger"
   (10o2's word). The model's own throw stays refused there.
2. **The walk onto the gravel** (3, point 3): not reproduced, not changed. A narrow fix in the place it happened
   would be in `walkOn.ts` `gotoOnItsPlan`, beside 12p's hold: a slice of a search still under way is not walked
   past its first landing on a floating floor over lava. It needs a reproduction first: the search that ran long
   in the run.
3. **No dig into a wall across a gap.** The planner digs only on its own moves, and the plugin's jumps dig
   nothing. A wall one gap off (as in 10-r2: the fortress's pillar two cells of lava off, the slope south-east one
   cell off at its corner) is no way off unless a dig and a jump fit one move.
4. **The other refusals of the vanilla hook** (the zone, the sight) still end in "had no effect" in `mc.place`;
   only the floating floor's is said now.
5. **The rule itself.** A block whose cell touches no floating block moves nothing by the game's rule, and is
   still refused while the body stands on one (23a's rule, the owner's word).
6. **The note of the way off** is kept for 30 s and for the same block. A body that comes back onto the same block
   within that time is told of the last try.
