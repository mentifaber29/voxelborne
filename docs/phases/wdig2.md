# Round wdig2: mc.digDown refused for water beside the stair walks to dry ground and digs there

On main after chain1 (`5b72cbdf`), in the main checkout. The owner's word of 2026-12-13 (through a side chat, translated): when
there is water beside the start of the stair, digDown walks to the nearest dry spot and digs there instead of refusing. Dry: firm
ground, no water within about 3 blocks of the first stair step, 16 or more blocks from the spawn point. Only what the bot sees or
knows is searched; at most about 32 blocks walked, past that refused as today with the nearest dry land named. The result says
where it went and why.

In short:

- **Why**: stone1b's run 3 (`runs/stone1b/fix`, 0.9 to 4.0 min). The model's walk ended in water, `mc.digDown(52)` was refused
  "every direction is blocked here: north: water at ...", its walks to `mc.nearestLand` went from shore to shore (the nearest land
  is the shore), and a second dig there was refused the same way (no block carried to fill with). It then took its stone with
  `mc.collect` at a shore and stood in water after, against the prompt's "never stone seen at or in water".
- **The change**:
  - `src/body/drySpot.ts` (pure `drySpotFrom`): the columns nearest first, up to 64 across; a column's ground as
    `mc.nearestLand` reads it (`landScan.ts columnGround`: a solid block with two open dry cells over it), a full block, not sand
    or gravel, not leaves; the feet over the dig's target; no water or lava in the box 3 across each way from 5 under the feet to
    1 over them; 16 or more from the world's spawn point (`bot.spawnPoint`, as `wander.ts`); the ground block in sight now
    (`perception.ts seenNow`: every cell in the open profile, the sight rays in the vanilla one);
  - `src/body/descend.ts digDown`: after the stair loop, when it made no step, stopped "every direction is blocked" and a
    direction's problem was water, it looks for such a spot; within 32 it walks there (`runGoal`, `GoalBlock`) and digs again
    from there, once (a fifth parameter: no second walk); the result's `dry` says it. Farther, or none, the refusal is as before
    with the nearest dry ground in sight named, or that there is none within 64. A walk that fails is said in the refusal.
- **The knob**: `drySpotKnobs.on` (`WDIG2=off`: the line, the refusal as before).

## Model-facing text

- `mc.digDown`'s result field `dry`, only when it walked: "water beside the stair at (x, y, z): walked 6 blocks to dry ground at
  (x, y, z) (no water within 3 blocks) and dug from there".
- After the refusal's own words: "; the nearest dry ground in sight (no water within 3 blocks) is at (x, y, z), 40 blocks off:
  walk there first", "; no dry ground in sight within 64 blocks (no water within 3 blocks of the stair's start)", or "; the walk
  to dry ground at (x, y, z), 6 blocks off, failed (code: message)".
- The prompt and the API reference are unchanged (the team prompt is at 9,425 of 9,430 tokens).

## Tests

- `src/body/drySpot.test.ts` (3 tests, a built world): from a lake the spot 4 past the shore (the shore itself has water 1 off);
  past sand, past leaves, 16 from the spawn point, the ground in sight only, none with the feet at the target, none over a
  flooded cave 4 under; a sea wider than the search and a search's reach too short: none.
- `src/body/wdig2.itest.ts` on a test server made for it, both arms, the vanilla profile, a stone pickaxe and no block carried:
  the arena's floor 14 deep of stone, a pond 2 deep over its west part, the bot on an island of one block in it.

  | Case | Line | Fix |
  | --- | --- | --- |
  | pond: dry stone from 3 east of the island | refused at once: water all four ways | walked 6 blocks to (6, 0, 0), dug 10 steps to its target in 26.5 s; `dry` said so |
  | sea: water over the whole floor but the island | refused at once | refused at once, "no dry ground in sight within 64 blocks" added |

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

- Whether the model reads `dry` and the named ground is not seen: the eval had no stair refused for water.
- The walk is the pathfinder's: through water it swims, and a walk over 32 blocks is never made by the body.
- The spot is ground in sight now: in the vanilla profile a spot behind the bot's back or over a rise is not found, and the
  refusal then says none is in sight.
- The 16 blocks from the spawn point are reckoned from the world's spawn; a bed's spawn is not asked.
