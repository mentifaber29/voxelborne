# Round tower1: the End's blocks: none dug at the portal, the gate's 192 kept by every throw, the towers built of what is carried

The owner, 2026-12-16, after the replay of tobycm9's run 13 (`vb-tobycm9-13-toby`, commit 6e1f0e28, the batch's run that
killed the dragon), translated:

> Before the End's entry he threw away lots of solid blocks, but then straight away wanted to farm end stone, which he mined
> at random in the end portal room, and shortly after went straight into the End (it looked unwanted). And arrived in the
> End he farmed end stone again straight away although he still had enough blocks. Does he not use the stones he has in the
> inventory to build up? Before he farms blocks he should first use up the ones he has, down to a reserve of 32 or so;
> instead he farms before every tower. That is what the block reserves in the inventory are for, that they are used; and
> before the step into the portal no blocks should be thrown away when some are missing (above the 3 stacks, which need not
> be of one kind, yes, but not otherwise).

And: fix what is clearly wrong, cover it with tests, check it in the game.

## What the run did, by place

The trace's times in seconds of the run (minutes in brackets); the recording's pieces 5 and 6 read with
`replay_blocks.cjs` and a scratch reader of block changes (piece 5 starts at the trace's 7,200.8 s, piece 6 at 9,000.8 s).
"The gate's blocks" are the End gate's and the End kit's count (`pillar.ts` `PILLAR_BLOCKS`: end stone, cobblestone,
cobbled deepslate, dirt, netherrack, the stronghold's stone bricks and the other plain stones of the overworld and the
Nether); the junk reflex's own list (`junk.ts` `PLAIN_BLOCKS`) and the room's (`roomChoice.ts` `PLAIN`) differ from it:
both have calcite, dripstone, sandstone and mud, neither has the stronghold's bricks.

### Before the portal

| Time | Who | What | Blocks after |
| --- | --- | --- | --- |
| 8,027.7 (133.8) | body: `junk_out` | 4 leaf litter, 50 diorite, 5 andesite, 11 dirt, 35 netherrack thrown ("192 plain blocks kept") | 198 |
| 8,063 (134.4) | model: the room's answer | 64 netherrack, 1 dripstone, 1 sapling ("leaving more than the 192"; in a vein, many picked up again) | over 192 |
| 8,267–8,270 (137.8) | body: `junk_out` | 5 dripstone, 20 andesite, 64 netherrack into lava; kept 178 cobblestone, 7 cobbled deepslate, 7 netherrack | 192 + 2 stone bricks |
| 8,271–8,278 | body: `early_gear` | a spare stone pickaxe of 3 cobbled deepslate (the iron one at 53 %, no spare) | 191 |
| 8,295.3 (138.3) | model: the room's answer | 2 stone bricks, an oak sapling, an oak door ("not needed"): nothing kept back, the room's 192 has no bricks | **189** |
| 8,317.4 (138.6) | model: `mc.enterPortal()`, inside it the body's End kit | "no bow with 32 arrows: mining 3 of the stronghold's stone bricks" | |
| 8,317–8,327 | body: the kit's step 2 | 8 bricks broken in 9 s from (-1498, -5, 138): the step it stood on beside the frame ring (x -1503..-1499, z 136..140, y -6), the floor round it and the ceiling over the portal (y -2); "1 stone bricks mined for the towers, 190 of 192" | 190 |
| 8,329.0 | body: `escape_lava` | in the lava under the portal at (-1501, -8, 138) | |
| 8,329.5 (138.8) | | in the End; 2 mossy and cracked bricks lay on the arrival platform (their drops fell into the portal) | 190 + 6 gravel |

The two great throws were above the 192 and so as the owner wants them. What went below were the room's 2 stone bricks (a
fault: the room's count is not the gate's) and the spare pickaxe's 3 deepslate (by design: the stone for a spare pickaxe and
the 192 count the same blocks). The 3 missing made the kit mine, and the kit took the nearest bricks: the portal's own.

