# carry1: the crafting table's hole dug by hand when no pickaxe is carried

Round of 2026-12-16, on `main` at 122b51a4 (worktree `.worktrees/carry1`, branch `carry1`), while seven paid whole runs of the
owner (pc4-tobycm10) played on test servers 1 to 7: pc4-02's trace was read, nothing of theirs was touched.

The owner's word (2026-12-16, translated): "start a round where 2 things get dealt with. putting stuff into chests is to be
completely locked in the end run, so this skill should not be possible. besides, for a crafting table he may also hack a hole
by hand so he can place it".

The owner's second word, the same day, after the first commit (translated): "placenearby may also place the crafting_table,
making room by digging by hand. yes, to be able to place the crafting table the body may dig for a long time". So
`mc.placeNearby("crafting_table")` has the same last way (section 2), and the hand's dig of 7.5 s in stone and 15 s in
deepslate before a craft is the owner's yes: nothing was changed for it.

**Part 1 dropped.** The first part (no `mc.deposit` in the End run) was dropped on the owner's word the same day ("don't
remove mc.deposit from the end run after all, I want to solve this differently"): nothing of it was written, and
`storage.ts`, `roomFood.ts`, `bowKit.ts`, `stash.ts` and `src/build/supply.ts` are as on `main`. This round is the second part only.

Files: `src/body/placeRoom.ts` (the header's paragraph, `tableHoleKnobs`, `tableHoleByHand`), `src/body/cook.ts` (`nicheCell`'s
`hand`, `ORE`, `tableHoleCell`: the hole's cell for both ways), `src/body/crafting.ts` (`setDownStation`'s last way),
`src/body/blocks.ts` (`MineOptions.handHole`: no `pickaxeFirst` for that dig; `placeNearby`'s last way), `src/body/pickaxePlan.ts` and `src/body/pickaxeFirst.ts` (`pickaxeMadeFor`: the block a pickaxe is
being made for is no niche), the unit test `src/body/tableHoleCarry1.test.ts` (new), the server test
`src/body/tableHoleCarry1.itest.ts` (new), this record, the roadmap's entry.

## 1. The case

**pc4-02** (`z1-complete-minecraft`, vanilla perception, 2026-12-16, `runs/pc4-tobycm10/pc4-02/`, the run still going when it
was read). The times are minutes of the trace.

- 74.20: the model's `mc.digDown(16, { maxSteps: 100 })` from y 64, a stair one wide down through stone and diorite
  (`dripstone_caves`). The iron pickaxe was at 0.54 of its uses at 73.57; it wore down step by step and broke at 75.97 at y 18.
  It was the only pickaxe: at 67.02, at the surface with no free slot (junk_out at work), the model's own `mc.deposit` had put
  its stone pickaxe into a chest it set there, with 180 cobblestone, gravel, dirt and the like ("First job is getting the dead
  weight off my back").
- 75.98: the stair's next dig wanted a pickaxe. `pickaxe_first`: "dig stone on the way down: no pickaxe carried, a
  stone_pickaxe of 3 cobblestone (the crafting table carried set down and taken back) could not be made (no spot beside the bot
  to set the crafting_table down that leaves the way open (no room to be made beside the bot for the crafting_table: no side
  with solid ground under it whose cells can be dug (water, lava, a drop or stone and no pickaxe), nor a floor to dig one
  down))". The program ended after 107.1 s with `missing_tool` (stone). The same second `early_gear` failed the same way.
- Carried then: 106 cobblestone, 42 jungle logs, 6 oak planks, 2 sticks, a crafting table, full iron armour; no pickaxe. The bot
  at (-599.5, 18, 475.3) at the stair's foot, the blocks in sight stone and diorite.
- 76.05: the model's `mc.craft("stone_pickaxe")`: `cannot_place`, the same words. 76.36 and 76.59: its `mc.place` of the
  table at (-600, 18, 475), the dirt under the bot's feet (the bot then at y 19): "occupied by dirt", the second time after
  an `mc.mine` of that dirt. 76.60: `early_gear` failed again.
- 76.71: the model's `mc.pillar(20)` dug the stone over the head by hand (the owner's exception for digging up out of a hole),
  `pickaxe_first` refused every 8 s or so. At 78.50, at y 32, a side cell was free: the stone pickaxe made in 7.8 s, the table
  set down at (-599, 32, 475) and taken back; the pillar ended at y 39 after 118.4 s, and `early_gear` made a spare at 78.69 to
  78.80. From the failure to the pickaxe 2.5 minutes and five model calls (76.05 to 76.71).

