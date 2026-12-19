# Round nm1: no melee hit touches a mob to spare that is not its target (the crosshair and the sweep)

Branch `rework/phase-nm1` from main `b4626978`, worktree `.worktrees/nm1` (`.env` copied, `node_modules` a junction). Server
tests on a test server of its own (`npm run test:file -- --keep`), one job of the round at a time, each behind
`tools/coordinator/gate.mjs` (for the later jobs main's, 4f78950e's, by its path), beside 22e, dia1, gf1 and 21g2. Scratch, not
committed: the session's scratchpad `nm1/` (the trace readers `neutralhits.py` and `endhits.py`, the edit scripts `fix*.py`, the
gated job `chain.sh`, the server tests' logs `runs/*.log` and outputs `runs/*.out`, the jobs' times `runs/jobs.log`).

## The owner's word (2026-12-07, translated)

> In the ender pearl behaviour, and the Nether behaviour in general, I see that it apparently doesn't see, or doesn't act on
> it, when a peaceful piglin or zombified piglin is in its field of view, i.e. its crosshair. Then it shouldn't strike (in this
> example at an enderman). So, as in the End, before every hit in the Nether it should be checked whether the hit would land on
> an otherwise peaceful mob and make it aggressive. Or even as a general rule, central in the bot's behaviour if there isn't
> one yet; with an iron golem, for example, it must not do that either (of course only when that mob isn't the actual target of
> the action). So simply check before every hit: would it hit a mob that is otherwise peaceful and isn't afterwards. If so,
> don't strike, or aim at the target mob and jump first, so there is no sword sweep. The sweep part should already exist
> automatically, but probably not when a mob is right in the crosshair.

## 1. The case

Run z22a (main `69573e66`, test server 1, vanilla perception), trace
`snap-69573e66/runs/z22a/2026-12-07_z1-dragon-from-nothing_brain/run-01.jsonl`, read only. `mc.pearlHunt` in a warped
forest of the Nether; the bot in a golden helmet, iron chestplate, leggings and boots, an iron sword in the hand, a shield in
the off hand.

