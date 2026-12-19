# piece1: the armour piece by piece, as soon as its iron is there

Round of 2026-12-16, the owner's word after want1 (`docs/phases/want1.md`, section 3.1) on tobycm9's run 13. On `main` after
night1 (06f25028), in the shared checkout beside other sessions' work. No commit of anything but this round's files and hunks.

The owner's words (German, 2026-12-16), in short:

1. Build the armour piece by piece, as soon as the iron is there.
2. The raw iron stays counted in the food gathering's judgement of what it cooks (`gatherFood.ts`, `cookingAtHand` through
   `rawCarried`): the bot might forget it there otherwise. Not changed.

Files: `src/body/piecePlan.ts` (new: the pure half, `pieceKnobs`, `pieceSmeltDue`, `pieceMakeDue`, `pieceFetchDue`,
`pieceGearPlan`), `src/body/pieceByPiece.ts` (new: `piecesNow`, `piecesInPlace`, the wait's hook), `src/body/cook.ts`
(`WaitCookState.pieceDue`, its fetch in `judgeWaitCook`, `waitCall`, `setPiecesHook`, the pieces after a fetch of the body's
iron in `cookingWait`, `cookKeeping`), `src/body/stripMine.ts` (`pieceStop` before each step of the tunnel, `PIECE_SLACK_MS`, the stops' raw
iron counted for the want), the unit tests `src/body/piece1.test.ts` (new), the server test `src/body/piece1.itest.ts` (new),
this record, the roadmap's entry, the Gear gates row of AGENTS.md.

## 1. The case

Run 13 (vb-tobycm9-13-toby, 6e1f0e28, killed the dragon; the table in want1's record, section 3.1). Two calls of
`mc.stripMine` from 13.55 to 23.67 min, each to its 300 s, dug "on till 46 raw iron are carried" (14s2's floor: the kit's iron
and the 10 ingots of the reserve, taken along at the first mining). By the iron budget's order (`ironBudget.ts`: the iron
pickaxe 3, the shield 1, the chestplate 8, the boots 4, the bucket 3, the leggings 7, the helmet 5) the bot carried a first
piece's worth at 14.95 (8 raw iron: the pickaxe, the shield and the boots; the chestplate's 8 after the pickaxe's 3 and the
shield's 1 at 12, 15.70), the whole set's at 20.54 (31) and 39 at the end, and wore nothing. Underground the calls came back
to back, so the body set no furnace between them, and its quiet moments (`earlyGear.ts`, 7p) make pieces only of ingots. At
the surface the model's `mc.gatherFood` began at 23.81; at 25.90 its cooking wait put the 39 raw iron into one furnace, and
the wait took the ingots out only when the whole load was done (`cook.ts` `judgeWaitCook`: a load at hand is fetched when it
is done), at 32.42, 6.5 minutes later: the night had begun at 30.34. The model made the set at 32.85 to 32.96.

## 2. The change

The rule is the budget's order and nothing else of it changed; 14s2's floor stays (the iron is still all taken along).

- **The strip mine stops for a piece** (`pieceKnobs.mine`, `PIECE_MINE=off`). Before each step of the tunnel, in the overworld
  and not for the Nether's gold: when the iron carried (raw and ingots; worn and carried counted, as the budget counts) covers
  an armour piece of the budget that the ingots alone do not make yet (`pieceSmeltDue`), the call smelts the iron of the
  budget's things in its order up to that piece, less the ingots carried (the rest stays raw: `cookKeeping` keeps it from the
  furnace, as fuel1 keeps a model's smelt's input from the body's cooking), where the bot stands, as a program's wait does
  (`cookingWait` with `placeMin` 1: a furnace carried set, or made of cobblestone at the carried table, the load put in,
  fetched as it is done and packed up again), waits till the load is out, and makes the pieces and puts them on
  (`piecesNow`). With the ingots already there (`pieceMakeDue`) only the pieces. The stop needs the smelt's time and 30 s
  (`PIECE_SLACK_MS`) of the call's time left, else it is said once and the tunnel goes on; a stop that began no furnace
  within 25 s (`PIECE_START_MS`: no furnace, fuel or room to be had) is not tried again until more raw iron is carried. The raw iron a stop smelted counts as
  carried for the call's want of iron, so the call digs no more than before. Each stop writes one line into the result's
  `met`: "the iron for an armour piece carried: 8 raw iron smelted here (the furnace going after .. s, out after .. s); put
  on: iron_boots on the feet, shield on the off hand; .. iron ingots carried (.. before); .. s in all".
- **The wait takes a piece's ingots out** (`pieceKnobs.wait`, `PIECE_WAIT=off`). In a program's wait at the body's own furnace
  of raw iron (not the model's cut `mc.smelt`: `load.by`), as `mc.wait` and `mc.gatherFood`'s cooking wait are, the ingots
  done are taken out as soon as they make an armour piece of the budget that the ingots carried do not (`pieceFetchDue`, the
  load's raw counted as the budget's raw, as `earlyGear.ts` counts `view.smelting`, so the order holds), not when the whole
  load is done; the rest smelts on. After each fetch of the body's iron in a wait (this one or a whole load's) the pieces are
  made and put on there (`piecesNow`, through a hook: `cook.ts` cannot import `earlyGear.ts`, which imports it).
- **The pieces** (`piecesNow`): the body's quiet moment (`earlyGearPlan`, `makeEarlyGear`) kept to what puts armour on
  (`pieceGearPlan`: what is carried put on, the first shield, leather, the budget's iron things, the base kit's crafting
  table), up to four moments in a row (the first tier, 7f, then the iron things), in the program that waits. Nothing else of
  the moment (the bucket, renewals, a spare pickaxe, doors, gold, the bow): the next quiet moment between programs.

Reckoned on run 13's times: the strip mine would have stopped at 14.95 for the pickaxe, the shield and the boots, at the
chestplate's next 8 and so on; at the surface, from its one furnace of 39, the chestplate would have been on at about 27.9
min, the boots 28.6, the leggings 30.2, the helmet 31.1 (want1's reckoning).

## 3. Tests

`piece1.test.ts` (4 tests): the stops in run 13's numbers (none at 4 or 7 raw iron, 8 smelted at 8 and at 10, 16 at 22; after
the first stop the chestplate's 8 at 8 and at 15, the bucket and the leggings at 10, the helmet at 5; none with the set made;
the ingots alone make a piece);
the wait's fetch of the furnace of 39 (at 12 done the chestplate, then 4, 10 and 5; none with the set made; ingots carried
counted); `judgeWaitCook` with `pieceDue` (fetched before the load is done, not within 3 s of a fetch, never at a load out of
reach, never unsafe; a done load as before); `pieceGearPlan` (only wear, the shield, leather, the iron things and the table).
`want1.test.ts` and `cook.test.ts` unchanged. `piece1.itest.ts`: section 4 (`PIECE1_ARMS`, `PIECE1_WAIT_ARMS`, `PIECE1_REPS`).
`npm run typecheck` clean; `npm test` 6167 of 6176 passed, 5 failed: the known reds of before (10z, 28c4 and the three
supervisor tests with Windows paths), 4 skipped.

