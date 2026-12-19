# Round snow1: powder snow in the crosshair's rule: met as a full cube, at once from inside, broken on the way

On main after xh2c (`0593653f`), in the main checkout. Test servers made by `npm run test:file` for each run and removed after. Scratch, not
committed: `snow1-itest.out`, `snow1-itest2.out` and `snow1-run2.log` in the session's scratchpad.

In short:

- **The owner's word** (2026-12-13, through a side chat, translated): test the crosshair's and the digs' rules again (xh1, xh2,
  xh2b, dig1, dig1b, wdig1: only what is in direct sight now may be hit or dug) while the bot is in powder snow. It sinks there
  and loses its target; inside the block it sees nothing but the block it is in. Check with a server test, old against new, what
  hits and digs do in and beside powder snow (stuck, held off by the gate, or hitting without sight), and fix it if it is wrong.
- **The game** (as the 1.21.11 game behaves):
  powder snow has no collision shape (but a full cube for an entity that may walk on it, leather boots, and a lower one for
  a fall of more than 2.5) and no visual shape. Its outline shape is a full cube. The crosshair's ray goes by the outline
  (xh1), and a ray that starts inside an outline meets it at once. So a player whose eyes are in powder snow hits and digs nothing but that block, and one outside meets the
  snow before whatever is behind it. A held click breaks it in a few ticks (0.25 hard: 8 ticks by hand).
- **The line** (main): xh1 left powder snow out of its rule (`LEFT_OUT`), and minecraft-data gives it no collision shape, so
  every ray went through it. Measured (below): the body hit a pig through the snow its eyes were in and through a wall of it, dug
  a stone through it, and could not dig powder snow at all: dig1's watch (`aim.ts lookMeets`) found no point of a block with
  neither a collision shape nor an outline and gave the dig up at once ("it left the crosshair: the look could not follow it").
  A bot sunk in it could not dig its way out.
- **The change** (`crosshair.ts`): powder snow is in the rule (its outline the table's full cube, xh1's numbers), and a click
  breaks it on the way (`plantClick`), as a plant: a hit whose crosshair meets it first breaks it and the next swing hits; a dig
  of a block behind it digs it first. Held for good instead, a body in powder snow would never strike back. With xh2c the fight's
  gate lets such a click out.
- **The knob**: `powderSnowKnobs.on` (`SNOW1=off`: the line, left out).

## Model-facing text

None new. The rule's own words name the block as for a plant: "a hit at ... not made: the click broke the powder_snow at ... in
the crosshair before it", and a dig refused past it would say "the powder_snow at ... is before it in the crosshair".

## Tests

- `src/body/snow1.test.ts` (4 tests): its outline a full cube, met at 0 from inside and on its face from outside, none with the
  knob off; a click breaks it (and not a snow block), not with the knob off; a hit from inside it and past a wall of it plans the
  click on it, as asked with the knob off; xh2c's gate takes the snow the eyes are in as the click's block, met at 0.
- `src/body/snow1.itest.ts` on a test server made for it, both arms, 2 reps a case, xh1 and xh2c on in both; judged at every
  packet by the look and position written: a hit or dig whose line from the eyes crosses powder snow before its target, the eyes'
  own cell counted, is "through".

  | Case | Line (left out) | Fix |
  | --- | --- | --- |
  | inside: the bot in powder snow 2 high, a still pig 2 south, direct hits | 2 of 2: 8 hits, all through the snow at its eyes | 2 of 2 (3.3 s): the snow at the eyes broken, 8 hits on |
  | insideFight: the same, combat.ts's fight | 2 of 2: 4 hits through | 2 of 2 (5.4, 5.1 s): the snow broken, 6 hits on |
  | wall: powder snow 2 high in the cell between | 2 of 2: 8 hits through | 2 of 2 (3.3 s): the snow in the crosshair broken, 8 hits on |
  | digInside: in the column, a stone at eye height east | 2 of 2 (0.6 s): dug through the snow | 2 of 2 (1.0 s): the snow at the eyes first, then the stone |
  | digWall: a stone 2 south behind powder snow | 2 of 2 (0.5 s): dug through | 2 of 2 (1.0 s): the snow in the crosshair first |
  | digOwn: in the column, the snow its feet are in | 0 of 2: given up at once, "it left the crosshair: the look could not follow it" | 2 of 2 (0.9 s): the snow at the eyes first, then at the feet |

  Every dig and hit packet of the fix met its target first (on); the line's were all through. Before xh2c the fight case of the
  fix struck nothing in 12 s (its one valid rep): xh2's gate held every call (`docs/phases/xh2c.md`).

A follow-up commit: bows2's guard (`src/body/testing/spawnHandGuard.test.ts`) lists snow1's still pig as bare on purpose (a
summon of a kind in a variable), as xh2b did for xh1's arena; `npm test` on snow1's commit had failed that guard.

## Not tested, open points

- No eval, and no run in a world with powder snow (snowy slopes, grove biomes).
- What the bot perceives (the vanilla profile's sight) is not touched: from inside powder snow it still sees round it.
- A placement's click (xh1 left placing as it was) still goes through powder snow.
- A bot that sinks into powder snow during a dig (a dig begun from its top) gives the dig up as dig1 does for any block that
  leaves the crosshair; that was not run.
- Getting out of powder snow (climbing without leather boots, freezing) is the hurting-block reflex's and was not looked at.
