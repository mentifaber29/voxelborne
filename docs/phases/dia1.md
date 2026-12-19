# Round dia1: diamonds carried become gear before any are thrown out; the room keeps the reserves (z22a)

Branch `rework/phase-dia1` from main `69573e66` (the whole 21 series merged), worktree `.worktrees/dia1` (`.env` copied,
`node_modules` a junction). Server tests on a test server of its own (`npm run test:file -- --keep`), one job at a time, each
after the CPU gate (`tools/coordinator/gate.mjs`), beside six whole eval runs and the 21g2 round; part two's waited for the gate
until its fix on main (`4f78950e`: the probe in a fresh process). The real-model series ran with the shell's
`OPENAI_API_KEY` unset (`env -u`), so that `.env`'s key is read. Scratch, not committed: the session's scratchpad `dia1/` (the
trace scripts `rtypes.py`, `rooms.py`, `tl.py`, `inv.py`, the edit scripts, the server tests' and the series' logs).

## The owner's word (2026-12-07, translated)

> The body also seems to throw away diamonds when tidying up (server 1). Technically that is not wrong, since you don't need
> them in the end run, but if you already have some from finding them on the side, you should use them. So the body should,
> as far as possible, craft them automatically by making a sword or pickaxe or upgrading armour. Above all, when the model
> wants to throw such things away, it should upgrade its gear automatically first, as far as the diamonds go, and throw the
> rest away for all I care.

## 1. The case

z22a (test server 1, snapshot of main `69573e66`, vanilla perception), `run-01.jsonl` of
`snaps/snap-69573e66/runs/z22a/2026-12-07_z1-dragon-from-nothing_brain`. The bot is at y -54 in
`mc.stripMine({ want: { lava: true } })` (lava for the cast), in full iron with an iron pickaxe, an iron sword, a stone pickaxe,
three shields, a crafting table, 10 oak logs, 19 planks and a stick.

| min | what |
| --- | --- |
| 76.21 to 78.63 | the strip mine finds diamonds: 1, 3, 6, 7 carried |
| 79.28 | the program ends (`ok`, 305 s) |
| 79.29 to 79.40 | `early_gear`: "one pickaxe (iron_pickaxe, 30 %), no spare: a stone_pickaxe made", the table set down and left standing |
| 79.40 | the next `mc.stripMine` starts (the model's call came at 79.355, while the reaction ran) |
| 80.61 | a room request at the need (2 free): the model names tuff 1 and gravel 4 |
| 80.74 | a room request ahead (3 free, 6 wanted): the answer names diamond 7, tuff 22, cobbled_deepslate 7 ("These are not used by the goal, plan, base kit, or pack kit lines") |
| 83.05 | the need (2 free) throws by that answer: "threw out 7 diamond, 22 tuff, 7 cobbled_deepslate" |
| 83.39 to 84.40 | more diamonds: 1, 3, 6, 8, 9, 10 |
| 84.43 | the program ends; `early_gear` again (a spare stone pickaxe), 84.52 the next `mc.stripMine` |
| 84.66 | a room request ahead (the answer names the 10 diamonds) |
| 86.23 | the need throws by it: "threw out 11 diamond" ("Diamonds are not used by the goal, any plan step, the base kit, or the read pack lines") |

18 diamonds went, none became gear.

## 2. The cause

Three things together:

1. **No rule made diamond gear but a sword.** 7a's better sword (`betterSword.ts`) makes a diamond sword between programs of the
   diamonds beyond what "the kit still missing" needs (`kitNeeds`: a diamond pickaxe's 3 while none of diamond is held). No
   rule made diamond armour or a diamond pickaxe; the early gear (`earlyGear.ts`) wears and makes iron and leather, not diamond.
2. **The two quiet moments with diamonds went elsewhere.** Both gaps between programs with diamonds carried (79.28 with 7,
   84.43 with 10) went to the early gear's spare stone pickaxe, ahead of the better sword in the reflex tick, and the model's
   next program started the moment it let go (the call was already waiting: `Body.settled` lets a program start once the
   reaction ends). One quiet chore a gap: 7a's sword never got a turn. With 7 diamonds it would have made one (7 - 3 = 4).
3. **The room asked the model about them and threw what it named.** The room's request (`makeRoom.ts` `requestOf`, the advisor
   `src/brain/roomAdvisor.ts`) shows every stack; nothing in it or in the kit lines says what diamonds are for, so a model that
   is told to free slots of what the goal, plan and kit do not use names them. `throwOrder` (`roomChoice.ts`) keeps only the
   End run's rods, powder, eyes and pearls. Both throws were inside a program (the need of `mc.stripMine` with an answer asked
   ahead), where no gear could be made: the strip mine's one-wide tunnel at y -54, the table carried.

With the change (section 3) z22a's moments would have gone so: at 79.28 (7 diamonds; 10 logs, 19 planks, a stick and a table
carried) the diamond gear first in the tick, the model's waiting program after it: the boots and the sword (6; 1 left, which the
ahead answer at 80.74 may name). At 84.43 with 10 (11 if the last one stayed) the chestplate (8; 2 left), or the chestplate and
the pickaxe (11, 4 sticks of 2 planks first). The diamonds found inside a call are held back from its room needs till then.

