# Round bows2: every drill's mob holds its weapon, read back from the server (the owner's questions 84 and 89)

Branch `rework/phase-bows2` from main `346432df`. Worktree `.worktrees/bows2` (`node_modules` a junction). Pool server 4, every
job under `tools/coordinator/lockrun.ts 4 "bows2 ..."`, at most two of them alive at once (later only one, on the
coordinator's note on the host's memory). No eval run, no model call, no world
read. A test-only round: no file of the body or the brain is changed; no model-facing text. Scratch, not committed: the
session's scratchpad `bows2/` (`table.py`, `table2.py`, `audit.md` the audit; `convert.py`, `fiximports.py` the conversion;
`guard-main.txt` the guard run on main's tree; `queue.sh`, `q4a.txt` to `q4d.txt` the measure chains; `parse20c.py`, `sum20c.py` the
tallies; `mkprobe.py` the probe of section 4; `logs/` every job's log, `<job>.bare.log` and `<job>.armed.log`).

Files: `src/body/testing/spawnHand.ts` (the piglin's crossbow, `summonArmed`, `proveSummoned`, `proveHands`, `armSummon`,
`parseSummon`), `src/body/testing/spawnHand.test.ts` (unit, 11 tests), `src/body/testing/spawnHandGuard.test.ts` (new, unit,
the guard), `src/body/spawnHand.itest.ts` (the proof on the server); 119 drill and helper files whose summons now go through
`summonArmed` (section 3's table: every `src/**/*.itest.ts` that summons a mob of the list or a kind in a variable, the eval
arena `src/eval/arena/run.ts`, `src/eval/arena/water.ts`, `src/eval/arena.itest.ts`, `src/build/buildMoves.itest.ts`); the 16
NoAI mobs bows1 kept bare now armed (their comments say so); a header note in `farBlaze20c.itest.ts` (section 4); this
record.

**In short.** The owner's word: every drill must spawn real mobs, a wither skeleton with its sword, a skeleton with its bow, and
a piglin with a crossbow unless the drill names the golden sword. `summonArmed(run, command, item?)` is now the drills' summon:
it gives the hand, runs the summon and reads the hand back from the server; a mob that must hold its weapon and is bare or holds
another fails the test with a message that names it. `proveHands` reads back a hand given by `item replace` after the summon.
A unit test with no server (`spawnHandGuard.test.ts`) reads every source under `src` and `tools` and fails for a summon of such a
kind that does not go through the helper; on main's tree it finds 137 places, on this branch none. One place is bare on purpose
and listed in it with its reason: the helper's own measure (`spawnHand.itest.ts`, the bare arms).

What the audit found beyond bows1: **one live drill still summoned its mobs bare, `farBlaze20c.itest.ts`** (20c's wither cases:
the wither skeleton without its stone sword, the skeleton without its bow), and 16 NoAI mobs that bows1 kept bare on purpose
are armed now. Every other mob of the list already had its hand (bows1's `armed()`, an explicit `equipment`, an `item replace`,
or no NBT and the game's own gear), but none was read back.

Re-measured bare against armed (section 4): **20c's fix of its wither cases holds with real mobs (0 deaths
in 8), but the line's deaths it was merged against come only with the bare mobs**: bare, the line died in 2 of 8 (two more
at 0.1); armed, in 0 of 8, because the skeleton's arrows hit the wither skeleton and the two fight each other, which the run
z20f-s7 did not see. The NoAI drills pass armed; one test fails bare and armed alike (`blaze.itest`'s 5j way back, as on
main).

## The owner's word

2026-12-05, on bows1's questions 84 and 89 (through the coordinator):

- Question 84, translated: "especially for point 84 it should be made sure that all my tests really spawn real mobs, so
  wither skeletons with a sword or skeletons with a bow, so it doesn't turn out my tests were never set up right."
- Question 89: in drills a piglin carries a crossbow by default; a drill that means a golden sword names it.

## 1. The helper and the proof

`src/body/testing/spawnHand.ts`:

- `SPAWN_WEAPONS` now has the piglin with `crossbow` (question 89), beside bows1's skeleton, stray, bogged and parched (`bow`),
  wither skeleton (`stone_sword`), pillager (`crossbow`), vindicator (`iron_axe`), piglin brute (`golden_axe`) and zombified
  piglin (`golden_sword`). `SPAWN_DICE` (the piglin): the spawn's hand is the dice's (a crossbow, a golden sword, or a baby with
  nothing), so a piglin's hand is always written into the NBT, even for a summon without NBT.
- `armed(kind, nbt, item?)`: NBT that has `equipment:{...}` without a main hand (a skeleton with only a helmet) now gets the main
  hand added inside it; before, it was left bare.