## 4. Measured on the server

`piece1.itest.ts` on a test server (made by `npm run test:file`), the vanilla perception profile, natural spawning off, the
reflexes off (run 13's calls came back to back underground). The place is want1's built rock at y 16 with 11 veins of 5 iron
ore along the tunnel's way, every 4 cells; the bot in its cell facing east with run 13's kit of 13.55 min (no armour, no
shield, two stone pickaxes, a stone sword, a crafting table, 16 spruce logs, 7 coal, 95 cobblestone, a smoker, food) and the
run's program `mc.stripMine({ want: { iron: 32 } })` (14s2's floor: on till 46 raw iron).

| arm | seconds | why it stopped | raw iron at the end | worn at the end | when it came on |
| --- | --- | --- | --- | --- | --- |
| line | 252 | found: all of it is carried | 50 | nothing | |
| fix, first try (all the raw iron carried to the furnace) | 306 | time | 20 | iron boots, shield | shield 133 s, boots 137 s |
| fix | 299 | time | 32 (and 8 smelted) | iron boots, shield (and an iron pickaxe) | shield 137 s, boots 140 s |
| fix, again (the stop's skip by the iron counts) | 302 | time | 9 (and 16 smelted) | iron chestplate, iron boots, shield (and an iron pickaxe) | shield 134 s, boots 137 s, chestplate 271 s |

The line is run 13's: the iron all raw, nothing made. The fix's stop at its first 10 raw iron (two veins at once): the furnace
made of 8 cobblestone and going after 10 s, the 8 of the pickaxe, the shield and the boots smelted (the other 2 kept raw), out
after 92 s and the furnace dug back; the shield, the iron pickaxe and the boots made and put on in 4 s. In the first rep its next 12 raw
iron (the chestplate's 8) came with less than the 110 s the smelt needs left of the call's 300 s: said and not done (in run 13
the next call, at 18.72 min, would have made it at once); in the second the chestplate's iron came sooner, and a second stop
(the furnace carried since the first, set beside the bot, 90 s) put it on at 271 s. The first try of the fix smelted all the raw iron carried (`ironToSmelt`: 10), ran
out of its time with 2 in the furnace and left it there; since then the stop smelts a piece's iron alone and waits till the
load is out within the call's time. The call digs less in its time with the stops (40 and 25 of the 46 raw iron's worth against 50;
a tunnel of 34 and 19 blocks against 39): the model calls again, as run 13 did.

The wait: a room of 4 by 5 by 2 round the bot's cell in the same rock, the same kit with 20 raw iron, a program's
`mc.wait(260000)`. The body's cooking wait made a furnace and put the 20 in (done in about 200 s) in both arms.

| arm | the ingots taken out | worn at the end | when it came on |
| --- | --- | --- | --- |
| line | 20 at 206 s | nothing (20 ingots carried) | |
| fix | 12 at 133 s, 4 at 174 s, 4 at 218 s | iron chestplate, iron boots, shield (and an iron pickaxe; 4 ingots left) | shield 134 s, chestplate 137 s, boots 175 s |

In the line the pieces wait for the whole load and then for the body's quiet moment after the program (or the model's own
crafts). In run 13's numbers (39 raw iron put in at 25.90 min, the night at 30.34) the fix's order gives the chestplate at
about 27.9 min, the boots 28.6, the leggings 30.2 and the helmet 31.1.

