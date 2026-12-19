# Round xh2c: the hit's gate lets out a call whose look meets a block the click breaks before the box

On main after wdig2 (`362cd293`), in the main checkout. Found by snow1's server test (the owner's word of 2026-12-13: test xh1,
xh2, xh2b, dig1, dig1b and wdig1's rules again with the bot in powder snow). Test servers made by `npm run test:file` for each run
and removed after. Scratch, not committed: `snow1-itest.out`, `snow1-grass-before.out`, `xh2c-off2.out`, `xh2c-on.out` and their
`.log` files in the session's scratchpad.

In short:

- **The case**: snow1's first measurement. The bot stood in powder snow up to its eyes with a still pig 2 south; with powder snow
  in xh1's rule, combat.ts's fight (`mc.attack`) struck nothing in 12 s: no hit, no click on the snow. The same on main for
  xh1's own cases, which xh1 had done 3 of 3: a chicken in short grass, a pig in tall grass and a cow behind tall grass each
  stood 15 s untouched.
- **The cause**: xh2's gate (`fightLook.ts hitAllowed`) lets a hit's call out only when the look the server has meets the box
  first (`aim.ts lookMeets`, xh1's outlines included). Where a block that xh1's rule makes the click's (a plant: `plantClick`)
  stands before every part of the box, no look meets the box first, so the call never went out. Had it gone out, vanilla.ts's
  `bot.attack` would have planned that click ("break": the plant broken, no hit made) and the next swing would have hit, as in
  xh1's measurement before xh2. xh2 measured its own fights (no plant before the mob), and xh2b put xh1's arena on bows2's list
  without running it again.
- **The change** (`fightLook.ts`): `breaksBefore(bot, target)`: the look the server has, from the eyes it has, reaches the box
  within 3 and meets first (`crosshair.ts outlineOnLine`) a block `plantClick` breaks, with no solid block before it. Such a look
  passes the gate's first check (counted as `breaks`); the settling over the watchers' ticks still holds it as before.
- **The knob**: `fightLookKnobs.breaks` (`XH2C=off`: held, xh2 as committed).
- **The test harness**: `crosshair.itest.ts` took the last rep's mob, killed by command and still in `bot.entities` for its
  death's ticks, when the last rep had left it alive: such a rep was "done" in 0.6 s with no hit. It takes a new entity only now
  (snow1's server test the same).

## Model-facing text

None. The fight's result and events are as before; a click that breaks a plant was already said by xh1 ("a hit at ... not made:
the click broke the ... in the crosshair before it").

## Tests

- `src/body/fightLook.test.ts` (one test more): a chicken in short grass, the sent look on its middle: the grass; a torch there:
  none; nothing in the way: none (snow1's test has the eyes in powder snow); the gate passes the grass's look to the settling, and holds it
  off with the knob off.
- `src/body/crosshair.itest.ts`, crosshairKnobs on (xh1 as committed), 2 reps a case, the gate's knob off against on:

  | Case | Gate off (xh2 as committed) | Gate on |
  | --- | --- | --- |
  | chicken in short grass, the fight | 0 of 2: 15 s each, no hit, no click | 2 of 2 (3.4, 3.5 s): the grass broken, 2 hits |
  | pig in tall grass (both halves) | 0 of 2: 15 s each | 2 of 2 (4.1, 4.1 s): the grass broken, 4 hits |
  | cow behind tall grass | 0 of 2: 15 s each | 2 of 2 (3.9, 3.7 s): the grass broken, 4 hits |
  | pig in short grass, its back over it | 2 of 2 (3.5 s): 4 hits | 2 of 2 (2.5, 3.5 s): 4 hits |

  No hit or dig through an outline in any rep (the packets judged as xh1's test does).

- snow1's server test (`docs/phases/snow1.md`), the fight in powder snow up to the eyes: before xh2c, its one valid rep struck
  nothing in 12 s (no hit, no click; the other took the last rep's pig); with it, 2 of 2 (5.4 and 5.1 s: the snow at the eyes
  broken, then 6 hits on the pig in all).

## Not tested, open points

- The shield fights (shield.ts) go through the same gate; no case with a plant before the mob was run with a shield.
- A plant that stands before every part of the box at every reach (a chicken in grass) is broken each time the fight meets one:
  in a meadow the fight clears the grass round its mob, as a player's clicks do.
