# wood1: a whole log kept for sticks until the first way into the Nether; 26 logs at the start, not 24

Round of 2026-12-18, on `main` at 49761a64. Two other rounds were being built in the same checkout (the stronghold's wooden
doors, the way up out of a deep cave): none of their files is in this one.

## 1. The owner's word

After the report on tobycm14's runs 28 and 53 (in the Nether without a pickaxe), which proposed (1) no crafting table set
beside lava, fire or a portal and (2) a whole log held back for sticks until the first Nether. 2026-12-18, translated: "No, build
only the holding back of a log for sticks, and raise the wood at the start by 2 logs too, everywhere in all the instructions. When
it is gathering wood anyway it can simply take 2 more: that costs next to no extra time but can gain a lot later on and save
time".

So (1) is refused and not built. Built: (2), and 2 logs more at the start.

## 2. The case

Run 28 (Haiku 5.5, 49761a64; it killed the dragon), from its trace's `state` and `brain_tool` records:

| min | what |
| --- | --- |
| 18.8 | 24 logs gathered |
| 46.67 | 5 acacia logs and 8 planks left; the model makes a chest (8 planks) |
| 46.79 | two shields (12 planks) with one carried: 12 planks and a stick left |
| 46.89 | `mc.craft("acacia_boat", 2)`: 2 planks and a stick left, 2.5 planks' worth: 20f's floor of 2, to the plank |
| 53.7, 59.1 | the body makes its two spare pickaxes of those sticks: no wood left |
| 64.3 | into the Nether with three pickaxes of stone or better (about 180 uses left) and no wood |
| 69.05 | the last one worn out; 8.6 minutes without a pickaxe |

The second boat was not used in the Nether.

Over tobycm12 to tobycm14 (187 traces, 119 runs that reached the Nether) the bot carried no pickaxe and nothing to make one
of for 30 s or more in 13 runs, 174 minutes in all. By the wood at the first way in: under 1 log 10 runs with 114 of those
minutes, 1 to 3.75 logs 13 runs with 4, 4 to 7.75 logs 24 runs with 36, 8 logs or more 72 runs with 20.

## 3. The change

### 3.1 A whole log for the sticks (`src/body/woodReserve.ts`, `src/body/crafting.ts`)

20f's floor (the program's own `mc.craft` in an End run leaves two pickaxes' sticks, 2 planks' worth, and a table's 4 planks
more with no table of the bot's own) is **4 planks' worth** (a log: 8 sticks, four pickaxes) until the bot's first way into the
Nether (`netherFirstFood.ts` `netherEnteredOf`), and 2 again from then on. The rest is 20f's: pickaxes and the table are never
held, nor a conversion (logs to planks, planks to sticks), nor any craft of the body's own; only the craft that crosses the
floor stops.

**No new gate.** iron1's word (2026-12-16, "just go through", translated) stands, so two things are kept off:

- *The first sword, axe, shield or boat* (`firstOfItsKind`: none of its kind carried or worn) goes by 20f's 2, as before the
  round. The Nether's gate asks for a sword, a shield and a boat; with the log held from these too, a bot with 8 planks and no
  boat would be refused the boat by the craft and the Nether by the gate, and would go for wood. The axe is there for the
  start: stone1's 4 logs make the stone tools with 3.5 planks' worth left at the last of them.
- *The words* send nobody up for wood: "the last 4 planks' worth of wood (a stick counts half) is kept for the sticks of new
  pickaxes in the Nether: go on without this craft and do not go back up for wood; only with a tree in reach take a log or two
  first". 20f's words ("get more wood first") stay where its floor of 2 holds.

`woodReserveKnobs.wholeLog`, `WOOD_KEEP_LOG=off`: 20f's floor of 2 all through.

### 3.2 26 logs at the start

