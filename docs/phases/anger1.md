# Round anger1: an enderman made angry and lost keeps the pearl hunt off deadly edges

On main at `258edfb6`, in the shared checkout (another session's round lip1 works in `nav.ts`, `reflexes.ts`, `lavaGuard.ts`
and `AGENTS.md` at the same time; only anger1's hunks are in its commit). No eval run, no model call. Server tests on a test
server the runner made (`npm run test:file`). Scratch, not committed: the session's scratchpad `tc1/16/` (run 16's trace) and
`rec/16/` (the recording's piece that holds the death), read with `~/.cache/voxelborne/review-tools/replay_blocks.cjs` and
`terrain.cjs` (the ground round a point at a moment, a map per y level); the drills' samples under `runs/anger1/`.

Files: `src/body/angerLeft.ts` (new: the endermen kept as angry, the hunt's walk hold, `angerKnobs`), `src/body/nav.ts`
(`holdWalkDanger`, `judgeWalkMode`'s `held`), `src/body/pearlHunt.ts` (the hold round the whole call), `src/body/endermanFight.ts`
(`rimStep`: 16q's step in the fight), `src/body/endermen.ts` (the hunt's fight asks for it), `src/body/angerLeftAnger1.test.ts`
(new, unit), `src/body/angerLeftAnger1.itest.ts` (new, the drills), `AGENTS.md` (the module in the map), `docs/DEVELOPMENT.md`
(the roadmap), this record.

## 1. The case

tobyclara1 run 16 (2026-12-11, the cloud's batch of 24 whole runs of `z1-dragon-from-nothing`, bot Toby with Clara's profile,
line `94a8e02d`): "Toby burned to death" at (538, 41, 54) in the Nether after 120 min, in iron armour with a golden helmet, a
shield in the off hand, inside `mc.pearlHunt`.

Read from the trace and the recording (seconds before the death):

- -74 s: the hunt stared at an enderman (19040) 37 blocks off; it turned angry and teleported. 15 s later the hunt let it go
  ("not followed through the rock") and walked on.
- About -18 s: the hunt's walk went along a ledge of netherrack at (532 to 536, 58, 31 to 33). The recording's ground: open to
  the north and the east, 30 blocks over the lava sea, the slope's wall inland at (536 and west, 59 to 61, 34). The walk was
  calm (5q: full health, no reaction, no hostile within 5): no edge cost, the shortest way along the rim. The lava guard held the
  keys once at (534.2, 58, 32.56).
- -11.3 s: 19040, angry still, teleported in 3 blocks off. The walk had stopped with the bot on the ledge's outer corner, x 536.9,
  its box 0.2 over the drop.
- The hunt's fight began there: a narrow place (10l), so no move, sneak held, the shield raised. Its blow came 0.2 s in, before
  the shield blocks (5 ticks). The fall's ticks: sneak held, the body lifted 0.6 and carried 1.5 east, 31.6 down into the lava.
- A pearl got it out, burning at 9; 19040 struck again; dead 9 s after the fall.

Two things let it happen. The walk knew nothing of an enderman that was angry at the bot a minute before: 5q's danger mode looks
at what is near now, and one lost behind the rock is nothing to it, though an angry enderman comes back by teleport (19040 did,
53 s after it was lost, and again after the pearl). And the hunt's own fight had no step out of the push: 16q gave fight_close
the step (`edge.ts` `stepOutOfThePush`, its rim guard after each swing), but the hunt's fight sets `activity.fighting`, so the
reflexes stand back, and its narrow-place rule holds the body where the walk left it.

## 2. The owner's word

After the round's look at both falls of the day into the lava (runs 16 and 18), 2026-12-11: "normally he should not stay at
deadly edges where a blow can throw him into lava" (translated). The fix proposed for run 16 and chosen ("Only run 16"): while an
enderman it made angry lives, the pearl hunt walks in the danger mode, not over edges above lava or a deadly depth; the hunt's own
fight gets 16q's step off the rim, as the defend has it. Run 18's case (a bridge of one block over the lava sea in a blaze's line
of fire, the model's own way) is not part of this round.

## 3. The change

`angerLeft.ts`:

- **The endermen kept as angry** (`nextAnger`, pure): an enderman known (the profile's rule, `endermanKnown`: in sight, heard,
  or its hit) and angry (the game's flag, `endermanAngry`, or provoked by the bot, `isProvoked`) is kept from that moment. One
  kept stays while it is out of sight or gone from the entities; it is let go of when it is dead (in the entities, `deathOf`, or
  the bot's `entityDead` at any time, between two hunts too), seen calm, or `ANGER_KEEP_MS` (180 s) after it was last known
  angry (three times run 16's 53 s).
- **The look** (`noteAnger`): every 5 physics ticks while a hold is on; a calm enderman never kept costs no sight ray.
- **The hold** (`angerWalkHold`): round the whole of `mc.pearlHunt` (`pearlHunt.ts`, the call's body now `huntPearls`). While an
  angry enderman is kept, the hold's reason holds the walks in 5q's danger mode (`nav.ts` `holdWalkDanger`: `judgeWalkMode`
  takes a `held` reason after its own three; `updateWalkMode` asks the holds). The danger mode's rules are 5q's, unchanged: a step
  beside a deadly drop (20 or more, or onto lava or fire, no railing) costs three times `CLIFF_EDGE_COST`, near the bot or along a
  walk to a goal within 24; lava beside a cell costs. The hold says when it begins and ends as the hunt's lines (`pearl_hunt`,
  in an eval's trace). Only the hunt's walks: every other walk is as before.
- **The hunt's fight** (`endermanFight.ts`, the option `rimStep`, asked by `endermen.ts` `huntEnderman`): 16q's step out of an
  enderman's push (`stepOutOfThePush`, the stand within the step's reach where its open blow does not carry the bot over a
  deadly edge, no walk) at the fight's start and after each of its swings, from 150 ms to 1 s after it, on the ground (the moment
  of shield.ts's rim guard). The shield is left up at the step's end (`keepShield`, 19d2's, as rimCharge's): without it the step
  lowered it there and the fight raised it again, its quarter second begun anew, and the drill's fix took an open blow in each of
  4 fights at that moment. After a step the footing is read again: on a narrow place the fight stands where the step put it,
  sneak held; on wide ground it goes on as there. The step's words follow the fight's in its words (the hunt's `enderman_watch`
  note: `fight` after a kill, `left` when it lives).
- **Knobs** `angerKnobs` (`walk`, `step`), both from `ANGER1` (`off`: the line, as before the round).

## 4. Tests and measurements

Unit (`angerLeftAnger1.test.ts`, 8 tests): which endermen are kept and when they are let go of (run 16's: lost, back 53 s later),
the words, `judgeWalkMode` with a hold (5q's reasons first), `holdWalkDanger` and its release, the hunt's hold with a kept
enderman, the knob off.

Server (`angerLeftAnger1.itest.ts`, a test server the runner made; samples under `runs/anger1/<a to e>/`):

- **walk** (2 reps an arm, twice: runs a and c). The line walked the ledge past the wall: 33 ticks with the feet on the row beside
  the drop in each of 4 reps. The fix: the enderman kept after it was gone from the client (its words in `walk_mode`), the walk in
  the danger mode, 0 ticks on the ledge in 4 of 4, the goal reached round the wall (0.9 from it).
- **fight** (4 reps an arm). Final code (run e): the line stood on the corner the whole fight, 8.8 to 9.1 s on the rim, no open
  blow, no fall; the fix stepped off ("no stand within 2" at the start, then "stepped to (1538, 70, 1542)" and the like after the
  enderman's swings), 2.9 to 3.2 s on the rim, no fall, one open blow in 4 fights (mid-step, from the side: pushed 0.7 inland).
  The same with the shield kept (run d): line 8.7 to 9.8 s, fix 3.0 to 3.3 s, the fix no open blow. Before the shield was kept
  (run c): the fix 1 open blow in each of 4 fights, each at a step's end.
- **Not laid: the fall itself.** The drill's enderman walks in from 5 off, and the fight raises the shield as it comes: its
  blows met the shield, and none fell in either arm. Run 16's came by teleport 3 off and struck 0.2 s after the shield went up.
  The push is real in the drill: the fix's open blows lifted the body 0.5 to 0.6 and carried it 0.7 to 0.9 (the server's
  velocity packet, about 0.28 up and 0.25 across a tick), so on the corner it would have been over. The line's two open blows on
  the corner (runs a and d), sneak held, came with no velocity packet for the bot at all and moved nothing: not understood.
- "exposed" (the seconds the push's own reading says a blow carries the bot over, with the enderman where it stands) is said
  and not held: on a promontory 11 across the enderman circling the bot makes a stand 2 or 3 inland one again (the fix 2.4 to 6.9
  s, the line 6.9 to 7.6 s).

Typecheck clean. Unit tests: `angerLeftAnger1.test.ts` 8 of 8; the walk mode's, the enderman fight's, the hunt's and the
push step's (21 files, 168 tests, and 16q's, 19d's and 11d's rim tests, 22) all pass. Server tests of the hunt, its fight and
16q, on a test server of their own: 53 of 54 (`endermen` 14 of 14, `rim16q` 1 of 1, `endermanPit13i` 2 of 2, `forestRim11j` 12
of 12, `endermanAlways16r` 11 of 11, `endermanGroup10u` 2 of 2, `leftGroup13t` 1 of 1, `pearlRoam10l` 10 of 11; `endermen` ran
before the step kept the shield up). The red one is `pearlRoam10l`'s "shield defend 1" (a blow with the shield down), red on
the line in 13k, 14e, 14h and 14l's records: the defend reflex alone, where anger1 does nothing (no `rimStep`, no hunt's hold;
no anger1 line and no step in its output). A/B, 4 reps each: `ANGER1=off` 0 of 4 with the shield down, on 2 of 4; in all 8
exactly one blow came through, whether the shield was counted up or down at it is its timing.

## 5. Open points

- Seen in no game and no run with a model.
- The danger mode only weighs a deadly edge; where no way inland exists the walk still goes along the rim (as 5q's danger walks
  do), and a walk with a goal further than 24 weighs edges within 6 of the bot only.
- The hold is the pearl hunt's: an enderman made angry by the model's own program (a look, a blow) outside `mc.pearlHunt` holds
  no walk, and the reflexes' "endermen" chore fights without it (its fight is the hunt's `huntEnderman`, so it steps out of the
  push).
- The step looks at stands within 2 (`PUSH_STAND_REACH`); with none it says so and the fight stands as before. At the fights'
  start in the drill it found none (the promontory's corner: every stand within 2 still in the push of an enderman coming from
  inland); the first step came after the enderman's first swing, and it goes by the keys with the shield up, a fifth of the
  pace: about 3 s on the rim. Run 16's blow came 0.2 s in: the step would not have been in time there; the walk's danger mode,
  which keeps the hunt off the ledge, is what answers that death.
- The line's open blows on the corner that sent no push (above) are not understood.
- Run 18's fall (a blaze's fireball mid-jump on its own bridge over the lava sea) is not touched.