| line | t (min) | record |
| --- | --- | --- |
| 10989 | 138.26 | `boat_down`: placed oak_boat at (2.9, 36.3, -511.3) (the enderman watch's trap) |
| 10990 | 138.26 | `enderman_watch` trap placed, boat #26785 |
| 10996 | 138.28 | `hurt` by enderman #26562 from (1, 36, -511.5), the bot at (4.5, 36, -510.4), the shield down, 20 to 17.8 |
| 10992 to 11001 | 138.26 to 138.33 | `hotbar`: the iron sword's wear 0.78, 0.77, 0.76: two sword hits in the hunt's fight |
| 11002 | 138.34 | `enderman_watch` hunt "between", target #26562, 5.2 s, boats 2 to 1 (the trap's boat out), `stopped: "piglin 2 blocks away"` |
| 11006 | 138.34 | the interrupted program's observation: "enderman #26562 hostile at (2.9, 36.2, -511.3) 2.8m; oak_boat #26785 at (2.9, 36, -511.3); piglin #26404 hostile at (2.9, 37.2, -513.2) 3.5m"; the bot at (5.6, 36, -511.3) |
| 11008 | 138.34 | `reaction_start` defend: "enderman 2.8 blocks away" |
| 11021, 11024 | 138.44, 138.46 | `hurt` by piglin #26404 from the boat's place (2.9, 36.2, -511.3), the shield down: 19.8 to 17.3 to 14.8 |
| 11025 | 138.47 | defend ended: "killed it with 4 blows ..." |
| 11026 | 138.48 | defend: "attacked by piglin from 2.3 blocks"; the model: "retreating without provoking the piglins" |
| 11050 | 138.59 | a crossbow piglin's arrow (the piglins round about turned too) |

The same 80 s later (lines 11165 to 11209): the trap at (26.8, 36, -498.2) at 139.50, the sword's wear 0.71, 0.70, 0.69, the
hunt "stopped: zombified_piglin 4 blocks away" at 139.61, the observation "enderman #26870 hostile at (26.8, 36.2, -498.2);
oak_boat #26917 at (26.8, 36, -498.2); zombified_piglin #26448 hostile at (28, 36, -497.8)", then #26448's blows from the
boat's place (139.68, 139.70, the shield down), "a dangerous group near: 3 zombified_piglin" and a flight from 4.

Read in the trace: the enderman stood where the boat is (riders.ts puts a rider on its vehicle): caught in the trap. The
piglin, calm to the body before (a golden helmet worn: observe.ts reads a piglin hostile only when provoked, threats.ts
isProvoked, set by its hurt by the bot), is "hostile" within the second after the two sword hits, 1.9 across from the boat and
1 up (y 37.2 over a floor at 36: in the air, a knockback). Later it hits the bot from the boat's place: it walked into the
boat's second seat. Not "a piglin in the boat between the bot and the enderman" at the moment of the hits: the enderman was in
the boat, the piglin beside it.

The other runs: z22d's piglin blows (106.28, 106.54 min) came during a flight from hoglins with no blow of the bot before them
(the piglins' own anger); z22f's enderman blows were all of endermen the hunt fought (its targets).

## 2. The cause

`src/body/endermen.ts` `fightTrapped` (the enderman watch's fight at its boat trap, for `mc.pearlHunt` and the watcher alike)
strikes with `bot.attack` every 650 ms from its stand `STAND_OFF` 2.5 off the boat, and checks nothing of what the sword takes
along. 5j's check (`shield.ts` `strike` with `sweepWouldHit`: a hit beside a mob to spare made off the ground) held only for the
callers of `strike`, the shield fight's; some twenty places call `bot.attack` straight (the trap's fight, the hunt's first blow,
the walls' window, the pillar, the creeper, the lava bridge, the small cubes, the crystals, the dragon, the boat's break).

A sword's hit from the ground at full charge sweeps: in 1.21.11 it hurts every living thing whose box meets the target's widened
by 1 across and 0.25 up and down, within 3 of the player. The trap's boat held the enderman; the calm piglin stood 1.9 by the
boat, inside that reach. The hunt's first two hits (the sword's wear 0.78 to 0.76) swept it: hostile to the body within the
second, knocked into the air (y 37.2 over a floor at 36), the hunt's stop rule (`huntUnsafe`) let go ("piglin 2 blocks away"),
the piglin walked into the boat's free seat and struck twice through the lowered shield (19.8 to 14.8), and the crossbow
piglins round about joined. At 139.6 min the same with a zombified piglin by the next trap, its group of three after it.

The server test on that place (section 4, "trap", "trapZp") gives the same: on the line one hit sweeps the bystander, it turns
angry at the server, the hunt stops at once ("piglin 3 blocks away"); four reps of four.

Not the crosshair. The server takes a hit on the entity its packet names, with a distance check only: a mob in the line of the
look is not hit by the bot's packet, and the line's bot hits the target through it, untouched (section 4: "crosshair",
"crosshairFull", "between": 12, 12 and 28 hits through, no bystander hurt). A player cannot do that: its click lands on the first
entity the crosshair meets. That half of the rule is the project's player rule (only what a survival player can do) and the
owner's word, not this death's cause. The brief's reading, "a piglin in the boat between the bot and the enderman", is the
later scene: the enderman sat in the boat when the hits fell; the piglin took the second seat after it was swept.

## 3. The change

### 3.1 Where every hit passes

`src/body/vanilla.ts` `enforcePlayerReach` patches `bot.attack` for every caller (the reach rule, `entityRefusal`). After the
reach rule it now calls `sparingSwing` (`src/body/neutralSwing.ts`, new) with a seam of the reach rule's own reads (the target's
box, the eyes, the reach point, the block ray, the refusal, mineflayer's own attack). No caller changed: the shield fight's
`strike`, the trap's `fightTrapped`, the hunt's `firstBlow`, the reflexes' direct hits, the creeper, the pillar, the lava
bridge, the window in the walls, the small cubes, the crystals, the dragon, the boat's break all pass there.

### 3.2 The crosshair

A player clicks the first entity on the ray from its eyes; the server takes a hit on the entity the packet names, with a
distance check only, so the line's bot hit through a piglin. Before each hit: the ray of the look asked (`bot.entity.yaw` and
`pitch`, when it meets the target's box within 3), else the reach rule's point. A mob to spare (3.4) or a player whose box the
ray enters before the target's (a tie counts as before) blocks it. Then a point of the target's box is looked for (a 5 by 5
grid on each face turned to the eyes, nearest the aim asked first) whose ray meets the target first within 3 and no block
(`clearPoint`); the look is turned there at once (`bot.look(..., true)`: the look asked is set the same moment) and the hit
made; aim.ts's look-first net then writes that look before the hit's packet, in the same tick (`lookMeets` reads the crosshair
for a hit's `use_entity`, mouse 1, and takes a blocked look as one that does not meet). No free point: the hit is held.

### 3.3 The sweep

Vanilla 1.21.11 sweeps on a sword's hit at full charge, not a critical, not a sprint's knockback, on the ground, walking slow;
it hurts every living thing whose box meets the target's widened by 1 across and 0.25 up and down, within 3 of the player.
Before each hit with a sword on the ground (not riding; a fireball or wind charge is turned back, no sweep) with a mob to spare
in that reach (`sweepWouldHit`, 5j's, with 18l's margin for the piglins): the jump is pressed, and the hit made at the first
physics tick the bot is up, after that tick's movement packet (a microtask after the tick's handlers): the server has the bot
off the ground, rising: no sweep and no critical. The charge and the walk's speed are not read (a hit taken to sweep).
`strike` (shield.ts) keeps its own jump; it calls `bot.attack` only up in the air, where the rule lets it through at once.

### 3.4 The mobs to spare: one list

5j's `SPARED` (zombified piglin, piglin, enderman, iron golem, wolf, bee, llama, trader llama, panda, polar bear, dolphin, goat,
villager, wandering trader, snow golem), 8o's silverfish knob and 18l's margin moved from shield.ts into neutralSwing.ts;
shield.ts re-exports `sweepKnobs` and `sweepWouldHit` from there and its `strike` reads them (one list). `toSpare(bot, e)`:
of the list, and a piglin only while the bot wears gold (`items.ts wearsGold`: a golden piece in an armour slot) or it is calm
by the body's read (`threats.ts isProvoked`: no hurt of it by the bot, no blow of it at the bot, within 30 s). The target is
never spared for its own hit; a mob attacking the bot is spared as a bystander only when of the list (a provoked zombified
piglin stays: its group turns with it, 5j's line), an angry piglin with no gold worn is not.

### 3.5 A held hit

`bot.attack` returns as after a hit and throws nothing for the rule: the callers' own loops go on as after a swing (their
cooldown, their shield up after it); none waits on the hit, so none stands with the shield down for it. A hit waiting for its
jump is dropped (counted) when the bot is not up within 700 ms (boatSweep.ts's OFF_GROUND_MS), the shield came up meanwhile
(the hand that holds it up does not strike, as a player's), or the target went or out of reach; a newer hit takes its place.
Each decision is told to the trace as `neutral_swing` (src/eval/runner.ts), at most once in 5 s per kind and target, and
counted (`neutralSwingReport`). Nothing reaches the model: no prompt line, tool, error or observation changed.

### 3.6 Knobs

`neutralSwingKnobs { crosshair, sweep }` (`src/body/neutralSwing.ts`), both on; `NEUTRAL_SWING=off` (or `line`): both off, the
base's hits (main b4626978; z22a's line 69573e66 the same here); `NEUTRAL_SWING=crosshair` or `sweep`: that one only. With both
off `strike`'s own jump (5j) and the boat's (16u) stay.

### 3.7 Other files

`src/eval/runner.ts`: the `neutral_swing` event into the trace (one line). `src/body/neutralSwing.test.ts` (13 unit tests of the
pure decisions and the deferral with a fake bot) and `src/body/neutralSwing.itest.ts` (section 4) are new. No other round's file
is touched; 22e, dia1, gf1 and 21g2 change none of `shield.ts`, `vanilla.ts`, `aim.ts`, `endermen.ts`, `threats.ts`, `items.ts`
or `runner.ts` (their branches read on 2026-12-07).

## 4. Measurements

`src/body/neutralSwing.itest.ts` on a kept test server (`--keep`; slot 4 for the three runs below, made by the first), the
overworld sky arena at midnight (`time set 18000`), easy, the z22a kit (golden helmet, iron chestplate, leggings and boots, an
iron sword, a shield in the off hand, two oak boats; an iron axe in the crosshair cases). Line: `neutralSwingKnobs` both off (the
base's hits; `strike`'s own jump stays); fix: both on. The arms' order turned every other rep. The bystanders are summoned with a
walk of 0 (they stay where the case puts them), the angry one angered by a `damage ... by <bot>` blow. Counted a rep: the
bystander's damage events with the bot their cause, its anger at the bot at the server after (a piglin's `angry_at` memory, a
neutral mob's `anger_end_time` past the game time with `angry_at` the bot's UUID), the target dead and when, the bot's hurts (with
the shield down), the rule's counts. The cases:

