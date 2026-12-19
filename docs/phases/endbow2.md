# Round endbow2: the owner's five decisions about the bow, the arrows, the flint and the string on the way into the End

Branch `rework/phase-endbow2` from the line `4879e996`. Worktree `.worktrees/endbow2`. The follow-up of endbow1
(`docs/phases/endbow1.md`), whose four questions the owner answered. No eval run, no model call. Files:
`src/body/endBow.ts` and `src/body/endKit.ts` (decisions 1 and 2), `src/body/spiders.ts` (new, decision 3),
`src/body/gravelKit.ts` and `src/body/legGravel.ts` (new, decision 4), `src/body/bowKit.ts` and `src/body/storage.ts`
(decision 5), small hunks in `src/body/reflexes.ts` (two lines in `tick()` beside the chickens' and the leg's wood, four
name lists), `src/body/strongholdSearch.ts` (`walkTo`), `src/body/makeRoom.ts`, `src/body/hurtStanding.ts`,
`src/body/wardenFlight.ts`, `src/overlay/state.ts`; `src/body/endbow2.test.ts`, `src/body/endbow2.itest.ts`, a pin in
`src/body/endbow1.test.ts`, this record. `reflexes.ts` `coverFrom` is not touched (round cover1 works there).

**The owner's word (2026-12-14, in full):** "but before going through the end portal he should only craft arrows if he
also has a bow or can make himself one. not that he crafts arrows without a bow. he should also turn the gravel into
flint, but not for 5 minutes at most, rather until he either can't make any more arrows because he runs out of feathers
or wood or the gravel itself, or when he has reached the limit of 32. he shouldn't go looking for the cobwebs
specially. it would probably make sense, after working out the end stronghold, to activate a spider watcher until
entering the end, or until he has 3 cobwebs or a bow, so that he kills spiders he sees on the way, as he already does
for endermen or chickens in the end run, but as I said it should be deactivated as soon as he has a bow or can make
one. if he also has fewer than 8 flint+gravel together, he should just pick up the remaining gravel on the way to the
stronghold, so at most 8 gravel, with which he could then in theory make 32 arrows. and yes, 1 bow belongs to the basic
equipment and must not be deposited in the chest if that would take away the one minimum bow."

**The owner's second word (2026-12-14, in full), which narrows decision 1:** "regarding point 1, he can still make
arrows even if he has no bow, so there shouldn't be a separate lock, because the two things are independent of each
other. what I mean is that just before entering the end he shouldn't, e.g., spend extra time turning gravel into flint
to craft arrows if he has no bow at all or can't make one, since that would just be a waste of time. so I meant this
rule only narrowly, for this exact case"

**In short.** Five things, each behind a knob that is on (off: the line `4879e996`):

| | Decision | Where | Knob (environment variable `=off`) |
| --- | --- | --- | --- |
| 1 | No craft of arrows is refused. Only the flint's making at the End's portal asks for a bow carried or one that can be made of what is carried (3 string and the sticks or wood); with one to make, the bow first, then the flint. | `endBow.ts` `gravelFlintPlan`, `bowMakeable`; `endKit.ts` step 1b | `endBowKnobs.bowToMake` (`END_FLINT_BOW_TO_MAKE`) |
| 2 | That flint is made with no limit of time, until no more arrows can be made (feathers, sticks or wood, gravel) or the arrows reach the gate's 32. | `endBow.ts` `gravelFlintPlan`, `flintArrowsCap`, `flintLimitMs`, `flintOfGravel`, `endFlintSaid`; `endKit.ts` step 1b | `endBowKnobs.flintToGate` (`END_FLINT_TO_GATE`) |
| 3 | A spider watcher from the stronghold's place reckoned until the End, off with a bow or 3 string. | `spiders.ts`; `reflexes.ts` `tick()`; `strongholdSearch.ts` `walkTo` | `spiderKnobs.on` (`SPIDER_WATCH`) |
| 4 | Gravel in sight near the way to the stronghold taken until flint and gravel are 8 together; the room keeps it. | `gravelKit.ts`, `legGravel.ts`; `reflexes.ts` `tick()`; `strongholdSearch.ts` `walkTo`; `makeRoom.ts` | `legGravelKnobs.on` (`LEG_GRAVEL`), `legGravelKnobs.room` (`LEG_GRAVEL_ROOM`) |
| 5 | `mc.deposit` refuses the End run's last bow; a second bow may go. | `bowKit.ts` `depositBowRefused`; `storage.ts` `deposit` | `bowKitKnobs.deposit` (`DEPOSIT_END_BOW`) |

## 1. Arrows and the bow: only the portal's flint asks for a bow (decision 1, narrowed)

The brief's first reading was a refusal of the model's `mc.craft("arrow")` with no bow and no 3 string. **The owner's
second word took that back**: arrows may be crafted with no bow, the two are independent; what he meant is narrow: before
the step into the End the body spends no time making flint of gravel for arrows when it has no bow and cannot make one.
A refusal had been begun in this round (a pure function in `endBow.ts`, not yet wired into `crafting.ts`); it was taken
out whole before the first commit. No craft of arrows is refused anywhere, for the model or the body.

