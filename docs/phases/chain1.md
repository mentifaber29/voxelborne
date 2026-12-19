# Round chain1: mc.craft makes the planks and sticks it is short of from the wood carried

On main after fuel1 (`7331b4fc`), in the main checkout. The owner's word of 2026-12-13 (through a side chat, translated):
missing planks and sticks are made from the logs and planks carried, as a player with the recipe book does; the result says
what was used; the wood chain only, never a general chain that could use up iron, gold and the like; the reserves still hold
(20f/20f2's pickaxe wood in the End run, 19g's 4 planks kept for a table).

In short:

- **Why**: stone1b's run 2 (`runs/stone1b/fix`, 2.6 to 2.8 min): its planks went into the table, the pickaxe and 3 doors (the
  body's early_gear `doorKitPlan`, 8a, at more than 32 planks' worth), the sticks ran out, `mc.craft("stone_axe")` was refused
  "2 stick (have 1)" with 2 acacia logs carried, and the model went on to iron without the axe. Run 3 and stone1's first look had
  "stick (have 0)" refusals too, a model call each.
- **The change** (`src/body/woodChain.ts`, used at the top of `crafting.ts` `craftWith` for a program's own craft, `mc.craft`):
  - the plan (`woodChainPlan`, pure): of the item's recipes, the one whose shortfall for the count asked is planks and sticks
    only, with the fewest logs cut; the planks of a kind it is short of cut from logs of that kind (4 a log); the sticks (4 a
    craft of 2 planks of one kind) of the planks carried beyond what the item takes, the kind carried most first, else of logs
    cut for them, the kind carried most first; one step a kind;
  - each step is a craft of its own in the inventory's grid (`craftAt`, sticks only of the planks the plan named), with the
    reserves every craft keeps (19g's table wood, 20f's pickaxe wood in the End run);
  - an item short of anything else (cobblestone, iron) is refused as before, and nothing is cut for it;
  - the body's own crafts (early gear, the doors, the cook's furnace) are as before.
- **The knob**: `woodChainKnobs.on` (`CHAIN1=off`: the line, `mc.craft` refuses what it is short of).

## Model-facing text

- `mc.craft`'s result: a field `made`, only when the chain ran: "made first: 4 acacia_planks of 1 acacia_log, 4 stick of 2
  acacia_planks".
- A step refused (a reserve): its refusal with "(making the planks and sticks of mc.craft("stone_axe") first: ...)" after it; the
  item's own craft refused after the steps: its refusal with "(made first: ...)".
- The `mc.craft` line of the API reference is unchanged: the team prompt is at 9,425 of its 9,430 tokens, and the result says
  what was made where it happens.

## Tests

- `src/body/woodChain.test.ts` (4 tests): run 2's axe (a log cut, sticks of its planks); sticks of the planks carried first, the
  item's own planks not the sticks'; a pickaxe of 2 logs alone (8 planks, 4 sticks); the stick asked itself; nothing short, short
  of cobblestone, short of iron, no wood, one plank: no plan; two and three axes; the logs a log-like item gives.
- `src/body/chain1.itest.ts` on a test server made for it, both arms, 1 rep, a program's `mc.craft`:

  | Case | Line | Fix |
  | --- | --- | --- |
  | axe: run 2's kit (4 cobblestone, 1 stick, 2 acacia logs, 1 birch plank, a table carried) | refused: 2 stick (have 1) | the axe; "made first: 4 acacia_planks of 1 acacia_log, 4 stick of 2 acacia_planks"; 1 log and the birch plank kept |
  | pickaxe: 2 oak logs and a table | refused | the pickaxe; 8 planks and 4 sticks made, 3 planks and 2 sticks left |
  | iron: 2 iron ingots, 2 sticks, 5 oak logs | refused: 3 iron_ingot (have 2) | the same, no log cut |
  | no table: the axe's kit with 1 acacia log, no table | refused for the sticks, "it also needs a crafting table" | the log cut into 4 planks, the sticks refused by 19g's table reserve, in its words with the chain's |

## Eval (the owner's go of 2026-12-13)

Three runs of `t3-iron-pickaxe` on `a4793754` (fuel1, chain1, wdig2, xh2c and snow1 in), as stone1b's: `EVAL_MAX_SECONDS=900
BRAIN_ROUTER=rules npm run eval -- -s t3-iron-pickaxe -a brain -n 3 --perception vanilla --out runs/chain1/fix`; gpt-6-luna,
32 model calls, about 2 cents. Traces in `runs/chain1/fix/2026-12-13_t3-iron-pickaxe_brain/`.

| Run | End | Stone pickaxe | Stone got | Smelt |
| --- | --- | --- | --- | --- |
| 1 | success, 12.4 min (10 calls) | 2.1 min | mc.collect 6; digDown(16) from y 66 to 23, 91 | iron_ingot with birch logs, ok |
| 2 | timeout, 15 min (7 calls) | 7.7 min | digDown(60) from y 70 to 61, 15; then stripMine twice for iron | none |
| 3 | success, 12.0 min (15 calls) | 3.6 min | mc.mine 9 in water at 3.5 min; digDown(16) from y 63 to 18, 91 | iron_ingot, ok; the cook beside it took 8 birch planks it made, no coal carried |

None of the three rounds' cases came up: no `mc.craft` was refused (stone1b's runs had "2 stick (have 1)" and "stick (have 0)"),
so the chain made nothing and no `made` was read; no `mc.digDown` was refused for water (stone1b's run 3 twice), so no `dry`; and
no smelt had its fuel taken. Run 2's time went to a gathering of food (4.3 min) before any stone and two strip mines (7.3 min).
Run 3's stone at 3.5 min was mined in water with `mc.mine`, which no round here touches.

## Not tested, open points

- Whether the model leaves its own stick crafts out once it reads `made` is not seen: the eval had no craft short of sticks.
- The no-table case cuts a log before the reserve refuses the sticks: the 4 planks stay wood (the table's own reserve), nothing
  is lost, and the refusal says both.
- Mixed planks (14d) are not planned for: sticks of one kind of planks a craft.
- The End run's 20f reserve was not put to a server test with the chain.
