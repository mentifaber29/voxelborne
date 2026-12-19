# wolf1: a wolf beside the struck mob spared; a wolf angry at the bot stays hostile while the game says so; wolves fought, not run from (wolf1b)

Round of 2026-12-16, after the local runs of `runs/local-tobycm10` (the line `8c79cd7b`, in the shared checkout). No commit of
anything but this round's files.

## 1. The case and the owner's words

Local run 02 of `runs/local-tobycm10` (seed 3882843686402935676, the setup of the cloud batch tobycm10): "slain by Wolf" after
486 s, 18 model calls, no milestone. Read from the trace and from the run's ServerReplay recording
(`~/.cache/voxelborne/review-tools/replay_hits.cjs`; the recording's time is the trace's minus 0.14 s):

1. A pack of four wolves (#24 to #27) stood about 50 blocks from the spawn from the join on, none of them angry (metadata key 21)
   until 295 s.
2. 295.12 s: `mc.gatherFood` struck pig #41 with a stone sword. In the same tick wolf #25 took `player_attack` from the bot, with
   one swing: the sweep. The client's last positions before the blow: the bot (-658.5, 74, -527.2), the pig (-657.6, 75,
   -530.6), the wolf (-657.8, 74, -528.5). The sweep's reach about the pig (its box widened by 1 across) ends at z -529.15,
   the wolf's box at -528.8: 0.35 outside, so `neutralSwing.ts` let the blow go (no `neutral_swing` record). Both walked toward
   each other at about 0.5 a position update (a wolf's every 3 ticks); at the next update (the pig at -530.3, the wolf at
   -528.6) the boxes overlap: at the server the wolf was in. 18l's margin of 0.5 is for this lag, but only for the Nether's
   piglins (`LAG_READ`).
3. From 295.17 s #25, #26 and #27 carried the anger mark. The defend reflex fought with a stone sword, no armour, no shield:
   #25 dead at 296.7 s, #27 at 299.0 s, the health 20 to 8 by 301 s; then the flight ("health 8/20 with wolf 3.3 blocks away").
4. Wolf #26 hunted the bot for over three minutes and some 80 blocks, through water. Its anger end time in the game was set anew
   every tick until the death at 489.87 s; the bot's last blow at it was at 332 s. The body kept a provoked wolf hostile 30 s
   after the cause (`threats.ts PROVOKED_MS`): at 420 s and 457 s the bite came before any flight; each flight began with a
   bite (four flights in all after the first, 22 to 46 blocks each, the wolf caught up each time).