What was there and stays exactly as it was: the body's own arrows take a bow carried or the 3 string for one
(`earlyGear.ts` `bowPlan`, 18n: with no bow and fewer than 3 string it plans nothing); `descentKit.ts` only reckons arrows
and crafts none; the kit step's arrows of the flint already carried are `bowPlan`'s. The packs' helper
(`helpers.flintFromGravel`, the archery pack) is the model's own and is not held.

What changed (`endBowKnobs.bowToMake`): endbow1's `gravelFlintPlan` asked for a bow carried. It now takes "a bow carried,
or one that can be made of what is carried": 3 string and 3 sticks' worth of sticks, planks or logs (`bowMakeable`). With a
bow to make, its 3 sticks are not counted for the arrows, and the plan says so (`bowToMake: true`). At the portal
(`endKit.ts` `endKitAtPortal`): step 1 (unchanged) makes the bow where the gear's plan holds it (room1: of 3 string in
every world), so the flint's plan then finds a bow carried. Where the bow is still not carried at step 1b, the step makes
it now (`bowPlan` with `atEndPortal`, `makeEarlyGear`), and only with a bow carried after that is the flint made; else
one `end_kit` line says "no flint made of the gravel carried: no bow carried and none made (why)". With no bow and
fewer than 3 string (or no wood for the bow's sticks) the plan is 0 and nothing is said: no second is spent.

On the line the flint was already made after step 1's bow, so for a kit with 3 string the two arms end the same; the
knob's own difference is the kit whose bow step 1 did not make (its craft failed, no room), which the line then left
without flint and the fix tries once more.

## 2. The flint of gravel until no more arrows can be made, or 32 (decision 2)

endbow1's step had two limits: `END_FLINT_MS`, 5 minutes a call, and `END_ARROWS_STACK`, 64 arrows in all. With
`endBowKnobs.flintToGate`:

- **No limit of time.** `flintLimitMs()` is null; `flintOfGravel(ctx, want, null)` has no clock. The step's `stepDoing`
  has `limitMs: null`, so the observation's line of what the body does now says "N s so far" and no "of at most 300 s".
- **Up to the gate's 32.** `flintArrowsCap()` is `END_FLINT_ARROWS` (32; a number of `endBow.ts`'s own because
  `endKit.ts` imports that file; a unit test holds it equal to `END_GATE_ARROWS`). The flint wanted is the smallest of: the
  gravel; the feathers, the crafts to 32 arrows (`ceil((32 - arrows) / 4)`) and the sticks the wood makes, less the flint
  carried. So the making ends when the flint wanted is made (the arrows then reach 32, or the feathers or the sticks' wood
  are used up), when the gravel is used up, or when three rounds failed in a row (no free cell to set the gravel down
  in; unchanged). With 32 or more arrows carried none is made ("N arrows carried, the gate's 32").
- **What stays:** a call cut by a reflex or by the program's own time goes on with the rest at the next
  `mc.enterPortal` (the plan is made anew of what is carried); the rounds that fail in a row end it.

z29c's kit (2 arrows, 19 feathers, 16 gravel): the line wanted 16 flint for 66 arrows and was cut by its 5 minutes at 11
to 13 of them in this round's runs; the fix wants 8 flint for 34 arrows and takes as long as the dice need (section 7).

A model's program has its own limit (120 s unless it names more, 600 s at most): 8 flint at about 20 s a flint outlast a
program of 120 s. The call is then cut, the start's line has said that the next `mc.enterPortal` goes on, and by the
code it does (the plan is made anew of what is carried). That was so with endbow1's 5 minutes too; no test of either
round cuts the call (open point 5).

## 3. The spider watcher (decision 3)

`src/body/spiders.ts`, built as the chicken watcher (`chickens.ts`, 6f) and the enderman watcher (`endermen.ts`, 6k), a
habit of the End run's mode.

