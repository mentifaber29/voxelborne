# wither1: the wither, summoned deep below ground and killed by iron golems the bot mends

**Since wither1b (section 9) one golem is the default**, as the owner asked from the start; the sections before it say how it was with two.

Round of 2026-12-28 and 29, on the branch `claude/wither-162bc4` (from `mode1-deep-dark`, with golem1's `golemBuild.ts` taken
over; a test phase: nothing of the task modes is in `main`).

## 1. The owner's word

The second boss is the wither, which the agent summons itself: beside it an iron golem at once, the golem fights, the agent
mends it with iron ingots until the wither is dead, stands behind the golem and takes no damage; deep below ground, not a few
blocks, so that the wither does not get away.

## 2. What the game does (1.21.11: read in its code, and measured where a table below says so)

- 300 health. The last skull set, it stands for 220 ticks and takes no damage; then it bursts (power 7) at its eyes. It heals 1 a
  second.
- Over half its health it rises to 5 over its target, at half and below only to its target's feet: no arrows hurt it then.
- Hurt, it breaks after a second every block in the 3 x 3 columns round it, its feet's cell to 3 over it. So a room holds it as
  little as rock does: pushed on by each blow of the golem it digs a tunnel 3 wide and 4 high, about a block a second. **It
  does not dig itself up.**
- Its skulls hit for 8 (no wither effect on easy) and take no stone.
- An iron golem has 100 health, hits for 7.5 to 21.5 and goes for a wither by itself. An ingot gives 25 and is refused only at
  full health.

## 3. The laboratory: no player, golems and withers by command, mended by command

`src/body/witherLabWither1.itest.ts` (easy, a block of deepslate, six sites at once, 79 s a fight; a golem under 75 gets 25,
every 0.4 s at the most). "Up" and "across": the wither's highest feet over the floor and its farthest from the middle.

| Batch | Site (half width, height, golems) | Killed | Seconds | Ingots |
| --- | --- | --- | --- | --- |
| height | 3, 4 high, 1 golem (one more under an obsidian lid) | 2 of 2 | 25, 30 | 8, 9 |
| height | 3, 5 high / 6 / 8 / 12, 1 golem | 0 of 4 (at 6, 8 and 12 never struck; highest 5.5) | | 15 to 24 |
| width | 1 and 2, 4 high, 1 golem | 0 of 2 | | 22 |
| width | 5, 4 high, 1 golem, 2 or 5 off the wither | 2 of 2 | 21, 24 | 7, 8 |
| width | 2, 4 high, 1 golem, an ingot a second / every 2 s at the most | 0 of 1 / 1 of 1 | 22 | 18 / 7 |
| four | 2, 4 high, 1 golem, six times | **2 of 6** | 25, 30 | 8, 9 (22 to 25 when it stood still) |
| low | 1 to 3, 3 high, 1 golem | 2 of 5 | 20, 25 | 7 |
| golems | 3, 4 high, no ingots: 1 / 2 / 3 golems | 0 of 3: dead after 6 / 13 / 18 s | | 0 |
| golems | 3, 4 high, no ingots: 4 golems | 1 of 1, one golem left | 23 | 0 |
| golems | 3, 4 high, 3 golems | 1 of 1 | 21 | 13 |
| two | 2, 4 high, 2 golems | 6 of 6 | 18 to 25 | 9 to 12 |
| golems, tall | 3, 4 high, 2 golems | 11 of 13 | 18 to 57 | 9 to 20 |
| final, final2 | 3, 3 high, 2 golems | **12 of 18** | 19 to 53 | 8 to 21 |
| water | 3, 4 high, 1 golem, born under a water source that stays | 0 of 3 | | 16 to 21 |
| water | the same, the source taken up after the blast | 3 of 3 | 22 to 25 | 6 to 9 |
| wet | 3, 4 high, 2 golems, the source taken up | 12 of 12 | 19 to 26 | 8 to 11 |
| third | 3, 4 high, 2 golems; standing still 8 s: a third golem | 11 of 12 | 19 to 77 | 9 to 27 |
| way | 3, 4 high, 2 golems; standing still 8 s: the way opened | **12 of 12** | 20 to 34 | 9 to 15 |
| wayone | 2, 4 high, 1 golem; standing still 8 s: the way opened | **12 of 12** | 23 to 43 | 7 to 13 |