`WOOD_RESERVE_TARGET` is 104 planks' worth, 26 logs (18j's 24 before). Every text that names the number reads it there: the
system prompt ("gather 26 logs of one overworld kind after those stone tools and on each restock"), the WOOD line of the
observation in the overworld and in the Nether, and the room question's kit lines. No pack, page of the guide or tool
description names 24. `WOOD_START=18j`: 24, `WOOD_START=line`: 16 as before.

Not changed, and why:

- The floor of 8 logs (`WOOD_RESERVE_MIN`, the prompt's "never under 8", `packs/nether.md`'s kit). It is what the WOOD line
  speaks up at; raised, it would send the agent for wood in the middle of something, which is the time the owner does not want
  to spend.
- The 4 logs for the first stone tools (stone1): that step is short on purpose, the 26 come right after it.

## 4. What it would have changed in the old runs

`runs/check-nether-pickaxe/floor2.py` (not in the repository) over the 119 runs: the falls from 4 planks' worth or more to
under 4 before the first Nether in which something the log could hold was made. Seven runs, at most (the states do not say
whether the program or the body made it, nor how many crafts lie between two of them):

| run | min | made | planks' worth |
| --- | --- | --- | --- |
| tobycm14-28 | 46.9 | 2 boats | 12.5 to 2.5 |
| tobycm14-41 | 73.6 | 2 boats | 12.5 to 2.5 |
| tobycm12-126-r2 | 54.7 | 2 boats, 2 shields | 33 to 3 |
| tobycm12-131 | 75.0 | a boat, 2 shields | 20 to 3 |
| tobycm12-84 | 60.2 | 2 shields | 14.5 to 2.5 |
| tobycm12-122 | 75.2 | a smoker | 53.5 to 1.5 |
| tobycm12-130 | 72.2 | a bed | 4.5 to 1.5 |

Of the other runs that went in with under a log, most burned the wood as fuel, put it down or threw it out, or the body made
pickaxes of it: this round holds none of that. Run 53 is one of them (10 birch logs burned by the model, two tables lost at the
portal): the 2 logs more are all it gets.

## 5. Checks

- `npm run typecheck`: clean, on the checkout and on a copy of 49761a64 with this round's files only.
- Unit tests of the round, `src/body/wood1.test.ts`: run 28's inventory (the second boat refused, 7 planks kept; the line lets
  both pass), the floor with and without a table, the first sword, axe, shield and boat, the start's 4 logs, the words, the 26
  logs. The five test files that name the number were brought up to 26.
- All unit tests on that copy: 6,238 run, 5 failed. The same 5 fail on 49761a64 without the round on this Mac (four by themselves
  in the copy of the commit: `offLoop28c4`, `boxControl`, `programs`, `supervisor`; and `vines19f5`'s 126).
- Server test, `src/body/wood1.itest.ts` on a test server of its own (the sky arena, run 28's inventory at 46.85 min, its program
  as the model wrote it, the End run): 4 of 4.

| arm | runs | result |
| --- | --- | --- |
| line (`wholeLog` off) | 2 | two boats, 2 planks left, as in the run |
| fix | 2 | "crafted 1 of 2 acacia_boat, then stopped: ...", 7 planks left; 8 sticks and three stone pickaxes made of them after it |
| fix, the bot been in the Nether | 1 | two boats, 2 planks left: 20f's floor |
| fix, 8 planks and no boat | 2 | the one boat made, 3 planks left |

- The server tests of the floor before it, the same run: `craftRoom20f.itest.ts` 5 of 5 (its reserve case, a first boat, is still
  refused by 20f's floor and in 20f's words), `craftRoom20f2.itest.ts` 6 of 6.

No run with a model: nothing of this was seen in a game.

## 6. Open points

- Whether the model goes on without the craft, as the words say, or goes for wood all the same.
- What to count in the next batch: the runs that enter the Nether with under one log (10 of 119 so far), and the minutes
  without a pickaxe and without the makings of one (174 in 119 runs).
- Wood burned as fuel is not held (run 53), nor what the room question throws out beyond 8 logs (run 28: 5 oak logs).
- A bed, a chest, a smoker, torches and the like have no "first": the whole log holds them all.