- **From when: where the stronghold's estimate becomes known.** `strongholdSearch.ts` `locate()` sets the search's
  point: `m.corner` with `how` "the eye went to it" (a thrown eye went down: the bot stands over it), "the lines" (two
  throws' lines cross) or "a guess, no eye to spare"; or `m.firstBlock`, the stronghold's own blocks seen on a walk.
  `markKnown(bot, m)` (called at the top of each pass of `findStronghold`'s loop and in `resultOf`) then calls
  `bowLock.ts` `noteStrongholdOn(bot)`: 20g2's mark, read as `strongholdOnFor(bot)`. The watcher reads that mark.
- **Until:** the step into the End (the watcher is the overworld's).
- **Off for good with a bow or the string for one:** off while a bow is carried or 3 string are. It is read from what
  is carried at each look and keeps no state of its own; it stays off because the bow and the string stay: the room
  throws neither in the End run (room1), `mc.deposit` keeps the last bow (decision 5), and with 3 string the body makes
  the bow in its next quiet moment (`earlyGear.ts`). A bow lost all the same (a death, `mc.give`) turns it on again,
  which is what the rule is for. "Can be made" is read as 3 string: the sticks are the gear's plan's to find (it makes
  them of planks or a log, and the leg takes logs off a tree in sight, 20f).
- **"3 Spinnweben" is read as 3 string.** A bow takes 3 string, a spider drops 0 to 2 string, and the owner's sentence
  before it says not to look for cobwebs. Nothing looks for cobwebs or cuts one for the watcher.
- **What:** an entity named `spider`, alive, in sight (`sight.ts` `entityInSight`), within the chicken watcher's ranges:
  30 blocks between programs (`CHICKEN_RANGE`), 16 blocks and 3 up or down for a cut into a program and on the search's
  leg (`CHICKEN_CUT_RANGE`, `CHICKEN_CUT_DY`), with a cheap way to it (`loot.ts` `cheapWay`). No search: nothing walks
  to look for one.
- **Cave spiders are left out.** Their poison, their mineshafts and cobwebs are no by-catch of a walk, and the body's
  rules for them are the flight's and the walls' (`healFirst.ts`, `webCut.ts`), not a hunt's. A jockey's spider is never
  taken either: its skeleton is a shooter in sight, which the safety refuses.
- **When (the two watchers' conditions together):** never in a fight (`activity.fighting`), the blaze cage, water or a
  boat; armed as for an enderman (`endermen.ts` `unarmedFor`: a stone or better sword, armour worth 10 points worn);
  safe by the enderman watcher's rule with the spider left out (`tidy.ts` `unsafeReason`: health 16 or more, not hurt
  for 10 s, not burning, no shooter in sight, nothing else coming; `endermen.ts` `othersHostile`: no other hostile mob
  in sight within 24, none that hit the bot in the last 30 s), no lava within 4, no narrow footing; room for string.
  Between programs always; into a program only while it walks or waits (`goTo`, `collect`, `wait`), the bot free,
  never a program that names spiders or string. No health threshold or shield rule of another reaction is changed: the
  numbers are the enderman watcher's own, read through its functions.
- **How:** `combat.ts` `attack` in melee with the drops picked up, under the fight's rule (the same safety without the
  hurt the fight takes); the reaction is in `FIGHTS`, so the reflexes end it at the flee health as they end the
  endermen's. One spider a hunt. A spider with no cheap way, or whose fight failed, is left for 2 minutes.
- **Wiring:** `Reflexes.tick()` beside the chickens: `takeOver("spiders", ...)`. In the lists the endermen's reaction is
  in: `FIGHTS`, `SHRIEKER_KEPT_OUT`, `HOLDS_IN_PLACE` (`reflexes.ts`), `DELIBERATE_REACTIONS` (`hurtStanding.ts`), the
  overlay's chores. **And the search's own walk:** the tick never cuts `mc.findStronghold` (the calls it may cut are
  `goTo`, `collect` and `wait`), and most of the way to the stronghold is inside that one call. So
  `strongholdSearch.ts` `walkTo` (a leg) stops for a spider in the cut's range and takes it, the way it stops for prey
  (13y) and a tree (20f): `spidersOnTheWay()`, at most 4 hunts a walk.

## 4. Gravel on the way to the stronghold, up to 8 flint and gravel together (decision 4)

`src/body/gravelKit.ts` (the pure half and the reasons) and `src/body/legGravel.ts` (the acting half), built as the
leg's wood (`legLogs.ts`, 20f).

- **When:** in a run for the dragon, in the overworld, from the stronghold's place reckoned (the same mark as the
  watcher's) until the stronghold is entered, read as: while the bot is not below ground (`gatherFood.ts`
  `undergroundAt`: the descent and the halls are below; the code has no mark of "entered" before the search's own
  `inAt`, which is the search's memory and not the tick's to read). While flint and gravel carried are fewer than 8
  together. A block mined gives the gravel or, 1 time in 10, a flint: each counts 1, so the take ends at exactly 8.
- **No bow condition.** The owner asked for none here, and his second word left this decision as it was. The gravel
  costs seconds; with no bow at the portal no flint is made of it (decision 1).
- **The distance: gravel in sight within 12 blocks of the eyes** (`GRAVEL_SIGHT`). It is the leg's wood's number
  (`legLogs.ts` `LOG_SIGHT`): the detour the same walk already makes for a tree, seconds there and back. The chicken
  watcher's 30 and 16 are a hunt's ranges, for prey that walks off, and wider than "just pick up" asks; the
  walk's own numbers have none for a detour. No search: nothing looks for gravel beyond what is in sight.
- **Safe ground** (`gravelCellRefusal`): at the height of the feet's floor to the head (no climb, no dig down); not the
  floor the bot stands on; the top of its column (nothing falls on the dig); resting on a whole block, itself or
  through the falling blocks under it, followed 6 deep (a gravel bank is some blocks deep: its top is taken; a column
  with air or water under it is not, since the dig's update would let it fall: no floating gravel, the owner's rule of
  2026-12-07); no lava, fire, water, magma, cactus or portal round it or under it (the drop is not lost and the bot does not dig at a lava's lip or a bank). So gravel
  under water and at a river's edge is left: what the owner's "safe" costs is the most common gravel (open point 3).
- **The moment and the safety are the leg's wood's:** between programs, and into a program only while it walks or waits
  (`goTo`, `wait`), at most once a minute, never a program that names gravel or flint; `legLogs.ts` `legUnsafe` (the
  chores' rule by the gear). Room for gravel is asked (a free slot or a stack with room); no room is made for it.
- **The take** (`fetchLegGravel`): the walk to a stand beside the block on foot only (`pickupMovements`: no dig, no
  block placed; 15 s), the dig with its drop picked up (`blocks.ts` `mine`), block after block within the same sight
  until the 8, 45 s at most; a block not reached is left for 3 minutes. The chore is `leg_gravel`, beside `leg_logs` in
  the tick and in its lists (`SHRIEKER_KEPT_OUT`, `HOLDS_IN_PLACE`, `QUIET_CHORES`, `WARDEN_CHORES`, the overlay's
  chores). As for the spiders, `walkTo` stops the search's own walk for it (`legGravelOnTheWay()`, at most 4 takes a
  walk).
- **Nothing throws it away again.** Checked: the junk rule keeps 16 gravel (`junk.ts` `SPOIL_KEEP`) and so never took
  8; the cast's room (`castKit.ts`) names gravel as a plain block, but the cast is before the Nether; the walk's
  scaffold blocks do not hold gravel. **The room did**: gravel is spoil to the body's own throw (`roomChoice.ts`
  `leastNeeded`, the smallest spoil stack first), and the model's answer to a room request may name it. So
  (`legGravelKnobs.room`, `makeRoom.ts` `gravelKeptNow`): in the End run from the stronghold on, while no more than the
  junk rule's 16 gravel are carried, the model's word for gravel is refused with the reason and the body's own throw
  looks past it. More than 16 carried is the room's as before.

## 5. One bow is the basic kit: `mc.deposit` keeps the last one (decision 5)

Where the room keeps a bow: `roomReserves.ts` (room1) reserves 1 bow when `view.endRun && bowKitKnobs.bow`: the End
run, in every world. `bowKit.ts` `depositBowRefused` takes the same condition (and its own knob,
`bowKitKnobs.deposit`): in a run for the dragon, an amount of bows asked into a chest that would leave none carried is
refused in `storage.ts` `deposit` before anything is moved (as 25f2's food), `invalid_argument` with the words below. A
second bow may go: with 2 carried, `{ bow: 1 }` is done and `{ bow: "all" }` is refused with what may go. z23a's case
(the model's `mc.deposit({..., bow: "all", ...})` 100 s after it picked a skeleton's bow up; into the End with 6 arrows
and no bow) is this one.

**What else can lose the last bow** (not changed here, open point 1): `mc.give` hands any carried item to an owner,
the bow too (`give.ts`; an owner's own order). A death loses it with everything. The room does not throw it (room1), the
junk rule names no bow, and nothing else of the body throws or stores one. A crossbow is not held: the gate counts it
for the arrows' way, but `mc.shoot` and the room's reserve know the bow only.

## 6. Model-facing text: every changed or new line

No pack, no line of `apiReference.ts`, no tool text and no prompt line is changed; the request snapshot is as it was.
The stronghold pack's arrows paragraph (the model may make flint of gravel on the walk itself) and the archery pack are
still true; the body now does part of it by itself, and its take does not cut a program that names gravel or flint
(open point 4). New or changed, each only while its thing happens:

1. **Changed** (decision 2), the `end_kit` event at the flint's start. Before: "...(a gravel block set down and mined
   again, flint 1 time in 10; at most 5 min a call); a call cut meanwhile goes on with the rest at the next
   mc.enterPortal". Now: "...(a gravel block set down and mined again, flint 1 time in 10; until they are made or the
   gravel is used up, about 20 s a flint); a call cut meanwhile goes on with the rest at the next mc.enterPortal". The
   numbers before it follow the plan ("making 8 flint of the gravel carried for 32 more arrows").
2. **Changed** (decision 2), the observation's line of what the body does now during that step: no ", ... of at most
   300 s" any more (`stepDoing` with `limitMs: null`). The step's own words, its `ends` and the cut's line are as they
   were (none named minutes).
3. **New** (decision 1), an `end_kit` line only when 3 string and wood are carried and the bow could still not be made:
   "no flint made of the gravel carried: no bow carried and none made (why)".
4. **New** (decision 3), the reaction `spiders`: its reason "a spider in sight N blocks away, alone; no bow and N of the
   3 string for one carried" (with ", cutting into the program's goTo" when it cuts) and its result "killed a spider,
   picked up N string in N s (N of the 3 string for a bow carried)" or "...: the bow's 3 string are carried, the body
   makes the bow", with "; left: why" or "; stopped: why". On the search's leg, a step line of `mc.findStronghold`:
   "on the way, a spider for the bow's string (N blocks away, alone; ...): killed a spider, ...".
5. **New** (decision 4), the reaction `leg_gravel`: its reason "gravel in sight N blocks away at (x, y, z); N flint and
   gravel carried of the 8 for the End's arrows" and its result "took N gravel of N blocks in N s: N flint and gravel
   carried of the 8 for the End's arrows". On the leg: "on the way, gravel for the End's arrows' flint: took ...". In
   a room request's result, when the model names gravel that is kept: "gravel (the gravel for the End's arrows' flint:
   kept from the stronghold on)".
6. **New** (decision 5), `mc.deposit`'s error: "cannot deposit the last bow: one bow is the End run's basic kit and stays
   carried; nothing was moved", and with two carried and both asked: "...stays carried (1 of the 2 carried may go: { bow:
   1 }); nothing was moved".

With none of these happening, every request is as before, byte for byte. None was measured with a model (no model call
in this round).

**Not changed** (the brief's list): the bow lock outside the End; the End gate's thresholds (32 arrows with a bow, 3
stacks, the pickaxes), its food, sword and water bucket; the crystals by hand; the chicken watcher's and the enderman
watcher's own behaviour; every health threshold and shield rule (the cage's too); cover1's `coverFrom`. No hunt for
string, feathers or gravel beyond decisions 3 and 4.

## 7. Tests

**Unit** (`src/body/endbow2.test.ts`, 15 tests, each decision with its knob off and on): the knobs' defaults; decision 1:
no bow with no string, 2 string, or 3 string and no wood plan no flint; 3 string and wood plan the bow first and leave it
its 3 sticks; the knob off asks for a bow carried; the body's other arrow crafts (`bowPlan`) as they were; decision 2: the
cap 32 against the line's 64, each of the four stops (feathers, the sticks' wood, the gravel, the 32), `flintLimitMs` null
against 5 minutes, the start line's exact words in both arms; decision 3: `spiderWatchOff` (the End run, the overworld,
the stronghold reckoned, a bow, 3 string), `judgeSpidersWhy` (every refusal of the two watchers), the cut and the leg's
range, the reflexes' lists; decision 4: `gravelShort`, `legGravelOff` (no bow asked), `judgeLegGravelWhy`,
`gravelCellRefusal` (each unsafe ground), the room's keep in the model's order and the body's own throw; decision 5:
`depositBowRefused` (one bow, two bows, an amount, outside the End run, the knob off). 15 of 15.

