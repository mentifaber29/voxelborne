# Round cell1: a hostile mob that attacks the bot in its own cell is fought when the flight is not possible

Branch `rework/phase-cell1`, base `a555372c`. The round had two agents: the first built and measured the rule for the zombie
kind (sections 1 to 6a) and widened it after the owner's second and third word, then stopped with that last step never
measured; a second agent took over, checked and mended what was written, measured every kind and ran the neighbours again
(sections 3, 5b, 6b, 7, 8).

The owner's order, three words of 2026-12-14:

1. "Yes, start a round exactly for that: when a mob stands in his own block, when fleeing isn't possible he has to fight it
   instead of just standing there."
2. "So a hostile mob, of course, only one that attacks him."
3. On the kinds: "But why are some mobs left out at all? What if a skeleton stands in the block, it can just as well walk in
   and attack him? Or just as well an enderman or a brute or a creeper too? Why shouldn't he fight these then if they're in
   the block and fleeing isn't possible?" Then, on the creeper: "Yes, hit the creeper anyway, even if it probably does nothing;
   but maybe it has little health and dies after one hit." So every hostile kind that attacks from the own cell is fought,
   the walking shooters, endermen and piglin brutes too, and a creeper fusing in the own cell is struck. The warden stays
   never fought (his standing rule).

## 1. The case

cm4c-01 (`runs-cm4/snap-a555372c/cm4c-01/2026-12-14_z1-complete-minecraft_brain/run-01.jsonl`, the line `a555372c`):
"Toby was slain by Zombie" after 14.7 min at (-254, 61, -827). Night, no armour, no shield, a stone sword, 7 cooked rabbit,
2 dirt after the walls. The bot stood at the foot of its strip mine's entrance: a hole one wide and two deep (its floor at 61,
the ground's top at 63), the stair down from the south.

| t (s) | What happened |
| --- | --- |
| 867.0 | `flee_group` (24a2: no shield and no armour at night, "the fight would cost 12.5 ... away from it, not the fight"). The walls' plan: "1 to place, 0 held, can close; south 1 to place" |
| 867.7 | zombie villager #4516 strikes from the rim, at (-253.5, 63, -826); the bot in its jump (feet at 61.4): 20 to 17.5 |
| 868.1 | "a block on the east wall's top at (-253, 63, -827) in a jump, for the roof" |
| 868.5, 869.6, 870.5 | #4516, now in the bot's cell at (-253.7, 61.9 to 61, -826.7), strikes three times: 17.5 to 10 |
| 868.7 to 870.8 | the walls' own fight: 4 swings at #4516 (the sword's uses 0.87 to 0.84); two rotten flesh picked up at 871.2: #4516 is dead |
| 871.4 to 878.2 | the walls' wait strikes from the hole at the two zombies at the rim: 5 swings at #4540, 4 at #4542, most of them past the snow layer at (-254, 63, -828) ("aimed past the snow"); the sword's uses 0.84 to 0.77 (about 9, so nearly all landed); two meals begun and cut for a mob in reach |
| 878.5 | the walls end: "walls on 4 of 4 sides where it stood (2 blocks placed, 3 refused; open: over the head ...)", all three refusals the roof's cell (-254, 63, -827) "where the bot's own body is". `flee_group` ends: "no way away from them (every way on leads toward them (zombie_villager 2)): walls on 4 of 4 sides ...". Health 10 |
| 879.2 to 882.8 | eight `flee` reactions ("health 10/20 with zombie 3.2 blocks away" ... "health 3/20 with zombie 0.6 blocks away"), each 1 to 2 ms long: "no way away but into the open cave, out of gear for it: held; a hostile came close again at health N" |
| 880.2, 881.2, 882.2, 883.05 | zombie #4542, in the bot's cell at (-253.7, 61.9, -826.5) and then (-253.7, 61, -826.7), the bot at (-253.3, 61, -826.3): four blows, 10 to 0 |
| 883.05 | dead. No strike record after the one written at 881.3, and none flushed at the death |

Two corrections of the brief's reading of the trace:

- A `strike` record of the kind "spell" is written 3 s after the spell's last swing (`src/body/strikeLog.ts`, `STRIKE_QUIET_MS`).
  The record at 881.274 ("zombie #4542, 2 swings, 1099 ms") is of the swings at 877.05 and 878.15, the walls' wait, as the
  `crosshair_plant` lines and the sword's uses at 877.1 and 878.2 say. No swing was made after 878.2: the bot stood for the
  last 4.9 s and all four blows.
- #4516 did not live on: its last blow is at 870.5, and two rotten flesh came into the inventory at 871.2. The
  "zombie_villager 2" in the flight's end words is the away rule's list (`awayWords`), not a count of the living.

What #4542 had left: the bot had struck it from the hole three or four times (871.4, perhaps 872.8, 877.1, 878.2; a stone
sword does 4.6 through a zombie's two armour points), so it came down with 6.2 or 1.6 of its 20 health. One or two blows would
have killed it.

## 2. The cause (confirmed)

Who struck what: the walls (`bunker` in `src/body/reflexes.ts`) fought #4516 in the cell and the zombies at the rim, with
their own `clearCell` and the wait's `fightAtHand`. That fight ended with the walls at 878.5 (8 s with no hurt and nothing
left to place). From then on only the tick answered, and nothing in it fights a mob in the bot's own cell at low health when
walls stand round the bot:

- The tick's low-health branch (`bot.health <= fleeAt`: 12 with two hostiles within 8) answered every tick with the plain
  `flee`.
- 16o's fight in the own column (`stuckNow`, `src/body/passageFight.ts`), the cornered fight and the shut-in fight are all
  asked only with `!sealedAround(bot)`. The hole's four sides were solid at the feet and the head (the walls' south block
  closed the stair), so `sealedAround` was true. It does not ask for a roof.
- The flight itself found no refuge out of a hole two deep (a flight's walk neither digs nor climbs) and, under 17e's cave
  lock (out of gear), ended "held" at once.
- At the reaction's end, `walled` (20a: `flightWayKnobs.dig && sealedAround(bot)`) was true, and with it none of the held
  flight's answers is asked (`heldOutOfCave`: 17e2's pillar, 19c's dig-in, 22e2's walls, 17e's stand), nor 20a's dig-in. Had
  they been asked: the stand wants exactly one hostile near (there were two), and 22e2's walls want 6 blocks (it had 2).
- `recover` ended at once ("a hostile came close again": one within 5).
- wall1's fight inside the walls is the hold's. Since wall3 the hold goes on beside the reflexes as `walls_hold`, read below
  the reflexes' answers in the tick: with the flight answering every tick it never had a turn (the hold's end is in the
  trace at 883.3, "the hold in its walls over after 5 s").
- gap1's hand-over stands back where walls stand round the bot.

So the error is as the owner saw it: a hostile mob struck from the bot's own cell, the flight was not possible, and the body
stood. On the built case the line does the same in every rep (section 5).

## 3. The change

- `src/body/ownCell.ts` (new): the pure decisions `ownCellFoe({ flight, feet, mobs })` (with `inOwnCell`, `attacksTheBot`,
  `kindFoughtInCell`) and `creeperStruckInCell`, the knobs `ownCellKnobs`, the fight `fightInOwnCell` and the creeper's
  strikes `strikeCreeperInCell`.
- `src/body/reflexes.ts`: `cellMobsOf` reads the mobs; `ownCellFight` asks the decision at a flight's end and runs the fight;
  `fleeOrCellFoe` wraps the flight itself (below). Both are used by the two flights that walk under the cave lock: the
  low-health `flee` and the flight with no weapon. With no such mob every word and every step is the line's.