(One more site, 2 to each side and 3 high with two golems, was killed in 22 s with 11 ingots. Batch `water`'s first run had one golem in the wall
of a room 2 to each side, where it suffocated: thrown away.)

What follows from them:

- **The height decides whether it is struck at all.** In a room 5 high and more the wither hangs over the golem's reach. 4 high.
- **The golems can stand still.** The birth blast takes the floor one deep round the wither; the wither's tunnel begins one to two
  over the old floor. A golem in that hole does not get up two blocks, and under a ceiling 3 high it does not get up one (it is 2.7 high).
  Then the wither hangs 3 away for good and heals. One golem stood still in 4 of 6 fights, two in 6 of 18 (3 high) and 2 of 13 (4 high).
  (Two golems won their first eight laboratory fights, which read as "two never stand still": wrong, the later batches showed it.)
- **The way opened ends that.** The rock between the golem and the wither dug away 3 wide and 4 high from the old floor's height, 3
  blocks on: 24 of 24, with one golem as with two. A third golem is dearer (36 ingots) and one of its two stood still again.
- **No crater, no standing still**: the water's proof, 15 of 15 when the source is taken up again. The skill does not do it (a bucket to be emptied and
  filled beside a wither); the way needs only the pickaxe.
- A golem with no ingots is dead 6 s after the birth. The blast leaves a golem at 30 to 34 of 100 wherever it stands (40 to 47 in water).

## 4. The skill

`mc.fightWither({ golems })` (`src/body/witherFight.ts`; its pure half `witherPlan.ts`; `witherPhase.ts`):

1. Refused in words: above y 0 or under -56, on peaceful, short of materials (each named), under 16 health.
2. A place within 16 blocks for the room, in rock with nothing open, loose or wet within two blocks beside it, six over it and four
   under it. Near goes first, but a place with few caves round it (12 to each side, 6 down, 8 up) and 24 blocks from the lava it knows of
   goes before a nearer one. No walk leads there: the next best place, three in all. Room for two golems: 6 deep, 7 wide, 4 high (one golem: 4, 5, 4). Dug
   row by row from its middle: dug from the doorway, the digging led through the wall beside the niche, and the blast came in there.
3. The wither's T on the far wall with two skulls; the golems. Two are built so that none is in the other's way: the first one's
   iron without its head, the second whole, then the first one's head. (Built one after the other, the first golem stood where
   the second was to be laid: both first tries failed so.) Helper blocks the bot set under itself are dug away first.
4. The last skull, back through the doorway, its lower half shut, round the corner, pressed against the niche's far wall. The 11 s
   of the birth are more than enough: it is there 2 s after the skull.
5. In at the birth's end and 2.6 behind the golems, the shield up toward the wither: whichever golem is under 75 and in reach gets
   one ingot. Far off, the pathfinder follows through the tunnel.
6. The wither's health at no new low for 8 s: the way is opened, one block at a time, the golems mended in between; no block is
   clicked through a golem. Opened twice for nothing, the parts of one more golem carried: it is built.
7. Withered for 4 s more or longer and milk carried: drunk. On hard two buckets are asked for.
8. All golems dead and the parts of one more carried: another is built where the bot is.
9. The wither dead: to the nether star. Failed (`golem_dead`, `health` at 10 or less, `time` 240 s, `wither_gone`): back to the
   stand and ten blocks into the rock, the tunnel shut behind the bot. A wither breaks blocks only when it is hurt.

While a wither is out the reflex tick ends after what saves the bot's life, as for the warden's trap; the answer to a hit stands back
too. While such a reaction has the body the skill steers nothing.

## 5. The skill in natural rock

`src/body/witherFightWither1.itest.ts`: survival, the reflexes on, the tests' world at y -30, a new place each fight, the kit by
command and nothing else. Health is the bot's own; ingots are those given.

