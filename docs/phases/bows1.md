# Round bows1: the drills' mobs with their spawn's weapons (20a2's open point 6)

Branch `rework/phase-bows1` from main `da37a47a`. Worktree `.worktrees/bows1` (`node_modules` a junction). Pool server 4 (the
round's) and server 10 (free, under its own lock), every job under `tools/coordinator/lockrun.ts <n> "bows1 ..."`, at most two
of them alive at once. No eval run, no model call, no world read anew. A test-only round: no file of the body or the brain is
changed. Scratch, not committed: the session's scratchpad `bows1/` (`scan.py`, `scan2.py`, `scan.txt` the audit of every
summon; `queue.sh` and `q4.txt`, `q4b.txt`, `q4c.txt`, `q10.txt`, `q10b.txt` the measure chains; `logs/` every job's log, `<drill>.bare.log` and
`<drill>.armed.log`; `notes.md` the tallies).

Files: `src/body/testing/spawnHand.ts` (new: `SPAWN_WEAPONS`, `spawnHand`, `armed`, `spawnHandKnobs`),
`src/body/testing/spawnHand.test.ts` (new, unit), `src/body/spawnHand.itest.ts` (new: the finding on the server, and the
wither skeleton's approach of section 4); the 16 drills armed through `armed()`: `bastion14e`, `blazeCage12v`, `blazeCage13x`,
`caveDigIn19c`, `caveStair10d`, `caves`, `cutFlee9u`, `deaths6w`, `flightWay20a`, `fortress14l`, `gatherFood`,
`respawnFlight`, `shoreFall13r`, `survival`, `sweep18l`, `zombieWave10m` (all `src/body/*.itest.ts`); a comment "bare on
purpose" at every NoAI one in `survival`, `smeltBack7x`, `blaze`, `blazeCage`, `breakOff`, `combat`, `fortressWay`,
`jumps10c`, `nether`, `shoreFall13r` (the pusher) and `sweep18l` (the statue); `survival.itest.ts` also prints its two wither
climbs' outcomes (`WITHERCLIMB`, `WITHERFOUR`); this record.

**In short.** A `/summon` with any NBT gives a mob no spawn equipment; since 1.21.5 the hand is set with
`equipment:{mainhand:...}` (the old `HandItems` is read no more). 16 drills summoned skeletons, wither skeletons, a brute,
zombified piglins and crossbow piglins so: their skeletons struck at hand instead of shooting, their wither skeletons struck
without the stone sword. `armed()` gives each the spawn's weapon, and `SPAWN_HAND=off` takes it away again for a before arm.
Re-measured bowless against armed, every drill on its fix's knobs: **one fix held only because its mob was unarmed: 5l's climb
away from a wither skeleton and 14k's four up (`survival.itest.ts`): bowless 0 of 20 dead, armed 7 of 20.** The climb reaches
the top when it begins with the wither skeleton about 6 off (9 of 9, both arms); begun at 4.2 to 5.6 it did once in 25, and then
the bare-handed blows (3) were lived through every time, the stone sword's (5 and the wither) killed in 6 of 15 (section 4). The
other drills hold or come out alike. Bowless skeletons made two cave drills harsher than armed ones: 19c2's group (2 of 6 dead
against 0 of 6), so 20a's measure of 19c2 ("the three live skeletons' arrows") was blows, and 20a's line (4 of 6 against 2 of 6).
13r's crossbow piglins had no crossbow; its rim holds with them.

## The owner's word

- 2026-12-04 (through the coordinator): yes to a test-only round for the drills' bowless skeletons (20a2's record,
  section 6 point 6): every drill that means a shooter gets its weapon, a mob meant bare stays so with a comment; re-measure
  each changed drill on its fix, bowless against armed; a fix that held only because its skeletons were bowless is to be named,
  with the numbers, and the body not changed.

## 1. The finding

The game's `/summon` runs the mob's spawn setup (its spawn equipment and its dice: a baby, a jockey, a skeleton's bow, a
wither skeleton's stone sword, a pillager's crossbow, a brute's golden axe, a zombified piglin's golden sword) only when no
NBT is given. With NBT the mob holds nothing unless the NBT gives it. On server 4 (`spawnHand.itest.ts`, 3 of 3 pass):