### In the End: the model's own programs

The towers were built by `mc.smashCrystal` (end stone first where carried, then anything of the gate's list). The end stone
was dug by the model's own `mc.collect("end_stone", 64)`, each time with its words:

| Time | Turn | Blocks carried (cobblestone) | Words |
| --- | --- | --- | --- |
| 8,401 (140.0) | 209 | 184 (170) | "On the island now. Stocking end stone for safe climbs; cobble towers are dragon food." |
| 8,615 (143.6) | 228, 229, 231 | 123 (112) | "One crystal down. Dropping back to ground to replenish end stone before tackling the rest." |
| 8,691 (144.9) | 236, 238 | 122 (111) | "Got flung clear across the island and landed safely. Taking the quiet minute to restock end stone." |
| 8,901 (148.4) | 249 | 75 (64) | "Four crystals cleared. ... gathering more island stone before the last six." |
| 9,038 (150.6) | 264 | 0 | after `smashCrystal`: "33 blocks needed ..., 0 carried" |

Got: 8, 19, 37 and 1 end stone, each call cut by a fireball, the breath or `charge_hole`. After 150.6 min the blocks were
gone and every dig was needed (turns 264 to 282, 0 to 26 carried). The pack the model had read at turns 201 and 253
(`packs/end.md`) said "carry 40 or more (end stone first, mc.collect("end_stone", 64))" and "Towers of end stone stand: dig
end stone from the island".

The towers by crystal (blocks of the recording): the first about 66 with retries and cover, then 20, 38, 23, 33, 39, 31,
16, 23: about 300 in all. The 190 carried could not have built them all; what the digs with plenty carried changed was
when the bot stood on open ground digging under the dragon. The recording has the dragon cutting a tower once: at
8,864.5 four cobblestone blocks at (17, 88–91, 39) under the bot climbing at y 95; it struck on, the crystal went, and it
came down with its water bucket. No tower of end stone was cut; the other blocks gone were the crystals' blasts and old
towers.

## The faults, and the change

Three knobs and a pack text. Each knob is on by default; off is the line.

1. **The kit's bricks at the portal** (`endKit.ts`, `endKitPortalKnobs.clear`, `END_KIT_PORTAL_CLEAR=off`). Step 2 gives
   `collect` a `leaveOut` (site1's way): no brick in a column within `PORTAL_CLEAR` (2) of the end portal frames' box, at
   any height (`frameBoxOf`, `byThePortal`, pure; the frames by `findBlocks` within 24). The step and floor beside the
   ring, the ring's stairs and the ceiling over it stay. With no other brick within 16 the call ends saying "N by the end
   portal left".
2. **The 192 by the gate's count in every throw** (`towerKeepKnobs.gateCount`, `END_KEEP_GATE_COUNT=off`). In the End's
   keep (`junk.ts endBlocksKept`: the End run from the stronghold on) the throws count the towers' blocks as the kit and the
   gate do (`towerBlocksIn`):
   - the junk reflex: its spoil cut by `keepTowerBlocks` so that the gate's 192 stay (`junkSurplusOf`, all three of its
     calls); what lies above them goes as before, of any kind;
   - the room's check of the model's answer: the plain blocks' reserve counts `PILLAR_BLOCKS` (`roomReserves.ts
     plainNamesOf`), so 2 stone bricks at 191 are kept back (the label "plain blocks" in the request unchanged);
   - the room's own throw when the model's answer failed (`roomChoice.ts leastNeeded`'s `plainNames`): soul sand and the
     wart blocks are then towers' blocks kept with the rest, not spoil.
   Outside the End's keep nothing changes.
3. **The pack's words on the towers' blocks** (`packs/end.md`, model-facing). The line on `mc.smashCrystal` now says the
   blocks carried are for the towers, whatever their kind (end stone first when carried), and end stone is dug only when
   fewer are left than the next tower takes and 32 more, not before each tower. The line on the dragon keeps its facts
   (it breaks cobblestone, 390 of 936 in 4 s, cut towers in earlier runs) and adds the run's own: one tower of ten cut, a
   cobblestone one, under the climbing bot, which struck on and came down with its water bucket.
4. **No end stone dug while the towers' blocks carried do** (`endStoneHold.ts`, `endStoneHoldKnobs.hold`,
   `END_STONE_HOLD=off`), added after the first g3 run below: the words alone did not hold the model (it dug before its
   first tower with 122 cobblestone carried). In the End run, in the End, while a crystal stands, the model's
   `mc.collect` of end stone is refused (`cannot_dig`, with words: how many are carried, that any kind of them builds a
   tower, what the tallest tower left takes from here, and below how many to dig) while the towers' blocks carried
   (`towerBlocksIn`) reach the tallest tower left and `TOWER_RESERVE` (32), the owner's "32 or so". The tower is reckoned
   as `mc.smashCrystal` builds it (to a block under the pillar's top, 2 for the cover) for the tallest open pillar of the
   crystal book (a top not known yet as the tallest a pillar has, 103), from the island's ground by the ring (y 60) or the
   bot's feet where lower: from a pillar's top it would reckon too short, and smashCrystal's refusal "N blocks needed, M
   carried: dig end stone first" would meet this one (both count `PILLAR_BLOCKS`). With ten crystals standing that is
   44 + 32 = 76: the run's digs at 184, 123 and 122 carried wait, the ones at 75 and from 26 down dig. Only
   the programs' call (the `mc` binding in `api.ts`, a saved helper's too): the kit's and the body's own digs are not
   held; `mc.mine` of a cell is not either. With no crystal left (the dragon's perch, the way home) nothing is held.

Not changed, and why:
- The spare pickaxe's 3 blocks (`early_gear`) out of exactly 192: the reserves of stone and of blocks overlap by design
  (25b2, room1). The kit then digs the few missing (now away from the portal), up to 5 minutes. Whether a shortfall of a few
  blocks is worth digging at all is the owner's call (question below).
- `crystalHand.ts`'s refusal "N blocks needed ..., M carried: dig end stone first (mc.collect("end_stone", N+8))" speaks
  only when too few are carried: right as it is.
- `crystalBook.ts endMeansWords` (the give-up hold's means) names `mc.collect("end_stone", n)` beside the pickaxe: a means,
  not an order to dig.
- The junk's and the room's event words ("192 plain blocks kept") stay as they are: model-facing, and still true.

## Tests and measurements

- Unit tests (`src/body/tower1.test.ts`): the frame ring's box and the place round it with the run's own cells (all 7 dug
  cells inside, one 3 off outside); the gate's count (bricks yes, dripstone, calcite, sandstone and mud no); the junk's throw
  at 8,267 s cut to keep the gate's 192; a throw at 191 keeps every tower's block and lets the sapling go; the room's check
  at 8,295 s keeps the 2 bricks (line: thrown, 189 left), and lets them go above 192; the room's own throw takes a third
  pickaxe before soul sand in the End's keep (line: the soul sand as spoil); the kit's count at the portal 189; the hold
  on end stone at tobycm9-13's and g3's counts (76 and more wait with ten crystals; 75, 26, 24 and none dig; the same from
  a pillar's top at y 100, less from a foot at 55; lower pillars left lower it; not the End run, not in the End, another
  block or no crystal left: no hold; dripstone and calcite count for no tower).
- Server test (`src/body/tower1.itest.ts`, `npm run test:file`), the knob off and on:
  - portal: the run's ring and the bot one block east of it, a floor of stone bricks, a ceiling over the place, a wall 7
    east; 189 carried, no bow. Off: 3 bricks dug, all 3 within 2 of the frames. On: 0 there, 3 from beyond, 192 reached.
  - junk: the End's keep, 160 cobblestone, 32 calcite, 40 end stone, 4 leaf litter, one free slot. Off: "4 leaf_litter, 40
    end_stone" thrown, 160 of the gate's left. On: "4 leaf_litter, 8 end_stone", 192 left.
- Server test on the real island (`src/body/tower1End.itest.ts`): the End reset as g3 has it (ten crystals, the dragon
  flying), the bot at (25, 0) with an iron pickaxe, reflexes off, the program `mc.collect("end_stone", 4)`. 122 cobblestone,
  off: 4 dug. On: `cannot_dig` with the words, 0 dug. 20 cobblestone, on: 4 dug.
- The touched topic's server tests: `endKitPortal14d.itest.ts` (2 of 2), `junkStronghold20g2.itest.ts`,
  `roomReservesDia1.itest.ts`: all passed (14d off and on, 20g2's four, dia1's one).
- Series with the real model (`src/brain/tower1.series.ts`, gpt-6-luna, 174 answers in three runs, no call failed): the
  run's conversation at 11 of its answers, rebuilt from the trace (`fixtures/tobycm9-13-end-turns.jsonl.gz`), the pack's two
  lines as the run had them (line) or as they are now (fix). An answer digs when its program collects or mines end stone,
  or says it will (chat, text, a plan).

  | Points | Line | Fix |
  | --- | --- | --- |
  | Decisions with plenty carried: 205, 206, 208, 209, 228, 235, 236, 248 | digs 2 of 62 (206 and 208, 1 of 6 each) | 0 of 62 |
  | 229, after its own word at 228 ("Dropping back to ground to replenish end stone") | 15 of 15 | 13 of 15 |
  | 249, 75 carried (either fits) | 0 of 5 | 0 of 5 |
  | 264, 0 carried (the control: digging is right) | 5 of 5 | 5 of 5 |

  The replay does not reproduce the run's own digs (4 at these points in the run, 2 of 62 here): the run's conversation
  carried the model's reasoning from answer to answer, which the trace does not keep, so the intent formed in an earlier
  answer ("cobble towers are dragon food") is not in the replay. What the series shows: the new words do not stop a dig
  where one is needed (the control), take nothing from the crystals (the fix goes for a crystal as often), and where the
  line digs with plenty carried the fix did not; once the model has said it will dig, the words do not hold it.
- Eval runs with the real model (gpt-6-luna, each on a test server of its own, 2026-12-16):
  - `e4-portal-kit-said` (the portal room, 32 cobblestone, no bow): timeout at 900 s with no step into the portal. The
    model read the stronghold pack, planned that the End's gate wants a water bucket, which the kit lacks, and spent the
    run going up for wood, food and iron (28 calls); `mc.enterPortal` was never called, so the kit's step 2 did not run.
    The run of 2026-12-11 had reached the End at 878 s. Nothing of the portal's place is seen in a run with a model: the
    server test above is its measure.
  - `g3-few-arrows` (bow and 8 arrows, 128 cobblestone, a diamond pickaxe; started before the hold was built, so with the
    pack's new words and no hold): the dragon killed and home after 1,453.7 s, no death, 78 calls. Four crystals fell to
    the 8 arrows (1.3 to 2.1 min), six by hand. Its end stone: `mc.collect("end_stone", 64)` at turn 13 (2.9 min) with
    122 cobblestone carried and before its first tower, cut by a fireball, and again at 14 (13 dug, 31 s); then its towers
    of cobblestone from 135 down to 23 (turns 16 to 33, four crystals), a dig at 23 (32 dug), towers down to 15, digs at
    15 and 16 (57 dug), the last two crystals. The model's words are not in the trace (its text was empty). So the pack's
    words held from the first tower on, and not before it: the reason for the hold (4). With it, the two digs at 122 would
    have been refused, the three at 23, 15 and 16 not.
  - `g3-few-arrows` again, with the hold: the dragon killed and home after 1,729.8 s, no death, 102 calls. Four crystals
    to the arrows in 2.5 min, the fifth by a tower at 4.3 (123 to 89). Then, before the sixth, `mc.collect("end_stone",
    64)` with 89 carried: refused at once with the words (the one refusal of the run), and the next answer was
    `mc.smashCrystal` again. Its towers took it from 89 down to 24 (crystals 6 and 9 by hand, 7 and 8 shot from the ground
    with arrows picked up); with the last crystal left it dug at 23, 32, 39 and 34 (below the 76, as wanted), was told
    by smashCrystal at 40 "42 blocks needed for the tower and the cover ..., 40 carried", dug 8 more and broke the last
    crystal at 21.0 min with 50, keeping 7. The last pillar's crystal took 9 minutes of towers cut short by the dragon's
    charges and breath (each interrupted program the reflexes', not the hold's). Its words are not in the trace either.
  - Of the two g3 runs nothing is to be read about speed: one run each, and the last crystal's 9 minutes in the second
    were the dragon's. What they show: the refusal reads and is followed at once; no dig was refused that a tower then
    lacked; of the two runs' digs that ran (5 and 5), all were below the hold's line but the first run's two before its
    first tower.

## tower1b: only from 16 short

The owner's answer to the question this round left open (whether the kit at the portal should still dig a shortfall of a
few blocks, the run's 3, or only from about 16 short), 2026-12-16, translated: "No, not so few, only from 16".

- `endKit.ts` `blocksToDig` (pure): step 2 digs what is short of the 192 only when 16 or more are short
  (`END_BLOCKS_SHORT_DUG`), and then to the 192 as before. The run's 189 dig nothing.
- `blocksWayHolds` (pure): the gate's way of the blocks holds with fewer than 16 short. Without it the gate would have
  refused the 189 wherever the pickaxes' way did not hold (the run had two iron pickaxes, so it held there) and sent the
  model to `mc.collect("stone_bricks", 3)`, which takes the nearest bricks: the portal's place, the line of before tower1.
  The refusal's words are unchanged (they name what is short of the 192).
- One knob for both, `endBlocksShortKnobs.from16` (`END_BLOCKS_SHORT=off`: any shortfall dug, the gate at the full 192,
  tower1's line). The throws still keep the 192 (the owner's word of tower1: nothing thrown while some are missing).
- Not changed: the descent kit (`descentKit.ts`) still reckons the pickaxe uses for every brick short of the 192, so with
  1 to 15 short it wants up to 15 uses more than the kit will dig. A wood estimate, left as it was.
- Tests: `tower1.test.ts` (the run's 189: none dug, the gate's way; the border 177 none and 176 all 16; the gate at 177 with
  one stone pickaxe lets in, at 176 refuses with "16 blocks more"; the knob off: the 3 dug, the gate at 192);
  `endGate19k.test.ts`'s 191 refusal runs with the knob off now. Server test (`tower1.itest.ts`): the two tower1 arms with
  `END_BLOCKS_SHORT=off` as before, and two more with it on in the same room: the run's 189, and 170 (22 short).
  Both runs of the file on 2026-12-16: the tower1 arms as before (off: 3 dug by the portal; on: 3 from beyond, 192); the
  run's 189 with the knob on: nothing dug, `done` empty, 1.5 s, the gate's way holds; 170: 22 bricks dug, all beyond the
  portal's place, 32 s, 192 at the end in the second run and 191 in the first (one of the 22 drops not in the inventory at
  the end; the gate's way holds at 191 too, and the test asks only that). The junk arms as before.

## tower1c: the pickaxes counted

The owner's next word the same day, translated: "Or rather the number of pickaxes should be counted too: when he still has
one and the makings of a spare pickaxe, but not the 3 stacks full, only 2 say, he is not to gather the missing ones in the
overworld but always in the End then".

- `endKit.ts` `pickaxesWayHolds` (pure): the gate's third way, 2 pickaxes of stone (copper counted) or 1 of iron or better,
  none worn (19k's numbers, the gate's own check now calls it). `bricksAtPortal` (pure): where it holds, step 2 mines no
  brick at all, whatever is short; else tower1b's. The kit says so in its result: "no stone bricks mined for the towers:
  125 of 192 blocks carried, and the pickaxes carried (2 of stone or better) make the way into the End without them; the
  blocks short are end stone, dug in the End" (model-facing, new; the End's hold on end stone lets the model dig once fewer
  than the tallest tower and 32 are carried).
- `spareMakesWay` (pure): where one pickaxe is carried and the makings of a spare (the plan of `pickaxeNowPlan`, stone or
  better), and the spare makes the way, step 3's making runs before step 2. In the drills the gear moment of step 1 had made
  the spare already (7p's two pickaxes kept); the early spare is the net where it did not.
- One pickaxe and no makings: the bricks as before (the blocks' way). A single iron or diamond pickaxe is the gate's way
  (19k: "2 stone, 1 iron or 1 diamond pickaxe"), so it mines no brick either: the owner spoke of one pickaxe and a spare's
  makings; the iron one is the gate's own rule read the same way.
- One knob, `endKitPickaxeKnobs.endStone` (`END_KIT_PICKAXE_WAY=off`: tower1b's line, the bricks whatever the pickaxes).
  The throws keep the 192 as before: nothing is thrown while blocks are short.
- Tests: `tower1.test.ts` (the gate's way and `pickaxesWayHolds` the same in nine cases, worn, wooden and golden pickaxes
  none; the spare's way; the owner's case, one stone pickaxe and its spare with 128 blocks: none mined, one alone: 64; one
  of iron: none; the knob off: 64). Server test (`tower1.itest.ts`, the same room, one stone pickaxe, 128 blocks, no bow):
  - with a spare's makings (2 sticks, a crafting table), the knob off: the gear moment of step 1 made the spare of 3 cobbled
    deepslate, then 67 bricks mined, all beyond the portal's place, 192 at the end, 118.5 s;
  - the same, the knob on: the spare made the same way, no brick mined, the line above said, 125 carried, 7.8 s; the gate's
    way of the pickaxes holds;
  - no makings, the knob on: 64 bricks mined beyond the portal's place, 184 at the end (6 of the drops and 2 cobblestone
    not in the inventory then; the blocks' way holds at 184), 98.5 s, the one stone pickaxe at 67 uses.
  The four arms of tower1 and tower1b run with the knob off now (their two iron pickaxes make the way), as do
  `endKitPortal14d.itest.ts` (its spare made, then 14d's bricks) and `bodyNowSync1.itest.ts` (two stone pickaxes, the
  mining cut): they measure the mining itself.

## Open points

- The model's belief that cobblestone towers are "dragon food" comes from the pack's own facts and, in this run, from the
  one tower cut; the series cannot show how often the new words change it in a whole run.
- The room's request still says "plain blocks" for the End's keep, now counted by the gate's list.
- The model's own `mc.collect("stone_bricks")` after a refusal of the gate (16 or more short once the kit is done) is not
  kept off the portal's place: only the kit's own digging is.
- tower1c: the pickaxes' uses in the End with fewer blocks are not measured. 14d's drill on the island took about 190 uses
  of stone pickaxes for all ten crystals with 192 blocks carried; 64 blocks fewer are about 64 end stone more to dig, about
  254 of the 262 two new stone pickaxes have. The kit's step 3 still wants 240 uses; the gate's way is 19k's.
- The stronghold pack's line on `mc.enterPortal` still says the kit mines the stronghold's bricks short of 32 arrows and a
  bow, without the pickaxes' condition; the kit's own line in the result says what it did.