- `src/body/creeper.ts`: `meetOne` asks `creeperStruckInCell` and strikes (below); a creeper the strikes killed is no fuse to
  meet any more (`struckDead`, in `fuseToMeet` and at `meetOne`'s start).
- `src/body/shield.ts`: `MeleeShieldOptions.steadyLook`, passed by this fight only (below).
- `src/eval/runner.ts`: the event `own_cell` goes into the trace (the fight's or the strikes' start with the place, the health
  and the mob's id), so a death that cuts the reaction's words still shows it.
- Knobs, each on by default:
  - `ownCellKnobs.fight` (`CELL1=off` is the line `a555372c`: none of the round's parts);
  - `ownCellKnobs.steady` (`CELL1_STEADY=off`: the fight turns the look each 50 ms as the other shield fights do);
  - `ownCellKnobs.creeper` (`CELL1_CREEPER=off`: the creeper reaction as the line has it);
  - `ownCellKnobs.start` (`CELL1_START=off`: the fight only where the flight came back by itself, the first agent's form).
  - `CELL1_TRACE=1` prints each fight and strike on the console (for a neighbour's server test that prints no reactions).

### What the rule reads

- **The flight was not possible**, two reads:
  - `walled`: walls on the bot's four sides at the feet and the head (`sealedAround`: its own walls, a hole's). No walk leaves
    the cell then. This is the case's read, and "the walls with the mob inside them" at low health. Since the second agent it
    is read at the flight's start and in its course too (`fleeOrCellFoe`, `ownCellKnobs.start`): with such walls and a mob
    that attacks the bot in its cell, the flight is not begun ("no flight"), or it is cut (looked at each 100 ms), and the
    fight at its end comes at once. Why: in gear there is no cave lock, and the low-health flight from a piglin brute in the
    hole walked legs of 0.4 to 0.6 blocks a second into the hole's walls ("stood still with a mob at hand, another way each
    time") while the brute struck, until the bot died. Its end, where the first form asks, was never reached (section 5b,
    brute: the first form 4 of 4 dead, the fix 0 of 4).
  - `held`: 17e's cave lock refused the flight and it ended within 2 blocks of where it began (`heldByCaveLock`). Known only
    at the end: the lock's refusal is the flight's own.
  - Not covered because other code already fights there: the group flight's and the plain flight's "no way away from them"
    (`noWayEnd`: 22e8's fight first with a striker within reach of the walls, `awayLastFight` with no blocks, the walls' own
    `clearCell` and `fightAtHand`, wall1's fight inside the hold). After those walls stand, a low-health tick comes to the
    plain flight again, and that is the `walled` read above.
  - Not covered: a flight in full gear that got nowhere for another reason and is not shut in (the stalls' answer and 8y's
    stuck fight are there).
- **In the bot's own cell**: the mob's middle is in the column of the bot's feet cell, and its box is within the feet cell or
  the head cell (`inOwnCell`). The box's overlap alone is not taken: in the open every mob that touches the bot overlaps its
  cell, and the fight would then come before 17e2's pillar, 19c's dig-in and 22e2's walls at every held end, which were
  measured as they are. In a hole or in walls one wide the two readings are the same.
- **Attacks the bot** (the owner's second word): hostile by the body's read (`nearbyEntities` of kind "hostile": a neutral mob
  only after its own attack or, an enderman, while angry at the bot; a passive one never) and a hit of its own on the bot in
  the body's hit memory (`recentHits` in `src/body/threats.ts`), at most 30 s old (`ATTACKS_WITHIN_MS`, the memory's own
  length). The server names who dealt each hurt: mineflayer reads the damage event's `sourceCauseId`, the entity responsible,
  so an arrow's hurt counts for the skeleton that shot it, not for the arrow (a unit test reads the library's line and feeds
  the hit memory the event). A hostile mob in the cell that has not struck the bot is not fought by this rule (`calm`).
- **Which kinds** (the owner's third word): every kind, by the one fight. The first agent's first filter (the zombie kind and
  the kinds the walls keep out) was the code's choice, not his rule, and is gone. Held back, each by a rule of his that
  stands: the warden (never fought, `threats.ts` NEVER_FOUGHT), the iron golem (7o: run from, never fought), the dragon (the
  End's fight is the program's), a small magma cube (let be), and a calm mob of a kind to spare (`spareInCell`, 26c). A
  creeper is never this fight's: it is the creeper reaction's (below).
- Of several, the one that struck last.

### The fight

`fightMeleeWithShield` (as wall1's): the best weapon carried (`chooseWeapon`; none: the hand), a blow each time the weapon is
charged (650 ms for a sword, 850 for a pickaxe), the shield up between the blows where one is carried, by the shield rule as
it stands. It ends when the mob is dead or gone, out of the cell for 0.4 s, out of reach for 2 s, or after 14 s. Then the
flight's end goes on as before.

The look: the shield fights turn the look to the reach's point each 50 ms. With the mob's box round the bot's eyes that point
jumps with every step of either, the look never settles, and xh2's gate holds each blow for its 300 ms. Measured in the first
job: the blows came 0.95 s apart. With `steadyLook` the look is left while the look the server has meets the mob's box (xh2's
own keep rule) and turned only when it does not: the blows come 0.7 to 0.9 s apart. xh2's gate itself is untouched.

### The creeper's part

A creeper never strikes, so "attacks the bot" is its fuse (the swell the client is told). A fusing creeper within 7 is the
creeper reaction's: `creeper_blast` preempts every reaction that does not save a life. So its strikes are that reaction's
too, never the flight's end's (one actor). In `meetOne`, after the reaction has read its answer:

- **When:** the creeper fuses in the bot's own cell (`inOwnCell`) and no run gets out of its blast: `shut`, no straight step
  leads away at all (`bestRun` null) or the bot is at a pit's bottom (`inPit`), no sprint by it gets out (7l's `past`), and
  the answer is not the run. That is the creeper reaction's own read of "the flight is not possible". Where any run exists the
  line's answers stand as they are: the strike never takes the run's place, nor the shield's.
- **Without a shield:** in place of 24a's roof over the head at a pit's bottom (a roof over a creeper inside the pit keeps
  nothing off) and of the line's flight where no step leads away. 8m's step clear of a deep drop on the blast's push comes
  first where there is time for it (in a pit there is no drop); moved out of the cell, the strikes end at once. 24a's mark
  after a pit's meeting is kept (no way out of their area after it: that flight climbs out among them).
- **With a shield:** after 8m's step clear of the drop, and only until SHIELD_LEAD_MS and two ticks before the blast; then the
  shield up facing it, as ever. 15i's full kit keeps its one strike at the fuse and then the shield (the strikes here are not
  added to it).
- **The strikes** (`strikeCreeperInCell`): the best weapon, each at its full charge (one equipped now waits the charge), the
  look turned to it only where the look the server has does not meet its box, until it is dead, gone (its blast), fuses no
  more, is out of the cell, the shield's lead is reached, or 4 s.
- A creeper killed by them lies a second with its swell as it was: the first form met it again tick by tick ("then the next"
  eight times, seven strike calls with no swing). `struckDead` takes a dead creeper out of `fuseToMeet` and ends `meetOne` for
  it, with the round's creeper knob only, so the line is unchanged.

The creeper reaction's header still says "Never a hit on a fusing creeper (combat.ts)": that is the model's `mc.attack`
refusal, which stays; the body's strikes here are the owner's word of this round.

Not changed: 24a2's flee-first, every health threshold, the shield rules, the cave lock, what starts a flight, the walls'
plan. Nothing the model reads on an existing path changes; the new fight and strikes say themselves in the reaction's
outcome, as every reaction does (a flight not begun or cut says so in its words).

## 4. Unit tests

`src/body/cell1.test.ts` (11 tests, the run's positions): the knobs on by default; the zombie at both of its places is in the
cell, the one at the rim, one beside the hole and one over the roof's cell are not; held or walled with the zombie's hit on
record, it is the mob to fight; knob off or a flight that was possible: none; a hostile mob in the cell with no hit on
record, or one older than the memory: none (the run before 880.2 s); a calm mob to spare, a villager, an animal with a hurt
on record: none, and with the attacking zombie beside them the zombie only; of two, the one that struck last; every kind of
the owner's third word fought (23 kinds, held and walled), each not without its hit or when to spare; the warden, the iron
golem, the dragon and a small cube held back, a creeper never the flight's end's; the creeper struck only fusing, in the cell,
with no run out and the knob on; an arrow's hurt counts for its shooter (mineflayer's `sourceCauseId` line, the hit memory fed
the event).

## 5. Server test

### 5a. The first form (the first agent, the zombie kind)

`src/body/cell1.itest.ts`, on a test server of my own (`npm run test:file -- --keep`), easy, night. The arena in the sky:
dirt two thick round the bot, the bot in a hole one wide and two deep (the ground's top two above its feet), a snow layer on
the rim's north cell, a block on the east one, the run's kit (no armour, no shield, the stone sword), health 10, food 17. A
zombie held with NoAI at the rim behind the snow, 3.2 off (the second hostile that puts the flight's line at 12). A zombie
with its AI is summoned into the bot's cell and the reflexes are started. Times are from the summon; the zombie's first blow
comes 0.2 to 3.2 s after it.

Case `cell`, the run's zombie (6 of 20 health left, the less favourable of the two readings in section 1), 8 reps an arm:

| Arm | Died | Bot's strikes at it | Zombie's blows | Zombie dead | Health at the end |
| --- | --- | --- | --- | --- | --- |
| line (`ownCellKnobs.fight` off) | 8 of 8, 2.9 s after its first blow | 0 | 4 | never | 0 |
| fix | 0 of 8 | 2, both landed | 2 | 8 of 8, on average 1.35 s after its first blow (1.3 to 1.5) | 5.0 in every rep |

The line's reps are the run's death to the word: seven `flee` reactions of 0 to 2 ms, "no way away but into the open cave,
out of gear for it: held; a hostile came close again at health N". The fix's reaction: "... held; a zombie that attacks the
bot stands in its own cell, the flight shut in by the walls round it: fought where it stands with stone_sword: killed it with
2 hits ...". The first strike comes 0.2 to 0.6 s after the zombie's first blow, so the zombie's second blow lands in every
rep.

Case `fresh`, a zombie at its full 20 health (five blows of the stone sword), 6 reps an arm. This is the fight 24a2 reckons
lost from health 10 without armour:

| Arm | Died | Bot's strikes (landed) | Zombie dead |
| --- | --- | --- | --- |
| line | 6 of 6 | 0 | never |
| turn (the fight, `steady` off) | 6 of 6 | 3.2 | never |
| fix | 3 of 6 | 4.0 | 3 of 6 (health 2.5 left) |

Case `calm` (the narrowing; one rep a job, three in all), a zombie in the cell that never strikes (NoAI), the knob on: no fight of the own cell, no blow at
it in 10 s, the flights as the line's.

The first job (2 reps, before `steadyLook`): line 2 of 2 dead with no strike; the fight with the look turned each 50 ms 2 of
2 dead with 3 strikes 1 s apart against a fresh zombie. That is what `steadyLook` is for.

The same drill once more on the first agent's final code (2 reps an arm, after the trace event was added): line 2 of 2 dead with no
strike, fix 2 of 2 alive with the zombie dead 0.75 s after its first blow, calm no blow.

Env of the drill: `CELL1_CASES` (cell, fresh, calm by default; skeleton, brute, brutefresh, enderman, creeper,
creeperlow by name), `CELL1_ARMS` (line, fix, turn, end), `CELL1_REPS`, `CELL1_WATCH_MS`, `CELL1_ASSERT=0`. What asserts:
`cell` fix and `calm`; skeleton and brute fix (the fight began, a strike), creeper fix (a strike) and creeperlow fix (a strike,
the creeper dead, the bot alive). Every number of 5b was taken with `CELL1_ASSERT=0`; by them the skeleton's fix asserts would
fail (the rule does not begin: the line's `break_off` fights it first), so that case asserts nothing in the file now.

### 5b. Every kind, on the final code (the second agent)

The same hole, test server 6, the knobs as committed. 4 reps an arm, the arms in turn; times from the summon. The new cases
(`CELL1_CASES`): `skeleton` (its bow through `summonArmed`, full health, the run's kit, health 10), `brute` (its golden axe
through `summonArmed`, 12 of its 50 health; iron armour, a shield and an iron sword, health 12), `enderman` (made angry at the
bot by a damage named the bot's, full health; the armed kit, health 8), `creeper` (its AI on: it fuses at once, full health;
the run's kit, health 10) and `creeperlow` (the same with 4 health left: one blow of the stone sword). The arm `end` is the
fix with `ownCellKnobs.start` off (the first agent's form: the fight at the flight's end only).

| Case | Arm | Died | Mob dead | The rule began | Bot's strikes at it (landed) | Mob's blows | Health at the end |
| --- | --- | --- | --- | --- | --- | --- | --- |
| zombie `cell` (6 health) | line | 4 of 4 (3.1 to 4.1 s) | 0 | 0 | 0 | 4 each | 0 |
| | fix | 0 of 4 | 4 of 4, at 1.4 to 2.5 s | 4 | 2, 1, 2, 2 (all) | 2, 1, 1, 1 | 5, 7.5, 7.5, 7.5 |
| `calm` (zombie, NoAI) | fix | 0 of 1 | - | 0 | 0 | 0 | 13.2 |
| `skeleton` | line | 0 of 4 | 4 of 4, at 2.3 to 2.9 s | 0 | 4, 5, 4, 4 | 1, 0, 1, 1 | 7, 10, 7, 7 |
| | fix | 0 of 4 | 4 of 4, at 2.3 to 2.4 s | 0 | 4 each | 1 each | 6.5, 7, 7, 7 |
| `brute` (12 health) | line | 4 of 4 (2.2 to 3.9 s) | 0 | 0 | 1, 2, 0, 0 | 3 each | 0 |
| | end | 4 of 4 (2.3 to 3.1 s) | 0 | 0 | 0 | 3 each | 0 |
| | fix | 0 of 4 | 4 of 4, at 2.5 to 2.9 s | 4 | 2 each (all) | 1, 2, 1, 2 | 7.9, 3.8, 7.9, 3.8 |
| `enderman` (8 reps an arm) | line | 0 of 8 | 8 of 8, at 6.2 to 7.1 s | 0 | 7 each, by `fight_close` | 0 to 2 | 3.6 to 8 |
| | fix | 3 of 8 | 5 of 8, at 5.4 to 7.8 s | 0 | 2 to 7, by `fight_close` | 0 to 4 | 0 (3), 1.4 to 8 |
| `creeper` (20 health) | line | 4 of 4 (1.6 to 2.0 s) | 0 | 0 | 0 | the blast | 0 |
| | fix | 4 of 4 (1.6 to 2.3 s) | 0 | 4 | 3 each (all) | the blast | 0 |
| `creeperlow` (4 health) | line | 4 of 4 (1.5 to 2.0 s) | 0 | 0 | 0 | the blast | 0 |
| | fix | 0 of 4 | 3 of 4, by the first blow | 3 | 1, 1, 1, 0 | none | 10 each |

What each shows:

- **The zombie** (the case once more): as the first form. The fight now begins one blow earlier in most reps (the flight is
  not begun with the zombie in the walled cell and its hit on record), so the zombie struck once in three of four reps.
- **The skeleton** is fought by the line already: at health 10 in the hole the tick's low-health branch answers it with
  `break_off` ("walled in, skeleton about"), whose fight struck it 4 times and killed it in every rep of both arms. The rule
  never began; nothing moved.
- **The brute** is the case the first form did not reach, and the reason for `start` (section 3). The line and `end` begin the
  low-health `flee` before the brute's first blow (no hit on record yet), its legs stand in the hole, and three blows of the
  axe kill the bot inside the flight in every rep. The fix cuts the flight 0.1 to 0.5 s after the first blow, and two blows
  of the iron sword kill the brute.
- **The enderman** is fought by the line already: `fight_close` ("within reach, fought rather") killed it with 7 blows in
  every rep where it stayed. The rule never began in either arm (no `flee`, no `own_cell`). In 3 of 8 fix reps it left the
  cell by itself early and the bot died in the group's flight after; section 8 has why that is the drill's spread.
- **The creeper at full health** dies of the blast in both arms: three blows land in its 1.5 s fuse (15 of its 20 health).
  The owner's "even if it probably does nothing" holds here; nothing is lost by them (the line's roof over a creeper
  inside the pit kept nothing off either).
- **The creeper on 4 health** is killed by the first blow, 0.1 s after the summon, in three reps; nothing lost. In the
  fourth the creeper was pushed a block out of the cell by the plain flight from it before its fuse began ("fusing 1.0
  blocks away"): not in the cell, so the line's pit meeting, and it never went off in the watch. In the first shake-out
  (before the dead-creeper mend) one first blow landed and did not kill (the second did, 0.7 s later): most likely a blow not
  at full charge after the flight that ran first had switched the hand. Over the shake-outs and the measure 5 of 6 first
  blows on 4 health killed.

## 6. Neighbours

### 6a. On the first form (the first agent)

The first agent's jobs, each on a test server of its own, one job at a time, the gate before each, on the fix (the round's knobs on, each drill's
own fix arm), with `CELL1_TRACE=1`. **In none of them did a fight of the own cell begin** (no `CELL1` line in any log): no
neighbour builds this round's case, so what they show is that nothing else moved. Where the fight does not begin, the path
is the line's: `ownCellFight` only reads and returns "".

| Drill | What ran | Result |
| --- | --- | --- |
| `caveFlight17e` | fix, `flight`, 4 reps | 4 passed; alive 4 of 4, no hit, health 3 as at its start |
| `wallHoldWall1` | on, 2 reps | 2 passed; the zombie in the cell killed by the hold's own fight at 4.5 and 4.1 s, lowest health 17.6 and 17.2 (wall1's record: 4.1 s, 17.2 and 17.6) |
| `caveDigIn19c` | fix, `held`, 6 reps | 6 passed; alive 6 of 6, lowest 9.9, 3.9, 9.9, 9.9, 7.9, 12 |
| `fleeAway22e2` | fix, `corridor` and `far`, 3 reps each | 6 passed; alive 6 of 6, walled in, lowest 4.9 to 6 |
| `flightWay20a` | fix, `stand` and `crowd`, 6 reps each | 12 passed; alive 12 of 12, lowest 6.6 to 11 |
| `caveShooters20a3` | fix, `group`, 4 reps, twice; once more with `CELL1=off` | all passed (the drill measures). On: 1 dead of 8, lowest 9.8, 0, 2.8, 12.6 and 12, 12.4, 13.5, 6.5. Off: 0 dead of 4, lowest 14, 6.1, 13.5, 13.1 |
| `kinCave12r` | `edge`, `cave`, `lone9`, 4 reps each; `cave` once more with `CELL1=off` | 12 passed. `cave` on: 1 dead of 4, lowest 0, 10, 10, 10. Off: 0 dead of 4, lowest 10, 2.7, 3.3, 4.4. `edge` and `lone9` alive 4 of 4 each |
| `walls7d` | all | 4 passed |
| `wallGap18k` | knob on, 1 rep | passed; alive at 20, lowest 10.1 |
| `gap1` | line and fix, 2 reps each | 4 passed |
| `gap1b` | all cases, 2 reps; then `block` alone, knob off and on in turn | see below |
| `strike1` | fix: entry, turn, front shield, front sword | 4 passed |
| `held1` | fix, treetop, 1 rep | passed; alive, lowest 17 |
| `wallsBesideWall3` | fix, 2 reps | 2 passed; alive at 20, no blow, the hold beside the reflexes as in wall3's record |

The two dead reps are not this round's, by their own lines:

- `caveShooters20a3` rep 2 (on): one `flee` from 1.3 s to the death at 10.2 s (the walls "cannot close; east a skeleton in
  it ...", "knocked out of its cell", five blows of the zombie). The flight never came back, so the code after it was never
  reached. That drill's own record has this spread (lowest 0.3 on its line, 1 dead of 4 in `heels`).
- `kinCave12r` `cave` rep 1 (on): the `flee` "ran 28 blocks to dry open ground" (a flight that was possible: no rule of the
  own cell), the death in the `break_off` after it.

`gap1b` is red in a way of its own, with the knob off too. Its line arm (gap1b's own knob off, the run's fall) is sometimes
struck by the zombie on the canopy and knocked down the 4; the bot then has health 3 to 5.5 with the hunger bar at 4 (no
healing), and the setup of every rep after it fails its own assert ("health stays at 9 (3, food 4)"). The two whole runs with
the knob on ended so after their first rep (1 passed, 11 failed), the whole run with `CELL1=off` passed 12 of 12. Asked again
with `GAP1B_CASES=block`, 2 reps, three runs an arm in turn: with the knob **off** the line rep was struck and knocked down
in 2 of 6 (both followed by the same failed setup), with it **on** in 3 of 5. All line reps of the day: off 2 of 8, on 5 of
7. In every one of them the only reaction before the blow is `flee_group`, whose code this round does not touch (the rule is
called at the end of `flee` only, and no fight of the own cell began in any `gap1b` rep), and the count is small. I take it
as that drill's spread and its setup's weakness, not as this round's; it is the one neighbour result I cannot call clean.

Not run: `passageFight16o` (16o's rule is asked only with no walls round the bot, this round's only with them or with the
lock's hold), `wall1`'s line arm, and any drill of the flight with no weapon (the second place the rule is called from: it
is covered by the unit tests and by reading only).

### 6b. Neighbours on the final code (the second agent)

The widened kinds, the creeper's strikes and `start` reach further than the first form, so the neighbours ran again on the
final code: test server 2 (made by this round's own brute job, the tests' seed), one job at a time, the gate before each, each
drill's own fix arm, with `CELL1_TRACE=1`. All passed, nobody died, and **in none of them did a fight or a strike of the own
cell begin** (no `CELL1` line in any log), so no drill moved by this round and none was run with `CELL1=off`.

| Drill | What ran | Result |
| --- | --- | --- |
| `creeper` (6j) | open, wall, pocket, tunnel; shield and bare; 2 reps | 16 passed; 0 dead; lost 0 except pocket bare 5.5 and tunnel bare 7.5 (the creeper 2 off, not in the cell) |
| `creeperEdge8m` (8m) | run, perch; 2 reps | 4 passed; alive, no drop that hurts |
| `creeperKit15i` (15i) | fix; surface1, surface2, perch1, perch2, warden; 2 reps | 10 passed |
| `creepers7l` (7l) | creepers, spider; 2 reps (and the two pure measures) | 4 passed |
| `night24a` (24a's pit) | fix; pit, pitrun; 3 reps | 6 passed; alive 6 of 6, lowest 5.9 (pit) and 6.4 (pitrun); the pit's meeting in 5 of 6 (the creeper at the rim, not in the cell) |
| `caveShooters20a3` | fix, group, 4 reps | 4 passed; alive 4 of 4, lowest 13.5, 10.2, 7.3, 9.4 |
| `held1` | fix, treetop, 1 rep | passed; alive, lowest 17 |
| `bruteFlight14g` (old3b) | fix, z13o, 4 reps | passed |
| `wallHoldWall1` | on, 2 reps | 2 passed; the zombie in the cell killed by the hold's own fight at 4.4 and 4.2 s, lowest 17.2 and 17.6 (as the first form) |
| `caveFlight17e` | fix, flight, 4 reps | 4 passed; alive, no hit, health 3 as at its start |
| `kinCave12r` | cave, 4 reps | 4 passed; alive 4 of 4, lowest 8.9, 10, 10, 10 |
| `caveDigIn19c` | fix, held, 4 reps | 4 passed; alive 4 of 4, lowest 14, 9.9, 9.9, 12 |
| `fleeAway22e2` | fix, corridor and far, 3 reps each | 6 passed; alive, walled in, lowest 4.9 to 6 |
| `flightWay20a` | fix, stand and crowd, 3 reps each | 6 passed; alive, lowest 11, 11, 11 and 8, 8, 6.6 |
| `walls7d` | all | 4 passed |
| `gap1` | line and fix, 1 rep each | 2 passed |
| `strike1` | fix: entry, turn, front shield, front sword | 4 passed |
| `wallsBesideWall3` | fix, 2 reps | 2 passed; alive at 20, no blow |
| `wallGap18k` | knob on, 1 rep | passed; alive at 20, lowest 11 |

`gap1b` was not run again (section 6a: red with the knob off too, its setup's weakness).

## 7. Checks

- `npm run typecheck`: clean, on the final code.
- `src/body/cell1.test.ts`: 11 of 11; with it `creeper.test.ts`, `creeperEdge8m.test.ts`, `creeperKit15i.test.ts`,
  `creepers7l.test.ts`: 33 of 33.
- The whole unit suite once at concurrency 1 (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, 34 min, beside the
  owner's six eval runs): 5934 tests, 5927 passed, 2 failed, 5 skipped. The two are the known reds on Windows,
  `src/brain/town/managers.test.ts` ("the site managers are started once ..." and "a manager whose process ends badly ...").
  `lavaHandover10z.test.ts` and `pathBudget.test.ts` passed.
- Server tests: sections 5b and 6b. No model was asked.

Test servers: every job ran with `--keep`. Test server 6, which the first agent left up, was claimed by one of the owner's
eval runs between two of this round's jobs and made its own world there, as the runner's claim does with a server no
job holds. This round's later jobs made test server 2 (the tests' seed) after the owner's run on it had ended, and used it
from then on. **Test server 2 (ports 25802 and 25902) is left up with no job.**

## 8. Open

- **The roof.** The walls' roof cell (-254, 63, -827) was refused three times as "where the bot's own body is". The bot's box
  reaches into that cell only while its feet are above 61.2. The refusals carry no time in the trace, so it cannot be said
  which lift it was: the bot's own jump for the block on the east wall's top (867.3 to 868.1; the hurt at 867.7 has its feet
  at 61.4), or the lift of #4516's three blows from inside the cell (868.5, 869.6, 870.5). The three blows and the three
  refusals fit, and old3b saw the same refusal after a blow's lift (`src/body/bruteWalls.ts`, G2 rep 6), but that is not
  proof. With the roof on, #4542 could not have come down. Not changed in this round. A time and the bot's height in the
  refusal's words would settle it the next time.
- **cm4c-04** (dead at 46.9 min at (67, 14, -418), "slain by Zombie") is not this case. The bot was in its strip mine's
  gallery, no armour, at health 20. `defend` killed one zombie and stopped at health 12; the low-health `flee` (one reaction,
  6.2 s, until the death) was held by the cave lock at once and then worked the whole time: 17e2's pillar ("4 up", begun with
  the zombies 3 and 3.4 off, a blow knocked the bot off it, begun again, "granite above the head"), then 19c's dig-in (2.3 s
  of digging, "hurt 8 times in 15 s"), dead as the nook was done. Two zombies, nine blows in 11.3 s. The body did not stand,
  and at the held end no zombie was in its cell (they were 3 off), so this round's rule does not begin there. The question
  that death asks is another one: whether a pillar or a dig-in is begun with two strikers three blocks off in a gallery one
  wide.
- **A fresh zombie from health 10 with no armour** is still lost half the time (section 5): five plain blows of the stone
  sword are needed and four land before the zombie's fourth. Those four killed it in three reps and not in the other three
  (whether a blow in the fall after a knock-back's lift made the difference the drill does not record). Only a hit record
  starts the fight, so each new mob in the cell has its first blow free. In the run that cost nothing (the zombie struck as
  it came down), and in the drill the first strike comes 0.2 to 0.6 s after that blow.
- The fight's own words are the shield fight's: "killed it with 2 hits, the shield between its swings", also where no shield
  is carried, as in wall1's fight and the defend. Not changed here (words the model reads).
- **After the fight** the bot still stands in its hole with the zombie at the rim: the low-health flight begins every half
  second, is held at once and ends ("a hostile came close again"). The hold in the walls (`walls_hold`: its meal, the roof
  put again) gets no turn while that goes on, and the meals are cut for a mob in reach. In the run that was the state from
  878.5 on. Not this round's order.
- **The kinds the line already fights in the hole.** The skeleton (`break_off`, "walled in, skeleton about") and the angry
  enderman (`fight_close`, "within reach, fought rather") are fought there by the line's own reactions, which come before any
  flight; the rule never began for them (section 5b). It is there for the flight that comes all the same.
- **The enderman leaves the cell.** In 3 of 8 fix reps it went out of the cell by itself early (0.2, 0.7, 3.5 s), the
  `fight_close` was stopped for "a dangerous group" (it and the zombie at the rim), and the group's flight died in the hole.
  Line 0 of 8 dead, fix 3 of 8, with the same reactions in both arms and no part of this round's code in them (no `flee`, no
  `own_cell`): the drill's spread, not this round's. Asked of the owner's brief: an enderman cannot be held in the cell; the
  rule fights it only while it stands there.
- **A creeper at full health** is not killed by three blows of a stone sword in its 1.5 s fuse: dead of the blast 4 of 4 in
  both arms. On 4 health one blow kills it (5 of 6 first blows did, over the shake-outs and the measure). The one that did not
  was most likely a blow not at full charge: the strikes take the sword in hand as charged when it is held already, and a
  flight that ran just before may have switched the hand. Not mended (no body-wide record of the last swap; `heldItemChanged`
  fires on every slot update).
- **`start` reads only `walled`.** A flight held by the cave lock is known held only at its end, so a mob in the cell of a
  bot that is not shut in by walls (a hole with one side open, a pit's lip) waits for the flight's end as in the first form.
- **The piglin brute in the open** (no walls round the bot) is the brute's own flight's and old3b's walls' as before; this
  round fights it only in walls or at a held end.
- **A fresh zombie** (section 5a) was measured on the first form only; with `start` the fight begins at the zombie's first
  blow, not at the flight's end, which can only be earlier. Not measured again.

## The coordinator's review

**Merged** into main beside head2 (460f0423) and hog1 (e60f487e), with `--no-ff` (6cf50779). The merge had no conflict:
head2's change in `reflexes.ts` (the boat top after a free_head) and this round's two flights lie apart.

- **This round is the owner's order after cm4c-01's death** (section 1); cm4c-04 is not this case (section 8). The owner's
  word of 2026-12-14 set the rule and widened it twice. The rule fights every hostile kind that attacks the bot from its
  own cell when the flight is not possible, and a fusing creeper is struck there too. The warden stays never fought, by his
  standing rule.
- **The iron golem and the dragon are held back besides the warden** (`NOT_FOUGHT_IN_CELL`). The golem keeps 7o's rule
  (run from, never fought), and the dragon is the End fight's own. A small magma cube and a calm mob to spare are left out
  by the owner's earlier rules. None of these is a choice of this round.
- **The rule is pure and behind knobs.** `ownCellFoe` needs all four of these:
  - a flight that was held or walled;
  - a hostile mob of a fought kind;
  - a hit of its own on the bot within 30 s (an arrow counts for its shooter);
  - the mob's box inside the bot's feet and head cells.
  `CELL1=off` gives the line on all four parts; `CELL1_START`, `CELL1_STEADY` and `CELL1_CREEPER` switch each part.
  `steadyLook` is passed only by the own-cell fight, so every other caller of `fightMeleeWithShield` looks as before.
- **The creeper's part keeps his creeper rules.** A strike is chosen only where no run gets out, and never in place of a
  run or of the shield's lead. 8m's step clear of a drop comes first, and 24a's pit mark is kept. A creeper killed by the
  strikes is not met again (`struckDead`, under the creeper knob only).
- **`fleeOrCellFoe` is the one new part a run meets with no mob in the cell.** It reads `sealedAround` every 100 ms
  during the two hooked flights. While the bot is not walled in it changes nothing. It cuts a flight only in walls, with a
  mob in the cell that attacks the bot.
- **The measurements hold the order.** All 4 of these fix arms lived where the line died in 4 of 4:
  - zombie in the cell;
  - brute in iron with a shield, bot at 12.
  - The creeper on 4 health died to the first blow in 3 of 4.
  - The creeper at full health dies of its blast in both arms, as the owner expected ("probably does nothing").
  - The enderman's 3 deaths in 8 fix reps ran no part of this round (no `flee`, no `own_cell`): drill spread, as the
    record says.
- **Checks by the coordinator on the merged main:**
  - `npm run typecheck` is clean.
  - `cell1.test.ts`, `fightLook.test.ts`, the four creeper files, the shield files, `hoglinGap.test.ts` and
    `src/core/guide.test.ts`: 80 of 80 pass.
  - The whole unit suite on the merged main, at concurrency 2 beside the six cm4 lanes and two rounds' server tests:
    5948 tests, 5939 pass, 4 fail, 5 skipped.
    - Two of the failures are the known `managers.test.ts` pair.
    - The other two are `lavaHandover10z.test.ts` and `cosmetics.test.ts` ("the look round"), both timing tests. Run alone at
      concurrency 1 they pass, 22 of 22.
- **Left open**, as section 8 says:
  - the roof refused under a lift;
  - a fresh zombie's first blow being free;
  - the shield's words where no shield is carried;
  - the hold in the walls getting no turn after the fight.
- **Test servers.** Test server 2, which the round left up, has since been claimed by one of the owner's cm4 lanes, so
  there was nothing to remove.
- **Together with rloop1.** rloop1 (86656c08) came onto origin/main from the owner's side while this round was reviewed. It
  was merged into main (442d0051); the only conflicts were the map's line and the roadmap. On that line the coordinator:
  - ran the typecheck: clean;
  - ran `reactionLock.test.ts`, `cell1.test.ts`, the `reactionLoop` files, `fightLook.test.ts`, `creeper.test.ts` and
    `guide.test.ts`: 57 of 57 pass;
  - ran this round's drill, fix arm, 2 reps each (`CELL1_CASES=cell,brute,calm CELL1_ARMS=fix`, a new test server
    that was removed afterwards): 5 of 5 tests pass.
    - Zombie in the cell: no death, zombie dead after 1 or 2 blows of its own.
    - Brute: no death, killed with 2 iron-sword blows, lowest health 3.8 and 7.9.
    - Calm zombie: no blow.
    - No `loop_hold` came.
