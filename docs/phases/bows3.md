# Round bows3: the skills that meet piglins, measured against crossbow piglins (the owner's 151)

Branch `rework/phase-bows3` from main `c6361645`. Worktree `.worktrees/bows3` (`node_modules` a junction). Pool server 8 (shared
with 20e6), every server job under `tools/coordinator/lockrun.ts 8 "bows3 ..."`, one at a time from the coordinator's note
on the host's memory. No eval run, no model call, no world read (the runs' traces only). Scratch,
not committed: the session's scratchpad `bows3/` (`piglinhits.py` the traces' piglin hits, `sum.py` the tables, `neighbours.sh`,
`neighbours2.sh`, `neighbours3.sh` and `final.sh` the chained jobs, `logs/` every job's log).

Files: `src/body/piglinBolts.ts` (new: the two switches), `src/body/piglinBolts.test.ts` (new, unit, 6 tests),
`src/body/shooterFight.ts`, `src/body/reflexes.ts`, `src/body/shield.ts` (the wiring), `src/body/netherGold.ts` (sets the read
of a golden piece to put on, `setGoldAtHand`), `src/body/crossbowPiglinBows3.itest.ts` (new, the drill), this record.

**In short.** Before this round, no drill met a piglin with a crossbow in a fight (section 3). The new drill puts the runs'
kit (iron armour with an iron helmet, a shield, an iron sword, no gold) against:
- one, two and three crossbow piglins;
- a crossbow piglin and a sword piglin together;
- a walk past one;
- with a golden helmet: a walk past neutral ones, a brute among them, and a hoglin fought among them.

**On main** the bot lived through all of these, but it never fought the crossbow piglins well:
- **the bolts hit with the shield raised**: in x1, 16 of 17 hits on the first line run, none blocked; in the runs, 24 of 30;
- against two or three, **none was ever killed**: 0 of 19 reps, in 41 s each; the lowest health was 5.9.

**Two causes** (section 6):
- The guard lets the shield down while the crossbow is held loaded. The hand is let go 1 to 2 s before the shot, and the draw
  read did not see that.
- A crossbow piglin was not in 8v's cycle, so the defend chased a mob that backs off and shoots.

**The fix** has two switches in `piglinBoltKnobs`, both on:
- With armour and a shield, a hostile crossbow piglin is fought by 8v's cycle, as 17a's pillager is (the owner's "as against
  skeletons: block, sprint in, kill").
- A hostile, living piglin's loaded crossbow is read as a draw.

Neither switch acts while a golden piece can go on now. On `netherGold15a`'s arrival, the first cut held the golden helmet
off: the cycle, then the guard, kept 15a's chore from putting it on. In the Nether the owner's rule comes first: gold on,
and the piglins leave the bot alone (sections 7 and 9).

**On the fix** (section 8):
- In x1, x2, mix and the walk, 6 of 49 hits came with the shield up, against 42 of 60 on the line.
- Every piglin was killed in every rep: two of them in 10 of 10 reps, three in 10 of 10 (the line: none in 19).
- The health lost was about half or less (x1 6.7 against 14.4; x3 15.2 against 37.4; the walk 7.7 against 14.7).
- Neutral piglins, with gold worn, read as before: no bolt, and the reactions are the line's.

**One thing found that the round does not fix:** the brute case died in 8 of 8 reps, on the line and the fix alike. No bolt
hit and the crossbow piglins played no part, and the brute alone (brute0) killed it in 2 of 2. The cause is the brute's flight
on a closed flat floor, 41 by 41 (section 8.5, a question for the owner).

## The owner's word

2026-12-05, his answers to 134 to 200 (through the coordinator), Q151 translated: "not for the sword piglins' skills,
but there should of course be tests against crossbow piglins too, etc.". So the sword piglins' drills keep their golden
swords and get no crossbow arm (`blaze.itest`'s 5j piglins, `piglinPair12r`, `netherGold15a`'s golden spear: untouched),
and the skills get drills against crossbow piglins. Q152 (drowned and zombies summoned without a weapon unless the drill
means a thrower) is kept: this drill summons no drowned or zombie. The rules read: `feedback-shield-rule`,
`feedback-bastion-zone`, `feedback-golden-helmet-nether`, `feedback-pillager-parched-fight` (with armour and a shield, as
against skeletons: block, sprint in, kill; the same shield rules for crossbows), `feedback-brute-flee-then-pillar`.

## 1. Inventory: what in the body meets a piglin

| # | Skill, reflex or guard | Where | How it treats a crossbow piglin on main (c6361645) |
| --- | --- | --- | --- |
| 1 | The guard's shield against bolts | `shield.ts` `shieldKind`, `DRAWING_MOBS`, `drawingAt`, `shotComing`; `reflexes.ts` the guard | A piglin with a crossbow is a "projectile" mob. Its draw is read from the hand-in-use bit (metadata 8, bit 1), up to 16 off and in sight; the shield goes up at the draw and at a bolt seen coming. |
| 2 | A shot heard (20c4) | `shotSight.ts` `item.crossbow.shoot` | The crossbow's sound is a piglin's or a pillager's shot; out of the view the bot turns to it. |
| 3 | The defend reflex | `reflexes.ts` `defendFight`, `shield.ts` `fightWithShield`/`shieldFightFor`, `combat.ts` `attack` | A hostile piglin within reach, or one that struck, is fought as a mob that strikes: a chase with the sword, the shield between its swings. |
| 4 | 8v's cycle (shield up until the shot has struck, then a sprint and the sword) and its answers (walls, flee, fight) | `shooterFight.ts` `fightShooters`, `shooterAnswer`, `skeletonsAbout`; `pillagers.ts` `cycleKinds` (17a: the pillager with armour and a shield) | Not taken: skeletons, strays, bogged, parched and (17a) pillagers only. |
| 5 | The shooters of the danger read and the flight | `reflexes.ts` `SHOOTERS`, `readDanger`; `caution.ts` `WALKING_SHOOTERS` | Not in `SHOOTERS` nor `WALKING_SHOOTERS`; a hostile piglin counts as a striker for the flight (flee at low health, flee_group). |
| 6 | Piglin anger: gold worn | `threats.ts` `NEUTRAL`, `isProvoked`; `observe.ts` `kindOf`; `items.ts` `wearsGold` | Neutral while a golden piece is worn and it was not struck, hostile otherwise. |
| 7 | Piglin anger: gold ore mined in sight | `netherGold.ts` `PIGLIN_SEES` (16), `stripMine.ts` (15b2) | No gold ore mined while a piglin sees the bot (its hand plays no part). |
| 8 | Piglin anger: a chest opened in sight | none | No rule; the bastion's zone (row 10) keeps the bot off a bastion's chests, the agent's own chests are in the Overworld. |
| 9 | A missing golden helmet | `helmetAhead.ts` (20d: replaced in time), `piglinWays.ts` (20d: no gold worn, the walks go round piglins within 16), `arrival.ts` (a carried golden piece put on with piglins about), `netherGold.ts` (gold for the helmet) | Its hand plays no part. |
| 10 | The bastion zone (14e, 14r) | `bastion.ts` | Read from a bastion's blocks and its brutes only; a piglin's hand plays no part. |
| 11 | The arrival | `arrival.ts` | Gold put on with piglins about; the words "no gold worn: piglins attack". |
| 12 | The blaze cage with piglins near | `blazeCage.ts` `fendOff`/`readMelee` | An angry piglin at hand fought with the shield (a mob that strikes); a fortress spawns no piglins, and in the Nether the golden helmet is worn. |
| 13 | The pearl hunt in the forests | `pearlHunt.ts`, `warpedForest.ts` | Warped forests: no piglins spawn there. Crimson forests (piglins, hoglins) are `gatherFood`'s hoglin hunt with gold worn ("never a piglin"). |
| 14 | Brutes (14c, 14g) | `bruteSprint.ts`, `reflexes.ts` the brute flight, `pillarUp.ts` `PILLAR_PROOF` | A brute is fled from, then a pillar; the piglin is not pillar-proof (a crossbow). |
| 15 | The sword piglins (12r) | `piglinPair.ts` | Sword piglins only; a crossbow piglin is not paired. |
| 16 | A shooter across a drop | `fightEdge.ts` `shooterAcrossDrop` | Counts a piglin with a crossbow as a shooter. |
| 17 | The bow | `archery.ts` `neutralInLine` | A neutral piglin in the line is not shot through. |

## 2. The runs: what crossbow piglins did

Every hit by a piglin in the 39 traces of the six snapshots in the coordinator's store (snap-f6d87da5, snap-ad423e5a,
snap-b04da667, snap-e63e63b8, snap-e8efd24d, snap-58b554ce; the scratch `piglinhits.py`); four of them had piglin hits. Every
one came while the bot wore an iron helmet and no golden piece (a golden
helmet broken, or none yet):

