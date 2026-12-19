# Round fuel1: the cook reflex never takes the fuel of the smelt it cooks beside

On main after stone1b (`e39bf344`), in the main checkout. The owner's word of 2026-12-13 (through a side chat, translated): the
cook reflex never uses the fuel the running smelt uses, named or chosen (wood instead, or no cooking); and if the fuel is
missing anyway, mc.smelt throws a proper error that says what happened, not an internal one.

In short:

- **Why**: stone1b's run 3 (`runs/stone1b/fix`, 14.6 min): `mc.smelt("raw_iron", 3, { fuel: "coal" })` with 1 coal and 8
  porkchops carried. The smelt made a furnace of 8 cobblestone and set it down; the cook reflex (`cook.ts` `cookBeside`, 6l) made
  a furnace and of it a smoker for the porkchops beside it and put that coal in; the smelt then failed with "internal error:
  Error: Can't find coal in slots [3 - 39]" and took its furnace back empty. One model call and the run's last minute.
- **The change** (`src/body/smeltKeep.ts`, used in `cook.ts` and `crafting.ts`):
  - `mc.smelt` hands what it uses to `cookBeside`: its input and its fuel (`smeltUses`; the input that is its own fuel, 19i,
    counted for both);
  - while `cookBeside` runs, the cook reflex reads the inventory without them (`withoutKept`, in `inventoryOf`): its fuel is then
    the wood beyond the reserve (6o's order otherwise as before: coal first where coal is the body's), or it cooks nothing;
  - before the furnace's slots are filled, `smeltIn` counts the input and the fuel again (`smeltShort`): one gone since it was
    chosen is refused as `missing_item`, before anything is put in.
- **The knob**: `smeltKeepKnobs.on` (`FUEL1=off`: the line, the cook reflex sees all that is carried and the furnace's put fails
  as before).

## Model-facing text

`mc.smelt`'s new refusals (`missing_item`), only where something took the input or the fuel between their choice and the
furnace:

- "the fuel named for it is gone as the furnace was filled: need 1 coal, have 0; nothing put in (the events say what took it)"
  ("chosen" for a fuel the body chose);
- "raw_iron gone as the furnace was filled: need 3 to smelt, have 1".

A smelt that made its own furnace adds the furnace's words in brackets, as for every failure there. No prompt line changed.

## Tests

- `src/body/smeltKeep.test.ts` (3 tests): what a smelt uses; the run's inventory seen by the cook reflex without the smelt's coal
  and raw iron, the wood still its; the refusals' words, named and chosen, the input short, the input that is its own fuel.
- `src/body/fuel1.itest.ts` on a test server made for it, both arms, 1 rep: a furnace beside the bot, a smoker carried, the
  reflexes on, `mc.smelt("raw_iron", 3, { fuel: "coal" })` with 3 raw iron, 1 coal and 8 porkchops:

  | Case | Line | Fix |
  | --- | --- | --- |
  | coal | the cook reflex: "put 8 porkchop in the carried smoker ... with 1 coal"; the smelt: "internal error: Error: Can't find coal in slots [3 - 39]", no ingot | no cooking (no fuel of the body's); 3 iron_ingot in 30.7 s |
  | wood (16 oak planks, 8 oak logs too) | the same coal into the smoker and the same error | the smoker's fuel 6 oak planks; 3 iron_ingot in 31.9 s |

  The line reproduces the run's error word for word.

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

- The eval's three runs had no smelt whose fuel the cook would have taken (run 3 carried no coal): the case is the body's and the server test reproduces it.
- The refusals' words were not seen in a server test: with the cook reflex kept off, nothing else in the test takes the fuel (a
  drop, a reflex's craft) between its choice and the furnace.
- The body's own smelts of ore (7p's iron budget) and the cook reflex between programs are as before.