## 3. The change

### 3.1 Diamond gear between programs (`diamondPlan.ts` pure, `diamondGear.ts` acting)

- **When**: betterSword's rule of when, in the reflex tick before the room's chore (8j) and so before the early gear and the
  better sword: no program (`host.busy`), no fight, the hand free, on the ground, out of water, not riding nor using an item, no
  blaze-cage phase, nothing near by gearDanger's rule (`gatherDanger`, `choreCut`); looked at every 5 s; a failure waits as the
  better sword's does (30 s doubling to 4 min); a death forgets the failures. A quiet chore (`QUIET_CHORES`: cut at once by a hurt
  or a mob at hand), kept out of a shrieker's reach and of the warden's flight like the better sword (`SHRIEKER_KEPT_OUT`,
  `WARDEN_CHORES`).
- **The order** (`DIAMOND_ORDER`): the boots (4), the sword (2), the chestplate (8), the leggings (7), the helmet (5), the
  pickaxe (3). A piece is open while nothing of its kind of diamond or netherite is held, worn or carried. The diamonds go to the
  open pieces in the order; one they do not cover is passed over for a cheaper one after it (`diamondsCover`), as far as they go.
  Why this order (the brief's recommendation: the most protection and use per diamond for a run to the dragon, the armour worn
  most, the pickaxe little):
  - Armour in Java: a hit of d is cut by min(20, max(a/5, a - 4d/(t + 2)))/25 (a the points, t the toughness). Full iron is
    15 points and no toughness; a diamond piece brings 2 toughness and a point or two. Toughness counts in the heavy hits that
    end runs (a wither skeleton's or a blaze's, a creeper's blast, the dragon). A hit of 8: full iron cuts 12 % (7.0 taken);
    with diamond boots 32 % (5.4); boots and chestplate 51 % (3.9). One piece alone over full iron: the boots (4 diamonds),
    the helmet (5) and the leggings (7) each give the same 32 %, the chestplate (8) 36 %: the boots first, per diamond the best.
  - The sword next: 2 diamonds for 7 damage against 6 (a wither skeleton's or a blaze's 20 health in 3 hits against 4, an
    enderman's 40 in 6 against 7), 1561 uses against 250.
  - Then the chestplate (8: the most points, worn everywhere), the leggings (7), the helmet (5: per diamond better than the
    other two outside the Nether, but in the Nether the golden one is worn, the owner's rule, so it protects only in the
    overworld and the End, and the Nether is where the heavy hits come), the pickaxe last (3: obsidian is cast, not mined; it
    is the obsidian frame's last resort, and a spare beside the iron one).
- **What is made, and how** (`diamondGearPlan`): a sword and a pickaxe only with wood for their sticks (the sticks carried, else 4
  of 2 planks, else of a log's planks first: as betterSword gets them); a table to hand (near, carried, or the wood for one:
  crafting.ts sets it down or makes it, 9i: kept standing between the crafts, taken back after the last); room as it goes (a piece
  takes a slot unless it uses the last diamonds; the pieces from the first with no slot left wait for the next moment).
- **The owner's gear rules kept**: an armour piece goes on by the early gear's own rules (`earlyGear.ts` `wearPlan` on the bot's
  view after the craft): in the Nether and in a nether portal the golden helmet stays the head's, a diamond helmet made there is
  carried (and the early gear's rules put it on outside the Nether: an iron-or-better helmet); never over a golden piece. The
  shields are not touched (three). The pickaxes are never thrown (the kit's spare).
- **The replaced piece**: the worse one comes back into the inventory when the new one goes on; the pieces of its kind below
  diamond (not golden armour, never a pickaxe) are thrown out while the free slots are at the room's reserve (`ROOM_RESERVE` 2),
  else kept. Thrown as the room's throw is (`roomYaw`: away from the bot, no water or lava where they land; `noteThrown`: never
  picked up again).

### 3.2 Before a throw-out of diamonds, the upgrade (`makeRoom.ts`, `roomChoice.ts`)

While the diamonds carried cover an open piece (`diamondsKept`), every room need, between programs, at the need, ahead, and the
craft net of 20f2:

- the request leaves the diamonds out of the inventory it shows (`requestOf`), so the model does not name them;
- an answer asked ahead that names them is dropped and asked anew (`aheadStale`: "diamond: kept for diamond gear now"); and
  one asked while they were held back is dropped once they are not, still carried (the rest after the gear: "diamond: held back
  when asked, the rest the model's now"), so that the model sees the rest (found by the server test, 4.1);
- the throw keeps them whatever is named (`throwOrder`'s keep, its words "kept for diamond gear: the body makes it between
  programs, then the rest may go").

Something else goes, or the throw waits (the body's own throw, `leastNeeded`, never picks diamonds). Inside a running program
(z22a's case) the diamonds are kept out of the throw-out until the next quiet moment between programs makes the gear: the
narrow way the brief allows. A craft there would need a table spot in a one-wide tunnel mid-call (`stripMine.ts`
`tableIntoShaft` digs one for its own pickaxe), and the program's call holds the hand. Once the diamonds cover no open piece (the
rest after the gear, or diamond gear of every kind held), they are the model's to name again: "throw the rest away".

A program the model starts while the gear is made waits for it as for any reaction (`Body.settled`, up to 20 s, then the reaction
is stopped and the program starts; a stop from outside is no failure and the next quiet moment goes on). Four pieces took about 6 s
in the server test.

### 3.3 Model-facing text

- **The request's inventory line** (data, not words): no `diamond` while they make gear. No word of the request, the advisor's
  instructions or the tool was changed: the code does it alone.
- **The reaction's line** the model reads in the next result: `diamond_gear: <n> diamonds carried: diamond_boots (4) over the
  iron_boots, ...: diamond gear made of what is carried before any of it goes` and its outcome (`made a diamond_boots of 4
  diamonds (14 left), worn over the iron_boots; the iron_boots thrown out (3 free slots); ...`).
- **The room's line**, when the model named only the diamonds kept: `kept by the body: diamond (kept for diamond gear: ...)`.
- The dashboard's overlay: "Making diamond gear" (`src/overlay/state.ts`).

### 3.4 Knobs

`diamondGearKnobs` (`diamondPlan.ts`): `make` (`DIAMOND_GEAR=off`: no diamond gear but 7a's sword) and `room` (`DIAMOND_ROOM=off`:
the line's request and throw; it acts only with `make` on). Both default on.

## 4. Tests and measurements

### 4.1 The server test (`src/body/diamondGearDia1.itest.ts`, test servers 8 and 6, the tests' seed)

The sky arena (the Nether case on a walled netherrack site at (1760, 40, 1760) in the Nether), full iron worn and a shield in the
off hand, a room model of the test's own (`ModelRoomAdvisor` over a scripted client that names every diamond the request shows,
the lapis and the redstone: z22a's model named the diamonds beside the tuff). The arms: both knobs off (line) or on (fix), 3
reps each. Between programs: the reflexes on, no program, until nothing has reacted for 7 s.

| case | arm | reps | diamonds into gear | diamonds thrown | worn after | requests | other |
| --- | --- | --- | --- | --- | --- | --- | --- |
| between: 34 stacks (2 free), 18 diamonds | line | 3 | 0, 0, 0 | 18, 18, 18 | full iron | 1 | the room's chore throws diamond 18, lapis, redstone |
| | fix | 3 | 17, 17, 17 (boots, sword, chestplate, pickaxe) | 1, 1, 1 (the rest) | diamond boots and chestplate, iron helmet and leggings | 2 | iron boots, sword, chestplate thrown; iron and stone pickaxe kept; the room after: lapis, redstone, then the last diamond |
| nether: the same in the Nether, golden helmet worn, iron helmet carried, 11 diamonds | line | 3 | 0, 0, 0 | 11, 11, 11 | golden helmet, iron | 1 | |
| | fix | 3 | 11, 11, 11 (boots, sword, a diamond helmet carried) | 0, 0, 0 | golden helmet on, diamond boots | 1 | iron boots and sword thrown; the iron helmet kept (3 free when it was made) |
| program: 36 stacks (0 free), 18 diamonds, `mc.craft("oak_pressure_plate")` (20f2's net), then between programs | line | 3 | 0, 0, 0 | 18, 18, 18 (in the program) | full iron | 2 | the program's room throws diamond 18, lapis, redstone |
| | fix | 3 | 17, 17, 17 | 1, 1, 1 (the rest, after the gear) | diamond boots and chestplate | 3 | the program's room throws lapis and redstone, 18 diamonds kept through the call |

The line throws every diamond in all 9 reps (z22a's case, both at the quiet moment and inside a call); the fix makes them into
gear in all 9 and throws only the rest, never a diamond a piece could use. A fix rep took about 6 s longer than a line rep (18 to
20 s against 12 to 14, both with the test's 7 s of calm at the end): the gear's crafts at the table set down and the throws.

A first run of one rep a case (before the last change of `aheadStale`) kept the last diamond in between and program: an answer
asked ahead while the gear's table stood (3 free: `roomAhead` asks at 3) had been asked with the diamonds held back, and the
room's chore after the gear threw by it ("the model kept everything" in program). Since then such an answer is dropped once the
diamonds are not held back, and the rest is shown (one more request, the second in between and the third in program above).

### 4.2 Unit tests

`src/body/diamondGearDia1.test.ts` (11 tests): the order and the pieces of N diamonds with iron worn, in the Nether and out
(the helmet carried there, never over a golden piece), the open pieces (diamond or netherite held closes a kind), what a diamond
piece replaces (no golden armour, no pickaxe), the sticks and wood (no wood: the tools out), the table, room as it goes, the
knobs; the throw-out list loses its diamonds while an upgrade is open (`throwOrder`'s keep and its words) and the rest goes; a
fake bot's `makeRoom` with z22a's kind of answer (the request without the diamonds, the line showing and throwing them, the rest
shown after the gear); `aheadStale` both ways.

## 5. Part two: the reserves in the room's request and throw

### 5.1 The owner's word (2026-12-07, translated, through the coordinator)

> Why did server 1 just throw away its second iron pickaxe? Reserves should never be thrown away, so the model shouldn't
> either. At the least the model should be told, in a throw-out request, what the reserves are and how much of them is there.
> Then the model should not decide to throw an iron pickaxe when it sees that 1/1 spare pickaxes are in the inventory.

> The throwing away of pickaxes seems to be a bigger problem. It was more or less an endless loop: it threw away the spare,
> the body then crafted it again automatically, then it was thrown away again, and so on. That way the whole stock gets used
> up very fast. So it must be made quite clear to the model, for throwing away, what the reserves are and what must not go.
> For the End-run-specific behaviour it would probably also make sense to refuse the model's throw-outs of reserves, i.e.
> just skip them.

### 5.2 The case

z22a's trace (the same run as section 1). The spare rule (`earlyGear.ts` `sparePickaxePlan`, 7p: two pickaxes of stone or
better with 15 % of their uses or more) made 21 spare pickaxes in 166 minutes (`early_gear` "made a spare ..."); the room's model
named 11 pickaxes in 9 answers (`brain_room`), 6 of them thrown in 5 throws (`room_made`; the others were answers asked ahead
and not used):

| min | the room | the body |
| --- | --- | --- |
| 32.9, 34.0 | named and threw a wooden pickaxe | |
| 35.9, 37.3 | named and threw a stone one ("the most-worn stone pickaxe is extra") | 41.7 made a stone one |
| 84.5 to 94.6 | named a stone one at 86.5 and 90.4 (asked ahead, not used) | made stone ones at 84.5, 87.6, 94.6 |
| 99.8 | threw two stone ones ("keep the iron pickaxe and one stone spare") | |
| 102.5, 102.6 | | made a spare iron one (the iron one carried at 7 %: no good one left), then a stone one |
| 102.7 | named an iron one, 3 free ("two other pickaxes satisfy the kit"; asked ahead, not used) | |
| 114.9, 115.0 | named two stone ones | made a stone one at 114.9 |
| 127.9 | | made a stone one |
| 133.2 | in the Nether, 0 free, "collect 49 netherrack": named iron_pickaxe 1 ("keep two pickaxes for the required kit"); the throw took the iron one of 51 %, the one of 4 % stayed | |
| 134.5 | | made a stone one (the stone one of 76 % the only good one) |
| 137.1, 139.0 | named a stone one, thrown at 139.0 ("a third usable pickaxe exceeds the two-pick kit") | 139.1 made a stone one again |

Each turn costs 3 cobblestone or 3 iron ingots, two sticks and a table set down (the Nether's 20d2 reserve of overworld stone
among them).

### 5.3 The cause

1. **Fixed words.** The request's base kit (`roomChoice.ts` `kitLines`) says "Pickaxes: two of stone or better carried
   (stone_pickaxe, iron_pickaxe or better), the second the spare". The model counts any two, a worn one among them (the iron one
   of 4 %, `uses 10/250` in its inventory line), and names the third, often the better one. Nothing tells it how many of each
   reserve the body wants, how many are carried, or that a reserve thrown is made again.
2. **The throw takes the name's first slot.** `throwOrder` takes the smallest stacks of a name first; tools are stacks of one, so
   the first slot. At 133.2 that was the iron pickaxe of 51 %, not the one of 4 %.
3. **Nothing checks the answer against the reserves.** `throwOrder` keeps only the End run's rods, powder, eyes and pearls (20f2,
   20f3), the last crafting table (19g) and the diamonds (part one). The spare rule then makes what was thrown again.
4. **The body's own throw** (`leastNeeded`, 10l and 20f2's net) keeps the two pickaxes of the best tier, the most uses after:
   of an iron one, an iron one of 4 % and a good stone one it throws the stone one and keeps the worn iron one.

### 5.4 The change (`roomReserves.ts` pure; `makeRoom.ts`, `roomChoice.ts`, `src/brain/roomAdvisor.ts`)

- **The reserves** (`reservesOf`), each read from the code that keeps it (no number retyped), with what it wants and what is
  carried (the 36 slots and what is worn):

  | reserve | wanted | from | kept by |
  | --- | --- | --- | --- |
  | pickaxes | 2 (`PICKAXES_KEPT`); in the End run from the stronghold on as many of the best as make `END_PICKAXES` 2 with `END_PICKAXE_USES` 240 uses together | `earlyGear.ts`, `endKit.ts` (14d, 19k) | the piece: of stone or better with `WORN_TOOL` 15 % first, then the tier, then the uses |
  | sword | 1 | 16i's sword first | the piece: the best |
  | shields | 3 (`KIT_SHIELDS`), the off hand's counted | `netherKit.ts` | the piece: the most uses |
  | golden helmet | 1, the worn one counted | 7v, 11s | the piece |
  | boats | 2 (`KIT_BOATS`) | `netherKit.ts` | the piece |
  | bucket | 1 (`BUCKETS_KEPT`, any bucket; a water bucket kept first) | `betterSword.ts` (12a) | the count |
  | doors | 3 (`DOORS_MADE`) | `doorPlan.ts` (8a) | the count |
  | iron ingots and raw iron | the iron budget's gear still to make (`ironBudget(...).wanted`) and the reserve (`ironReserveOf`, 10) | `ironBudget.ts` (14s, 16b) | the count, ingots kept first |
  | plain blocks | 32, in the End run from the stronghold on 192 (`plainKeptOf`) | `makeRoom.ts` (10l, 20f3) | the count |
  | stone for spare pickaxes | 11 (`STONE_KEPT`) of cobblestone, cobbled deepslate, blackstone; in the Nether of the overworld's two, and none with enough iron or pickaxe uses (`cobbleSpare`) | `pickaxePlan.ts` (20d2) | the count |
  | wood | 32 planks' worth (`WOOD_RESERVE_MIN`), a log 4 | `woodReserve.ts` (6c) | the count, overworld logs kept first |
  | coal | 16 (`COAL_LOW`), charcoal counted | `vein.ts` (6o) | the count |
  | furnace or smoker | 1, a furnace kept first | `cook.ts` (6l) | the count |
  | crafting table | 1 with the table kit on | `tableKit.ts` (19g) | the count |

- **The words** (`reserveWords`, `requestOf`): under the base kit's lines, the reserves carried, a line each (section 5.5). A
  count's surplus that no whole stack of it fits in is said to free no slot (", but in a kept stack: naming it frees no slot"),
  added after the real model's first answers named the second crafting table, one stack of 2 (section 5.6).
- **The check** (`reserveCheck`, before `throwOrder` in `makeRoomNow`): what the answer names that would cut a reserve under
  its want is taken out of it. A tool's piece goes only from those beyond its reserve, and of those the most worn and the worst
  first (`throwOrder`'s new `slots`: the reserve's pieces never taken, the rest by rank); a count is trimmed down to what lies
  beyond its want, of its names the most kept last. What was taken out is said in the room's line (`kept by the body: iron_pickaxe
  1 (pickaxes: 2 wanted, 2 carried)`) and in the `room_made` event (`reserveKept`, and `kept` now on a throw too).
- **An answer of reserves only** throws nothing and is no "kept everything" (no 8j pause of 120 s on its kinds): the room's line
  says "the model named only reserves the body keeps (...)", the same need is not asked again within `ROOM_SAME_AGAIN_MS` (20f2's
  guard, with its own words), and for a craft's result or a take's logs the 20f2 net throws after it, for a pearl 10l's. An
  answer that frees fewer slots after the check throws what is left, as the line does with an answer that frees too little.
- **The body's own throw** (`bodyThrow`, `leastNeeded`'s new `spare`): the pickaxe or sword beyond the reserve, the worst first.
- **Knobs** (`roomReserveKnobs`): `words` (`ROOM_RESERVE_WORDS=off`: no lines) and `check` (`ROOM_RESERVE_CHECK=end`: the check
  only in the End run, the owner's least; `=off`: the line's throw; the words then say "never throw them out" instead of "it skips
  them"). Default: both on, everywhere.

Why everywhere and not in the End run only (the coordinator's recommendation, taken): the loop is the spare rule's, and that
rule runs in every task; z22a's pickaxes went in the overworld at 34 to 115 min and in the Nether at 133 to 139, all before
the End run's stronghold mark. A reserve the body makes again is never the model's to spare: thrown, it costs the stone, the
sticks, a table set down and a quiet moment, and the next answer names it again. `ROOM_RESERVE_CHECK=end` keeps the owner's
narrower reading at hand.

### 5.5 Model-facing text (behaviour: changed on purpose)

The request gets, under "The base kit the bot always carries ...", a head and a line per reserve carried (none with nothing
carried). At z22a's 133.2 min:

```text
Reserves the body keeps by its rules (wanted and carried): it skips them in an answer, as what is thrown of them it only makes again; only what lies beyond can go, the most worn first:
- pickaxes: 2 wanted, 3 carried, 1 beyond: iron_pickaxe (uses 10/250)
- sword: 1 wanted, 1 carried
- shields: 3 wanted, 3 carried
- golden helmet: 1 wanted, 1 carried
- boats: 2 wanted, 2 carried
- bucket: 1 wanted, 1 carried
- doors: 3 wanted, 3 carried
- iron ingots and raw iron: 10 wanted, 10 carried
- plain blocks: 32 wanted, 126 carried, 94 beyond
- wood in planks' worth (a log 4): 32 wanted, 31 carried
- coal: 16 wanted, 13 carried
- furnace or smoker: 1 wanted, 2 carried, 1 beyond
- crafting table: 1 wanted, 2 carried, 1 beyond, but in a kept stack: naming it frees no slot
```

The request grows by about 800 to 900 characters (200 to 230 tokens): 5,922 to 6,833 at 102.7, 5,989 to 6,761 at 133.2. It is a
side request of its own (`roomAdvisor.ts`), not the system prompt.
The room's line in a result: `kept by the body: <item> <n> (<reserve>: <wanted> wanted, <carried> carried)`, and "the model named
only reserves the body keeps (...)". `kitLines` and the advisor's instructions are unchanged. What the real model makes of the
lines: section 5.6, the series.

### 5.6 Tests and measurements

Unit tests, `src/body/roomReservesDia1.test.ts` (9): the knobs; z22a at 133.2 (the line throws the iron pickaxe of 51 % and the
spare rule makes a stone one again; the fix throws the one of 4 %, the iron of 51 % and the stone one kept, the spare rule makes
none); z22a at 102.7 (the line throws the spare iron one just made and the rule makes one again; the fix throws the one of 7 %,
nothing to remake; named again with none beyond, the answer's pickaxe is cut and said); the counts kept by the whole at 102.7
(the blocks, the iron, the doors, the coal, the wood, the shields, the boats, the bucket, the table; of the furnace and the smoker
one goes; beyond the want a count goes as named); the request's lines at 133.2 and as `roomText` renders them, the 20d2 stone
line with 9 ingots; the End run's pickaxes (2 of 262 uses, 3 of 200); `leastNeeded` with the reserve (the line threw a good stone
one, the fix the iron one of 4 %); `makeRoom` on a stand-in bot at 133.2 (line and fix) and an answer of reserves only (said, not
asked again within the guard, the craft's net after it).

The server test, `src/body/roomReservesDia1.itest.ts` (the tests' seed):

z22a's 36 stacks at 133.0 min (0 free, the three pickaxes with their uses as they were: iron 128/250 and 10/250, stone 100/131)
on a walled netherrack site in the Nether, 4 room needs an arm (the first with the kit, each after it a refill to 0 free with
things no rule keeps), each followed by a quiet moment between programs (the reflexes on until calm); line
(`ROOM_RESERVE_CHECK=off`, no words) against fix. The room's model is scripted as z22a's: it names the fillers it is shown, and
with three pickaxes or more shown one pickaxe of the kind shown most, "keep two pickaxes for the required kit". Test server 4
(made for the job), 2026-12-07 after the gate's fix (main `4f78950e`).

| arm | room needs | requests | pickaxes thrown | spares made again | pickaxes at the end | stone and planks spent | seconds |
| --- | --- | --- | --- | --- | --- | --- | --- |
| line | 4 | 5 | 4: the iron one of 51 % (128/250), then three stone ones, each the spare just made | 4 stone pickaxes | stone 131/131, stone 100/131, iron 10/250 | 12 cobblestone, 4 planks (8 sticks) | 65 |
| fix | 4 | 4 | 1: the iron one of 4 % (10/250), the most worn | 0 | iron 128/250, stone 100/131 | 0 | 52 |

The line is z22a's loop, a turn at every need: the throw takes the name's first slot (the iron pickaxe of 51 %), the spare rule
makes a stone one at the next quiet moment (3 cobblestone, 2 sticks, the table carried set down and taken back), the model,
shown three pickaxes again, names a stone one, and the throw takes the one just made. Its fifth request was asked ahead (the
spare's slot left 3 free). The fix throws the most worn one at the first need, keeps the reserve's two, and then shows two: the
model names only the fillers, nothing is made again and no stone is spent. The scripted model named no reserve's piece in the
fix after that, so the cut and its words are the unit tests' (above). The test passes (the line made at least one again, the fix
none, the iron pickaxe of 51 % and the stone one kept, the one of 4 % gone).

The real model, `src/body/roomReservesDia1.series.ts` (no server): the request through `makeRoom` on a stand-in bot with z22a's
inventories and its goal, plan, step and packs read, answered by the working model (`openai:gpt-6-luna`), 6 answers an arm and
case; the line (no words, the throw as named) against the fix (words and check). The fix ran twice: with the first words, and
with the no-slot words (5.4) after the first run showed the second crafting table named.

| z22a moment | arm | answers | naming a pickaxe | a good pickaxe thrown (made again by 7p) | the worn one thrown | room made | slots freed (mean) | request chars |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 102.7 ("mine a block", 3 free, 6 wanted) | line | 6 | 3 | 3 (the spare iron 250/250 just made) | 0 | 4 | 2.7 | 5,922 |
| | fix, first words | 6 | 5 | 0 | 5 (iron 17/250) | 6 | 3.0 | 6,741 |
| | fix | 6 | 6 | 0 | 6 (iron 17/250) | 6 | 3.0 | 6,833 |
| 133.2 ("collect 49 netherrack", 0 free, 4 wanted) | line | 6 | 4 | 4 (iron 128/250 three times, the stone 100/131 once) | 0 | 3 | 3.5 | 5,989 |
| | fix, first words | 6 | 3 | 0 | 3 (iron 10/250) | 1 | 3.2 | 6,715 |
| | fix | 6 | 0 | 0 | 0 | 6 | 4.0 | 6,761 |

On the line the model names a pickaxe in 7 of 12 answers, and every one thrown is a good one (the name's first slot, or the
stone one of the reserve named outright once): each a spare the body makes again, z22a's loop. With the lines it names the piece
beyond, the worn one (11 of 24 answers), and nothing good goes; no answer of the 24 named a reserve under its want, so the
code's cut was not needed there (it is the floor for an answer that does). With the first words the room at 133.2 was made in 1
of 6: five answers named the second crafting table ("1 beyond"), one stack of 2, which frees no slot (the line named it in 3 of
6). The no-slot words took it out of every answer: 6 of 6 made, 4 slots each.

### 5.7 Open points of part two

1. **The real model read the lines in a side request only** (the series, 5.6), at two of z22a's moments, 6 answers an arm.
   A z1 run shows the whole: the room's lines in its results (`room_made` `reserveKept`) and the spares made (`early_gear`).
2. **An answer of reserves only** frees nothing at that need: the 20f2 net throws after it for a craft or a take, 10l's for a
   pearl; in a gathering (`mc.gatherFood`) the hunt goes on with no slot (the answer is not "final") and the room is asked
   again after 60 s. With the words this should be rare; the line threw the reserve instead.
3. **The body's own throws** are not checked against the reserves: 8j's junk tidy, the helmet's throw ahead, part one's
   replaced iron pieces. Each is a rule of the body that keeps its own kit; none of them threw a reserve in z22a.
4. **A new reserve rule** must be added to `reservesOf` by hand (the table of 5.4); the reserves are read from their rules'
   constants, not registered by them.
5. **The words' cost**: up to 14 lines, 800 to 900 characters (200 to 230 tokens) a request, in a side request of its own.

## 6. Tests run

- `npx tsc --noEmit`: clean.
- The full unit suite once (`npx tsx --test --test-concurrency=1 "src/**/*.test.ts"`, no time limit):
  4679 tests, 4668 pass, 6 fail, 5 skipped (52 min). The six: `lavaHandover10z` (10z, a known flake); `managers.test.ts` twice
  (the known Windows flakes); `vines19f5` (126, a timed walk: passes alone, failed under the machine's load);
  `testServers.test.ts` fw1 and fw3 (fail alone too: they read the machine's test-server slots and found slot 1 held by a
  running eval; they import no module this round touches).
- The room's and the kit's unit tests after part two (`diamondGearDia1`, `roomReservesDia1`, `room20f2`, `room20f3`, `roomAhead`,
  `roomChoice`, `pearlRoam10l`, `tableKit19g`, `endKit14d`, `vein`, `earlyGear*`, `ironReserve*`, `betterSword*`, `netherKit*`,
  `woodReserve*`, `src/brain/roomAdvisor`): 146 of 146.
- The real model's series (`src/body/roomReservesDia1.series.ts`, 36 calls in all): section 5.6. The 146 unit tests above and
  `roomReservesDia1.test.ts` again after the no-slot words: all pass; `tsc` clean.
- Server tests, each job after the CPU gate, one at a time (test servers 8 and 6 for part one, 4 and 2 for part two):
  - `diamondGearDia1.itest.ts`: 3 cases, 3 reps an arm (section 4.1), all pass.
  - Part one's neighbours (fix): `craftRoom20f` 5 of 5, `craftRoom20f2` 6 of 6, `earlyGear7f` (leather, shield, wear) pass,
    `room20f3` 3 of 3, `room8j` 6 pass (the real model's case skipped, no key), `upgrade7a` (`UP7A=sword`): the diamond sword and
    the kit-first cases pass, "z1m-s1's inventory at 86 min" fails;
    and on the line (all four knobs off, test server 2, after the gate) it fails the same way: the case gives one pickaxe only,
    so 7p's spare rule makes a stone pickaxe first at the table carried, and with no free slot the table's drop is not taken up,
    so the sword's craft finds no table (the test is older than 7p's spare). No diamond is carried and the room is not asked, so
    neither part acts; the case is red on the line.
  - `roomReservesDia1.itest.ts`: section 5.6.
  - Part two's neighbours:
    in the same job as `roomReservesDia1`, on the fix, test server 4: `craftRoom20f` 5 of 5, `craftRoom20f2` 6 of 6, `room20f3`
    3 of 3, `room8j` 6 pass (the real model's case skipped: `ROOM8J_REAL` not set); the job 21 of 21.

## 7. Open points

Part one:

1. The diamonds are held back from the room (request and throw) while they cover an open piece, also when the gear cannot be
   made now (no wood for a tool's sticks and no table nor wood for one, no room): the armour needs no sticks, so this is rare,
   but then the diamonds take a slot till the next moment that can.
2. The diamond gear now comes before the early gear in the tick (z22a's two moments went to the spare stone pickaxe): a moment
   with diamonds and a missing spare makes the gear first and the spare at the next quiet moment.
3. A worn diamond piece is made again by 7p's rule (`earlyGear.ts`, of the diamonds carried as any material); the diamond gear
   does not count a worn piece as open.
4. Outside the Nether a diamond helmet carried goes on by 7v's head rule (the early gear's); not server-measured here (the Nether
   case carries it, the between case makes no helmet).
5. z22a's exact moment (the strip mine's room need asked ahead, at y -54) is not laid as a site: the craft net (20f2) stands for
   a room need inside a call, and `aheadStale` is unit-tested.
6. 7a's better sword keeps its own rule (a diamond sword of what lies beyond a diamond pickaxe's 3); with the diamond gear first
   it rarely gets diamonds now.
7. The iron pieces a diamond one replaces are thrown only while room is short (at the room's reserve); else carried, for the
   room's model to name.

Part two: section 5.7.

## 8. Questions for the owner, each with a recommendation

1. **The diamonds' order** (boots, sword, chestplate, leggings, helmet, pickaxe): recommendation, keep it (section 3.1: the most
   protection per diamond first; the pickaxe last, obsidian is cast).
2. **The replaced iron pieces** thrown only when room is short, else carried: recommendation, keep (no throw the model did not
   ask for while there is room).
3. **The diamonds held back while the gear cannot be made yet** (open point 1): recommendation, keep (rare, and the next moment
   makes it).
4. **The reserves' check everywhere or in the End run only** (the owner named the End run; the coordinator recommended
   everywhere): recommendation, everywhere (`ROOM_RESERVE_CHECK=on`, the default). The loop is the spare rule's and runs in every
   task: all of z22a's pickaxe throws were before the End run's stronghold mark (34 to 139 min). `ROOM_RESERVE_CHECK=end` gives the
   narrower reading.
5. **Which reserves** (section 5.4's table: beside the pickaxes the sword, shields, golden helmet, boats, bucket, doors, iron,
   plain blocks, the stone for spare pickaxes, wood, coal, a furnace or smoker, the crafting table): recommendation, keep all;
   each is a rule's that the body makes or gathers again. Say if one should be the model's to spare.
6. **A named pickaxe of a kind with one beyond** (the model names `iron_pickaxe`, the body throws the iron one of 4 % and keeps
   the one of 51 %): recommendation, keep (the owner's "the most worn and the worst go first"); a pickaxe of another kind is never
   put in its place (the model named that kind).
7. **An answer of reserves only**: nothing thrown, the same need not asked again for 60 s (20f2's guard), the net's throw for a
   craft or a take. Recommendation, keep; the alternative, a second request at once that tells the model what was kept, costs a
   model call each time.
8. **The cook's smoker** (`cook.ts`: with raw meat, 8 cobblestone and 4 logs beyond the wood reserve make a smoker even with a
   furnace carried): one station is a reserve, the second may go and the next cook may make a smoker again. Recommendation,
   leave it (cheap, and only with raw meat); a round of its own if a run shows it as a loop.

## The coordinator's review

The round's base was main `69573e66`. Main had moved on by strip1, 21e3 and the gate fix (`4f78950e`), so the review merged main into the branch (`09e66426`, no conflict) and checked the merged code.

- `npx tsc --noEmit` is clean on the merged code.
- Unit tests on the merged code: 167 of 167. They cover the diamond gear, the room's reserves, the room choice, `makeRoom`, the kits, strip1's `stripPlan`, 21e3's `floodClimb`, the room advisor and the overlay state.
- The round ran the whole suite once, before its last wording change: 4,668 of 4,679, 5 skipped. The 6 red are the known flakes and the two `testServers.test.ts` checks that read the machine's live slots; none imports a module this round touches.
- Server test on the merged code, one job behind the gate: `diamondGearDia1.itest.ts`, 3 of 3 pass, 3 reps an arm:

  | case | line: diamonds into gear / on the ground | fix: diamonds into gear / on the ground |
  |---|---|---|
  | between programs, 18 diamonds | 0 / 18 (3 of 3) | 17 / 1 (3 of 3): boots, sword, chestplate, pickaxe |
  | Nether, 11 diamonds | 0 / 11 (3 of 3) | 11 / 0 (3 of 3): boots, helmet carried, sword; the golden helmet stays on |
  | inside a program (20f2's net) | 0 / 18 (3 of 3) | 17 / 1 (3 of 3) |

- The round's own server tests stand as its record has them. Part two at z22a's 133-minute inventory in the Nether: the line remade 4 spare pickaxes in 4 room needs, the fix none. Neighbours `craftRoom20f`, `craftRoom20f2`, `room20f3` and `room8j` are green.
- `upgrade7a`'s case "z1m-s1's inventory at 86 min" is red on the line as on the fix (the spare rule's table drop with no free slot). It is not this round's, and is left as an open point.
- **Model-facing text.** The room advisor's request gains the reserves' lines: the head and one line per reserve, about 200 to 230 tokens per request. Since `01d9de60`, a reserve's surplus that sits in a kept stack says so. This is the side request of the room, not the system prompt; the request snapshot of the brain is unchanged. It was measured with the real model: 36 answers, 0 good pickaxes thrown with the lines against 7 of 12 without.
- The questions are taken with the round's recommendations, by the owner's standing word:
  - the order boots, sword, chestplate, leggings, helmet, pickaxe;
  - the iron pieces replaced thrown only when room is short;
  - the check everywhere (`ROOM_RESERVE_CHECK=on`);
  - all 14 reserves;
  - the most worn of a named kind thrown;
  - an answer of reserves only waits out 20f2's guard.
- Merged.
