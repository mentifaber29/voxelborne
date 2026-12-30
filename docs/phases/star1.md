# Round star1: the nether star picked up, and a walk past a corner against a current

2026-12-29, on `claude/bosses-golem-wither`. The owner (translated): "Does the bot reliably collect the nether star after the
wither was killed? That should be the standard, or why did it hop some 80 times in the last tests and hang before it collected it?"

## 1. How reliable it was

Counted over the fights of `docs/phases/wither1.md`, section 9 (one golem), and a run after it (mode13, two as its model asked):

| Fights | Star in the skill's own call |
| --- | --- |
| Server tests, few items carried | 10 of 10 |
| Server tests, every slot full, before wither1b's room for the star | 0 of 2 |
| The same with it | 6 of 6 |
| Runs with claude-haiku-5-5 | 3 of 5 |

In each of the two runs left the star was in the inventory soon after the call: once the body threw its spoil out as the call ended (a full
inventory, mended in wither1b), once the model walked to it after the walk below had hung.

## 2. The case

The second run of a `wi1-wither` check of 2026-12-29 (its trace is not in the repository), t 503 to 584 s (80 seconds, not 80 hops). The wither was dead, its star about
at (-10680, -30, 3569). The bot stood in block (-10676, -30, 3573) in water, x and z the same, y between -30 and -28.6, for all five
walks of 15 s to the star. Each walk's search says success, 4 moves, and "stuck" two to four times; nothing was dug, set or picked up.
Four moves for 4 blocks west and 4 north are four diagonal steps.

The water: a dungeon lies beside the place (its spawner at (-10681, -26, 3565)), with water of its own at y -26. The same world on
a test server (the tests' seed) has solid deepslate where the bot stood and the star lay: the wither's blasts had made that room, and the dungeon's water ran into it.

## 3. The cause

Rebuilt in the arena (`src/body/currentCorner.itest.ts`): a way one block wide through stone, its steps diagonal, a source at its end, so
that the water runs toward the bot; walks of 15 s with the goal the skill uses. The same picture: x and z the same, y from 0 to 1.6, "stuck" three or four
times. Dry, the same ways take 0.8 to 1.4 s.

The pathfinder plans a diagonal step past a corner whose one side is open and the other rock. In water a body's push is 0.02 a tick (the
library's physics). Turned to the diagonal, the open side's part of it is 0.014, and a current pushes 0.014 a tick. The body lies at the
corner and the current takes the rest. After 3.5 s the plugin plans again, with the same step first.

What the real room looked like is not in the trace: that its corner was such a one is read from the four moves, the water and the picture.

## 4. The change

- `src/body/currentCorner.ts` (`CURRENT1=off`: the line), wired into the walk's diagonal moves in `src/body/nav.ts`: no diagonal step past a
  closed corner where water runs and the open side has a floor; two straight steps instead. For every walk, not the wither's alone. Dry ground, still water,
  two open sides and an open side without a floor are planned as before.
- `src/body/witherFight.ts`: a star still in sight when the call ends is the next call's (`mc.fightWither()` again goes for it alone, as after a call
  that was cut), and the call's words and the pack say so. A star the bot picked up meanwhile is not looked for: that call is for a new wither.

## 5. Measured

The corner, on a test server, walks of 15 s, the first four rows 2 and 3 blocks high (seconds; "hang": the walk did not finish):

| The way | Line, 2 high | Line, 3 high | Mended, 2 high | Mended, 3 high |
| --- | --- | --- | --- | --- |
| the corner north | hang | hang | 7.0 | 5.0 |
| the corner west | hang | hang | 7.0 | 5.1 |
| one corner, then straight | hang | 8.0 | 10.0 | 7.9 |
| eight steps | hang | 7.4 | 9.5 | 6.7 |

The line hung in 6 of 8 (and in the same 6 of 8 in a run before), the mend in none of 8 (none of 8 before). It often gets round with a block dug and set instead of the wade: water is dear for the walk.

Whole fights, one golem, easy, natural rock at y -30 (`src/body/witherFightWither1.itest.ts`):

- Every slot full, begun where the hanging run began its fight (`WITHER1_PLACE="-10664,3572"`), a world of its own each: star 2 of 2 with the mend, 1 of 1 on the
  line. The wither took another way each time and no walk stood in water there: these fights say that the star is picked up at that place, nothing of the mend.
- The first call made to end without the star (`WITHER1_STAR=second`), called again: the second fetched it, no second wither, 1 of 1.

Other walks in water, on test servers with the mend: `runLipLip1` 6 of 6, `waterDig` 1, `rawCorner11a` 3, `water6m` 6, `waterExit7m` 5, `crouch1` 2, `swimRiver13f` 10,
`lavaComingFlow1` 3, `water6w` 4, all passed. `diagonalDig.itest.ts` fails 4 of 4 ("12 to 18 digs refused: Digging aborted"), with the mend off and on `main` (`0bafa46a`)
just the same: older, no water in it, not looked into here.

**With a model** (claude-haiku-5-5, easy, `--check`, one run each, 2026-12-29):

| Run | Seconds | Model calls | Fight s | Ingots | Lowest | The star |
| --- | --- | --- | --- | --- | --- | --- |
| wi1-wither | 450 | 6 | 24.5 | 8 | 18.3 | by the skill |
| wi2-nether-star | 604 | 13 | 35.9 | 11 | 17.5 | by the skill; its first call was cut before the summoning (section 6) |

Also run on the final code: `npm run typecheck` clean; `npm test`: 6472 tests, 4 failed, the four digests of `clean1` that fail on `main` too.

## 6. The standstill watch blind to digs

In that `wi2-nether-star` run the first `mc.fightWither()` was cut after 69 s: "standstill: the bot stood still 69 s (moved 1.1 blocks)". It was digging the
wither's room: the diamond pickaxe went from 94 to 90 % in that time, about 60 blocks. The inventory was full (0 free slots), so no
item changed; and the watch, which counts a block dug as work (10k), had counted none in the whole call.

The cause is one that 13b (`src/body/fallLog.ts`) and gf1 (`src/body/gatherSurface.ts`) met before: mineflayer-pathfinder's reset while digging takes every listener of
`diggingCompleted` away (`removeAllListeners` with a second argument, which is no filter). They put theirs back; the watch did not. Now it looks once a second and puts
its own back (`src/body/standstill.ts`; `standstill12k.test.ts` has the case, red without the line). It holds for every program that digs from one spot with a full inventory after such a reset.

On the final code, every slot full: two more fights, star 2 of 2, no death, neither cut by the watch (one cut three times by lava running at the bot, called
again each time; one with its star left to the second call). Whether the reset came in them is not known: the watch had not cut the fights before the mend either.
`standstill10k.itest.ts`: 5 of 6 twice; the sixth ("the cooking wait at its station is a wait") is red on `main` (`0bafa46a`) the same way: it sets
the server to peaceful, where the body cooks nothing by itself since peace1 (0 beef cooked; read in the code, the test not mended here).

## 7. Open

- The mend of section 4 was not seen at work in a whole fight: no wither since led the bot into a current.
- A walk against a current with no floor on the open side, or no way but the diagonal, stands as before.
- Rowed, ridden and swimming ways of the body's own (`swim.ts`, the flights in water) plan by rules of their own and were not looked at.
