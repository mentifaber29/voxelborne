# Round gap1: a reaction that ends with the threat at the bot hands over at once

On main after keep1b (`fb57958a`), in the main checkout beside other sessions (strike1, lavaedge1, float1). The batch tobycm1
(2026-12-13, code `23a2a30e`, 69 runs with the model, 26 deaths) and its death list (`runs/cloud/tobycm1.deaths.md`, section 5).

The owner's question (translated): "A reflex is there exactly to react to a situation. So even when one reflex has ended, the
next should become active right after it when the situation calls for it, at the latest after the first hit? Or does the model
request block every action of the bot?"

## The answer

The model's request blocks nothing: the reflexes' tick runs on its own timer (`TICK_MS`, 250 ms) beside the model's call and
beside any program. The gaps were the reflexes' own, three things:

1. **The quiet after a reaction.** `react()`'s `finally` set `quietUntil` half a second on (since phase 1, with no reason
   written down), and a meal's end a second; in it the tick started nothing but what saves a life from lava, air, fire and the
   like. A mob still at the bot struck in it with nothing answering.
2. **The program queued during the reaction.** `Body.runProgram` waits for the reflexes (`settledFor`, `Reflexes.settled`), and
   that wait ended the moment `takeover` cleared, before any tick had read the situation: the model's program started the same
   millisecond as the reaction ended. The next reaction then had to interrupt it and wait for it to let go (`react`, up to 4 s
   on the host's `busy`).
3. **The shield at a fight's end.** `fightMeleeWithShield`'s `finally` lowered the shield whatever the end, the mob at hand. A
   shield raised again blocks only after its use has lasted 5 ticks anew (as the 1.21.11 game behaves: a use under way is not
   begun again by a second use packet; only a release does that).

The cases (seconds before the death):

| Run | What ended | The gap | The hit in it |
| --- | --- | --- | --- |
| 42 | defend at −11.3, "it still lives after 3 hits", piglins at 1.6 | `mc.wait(20000)` began the same ms, flee_group at −10.5 | −11.1 (13.8 → 11.3) and −10.5 (→ 8.8), shield down |
| 11-r3 | defend at −13.4, cut "a dangerous group near: 1 wither_skeleton (1.8), 2 skeleton" | the program began at once, flee_group at −12.6 | −12.9 (15.7 → 13.2), shield down |
| 24 | nook at −4.2, "not made (an enderman's blow 0.2 s into the digs)" | defend at −3.6 | −4.1, shield down |
| 19 | a meal's end at −7.5 (health 4 after a fall of 17) | its quiet second; `mc.wait(8000)` running; flee at −6.0 | −6.7, a hoglin (4.1 → 2.2), shield down |
| 17 | flee_group's legs at −18.5 | its wait after them (`afterFlight`) 15 s under two skeletons' arrows | 10 → 1.5 |

Run 17 had two more of its own: the group's flight's wait after it ends early only for mobs that strike at hand (skeletons are
left out) and in a skeleton's sight only after the shooters' flight (8v, `opts.skeletons` from `zigzag`), which the group's
flight does not pass; and the critical walls from skeletons (8v's `break_off`, "walled in at once ... not a run under their
arrows", health 1.5) were cut by the acting branch's group cut ("a dangerous group near: 2 skeleton (nearest 10.9)") twice
within 0.3 s, begun again by the next tick each time, no block set.

## The change

`src/body/handOver.ts` (the decision, pure, and the knobs `gapKnobs`; `GAP1=off` switches every part off), used in
`reflexes.ts`, `shield.ts` and `body.ts`:

- **The threat read** (`threatAtBot`, `Reflexes.threatNow`): a known hostile that strikes within 5 (`HANDOVER_NEAR`;
  `mobsAtHand`: no shooter, creeper or dragon; known only), a mob's hit within 1.5 s (`HANDOVER_HIT_MS`), or the flight's
  health (`fleeAt`) with a known hostile within `ATTACKER_RANGE` (8). Not the dragon (the program's). 5 and not the 3 of
  "at hand": the defend begins at 3.5 (`DEFEND_RANGE`), and its own blows put the mob a step beyond (the server test's first fix
  arm, below: the defend "went out of reach", the piglin 3.2 to 4 off, back with a hit 0.4 s on).
- **The hand-over** (`gapKnobs.handOver`): a reaction that ends with the threat read sets no quiet, asks the tick at once
  (`setTimeout(0)`, as 10z's lava and old5's fire did), and the program waiting for the reflexes waits while the threat holds
  and no reaction has begun (`Reflexes.handOverNext`, in `settled` and in `Body.settledFor`; 1 s at most, `HANDOVER_HOLD_MS`):
  a striker a step beyond the defend's 3.5 is fought at the tick it closes in, not after the program has begun. The next
  reaction's start ends the hold. Not under a preempt (its next reaction is chosen already); the tick at once no closer than
  250 ms (`HANDOVER_AGAIN_MS`). The trace says `hand_over` (the eval
  runner's list: "defend ended with piglin at hand, the shield kept up").
- **The hit's tick** (`gapKnobs.hitTick`): a mob's hit with no reaction under way ends any quiet and asks the tick 50 ms on
  (`HIT_TICK_MS`: the hit's health come), not up to a quarter second on.
- **The quiet yields** (`gapKnobs.quietYields`): the quiet after a reaction or a meal does not hold while the threat is read.
- **The shield kept** (`gapKnobs.keepShield`): defend's shield fight (`defendFight`'s `shieldOptions.keepUp`) that ends by its
  own rule (not cut, not a kill) with the threat read leaves the shield up and marks it (`keepShield`). The next defend whose
  fight is the shield's melee one (not an enderman's, a drowned's or a silverfish's) takes it as raised (`takeKeptShield` in
  `fightMeleeWithShield`: its 5 ticks already run); any other reaction, a meal, the program or no reaction gets it lowered
  first (`Reflexes.dropKeptShield`: at a reaction's start, after a tick once the hold is over, and as `settled` lets the program
  go).
- **Run 17's two** (`gapKnobs.afterSkeletons`, `gapKnobs.lowWalls`): the group's flight passes `afterSkeletons`, so its wait
  after it ends in a skeleton's sight as the shooters' flight's does (and the tick follows at once); 8v's own walls
  (`shooterWalls`, not 17d's or 21b's, which set `lowWalls` too) are not cut by the group read.

No model-facing text changed: no prompt line, no event the model reads (the `hand_over` line is the trace's only), no error.

### The owner's limit: what the body does on purpose stays

Passed on after the first commit (the owner's word of 2026-12-13, said of the lava round): the intended behaviour while the
bot burns or is hit on purpose (the blaze cage's build, a body walled in that still burns or is shot at) must not change so
that it then wants to flee. So every part above is for a reaction's end with the threat at the bot in the open, the deaths of
tobycm1, and stands back where the body is held by rules of its own (`ownRulesOf`, `Reflexes.ownRulesNow`):

- the blaze cage's phase (`cagePhase.ts`, set only while a `mc.blazeCage` call runs: build when nothing is near, fend off near
  foes while building, farm inside without the shield; 5w, 5y, 21a, chk3c, 27a);
- walls round the bot as the tick reads them (`sealedIn`, `sealedAround`, the hold beside `heldWallsActive`): walls, break_off,
  dig_in, wall3's hold, burning or shot at in them;
- a fight of a skill's own (`activity.fighting`: `mc.attack`, the cage's, the cubes', the dragon's).

Then no threat is read (so no hand-over, no quiet given up, no shield kept) and a hit asks no tick of its own. Blazes are no
threat of this round anywhere (`OWN_RULES_KINDS`: their fire is the cage's and the blaze rest's, 18j), and fire is none either
(a burn is no mob's hit). Nothing of this round adds a reason to flee: the hand-over, the hit's tick and the yielded quiet only
let the tick read sooner, and the tick decides by its rules as before. The one part that changes walls on purpose is run 17's:
8v's walls from skeletons are no longer cut by the group read (there the cut only began the walls again at the next tick, no
block set, no flight). `GAP1_TRACE=1` prints a line wherever a part acts, for the measure below.

## Tests

- `src/body/handOver.test.ts` (7 tests; the seventh `ownRulesOf` and `OWN_RULES_KINDS`): the threat read (a striker near, a hit within 1.5 s and not after, the flight's
  health with one near, nothing), the hand-overs' pace, the kept shield taken once and per bot.
- `src/body/gap1.itest.ts` on a test server made for it (`npm run test:file -- src/body/gap1.itest.ts`), run 42's pattern in
  the arena: the bot in iron with an iron sword and a shield in the off hand, one piglin with a golden sword and 200 health
  (it lives through the defend's 20 s), the model's `mc.wait(20000)` asked for 14 s into the defend; reps alternate the line
  (every `gapKnobs` off) and the fix. The last run, 8 reps, every one passed and none died:

  | | Line (4) | Fix (4) |
  | --- | --- | --- |
  | the first defend's end | "it still lives after 24 to 27 hits" 3, "went out of reach" 1; the piglin 3.3 to 4.7 off | "it still lives after 25 to 27 hits" 4; the piglin 3.3 to 4.2 off |
  | `hand_over` | none | 4 of 4, at +0 to 1 ms, "the shield kept up" |
  | the program before the next reaction | 4 of 4, 1 to 2 ms after the end | 0 of 4 |
  | the next defend after the end | 546 to 636 ms | 3 to 276 ms |
  | the shield at its start | down 4 of 4 | up 4 of 4 |
  | a hit with the shield down in between | 2 of 4 (+336 and +395 ms, 20 to 17.5) | 0 of 4 |

  Two runs before it, on the way:
  - the first, with the threat read at 3 (`mobsAtHand`'s own) and the hold only until the next tick: the line's 2 reps as above
    (next defend after 1.8 s and 0.56 s); in both fix reps the defend ended with the piglin beyond 3 (its own blows'
    knockback), no hand-over: one "went out of reach after 10 hits" and the piglin's hit came at +424 ms with the shield down,
    the other's program began first and the next defend came at +296 ms. Hence 5 (`HANDOVER_NEAR`) and the hold while the
    threat holds;
  - the second, 6 reps: the line 3 of 3 with the program first and the next defend after 529 to 561 ms, a hit with the shield
    down in 2; the fix handed over 3 of 3, the shield up and the program after the next defend in 2 (next after 530 and 2 ms);
    in the third the last blow put the piglin to 5 off and beyond, the threat ended, the program began at +128 ms and the
    defend 1054 ms after the end, with no hit between. The test's check takes that case as the design has it (no program before
    a next reaction within the hold).
  A teardown of the test let the waiting program start as the reflexes were stopped, beside the piglin (one rep's bot died
  after its watch had ended); the piglin now goes first.
- The owner's limit (after the first commit; `GAP1_TRACE=1`, every part of the round prints a line where it acts), one test
  server, the round's own test and six drills of the cage, the blaze rest and the walls, all with gap1 on, 47 tests, all passed:

  | Drill | What it holds | Passed | Where gap1 acted |
  | --- | --- | --- | --- |
  | `gap1.itest.ts` (2 reps) | run 42's defend | 2 of 2 | the fix's rep: the shield kept, the hand-over |
  | `fireWalls13q.itest.ts` | walled in by the blaze spawner, a fireball's fire in the bot's cell | 1 of 1 | nowhere |
  | `lowWalls8v2.itest.ts` | 8v's walls under three skeletons at health 6 (walls and flight arms) | 24 of 24 | 2 hits' ticks, both in the flight arm (no walls, in the open) |
  | `wallsHeld28b.itest.ts` | the flight's walls on a fortress bridge, wither skeletons behind, a blaze ahead, a fire in the cell | 12 of 12 | only in 28b's line arms (its held walls off, the bot not in walls): a quiet given up, 4 hand-overs (after `flee_group` and `out_of_fire`, wither skeletons near); in its fix arms (today's behaviour) nowhere |
  | `blazeRest18j.itest.ts` | the rest after a flight in four blazes' sight | 1 of 1 | nowhere |
  | `cageEnd18k.itest.ts` | `mc.blazeCage` from inside the throne's room among the blazes | 2 of 2 | nowhere |
  | `blazeCage27a.itest.ts` | the cage's last emergency, alight, a blaze over the step, four more | 6 of 6 | nowhere |

  These drills ran on the code before 29f's merge (7f2b375d, merged four minutes after the run began): 29f (`fleeRim.ts`) changes the
  group flight's refuge pick, which 8v2's flight arm and 28b's `flee_group` use. The stand-back itself (the cage's phase, walls,
  a skill's fight) does not read the flight's refuge; the drills were not run again on the merged code.
  Where no part acted, the run went through the same decisions as before the round (the parts that do not print are the
  hold, which follows only a hand-over, and the kept shield's lowering, which follows only a kept shield).
- Unit tests near the change (29 files: shield, settle, letGo13p, handBack, wedge1/2, useSlow, the chore cuts, 10z's lava
  hand-over and others): all pass. `lavaHandover10z.test.ts` failed once in that batch and once alone under load (escape_lava
  525 and 579 ms after the cut), with `GAP1=off` as well; alone it passed 3 of 3 with every knob setting: its timing, not this
  round.
- `npm run typecheck`: clean (the working tree with the other sessions' edits, and the staged commit alone). `npm test`,
  with no test server up: 5875 tests, 5 failing, none of this round's: 10z (above), `offLoop28c4.test.ts` (a timing of 13 ms
  against its bound, under load) and three of `src/supervisor` (`supervisor`, `programs`, `boxControl`: the machine's state;
  they fail alone too, and nothing of theirs is touched here).

Not measured on a server: the hit's tick and the quiet that yields (run 19's meal), the group's cut after a defend (11-r3),
the nook's end (24), run 17's wait after the group's flight and 8v's walls. They are the same hand-over (a hit, a striker near,
the flight's health) or two narrow switches; their code paths are read, not drilled.

## Open

- **Run 02 and 17e's fall rule.** The flight from a zombie was held at a drop of 4 by the lava guard ("forward would fall 4.0
  in a flight, more than it may (3)"), the zombie hit it there (9 to 6.5), and the fall came all the same. 17e is the owner's
  word ("he should not be allowed to go down 4 blocks when pathfinding, unless he places a block under himself while falling"): not
  changed here, put to the owner as a question (a fall of 4, one heart, let through in a flight with a striker at hand?).
- **The settle limit cuts fights.** `Body.settledFor` stops a reaction 20 s after the program asked to start ("it held up the
  next program"): in tobycm1 about 54 traces have such stops, `fight_shooters` 5 times (07-r5 twice at health 10 and 8),
  `fight_cubes` 4. A hand-over makes a chain of reactions longer, so the limit may cut one more often; at its cut the program
  starts as before (no hold: the limit has spoken).
- **Run 19's flight held at the edge** (`step_held` about 25 times, then the lava), run 11-r3's and 26's walls with a mob in a
  wall cell, run 42's portal not used: none of them this round's.
- The hit's tick and the quiet's yield are measured only by reading the code (above).