- **hands**: each kind of `SPAWN_WEAPONS` summoned NoAI with NBT and nothing else holds nothing at the client; through
  `armed()` it holds the spawn's weapon (skeleton, stray, bogged, parched: `bow`; wither skeleton: `stone_sword`; pillager:
  `crossbow`; vindicator: `iron_axe`; piglin brute: `golden_axe`; zombified piglin: `golden_sword`); a skeleton summoned
  without NBT holds `bow`.
- **shots**: a live skeleton 10 off at midnight for 10 s (the bot under resistance V): bowless 0 arrows, it walked up to 0.4
  and struck 7 times; armed 3 arrows, 1 hurt, nearest 7.4.

The NBT key: since 1.21.5 the hand is `equipment:{mainhand:{id:...,count:1}}`; `HandItems` is ignored. 13r's rim piglins
(`HandItems:[{id:"minecraft:crossbow",count:1},{}]`) had no crossbow, so 13r's "two piglins with crossbows" were two piglins
that struck at hand. `item replace entity <mob> weapon.mainhand with ...` after the summon (20a2's and 20a3's way) works too.

What the body reads of a mob's hand: only `shieldKind` (`shield.ts`): a piglin with a crossbow is a shooter, a drowned with a
trident a thrower, anything with an axe an axe; every other rule goes by the kind's name. So a bowless skeleton and an armed
one look alike to the reflexes; the difference is the server's: the bowless one walks up and strikes, the armed one keeps off
and shoots; a wither skeleton's blow is 4 bare and 8 with the stone sword (+4), on easy 3 and 5 (half the blow plus one, at
most the whole blow), the wither effect on both.

## 2. The helper and the audit

`src/body/testing/spawnHand.ts`: `SPAWN_WEAPONS` (the kinds that always get a weapon at their spawn), `spawnHand(kind,
item?)` (the NBT part), `armed(kind, nbt, item?)` (the compound with the hand added; unchanged when the NBT names
`equipment` already or the kind has none). Not in the list, on purpose: a piglin (a crossbow or a golden sword by the dice: the
drill names which, as 13r's crossbow), a drowned (a trident or a rod by the dice, mostly nothing: a bare drowned is the common
one, and the drills that mean a thrower give the trident), the zombie kind (a tool now and then). `SPAWN_HAND=off`
(`spawnHandKnobs.on`) gives no hand: the drills as they were, the before arm below. Unit test `spawnHand.test.ts` (3 of 3).