Why: `setDownStation` (`crafting.ts`, 6s) sets the table on a free cell within 3 that is not in a passage one wide, else into a
niche beside the feet (`cook.ts` `nicheCell`, 6l), else into a room it makes (`placeRoom.ts`, 14w). In the stair the free cells
were the way's; the niche and the room take a block that wants a pickaxe only with a pickaxe carried. So with the last pickaxe
broken in rock, the table could go nowhere, and the pickaxe it was wanted for could not be made: a loop with no way out but
climbing.

## 2. The change

The owner's rule until now: never dig stone by hand for want of a pickaxe (exceptions: digging up out of a hole, snow). The new
exception, as narrow as the word: the hole a crafting table is set into.

- **`setDownStation`'s last way** (`crafting.ts`). After the free cells, the niche of before and the room (all as on `main`,
  untouched), for a crafting table with no pickaxe carried (`tableHoleByHand`): a niche beside the feet in a block that wants a
  pickaxe, dug by hand, the table set in. The table is taken back by the craft as before (by hand: a crafting table drops
  itself), so a hole one block deep stays beside the feet.
- **Which block** (`nicheCell(look, feet, pickaxe, hand)` with `hand`: `cook.ts`). The niche's rules of 6l all hold: a cell
  beside the feet or the head, every other side of it a full block, no liquid touching it, nothing over it that falls, nothing
  a player keeps or opens; hardness 3 at most (stone and diorite 1.5, about 7.5 s by hand; deepslate 3, about 15 s). With
  `hand` the cells are only those of a block that wants a pickaxe (the empty niches and the soft blocks are the line's
  niche's, tried before), and never an ore (`ORE`, `_ore$`: its drop would be lost). The feet's level first.
- **`mc.placeNearby("crafting_table")`'s last way** (`blocks.ts` `placeNearby`, the owner's second word). After its free
  cells, the niche of before and the room (as on `main`), the same hole by hand and the table set in; after that it is a
  table `mc.placeNearby` put down as any other (the kit takes it back after its use, `crafting.ts`); not where the caller's
  rule refuses it (site1's `refuse`). Both ways ask `cook.ts` `tableHoleCell`: the
  rule (`tableHoleByHand`), `nicheCell`'s `hand` on the bot's world, the block a pickaxe is being made for passed over.
- **No pickaxe made for that dig** (`blocks.ts` `MineOptions.handHole`). `mine` makes a pickaxe first for a block that wants
  one (`pickaxeFirst`, 9f); the table's craft is mostly that pickaxe, so the hole's dig skips it, with `allowNoDrop`.
- **Not the block the pickaxe is for** (`pickaxePlan.ts` `pickaxeMadeFor`, set by `pickaxeFirst` while it makes one). Where
  `pickaxeFirst` asked for the pickaxe for a block beside the feet (a model's `mc.mine` of the stone ahead), the hand's niche
  passes that block over: dug for the table, the dig that asked would find it gone.
- **Knob**: `tableHoleKnobs.hand`, `CARRY1=off` the line.

Unchanged, the owner's rule kept: a furnace (and every other station, and every other item of `mc.placeNearby`); the room of
14w (`roomPlan`: its cells and the short hole's floor); the niche of before in both ways; the cook's (`cook.ts` `nicheFor`,
`placeStation`); `castFind.ts`'s
`digNiche` and the strip mine's table into the shaft (`stripMine.ts`), which dig with a pickaxe; every other dig. No
model-facing text changed (the error's words are the same where nothing will do).

## 3. Tests

- Unit (`src/body/tableHoleCarry1.test.ts`, 6 tests): `tableHoleByHand` (a crafting table with no pickaxe; not a furnace, not
  with a pickaxe, not with the knob off); pc4-02's stair in `nicheCell`: the line none, the hand the cell ahead at the feet,
  diorite and deepslate too, obsidian not; never an ore (a side cell instead; ore all round: none); lava, gravel over, a cave
  beyond: none; with `hand` only the hand's cells (no empty niche, no soft block, none with a pickaxe); `roomPlan` still takes
  no stone by hand; `tableHoleCell` on a fake bot (the cell ahead; none for a furnace, with the knob off or a pickaxe carried;
  the side cell while a pickaxe is being made for the one ahead).
- Server (`src/body/tableHoleCarry1.itest.ts`, section 4), and the server tests of the topics touched (section 4.2).

## 4. Measured on the server

### 4.1 The drill (`src/body/tableHoleCarry1.itest.ts`)

pc4-02's place in the sky arena: the box filled with rock, a stair one wide going up to the west (three steps, each three high),
the bot at its bottom at (8200, 204, 8200) with the way behind it open and rock on the other sides; a crafting table, 3
cobblestone and 2 sticks carried, no pickaxe. The arms: `tableHoleKnobs.hand` off (the line) and on (the fix), 2 reps each, on a
test server the runner made (`npm run test:file`). The first five cases passed 20 of 20 with the first commit; with
`mc.placeNearby` (second commit, the hole's cell from `tableHoleCell` for both ways) the whole file ran again: the 20 tests of
the first five cases and the furnace case's 2 passed, the numbers the same to 0.3 s, and the placeNearby case (its first assertion
wrong: the kit takes the table back at the program's end) 4 of 4 when run again with that assertion right.

| case | how the pickaxe is wanted | line (2 of 2 each) | fix (2 of 2 each) |
| --- | --- | --- | --- |
| digdown, stone | the model's `mc.digDown(y - 2, east)` (pickaxe_first, 9m) | `missing_tool` at once; pickaxe_first "could not be made (no spot beside the bot to set the crafting_table down ...)", pc4-02's words | the niche dug by hand ahead at the feet, the pickaxe made in 13.4 and 13.3 s, the table taken back; the stair at its target, 18.3 and 18.2 s in all |
| deepslate | the same in deepslate (hardness 3) | `missing_tool` (deepslate) | the pickaxe in 21.0 s both times; 28.5 s in all |
| gear | `early_gear` in a quiet moment (reflexes on, no program) | "no spot beside the bot ...", no pickaxe | the stone pickaxe made and the table back 13.4 s after the reaction began (rep 2: began at 0.3 s). Rep 1 began only at 58.9 s: early_gear's own wait after the two failures of the line arms before it (`gearAgainAfter`, 30 s then 60 s, the same bot), then 13.6 s |
| craft | the model's `mc.craft("stone_pickaxe")` | `cannot_place`, the same words as pc4-02's at 76.05 | made in 13.5 and 13.4 s, the table taken back at the program's end |
| nearby | the model's `mc.placeNearby("crafting_table")` (second word) | `cannot_place`: "no spot nearby took the crafting_table: no room to be made beside the bot ..." | set into a niche dug by hand ahead at the feet in 13.0 to 13.2 s (the kit's take-back at the program's end included), the table carried again, the stair open |
| furnace | `mc.placeNearby("furnace")`, the knob off and on | `cannot_place`, no stone dug | the same: `cannot_place`, the six cells beside still stone (only the crafting table) |
| mine | the model's `mc.mine` of the stone ahead at the feet (pickaxe_first) | `missing_tool` | the niche beside (+z), not the block mined (`pickaxeMadeFor`); the pickaxe in 13.5 and 13.4 s, then the stone mined with it and its cobblestone picked up; 14.8 and 14.7 s |

In every rep of the fix the stair's cells stayed open (the table taken back from its niche), and the hand's dig of the stone took
about 8 s of the 13.4 (stone 7.5 s by hand, deepslate 15). The line never gets the pickaxe in the drill: in pc4-02 only the
model's climb out by hand found a free side cell, 2.5 minutes and five model calls later.

### 4.2 The topics' server tests

Each with `npm run test:file`, one at a time, on a test server of its own: `stationCraft.itest.ts` (6s and 6l: the table and
the furnace where the bot is, the niche in a tunnel with a pickaxe, `mc.placeNearby`'s niche) 8 of 8; `keptKit7p.itest.ts`
(early_gear's spare pickaxe and armour) 4 of 4; `pickaxeHold9m.itest.ts` (a pickaxe made inside the hand's own hold, digDown,
walks, mine) 10 of 10; `pickaxe9f.itest.ts` (pickaxe_first with logs, stems, blackstone, cobblestone, nothing and z7b-s6's kit, a walk and a mine each) 24 of 24.

With `mc.placeNearby` (second commit), its server tests on one test server of their own: `stationCraft.itest.ts` 8 of 8 again
(its tunnel niche of `mc.placeNearby` with a pickaxe), `siteRules.itest.ts` 9 of 9 (site1's `refuse`), `spawnCell.itest.ts` 4 of
4, `headBlock7i.itest.ts` 4 of 4, `netherrack20b2.itest.ts` 1 of 1 (its default case); and `body.itest.ts` whole, 92 of 92
(among them "placeNearby puts a block on free ground within reach").

## 5. Open

- A crafting table's craft in a reaction (`early_gear` in a quiet moment) now spends 7.5 s (15 s in deepslate) digging by hand
  before the craft; the reaction's own gates are as before. The owner's yes (second word): the body may take long digging.
- The digDown that wore the last pickaxe to nothing made no spare before it broke, and the model had put its stone pickaxe into a
  chest at 67.02 to make room: neither is this round's.
- No run with a model: the model's own tries in such a place (pc4-02's `mc.place` under its own feet, `mc.pillar`) are not
  measured; the body now makes the pickaxe before the model's turn.
