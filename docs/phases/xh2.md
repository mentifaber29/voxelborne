# Round xh2: in a fight the look stays on the mob, and a hit goes out only with the look on its box

On main `3764d829` (wdig1), in the main checkout. One server job at a time: test servers made by `npm run test:file` for each run
and removed after. Scratch, not committed: the server tests' logs `xh2-smoke*.log`, `xh2-3.log` in the session's scratchpad.

In short:

- **The owner's word** (2026-12-12, translated): "he may only hit or dig what he is looking at right now, in his direct line of
  sight". Of the fights: the look does not stay on the mob; it swings, and the hit lands mid-swing.
- **Why** (combat.ts's fight with no shield: `mc.attack`, the defend reflex's fight):
  - the chase's walk (mineflayer-pathfinder's `GoalFollow`, its `monitorMovement`) sets the look to the path's next node each
    tick, level (`bot.look(heading, 0)`). mineflayer eases the sent look toward it at 3 rad/s;
  - at each hit the loop turned the look to the mob at once (`lookAt` forced; aim.ts's look-first net writes it before the hit);
    the next tick the walk took it back;
  - a watcher's client steps another player's head over 3 ticks after each packet (the 1.21.11 client's rotate-head handling: the
    living entity's head lerp with 3 steps). So the hit was seen while the head was still turning down, and the head went up again
    after it.
  - The shield fights (`shield.ts`) look at the mob each 50 ms and hit in the same turn: a flick where the point they look at jumps.
- **The change** (`fightLook.ts`, wired into `combat.ts` and `shield.ts`):
  - the keep, combat.ts's fight with no shield: in reach the walk is stopped and the look kept on the box; out of reach while the
    walk goes on, its yaw is left and the pitch is turned toward the mob;
  - the gate, that fight and both shield fights: a hit only when the look the server has meets the box and has stayed within
    15° over the last 3 ticks.
- **The knobs**: `fightLookKnobs.keep`, `.gate` (`XH2=off`: neither, the line `3764d829`; `XH2=keep`, `XH2=gate`: one alone).
- **Measured** (section 3, 3 reps an arm; `mc.attack` with a wooden sword):
  - a husk: hits mid-swing, line 3 of 18, fix 0 of 18; widest turn in the 150 ms before a hit, line 38°, fix 4°;
  - a pig that flees: line 8 of 12, fix 0 of 9; widest turn, line 43°, fix 7°;
  - the look on the box in reach: line 53 % (husk) and 27 % (pig), fix 100 % in both;
  - kills as fast: husk 5.7 to 7.0 s against 6.0 to 7.0; pig 4.4 to 4.5 s against 4.6 to 4.7.

## 1. The rule

`keepFightLook(bot, seam)` runs in `combat.ts`'s loop (`attack`; not for the dragon). It acts on each physics tick of the loop's
50 ms wait, after the walk's own look. `seam` gives:

- the target;
- whether the fight is the keep's now (`handles`): not when the chase goes into water (`chaseInWater`), nor while something held is
  in use;
- the reach rule's point (`entityInReach`);
- a point seen within `KEEP_VIEW` (8) (`vanilla.ts entitySight`, new: the reach rule's sight, farther);
- the walk (`pathfinder.isMoving`), its stop (`stopNavigation`) and the loop's own follow.

`keepDecision` (pure) gives, each tick:

- not the keep's: nothing;
- in reach: the walk stopped (nothing is gained by walking when the hit is made from here), the look kept whole;
- out of reach, standing: the look turned whole toward the mob;
- out of reach while walking, or `RESUME_TICKS` (3) ticks in a row after a stop of its own (then the walk is set again): the walk's
  yaw left (it steers by it), the pitch eased toward the mob (`bot.look` not forced).

A whole look is the look the server will have: left as it is while it meets the box (`aim.ts lookMeets`, xh1's outlines and nm1's
spared mobs included); else turned toward the reach point at aim.ts's pace (`TURN_DEG_PER_TICK`) and forced, so it goes out with
that tick's packet. With the keep on, the hit's own forced `lookAt` is left out while the keep holds the look.

`hitAllowed(bot, target)`, the gate, before each hit of combat.ts's fight and of both shield fights (`fightWithShieldHere`,
`fightMeleeWithShield`):

- the look last written, from the eyes the server has, must meet the box (`sentLookOn`); else the hit waits (`heldOff`);
- and it must be settled. `settledOver` (pure) asks whether the looks written at the last 4 ticks and the one now all lie within
  `SETTLE_DEG` (15) of the one now. That spans `HIT_SETTLE_TICKS` (3, the watcher's steps) or more;
- a hit held for the settling alone for `GATE_WAIVE_MS` (300) goes out with the look on the box (`waived`): a mob that circles the
  bot fast. Not met in the runs.

A held hit is no failure. combat.ts's loop goes on with its wait. A shield fight keeps its shield as it is, and tries again on its
next turn.

`fightLookReport(bot)` counts the keep's ticks, turns, pitch turns, stops and resumes, and the gate's holds and waivers: for the
tests, not in the trace.

## 2. Found while measuring

- The first smoke run kept the look only when standing. The pig fled and the walk followed. The walk's level look, and the turn down
  at the reach's edge, made each hit after the first a turn of 13 to 22° in 150 ms (2 of 4 over 20°). Since then a walk's pitch is
  turned toward the mob too.
- The gate's first window compared the look now with the one written 3 ticks earlier. When no packet had been written since the
  last tick, that spanned 2 ticks, and one hit turned 20° in 150 ms. The window now holds the looks of the last 4 ticks and the one
  now, each within 15° of the one now.

## 3. Measured

`src/body/fightLook.itest.ts`, `XH2_REPS=3 npm run test:file -- src/body/fightLook.itest.ts`. The setup:

- the sky arena (reflexes off, cosmetics off);
- the bot at the origin facing east, a wooden sword in hand, resistance;
- a husk summoned 6 to the north (it comes), or a pig 3 to the north (it flees when hit);
- `attack(ctx, target, { timeoutMs: 30000 })`.

The client's writes are hooked. A hit is a `use_entity` attack at the target. "On" means the look last written puts the crosshair on
the box (the ray within 3). "Mid-swing" means more than 20° between the look written 150 ms or more before the hit and the hit's own
look: a watcher sees the head still turning. "Swings" are packets in reach more than 20° from the one before.

| Case | Arm | killed | ms | hits | on | mid-swing | widest turn in 150 ms | in reach: packets, on the box | swings |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| husk | line | 3/3 | 5956, 6708, 7046 | 18 | 17 | 3 | 38° | 92, 53 % | 2 |
| | fix | 3/3 | 5734, 6742, 6994 | 18 | 18 | 0 | 4° | 75, 100 % | 0 |
| pig | line | 3/3 | 4622, 4736, 4696 | 12 | 12 | 8 | 43° | 71, 27 % | 8 |
| | fix | 3/3 | 4518, 4495, 4430 | 9 | 9 | 0 | 7° | 38, 100 % | 1 |

Fix arm, all reps (`fightLookReport`):

- husk: looks kept 115 ticks, turned 30, walks stopped 14 and resumed 9; hits held 3 times unsettled;
- pig: looks kept 44 ticks, turned 31, pitch turns 20, walks stopped 11 and resumed 6; hits held 4 times off the box and 18 times
  unsettled.

No hit was waived in either case.

The pig took 3 hits in the fix (4 in the line). Each of the line's first hits had come at once, the next ones at a full swing
cooldown as in the fix. The one swing in the fix's pig was a packet in reach that was not a hit's.

Unit: `src/body/fightLook.test.ts`:

- the keep's decision in reach, out of reach walking, after a stop and its resume, standing, and when the fight is not its own;
- the settled window: within 15° over 3 ticks, one degree over, too few ticks, and a turn and back;
- the gate's answers: hit, unsettled, waived after 300 ms, off.

## 4. Model-facing text

None. A held hit says nothing; the fights' results are worded as before.

## 5. Open points

1. Not seen in a game, nor with the reflexes on. The defend reflex's fight is `combat.ts`'s too, but the run measured `mc.attack`
   alone.
2. The shield fights have the gate only. Their look each 50 ms is as before, and they were not measured on the server.
3. The other places that hit are as before: the creeper's, the witch's and the shooters' fights, the blaze cage, the endermen's
   fights, the small magma cubes' swat, pvp1's blow back, the ghast's fireball hit back, the crystals, the silverfish, the boats'
   sweeps, the pillar's and the wall window's hits. So is the dragon's fight.
4. The waiver lets a hit out with the look on the box but unsettled after 300 ms. Not met in the runs.
5. While the walk goes on, the keep leaves its yaw. No hit is made then: in reach the keep stops the walk first.
6. Where the keep does not act (a chase into water, something held in use), the hit's own forced turn is as before. The gate then
   holds the hit until that turn has settled, 300 ms at most. Not measured.