### 5a. The variants on the way, in order

| Runs | Golems, code | Killed | Fight s | Ingots | Own health lost (lowest) | What went wrong, and what was changed |
| --- | --- | --- | --- | --- | --- | --- |
| fight-1, window | 1, the bot in a window of the doorway | 1 of 2 | 26 | 3; 42 | 9.5 (13.5) | the golem stood still in the hole out of reach, 240 s; the star not fetched. The bot goes in behind it |
| b3 | 2, behind the golems | 2 of 2 | 20, 21 | 9, 10 | 7.4, 10.8 (15.8) | |
| whole | 2, the doorway shut whole | 2 of 2 | 21, 27 | 10, 12 | 4.2, 4.3 (15.7) | no better than half |
| one | 1, behind (the owner's plan as told) | 3 of 3 | 25 to 28 | 8, 9, 9 | 9.5 to 12.1 (14.1) | |
| phaseoff | 2, `WITHER1_PHASE=off` | 1, **the bot dead** | 23 | 12 | 20 | a reflex kept it in the doorway at the birth blast |
| normal | 2, normal | 2 of 2 | 21, 21 | 11, 11 | 15.3, 9.9 (11.1) | the blast took 8.9: it came through a hole the digging had made beside the niche. Dug row by row since: 0.4 (easy), 0.6 (hard) |
| again to leave | 1, **no ingots, on purpose** | 0 of 6 | | 0 | (one bot dead) | the golem dead after 6 to 10 s of fight; the bot stood 1.7 behind and left at 8: 2.6 and 10 since, and into a tunnel of its own, alive in the five after it |
| hard | 2, hard | 1 of 2, **one bot dead** | 24 | 12 | 3.6 (17) | the wither's tunnel let lava in, and the skill's walk held the bot in it. Nothing steers it beside a reaction now; rock away from lava |
| hard2 | 2, hard | 2 of 3, **one bot dead** | 22, 26 | 11, 14 | 1.6, 6.3 (15.3) | one skull withered it for 40 s, 1 health a second. Milk since |
| easy2 | 2, 3 high | 2 of 2 | 22, **206** | 11, 48 | 0.4, 7.6 (17.5) | stood still for three minutes. 4 high and the way opened since |
| way1 | 1, the way opened | 5 of 6 | 22 to 26, 84, 100 | 6 to 23 | 0.4 to 8.7 (17.5) | a geode three over the room: the wither hung in it. Six blocks of rock overhead since |
| way2 | 2, the same | 4 of 4 | 19 to 22 | 6 to 10 | 0.4 to 8.4 (12) | |
| milk, milk3 | 2, hard, withered by command once more | 5 of 5 | 18 to 26 | 9 to 12 | 0.6 to 9.7 (12.3) | a skull of 7.7 and its withering among them: drunk away within 2 s |
| nomilk | 2, hard, the knob off | 2 of 2 | 21, 24 | 11, 11 | 23.6 (10.5) | withered to the end of the fight, still falling |
| one2 | 1 | 5 of 6 | 21 to 41 | 6 to 12 | 0.8 to 4.2 (17.5) | a cave under the floor: the golem 3 deep in it. Four blocks of rock under the floor since |
| third1, one3 | 1 | 8 of 8 | 22 to 30 | 6 to 10 | 2.2 to 12 (17.3) | two more calls were cut by a skeleton and a husk before anything was set |
| cut25, cut70 | 2, the call cut by the test 25 or 70 s into the dig, and called again | 4 of 4 (two of them read off the live lines: their log was lost) | 18 to 23 | 8, 10 | 2.5, 2.6 (17.8) | once lava running at the bot cut the call after the wither's death, 7 blocks before the star: nobody fetched it |
| two5 | 2 | 2 of 3 | 23, 25 | 10, 12 | 1.2, 2.9 (17.5) | a cave under the tunnel: the golems 4 deep in it, the wither over them, 240 s. Rock with few caves round it goes first since |
| last1c | 1 | 4 of 4 fought | 24 to 27 | 7, 8 | 0.4 to 6.4 (17.5) | two more calls ended before a wither: no walk to the room chosen; a helper block of the bot's where the golem was to lie. The next best place, and the room cleared before each golem since |
| last2c | 2 | 2 of 3 fought | 23, 24 | 10 | 2.9, 4 (17.5) | both golems in the blast's hole, the wither from the first blow on 3.5 over them, nothing left to dig: at 65 of 300 when the last golem died, the bot alive. **Not mended** (section 8). Three more calls ended on the way to the room: 60 s were short for 24 blocks. 150 s since |
| fin430, fin440, fin443 | 1, 2, 2: the places without a room above, again | 3 of 3 | 20 to 40 | 7 to 14 | 0.4 to 7.4 (17.5) | once a dripstone's tip cut the call before the star. The next call fetches it since |

(Left out: calls that ended before a wither by the test's own doing, that is two starts in lava, chores of the body with a new kit, and two
places without rock under the first search of 8 blocks.)

### 5b. The skill as it is

Every fight on the code the round ends with (from fin430 on; the longer time for the walk to the room and the call that
fetches a star left lying came during it):

| Golems | Difficulty | Killed | Fight s | Ingots | Own health lost | Lowest | Whole call s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **1 (the owner's plan)** | easy | **11 of 11** | 21 to 71 (median 25) | 6 to 19 (8) | 1.1 to 16.4 (3.7) | 14.7 | 112 to 224 |
| **2 (the default until wither1b)** | easy | **8 of 8** | 18 to 40 (21.5) | 8 to 14 (10) | 0.4 to 7.4 (0.4) | 17.5 | 175 to 259 |
| 2 | normal | 3 of 3 | 20, 21, 25 | 11, 11, 12 | 0.4, 0.4, 13.9 | 15.5 | 192 to 256 |
| 2 | hard | 3 of 3 | 22, 24, 24 | 3, 12, 12 | 3.2, 9.3, 10.3 | 12.3 | 218 to 235 |

No death, no wither got away. The star was in the bot's hands after 24 of the 25; in the first (fin430) a reflex cut the call before it. After
that mend the test cut two calls there on purpose, and the next call fetched the star both times.

- **The owner's plan works as told**: one golem, ingots, the bot behind it, deep in the rock. What it lacked alone is the way opened (without
  it 2 of 6 in the laboratory) and rock with no cave over, under and beside the room.
- **Two golems are the default** (until wither1b): the same ingots, a fight a little shorter and with less spread, less of the bot's health, and one golem
  left when the other dies. They cost 36 iron and a pumpkin more and about 50 s of building. No golem died in 24 of the 25 fights.
- The bot's losses are single skulls (1.7 to 2.5 through iron armour on easy, up to 7.7 on hard) and what comes after them; the birth's
  blast costs 0.4 to 0.6 round the corner.

### 5c. With golem1's later build

The golem's build was taken again from golem1's branch at `b1097010` (`golemBuild.ts`, `golemPlan.ts`, `golemPhase.ts` and their tests; the rest
of that round is not here, nor its rule that keeps the golem's iron from the body's chores, which acts in the mode `iron_golem` alone).

- As it came, 0 of 2: "no iron golem can be built to stand at ...: not free", before any iron was set. Its new check for a creature in a cell
  counted dropped items too (minecraft-data 1.21.11 gives `item` and `experience_orb` the type "other", as it does the boats), and a room just dug is full of
  them. Left out since (`LIES_THERE` in `golemBuild.ts`, a unit test in `witherPlan.test.ts`; golem1's session was told).
- Mended, 8 of 8 on easy, the star in hand each time, no death. Two golems (the two places that had failed among them): fight 19, 21, 23 and 34 s,
  9 to 14 ingots, 0.4 to 6.5 health lost, lowest 17.4. One golem: 24, 24, 31 and 35 s, 7 to 11 ingots, 0.4 to 5.8 lost, lowest 17.5.
- golem1's own build test: 7 of 7, before the mend.

So 33 of 33 with 5b's, 15 of them with one golem.

## 6. The mode

`wither` in `src/core/taskModes.ts` (experimental: only where `BRAIN_MODES` names it), the pack `packs/wither.md`, the skill's line in
`MODE_SKILLS`, two scenarios (`wi1-wither`, `wi2-nether-star`; the `script` agent has a line for both), labelled tasks for the
router in `src/brain/wither1.series.ts` (section 7b). With no mode on nothing of it is in the prompt, the
reference, the router or the packs (`src/brain/wither1.test.ts`).

## 7. Tests

- `npm run typecheck`: clean.
- `npm test`: 6431 tests, 10 failed (6433 and 9 with golem1's later build, all of them among these ten). Nine fail on the commit before the round (`9083a1ab`) too: the four digests of `clean1`, `28c3` and `28c4`
  (`offLoop28c3`, `offLoop28c4`), "the state: up, partly, down" (`boxControl`), "the guard and taskkill" (`programs`), "stop and remake are
  refused" (`supervisor`). The tenth, `10z` (`lavaHandover10z`), measures 169 ms on a busy machine: alone it passes each time. (An earlier full
  run beside a server had four more such: `forestLava10x`, `fortressAccess10b`, `magmaColumn8h`, `vines19f5`; alone they pass.)
- New: `src/body/witherPlan.test.ts` (12: the room, the T, the two golems' iron, the sight line, the materials, the phase, the way, caves over,
  under and beside, a stand no walk led to), `src/brain/wither1.test.ts` (with no mode on, nothing of it anywhere).
- Server: `src/body/witherLabWither1.itest.ts` (section 3), `src/body/witherFightWither1.itest.ts` (section 5; its first test: refused above y 0
  and short of materials, nothing dug or set). The knobs measured off: `WITHER1_PHASE=off` (the bot dead at the blast), `milk`, `rebuild`,
  mending, `openWay` (laboratory).
- The scenarios with the `script` agent (no model; from the surface, reflexes on, `--check`): `wi2-nether-star` 2 of 2 (477 and 481 s: down from
  the surface, the iron crafted, the pumpkins carved, the wither killed, the star in hand), `wi1-wither` 2 of 2 (417 and 480 s) on the
  script as it is. Before that, on earlier scripts: five runs that never came to a fight (cut by mobs in caves on the way down more often than
  the script began again, or its dig ended at water, at a perch or by "digging deepslate did not finish within 6 s"), one more won, and one with
  the wither straight over the golems for 110 s until the program's 600 s were over: way down and fight were one program. They are two now, and the pack
  says so. No bot died in any.

## 7b. With a model

On the owner's word of 2026-12-29 ("Start the wither runs", translated), started by the coordinating session from this worktree at `fe60f220`:
claude-haiku-5-5, `--check`, the eval's own test servers (easy), one run after another in a scenario. **5 of 5 passed, no death.**

The router (`src/brain/wither1.series.ts`): 118 tasks, 15 of them the mode's, 0 wrong, 0.025 dollars. (These figures are that session's report; the
series leaves no trace here. The rest of this section was read in the five traces of that day's `wi1-wither` and
`wi2-nether-star` check runs, which are not in the repository.)

| Run | Seconds | Model calls | Programs | Way down s | `mc.fightWither` s | Fight s | Ingots | Health lost to the wither | Lowest | Cost, cents |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| wi1-wither 1 | 557 | 9 | 7 | 290 | 232 | under 26 | 10 | 2.9 | 17.5 | 0.7 |
| wi1-wither 2 | 599 | 11 | 9 | 367 | 208 | under 22 | 10 | 0.4 | 19.6 | 0.7 |
| wi1-wither 3 | 542 | 8 | 5 | 302 | 222 | under 26 | 11 | 0.4 | 19.6 | 0.6 |
| wi2-nether-star 1 | 631 | 11 | 6 | 326 | 252 | 20.1 | 9 | 0.4 | 19.6 | 1.1 |
| wi2-nether-star 2 | 562 | 6 | 3 | 257 | 254 | 23.4 | 10 | 1.3 | 19.1 | 0.5 |

(Way down: from the first `mc.digDown` to the end of the last. `wi1-wither` ends the moment the star is in the inventory, so the skill's own answer
is not in its traces: there "Fight s" is the time from the birth's blast to the star, which is about a second more than the fight where
both are known, the ingots are 45 less those left, and how many golems were left is not known. In `wi2-nether-star` 2 of 2 both times. Cost: the
trace's tokens at the list price, the router's and the step router's calls with them; 3.7 cents for the five.)

- The router gave the mode in all five, and the model read the pack in its first turn (once in its second). Each run called `mc.fightWither({ golems: 2 })`
  once, in a program of its own but for a meal (run 1) and a look for lava and water (run 2) before it, with 600 s as the pack says. No run placed anything of the wither or the golems by hand.
- **The way down takes longer than the skill's call**, 4 to 6 minutes for `mc.digDown` to y -30, and where the model has to think: water on every side (runs wi1 2 and 3), a
  perch over a cave (wi1 2) or over a drop at the surface (wi2 1), "digging deepslate did not finish within 6 s" (wi1 3, right after the kit's iron pickaxe broke).
  In `wi1-wither` 1 four programs were cut by reactions there (zombies, a crowd of them with a skeleton, that skeleton again, a creeper at y -29), one minute of it
  in walls, 18.6 health at the lowest.
- The iron pickaxe of the kit does not last: it broke on the way down in four of the five and had 33 of 250 uses left in the other. `early_gear` then
  made a spare of 3 of the 48 ingots, in all five, before the fight; 34 to 36 were left at the end. The skill's call took 171 to 204 uses of the new one.

## 8. Open

- One model played it, five runs, all with two golems and the whole kit in the inventory (section 7b). Not tried with a model: a kit it has to
  gather, a fight that fails or is cut (the pack's words for those were not needed in any run), another model.
- The body's chores take iron the fight wants: in three of the script's runs and all five of the model's a spare iron pickaxe was made of 3 of the ingots
  carried. It never cost a fight (48 were carried, 19 at most were used on the code of 5b); a kit counted to the ingot would come up short. The
  spare is wanted, though: the kit's own iron pickaxe is worn out by the way down.
- The skulls: nothing hunts wither skeletons yet. The kit is the test's.
- One seed, y -30, no second player near. Hard and normal three fights each.
- The wither digs 15 to 35 blocks through whatever stands there and can still come into a cave or lava farther off. When the golems do not get to it,
  the call ends after 240 s with the bot alive and a wither left; no call fights one that is out already.
- A call cut by a mob in the dig is called again and goes on. Cut after soul sand, skulls or iron are set, these have to be mined back
  first (the pack says so); no test has it.
- A reaction that saves the bot's life (lava, a dripstone's tip) ends the program, and the call with it. Seen twice, both after the kill: the
  next call goes for the star alone (within five minutes). In the middle of a fight nobody would mend the golems from then on; the pack says
  what to look for, no call takes the fight up.
- **The wither straight over the golems** (last2c 441 and one run of `wi1-wither`; on the last code 1 fight of 39; one2 280 and two5 322 were the same over a cave):
  a golem in the blast's hole is 2.7 high, the wither's feet hang 3.5 over its own; both stand still, and there is no rock between to dig. One
  more golem, built after two ways opened for nothing, stood in the same hole. What the laboratory says would end it is no hole at all: the
  water variant, 15 of 15. It needs a water bucket poured over the wither during its birth and taken up again beside it, and is not built.
- A golem built in the 11 s of the birth, instead of before the last skull, was not tried: it needs none of them.

## 9. wither1b: one golem the default, both bosses on one branch

2026-12-29, on `claude/bosses-golem-wither`: golem1's and this round's branches merged, then `main` (mode12, nest1) merged in. The owner
(translated): "Why are 2 iron golems summoned against the wither? Better would be only one, and to heal it with ingots; was this not tested?"
It was (5b, 5c: 15 of 15, on easy); two had been made the default for a fight a little shorter. One is the default now (`witherFightKnobs.golems`),
`{ golems: 2 }` the option. The scenarios' kit still holds the parts of a second golem: the reserve.

All with one golem, the bot's own kit in natural rock at y -30, `src/body/witherFightWither1.itest.ts`:

| Fights | Difficulty | Killed | Star | Fight s | Ingots | Own health lost | Lowest |
| --- | --- | --- | --- | --- | --- | --- | --- |
| one | easy | 4 of 4 | 4 | 22 to 41 | 7 to 11 | 1.3 to 7.9 | 17 |
| onenormal | normal | 3 of 3 | 3 | 23, 24, 40 | 7, 8, 12 | 14.2 to 18.7 | 12.3 |
| onehard | hard | 3 of 3 | 3 | 22, 27, 75 | 7, 9, 23 | 2.6 to 7.3 | 14.5 |
| full inventory, the line | easy | 2 of 2 | **0** | 26, 52 | 8, 15 | 2.3, 3.8 | 18.5 |
| full inventory, the mend | easy | 3 of 3 | 3 | 25 to 28 | 7, 7, 9 | 3.8 to 7.4 | 17.1 |
| full inventory, with `main` merged | easy | 3 of 3 | 3 | 24 to 26 | 7, 8, 8 | 0.4 to 7.9 | 17.5 |

18 of 18, no death, no golem lost. ("Lost" is the sum of all hits, health won back between them not taken off; the lowest says how near it came.)

**The reserve.** Fights in which nothing is mended (`healUnder: 0`, by the test), so that the golem dies 15 to 19 s after the birth, and pumpkins not yet
carved. The reserve takes a whole pumpkin and shears now (before, only a carved one). First 1 of 2: one iron block was not set ("had no effect"), and
the call gave the fight up on that one try. It tries three times now (`REBUILD_TRIES`; what stands of the T counts): 3 of 4, the fourth the wither
straight over the golems (section 8), the bot alive. No try after a failed one was needed in those four, so that mend was not seen at work.

**The star and a full inventory.** With a model (below) the wither was dead and its star not picked up in two of the first three runs, no slot free in
either (440 and 359 cobbled deepslate carried). `junk_out`, the body's chore for that, stands back while the fight's phase lasts: in `wi2-nether-star` 1
the call ended with the star 0 blocks away, the chore began 21 ms later and the star was in the inventory within 0.3 s. The server tests began with a nearly empty
inventory and had not shown it. With every slot full (`WITHER1_FULL=1`: what that run carried) the line stood half a block beside the star and
did not get it, 0 of 2; now the spoil is thrown out before the walk to it when no slot is free (`roomForStar`): 6 of 6. A throw that came back at
once was made again at the next try.

In the other of the two (`wi1-wither` 2) the walk to the star, 4 blocks, hopped on one spot for 80 s: in water, at a corner against its current (mended in
round star1, `docs/phases/star1.md`).

**With a model** (claude-haiku-5-5, easy, `--check`; one golem, the call with no option in all):

| Run | Seconds | Model calls | Fight s | Ingots | Lowest | The star |
| --- | --- | --- | --- | --- | --- | --- |
| wi1-wither 1 | 666 | 16 | not known | not known | 17.5 | by the skill; the call was cut twice before the summoning (a creeper, a skeleton in a cave) and made again |
| wi1-wither 2 | 588 | 8 | 24.6 | 7 | 17.5 | not by the skill (above); the model walked to it |
| wi2-nether-star 1 | 456 | 9 | 45.6 | 12 | 17.5 | as the call ended, once the body had thrown its spoil out |
| wi2-nether-star 2 (the final code) | 448 | 6 | not known | not known | 19.5 | by the skill |

4 of 4, no death. In the last the bot had 4 slots free at the end, so whether the room for the star was needed there is not known. The router with all
three modes offered: golem1's 117 tasks and this round's 120, none wrong.

Also run: golem1's server tests on the merged state, 8 of 8 and 13 of 13; `npm run typecheck` clean; `npm test`: 6468 tests, 4 failed, the four digests of
`clean1`, which fail on `main` too (section 7).
