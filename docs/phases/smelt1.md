# Round smelt1: mc.smelt takes what smelting gives as its item too

On main after stone1 (`c6b35868`) and xh2b (`9b041065`), in the main checkout. The owner's word of 2026-12-13 (through a side
chat, translated): "build the automatic way as its own round".

In short:

- **Why**: in stone1's evals both runs that smelted (fix runs 1 and 2, `runs/stone1/fix`) first called
  `mc.smelt("iron_ingot", 3)`, were refused `missing_item` ("need 3 iron_ingot to smelt, have 0") and then called
  `mc.smelt("raw_iron", 3)`: one model call and 36 and 66 s. Run 1 looked at `mc.recipes` between, which knows no furnace. It is
  older than stone1's cut of the prompt's smelt clause: in tobyclara2's whole runs and the `t3` runs of 2026-11, 22 of 49 runs
  that smelted iron or gold made such a call at least once (36 such calls against 107 right ones), with the clause in the prompt.
- **The change** (`src/body/smeltFrom.ts`, used at the top of `crafting.ts` `smelt`):
  - an item that is a smelting input and is carried is smelted as itself, as before (stone carried is smelted into
    smooth_stone, whatever cobblestone is carried too);
  - otherwise an item a furnace makes is read as the output: the input that goes in is the first of its inputs carried in the
    count asked, else the one carried most, else its first, whose refusal names it ("need 3 raw_iron to smelt, have 0");
  - the inputs are ordered raw first, then the ore, then the deepslate ore (`iron_ingot`: `raw_iron`, `iron_ore`,
    `deepslate_iron_ore`);
  - the result says it in a field `read` ("iron_ingot is what smelting gives; it is smelted from raw_iron, iron_ore or
    deepslate_iron_ore: raw_iron went in"), and a refusal for want of the input adds the same words in brackets;
  - everything after (the body's loads taken back, 7p's ingots credited, 19g4's table wood, the fuel, the furnace) works on the
    input as before.
- **The table** (`SMELT_FROM`): the game's smelting recipes of 1.21.11 (its 73 smelting
  recipes and the item tags they name: charcoal of the 36 logs that burn, glass of sand and red sand, leaf_litter of the
  leaves), 58 outputs. The nuggets a furnace makes of iron, gold and copper gear are left out: an output's name never melts a
  tool or a piece of armour. Nothing of the game's files is in the repository: the item names only, as a table.
- **The knob**: `smeltFromKnobs.on` (`SMELT1=off`: the line, the item is what goes in).

## Model-facing text

- The `mc.smelt` line of `src/brain/apiReference.ts` (in the system prompt): after its return type, new: "item: what goes in or
  what comes out (raw_iron or iron_ingot)."
- `mc.smelt`'s result: the field `read` (above), only when the item was read as the output.
- `mc.smelt`'s refusal `missing_item` "need N `<input>` to smelt, have M": when the item was read as the output, the input named is
  the output's (raw_iron, not iron_ingot) and the words end in "(`<output>` is what smelting gives; it is smelted from `<inputs>`)".

Size: the smelt line's 16 tokens. The solo prompt 9,205 tokens (its bound 9,300), the team prompt 9,425 (9,428 with stone1's
stone line): its bound raised from 9,420 to 9,430. The OpenAI request snapshot holds no prompt text and is unchanged.

## Tests

- `src/body/smeltFrom.test.ts` (4 tests): an ingot named is its raw ore carried, the input named stays the input; the first
  input carried in the count, else the one carried most, else the first; food, glass, charcoal and stone by what they become,
  stone carried smelted as stone; the words of the inputs; no gear's nugget in the table and no gear among the inputs; every name
  of the table an item of minecraft-data 1.21.11, raw kinds first; the knob off is the line.
- `src/body/smelt1.itest.ts` on a test server made for it, both arms, 1 rep (the choice is deterministic):

  | Case | Line | Fix |
  | --- | --- | --- |
  | `smelt("iron_ingot", 3)`, 3 raw iron | refused: need 3 iron_ingot to smelt, have 0 | 3 iron_ingot in 32.6 s, the carried furnace set down and taken back, `read` as above |
  | `smelt("glass", 2)`, 2 sand | refused: need 2 glass | 2 glass ("sand went in") |
  | `smelt("stone", 1)`, 1 stone and 4 cobblestone | 1 smooth_stone, the cobblestone kept | the same, no `read` |
  | `smelt("iron_ingot", 3)`, no ore | refused: need 3 iron_ingot | refused: need 3 raw_iron to smelt, have 0 (iron_ingot is what smelting gives; it is smelted from raw_iron, iron_ore or deepslate_iron_ore) |

- The unit tests of smelting, crafting and the prompt (cook, crafting, smeltBack7x, smeltRods19i, smeltRods19i2, tableKit19g,
  tableKit19g4, apiReference, promptStone1, packs, openaiRequests): 93 pass.

## Measured with the model

Three short evals with stone1b, the owner's go of 2026-12-13 (`t3-iron-pickaxe` from nothing, 15 min, vanilla perception, the
default model, `BRAIN_ROUTER=rules` as stone1's runs; `runs/stone1b/fix`, set out in `docs/phases/stone1b.md`). The line is
stone1's three fix runs.

| | stone1 fix (line) | smelt1 |
| --- | --- | --- |
| `mc.smelt` calls | 4: `iron_ingot` refused, `raw_iron`; `iron_ingot` refused, `raw_iron` | 4 |
| Of them the output named | 2, both refused (missing_item, need 3 iron_ingot) | 3: `iron_ingot` (run 1: raw_iron went in, 3 ingots, the iron pickaxe 34 s after), `cooked_mutton` (run 2: 6 of mutton, `read` in the program's return), `iron_ingot` (run 3: raw iron going in when the run's time ended) |
| Refused for want of the input | 2 | 0 |

- The model names the output as often as before (3 of 4 calls): it now goes through.
- Run 3's other call, `mc.smelt("raw_iron", 3, { fuel: "coal" })`, failed for another cause, not smelt1's path: the body's cook
  reflex (6l) put the one coal into the smoker it made of the furnace for 8 porkchops, and the smelt's fuel was gone ("internal
  error: Error: Can't find coal in slots [3 - 39]"). Open, below.

## Not tested, open points

- Three runs, 4 smelt calls.
- The cook reflex takes the fuel the smelt named (run 3 above): a fuel a program names is not kept from the body's own load, and
  the smelt ends in an internal error, not an error with a code.
- `mc.recipes("iron_ingot")` still knows no furnace (it lists the crafting recipes only); run 1 asked it between its two calls.
- An output with inputs of more than one kind carried in too few each (2 raw iron, 2 iron ore, 3 asked) smelts the kind carried
  most and is refused for the count, as before for the input named.