`src/body/endbow1.test.ts` (endbow1's 7 tests; a file this round did not make): its calls of `gravelFlintPlan` with the
default knobs are now given endbow1's own (`{ everyFlint: true, gravelFlint: true, flintToGate: false, bowToMake: false
}`), so its cases (the traces' kits toward a stack) stay what they pinned. 7 of 7.

**Server** (`src/body/endbow2.itest.ts`; line: the five knobs off, fix: on). The whole file ran twice.

- First (test server 1, 33 tests, 37.5 minutes): 31 green. The 2 red were the test's own: the gravel case's reps 2 and
  3 asked for a cut into the walk within the minute after rep 1's cut, where the take cuts at most once a minute and took the
  gravel between the programs instead (the numbers were right). The test now forgets the take's book before each rep
  (`forgetLegGravel`), and that case then ran 8 of 8.
- Second (a fresh test server, 34 tests with the bank's, on the final code): 33 green. The 1 red was again the test's own
  line: one 3-string rep ended with 7 gravel of 16 where 8 flint were made (it asserted "no gravel lost"). One dig's drop
  was not picked up before the step ended: endbow1's loop (`flintOfGravel`: set down, mine, count), which this round did not
  change; once in about 2,000 rounds of all runs here, with the crafting table standing beside the stand (the bow's craft
  had left it). The test now allows one gravel of the kit left behind, with that reason, and the two cases ran again: see
  below. Open point 6.

*The flint at the portal* (endbow1's arena portal, the End run on, the gate's kit, `mc.enterPortal()`, the program's
limit 600 s). Both runs together, and for the last two kits the run after the test's second fix (6 of 6):

| Kit | Arm | Reps | Flint wanted / made | Seconds of the making (rounds) | Arrows after | Gravel left |
| --- | --- | --- | --- | --- | --- | --- |
| z29c's: a bow, 2 arrows, 19 feathers, 16 gravel, wood | line | 4 | 16 / 11, 11, 11, 13 | 300.6, 302.2, 301.2, 301.5 (138 to 147): "5 min are over" | 46, 46, 46, 54 | 5, 5, 5, 3 |
| | fix | 6 | 8 / 8 in every rep | 143.2, 121.7, 310.3, 148.9, 130.9, 316.4 (57 to 151) | 34 in every rep | 8 in every rep |
| the wood ends it: a bow, 2 arrows, 19 feathers, 16 gravel, 3 sticks | line | 4 | 3 / 3 | 51.9, 63.5, 46.4, 38.5 | 14 | 13 |
| | fix | 4 | 3 / 3 | 46.2, 109.1, 116.8, 63.7 | 14 | 13 |
| no bow, no string: 9 arrows, 19 feathers, 16 gravel, wood | line | 6 | 0 | none: in the End after 2 s | 9 | 16 |
| | fix | 6 | 0 | none: in the End after 2 s | 9 | 16 |
| 3 string, no bow: 2 arrows, 19 feathers, 16 gravel, wood | fix | 6 | 8 / 8 | 177.9, 139.1, 164.2, 102.1, 220.0, 226.3; the bow made first | 34 | 8, 8, 7, 8, 8, 8 |

The fix ends at the gate's 32 (34 with the 2 carried) in every rep, with half the gravel left; the line is cut by its 5
minutes at 11 to 13 of 16. Two of the fix's six reps needed more than 5 minutes for their 8 flint (310 and 316 s, about
150 rounds): the line's clock would have cut them short of the 32. A round is 2.2 s, a flint about 22 s on average. Where
the wood ends the arrows first, both arms stop at 3 flint: nothing is made that no arrow can take. With no bow and no
string no arm makes flint (the line did not either: endbow1 asked for a bow carried). With 3 string the bow is made by
step 1 on both arms, so the line was not run for that kit; what the knob `bowToMake` adds over the line (a bow that step
1 did not make) is pinned in the unit tests only.

*The spider watcher* (the arena, the reflexes on, the End run on and the stronghold reckoned, iron armour and an iron
sword, a spider summoned 8 blocks off). Both runs together:

| | Line, 6 reps | Fix, 6 reps |
| --- | --- | --- |
| The spider after 20 s | alive in all 6; no reaction | killed in all 6, in 4.8 to 5.4 s, by the reaction `spiders` |
| String picked up (a spider drops 0 to 2) | 0 | 0, 1, 1, 0, 1, 1; none left lying |
| Health after | 20 | 20 in all 6 |

One more test each (fix, 3 runs with the first job's): with a bow carried the spider is left alone for 20 s, and so it is
before the stronghold is reckoned (then, with the mark set, it is killed); and spider after spider is killed until the
string are 3 or the bow is made of them (2, 2 and 3 hunts; the body's gear reaction then made the bow), and the next
spider is left alone.

*The gravel of the way* (a strip of its own with no roof, 12 gravel in the floor 3 blocks beside a walk of 40 blocks,
out of sight from the start; 1 flint and 2 gravel carried; `mc.goTo` to the strip's end, run again when cut). After the
test's fix, two runs:

| | Line, 6 reps | Fix, 6 reps |
| --- | --- | --- |
| Flint and gravel together after | 3 in all 6 | 8 in all 6 (1 or 2 of them flint: a dig's own flint counts) |
| Gravel left in the floor | 12 | 7 in all 6 |
| The walk | 10 s, not cut | cut once by `leg_gravel` ("took 5 gravel of 5 blocks" in 12 to 13 s), then on: 21 s |

One more test each (fix): with 8 carried none is taken, and none before the stronghold is reckoned (12 left in the floor
both); the search's leg's own hook (`legGravelOnTheWay`, 4 gravel carried) stops for the gravel in sight, takes 4 in 9.9
s and stops no more; and a bank two blocks deep that rests on stone is taken from its top (4 taken in 10.6 s, the 12
under them untouched).

*`mc.deposit` and the bow* (a chest in the arena, the End run on; the result does not vary; 3 runs with the first
job's): line: `{ cobblestone: 8, bow: "all" }` with one bow carried puts the bow into the chest. Fix: the same call is
refused, "invalid_argument: cannot deposit the last bow: one bow is the End run's basic kit and stays carried; nothing
was moved", and the bow and the 8 cobblestone are still carried; with two bows `{ bow: "all" }` is refused with "(1 of the
2 carried may go: { bow: 1 })", `{ bow: 1, cobblestone: 8 }` is done and one bow stays; outside the End run the one bow
goes.

**Neighbours on the fix** (server tests; the first twelve files one after another, the rest in four jobs side by side on
the coordinator's word):

| File | Result |
| --- | --- |
| `endbow1.itest.ts` | 24 of 24 (z29c's fix now ends at 34 arrows, inside its "up to 66"; cm4ga 4 flint as before) |
| `endKitPortal14d.itest.ts` | 2 of 2 |
| `endGate19k.itest.ts`, `endGate19k2.itest.ts` | 12 of 12, 8 of 8 |
| `bodyNowSync1.itest.ts` | 3 of 3 |
| `room1.itest.ts`, `room20f3.itest.ts` | 5 of 5, 3 of 3 |
| `earlyGear7f.itest.ts` | 6 of 6 |
| `ghastBow13o.itest.ts` | 3 of 3 |
| `endKit14d.itest.ts` | 1 of 1 (the crystals by hand on the real island) |
| `stronghold.itest.ts` | 5 of 5 |
| `legLogs20f.itest.ts` | 2 of 2 (z20d's leg inside `mc.findStronghold`: `walkTo` with the two new hooks) |
| `wayFood13y.itest.ts` | 1 of 1 (z13d's walk inside `mc.findStronghold`, the place reckoned on the way; line 0 animals, fix 5 and 4 of 5 as before) |
| `junkStronghold20g2.itest.ts`, `descentKit20g.itest.ts` | 4 of 4, 24 of 24 |
| `chickens.itest.ts` | 5 runs: 8, 8, 8, 7 and 9 of 10. Red, and red with the round's knobs off too (4 runs: 9, 8, 9, 8 of 10): below |
| `endermen.itest.ts` | 4 runs: 13, 13, 12 and 14 of 14. Red with the round's knobs off too (3 runs: 14, 13, 14 of 14): below |

**The two watchers' reds, fix against the knobs off** (the same files with `END_FLINT_TO_GATE`, `END_FLINT_BOW_TO_MAKE`,
`SPIDER_WATCH`, `LEG_GRAVEL`, `LEG_GRAVEL_ROOM` and `DEPOSIT_END_BOW` all `off`; no run on the main checkout):

| Test | Fix | Knobs off | What it is |
| --- | --- | --- | --- |
| chickens: "a cobweb mined with a sword gives string" | red 5 of 5 | red 4 of 4 | "cannot dig cobweb ...: it left the crosshair" after 1 s: a fact of the archery pack read with `bot.dig`; green in 20e's records. The line's red |
| chickens: "a program walking the strip" | red 4 of 5 | red 2 of 4 | a chicken wanders back along the strip and is left 41 to 55 off; the flake 6n, 7o and 11l describe |
| chickens: "a skeleton's arrows in the ground" | red 1 of 5 | 0 of 4 | its setup's wait for the skeleton's arrows (6o's record has the same) |
| endermen: "the three ways measured" | red 3 of 4 | red 1 of 3 | the third trap's boat "placed but not walked into (not picked up yet)": a direct call of `huntEnderman` with the reflexes off |
| endermen: "an angry enderman" | red 1 of 4 | 0 of 3 | the pearl of `defend`'s kill left lying; outside the End run |

None of these runs code of this round: in those files the End run is on with no stronghold reckoned, or off, and both
new looks of the tick return at their first check there (`spiders.ts` `stateOf`, `legGravel.ts` `wantedNow`); the room's
gravel keep asks the same mark. The counts are small: 3 of 4 against 1 of 3 is no difference that can be told from chance.
They are reported as they came (open point 8).

**Typecheck and the whole unit suite.** `npm run typecheck` clean. `npx tsx --test --test-concurrency=1
"src/**/*.test.ts"` once, on the final code, beside the last server jobs: 6,005 tests, 5,998 pass, 5 skipped, 2 red, in 33.7 minutes. The 2 red are
`src/brain/town/managers.test.ts`'s two ("the site managers are started once ...", "a manager whose process ends badly
..."): the known reds on Windows. None of the load's flakes this time.

**Test servers.** None is left up: `npm run test:servers` says "No test server is up." The first jobs ran with `--keep`
and left slots 2 and 1 up; on the coordinator's word the later jobs ran side by side without `--keep`, and the runner
took those two slots (and slot 3, which another round's `--keep` had left up with no lock) as the first free ones,
replaced the servers there with fresh ones and removed them at each job's end. A sequential job of nine files was stopped
by its own process ids when the coordinator asked for the jobs side by side.

## 8. Open points

1. **`mc.give` can still hand the last bow to an owner** (`give.ts`; an owner's own order in chat). Not held: the
   owner's word was about the chest. A crossbow is not held by `mc.deposit` either, and string, arrows, flint and gravel
   go into a chest as before (3 string in a chest end "can make a bow").
2. **The spider watcher keeps no memory**: it is off while a bow or 3 string are carried. A bow lost (a death,
   `mc.give`) turns it on again. Nothing measured how often a spider is in sight, alone, on the way to a stronghold: at
   night other mobs are usually in sight too, and then the watcher does not go (one spider alone, the enderman
   watcher's rule); by day a spider is neutral and is still killed. A cave spider and a jockey's spider are never taken.
3. **The gravel of the way is the gravel on dry, open ground**: under water, at a bank or a lava's lip, in a cave
   (below ground), in a column that floats or is deeper than 6, or above the head it is left, and no room is made for it
   in a full inventory. The most common gravel of a walk is a river's bed, which this leaves. A step into shallow water
   for it would be a new rule: the owner's.
4. **"Until the stronghold is entered" is read as "not below ground"** (`undergroundAt`): the tick has no mark of the
   stronghold entered. On a walk through a cave no gravel is taken.
5. **The model's programs.** The stronghold pack still tells the model it may make flint of gravel on the walk; that
   is true, and the body's take does not cut a program that names gravel or flint. With the body gathering 8 and the
   portal's step making the flint, the pack's paragraph could be shortened: not done (model-facing, to be measured). A
   program of the model's default 120 s is shorter than the 8 flint's making (2 to 5 minutes): the call is then cut by
   its own time and the next `mc.enterPortal` goes on, as the start's line says. What the model does with that cut was
   not seen (no model call in this round).
6. **A dig's drop left behind in the flint's making** (once in about 2,000 rounds; endbow1's loop): the loop does not
   go back for a gravel drop its dig did not pick up. It costs at most that one gravel.
7. **Not seen in a game or a whole run.** The watcher and the take were measured in the arena and on a built strip; the
   real walks of the neighbours (`legLogs20f`, `wayFood13y`) met no spider and no gravel that the rule takes. The
   `spider_watch` note the watcher emits has no listener in the eval's trace (the reaction's own `reaction_start` and
   `reflex` records are there).
8. **The watchers' flaky tests** (section 7): the cobweb fact is red on the line; "the three ways measured" and "a
   program walking the strip" fail in both arms.

## The coordinator's review (2026-12-15)

**Merged** into main with `--no-ff` (5a12afa9), beside cell1, rloop1, settle1, dive1, endbow1, cover1 and keep3. The merge
had no conflict. The `reflexes.ts` hunks sit beside the chickens' and the leg's wood and do not touch cover1's `coverFrom`.

- **The owner's five decisions are built as he said**, decision 1 in his narrowed reading: no craft of arrows is refused,
  only the portal's flint asks for a bow carried or one that can be made. Each decision has its own knob.
- **Model-facing text:** only reaction, `end_kit` and refusal lines that show while their thing happens. No prompt line,
  tool text or pack changed. None was read by a model yet.
- **Checks by the coordinator on the merged main**, the server jobs side by side on test servers of their own (removed
  afterwards):
  - `npm run typecheck` is clean.
  - The unit files of endbow2, endbow1, coverBack, endKit, earlyGear, bowLock, makeRoom, storage, reactionLock,
    strongholdSearch, settle1, cell1, dive1, the overlay and guide: 148 of 148 pass.
  - Server drills, fix arm:

    | Drill | Result |
    | --- | --- |
    | `endbow2.itest.ts` flint, 1 rep | 8 of 8 flint, 34 arrows, in the End after 193 s (86 rounds) |
    | `endbow2.itest.ts` nobow, 1 rep | no flint made, in the End after 2.8 s, the 16 gravel untouched |
    | `endbow2.itest.ts` spider and its three side cases | killed in 6 s with 1 string; left alone with a bow and before the reckoning; spider after spider until the bow |
    | `endbow2.itest.ts` gravel, gravel-off, gravel-leg | taken up to 8, none with 8 carried or before the reckoning; the leg's hook takes 4 |
    | `endbow2.itest.ts` deposit | the one bow refused with nothing moved; of two, one goes |
    | `cover1.itest.ts` open and wall, 1 rep | "went 11 blocks away from it"; "built 2 blocks of cover" in 1.0 s |
    | `cell1.itest.ts` cell, 1 rep | the zombie in the cell struck at 1.1 s and 1.8 s, dead at 1.9 s; alive, lowest 7.5 |

- **Red on the merged main, 2 of 2:** `endbow2.itest.ts` "a bank two blocks deep ... the gravel under it stays". Both times
  the take reached 8 together (1 flint and 7 gravel), but 3 blocks came off the top layer and 1 off the layer under it
  (top 9 of 12 left, lower 11 of 12). The bank rests on stone, so nothing floats or falls, but it is not what
  `gravelCellRefusal`'s column rule says it does ("taken from its top"). Told to the owner, whose word of 2026-12-15
  (translated) was: "why should the bank case be an error? he may well mine the lower block." So the behaviour stays, and
  the test now asks for 4 taken of either layer.
- **Also red, not this round's:** `chickens.itest` and `endermen.itest`, red with the round's knobs off too (the round's
  own table). Left for the owner.
- **Open points, as the round names them:** `mc.give` can hand the last bow away; the watcher turns on again after a bow is
  lost; gravel in water, caves or over the head is left; the stronghold pack still tells the model it may make flint; a
  model's 120 s program is shorter than the 8 flint's making (the next `mc.enterPortal` goes on).
- **Test servers:** the round's and the coordinator's are all removed. The round's parallel jobs also took slot 3, a
  server left up with no lock; the runner may do that by design.
