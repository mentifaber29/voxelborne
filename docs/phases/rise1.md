# rise1: from deep below always up first, then the eye; under a sea through its bed

Round of 2026-12-18, built on `main` at fdc34dca beside another round (door2, committed first as 7bad0a06): measured with both in the
checkout, the typecheck and the unit tests on this round's files alone too.

Files: `src/body/dayUp.ts` (`dayUpKnobs.deep` and `.throws`, `nightLacks`, `judgeUp`, `upFirst`; `RISE1=off` the line),
`src/body/topWait.ts` (new: the wait walled in under the top), `src/body/seaRise.ts` (new: the way through a sea's bed,
`seaRiseKnobs`, `RISE1_SEA=off` the line), `src/body/gatherFood.ts` (the climb: `climbUp`, `climbStages`, `seaStage`, `UnderTop`),
`src/body/climbOut.ts` (`straightUpClear`), `src/body/strongholdSearch.ts` (the climb before the three throws of the search, a
throw made afloat), `src/body/rise1.test.ts` and `src/body/rise1.itest.ts` (new), `src/body/dayUp14w.test.ts` and
`src/body/dayUp14w.itest.ts` (14w's night rule pinned with the knob off), `AGENTS.md`, this record, the roadmap's entry.

## 1. The owner's word

After the report on tobycm14's run 28 (not in the repository), on its first proposal, translated: "Yes, proposal 1:
up first, then throw, at night too, provided it has its full gear. It needs no food reserves of any kind: as long as it has armour
and full health it can go up as normal. If it does not meet this it is to go straight up all the same and wait walled in up there;
in such a case waiting or searching down in a cave makes no sense either. If it is under a large ocean it should get to the surface
all the same. Building up where water is above should not work when this is a cave, but when it is the sea bed that is over one and
one could simply swim up, it should be possible, and this should be tested too. In such a case it need not build its way to the
side but can simply open the ceiling to the water above itself and swim out."

The report's second proposal (the lock after a failed climb by place instead of time, no leg downward) was not asked for and is not
built.

## 2. The case

Run 28 came out of its Nether portal at y -54 in the evening and was at the surface 15.0 minutes later; the column over the portal
was dry rock, 2.6 minutes of digging up at the run's own pace. `judgeUp` (14w) climbs by day, and at night only after a way below of
the same night: the search threw its first eye in the cave (it stayed in the rock) and walked below. Of the 13 returns from under
y 40 that stayed in the overworld (tobycm12 to tobycm14) the five by day took 3.9 minutes to y 60 at the median, the eight at night
12.6. Below y 40 nine of ten throws lost the eye, above it four of eighteen. Two of the thirteen (tobycm14's run 30, which never got
up, and tobycm12's run 140, 22.7 minutes) lay under a sea: the climb looks for dry ground within 12 blocks and stopped at once
("no way up: no dry ground over the bot within 12 blocks"), and its walk digs nothing that water touches.

## 3. The change

- **Up first at night** (`judgeUp`, knob `deep`): below ground at night the search climbs before a leg whatever the bot lacks, with
  no food counted. 14w's own rule for a way below of the same night stays: gone below with the gear whole, until day; gone below
  with a piece missing, that piece made again below; whole again, up (14w's 16 meals no longer asked).
- **Up first before a throw** (knob `throws`; `strongholdSearch.ts` `locate`): the first eye, the second to the side and the one at
  the crossing. By day too, where 14w climbed only before the first leg and so after the first throw.
- **Fit for the night** (`nightLacks`): the four pieces of armour, a pickaxe, a sword and a shield, none worn out (14w's
  `gearMissing`), and ten hearts as the screen shows them. The bot is looked at under the top, not at the start: it may have healed
  on the way, or the day may have come.
- **Not fit: the wait under the top** (`topWait.ts`), asked by the climb once, 6 blocks or fewer under the top (under a sea: under
  its bed, before it is opened). The open cells round the bot are closed as `go_below` closes its shaft; where more than four are open
  (a cave, the open surface) a shaft of its own three down, then the roof. What the gear lacks and the inventory has is made there at
  once (the body's gear chore waits for a program's end otherwise). A declared wait until day or until nothing is missing, then on up.
  The call's time over first: the stop's words say to stay in the hole and call `mc.findStronghold()` again, which waits on there.
  No way to wall it in: said, and on as it is.
- **Under a sea** (`seaRise.ts`, used by every climb of the body: the search's, `mc.gatherFood`'s, the End kit's and 14s's): no dry
  ground within 12, or the way to it failed, and the open sea over the bot (from the sky down the first thing met is water, and the
  first block under it is the bed). Up in stages to the bed in its own column, then:
  - a bed of stone: the last four cells or fewer over the head dug bottom up from where the bot stands; the water comes down, and it
    swims up;
  - a bed of sand or gravel: dug from under, it would come down on the head. The last stone stays over the head, the column beside is
    opened from its feet's cell up, what falls there is dug from the side until the water stands in it with nothing falling any
    more, and the bot steps in.

  The way up is swum as a player swims (the sprint, the look up, the jump held: the game's swimming pose); with too little food for
  a sprint the jump alone.

  Up at the top it swims onto land within 24 blocks, else it stays afloat under the open sky and throws its eye from there with the
  jump held. 21e's rule stays: water with ground over it is a flooded cave and is not risen through. Not under an ocean monument's
  reach (mon1), not over magma or a bubble column, not deeper than 40, not past lava beside the opening.
- **A climb whose walk stops goes on straight up** (`climbOut.ts` `straightUpClear`, `gatherFood.ts` `climbKnobs.straight`): the
  pathfinder stopped once in eight drills under the floor of a cave near the top ("no progress for 12 s"), the climb gave up 8 under
  the top and the eye flew from the cave. Where the walk of a stage failed, with a pickaxe carried, the block over the head is dug and
  one set under the feet, up to 4 at a time, never into or beside water or lava and never under a block that falls.

## 4. Tests

- **Unit** (`rise1.test.ts`, 10): the night's rule with the knob on and off, what keeps the bot from the surface at night in words;
  the sea's column told from dry ground, ice, magma, a flooded cave and water too deep; the steps under a bed of stone and under one
  that falls; lava beside the opening; how far straight up. 14w's own tests (`dayUp14w.test.ts`, 6) with rise1's knobs off.
- **Server** (`rise1.itest.ts`): `mc.findStronghold` alone, begun deep below ground at 14000, called again whenever it ends, until
  the first eye has flown; the site laid by command in the sky, the armour whole, no food, the reflexes on. Section 5.
- **What the drill found on the way**, both mended before the figures below: the opening of a falling bed ended after 0.7 s with
  nothing new to dig, which is as long as the sand takes to come down ("kept filling: 0 dug"), and now ends when the water stands in
  the column; and the rise by the jump alone (3.5 blocks a second) came up from 34 of water with no air left and 2 of health lost,
  and is swum now.
- **The server tests round it**, run again (the first two twice, the second time with the stages straight up in):
  - `dayUp14w.itest.ts`: by day at the surface after 33 s, the line 38 to 39; at night after `go_below` with no boots "no leg from
    below" until they were made, then up (2 of 2); again with the last code, one rep each: 33.6 s by day, 14.3 s at night with the
    boots made after 7.1;
  - `floodClimb21e.itest.ts`: a flooded cave not risen through, no second in its water but 0.1, 4 of 4 at the surface;
    again with the last code 2 of 2, after 278 and 271 s, dry;
  - `climbOut.itest.ts` (6t): up under the pool and under the sand 3 of 3 each. Its third case, which begins in the pool's water and
    makes no climb, 1 of 3: in the failed ones the bot got out onto a cell of the pool that had frozen, not onto the island. Asked of
    the code before the round and with it, ten reps each: 6 of 10 and 6 of 10, every failed one on a frozen cell, so the case is the
    site's and not this round's (left as it is);
  - `climbLag28c.itest.ts`: passed; its climb is called outside a program with the reflexes on, and one of four ended at y 33 with
    "something else took over the movement", as one did in 28c's own record; in another the stages straight up carried a climb on that
    had stopped at y -3;
  - `digOut14s.itest.ts`: the climb with no tool, 16 under the top, out after 501 and 499 s with 62 blocks by hand and 20 of
    health, as 14s measured it (two reps of three, stopped there).
- `npm run typecheck` clean, on this round's own files alone too (without door2's); `npm test` on that tree:
  6236 of 6248, 4 skipped, 8 failed: `10z`, `19f5`, `13f` and `28c3` under the machine's load (they pass alone), `28c4` ("the line held the loop 12 ms") and three of the
  supervisor's, which fail the same at fdc34dca without this round.

## 5. Measurements

Test servers of the tests' seed, 2026-12-18, the round's last code, two reps a case and arm; every rep of a case within 2 s of the
other. "Under" is blocks under the top (the sea's, where there is one); nobody died, no health lost in any row.

| Case | Line (knobs off): the first eye | Fix: the first eye | On the way |
| --- | --- | --- | --- |
| `fit`: 28 under the grass, the gear whole | 28 under, at once | at the surface after 27 s | no wait |
| `unfit`: no shield | 28 under | at the surface after 39 s | walled in 4 under, nothing open round it; up once the day came |
| `mended`: no shield, one given at night | 28 under | at the surface after 39 s | the same, up at night once it had the shield |
| `cavern`: no shield, a cave 7 under the grass | 28 under | at the surface after 38 s | walled in 4 under |
| `shallow`: 3 under the grass | 3 under | at the surface after 2 s | no wait |
| `shallowunfit`: the same, no shield | 3 under | at the surface after 15 s | walled in 3 under |
| `sea`: a bed of stone, 12 of water, land 18 off | 27 under | on the land after 25 s | 2 dug over the head in 2.0 s, up in 2.1 s, air 16 of 20 at the least |
| `gravel`: 4 of gravel on the bed, 12 of water | 31 under | afloat at the top after 23 s | opened from beside in 8 s, up in 2.5 s, air 13 |
| `deep`: 3 of sand, 34 of water | 52 under | afloat after 24 s | opened in 6.7 s, up in 5.2 s, air 10 |
| `byhand`: `deep` with no shovel | 52 under | afloat after 28 to 30 s | opened in 10.6 s, air 6 |
| `seaunfit`: `gravel` with no shield | 31 under | afloat after 36 s | walled in under the bed until the day, then through it, air 13 |

The waits end with the drill's day or shield 12 s after they began: the times of those rows hold them. The line's sea rows have the
knobs of `dayUp.ts` on and only `seaRise.ts`'s off: the climb stopped at once ("no dry ground over the bot within 12 blocks").

With the climb's walk switched off in the drill (`RISE1_WALK=off`, every stage straight up): `fit` at the surface after 29 s,
`cavern` after 40 s, one rep each.

## 6. Open

- Not seen in a run with a model. What the model does between calls (a walk of its own, a wait of its own in the cave) is its own:
  the rule is `mc.findStronghold`'s. `mc.gatherFood` at night still answers "night" from below.
- 14w's rule after `go_below` stays: gone below tonight with the gear whole, until day down there; with a piece missing, that piece
  made again down there first.
- The report's second proposal is not built: after a climb that failed no other is tried for two minutes, wherever the bot is then.
- Dry ground within 12 blocks is still taken before the sea (6t), by the climb's own stair under the bed; the bed is opened when there
  is none or no way to it.
- Not through ice on the sea (it is dug by nothing here), not in an ocean monument's reach, not deeper than 40 blocks. A drowned in
  the water was not in the drill: the reflexes answer it as ever.
- With 6 food or less a player does not sprint, so the rise is the jump's: 34 of water under a falling bed then costs health.