| Run | Bolts that hit (shield up) | Blows | What the body did |
| --- | --- | --- | --- |
| z17h-s9 (f6d87da5, 81.0 to 82.4 min) | 10 (7) | 0 | 20 to 9.9 in 80 s; the defend "piglin is still alive after 20 s", then flee and flee_group |
| z17f-s7 (f6d87da5, 87.9) | 2 (2) | 0 | the defend |
| z16h-s9 (ad423e5a, 302.2) | 1 (1) | 1 | the defend |
| z19g-s8 (e8efd24d, 92.6) | 3 (3) | 0 | the guard, the defend |
| z20c-s3 (58b554ce, 125.8 to 134.9; the win) | 6 (5) | 1 | the defend "still alive after 20 s", "went out of reach after 1 hits"; flee_group |
| z20g-s8 (58b554ce, 204.0 to its death at 205.4) | 8 (6) | 4 | the defend "still alive after 20 s", "went out of reach after 0 hits"; flee_group from 5 piglins and 4 hoglins in a crimson forest; the killing blows were sword piglins' with the shield down |

**24 of the 30 bolts that hit came with the shield raised.** The blows (sword piglins) are the 12r and 20d cases (`piglinPair.ts`,
`piglinWays.ts`, `helmetAhead.ts`) and stay theirs.

## 3. Coverage before this round: which drill met a crossbow piglin

Every `src/**/*.itest.ts` that names a piglin was read (29 files). Since bows2 a drill's piglin holds a crossbow unless the
drill names the golden sword, but few drills summon a piglin at all:

| Drill | Its piglins | A crossbow piglin? | What it measures |
| --- | --- | --- | --- |
| `nether.itest.ts` (the stance test, line 294) | one, NoAI | yes (held still) | its kind read: hostile without gold, neutral with a golden helmet |
| `netherGold15a.itest.ts` `none`, `some` | a golden spear and a crossbow, NoAI until the arrival, then AI | yes | the golden piece put on at the arrival; the piglins' acts after it |
| `shoreFall13r.itest.ts` `rim` | crossbow piglins 7 inland at a rim | yes | the fall over the rim (not the fight) |
| `piglinPair12r.itest.ts` | golden swords | no (on purpose, the owner's 151) | 12r's pair rule |
| `blaze.itest.ts` 5j | golden swords, a brute | no (on purpose) | 5j's piglins at the blazes |
| `spawnHand.itest.ts` | a golden sword | no | the helper's own proof |
| `bruteFlight14g.itest.ts`, `bastion14e.itest.ts` | brutes | no | the brute flight, the bastion zone |
| `blazeCage`, `combat`, `boatSweep16u`, `sweep18l` | zombified piglins | no | their own cases |
| the rest (`arrival`, `helmetAhead20d`, `goldHelmet8r`, `ironHelmet7v`, `fireWalls13q`, `spawnerSearch`, `blazeCrowd`, ...) | none (a word in a comment, a kill list) | no | |

So no drill measured a fight with a crossbow piglin: not the guard's shield against its bolts, not the defend, not 8v's cycle,
not the flight, not a walk past one without gold, not the brute's flight or a hoglin's fight among neutral ones.

## 4. The new drill: `src/body/crossbowPiglinBows3.itest.ts`

**The place.** A flat Nether floor built high in the test server's Nether: netherrack 41 by 41, three deep at y 97 to 99, with
barriers round it and over it. Natural spawning is off. It is piglinPair12r's kind of place: the runs' crossbow piglins stood
on open Nether ground (a crimson forest's floor, the wastes), and no recorded site of a crossbow fight exists (the runs that met
one did not die there, and z20g-s8's death place is 20d's).

**The kit.** The runs' kit when crossbow piglins shot them (z17h-s9, z19g-s8, z20c-s3, z20g-s8): iron armour worn
(the helmet at 0.89 of its durability, the rest 0.5 to 0.6), no gold, a shield in the off hand and two more, an iron sword
held, cobblestone, netherrack, cooked porkchop, a water bucket, pickaxes. Health 20 and food 17 (no regeneration during the
measure). The vanilla perception. The reflexes on.

**The piglins.** Every piglin is summoned through `summonArmed` with no hand named: the crossbow is written in and read back
from the server (bows2). The mix case names the golden sword. Each is angered by a blow of 0.5 "by" the bot, except in the
gold-worn cases.

**The cases** (`BOWS3`, a comma list; `BOWS3_REPS` the reps of each arm):

| Case | Setup |
| --- | --- |
| x1 | one crossbow piglin 7 off, the bot facing it; 40 s or none left |
| x2 | two, 7 off west and north-west |
| x3 | three (z20g-s8's three shooters), west, north-west and south-west |
| mix | a crossbow piglin 7 off and a sword piglin 5 off |
| walk | `mc.goTo` across the floor and back (three legs of 32), a crossbow piglin 6 off the line half way, no gold worn (z20g-s8's walk for the portal through piglins; 20d's walks round piglins) |
| gold | a golden helmet worn, two crossbow piglins not angered 3 off the line, one leg and a wait: they must leave the bot alone |
| brute | a golden helmet worn, a brute (its golden axe) 9 off, two crossbow piglins not angered 5 off; 30 s of reflexes |
| brute0 | the same with no piglin (the comparison, not in the default) |
| hoglin | a golden helmet worn, a hoglin angered 6 off (a crimson forest's), two crossbow piglins not angered 6 off (piglins hunt hoglins); 30 s of reflexes |
| probe | one crossbow piglin, reflexes off, the shield held up: what the client reads of its shot cycle |

**The arms** (`BOWS3_ARMS`; the first arm is turned every other rep):

| Arm | `piglinBoltKnobs` |
| --- | --- |
| line | both switches off |
| cycle | the cycle switch only |
| loaded | the loaded switch only |
| fix | both switches on |

**What a rep measures:**
- dead or not, and the lowest health;
- the bolts shot (arrows spawned within 24);
- the bolts that hit, with the shield up or down (`watchHits`);
- the shots blocked (the shield's block sound at the bot; a blocked blow counts too);
- the blows, the health lost, the piglins killed and when, the bot's strikes;
- the walk's end, and the reactions and how they ended.

**Order and settings.** A walk's rep goes on through a reaction that cut it, to that reaction's end. Three drill settings were
found on the way and fixed:
- a bastion's zone the brute case left behind (`forgetBastions` at each start; it had refused the next walk "deeper into the
  bastion remnant");
- a health drop of the setup still inside the reflexes' 3 s at a rep's start (`msSinceDamage` waited out). It made the defend
  start at once on the nearest piglin with an attacker from the arm before; seen in x3's second arms on both arms, and found
  with `BOWS3_TRACE=on`;
- a walk's rep that ended at the program's end: the reaction that cut the walk is told a moment after the program has ended,
  so the rep's end now waits 2 s after both (one fix rep of `walks2` ended at 16 s, the cycle just started; found while
  writing this record, fixed before the final job).

`BOWS3_LATE` (ms) starts the reflexes that long after the anger: a first bolt lands before they start.

Each rep prints one `BOWS3` line, and each case and arm one `SUM` line. The drill asserts nothing (it is a measurement).

## 5. The line on main

The first run of the drill, everything on the line (both switches off, main's rules), 4 reps a case (the scratch log
`line-all.log`; the sum of the reps where a column sums):

| Case | Died | Lowest (each rep) | Lost | Bolts shot | Hit (shield up) | Blocked | Piglins killed | Last kill (s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| x1 | 0 | 15.9, 16.1, 15.9, 9 | 23.1 | 28 | **17 (16)** | **0** | 4 of 4 | 14.9, 14.3, 28, 31.8 |
| x2 | 0 | 18.6, 16.1, 14.7, 18.6 | 12.0 | 110 | 9 (3) | 45 | **0 of 8** | - |
| x3 | 0 | 11.7, 14.7, 14.7, 15 | 22.5 | 165 | 17 (8) | 59 | **0 of 12** | - |
| mix | 0 | 11.6, 15, 12.5, 16.1 | 32.1 | 30 | 18 (15) | 11 | 7 of 8 (4 blows) | 17.2, 19.1, 16.9 (3 reps) |
| walk | 0 | 20, 20, 20, 18.6 | 1.4 | 2 | 1 (1) | 0 | 0 of 4 (the walk went on) | - |
| gold | 0 | 20, 20, 20, 20 | 0 | 0 | 0 | 0 | - | - |

What the reflexes did, read from the reps' reactions:
- **x1**: the guard at the draw ("piglin drawing at the bot from 7.8 blocks", "shield raised 1.7 s, 0 projectiles came at
  it, 1 bows drawn at it"), the shield down, the guard again at the bolt seen ("arrow coming at the bot from 6.5 blocks"),
  the hit; then the defend ("attacked by piglin from 6.5 blocks"), which killed the piglin after 14 to 32 s. 16 of the 17
  bolts that hit came with the shield up, none was blocked.
- **x2, x3**: the guard held the shield up 6 s at a time ("shield raised 6.1 s, 3 projectiles came at it, 2 bows drawn
  at it"), again and again, for the 41 s: 104 of the 275 bolts blocked, no piglin struck, once the flight ("flee: health
  12/20 with piglin 5 blocks away"). The defend came only between two guards and ran at a piglin that backed off.
- **mix**: the defend killed the sword piglin first (3 to 5 s, "killed it with 3 hits, the shield between its swings"),
  then the crossbow one, after the guard's rounds as in x1.
- **walk** (this first run ended a rep with the walk): the bot walked past, one bolt hit. On the drill's later form (a rep
  goes on through the reaction that cut the walk, section 8.2) the line lost 18.9 in 4 reps.
- **gold**: two neutral crossbow piglins 3 off the line left the bot alone on both arms (no bolt in 8 reps here and in 8.3).

## 6. The cause

Two things, both read on the line arm and in the probe.

**(a) The shield comes down in the loaded hold.** The probe (the `probe` case: one crossbow piglin 6.3 off, angered, the bot's
shield held up all through and the reflexes off, 20 s, every change the client read, the scratch log `probe.log`):

| s | What the client read |
| --- | --- |
| 0.16 | the hand in use (metadata 8 bit 1) and the charging flag (metadata 18): the charge begins |
| 1.43 | the hand let go, the flag off, the crossbow's `charged_projectiles` component there: loaded (25 ticks of charge) |
| 3.29 | the bolt (an arrow spawned) |
| 3.39 | the next charge; the component gone at the shot |
| 4.68 to 6.54, 7.95 to 9.54, 10.92 to 12.24, 13.64 to 15.24, 16.63 to 17.64 | the loaded holds before the next five bolts: 1.9, 1.6, 1.3, 1.6 and 1.0 s |

That is the game's crossbow attack: the charge (the hand in use, 25 ticks), the loaded hold (the hand let go, 20 to 39
ticks), then the shot. `shield.ts drawingAt` reads a draw from the hand-in-use bit only, as a skeleton's bow draw is read. For a
skeleton that bit stays set until the arrow leaves; for a crossbow piglin it goes off 1 to 2 s before the bolt. So the guard
raised the shield at the charge ("piglin drawing at the bot", "shield raised 1.7 s, 0 projectiles came at it, 1 bows drawn at
it"), let it down in the hold, and raised it again only at the bolt seen ("arrow coming at the bot from 6.5 blocks"). A shield
blocks 5 ticks after it is raised, and a bolt crosses 6 to 8 blocks in 2 to 3 ticks: the bolt hit with the shield "up" but not
yet blocking. On the line, x1: 16 of the 17 bolts that hit came with the shield up, and none was blocked; the runs: 24 of 30.

**(b) The defend chases a mob that backs off.** A crossbow piglin is not in 8v's cycle (17a put only the pillager there). A
hostile one within reach, or one that shot the bot, was taken by the defend reflex as a mob that strikes (`defendFight`, the
chase of `combat.ts attack`). A piglin with a crossbow backs off from a target within 5 (the game's rule, at 0.75 of its
speed) and shoots from up to 8; it never strikes. So the chase ran after it with the shield raised at each draw (the walk at
a fifth of its pace), and the guard stood behind the shield for 6 s at a time against two or three: on the line x2 and x3
killed none in 41 s (0 of 19 reps over the three jobs), the bolts went on, and the runs' defends ended "still alive after
20 s" and "went out of reach after 0 hits".

## 7. The change

Two switches in a new module, `src/body/piglinBolts.ts` (`piglinBoltKnobs`, both on; `BOWS3_CYCLE=off` and `BOWS3_LOADED=off`
give the line). No new mechanism: a kind added to 8v's cycle the way 17a added the pillager, and one more reading of a draw.

- **`cycle`**: with armour worn and a shield carried (`crossbowPiglinsInCycle`: the pillager's condition in
  `pillagers.ts cycleKinds`), the piglin is one of the cycle's kinds (`cycleKindsWithPiglins`, wired into
  `reflexes.ts cycleKindsNow`). Each piglin is then taken only with a crossbow in its hand and hostile to the bot
  (`cycleTakes`: no gold worn, or it struck; `observe.ts`'s reading). This applies in three places:
  - `shooterFight.ts skeletonsAbout`: the cycle's shooters;
  - `reflexes.ts othersNear`: a sword piglin or a neutral one stays one of the others, so the cycle does not start beside a
    sword piglin (those are the pair rule's);
  - `reflexes.ts skeletonOnTheBot`: a piglin's hit engages the cycle only from one the cycle takes.

  A sword piglin stays with the melee rules (`piglinPair.ts`, the shield fight); a neutral one is never taken. Without
  armour or without a shield nothing changes (the defend and the flight as before, 17a's split).

  One limit was found on a neighbour drill and is part of the switch. **No piglin is taken while a golden piece can go on
  now** (`goldAtHand`: in the Nether with none worn by the rule, one carried, or the gold carried to make one; netherGold.ts
  `goldStep` gives wear or make). Then 15a's `nether_gold` puts it on and the piglins turn neutral (the owner's rule: a gold
  piece always worn in the Nether). In `netherGold15a`'s `some` (the arrival with 5 ingots' worth, a crossbow piglin and one
  with a golden spear), the cycle took the crossbow piglin at 2.9 s; `nether_gold`, a quiet chore, waited until 38.9 s, and
  the helmet was not on by the rep's end (15a's test failed: section 9). `netherGold.ts` sets the read once
  (`setGoldAtHand`), because an import of netherGold into piglinBolts made a cycle of imports (`fightEdge.ts`'s
  `PUSH_MOBS_DY` read before it was set, in `netherGold15b.test.ts`). The `loaded` read has the same limit (below).
- **`loaded`**: `shield.ts drawingAt` counts a hostile, living piglin's crossbow held loaded as a draw (`loadedDraws`: the held
  crossbow's `charged_projectiles` component is there and not empty, `piglinHostile`, and not `isDead`). The guard and the
  cycle's block phase then keep the shield up through the hold until the bolt. The vanilla profile's view rule holds as for any
  draw (`seen`, `drawSeen`): a player sees the crossbow held loaded and aimed. Three limits were found, on the drill and on a
  neighbour's, and are part of the switch:
  - a neutral piglin's loaded crossbow is aimed elsewhere: in the hoglin case, with gold worn, a piglin kept its crossbow loaded
    after the hoglin it hunted was dead, and the guard held the shield up 6 s of every 7 at it, 1.3 off;
  - a dead piglin's body lies a second with the crossbow still loaded: the guard raised the shield for 1 s after the last kill;
  - not while a golden piece can go on now (`goldAtHand`, as for the cycle). A crossbow piglin is then drawing nearly all the
    time: on `netherGold15a`'s arrival, with the cycle already held back, the guard held the shield 6 s at a time, again and
    again ("shield raised 6.1 s, 2 projectiles came at it"). `nether_gold`, a quiet chore, never found its moment in the
    rep's 40 s (1 of 3 `some` reps). With the line's gaps in the hold, the piece goes on and the piglins turn neutral.
- **Model-facing words, changed on purpose.** The cycle's reason names the crossbow piglins, as 17a's names the pillagers
  (`shooterFight.ts shooterAnswer`):
  - "1 crossbow piglin in sight: the shield up until an arrow strikes it, then at one with the sword until it is dead";
  - "2 skeletons and 1 crossbow piglin in sight ...".

  With none of them the words are as before (`piglinBolts.test.ts` pins both). The words reach the model as the reflex's
  reason in a program's result (`reflex fight_shooters: ...`). No prompt line, tool description or pack changed; the request
  snapshot is untouched.
- **Pillagers.** The `loaded` read is the piglin's only. A pillager's crossbow has the same hold (the game's same crossbow
  attack); that is a question for the owner (section 11), not changed here.

## 8. Line against fix

Every arm on server 8, the arms of a rep one after the other in the same place, the first arm turned every other rep. "Line"
is both switches off, "fix" both on. The jobs' logs are in the scratch `logs/`. Sums over the reps where a column sums.

### 8.1 The fights (x1, x2, x3, mix; the job `fight-lf`, 4 reps an arm)

| Case | Arm | Died | Lowest (each rep) | Lost | Bolts | Hit (shield up) | Blocked | Piglins killed, all killed in | Last kill (s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| x1 | line | 0 | 14.7, 18.6, 15.9, 18.6 | 14.4 | 21 | 11 (7) | 0 | 4 of 4, 4 reps | 15.2, 17.5, 20.1, 19.3 |
| x1 | **fix** | 0 | 17.2, 18.9, 18.6, 18.6 | **6.7** | 10 | 5 **(0)** | 1 | 4 of 4, 4 reps | **10.9, 11.4, 8.5, 8** |
| x2 | line | 0 | 13.6, 17.2, 17.2, 18.6 | 16.7 | 110 | 13 (7) | 37 | **0 of 8**, none | - |
| x2 | **fix** | 0 | 15.9, 20, 18.6, 15.9 | **9.6** | 25 | 7 **(0)** | 1 | **8 of 8, 4 reps** | 15.5, 10.1, 14.2, 12.8 |
| x3 | line | 0 | 12.2, 9.7, 8.6 (3 reps: one rep's setup timed out) | 24.7 | 123 | 20 (10) | 42 | **0 of 9**, none | - |
| x3 | **fix** | 0 | 9.5, 14.7, 8.3, 15 | 30.0 | 80 | 23 (11) | 15 | **12 of 12, 4 reps** | 36.7, 19.6, 32.2, 18.9 |
| mix | line | 0 | 13.6, 13.4, 8.6, 10.9 | 32.1 | 20 | 11 (9), 7 blows | 6 | 8 of 8, 4 reps | 14.7, 20, 17.1, 17.1 |
| mix | **fix** | 0 | 15, 16.1, 16.1, 16.1 | **15.3** | 16 | 4 **(0)**, 4 blows | 21 | 8 of 8, 4 reps | **12.4, 15.2, 14.1, 11.5** |

x3's fix reps 1 and 3 (the slow ones, lowest 9.5 and 8.3, 10 of its 11 hits with the shield up) and x3's line rep 2 began
with the defend at 0.3 s ("attacked by piglin": the setup's health drop still inside the reflexes' 3 s, and the attacker of the
arm before). On the fix the defend chased one piglin for 18 to 20 s ("piglin is still alive after 20 s", "stopped: health
12/20") before the cycle took the three. That is the drill's setting fixed after this job (section 4), so x3 was run again
(the job `x3-again`, 4 reps an arm; its line rep 2 still had the same start):

| Case | Arm | Died | Lowest (each rep) | Lost | Bolts | Hit (shield up) | Blocked | Piglins killed, all killed in | Last kill (s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| x3 | line | 0 | 13.4, **5.9**, 14.5, 13.2 | 37.4 | 163 | 28 (13) | 43 | **0 of 12**, none | - |
| x3 | **fix** | 0 | 17.2, 12.9, 17.2, 16.1 | **15.2** | 43 | 12 (2) | 6 | **12 of 12, 4 reps** | 15.1, 17.3, 18, 17.6 |

What the fix did, from the reactions: one reaction a rep, "fight_shooters: 2 crossbow piglins in sight: the shield up until an
arrow strikes it, then at one with the sword until it is dead", ended "none in sight any more; 2 killed in 2 rounds (the shield
up till 2 arrows came, 0 quiet, 0 at its limit), hit 3 times, health 20 to 16". In mix the cycle took the crossbow piglin and
the sword piglin stayed with the defend and the shield fight (its blows 4 against the line's 7; all 4 with the shield up,
against 3 of 7).
Against three, a bolt from the side while the shield faces one still hits: 3 of the 19 hits on x3's clean fix reps (both jobs)
came with the shield up.

**In these two jobs, on the fix no bolt hit with the shield up in x1, x2, mix and the walk: 0 of 17 hits, against 32 of 49
on the line.** (The final job's walk had 2 of 6 on the fix; the totals are in 8.3.) Against two or three, **the line killed no
piglin in 19 reps** (the first run and both jobs: x2 8 reps, x3 11), **the fix
killed all of them in every rep** (x2 4 of 4, x3 8 of 8).

### 8.2 The walk past a crossbow piglin (the job `walks2`, 4 reps an arm; again in 8.3)

`mc.goTo` across the floor and back, the piglin 6 off the line, no gold worn. Each rep goes on through the reaction that cut
the walk, to that reaction's end (the drill does not start the walk again, as the model would):

| Arm | Died | Lowest (each rep) | Lost | Bolts | Hit (shield up) | Blocked | The piglin killed |
| --- | --- | --- | --- | --- | --- | --- | --- |
| line | 0 | 16.1, 13.1, 18.6, 18.6 | 18.9 | 26 | 14 (9) | 0 | 3 of 4 (19.2, 26.5, 32.3 s) |
| **fix** | 0 | 20, 19.6, 18.9, 20 | **1.1** | 9 | 1 **(0)** | 2 | 3 of 4 (26.9, 12.2, 23.5 s) |

The walk was cut on both arms in every rep (the line by the defend, the fix by the cycle). Fix rep 1 ended at 16 s, just as
the cycle began (no bolt, nothing lost): the drill ended the rep at the program's end before the cycle's start was told. That
was fixed in the drill and the walk run again on the final code (8.3).

### 8.3 The final job (the final code)

On the final code: `loaded` reads a hostile, living piglin only, and the drill's walk rep waits for the reaction that cut the
walk. The job `final` ran in three parts. The walk, the hoglin and gold: 4 reps an arm. x1, x2, x3 and mix: the fix only,
2 reps each, to check the fix numbers of 8.1 again. brute0: 2 reps.

| Case | Arm | Died | Lowest (each rep) | Lost | Bolts | Hit (shield up) | Blocked | Piglins killed, all killed in | Last kill (s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| walk | line | 0 | 16.1, 18.6, 15.9, 18.6 | 14.7 | 20 | 11 (10) | 0 | 4 of 4 | 30.5, 27, 28.3, 22.9 |
| walk | **fix** | 0 | 15.9, 20, 17.8, 18.6 | **7.7** | 12 | 6 **(2)** | 1 | 4 of 4 | **16.2, 14.9, 29.6, 10.7** |
| x1 | fix | 0 | 17.2, 18.6 | 5.3 | 6 | 4 (0) | 1 | 2 of 2, 2 reps | 9, 8.4 |
| x2 | fix | 0 | 15.9, 19.6 | 4.1 | 12 | 3 (0) | 3 | 4 of 4, 2 reps | 13.6, 12.8 |
| x3 | fix | 0 | 17.5, 17.8 | 4.7 | 23 | 4 (2) | 1 | 6 of 6, 2 reps | 20.9, 16.7 |
| mix | fix | 0 | 16.1, 13.6 | 10.3 | 6 | 4 (1), 2 blows (up) | 2 | 4 of 4, 2 reps | 9.2, 9.7 |

The walk on the line: the defend at the bolt that hit ("attacked by piglin from 6.7 blocks"), 10 of 11 hits with the shield
up, the piglin killed after 23 to 31 s. On the fix: the cycle took the piglin ("1 crossbow piglin in sight") 7 to 24 s in and
killed it 3 to 7 s after it began. 2 of the 6 hits still came with the shield up, one each in reps 1 and 4 (not looked into
further). In x1 to mix no guard came after the last kill (the
dead piglin's loaded crossbow no longer counts).

After the gold limit (section 7; no gold is carried in these cases, so they should not change), x2 and mix ran again on
the fix, 2 reps each, twice (the second parts of the jobs `neighbours3` and `neighbours3b`):

| Case | Arm | Died | Lowest (each rep) | Lost | Bolts | Hit (shield up) | Blocked | Piglins killed, all killed in | Last kill (s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| x2 | fix | 0 | 15.9, 18.6, 16.1, 14.5 | 13.3 | 27 | 10 (1) | 4 | 8 of 8, 4 reps | 14.4, 11.9, 13.2, 18.1 |
| mix | fix | 0 | 20, 16.1, 13.6, 17.2 | 12.0 | 12 | 5 (2), 2 blows (up) | 15 | 8 of 8, 4 reps | 7.2, 8.4, 14, 14.3 |

**Over every job, x1, x2, mix and the walk:**
- On the fix, 6 of the 49 bolts that hit came with the shield up. On the line, 42 of 60 did, in the jobs that ran both arms
  (`fight-lf`, `walks2`, `final`).
- Against two or three crossbow piglins, the fix killed all of them in every rep: x2 10 of 10 reps, x3 10 of 10 (`fight-lf`
  4, `x3-again` 4, `final` 2). The line killed none in 19 reps.

### 8.4 Neutral piglins: gold worn (gold, hoglin)

| Case | Arm | Reps | Died | Lowest | Bolts at the bot | What happened |
| --- | --- | --- | --- | --- | --- | --- |
| gold (`walks-lf`, `final`) | line, fix | 8, 8 | 0 | 20 in every rep | 0 | The walk past two neutral crossbow piglins 3 off: no reaction, no bolt, the walk ok, on both arms. |
| hoglin (`final`) | line | 4 | 0 | 17.5, 17.5, 18.1, 18.1 | 0 | The defend killed the hoglin in 6 to 9 s ("killed it with 7 hits, the shield between its swings"), one blow a rep, on the shield. The two piglins stayed neutral (both alive at the end). |
| hoglin (`final`) | **fix** | 4 | 0 | 18.4, 18.1, 18.1, 17.5 | 0 | The same: killed in 6 to 9 s, one blow a rep on the shield, the piglins left alive. One reaction a rep, as on the line. |

Before the `loaded` read was limited to hostile piglins, `walks2`'s hoglin fix arm showed the guard 4 times a rep in 2 reps
("piglin drawing at the bot from 1.3 blocks", the shield up 6 s of every 7). A neutral piglin kept its crossbow loaded after the
hoglin was dead. On the final code that is gone: the fix arm's reactions are the line's.

### 8.5 The brute (brute, brute0)

| Case | Arm | Reps | Died | Bolts | Blows (shield down) | Reactions |
| --- | --- | --- | --- | --- | --- | --- |
| brute (a brute 9 off, two neutral crossbow piglins 5 off, gold worn; `walks2`) | line | 4 | **4** | 0 | 20 (20) | flee, flee, flee: "ran 28 blocks to dry open ground, every leg out of the brute's sight", "stopped: reflex time limit", "went 5 blocks back the way it came; hit 1 time standing still", "the bot died" |
| brute | fix | 4 | **4** | 0 | 20 (20) | the same |
| brute0 (the brute alone, no piglin; `final`) | fix | 2 | **2** | 0 | 10 (10) | the same: flee at 1.0 to 1.3 s, the reflex's time limit at 11 s, 5 blocks back, dead at 20.5 s |

The brute kills the bot on this floor with or without crossbow piglins, on the line and on the fix alike. Its golden axe
lands 5 blows a rep, all with the shield down, and the bot strikes none. The crossbow piglins play no part (no bolt in 10 reps). The
reason is the place and the brute rules, not this round: the floor is a closed square, 41 by 41, with barriers round it, so
the flight cannot get out of the brute's reach. 14c's pillar (the owner's "flee, then a pillar and strike from above") was
not merged, so nothing follows the flight. `bruteFlight14g` measures the flight on 14g's recorded bastion site. A question
for the owner (section 11).

## 9. Checks

- `npx tsc --noEmit -p .`: clean, on the final code.
- Unit: `src/body/piglinBolts.test.ts` has 6 tests:
  - the cycle's condition and kinds;
  - the loaded read in both data shapes (`{ projectiles: [...] }` as 1.21.11 sends it, and an array);
  - hostile and neutral, and provoked;
  - a golden piece to put on in the Nether (carried, or 5 ingots' worth), short of one, and the Overworld;
  - `drawingAt` with a loaded, an empty and a dead piglin, and with the knob off;
  - the words with and without crossbow piglins.

  With the neighbours `shield.test.ts`, `pillagers.test.ts`, `shooterFight.test.ts` and `netherGold15b.test.ts`: 38 of 38
  pass. `netherGold15b.test.ts` first failed to load with an import of netherGold in piglinBolts (`fightEdge.ts`'s
  `PUSH_MOBS_DY` read before it was set). Hence `setGoldAtHand`.
- The whole unit suite (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`) on the final code: 4,248 tests, 4,245 pass,
  2 skipped, and 1 failed: `lavaHandover10z.test.ts` "10z: a reaction cut 'in lava' hands straight to escape_lava", one of
  the known flakes, which passes alone (2 of 2). An earlier run, before the gold limit: 4,247 tests, 4,244 pass, 2 skipped,
  and 1 failed: `letGo13p.test.ts` "13p holdWhileLettingGo", also a known flake, which passes alone (5 of 5).
- The neighbours' server drills, server 8. The job `neighbours` ran before the gold limits, which act on crossbow piglins only
  (none in those drills); then `neighbours2`, `neighbours3` and `neighbours3b`:

  | Drill | Cases, reps | Result |
  | --- | --- | --- |
  | `skeletons8v.itest.ts` | day 2, night 2, fight2h12 | alive, 2 of 2 killed each, the cycle's words unchanged; 3 pass |
  | `cycleStart8v3.itest.ts` | walk, fix, 2 reps | 0 died, held 1 of 1, 0 starts, programs ok, reached at 4.4 and 6.9 s; pass |
  | `outpost17a.itest.ts` | shield, 2 reps | alive (17.5, 17.2), the pillager killed at 10.8 and 10.6 s; 2 pass |
  | `piglinPair12r.itest.ts` | pig1, pig2, 2 reps | alive, every piglin killed; pig1 lowest 17.5 and 17.5, pig2 10.0 and 12.5 (12r's record: 12.5 to 15; one pig2 rep took 2 blows with the shield up). The sword piglins meet none of this round's code (`cycleTakes` and `loadedDraws` are false without a crossbow); 4 pass |
  | `shotSight20c4.itest.ts` | front, fix, 2 reps | lowest 18.4 and 18.9, 1 kill each (20c4's record: 18.6); pass |
  | `netherGold15a.itest.ts`, this round's switches off (the line) | none, some; 15a's own arm `fix` (the gold piece); 2 reps each | gold worn in 4 of 4 (the boots at 1.9 and 16.8 s, the helmet at 2.8 and 3.2 s); 2 pass |
  | the same, switches on, the first cut | 2 reps each | none 2 of 2. some: the helmet at 2.9 s, and **never** in rep 2 (the cycle at the crossbow piglin from 2.9 s, `nether_gold` only at 38.9 s); `15a some` **failed** |
  | the same, the cycle's gold limit only | 3 reps each | none 3 of 3. some 2 of 3: **never** in rep 3 (the guard's shield up 6 s at a time, six times, "shield raised 6.1 s, 2 projectiles came at it"); `15a some` **failed** |
  | the same, the final code (both gold limits) | none 3, some 4 | gold worn in 7 of 7 (the boots at 1.9 to 2.2 s, the helmet at 2.7, 2.8, 2.7 and 15.7 s); 2 pass |
- Not run: an eval (evals only on the owner's go); `blaze.itest.ts` (sword piglins only) and the `netherGold15b` cases (no
  piglin in them).

## 10. Coverage after this round

Each row of the inventory (section 1): the drill that meets it, whether a crossbow piglin is in that drill, and the result.
"bows3" is `crossbowPiglinBows3.itest.ts`.

| # | Skill, reflex or guard | Drill | Crossbow piglin? | Result |
| --- | --- | --- | --- | --- |
| 1 | The guard's shield against bolts | bows3 x1, x2, x3, mix, walk | yes | Line: 42 of 60 hits with the shield up (the jobs that ran both arms). Fix (`loaded`): 6 of 49 in x1, x2, mix and the walk, and 5 of 23 against three (a bolt from the side). Fixed. |
| 2 | A shot heard (20c4) | bows3 (the crossbow's sound in the fights: "a piglin's shot heard from 7.1 blocks"); `shotSight20c4` (skeletons, a pillager) | yes, in view only | Heard and answered in view; no drill shoots from a crossbow piglin out of the view (open point). |
| 3 | The defend reflex | bows3 x1, x2, x3, mix, walk (the line), mix (the fix: the sword piglin) | yes | Line: against two or three no piglin killed in 19 reps; with armour and a shield the fix hands crossbow piglins to the cycle. The sword piglin of mix is still the defend's, killed on both arms. Without armour or a shield the defend is unchanged (not drilled). |
| 4 | 8v's cycle and its answers | bows3 x1, x2, x3, mix, walk (the fix) | yes (new) | Every piglin killed in every fix rep (x1 6 of 6, x2 10 of 10, x3 10 of 10, mix 10 of 10, over all jobs); the neighbours `skeletons8v`, `cycleStart8v3`, `outpost17a` unchanged. |
| 5 | The danger read and the flight | bows3 x2 and x3 on the line ("flee: health 12/20 with piglin 5 blocks away"), brute | yes | No death from a crossbow piglin. Not changed. |
| 6 | Piglin anger: gold worn | bows3 gold, brute, hoglin; `nether.itest.ts` (the stance) | yes | Neutral crossbow piglins: no bolt in 20 reps on both arms, and none at the bot in the hoglin case. |
| 7 | Piglin anger: gold ore mined in sight | `netherGold15a` `ore` (no piglin); `netherGold15b2.test.ts` (unit: the strip's gate refuses with a piglin seeing) | no | No server drill mines gold in a piglin's sight (open point). |
| 8 | Piglin anger: a chest opened in sight | none | no | No rule and no drill (open point). |
| 9 | A missing golden helmet (20d) | `helmetAhead20d` (no piglin), `piglinWays20d.test.ts` (unit) | no | The bows3 walk is the case without gold (row 1 and 3). 20d's walks round piglins are not drilled with a crossbow piglin. |
| 10 | The bastion zone | `bastion14e` (brutes) | no | A piglin's hand plays no part in the zone. |
| 11 | The arrival | `netherGold15a` `none`, `some` (a crossbow piglin and a golden spear) | yes | Found a regression of the first cut (the cycle, then the guard, held the golden helmet off in 2 of 5 `some` reps). Fixed with `goldAtHand`: on the final code gold worn in 7 of 7 reps, both tests pass (section 9). |
| 12 | The blaze cage with piglins near | `blazeCage.itest.ts` (zombified piglins) | no | A fortress spawns no piglins and the golden helmet is worn there; not drilled (open point). |
| 13 | The pearl hunt and the hoglin hunt in the forests | bows3 hoglin (a hoglin fought among two neutral crossbow piglins, gold worn) | yes | The defend killed the hoglin in 6 to 9 s on both arms, and the neutral piglins never shot the bot. Before the hostile limit, the fix's guard rose at a neutral piglin's loaded crossbow; that was fixed (8.4). |
| 14 | Brutes | `bruteFlight14g`, bows3 brute (two neutral crossbow piglins beside), brute0 (none) | yes | Brute: dead 8 of 8, the line and the fix alike, no bolt; brute0 (no piglin): dead 2 of 2 (section 8.5, a question). |
| 15 | The sword piglins (12r) | `piglinPair12r`; bows3 mix (a sword piglin beside a crossbow one) | no (on purpose); yes in mix | Untouched: `cycleTakes` and `loadedDraws` are false for a sword. 12r's pig1 and pig2 alive, both killed. |
| 16 | A shooter across a drop | `fightEdge.test.ts` (unit, no piglin) | no | `shooterAcrossDrop` counts a crossbow piglin; not drilled with one. |
| 17 | The bow (`neutralInLine`) | `archery.test.ts` (unit, no piglin) | no | A neutral piglin in the line is not shot through; not drilled with one. |

## 11. Open points and questions for the owner

Questions:

1. **The pillager's loaded crossbow.** A pillager's crossbow has the same loaded hold (the game's same crossbow attack: the
   hand let go 1 to 2 s before the shot). 17a's pillager is fought by the cycle, and the guard reads its draw from the hand
   only, so the guard's shield comes down in that hold as it did for the piglin. The fix reads the hold for piglins only
   (`loadedDraws`). Should the pillager get the same read? It would be a small follow-up round with `outpost17a` and
   `pillagerDune13w`, line against fix. Recommendation: yes.
2. **The brute.** The brute case died 8 of 8, the line and the fix alike. No bolt hit, no crossbow piglin acted, and the
   brute's blows killed (20 blows in 4 reps an arm). The flight ran "out of the brute's sight" on a closed flat floor, 41 by
   41, that has no way out, then "went 5 blocks back the way it came; hit 1 time standing still". 14c's pillar (flee, then a
   pillar, the owner's rule) was not merged, so after the flight nothing is left. The brute alone (brute0, no piglin) killed
   the bot in 2 of 2 reps too. Should a round measure the brute
   on 14g's recorded bastion site with crossbow piglins about, or put 14c's pillar back in (it was not merged)?
   Recommendation: the 14g site first, since a closed flat floor is not what a run meets.
3. **Mixed groups as in z20g-s8** (5 piglins and 4 hoglins in a crimson forest, sword and crossbow piglins, no gold). The
   fix takes the crossbow piglins into the cycle only with no other melee mob near (`othersNear`, 17a's split): with a sword
   piglin or a hoglin at hand the old rules act (the defend, the flight, flee_group). mix measures one of each, not a group.
   Should a group case (2 crossbow and 2 sword piglins, a hoglin) be drilled, on 20d's crimson site? Recommendation: yes, with
   20d's walk round piglins.

Open points (no change needed now, or a drill to add later):

4. The bastion, the blaze cage and the pearl hunt have no drill with a crossbow piglin. With the golden helmet worn there the
   piglins are neutral (the gold case: no bolt in 20 reps); only a struck piglin or a broken helmet turns them.
5. No drill mines gold ore or opens a chest in a piglin's sight (rows 7 and 8).
6. No drill shoots from a crossbow piglin out of the view (20c4's heard shot; row 2).
7. The drill does not start the walk again after the cycle cut it (the model would). Each walk rep ends at the reaction's end.
8. The fix numbers of x1, x2, x3 and mix in 8.1 were measured before the two limits of `loaded` (a hostile piglin only, a
   living one only). Those limits change nothing while no gold is worn, except a guard of 1 s after the last kill. The final
   job (8.3) ran these cases again on the final code.
9. The setup in `fight-lf` and `x3-again` (section 8.1): 4 reps began with the defend from the setup's own health drop. It was
   fixed in the drill (`atStart` waits it out) before `walks2` and the final job.
10. The arms `cycle` and `loaded` were not measured alone. Each switch's part is read from the reactions: the cycle's kills,
    and the guard's shield held through the loaded hold.
11. Model-facing words: the cycle's reason now names "crossbow piglin(s)". This was not measured with an eval run, since
    evals run only on the owner's go.
12. `goldAtHand` counts a piece to make as at hand even with no crafting table at hand, when `nether_gold` would not act.
    Then the line's rules act for the piglins (no cycle, no loaded read) until gold is on. No drill showed this; 15a's kit
    has the wood for a table.

## The coordinator's review

The review ran on `main` `d52070fc` with 20c5, 14k3, 10m4 and 8v5 merged (review D, merged to `main` before this one) and this
branch, 19c4 and 20a5 merged (`--no-ff`, this branch first) in a detached review tree. This branch merged without a conflict.

- `npx tsc --noEmit` clean on the review tree.
- The unit suite on the review tree (`--test-concurrency=1`): 4,304 of 4,306 (2 skipped), 0 failed.
- On the review tree, server 8 (`crossbowPiglinBows3.itest.ts`): the walk, line and fix, 2 reps an arm: the line 4 bolts hit (3
  with the shield up), lowest 14.7, the piglin never killed; the fix no bolt hit, 1 blocked, lowest 20, the piglin killed by the
  cycle in the rep where it shot. The fix alone, 1 rep a case: x2 both killed by 15 s (3 hits, all with the shield down), mix both
  killed (7 blocked), gold no reaction and no bolt, hoglin the defend at the hoglin and the piglins left neutral, brute dead (the
  brute's 5 blows on the closed floor; the round's own record has the line and the fix dead in 8 of 8 there, question 2).
- The owner's rules kept: the shield until a bolt is loosed, then the fight (his skeleton and pillager rule, now for crossbow
  piglins); gold keeps piglins neutral; no bow outside its rules. Model-facing words: the cycle's reason names "crossbow
  piglin(s)" (not measured by an eval: evals run on the owner's go). No prompt line, tool or snapshot changed.
- The owner's questions 1 to 3 are put to him (with recommendations), open when merged.
- Merged.