- "trap": z22a 138.3 min through `mc.pearlHunt`'s own fight (`huntEnderman` at the enderman the watcher chose, its stop rule
  on): an angry enderman in the trap's boat 2.5 off the bot (`STAND_OFF`), a calm piglin with a golden sword 1.2 by the boat.
- "trapZp": the same with a calm zombified piglin (z22a 139.6 min).
- "between": the brief's reading: a calm piglin sitting in a boat 2 off, an angry enderman against the boat's far side 3.1 off;
  the reflexes on (the defend reflex, the shield fight's `strike`).
- "zpBlaze": a still blaze (NoAI) 2.4 off, a calm zombified piglin 1.2 beside it; a direct caller (`lookAt`, `bot.attack`
  every 650 ms, the sword).
- "golem": a still zombie 2.0 off, an iron golem 1.9 beside it, in the overworld; the same direct hits.
- "crosshair": a still zombie 2.8 off, a calm piglin 1.5 off and 0.25 aside on the line (part of the zombie free); an iron axe
  (no sweep), a hit every 1150 ms, at most 15 s. "crosshairFull": the piglin straight on the line (nothing of the zombie free).

| case | arm | reps | bystander hurt by the bot | angry at the bot | target killed (mean) | the rule's hits | bot hurt |
| --- | --- | --- | --- | --- | --- | --- | --- |
| trap | line | 4 | 4 | 4 | 0 (the hunt stopped after 1 hit, 0.6 s: "piglin 3 blocks away") | 4 as is, 4 sweeps | 0 |
| trap | fix | 4 | 0 | 0 | 4 (4.1 s) | 28 from a jump, 3 as is (no sweep due at that call: the bot up already or the bystander out of reach), none landed on the bystander | 0 |
| trapZp | line | 4 | 4 | 4 | 0 ("zombified_piglin 3 blocks away") | 4 as is, 4 sweeps | 0 |
| trapZp | fix | 4 | 0 | 0 | 4 (4.2 s) | 28 from a jump, 3 as is | 0 |
| zpBlaze | line | 4 | 4 | 4 | 4 (2.0 s) | 16 as is, 4 sweeps (then out of reach: the sweep's knockback) | 0 |
| zpBlaze | fix | 4 | 0 | 0 | 4 (2.0 s) | 16 from a jump | 0 |
| golem | line | 4 | 4 | 4 | 4 (2.0 s) | 16 as is, 16 sweeps | 0 |
| golem | fix | 4 | 0 | 0 | 4 (2.1 s) | 16 from a jump | 0 |
| crosshair | line | 4 | 0 | 0 | 4 (2.3 s) | 12 through the piglin | 0 |
| crosshair | fix | 4 | 0 | 0 | 4 (2.3 s) | 12 turned past it | 0 |
| crosshairFull | line | 4 | 0 | 0 | 4 (2.3 s) | 12 through the piglin | 0 |
| crosshairFull | fix | 4 | 0 | 0 | 0 (the caller's 16 s) | 52 held (13 a rep) | 0 |
| between | line | 4 | 0 | 0 | 4 (7.8 s) | 28 through the piglin | 0 |
| between | fix | 4 | 0 | 0 | 4 (7.8 s) | 28 turned past it | 0 |

The shield: no hurt of the bot in any rep, with the shield down or up; the time the enderman stood within 3 with the shield
down ("between", the fight's own swings) 8.8 s on the line and 8.3 s with the fix over four fights each. No held hit was left
open: no hit dropped for want of a jump, for the shield or for a target gone (`held.noJump`, `held.shield`, `held.gone` 0 in
every rep); every jump was let go.

Runs: `measure` (all cases, 4 reps an arm: trap, trapZp, zpBlaze, crosshair above), `measure2` (golem, crosshairFull and
between again after two changes of the test: the bystanders' walk 0 from their summon on, as the first run's crosshairFull
piglin walked 0.35 off the line before its walk was stopped and the line's hits met it no more; the anger read as anger at the
bot, as one golem of the first run's fix arm was angry at the zombie it struck, not at the bot, which `measure2` read twice),
`measure3` (between with the enderman 3.1 off). The enderman of "between" 5 off (`measure`) and 3.7 off (`measure2`) came round
the boat within its anger's 20 to 39 s in 2 of 8 and 5 of 8 reps (an approach decided before any hit, not by the arm); where it
came the line hit through the piglin (7 a fight) and the fix turned (7 a fight), the piglin never hurt. `measure`'s golem (the
anger read of before): 4 of 4 hurt on the line, 0 of 4 with the fix.

## 5. Neighbours

One run each on the same kept test server, one gated job at a time, the rule on unless said:

- `sweep18l.itest.ts` "rule" with `NEUTRAL_SWING=off`: 10 places of a zombified piglin about a blaze struck from the ground; the
  moved `sweepWouldHit` predicted the game's sweep at all 10 (4 swept, 6 not, no MISMATCH): the one list reads as 18l's did.
  With the rule on: the 4 predicted sweeps did not come (the piglin at 20.0, the blaze hit at all 10): the test marks them
  MISMATCH, which is the rule at work (the hit from a jump). Its "cage" drill (z18e-s6's spawner, the model's program, 100 s,
  the margin on): alive (lowest 7.4), no piglin hurt by the bot, none of three angry at the end, 56 hits (16 from the ground),
  4 rods. Pass 1 and 2 of 2.
- `meleeRule.itest.ts`, `shieldMixed18j.itest.ts`, `lastShield21c.itest.ts`: 27 of 29. The two reds are 5r's flight tests in
  meleeRule (five wither skeletons in a corridor: "never out of the corridor", and "defend: wither_skeleton 2.5 blocks away"
  before the flight from the group); no mob of the rule's list in them. Again with `NEUTRAL_SWING=off` (the corridor tests,
  `--test-name-pattern=corridor`): the same two red with the same words, and the third corridor test ("every way closed", green
  with the rule on) red too ("24 cells, to (1100, 1003) 0 steps"): red on the base, not by this rule.
- `endermen.itest.ts` and `endermanAlways16r.itest.ts` ("hunt", the fix arm: `mc.pearlHunt` with a calm enderman 15 off on the
  way): 15 of 15 (7 skipped by the cases' selection), the watcher's trap tests among them.
- `boatSweep16u.itest.ts` (probe and sweep, line and fix, one rep): pass. The boat broken in all four with the zombified piglin
  2.6 off in the reach, the piglin at 20.0 and calm in all four: 16u's line arm (its own jump off) is now held by this rule too
  (its hit on the ground made from a jump).
- `combat.itest.ts`: 21 of 21.

## 6. Checks

- `npm run typecheck`: clean, at each commit.
- The new unit tests (`src/body/neutralSwing.test.ts`): 13 of 13. The touched modules' unit tests with it (`aim`, `shield`,
  `shieldWood18j`, `sweepMargin18l`, `boatSweep16u`, `endermen`, `meleeRule`) and `lavaHandover10z`: 63 of 64, the one red
  `lavaHandover10z`'s timing ("escape_lava 268 ms after the cut" against its limit), the same with `NEUTRAL_SWING=off`: the
  known flake on a slow machine.
- The full unit suite once (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, at 31c5dba4, the code as it is; later
  commits change only the server test): 4,674 tests, 4,666 pass, 5 skipped, 3 fail, all known: `managers.test.ts` twice (the
  Windows reds) and `lavaHandover10z.test.ts` (293 ms against its limit; the CPU then clocked down, every round's gate shut for
  four hours).
- No model-facing text changed (no prompt line, tool, error or observation): no request snapshot, no eval.

## 7. Open points

1. **The jump's hit rises; no critical.** The hit is made at the first tick the bot is up (no sweep, no critical: 5j's `strike`
   does the same). A falling hit would be a critical (1.5 times the damage) at about 300 ms more a hit, and a hit the land can
   take away. The measured kills from a jump took as long as the line's (2.0 to 2.1 s, 4.1 s at the trap where the line killed
   nothing). Recommendation: keep the rising hit; a falling critical as a round of its own if the owner wants the "Sprung-Krit".
2. **A held crosshair hit.** With nothing of the target free to aim at the hit is held and the caller goes on as after a swing
   ("crosshairFull": 13 held in the caller's 16 s, the zombie alive). No caller steps aside for a free line. Recommendation:
   keep (a player could not strike either; every caller has its limit); a step aside only if a run shows a fight held so.
3. **The piglin's read.** A piglin is spared while the bot wears gold or while it is calm by the body's read (`isProvoked`, 30 s).
   Without gold an angry piglin is struck and swept like any foe; with gold a piglin that attacks the bot is spared as a
   bystander (not as the target). Recommendation: keep.
4. **Players in the sweep.** Players block the crosshair but are not in the sweep's list (5j's list has none): an agent of the
   team beside the target is swept. Recommendation: add players to the sweep's spare in a round of its own when a team fights
   side by side; not z22a's case.
5. **The charge and the walk are not read.** A sword's hit on the ground with a bystander in reach is taken to sweep even under
   full charge or sprinting, when the game would not: one jump more, no harm. Recommendation: keep.
6. **Not measured on the server:** the End (the crystals' hits and the dragon's with an enderman in the sweep's reach: from a
   jump now), the walls' window, the pillar, the lava bridge. The rule sits under them all. Recommendation: read the next whole
   runs' `neutral_swing` lines in the trace.
7. **Angry bystanders of the list stay spared** (a provoked zombified piglin, an angry wolf) unless they are the target: 5j's
   line (a group's anger spreads anew). Recommendation: keep.
8. **The gate.** Main's gate (4f78950e, the probe in a fresh child) read 21 to 23 for half an hour in a gate process that had
   waited all that time, at 80 to 89 % idle, while a gate started fresh passed in 47 s at 41.6: the child seems to start
   where its long-sleeping parent was put. Recommendation (the coordinator's): a gate that waits long starts itself again.
9. **A stray process.** `find.exe / -maxdepth 6 -type d -name snap-69573e66` (pid 89648, its parent gone, a core's
   worth of CPU since its start) is not this round's; left running. Recommendation: the coordinator ends it.
10. **The kept test servers.** The runner takes any free kept test server of the tests' seed, so the round's jobs ran on four:
    slot 2 (the smoke runs, left up by an earlier run), 4 (made by `measure`; `measure2`, `measure3`, the 18l rule with the rule
    off, the shield tests, the enderman tests), 3 (the 18l drill, boatSweep16u) and 5 (combat, meleeRule with the rule off). Near
    the round's end slots 2, 3 and 4 were held by 21g2's, 22c's and gf1's jobs; slot 5 (game 127.0.0.1:25805, RCON 25905) stood free,
    left up by the round's last job. None cleared (`test:servers -- clear` is the coordinator's).

## The coordinator's review

The round's base was main `b4626978`. Main has since taken the gate fix and dia1 (`876c906f`). The review merged main into the branch (`ade5c74b`, no conflict) and checked the merged code. dia1 and nm1 share no file.

- `npx tsc --noEmit` is clean on the merged code.
- Unit tests on the merged code: 139 of 139 across 18 files: `neutralSwing`, the shield, aim, vanilla, combat, endermen, the kits, and dia1's room reserves and diamond gear.
- The round ran the whole suite once at `31c5dba4`: 4,666 pass. The 3 red are the known ones (managers ×2, lavaHandover10z).
- Server test on the merged code: one job behind the gate, `neutralSwing.itest.ts`, 4 of 4 pass, one rep per arm.

  | case | arm | bystander hurt / angry | target killed | hits |
  |---|---|---|---|---|
  | trap (z22a's boat trap) | line | 1 / yes | no, the hunt stopped after 1 hit | 1 swept |
  | trap | fix | 0 / no | 4.2 s | 7 from a jump |
  | golem beside a zombie | line | 4 / yes | 2 s | 4 swept |
  | golem | fix | 0 / no | 2 s | 4 from a jump |
  | zombified piglin beside a blaze | line | 1 / yes | 2 s | 1 swept |
  | zombified piglin | fix | 0 / no | 2.1 s | 4 from a jump |
  | piglin in a boat between bot and enderman | line | 0 / no | 7.8 s | 7 through the piglin |
  | between | fix | 0 / no | 7.8 s | 7 turned past it |

  This is the round's table again on the merged code.
- The neighbours stand as the round's record has them:
  - `sweep18l` matches 10 of 10 with the rule off, and the predicted sweeps vanish with it on.
  - The two red 5r corridor tests are red on the base too.
  - The endermen tests, `boatSweep16u` and combat are green.
- **The change sits where every melee hit passes:** the patched `bot.attack`. The callers of `bot.attack` that 5j's `strike` did not cover now get the sweep check and the crosshair, among them the pearl hunt's trap, the reflexes, the pillar, the lava bridge, the crystals and the dragon.
- **Not measured on a server: the End.** That covers crystals and the dragon with an enderman near. The next runs' `neutral_swing` lines show it. Round 22d's phase 2 works on the dragon's stands and will see these lines in its drill.
- `shield.ts` keeps re-exporting `sweepKnobs` and `sweepWouldHit` from the new module, so 22e's work in that file keeps its imports.
- **Model-facing text:** none.
- **Questions:** taken with the round's recommendations, by the owner's standing word.
  - The jump hit lands rising (no sweep, no critical). A falling critical can be a round of its own.
  - A crosshair fully covered holds the hit until the caller's limit.
  - Piglins are spared only with gold worn or while calm.
  - Players are not added to the sweep's list yet.
  - An angry bystander on the list stays spared (5j's line).
- The stray `find.exe` the round saw was the coordinator's. It was ended.
- Merged.
