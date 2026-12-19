# Round stone1b: the stone dug "until stone, some 10 blocks down"

On main after stone1 (`c6b35868`) and smelt1, in the main checkout. Model-facing text only: `src/brain/prompt.ts`, with
stone1's test (`src/brain/promptStone1.test.ts`). The owner's word of 2026-12-13 (through a side chat, translated): the
sentence with "a few blocks" is to read more like "until stone, some 10 blocks down".

In short:

- **Why** (stone1's three fix runs, `runs/stone1/fix`): two of the three read stone1's "a few blocks" as 5. Run 1 called
  `mc.digDown(61)` at y 66, run 2 `mc.digDown(Math.floor(p.y)-5)`. Both pits ended in earth (y 66 to 63 and 66 to 62, no stone or
  one). The stone then came of `mc.collect` beside the pit, and run 2's stone pickaxe came only at 3.5 min. Run 3 dug from y 74 to 64
  and had 8 stone at once.
- **The change**: stone1's stone line, from
  "mc.digDown a few blocks where you stand, 16 blocks or more from your spawn point, a staircase on dry ground (under grass or
  dirt, stone usually lies a few blocks down)"
  to
  "mc.digDown where you stand until stone, some 10 blocks down (grass and dirt lie over it), 16 blocks or more from your spawn
  point, a staircase on dry ground".
  The rest of the line stays: ", then walk back up it. Never stone seen at or in water." The bracket's "a few blocks down" went
  with it. "a few blocks" stays elsewhere in the prompt only in `mc.digDown`'s API line ("move a few blocks and call it again"
  when every direction is blocked), which says something else.
- **The knob**: `STONE1B=off` gives stone1's prompt byte for byte (checked against `c6b35868`'s file, solo and team).
- **Size**: the solo prompt 9,190 tokens before smelt1 (stone1: 9,192), the team prompt 9,409 (9,412): no bound changed.

## Model-facing text

The stone line of the system prompt's "Minecraft facts", above. Nothing else.

## Tests

- `src/brain/promptStone1.test.ts` follows the knob: the stone line's words of the arm, and on the fix no "a few blocks" between
  the stone line and the wood line. With `apiReference.test.ts` and `packs.test.ts`: 24 of 24 on the default, `STONE1B=off` and
  `STONE_FIRST=line`.

## Measured

Three short evals (`t3-iron-pickaxe` from nothing, `EVAL_MAX_SECONDS=900`, vanilla perception, the default model, one test
server; traces `runs/stone1b/fix`). Both rounds on: smelt1's measure is in `docs/phases/smelt1.md`. `BRAIN_ROUTER=rules`, because
stone1's runs were older than rt3 (since rt3 an eval asks the router), so that the line is stone1's three fix runs and only
the texts differ. Each run starts at a spot of its own. 44 model calls, about 3 cents. The trace reader is the scratchpad's
`stone1_eval.py`, extended by the dig's y and the smelt calls.

| | stone1 fix (line) | stone1b |
| --- | --- | --- |
| The first dig's target, under the feet | 5, 5 (`Math.floor(p.y)-5`), 12 | 12, 10, 11 and 13 (run 3: two calls) |
| The first dig itself | y 66 to 63, no stone; 66 to 62, 1 stone; 74 to 64, 8 stone | y 72 to 61, 21 stone; 63 to 55, 9 stone and 8 diorite (reached); run 3: refused twice, water on all four sides |
| Stone pickaxe (min) | 1.4, 3.5, 1.4 | 1.8, 2.6, 4.1 |
| All three stone tools | 3 of 3 | 1 of 3 (run 1 at 1.8 min) |
| Iron pickaxe in 15 min | 2 of 3 | 1 of 3 (run 1 at 10.1 min) |

- Every dig aimed 10 to 13 blocks down, and where the ground let it dig (runs 1 and 2), the dig itself brought the stone of all
  three tools; no `mc.collect` beside a pit.
- Run 3 started on land amid lakes: its two digs were refused by the body's water rule (wdig1: water on all four sides of the
  stair's first step), the model walked from shore to shore, and took its first stone with `mc.collect("stone", 8, { maxDistance:
  12 })` at a shore, the bot standing in water after (7 cobblestone at 4.0 min). The prompt's "Never stone seen at or in water"
  did not hold there; the dig's new words played no part. The stone pickaxe came at 4.1 min.
- The axe missing in runs 2 and 3 is not the stone's: run 2's four `mc.collect("*_log", 1)` felled four whole trees (19 logs),
  a body routine made 3 birch doors of the planks, the sticks ran out, the body's early_gear made the stone pickaxe, the axe
  failed for want of a stick ("2 stick (have 1)") and the model went on to iron; run 3 had 5 cobblestone and 3 sticks after
  early_gear's pickaxe and crafted the sword only. stone1's first look had the same shortage of sticks.
- The iron pickaxe: run 2 dug down three times and strip-mined from 11.2 min, run 3 found its iron 40 blocks off and smelted at the
  end (smelt1's record). Three runs at three spots say little of it either way.

## Not tested, open points

- Three runs; a spot with no dry ground near was the third.
- Stone at water: the prompt's line does not hold the model where a dig down is refused for water and stone lies at the shore.
- The axe after early_gear's stone pickaxe: the sticks it uses and the doors a body routine makes are not reckoned in the 4 logs.