- `armSummon(command, item?)` (pure): the summon with its hand. NBT without a main hand gets the kind's weapon (or `item`). A
  summon without NBT stays as it is (the game's spawn setup gives the weapon), unless the kind is a dice kind or `item` names a
  different weapon. `parseSummon` reads a summon with or without an `execute ... run` before it; the coordinates may be relative.
- `summonArmed(run, command, item?)`: arms the summon, runs it, and reads the hand back:
  `execute positioned <the summon's spot> as @e[type=<kind>,distance=..2,sort=nearest,limit=1] if entity @s[nbt={equipment:{mainhand:{id:"minecraft:<item>"}}}]`
  (with the summon's own `execute ...` before it, so the dimension and relative coordinates are the same). When the test fails,
  it reads `data get entity ... equipment.mainhand.id` and throws
  `bows2: a <kind> summoned by the drill holds <what>, not its <item> (docs/phases/bows2.md; SPAWN_HAND=off for the bare arm): <command>`.
  The hand checked is the one the NBT names (a drowned's trident, a piglin's golden sword), else `item`, else the kind's
  weapon; a mob of no listed kind with no hand named is not read. If no mob of the kind is found within 2 of the spot (a summon
  into land not loaded) or the summon's reply has no "Summoned", the helper prints `BOWS2 HAND UNPROVEN: ...` and does not
  throw: the drill's own check of its summon decides then.
- `proveHands(run, "@e[...]", item)`: after an `item replace ... weapon.mainhand with <item>`, every mob of the selector holds
  the item, or it throws `bows2: <n> of <m> mobs of <selector> hold no <item> ...`.
- `SPAWN_HAND=off` (`spawnHandKnobs.on` false) gives no hand and reads none: the drills as they were before bows1, the bare arm
  of section 4.

`spawnHand.itest.ts` "bows2 proof" (server 4, passed twice, `logs/proof1.log`, `proof2.log`): each kind of `SPAWN_WEAPONS`
summoned with NBT and no hand is read as bare by `proveSummoned` (it throws), and through `summonArmed` it is proven both with
its AI and NoAI; a skeleton, a wither skeleton and a piglin summoned without NBT are proven (the piglin's crossbow written in);
a piglin with `"golden_sword"` named is proven; a drowned's trident given by `item replace` passes `proveHands`, and the same
drowned with its hand emptied is read as bare. bows1's "hands" test passes with the piglin in the list.

## 2. The guard

`src/body/testing/spawnHandGuard.test.ts`, a unit test (no server), reads every `.ts` under `src` and every `.ts` and `.mjs`
under `tools` (drills, series, the arena, the eval scenarios, helpers anywhere; comment lines not). It fails for:

- a summon of a kind of `SPAWN_WEAPONS` or of a kind in a variable (`summon minecraft:${kind}`) that does not go through
  `summonArmed` on its line or in the two before it, unless `BARE_ON_PURPOSE` lists it (file, kind, count, reason);
- a summon that names a weapon in its main hand (a bow, a crossbow, a trident, a sword, an axe, a spear) and does not go through
  `summonArmed` (a drowned's trident, a zombie's sword);
- `item replace entity @e[...] weapon.mainhand with <a weapon>` without `proveHands(` in the next three lines (emptying a hand,
  `with minecraft:air`, is free);
- `HandItems` anywhere (read no more since 1.21.5);
- a spawner's `SpawnData` of a listed kind with more than its id (the spawner then skips the spawn's equipment too), and a
  listed kind as a passenger without its main hand.

`BARE_ON_PURPOSE` has one entry: `src/body/spawnHand.itest.ts`, a kind in a variable, 2 summons: the helper's own measure (bows1's
bare arms: hands, shots, the wither skeleton's approach, the NBT without a hand on purpose and read at the client; and bows2's
proof that a bare summon fails the reading back). A second test feeds planted lines through the scanner: each rule catches its
case and lets the drills' own ways pass.

On this branch: 500 summons read in 279 files, 144 of a listed kind, a kind in a variable or with a weapon named; none breaks a
rule. The same test on main's tree (`git archive 346432df`, `guard-main.txt`): 137 findings, which are 128 summons outside a
helper that reads the hand back (74 of a kind in a variable, 24 skeleton, 18 wither skeleton, 7 zombified piglin, 2 piglin,
1 each pillager, piglin brute, parched), 1 trident named and not read back, 7 hands given by `item replace` and not read back,
and the count of `spawnHand.itest`'s bare summons.

A round that merges after this one with a summon of its own (14k2's new wither climb in `survival.itest.ts`, say) must use
`summonArmed`, or the guard fails at the merge.

## 3. The audit

Every way a mob enters a test was read: `summon` (with and without NBT, alone or in `execute ... run`), `item replace` on a mob,
`equipment:` NBT, `HandItems`, spawners' `SpawnData`, passengers, spawn eggs, in `src/**/*.itest.ts`, `src/**/*.series.ts`,
`src/body/testing/**`, `src/eval/arena/**`, `src/eval/scenarios/**`, `src/build`, `tools/`.

- **Bare on main, a live drill: `farBlaze20c.itest.ts`** (20c, its `wither` and `witherfar` cases): a wither skeleton and a
  skeleton summoned with `{PersistenceRequired:1b,Rotation:[0f,0f]}`, so with no stone sword and no bow. 20c merged after bows1
  and did not use `armed()`. Re-measured in section 4.
- **The 16 NoAI mobs bows1 kept bare on purpose**, each decided now (question 84: real mobs; none of these tests needs a bare
  one). Armed and read back:

  | File:line | Mob | What the test does with it | Now |
  | --- | --- | --- | --- |
  | `survival.itest.ts:230`, `:258` | wither skeleton, NoAI | the reflexes read its kind; it never strikes | stone sword |
  | `survival.itest.ts:378`, `:396` | skeleton, NoAI | the reflexes read its kind; the hurt is the test's own command | bow |
  | `smeltBack7x.itest.ts:252` | skeleton, NoAI behind glass | the fetch back's rule reads its kind | bow |
  | `blaze.itest.ts:500` | wither skeleton, NoAI | beside the way back; the way reads its kind | stone sword |
  | `blazeCage.itest.ts:355` | zombified piglin, NoAI | holds a wall's cell (defect 1) | golden sword |
  | `breakOff.itest.ts:151` | wither skeleton, NoAI | the break-off reads its kind | stone sword |
  | `combat.itest.ts:100`, `:137` | zombified piglin, NoAI | a body on the shot's line, moved by command | golden sword |
  | `fortressWay.itest.ts:186` | wither skeleton, NoAI | a danger by its kind on the walkway | stone sword |
  | `jumps10c.itest.ts:338` | the statue (skeleton, wither skeleton), NoAI | the landing reads its kind | its weapon |
  | `nether.itest.ts:294` | piglin, NoAI | its stance: hostile, neutral to a bot in gold | crossbow |
  | `nether.itest.ts:393` | zombified piglin, NoAI | left alone (neutral) until it attacks | golden sword |
  | `shoreFall13r.itest.ts:225` | zombified piglin, NoAI | only the source of the drill's own blow (a damage command) | golden sword |
  | `sweep18l.itest.ts:136` | zombified piglin, NoAI | a body beside the blaze in the sweep's way | golden sword |

  A NoAI mob does not use its weapon, and the body reads a hand only in `shieldKind` (`shield.ts`: a piglin with a crossbow is a
  shooter, an axe is an axe), so the only reading that changes is `nether.itest`'s piglin, now a shooter to `shieldKind`; that
  test checks the stance only. Each was run once armed (section 5).
- **Piglins (question 89).** A drill's piglin now holds a crossbow unless the drill names its hand. Named and kept: `blaze.itest`'s
  5j piglins (`golden_sword`, the brute `golden_axe`), `piglinPair12r` (`SWORD`: its cases are piglins with golden swords), `netherGold15a` (its hand per case, `golden_spear` and `crossbow`), `spawnHand.itest`'s named case. 13r's piglins
  (`shoreFall13r`) hold the crossbow as before (bows1 gave it). `bastion14e`'s brutes hold the golden axe.
- **Summons without NBT** (the game's own gear: a skeleton's bow, a wither skeleton's stone sword) are kept so and now read
  back: `chickens`, `lavaBurn17j`, `respawnNight`, `upgrade7a` (2), `bareNight7y`, `desertNight9l`, `gatherFood`'s
  kinds without NBT, the eval arena (`src/eval/arena/run.ts`: its comment says so) and `src/eval/arena.itest.ts` (its wither
  skeleton); `shoreFall13r`'s `${MOB}` piglin gets the crossbow written in (a dice kind).
- **Hands given by `item replace`** after the summon, now read back by `proveHands`: `caveShooters20a3` (bows, its
  `CAVE20A3_BOWS`), `flightWay20a2` (the bow), `witherBridge13u` (the archer's bow), `airPocket`, `water6i`, `drowned.itest`
  and the eval arena's water (`src/eval/arena/water.ts`; the drowned's trident when the case means a thrower).
- **Hands emptied on purpose** (`item replace ... with minecraft:air`): the drowned of `drownBank10q`, `drownStuck8f`,
  `shoreDrowned13a`, `swimRiver13f`, `waterExit7m` and the non-thrower cases of `drowned.itest` and the arena's water (a bare
  drowned, the common one; the dice could give a trident or a rod); `ironSword16i`'s zombie (no tool, no armour).
- **Drowned and the zombie kind** stay out of the list (bows1's decision, kept): a bare drowned is the common one; a zombie or
  husk with a tool is about 1 in 100 below hard, and no drill means one. A drill that names a weapon for them goes through
  `summonArmed` and is read back (`tridentDodge19a`, `tridentFight19a`, `tridentFlight14n`, `airPocket`).
- **Spawners**: every `SpawnData` names only the mob's id (blazes, silverfish, cave spiders, `zombieDungeon8p`'s zombie); the only
  listed kind, `spawnerBare8g`'s skeleton, so gets the spawn's bow. No spawn egg is used anywhere. No
  `HandItems` remains (two comments name it). The eval scenarios summon only animals, magma cubes and a marker. The series
  summon no mob (`fall.series.ts` an area cloud). `tools/` summons nothing.
- **The variable helpers** that summon only kinds outside the list (blazes, spiders, cubes, witches, creepers, hoglins:
  `blazeCage13l`, `13v`, `15h`, `cageEnd18k`, `rodsEnd18m`, `wallGap18k`, `webSpawner20e`, `wayFood13y`, `14i`, `witch10r`,
  `creepers7l`, `letGo13p`, `hoglinRim11d`, `caveFlight17e`, ...) go through `summonArmed` too: it changes nothing for them
  and keeps the guard simple.
- **The drills other rounds own now**: `survival.itest.ts` (14k2), `zombieWave10m`, `cutFlee9u` (10m2), `gatherFood`,
  `earlyGear7f` (red1), `caveShooters20a3` (20a4), `webSpawner20e` (20e4) and the rim drills of 19d5 already had their hands
  (bows1, or an explicit hand); here their summons only go through `summonArmed` (read back), and `survival`'s NoAI mobs are
  armed. Nothing they measure changed; their measures are theirs. `caveShooters20a3`: its bowless arm (`CAVE20A3_BOWS=off`)
  now needs `SPAWN_HAND=off` too, because `summonArmed` gives the bow at the summon (its doc comment says so).

The table: every summon in the sources of a listed kind, a kind in a variable, a drowned or the zombie kind (234 of the 500;
the other 266 are blazes, animals, cubes, spiders, creepers, endermen, witches, hoglins, ghasts and the like, with no hand to
give). "Read back" means through `summonArmed` (or `proveHands` for an `item replace`). A variable row names the kinds that
file summons through it. Paths are under `src/`.

| File:line | Kind | Hand now | Note |
| --- | --- | --- | --- |
| `body/airPocket.itest.ts:380` | drowned | trident, read back |  |
| `body/answers7r.itest.ts:219` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/arrival.itest.ts:54` | zombie | none | the common one (no drill means a tool) |
| `body/arrival.itest.ts:68` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/arrival.itest.ts:114` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/arrival.itest.ts:126` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/bareCave8u.itest.ts:228` | (variable: skeleton) | each its weapon, read back (skeleton: bow) |  |
| `body/bareCaves7k.itest.ts:121` | skeleton | bow, read back | NoAI |
| `body/bareNight7y.itest.ts:109` | (variable: skeleton, parched, zombie, husk) | each its weapon, read back (skeleton: bow, parched: bow) |  |
| `body/bastion14e.itest.ts:360` | (variable: piglin_brute) | each its weapon, read back (piglin_brute: golden_axe) |  |
| `body/blaze.itest.ts:229` | skeleton | bow, read back |  |
| `body/blaze.itest.ts:272` | wither_skeleton | stone_sword, read back |  |
| `body/blaze.itest.ts:289` | zombie | none | the common one (no drill means a tool) |
| `body/blaze.itest.ts:306` | (variable: skeleton, wither_skeleton, piglin, piglin_brute, zombified_piglin, zombie) | each its weapon, read back (skeleton: bow, wither_skeleton: stone_sword, piglin: crossbow, piglin_brute: golden_axe, zombified_piglin: golden_sword) |  |
| `body/blaze.itest.ts:388` | zombified_piglin | golden_sword, read back | NoAI |
| `body/blaze.itest.ts:417` | zombified_piglin | golden_sword, read back | NoAI |
| `body/blaze.itest.ts:500` | wither_skeleton | stone_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/blaze.itest.ts:511` | zombie | none | the common one (no drill means a tool) |
| `body/blazeCage.itest.ts:200` | wither_skeleton | stone_sword, read back |  |
| `body/blazeCage.itest.ts:355` | zombified_piglin | golden_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/blazeCage.itest.ts:399` | wither_skeleton | stone_sword, read back |  |
| `body/blazeCage12v.itest.ts:296` | (variable: wither_skeleton) | each its weapon, read back (wither_skeleton: stone_sword) |  |
| `body/blazeCage13l.itest.ts:280` | (variable: wither_skeleton) | each its weapon, read back (wither_skeleton: stone_sword) |  |
| `body/blazeCage13v.itest.ts:267` | (variable: wither_skeleton) | each its weapon, read back (wither_skeleton: stone_sword) |  |
| `body/blazeCage13x.itest.ts:294` | (variable: wither_skeleton) | each its weapon, read back (wither_skeleton: stone_sword) |  |
| `body/blazeCage15h.itest.ts:304` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/blazeFlee11g.itest.ts:267` | (variable: wither_skeleton) | each its weapon, read back (wither_skeleton: stone_sword) |  |
| `body/blazeFlight.itest.ts:91` | wither_skeleton | stone_sword, read back |  |
| `body/boatSweep16u.itest.ts:278` | zombified_piglin | golden_sword, read back | NoAI |
| `body/body.itest.ts:133` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/body.itest.ts:865` | zombie | none | the common one (no drill means a tool) |
| `body/body.itest.ts:959` | zombie | none | the common one (no drill means a tool) |
| `body/body.itest.ts:1023` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/body.itest.ts:1048` | zombie | none | the common one (no drill means a tool) |
| `body/body.itest.ts:1083` | zombie | none | the common one (no drill means a tool) |
| `body/body.itest.ts:1106` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/body.itest.ts:1228` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/breakOff.itest.ts:151` | wither_skeleton | stone_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/bridgeTip12t.itest.ts:342` | wither_skeleton | stone_sword, read back | NoAI |
| `body/bruteFlight14g.itest.ts:232` | piglin_brute | golden_axe, read back |  |
| `body/cageEnd18k.itest.ts:332` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/caveDigIn19c.itest.ts:211` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/caveFight6x.itest.ts:122` | skeleton | bow, read back |  |
| `body/caveFight6x.itest.ts:125` | zombie | none | the common one (no drill means a tool) |
| `body/caveFight6x.itest.ts:222` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/caveFight6x.itest.ts:350` | zombie | none | the common one (no drill means a tool) |
| `body/caveFight6x.itest.ts:374` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/caveFlight17e.itest.ts:236` | (variable: zombie) | as summoned (no kind of the list) |  |
| `body/caveGear9d.itest.ts:287` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/caveShooters20a3.itest.ts:245` | (variable: skeleton, stray, bogged, zombie) | each its weapon, read back (skeleton: bow, stray: bow, bogged: bow) |  |
| `body/caveStair10d.itest.ts:201` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/caves.itest.ts:298` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/chickens.itest.ts:128` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/chickens.itest.ts:246` | skeleton | bow, read back | no NBT: the spawn's own |
| `body/cliff.itest.ts:178` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/combat.itest.ts:54` | husk | none | the common one (no drill means a tool); NoAI |
| `body/combat.itest.ts:68` | husk | none | the common one (no drill means a tool); NoAI |
| `body/combat.itest.ts:94` | husk | none | the common one (no drill means a tool); NoAI |
| `body/combat.itest.ts:100` | zombified_piglin | golden_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/combat.itest.ts:133` | husk | none | the common one (no drill means a tool); NoAI |
| `body/combat.itest.ts:137` | zombified_piglin | golden_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/combat.itest.ts:172` | husk | none | the common one (no drill means a tool); NoAI |
| `body/combat.itest.ts:188` | husk | none | the common one (no drill means a tool); NoAI |
| `body/combat.itest.ts:224` | husk | none | the common one (no drill means a tool); NoAI |
| `body/combat.itest.ts:242` | husk | none | the common one (no drill means a tool); NoAI |
| `body/combat.itest.ts:442` | husk | none | the common one (no drill means a tool); NoAI |
| `body/cook.itest.ts:186` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/cookWhile.itest.ts:195` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/coverBack11i.itest.ts:261` | skeleton | bow, read back | NoAI |
| `body/creeperEdge8m.itest.ts:227` | zombie | none | the common one (no drill means a tool) |
| `body/creepers7l.itest.ts:139` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/cutFlee9u.itest.ts:175` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/deaths6w.itest.ts:144` | zombie | none | the common one (no drill means a tool) |
| `body/deaths6w.itest.ts:194` | zombie | none | the common one (no drill means a tool) |
| `body/deaths6w.itest.ts:215` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/desertNight9l.itest.ts:116` | (variable: skeleton, parched, zombie, husk) | each its weapon, read back (skeleton: bow, parched: bow) |  |
| `body/dragonReach.itest.ts:60` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/dragonWait11b.itest.ts:126` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/drownBank10q.itest.ts:247` | drowned | air (item replace) | a bare drowned, the common one |
| `body/drownStuck8f.itest.ts:316` | drowned | air (item replace) | a bare drowned, the common one |
| `body/drownStuck8f.itest.ts:342` | drowned | air (item replace) | a bare drowned, the common one |
| `body/drowned.itest.ts:77` | drowned | trident or none by the case (item replace; the trident by proveHands) |  |
| `body/dungeonChest10d.itest.ts:142` | (variable: drowned, zombie) | as summoned (no kind of the list) |  |
| `body/earlyGear7f.itest.ts:304` | skeleton | bow, read back |  |
| `body/edgeFight7b.itest.ts:266` | skeleton | bow, read back |  |
| `body/edgeFight7b.itest.ts:293` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/endermanAlways16r.itest.ts:496` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/endermen.itest.ts:363` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/endermen.itest.ts:389` | zombie | none | the common one (no drill means a tool) |
| `body/endermen.itest.ts:477` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/farBlaze20c.itest.ts:344` | wither_skeleton | stone_sword, read back | **bare on main**: re-measured, section 4 |
| `body/farBlaze20c.itest.ts:345` | skeleton | bow, read back | **bare on main**: re-measured, section 4 |
| `body/flightHang9m.itest.ts:176` | (variable: zombie) | as summoned (no kind of the list) |  |
| `body/flightWay20a.itest.ts:243` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/flightWay20a2.itest.ts:261` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/fortress14l.itest.ts:313` | (variable: wither_skeleton) | each its weapon, read back (wither_skeleton: stone_sword) |  |
| `body/fortressWay.itest.ts:186` | wither_skeleton | stone_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/gatherFood.itest.ts:90` | (variable: skeleton, stray, bogged, drowned, zombie, husk, zombie_villager) | each its weapon, read back (skeleton: bow, stray: bow, bogged: bow) |  |
| `body/heal17d.itest.ts:193` | (variable: zombie) | as summoned (no kind of the list) |  |
| `body/heal17d.itest.ts:298` | zombie | none | the common one (no drill means a tool) |
| `body/heal17d.itest.ts:405` | zombie | none | the common one (no drill means a tool) |
| `body/heal9b.itest.ts:265` | zombie | none | the common one (no drill means a tool) |
| `body/hoglinRim11d.itest.ts:181` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/ice17b2.itest.ts:230` | zombie | none | the common one (no drill means a tool) |
| `body/iceSheet10s.itest.ts:400` | drowned | none | a bare drowned, the common one; NoAI |
| `body/ironSword16i.itest.ts:436` | (variable: zombie) | as summoned (no kind of the list) |  |
| `body/jumps10c.itest.ts:323` | skeleton | bow, read back |  |
| `body/jumps10c.itest.ts:338` | (variable: skeleton, wither_skeleton, zombie) | each its weapon, read back (skeleton: bow, wither_skeleton: stone_sword) | NoAI; armed now (bows1: bare on purpose) |
| `body/kinCave12r.itest.ts:137` | (variable: zombie, zombie_villager) | as summoned (no kind of the list) |  |
| `body/knockEdge10v.itest.ts:277` | skeleton | bow, read back |  |
| `body/knockEdge10v.itest.ts:297` | zombie | none | the common one (no drill means a tool) |
| `body/knockEdge10v.itest.ts:317` | skeleton | bow, read back |  |
| `body/lavaBurn17j.itest.ts:335` | zombie | none | the common one (no drill means a tool) |
| `body/lavaBurn17j.itest.ts:338` | skeleton | bow, read back |  |
| `body/letGo13p.itest.ts:412` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/loneKit16t.itest.ts:275` | (variable: wither_skeleton) | each its weapon, read back (wither_skeleton: stone_sword) |  |
| `body/lookAudit8b.itest.ts:164` | (variable: zombie) | as summoned (no kind of the list) | NoAI |
| `body/meleeRule.itest.ts:148` | wither_skeleton | stone_sword, read back |  |
| `body/meleeRule.itest.ts:252` | wither_skeleton | stone_sword, read back |  |
| `body/motion10n.itest.ts:173` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/motion10n.itest.ts:195` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/nether.itest.ts:294` | piglin | crossbow, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/nether.itest.ts:377` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/nether.itest.ts:393` | zombified_piglin | golden_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/nether.itest.ts:441` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/nether.itest.ts:460` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/netherGold15a.itest.ts:164` | (variable: piglin) | each its weapon, read back (piglin: crossbow) | NoAI |
| `body/night.itest.ts:89` | zombie | none | the common one (no drill means a tool) |
| `body/night.itest.ts:144` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/night.itest.ts:223` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/outpost17a.itest.ts:285` | (variable: skeleton, pillager, zombie) | each its weapon, read back (skeleton: bow, pillager: crossbow) | NoAI |
| `body/outpost7q.itest.ts:117` | (variable: skeleton, pillager, zombie) | each its weapon, read back (skeleton: bow, pillager: crossbow) |  |
| `body/parched17c.itest.ts:225` | parched | bow, read back |  |
| `body/passageFight16o.itest.ts:161` | zombie | none | the common one (no drill means a tool) |
| `body/perception.itest.ts:54` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/perception.itest.ts:128` | (variable: zombie) | as summoned (no kind of the list) | NoAI |
| `body/piglinPair12r.itest.ts:165` | (variable: wither_skeleton, piglin) | each its weapon, read back (wither_skeleton: stone_sword, piglin: crossbow) |  |
| `body/pillagerDune13w.itest.ts:154` | pillager | crossbow, read back |  |
| `body/pillarUp7h.itest.ts:76` | (variable: zombie, husk) | as summoned (no kind of the list) |  |
| `body/reflexSight12m.itest.ts:98` | (variable: zombie) | as summoned (no kind of the list) | NoAI |
| `body/respawnFlight.itest.ts:78` | zombie | none | the common one (no drill means a tool) |
| `body/respawnFlight.itest.ts:80` | skeleton | bow, read back |  |
| `body/respawnNight.itest.ts:118` | skeleton | bow, read back | no NBT: the spawn's own |
| `body/rimPush10z.itest.ts:318` | zombie | none | the common one (no drill means a tool) |
| `body/rimPush10z.itest.ts:393` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/rodsEnd18m.itest.ts:293` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/room8j.itest.ts:146` | (variable: skeleton, stray, drowned, zombie, husk) | each its weapon, read back (skeleton: bow, stray: bow) |  |
| `body/sealAll7j.itest.ts:144` | (variable: skeleton, bogged) | each its weapon, read back (skeleton: bow, bogged: bow) |  |
| `body/sealBehind7c.itest.ts:149` | skeleton | bow, read back |  |
| `body/sealBehind7c.itest.ts:153` | zombie | none | the common one (no drill means a tool) |
| `body/shoreDrowned13a.itest.ts:139` | (variable: drowned) | as summoned (no kind of the list) |  |
| `body/shoreFall13r.itest.ts:217` | piglin | crossbow, read back |  |
| `body/shoreFall13r.itest.ts:225` | zombified_piglin | golden_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/shoreFall13r.itest.ts:232` | (variable: piglin) | each its weapon, read back (piglin: crossbow) |  |
| `body/shutInStand15m.itest.ts:156` | (variable: zombie) | as summoned (no kind of the list) |  |
| `body/skeletonNight8v.itest.ts:193` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/skeletonNoWay18d.itest.ts:375` | skeleton | bow, read back |  |
| `body/skeletonReach9z.itest.ts:373` | skeleton | bow, read back | NoAI |
| `body/skeletons8v.itest.ts:250` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/smeltBack7x.itest.ts:252` | skeleton | bow, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/snow17b.itest.ts:372` | zombie | none | the common one (no drill means a tool) |
| `body/spawnHand.itest.ts:44` | (variable: skeleton, wither_skeleton, piglin) | none, on purpose | BARE_ON_PURPOSE: the helper's own bare arms and proof |
| `body/spawnHand.itest.ts:181` | (variable: skeleton, wither_skeleton, piglin) | none, on purpose | BARE_ON_PURPOSE: the helper's own bare arms and proof |
| `body/spawnHand.itest.ts:199` | (variable: skeleton, wither_skeleton, piglin) | each its weapon, read back (skeleton: bow, wither_skeleton: stone_sword, piglin: crossbow) |  |
| `body/spawnHand.itest.ts:208` | piglin | golden_sword, read back | named by the drill |
| `body/spawnHand.itest.ts:212` | drowned | trident (item replace, proveHands) |  |
| `body/sprintPacket16c.itest.ts:292` | zombie | none | the common one (no drill means a tool) |
| `body/stairFight.itest.ts:193` | zombie | none | the common one (no drill means a tool) |
| `body/stairFight.itest.ts:375` | zombie | none | the common one (no drill means a tool) |
| `body/stripResume9p.itest.ts:182` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/stuckFlee7s.itest.ts:199` | (variable: zombie) | as summoned (no kind of the list) |  |
| `body/stuckWeb8y.itest.ts:198` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/survival.itest.ts:112` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/survival.itest.ts:129` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/survival.itest.ts:150` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/survival.itest.ts:163` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/survival.itest.ts:230` | wither_skeleton | stone_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/survival.itest.ts:258` | wither_skeleton | stone_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/survival.itest.ts:271` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/survival.itest.ts:286` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/survival.itest.ts:306` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/survival.itest.ts:378` | skeleton | bow, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/survival.itest.ts:396` | skeleton | bow, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/survival.itest.ts:446` | wither_skeleton | stone_sword, read back |  |
| `body/survival.itest.ts:468` | wither_skeleton | stone_sword, read back |  |
| `body/sweep18l.itest.ts:136` | zombified_piglin | golden_sword, read back | NoAI; armed now (bows1: bare on purpose) |
| `body/sweep18l.itest.ts:381` | (variable: zombified_piglin) | each its weapon, read back (zombified_piglin: golden_sword) |  |
| `body/swimRiver13f.itest.ts:294` | drowned | air (item replace) | a bare drowned, the common one |
| `body/tableFetch19g2.itest.ts:206` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/tableFetch19g3.itest.ts:232` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/tableKit19g4.itest.ts:248` | zombie | none | the common one (no drill means a tool); NoAI |
| `body/trade.itest.ts:127` | husk | none | the common one (no drill means a tool); NoAI |
| `body/trade.itest.ts:159` | husk | none | the common one (no drill means a tool); NoAI |
| `body/tridentDodge19a.itest.ts:153` | drowned | trident, read back |  |
| `body/tridentFight19a.itest.ts:177` | drowned | trident, read back |  |
| `body/tridentFlight14n.itest.ts:167` | (variable: drowned, zombie) | as summoned (no kind of the list) |  |
| `body/upgrade7a.itest.ts:228` | skeleton | bow, read back | no NBT: the spawn's own |
| `body/upgrade7a.itest.ts:229` | skeleton | bow, read back | no NBT: the spawn's own |
| `body/useSlowWither15l.itest.ts:312` | (variable: wither_skeleton) | each its weapon, read back (wither_skeleton: stone_sword) |  |
| `body/wallGap18k.itest.ts:271` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/wallHold11m.itest.ts:264` | wither_skeleton | stone_sword, read back |  |
| `body/wallHold8n.itest.ts:162` | skeleton | bow, read back |  |
| `body/wallHold8n.itest.ts:435` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/wallKit12n.itest.ts:252` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/wallRoof13n.itest.ts:148` | skeleton | bow, read back |  |
| `body/walls7d.itest.ts:81` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/water6i.itest.ts:319` | drowned | trident (item replace, proveHands) |  |
| `body/waterExit7m.itest.ts:157` | drowned | air (item replace) | a bare drowned, the common one |
| `body/wayFood13y.itest.ts:135` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/wayFood14i.itest.ts:146` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/weak17c2.itest.ts:165` | (variable: skeleton, parched, zombie) | each its weapon, read back (skeleton: bow, parched: bow) |  |
| `body/weak18e.itest.ts:181` | (variable: skeleton, parched, zombie) | each its weapon, read back (skeleton: bow, parched: bow) |  |
| `body/webSpawner20e.itest.ts:241` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/witch10r.itest.ts:150` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `body/witch8i.itest.ts:141` | (variable: zombie) | as summoned (no kind of the list) |  |
| `body/witch9e.itest.ts:195` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/witherArms14j.itest.ts:353` | wither_skeleton | stone_sword, read back |  |
| `body/witherBridge13u.itest.ts:352` | wither_skeleton | stone_sword, read back |  |
| `body/witherBridge13u.itest.ts:545` | skeleton | bow, read back |  |
| `body/witherCorridor12x.itest.ts:290` | wither_skeleton | stone_sword, read back |  |
| `body/witherFlight14o.itest.ts:306` | wither_skeleton | stone_sword, read back |  |
| `body/witherFlight14o.itest.ts:441` | skeleton | bow, read back |  |
| `body/witherPair10p.itest.ts:277` | wither_skeleton | stone_sword, read back |  |
| `body/witherPair15f2.itest.ts:302` | (variable: wither_skeleton) | each its weapon, read back (wither_skeleton: stone_sword) |  |
| `body/witherRail14q.itest.ts:256` | wither_skeleton | stone_sword, read back |  |
| `body/witherThree14u.itest.ts:342` | wither_skeleton | stone_sword, read back |  |
| `body/zombieCrowd7z.itest.ts:214` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `body/zombieDungeon8p.itest.ts:206` | (variable: zombie, husk) | as summoned (no kind of the list) |  |
| `body/zombieWave10m.itest.ts:199` | (variable: skeleton, zombie) | each its weapon, read back (skeleton: bow) |  |
| `build/buildMoves.itest.ts:207` | zombie | none | the common one (no drill means a tool) |
| `build/buildMoves.itest.ts:269` | skeleton | bow, read back |  |
| `eval/arena.itest.ts:143` | wither_skeleton | stone_sword, read back |  |
| `eval/arena/run.ts:155` | (variable: no armed kind) | as summoned (no kind of the list) |  |
| `eval/arena/water.ts:352` | drowned | none | a bare drowned, the common one |

## 4. Re-measured: `farBlaze20c.itest.ts`, the wither cases, bare against armed

The one live drill that changes now. 20c (z20f-s7's death, "shot by Skeleton" under the Wither on a fortress bridge) measured
its `wither` and `witherfar` cases with a wither skeleton without its stone sword and a skeleton without its bow: the fix
(`loneSkeletonKnobs.atHand` and the lone stand, `fight_close` against the wither skeleton) against the line's group flight.
20c's numbers: line 3 deaths in 16, fix 0 in 16; its "first reading" (`atHand` off) failed because "the skeleton walked in to
1.2 to 3.4 within 2.5 s", which is what a bowless skeleton does.

Server 4, `BLAZE20C=wither,witherfar`, the saturation drained (the default), 4 reps an arm and case, bare (`SPAWN_HAND=off`,
the drill as 20c measured it) against armed (the stone sword and the bow given and read back). Logs
`logs/farBlaze20c-{fix,line}.{bare,armed}.log`, tallies by `parse20c.py` and `sum20c.py`. "Skeleton blows" are hurts by the
skeleton itself (a bowless one strikes); "arrows" are hurts by its arrows.

| `wither` (the wither skeleton 2.1 off) | line, bare | line, armed | fix, bare | fix, armed |
| --- | --- | --- | --- | --- |
| died | 0 of 4 | 0 of 4 | 0 of 4 | 0 of 4 |
| lowest | 8.4, 8.5, 7.3, 8.5 (mean 8.2) | 9.5, 9.5, 9.5, 7.6 (mean 9.0) | 4.6, 4.4, 6.2, 6.2 (mean 5.4) | 7.1, 6.8, 8.1, 7.1 (mean 7.3) |
| lost | 8.9, 4, 10.3, 4 | 4, 4, 4, 9.9 | 8.1, 8.1, 6.3, 6.3 | 4.4, 9.3, 6.4, 9.1 |
| the wither skeleton killed | 4 of 4 (after the flight) | 1 of 4 | 4 of 4 (the stand) | 4 of 4 (the stand, its swings on the shield) |
| its blows that hurt (shield up) | 1 (1) | 1 (0) | 0 | 0 |
| skeleton blows / arrows | 0 / 0 | 0 / 0 | 5 / 0 | 0 / 5 |

| `witherfar` (the wither skeleton 5.5 off) | line, bare | line, armed | fix, bare | fix, armed |
| --- | --- | --- | --- | --- |
| died | **2 of 4** (the other two at 0.1) | 0 of 4 | 0 of 4 | 0 of 4 |
| lowest | 0, 0.1, 0, 0.1 | 8.5, 8.5, 9.5, 9.5 (mean 9.0) | 6.7, 6.3, 8.5, 3.9 (mean 6.4) | 8.5, 8.5, 8.5, 8.5 |
| lost | 12.5, 14.3, 12.5, 14.3 | 4, 4, 4, 4 | 4.8, 7.1, 3, 8.6 | 4, 4, 5.9, 4 |
| the wither skeleton killed | 2 of 4 | 0 of 4 | 4 of 4 (the stand, 3.4 to 5.2 s) | 1 of 4 (`defend`, at 16 s) |
| its blows that hurt (shield up) | 10 (1) | 0 | 1 (1) | 1 (1) |
| skeleton blows / arrows | 9 / 0 | 0 / 0 | 5 / 0 | 0 / 0 |
| the stand "went off; it went out of reach after 0 hits" | - | - | 0 of 4 | 4 of 4 |

20c's "first reading" (the fix with `loneSkeletonKnobs.atHand` off, `BLAZE20C_ARMS=first`), 3 reps an arm and case, to see
whether `atHand` is still what keeps the stand alive with an armed skeleton:

| `first` | `wither`, bare | `wither`, armed | `witherfar`, bare | `witherfar`, armed |
| --- | --- | --- | --- | --- |
| died | 1 of 3 | 0 of 3 | 1 of 3 | 0 of 3 |
| lowest | 0, 5.3, 7.3 | 4.2, 7.6, 5.2 | 5.9, 0, 6.7 | 8.5, 8.5, 8.5 |
| the wither skeleton killed | 1 of 3 | 3 of 3 | 0 of 3 | 0 of 3 (the stand "went off" in 3) |
| its blows that hurt (shield up) | 3 (1) | 2 (0) | 6 (0) | 0 |
| skeleton blows / arrows | 11 / 0 | 0 / 4 | 5 / 0 | 0 / 0 |

Bare, the first reading dies as 20c measured it (here 2 of 6, 20c 2 of 10), the bowless skeleton walking in and striking
(16 blows); armed, it does not die (0 of 6), and in `wither` its lowest (mean 5.7) is under the fix's (7.3).

**What the armed mobs do.** With the bow the skeleton keeps its distance and shoots; the wither skeleton walks from between it
and the bot toward the bot, into the skeleton's line of fire. A probe (a scratch copy of the drill, not committed: the
positions every 0.5 s and every hurt of a mob, `mkprobe.py`, `logs/probe-witherfar.{bare,armed}.log`, 2 reps an arm, fix,
`witherfar`):

- armed, both reps: at 1.4 to 1.7 s "MOBHURT wither_skeleton by skeleton via arrow", at 3.3 to 4.1 s "MOBHURT skeleton by
  wither_skeleton": the arrow turned the wither skeleton on the skeleton (vanilla's retaliation), it walked off north after it
  to 13 and 27 blocks from the bot, the stand ended "went off" at 6.3 and 6.5 s. In one rep the wither skeleton came back after
  the skeleton was dead and the stand killed it (13.4 s).
- bare, both reps: no arrow, no mob hurt by a mob; the wither skeleton came straight to the bot and the stand killed it at 4.2
  and 4.5 s; the bowless skeleton walked up to the bot (to 0.3 at 3.2 s in one rep, the bot standing) and struck.

So the four arms split so: bare, the line's flight is chased by two mobs that strike (the witherfar line's 2 deaths, 10 wither
blows and 9 skeleton blows in 4 reps); armed, the two mobs mostly fight each other, the line's flight costs only the Wither's
ticks (lost 4 in 7 of 8), and the fix's stand meets the skeleton's arrows (5 in the `wither` reps) or finds no one to fight
(`witherfar`).

**The finding (the brief's main question).** 20c's fix of the wither cases held, and still holds, with real mobs: 0 deaths in
8 armed. But the difference it was merged on, the line's deaths (20c: 3 in 16; here 2 of 8 and two more at 0.1), exists only
with the bare mobs: armed, the line dies in 0 of 8 and keeps a higher lowest than the fix (`wither` 9.0 against 7.3 on
average; `witherfar` 9.0 against 8.5). `loneSkeletonKnobs.atHand` was made for a skeleton that walks in (20c's "first
reading"), which only a bowless skeleton does. Nothing in the body is changed here.

The armed drill does not reproduce z20f-s7 either. In the run (trace `z20f-s7`, 195.26 to 195.57 min) the mobs stood as the
drill puts them (the skeleton at -325.7, 954.9; the wither skeleton at -325.2, 958.4; the bot at -325.5, 962.8), the
skeleton's arrows hit the bot twice (195.281 and 195.482 min), and the wither skeleton struck three times, twice in the flight
(195.304 in the `defend` before it, 195.351 and 195.433 min): it followed the bot, no infighting. In the armed drill the fix's stand found the wither skeleton gone in 6 of 6
`witherfar` reps (the probe saw the skeleton's arrow and the fight in both of its reps), and in the line's flight the wither
skeleton struck in 1 of 8 reps (the probe did not watch the line). The bare drill reproduced the death, but by
blows of a bowless skeleton (the run's skeleton shot). Question 1 below.

## 5. The NoAI drills, armed, run once

Each test with one of the 16 NoAI mobs armed now ran once on server 4 with the hands given and read back (`logs/noai-*.armed.log`;
the jobs `q4b.txt`). No `BOWS2 HAND UNPROVEN` line in any log of the round, and no hand read back wrong.

| File | Test | Armed |
| --- | --- | --- |
| `survival.itest.ts` | the four NoAI tests: "a shooter in sight and a melee mob at arm's length", "a wither skeleton fights with a sword", "a skeleton within reach at low health", "shot at low health by a skeleton 10 blocks off" | 4 of 4 pass |
| `blazeCage.itest.ts` | "5y, defect 1: the near spawner ..." (the zombified piglin that holds a wall's cell) | pass |
| `breakOff.itest.ts` | "a blaze 3.4 off ... and a wither skeleton 2 off behind a wall" | pass |
| `combat.itest.ts` | "no arrow flies while a neutral zombified piglin stands in the line of fire", "a neutral mob that walks into the line at every draw" | 2 of 2 pass |
| `fortressWay.itest.ts` | "a wither skeleton at hand by the walkway" | pass |
| `nether.itest.ts` | "wears the best piece for every slot ..." (the crossbow piglin), "a zombified piglin next to an armed bot is left alone" | 2 of 2 pass |
| `smeltBack7x.itest.ts` | "a danger that stays: 3 skeletons by the furnace" (`SMELTBACK7X=stays`) | pass |
| `jumps10c.itest.ts` | `landwither` (the statue) | pass |
| `sweep18l.itest.ts` | "18l rule" (`SWEEP18L=rule`) | pass |
| `blaze.itest.ts` | "unarmed, zombies coming from the east, a wither skeleton beside the way back" (5j) | fails, bare (2 runs) and armed (3) alike, the same way each time (open point 4) |

## 6. Checks

- `npx tsc --noEmit`: clean.
- Unit: `spawnHand.test.ts` (11 tests: bows1's three with the piglin's crossbow and the helmet case's main hand; parsing,
  `armSummon`, `handToProve`, `testCount`; `summonArmed` against a scripted server: the exact two commands, a throw for a bare
  mob and for one with another weapon, the unproven cases; `proveHands`) and `spawnHandGuard.test.ts` (2 tests): 13 of 13 pass.
  The guard on main's tree: 137 findings (section 2).
- Server, `spawnHand.itest.ts` on server 4: "bows2 proof" and bows1's "hands" pass (twice).
- Server, the NoAI drills armed, once each (section 5): all pass but `blaze.itest`'s 5j way back, which fails bare as armed (the bare arm sends main's command; open
  point 4); `farBlaze20c` bare against armed (section 4).
- Server, a smoke run of the converted runners: `src/eval/arena.itest.ts` "the reset gives the same ground ..." and "a wave spawns ... each kind armed as the game
  arms it" (the arena's runner, its summons without NBT read back), 2 of 2 pass; the `inDim` and `nether` runners ran in the
  drills of sections 4 and 5.
- The whole unit suite (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, once, before the last commit): 4,098 of 4,100 pass, 2 skipped, 0 failed, in 37.0 min (the host loaded); main `346432df` had 4,088 of
  4,090 (the coordinator's count), the 10 more are this round's (`spawnHand.test.ts` 3 to 11, `spawnHandGuard.test.ts` 2); the known
  flakes passed in it. `npx tsc --noEmit` clean after it.
- No eval run, no model call: no model-facing text changed, no file of the body or the brain.

## 7. Open points and questions for the owner

Questions for the owner:

1. **20c's wither cases with real mobs (section 4).** 20c's fix holds armed (0 deaths in 8), but the line's deaths that showed
   it was needed (here 2 of 8 and two more at 0.1; 20c 3 in 16) come only with the bare mobs. Armed, the skeleton's arrows hit
   the wither skeleton, the two fight each other, and the line's flight lives (0 of 8, lowest 9.0 on average). In the run
   z20f-s7 the same armed mobs did not fight each other: the wither skeleton followed the flight and the skeleton's arrows hit
   the bot. So neither arm of the drill reproduces the run. Should a follow-up round rebuild the drill so that armed mobs do
   what the run's did (for example the skeleton on the bot's flank rather than behind the wither skeleton, or summoned once the
   wither skeleton is at hand), and measure 20c's line and fix again on it? Recommendation: yes; keep 20c's knobs on until then
   (armed, no death, the stand's lowest 7.3 against the flight's 9.0 in `wither`, and `atHand` still lifts the stand's lowest
   from 5.7 to 7.3).
2. **Piglins with a golden sword.** As question 89 says, the drills that mean a golden sword name it and keep it:
   `blaze.itest`'s 5j piglins, `piglinPair12r` (its cases are piglins with golden swords), `netherGold15a` (a piglin with a
   golden spear, one with a crossbow). Every other drill piglin now holds a crossbow. Should any of the sword drills get a
   crossbow arm too? Recommendation: no; they are measures of melee piglins.
3. **Drowned and zombies stay out of the list.** A drowned is summoned bare unless a drill means a thrower (then its trident is
   given and read back); a zombie or husk never gets a tool. Keep it so? Recommendation: yes; the dice give a trident or a tool
   rarely, and a drill that means one names it (the guard then makes it go through `summonArmed`).

Open points:

1. **Merges after this one.** The guard fails for any new summon of a listed kind that does not go through `summonArmed`. The
   rounds that run beside this one (14k2's wither climbs in `survival.itest.ts`, 10m2, red1, 20a4, 20e4, 19d5) may bring such
   summons; at their merge they need `summonArmed` (or a `BARE_ON_PURPOSE` entry with the reason), and
   `spawnHandGuard.test.ts` shows each one by file and line.
2. **`caveShooters20a3`'s bowless arm** (20a4's drill): `CAVE20A3_BOWS=off` alone no longer gives bowless skeletons; it needs
   `SPAWN_HAND=off` too (its doc comment says so). For 20a4 to know.
3. **A hand not found is printed, not thrown.** When no mob of the kind is within 2 of the summon's spot right after it (a
   summon into land not loaded) or the summon's reply has no "Summoned", `summonArmed` prints `BOWS2 HAND UNPROVEN` and the
   drill goes on (its own check of the summon decides). No such line came in any run of this round.
4. **`blaze.itest.ts`'s 5j "a wither skeleton beside the way back" fails** on server 4 in all five runs, bare (2) and
   armed (3), the same way: "came within 1.0 of the wither skeleton", the flight "went 0 blocks back the way it came". The bare
   arm sends main's command, so the failure is not this round's; 20c's record saw it fail on its line and fix on server 7. Not
   looked into here.
5. Each NoAI drill ran once armed (section 5); their measures, where they have any, were not repeated: the hand of a NoAI mob
   plays no part on the server, and the body reads only `shieldKind` from a hand.

## The coordinator's review

The review ran on `main`'s code with 19h4, 20d3, 19g6 and 20f4 merged (the review tree `ff65d0e3`, equal to `main` outside
`docs/`) with 19d5, red1 and this branch stacked (`--no-ff`) in a detached review tree. This branch merged without a conflict,
its 119 files over the four rounds merged before it and the two below it.

- `npx tsc --noEmit` clean on the stacked tree; the guard `spawnHandGuard.test.ts` green on it: 502 summons in 280 files read,
  144 of a guarded kind, a kind in a variable or a weapon named (the summons of 19h4, 20d3, 19g6, 20f4, 19d5 and red1 among
  them).
- The unit suite on the stacked tree (`--test-concurrency=1`): 4,139 of 4,141 passed, 2 skipped, none failed (39.1 min, the three rounds together, with the other rounds running beside it).
- On the stacked tree (server 3): `spawnHand.itest.ts` 6 of 6 (the bows2 proof: a bare summon fails the reading back,
  `summonArmed`'s passes, the game's own gear passes, the piglin made explicit, an item replace; bows1's shots and the wither
  approach bare and armed). With its armed summons: red1's `gatherFood.itest.ts` 13 of 13 and `earlyGear7f.itest.ts` 6 of 6,
  19d5's `rimFence11p` `fenced` 2 of 2 alive (server 5 and 3).
- The rounds merged after this one: the guard runs at each merge, and a weapon kind's summon goes through `summonArmed`. In the
  next stack 20a4's `caveShooters20a3.itest.ts` (its helper's `armed()`, the conflict resolved to `summonArmed` with
  `proveHands`) and 14k2's three wither summons (`survival.itest.ts`, `witherClimb14k2.itest.ts`) were converted at the merge.
- Model-facing words: none (tests only).
- The owner's questions are put to him (with recommendations), open when merged; 20c's drill is rebuilt by 20c3.
- Merged.