## 5. Open

- The food gathering's judgement still counts the raw iron as cooking (the owner's word: it stays), so `mc.gatherFood` at the
  surface still waits at its furnace while the iron smelts; now each piece is made and put on as its ingots are done.
- `mc.exploreCave`, `mc.digDown` and the model's own `mc.mine` of ore make no stop: the iron they bring is smelted by the
  body between programs or in a wait, as before. A strip mine in the Nether makes none.
- A stop costs the smelt's time inside the call's 300 s: the call digs less in that time, and its want of iron is met later.

## Taken out (2026-12-16)

The owner, the same day, after the seven PC runs of pc2-tobycm10: take piece1 out again; its effects on the basic behaviour are
too uncertain and seem rather bad. The code is reverted (the commit after 1255519d); this record stays.

What the runs showed (`runs/pc2-tobycm10`, traces read, no measurement of the line against it on the same worlds):
- The full gear (stats' `gear`) at 55, 67, 68, 76, 92 and 111 minutes (pc2-04 none: a stone sword), a median of about 72,
  against about 48 for the whole runs of 2026-12-14 and 12-15; from the first ingot to the gear about 40 minutes against 15.
  The pieces came early and one by one, and the last one (mostly the helmet, or the sword) 30 to 55 minutes after the first;
  in between the model went hunting food (pc2-02: chestplate, boots and shield at 21 minutes, 31 minutes of food, the rest
  from 86).
- The stop in `mc.stripMine` began no furnace in 25 s ("no station, fuel or room to be had here") three times with a
  furnace and coal carried (pc2-01 at 66.7 minutes: a furnace and 35 coal), in a tunnel one wide; its 25 s stood the bot
  still outside a wait of its own, the standstill watch cut each call at 30 s, and each new call tried again at once: seven
  cuts in 6 minutes in pc2-01 (the model took the tunnel for blocked and dug its face by hand), one each in pc2-05 and 06.
- Not separated from it: the food hunt in cold and poor land (19 to 31 minutes before the gear in pc2-01, 02, 03) and
  little iron per tunnel (8 to 22 raw iron per 100 new cells against 45 to 49 in two winning runs, the tunnel's speed the
  same).