5. No healing: the hunger bar 16 to 13 (under 18); three raw porkchops carried, none eaten (not this round's).

The owner (2026-12-16, through the coordinating session, translated): "yes, build the round so", and: "a wolf angry at the bot
should simply be killed too where it can be, also without armour, as long as it has a sword."

## 2. What the game does (as the 1.21.11 game behaves)

- A neutral mob's anger: `anger_end_time` (a long, -1 none) and `angry_at` (saved with the world, never synched). It is angry
  while the end is over 0 and later than the level's game time; an anger's end is set as the game time plus its length.
- Each update: with a target, `angry_at` set to it when it differs and the timer started again (20 to 39 s), whoever the
  target is; with none and the time over, the anger ends (-1). A player target that died ends it too.
- The wolf has one synched long (metadata index 21, minecraft-data's `anger_end_time`) and no target among its synched data.
  So the client knows that a wolf hunts, not whom: a wolf after a skeleton or a sheep carries the mark too.
- Read on the summon: `anger_end_time`, else the legacy `AngerTime` (the game time plus it), and `angry_at`.

## 3. The change

Three parts, each with its knob (the line when off):

1. **The sweep** (`neutralSwing.ts`, `sweepKnobs.wolf`): a wolf is read with 18l's margin (`lagRead`), as the Nether's piglins
   are. Every melee blow goes through `shield.ts strike` (`combat.ts attack`, the gathering of food too): on the ground with a
   wolf within the reach and its margin the blow is struck in a jump, where the game sweeps nothing.
2. **The anger** (`wolfAnger.ts`, new; `threats.ts`; `wolfAngerKnobs.keep`): a wolf turns hostile only by a cause of the bot's,
   as before (its bite, or the bot's blow or sweep on it or its pack). From that cause on the body keeps a book of the wolf's
   mark (`AngerBook`: seen, and gone after it was seen), read at each metadata update of the wolf and at each read of
   `isProvoked`. Within the 30 s: hostile, unless the mark went after it was seen. After them: hostile while the mark has stood
   without a gap since the cause. A wolf with the mark and no cause of the bot's stays an animal.
3. **The stand** (`loneFast.ts`, `loneFastKnobs.wolfAnySword`, `standsWith`): at low health a lone wolf hostile to the body is
   stood against with any sword, wooden to netherite, with or without armour and shield (7l's stand: the shield up facing it
   where there is one, then the shield rule). Every other fast striker keeps iron or better. 21b's rule stays in front of it
   (`reflexes.ts lowNoMelee`: up a pillar or into roofed walls where they can be had), and two wolves or more stay the
   flight's (the owner's flee-first).

## 4. Tests and measurements

- `src/body/wolf1.test.ts` (unit): run 02's positions read on the line (struck) and with the fix (spared); the mark as the game
  sends it (a long against the game time, protodef's `[high, low]`, -1); the book; `isProvoked` past 30 s with the mark, the mark
  gone, the mark with no cause; the stand's weapon.
- `src/body/wolf1.itest.ts` (server, each knob off against on): `sweep`, `chase`, `skeleton`, `stand` (the header says how).

(The measurements follow in section 5.)

## 5. Measurements

`npm run test:file -- src/body/wolf1.itest.ts` with `WOLF1=sweep,chase,skeleton`, one rep each arm, on a test server
(2026-12-16; `runs/wolf1/knobs.log`). All 6 passed.

| Case | Line (knob off) | Fix (knob on) |
| --- | --- | --- |
| sweep, 150 s of blows at a pig, a wolf about it | 30 blows with the wolf in the margin, 6 hurt it | 42 such blows, none hurt it (the guard's jump each time) |
| chase, a wolf angry at the bot on a pillar, 70 s | the game's mark all 70 s; the body forgot it at 30.0 s | hostile all 70 s |
| chase, the bot then 60 off | the mark gone 11.5 s later; the body's read "not hostile" then and 1 s after | the mark gone 29.1 s later; the same |
| skeleton, a wolf hunting a skeleton by the bot, 30 s | marked in 12 of 60 looks; never hostile to the body | marked in 33 of 60; never hostile |

The blows a block beyond the margin ("near", 68 and 55) hurt no wolf on either arm.

The first try of the drill angered its wolves with `damage ... by` the bot: in 1.21.11 that angers no wolf (the probe case:
"Applied 0.5 damage", the wolf stood 12 s with no mark; a blow of the bot's own brought it in at once). The drill now summons
them angry (`angry_at`, the anger's end) and tells the body as its own blow does.

## 6. Open points

- No run with a model, no whole run. The drill's floor is open and flat: a pillar in a forest, on a slope or under leaves, and
  the walk off the pillar after, are not measured. Run 02's kit had no shield; with one the stand blocks between blows.
- Two or three wolves at the bot at health 6 are lost about as often whatever is done (two bites kill): the rule fights them.
  Three at the bot: the flight lived through 150 s more often in the few reps measured (section 8). The owner's call
  (2026-12-16, translated): "fight". The rule stays as it is: three wolves at the bot at low health are fought.
- The body knows a mob in its view (`mobKnown.ts`): a pack coming from behind is a lone wolf to it until the others bite or come
  into reach, and the stand begun for one goes on for that one (`loneFast.ts standAgainst`).

- The mark says that a wolf hunts, not whom. A wolf that loses the bot and turns to a skeleton or a sheep with no tick between
  keeps its mark, and the body keeps it hostile until that anger ends too.
- 21b's walls or pillar come before the stand at low health. With food under 18 nothing heals there: what the body does when the
  hold ends with the wolf still outside is not measured beyond the server test.

## 7. wolf1b: one wolf fought at any health, more of them from a pillar

The owner's word after the round's first report (2026-12-16, translated): "with only one wolf the bot should fight it, at low
health too. Only when there are several wolves should the low-health rule take hold, but against wolves it would be better to
build up: wolves are rather fast, there would probably not be much time to wall in, and since wolves go through a gap of one block
they would probably always get in to the agent; simply building up 2 blocks and fighting from above is probably better in that
case. Against 2 wolves it could probably still fight. Test with different numbers, health and swords what is best, and what helps
best against the flight."

The change (`src/body/wolfPack.ts`, new; `reflexes.ts wolvesLowNow`; `pillarUp.ts pillarProof`):

- In the low-health branch, before 21b's walls or pillar, 7l's stands and the flight: where every mob within 10 that can hurt
  the bot (and every shooter seeing it within 16) is an angry wolf, `wolfAnswer`: up to `fightUpTo` wolves (1) fought where the
  bot stands with any sword (`standAgainst`, the nearest first); more of them up a pillar 2 over their floor, fought from its
  top (`lowPillar`, `pillarOutOfReach`: the sword at their heads in reach, a meal while hurt), never the walls. No pillar can go
  up: the sword's fight; no sword: the pillar alone. The pillar only while none of them is on the bot yet
  (`wolfPackKnobs.climbBeyond`, 2.75, section 8) and no ceiling is to be dug; with them at the bot, the sword's fight.
  `wolfPackKnobs.on` false: the line.
- A wolf is of the kinds a pillar keeps off (`pillarProof`, `pillarKnobs.wolf`): every user of the list (the pillar's plan and
  hold, 14p's perch, 7h's closed place, the bare night's pillar) takes it so.

Measured with the server test's `matrix` (section 8).

## 8. The matrix

`wolf1.itest.ts`, the case `matrix`, on three test servers at once (2026-12-16, 90 minutes; `runs/wolf1/*.jsonl`, one line a
trial). An open floor of grass 121 by 121 with barrier walls, run 02's kit at 301 s (42 blocks, 3 raw porkchops, no armour)
with the sword named, food 16, easy; the wolves summoned angry at the bot (the summon's `angry_at` and anger end: the `damage ...
by` command angers no wolf in 1.21.11, the probe case) 4 off, the body told as by its own blow (`threats.ts provoke`); the
reflexes on until every wolf is dead (by the server's count), the bot is dead, or 150 s. Ways: `line` (wolf1 before wolf1b:
21b's walls or pillar, the flight; wolf1's anger and sweep kept), `stand` (wolf1's lone stand with any sword, after 21b),
`fight` (every wolf fought where the bot stands), `pillar` (up a pillar from any count), `two` (up to two fought).

Won / dead / still at it at 150 s, by health at the start (three swords times two reps each, 6 trials a cell; `fight` for two
wolves with `two` added: 12):

| Wolves | Health | line | stand | fight | pillar |
| --- | --- | --- | --- | --- | --- |
| 1 | 6 | 4 / 0 / 2 | 1 / 0 / 5 | 6 / 0 / 0 | 6 / 0 / 0 |
| 1 | 10, 20 | 12 / 0 / 0 | 12 / 0 / 0 | 12 / 0 / 0 | 12 / 0 / 0 |
| 2 | 6 | 0 / 1 / 5 | | 4 / 8 / 0 | 3 / 3 / 0 |
| 2 | 10 | 2 / 0 / 4 | | 12 / 0 / 0 | 6 / 0 / 0 |
| 2 | 20 | 6 / 0 / 0 | | 12 / 0 / 0 | 6 / 0 / 0 |
| 3 | 6 | 0 / 1 / 5 | | 0 / 6 / 0 | 6 / 0 / 0 |
| 3 | 10 | 0 / 0 / 6 | | 3 / 3 / 0 | 6 / 0 / 0 |
| 3 | 20 | 3 / 0 / 3 | | 6 / 0 / 0 | 6 / 0 / 0 |

- One wolf at health 10 and 20 is no low health (8): `defend` kills it in about 2 s on every way. At 6 the fight wins in 2.5 s
  (2 bites in 6 trials), the pillar in 7 s with none; the line's walls (`break_off`) held the bot in them for 150 s with the wolf
  outside, the flight was caught and the bot fought at last (lowest 3).
- Two wolves at health 10: both win every time, the fight down to 3.5 on average (2.2 bites), the pillar to 7.5 (0.8). At 6 the
  fight loses two in three. The pillar's three deaths at 6 were each begun with a wolf 2.5 to 3.3 off (a heal_up begun before
  the wolves were known took the time); every one begun 4.1 off won with no bite.
- Three wolves: the pillar 18 of 18, none bitten at 6. The fight loses all at 6. At health 20 every way defends first and
  answers at 12; there too the line's flight ended 3 of 6 still running.
- The sword's kind made no difference anywhere: a wolf has 8 health and every sword kills it in two blows.
- The flight (the line) ended 2 of 24 trials of two or three wolves at health 6 and 10 with the wolves dead (2 wolves at 10);
  it kept the bot alive at 1 to 7 health in 20 of them, the wolves still at it at 150 s, and 2 died.

The wolves at the bot already (`WOLF1_GO=2`: the reflexes begun once a wolf is 2 off, as after their first bites), two wolves,
stone and iron swords, three reps (6 a cell):

| Health | line | fight | pillar |
| --- | --- | --- | --- |
| 6 | 1 / 3 / 2 | 2 / 4 / 0 | 0 / 6 / 0 |
| 10 | 1 / 1 / 4 | 6 / 0 / 0 | 0 / 6 / 0 |

Each climb was bitten off its column (2 to 4 bites in 3 to 7 s). Hence a gate: no pillar from wolves at the bot.

Where the gate lies: each trial's first climb in the matrix (one, two and three wolves, every way that climbed), by the health
and the nearest wolf's distance as it began, and whether the bot was alive at the trial's end:

| Health as the climb began | Nearest wolf off | Climbs | Alive after |
| --- | --- | --- | --- |
| 7 or less | under 2.75 | 9 | 0 |
| 7 or less | 2.75 to 3.9 | 12 | 11 |
| 7 or less | 4 and more | 6 | 6 |
| 8 or more | under 2.75 | 14 | 9 |
| 8 or more | 2.75 and more | 9 | 9 |

Under 2.75 the fight did better at either health (two wolves at the bot: 2 of 6 won at 6, 6 of 6 at 10).

21b's own gate (beyond 4, `healFirst.ts pillarBegins`) was tried first: the wolves come in fast, and most answers began 2.8 to
3.5 off, so the gate made them fights. Two and three wolves 4 off, health 6 and 10, a stone sword, 3 reps: 7 of 12 won, 5 dead
(the pillar from any distance won 12 of 12 of the same cells with three wolves). The gate is 2.75 (`climbBeyond`).

The matrix above ran with the bot turned away from the wolves at the start (the teleport's yaw): the body knows a mob in its view
(`mobKnown.ts`), so it knew each wolf by its bite or its reach only. That made a heal_up begin first in most trials, and some
answers read "a lone wolf" with three about. In run 02 the bot faced them (its own sweep had angered them). The drill now faces
the pack (`WOLF1_FACE`, on). The final rule so (`rule`: one fought, more from a pillar, the gate 2.75), a stone sword, 3 reps:

| Wolves 4 off | Health 6 | Health 10 |
| --- | --- | --- |
| 1 | 3 of 3 won (fought, 1.9 s), no bite | 3 of 3 (`defend`, 1.1 s), no bite |
| 2 | 3 of 3 won (the pillar, 8.1 s), no bite | 3 of 3 (the pillar), no bite |
| 3 | 3 of 3 won (the pillar, 9.7 s), no bite | 3 of 3 (the pillar), no bite |

Each pillar was begun 3.6 to 4.1 off.

With the wolves at the bot already (`WOLF1_GO=2`, facing, the same rule):

| Wolves at the bot | Health 6 | Health 10 |
| --- | --- | --- |
| 1 | 3 of 3 won (fought), 2 bites in all | 3 of 3 |
| 2 | 1 of 3 won, 2 dead | 3 of 3 (down to 4) |
| 3 | 0 of 3, all dead in 2.4 to 2.8 s | 3 of 3 (down to 1, 1, 4) |

Two bites kill at health 6. What else was tried there (two wolves at the bot, turned away, section 8's second table): the pillar
0 of 6, the flight 1 won and 3 dead of 6.

The rule against the line (the flight) with the wolves at the bot, both turned away at the start (the gate still 4 then: at 2
off it fights in either), a stone sword, 3 reps; won / dead / still at it at 150 s:

| Wolves at the bot | Health | rule | line |
| --- | --- | --- | --- |
| 1 | 6 | 3 / 0 / 0 | 0 / 3 / 0 |
| 1 | 10 | 3 / 0 / 0 | 1 / 0 / 2 |
| 2 | 6 | 1 / 2 / 0 | 0 / 2 / 1 |
| 2 | 10 | 3 / 0 / 0 | 0 / 0 / 3 |
| 3 | 6 | 0 / 2 / 1 | 0 / 1 / 2 |
| 3 | 10 | 1 / 2 / 0 | 1 / 0 / 2 |

With one or two wolves the fight is better at either health. With three at the bot the flight lived through the 150 s more often
(4 of 6 against 1 of 6), the wolves still at it and the bot at 0.6 to 7; facing them the fight won all three at health 10 and
lost all three at 6 (above). Few reps; not settled by the numbers: the rule fights them, and the owner decided so
(2026-12-16: "fight").