Every `summon` in `src` (the `*.itest.ts`, `src/body/testing`, `src/eval/arena`, the scenarios' setups), read one by one from a
scan (`scan.py`: 147 summons of a weapon kind or of a kind in a variable, in 121 files):

| Kind of summon | Drills |
| --- | --- |
| Armed here (`armed()`) | the 16 of the file list |
| The hand given already | 38 with it explicitly, `equipment` in the NBT or `item replace ... weapon.mainhand` after (the drowned drills' trident among them; `blaze`, `blazeCage`, `meleeRule`, `wallHold11m`, `witherBridge13u`, `witherFlight14o`, `witherPair10p`, `witherThree14u`, `bruteFlight14g`, `pillagerDune13w`, `skeletonReach9z`, `wallRoof13n`, ...); 17 summon helpers whose NBT takes it as a part (a `bow`, `gear`, `eq`: `flightWay20a2`, `bareCave8u`, `caveFight6x`, `loneKit16t`, `piglinPair12r`, `useSlowWither15l`, `witherPair15f2`, `wallHold8n`, `wallKit12n`, `walls7d`, `weak17c2`, `weak18e`, `witch9e`, `zombieCrowd7z`, `stripResume9p`, `stuckWeb8y`, `blazeFlee11g`) |
| No NBT: the game's own gear | `bareNight7y`, `desertNight9l` (both say why), `chickens`, `lavaBurn17j`, `respawnNight`, `upgrade7a`, `skeletons8v`, `skeletonNight8v`, `sealAll7j`, `answers7r`, `outpost7q`, `witch8i`, `letGo13p`, the eval arena (`src/eval/arena/run.ts`, its comment says so), `src/eval/arena.itest.ts` |
| NoAI, bare on purpose (a comment now) | `survival` (2 wither skeletons, 2 skeletons), `smeltBack7x`, `blaze`, `blazeCage`, `breakOff`, `combat` (2), `fortressWay`, `jumps10c` (its statue), `nether` (2), `shoreFall13r` (the pusher), `sweep18l` (the statue); `iceSheet10s`, `lookAudit8b`, `perception`, `reflexSight12m` summon no weapon kind |
| No weapon kind summoned (blazes, zombies, spiders, cubes, animals) | 19 helpers (`blazeCage13l`, `13v`, `15h`, `cageEnd18k`, `caveFlight17e`, `heal17d`, `wallGap18k`, `webSpawner20e`, ...), `room8j` (animals); `dungeonChest10d`'s drowned bare as most are; the eval scenarios summon only animals |

20a3's own drill `caveShooters20a3.itest.ts` (its branch) arms its skeletons by `item replace`; it is not in this branch.

## 3. Measured: bowless against armed, per drill

Each drill twice on the same server, the same tree, `SPAWN_HAND=off` (bowless: the drill before bows1) and on (armed), its
fix's knobs; a line arm only where the drill measures one. "Dead" counts reps that died; "lowest" the lowest health of each rep.

**`survival.itest.ts`** (5l's and 14k's wither climbs, 10 runs an arm): section 4. **Bowless 0 of 20 dead, armed 7 of 20.**

**`respawnFlight.itest.ts`** (6e: bare at the n0 spawn at night, a zombie and a skeleton by it; server 4, `RESPAWN_REPS=3`):

| Test | Arm | Dead | Lowest | Arrows |
| --- | --- | --- | --- | --- |
| zombie and skeleton | bowless | 0 of 3 | 12.7, 20, 20 | none |
| zombie and skeleton | armed | 0 of 3 | 17, 12, 18 | one a rep, 1.1 to 1.9 s after the respawn |
| with a phantom | bowless | 0 of 3 | 18, 10.8, 1.8 | none |
| with a phantom | armed | 0 of 3 | 8.8, 18, 18 | one a rep, as above |

**`shoreFall13r.itest.ts`** (13r's rim: two piglins set 7 inland at 2 s, the walk east from a ledge's rim 25 over the lava sea;
their hand now `crossbow` through `armed(..., "crossbow")`, where `HandItems` gave none):

| Setting | Arm | Dead | Into lava | Hurts | Health at the end |
| --- | --- | --- | --- | --- | --- |
| 13r's own (reflexes on, lava bridges, 4 reps, server 4) | bowless | 0 of 4 | 0 | 4, 1, 2, 1 | 15.5, 16.5, 17.5, 16.5 |
| 13r's own | armed | 0 of 4 | 0 | 0, 0, 0, 1 | 20, 20, 20, 20 |
| reflexes off, no bridges (the drill's default, 3 reps, server 10) | bowless | **2 of 3** | 2 (knocked in at the rim, 31 lava ticks; a fall of 28) | 7, 9, 4 | |
| reflexes off, no bridges | armed | 0 of 3 | 0 | 1, 1, 0 | |

**`caves.itest.ts`** "mobs in the dark" (6q; server 4, 1 run an arm): both pass (iron 4, health 20 at the end). Bowless the
skeleton came to hand (a `defend` at 3 off); armed `fight_shooters` twice.

**`gatherFood.itest.ts`** 6o's two skeleton tests (server 4): the same outcome armed and bowless: armoured, the target met, no
skeleton avoided (bowless 2 cows, 71 s; armed 3 cows, 4 meals, 68 s); bare, the skeleton avoided (17 to 24 off), 0 meals.

**`deaths6w.itest.ts`** crowd (z1l-open B: full iron, a shield, health 11, two skeletons 8 off, a spider and a zombie at hand;
server 4, 3 reps): bowless 0 of 3 dead, lowest 11, 1.1, 5.2 (7, 11, 6 hurts); armed 0 of 3 dead, lowest 11, 5.1, 8.9 (6, 5, 6).

**`cutFlee9u.itest.ts`** group (three zombies at hand and a skeleton in sight, health 20, the full kit; server 4, 3 + 4 reps):

| Arm | Dead | The next reaction after the cut | Lowest | Arrows |
| --- | --- | --- | --- | --- |
| bowless | 0 of 7 | `flee_group` 7 of 7 | 16.9, 16.9, 16.6, 0.3, 12.7, 17.8, 15.5 | 0 (the skeleton struck at hand) |
| armed | 0 of 7 | `flee_group` 6 of 7; once `fight_close` (an arrow 0.5 s before, the skeleton 6.6 off, the zombies 0.5 to 1.6): the drill's assertion failed | 10, 16.4, 15.3, 15.2, 16.4, 17.8, 15.5 | 3, 1, 0, 1, 1, 0, 0 |

**`zombieWave10m.itest.ts`** (10m: zombies one after another out of the cave at the stair's foot, the run's skeleton 18 off in the
cave; `wave` in three sets: 2 reps on server 10, 4 on server 4, 3 with the flights' log (`WAVE10M_LOG`), bowless on 4 and armed
on 10; `geared` and `low` 2 reps on server 10):

| Case | Arm | Dead | Lowest | Up the stair ("top") | Arrows at the bot |
| --- | --- | --- | --- | --- | --- |
| wave | bowless | 1 of 9 | 17, 4.7; 15.5, 17, 20, 20; 17.5, 1.7†, 20 | 3 of 9 | 0 |
| wave | armed | **3 of 9** | 0.5†, 17; 6.7, 1.3†, 2.3†, 16.5; 17.5, 17, 11.3 | 1 of 9 | 2 in all (two reps) |
| geared | bowless / armed | 0 / 0 of 2 | 18.9, 20 / 18.9, 18.9 | | 0 |
| low | bowless / armed | 0 / 0 of 2 | 7, 7 / 6.5, 7 | | 0 |

The four deaths are alike: the wave read at 3.7 to 3.9 s, the group's flight to a refuge below the stair (twice the same cell,
(-561, 18, -12804); y 15 twice), 13 to 14 zombie blows, no arrow; in the logged set the leg back along the trail stalled first
with a zombie at hand ("a leg back off: 0.5 to 0.7 in 1.9 to 3.7 s"), in both arms. The skeleton's hand shows in nothing of it (two arrows in nine armed reps); the 3 of 9 against 1 of 9 is within
what nine reps tell apart. What the sets do show: 10m's flight back up the stair (its A/B: 3 of 4 and 2 of 2 up, 0 dead) came in
4 of 18 reps here, armed or not (section 7).

**`caveStair10d.itest.ts`** (10d; server 10, 2 reps a case): 6 of 6 alive in both arms, no arrow in either (the skeleton stays
out of sight in the cave). Stair 20, 20 both; mouth bowless 16.5, 16 (5 and 4 blows), armed 15.5, 11.3 (3 and 8 blows); flight
7, 7 both.

**`flightWay20a.itest.ts`** (20a, z20e-s6's cave: the zombies and the skeleton; server 4, 3 reps a case):

| Arm | Hand | Dead | Lowest (stand; crowd) | Walled in at the far end |
| --- | --- | --- | --- | --- |
| fix | bowless | 0 of 6 | 11, 11, 11; 8, 8, 8 | 6 of 6, no blow |
| fix | armed | 0 of 6 | 9.9, 11, 9.6; 8, 6.9, 8 | 6 of 6 (1, 0, 1 hits in stand) |
| line (`flightWayKnobs` off) | bowless | **4 of 6** | 0.8†, 2.1, 0.8†; 2.7, 0.6†, 0.2† | 1 of 6 (crowd 1) |
| line | armed | 2 of 6 | 0.8†, 0.8†, 1.9; 2.3, 2.1, 3.5 | 0 of 6, every rep ran |

**`caveDigIn19c.itest.ts`** group (19c2: z19c-s3's cave, health 13.5, two zombies at hand, three skeletons west; server 4, 3 reps):

| Arm | Hand | Dead | Lowest | Hurts |
| --- | --- | --- | --- | --- |
| fix (`groupUp` on) | bowless | **2 of 3** | 0.9, 5, 1 | 16, 13, 17 |
| fix | armed | 0 of 3 | 12, 5.7, 8.3 | 9, 12, 10 |
| line (`groupUp` off) | bowless | 0 of 3 | 12.4, 8.7, 8 | 8, 10, 7 |
| line | armed | 0 of 3 | 10.5, 11.5, 5.5 | 10, 8, 7 |

Armed, the skeletons stayed off and shot: the reps read "3 shooters in sight" at the group's flight, then `guard` (the shield
toward a drawn bow, "1 projectiles came at it") and `fight_shooters` at the far end; bowless they came to hand among the zombies.
The reps that lived ran west (four of them on to the side passage at (-8583, 31, -19183)), one armed line rep walled in; the two
bowless deaths came before any flight ended.

**`blazeCage12v.itest.ts`** (z11s-s5's blaze spawner, a wither skeleton about; server 10, 2 reps): alive 2 of 2 in both; bowless
lowest 6.8 (4 wither blows, 1 flight), 7; armed 10.8 (1 blow), 6.8; rods 0, 0 against 0, 1.

**`sweep18l.itest.ts`** (z18e-s6's spawner among blazes and zombified piglins, golden swords now; server 10, 2 reps):

| Knob | Arm | Dead | Lowest | Piglins hurt by the bot (sweeps) | Angry at the end | Piglin blows | Rods |
| --- | --- | --- | --- | --- | --- | --- | --- |
| on (the fix) | bowless | 0 of 2 | 14.7, 18.1 | 0 (0) | 0 | 0 | 5, 3 |
| on | armed | 0 of 2 | 18.1, 16.3 | 0 (0) | 0 | 0 | 2, 3 |
| off (the line) | bowless | 0 of 2 | 16.4, 15.9 | 0 (0) | 0 | 0 | 3, 2 |
| off | armed | 0 of 2 | 12.8, 6.6 | 0 (0) | 0 | 0 | 3, 6 |

No sweep met a piglin in these 8 reps (18l's line angered one by its sweep in 2 of its 15 reps), so the golden swords never came into play.

**`bastion14e.itest.ts`** (z13o-s4's and z13p-s6's bastion zones, the brute with its golden axe now; server 10, the fix, 2 reps a
place):

bowless and armed alike: 4 of 4 alive at 20, no meeting, no brute hit, the nearest brute 27 to 36 (bowless) and 29 to 35 (armed);
z13p's reps 77 to 79 s in the box. The fix keeps the bot away from the brutes, so the golden axe never comes into play there. The
line arm (where the brutes meet the bot) was not run: an axe can only make the line's meetings harder.

**`fortress14l.itest.ts`** (z13v's fortress, its wither skeletons armed now; server 10, the fix, 2 reps):

bowless and armed alike: 2 of 2 alive at 20, no meeting, no wither hit, the nearest wither skeleton 13.1 to 13.7, out of the
zone at 19 to 26 s. As in 14e, the fix keeps it away, the swords never come into play; the line arm not run.

**`blazeCage13x.itest.ts`** (13x's cage among blazes and wither skeletons; server 10, the knobs on, 1 rep):

both arms alike: the iron sword broke at 4.9 to 5.6 s as the drill sets it, the first call was cut by `flee_group` at 5.2 and
8.6 s (blazes 3.1 to 3.4 off, the wither skeleton 1.9 and 9.3), the bot alive (lowest 18.4 bowless, 16.7 armed).

## 4. The main finding: the climb away from a wither skeleton (5l, 14k)

`survival.itest.ts`, "in a fortress (5f)": "a wither skeleton at low health, with blocks: climbed away from on a pillar, out of
its reach" (5l: the first reaction is `climb_away`, the bot alive when it ends) and "a wither skeleton below: the climb four up
(14k; 5l's three) and no higher, its death, the way down ..." (14k: on top 4 up within 15 s, then down). Both: an iron sword, 8
cobblestone, midnight, a live wither skeleton 6 off, the bot hurt to 7 and hit once "by" it, then the reflexes on. 10 runs an arm
(servers 4 and 10, bowless and armed in turn); the outcome lines (`WITHERCLIMB`, `WITHERFOUR`) from run 2 on, a death in "four
up" read from where the bot stood at the end (the world's spawn after a respawn).

| Test | Arm | Passed | Dead | On top (runs 2 to 10) | Off at the climb's start: what came of it |
| --- | --- | --- | --- | --- | --- |
| with blocks (5l) | bowless | 10 of 10 | 0 | 6 of 9 | 6, 6, 5.8, 5, 6, 6: 4 up, healed to 20; 4.5 three times: 1 up, then ran (13.2, 12.2, 10 at the end) |
| with blocks (5l) | armed | 8 of 10 | **2** | 1 of 9 | 7.2: 4 up; 4.3 or 4.5 seven times: 1 up, then ran (1.7 to 13 at the end); 5.6: dead on the pillar; run 1 dead |
| four up (14k) | bowless | 2 of 10 | 0 | 2 of 9 | 6, 6: 4 up and down again (the passes); 4.3 to 4.5 five times: 1 up, ran (6.2 to 14.8); 5.6: 3 up, "could not climb (nothing under the feet)", ran (14.8); 3.9: no climb (`CLIMB_ONLY_BEYOND` 4), a flight, then killed it |
| four up (14k) | armed | 1 of 10 | **5** | 1 of 9 | 6: 4 up and down (the pass); 4.2, 4.5: 1 up, ran (8.2, 8); 4.3, 4.6, 4.3, 5.4, 5.6: dead (1 or 2 up); 4.0: no climb, a flight, killed it |

Together: **bowless 0 of 20 dead, armed 7 of 20** (run 1's "four up" armed unread). By where the wither skeleton was when the
climb began, both arms together:

| Off at the start | Bowless | Armed |
| --- | --- | --- |
| 5.8 to 7.2 | 7 of 7 on top | 2 of 2 on top |
| 5 to 5.6 | 2: on top (5), 3 up and ran (5.6), both alive | 3: all dead |
| 4.2 to 4.6 | 8: 1 up, ran, all alive | 12: 1 up, ran, 3 dead |
| under 4.2 | 1: no climb, alive | 1: no climb, alive |

So the fix works as built only when the climb begins with the wither skeleton about where it was summoned: then the bot is 4 up
before it arrives, in both arms. Begun at 4.2 to 5.6 the climb reached the top once in 25 reps (bowless, at 5): `climbAway`'s `CLIMB_MS` (3.5
s) runs out with the wither skeleton at the pillar ("climbed only from y 200 to 201"), and the bot runs on. A bowless wither
skeleton strikes 3 a blow on easy and the bot lived through all 10 such reps; the armed one strikes 5 and withers, and from health
9 to 10 it killed in 6 of 15. **5l's and 14k's own measures passed with a bowless wither skeleton**; with its stone sword the same
drill dies in 7 of 20.

**When the climb begins is not the hand's doing.** The body reads no hand of a wither skeleton (`shieldKind` gives "melee" for its
kind with or without the sword). `spawnHand.itest.ts` "bows1 wither approach" (server 10 and again server 4, 3 reps an arm each, the climb tests'
setting without the reflexes, the bot kept alive by resistance V after the hit) measures the server's side: in both arms the
wither skeleton stands for 1.2 to 1.4 s after the hit, then comes on: 4.2 to 4.7 off at 1.5 s, 2.4 to 2.9 at 2 s, 0.3 to 0.4
at 3 s, the same within 0.5 in every rep. The climb tests' climb began at health 9 to 10 (6 after the hit, a point back each half
second with the arena's saturation): about 1.2 to 2 s after the hit, so the start lands just before or just after the wither
skeleton starts to walk. The bowless arm began at 5.8 or more in 7 of 18 reps, the armed in 2 of 18; with the probe's equal
approach that split is the reflex's timing, not the mob's (two sets of nine, not more).

## 5. What else the armed drills change

1. **19c2's group flight** (`caveDigIn19c.itest.ts`, case `group`). 20a measured 19c2 with these bowless skeletons (its record
   section 7: line 5 of 8 dead, fix 8 of 10, "the three live skeletons' arrows and the two zombies on the cave's floor"): the
   skeletons came to hand among the zombies and struck. Armed they stay off and shoot, the shield takes their arrows (`guard`,
   `fight_shooters`), and the case is mild: 0 of 6 dead (fix 0 of 3, line 0 of 3) against 2 of 6 bowless here. The armed
   measure does not tell the arms apart either; it no longer shows "upward" leading past three deadly skeletons, which is what
   the coordinator's recommendation to switch `groupUp` off rested on.
2. **20a's flight way** (`flightWay20a.itest.ts`): the fix holds armed (0 of 6 dead, walled in at the far end in 6 of 6, as
   bowless); the line died in 4 of 6 bowless and 2 of 6 armed. Part of the line's deaths in 20a's measure were the bowless
   skeleton's blows; the fix's margin over the line is smaller armed, still clear. 20a2's drill arms its skeleton already.
3. **9u's group** (`cutFlee9u.itest.ts`): armed, once in 7 the next reaction after the watch's cut was `fight_close` (an arrow
   0.5 s before, the skeleton 6.6 off, the zombies at 0.5 to 1.6), and the drill's assertion ("flee_group next") failed; alive
   in all 14 reps; the lowest 10 armed, 0.3 bowless (17 blows in that rep, the skeleton among the strikers at hand, the group's
   flight within 5 blocks of its start for 12 s).
4. **13r's rim** (`shoreFall13r.itest.ts`): its "two piglins with crossbows" had none (`HandItems`). With crossbows, in 13r's
   own setting (the reflexes on, lava bridges) 0 of 4 dead, no lava, as bowless; 13r's conclusion holds. In the drill's
   default (the reflexes off) the bowless piglins' blows put the bot into the lava in 2 of 3, the crossbow piglins 0 of 3.
5. **10m's wave** (`zombieWave10m.itest.ts`): 1 of 9 dead bowless, 3 of 9 armed, the deaths alike and by zombie blows, the
   skeleton's arrows 2 in nine armed reps: no hand effect to name. 10m's flight back up the stair came in 4 of 18 reps here
   (its A/B: 5 of 6), armed or not (section 7).
6. **6e's respawn flight** (`respawnFlight.itest.ts`): armed, an arrow in every rep 1.1 to 1.9 s after the respawn; all alive in
   both arms.
7. The rest come out alike: `caves` (6q), `gatherFood` (6o), `deaths6w`, `caveStair10d` (the skeleton out of sight), `blazeCage12v`,
   `blazeCage13x`; and where the fix keeps the bot from the armed mob the hand never comes into play: `bastion14e` (the brute's
   axe), `fortress14l` (the wither skeletons' swords), `sweep18l` (no sweep met a piglin in 8 reps, line or fix).

## 6. Checks

- `npx tsc --noEmit`: clean on the final tree.
- Unit: `src/body/testing/spawnHand.test.ts` 3 of 3; the whole suite once on the final tree under the host-wide queue
  (`lockrun.ts 16 "unit bows1" -- npx tsx --test --test-concurrency=2 "src/**/*.test.ts"`): 3,912 tests, 3,910 pass, 0 fail,
  2 skipped (no flake to rerun).
- Server: `src/body/spawnHand.itest.ts` whole on server 4 on the final tree: 5 of 5 (hands: with NBT every kind's hand empty,
  armed the spawn's weapon, a skeleton without NBT its bow; shots: bare 0 arrows, walked up to 0.4, armed 3 arrows, nearest 7.4;
  the wither skeleton's approach bare and armed, 3 reps each, alike: 6.0 until about 1.2 s after the hit, 4.2 to 4.7 at +1.5 s,
  0.3 to 0.4 at +3 s). Before it, the approach alone 2 of 2 on server 10.
- The per-drill measures of section 3, each drill bowless (`SPAWN_HAND=off`) and armed on its fix's knobs, the line arm where the
  drill measures one: servers 4 and 10, every job under `lockrun.ts`, at most two at once.
- No eval run, no model call; no body or brain file changed, so no request snapshot and no prompt budget touched.

## 7. Open points and questions for the owner

1. **5l's and 14k's climb from a wither skeleton against its stone sword** (section 4; the main finding). The body is unchanged,
   as the brief says. Armed, the drill dies in 7 of 20; the climb reaches its top only when it begins with the wither skeleton
   about 6 off, and the reflex begins it 1.2 to 2 s after the hit, when the mob is already walking in about half the reps. In a
   run the start is wherever the meeting happens. Question: a round for the climb against an armed wither skeleton nearer than
   about 6, with these drills (armed) as its line and its measure?
2. **14k's "four up" test fails on the line in both arms** (bowless 2 of 10 passes, armed 1 of 10): it needs the climb begun
   about 6 off, which the drill's timing gives in a minority of runs. Question: make the drill start its reflexes before the
   wither skeleton walks (so it measures the climb, not the timing), keep it as it is, or add a case at 4.5 off?
3. **19c2 (`caveFlightKnobs.groupUp`)**: 20a's measure, and the coordinator's recommendation to switch it off (the owner's
   question 3 of 20a), rest on skeletons that struck at hand. Armed, 0 of 6 died on both arms. Question: re-decide 19c2 with the
   armed drill (more reps), or leave it to the open question as it stands?
4. **10m's wave flight** goes back up the stair in 4 of 18 reps on the round's main (10m's own A/B: 5 of 6), armed or not, and the
   deaths (1 of 9 bowless, 3 of 9 armed) are zombie blows after a refuge below the stair. Not the hand; an open point for a
   round on the wave's flight, if the owner wants one.
5. **9u's assertion** ("flee_group next after the cut") failed once in 7 armed reps: `fight_close` with zombies at 0.5 to 1.6
   and an arrow just in. Question: is a fight where it stands right there, or should the drill's group flight hold?
6. **Not re-measured armed**: the line arms of `bastion14e` and `fortress14l` (only an axe or swords more than before in the
   line's meetings: harder, not easier); `smeltBack7x` and the NoAI ones (comments only). `sweep18l`'s line met no piglin in its
   4 reps here; its sweep (2 of 15 in 18l) was not reproduced armed.
7. **Not in `SPAWN_WEAPONS`**, on purpose: piglins (crossbow or golden sword by the dice: a drill names it, as 13r now does),
   drowned (mostly bare; the thrower drills give the trident), the zombie kind. Question: should a piglin drill default to one
   of the two?
8. **20a3's own drill** (`caveShooters20a3.itest.ts`, its branch) arms its skeletons by `item replace`; nothing here touches it.
9. **Model-facing words**: none changed; no prompt, tool or snapshot. No body or brain file changed.

## The coordinator's review

The review ran on `main` `edcf8509` (19d3, 19j3, 19f3 and 19g4 merged since this branch's base) with this branch merged
(`--no-ff`) in a detached review tree. There was no conflict.

- Only test, testing and record files changed (`git diff --name-only`: `docs/phases/bows1.md`, `testing/spawnHand.ts`,
  `testing/spawnHand.test.ts` and `.itest.ts` files). The unit suite was not run again: no file it loads changed but the
  new `spawnHand.test.ts`, 3 of 3. `npx tsc --noEmit` clean.
- `spawnHand.itest.ts` on server 4: 5 of 5 (hands, a bare skeleton 0 arrows and walks up, the armed one shoots, the
  wither skeleton's approach alike bare and armed).
- `survival.itest.ts`'s two wither climbs on server 10, 1 rep an arm:
  - armed (`SPAWN_HAND` on): the climb began 4.5 off, the bot died (the "with blocks" test red);
  - bowless (`SPAWN_HAND=off`): the climb began 4.5 off, climbed one block, ran 18 blocks, alive at 14.8; "four up" not
    on top (red on the line in both arms, the round's question 2).
  - As the round found: the climb holds only begun about 6 off, and the stone sword kills where bare blows did not. The
    drill is red armed until the owner's round on the climb (his question 1).
- No body, brain, prompt or snapshot file changed.
- The owner's questions 1 to 7 are put to him (with recommendations), open when merged.
- Merged.
