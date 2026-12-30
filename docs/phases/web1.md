# web1: a cobweb is cut again

Round of 2026-12-19, on `main` at e93a89b5. The cause was found in [door3](door3.md), section 4b; the owner, asked whether the
web's cut and the creeper's rule are to be mended: "Mend both" (translated). The creeper's rule is [creep1](creep1.md).

Files: `src/body/aim.ts` (`webDigKnobs`, `WEB1=off` the line; `webAhead`, `lookMeets`), `src/body/crosshair.ts` (a comment),
`src/body/web1.test.ts` and `src/body/web1.itest.ts` (new), `src/body/webDigs20e3.itest.ts` (asserts now), `AGENTS.md`, this
record, the roadmap's entry.

## 1. The case

Since dig1 (2026-12-12) no dig with a look cut a cobweb: "cannot dig cobweb at (...): given up 0.0 s into the dig, it left the
crosshair: the look could not follow it (0 degrees in a tick)". In the cloud's runs `cut_web` ended "cut 1" to "cut 3" up to that
day and "cut 0" in all 70 counted since; 17 runs had digs of webs given up, 89 in one; in tobycm12's run 110 the webs held
`break_spawner` off a cave spider spawner three times, and the bot died beside it. In the stronghold of `stronghold14x` the search
stood by a web in the library until its time was out, in 4 red runs.

## 2. The cause

The dig's watch asks each tick whether the look meets the block (`aim.ts` `lookMeets`): its collision shape, or the outline of a
block with none. A cobweb has no collision shape, and xh1 left its outline out of the crosshair's rule on purpose (`LEFT_OUT`:
20e4 and 20e6 have a rule of their own for what lies behind a web). So nothing of a web could be met. snow1 mended the same for
powder snow, head1 for the block the eyes are in. Read offline over every block state: no other block that takes time to dig is
left without both shapes (water, lava and wall states that show nothing aside).

## 3. The change

A dig's own cobweb is met on its whole cell, which is its outline in the 1.21.11 client: from outside where the look enters the
cell within reach with no block and no outline before it, and at once from inside it.

Unchanged: the web is still left out of every other look. A hit through a web, and a dig of a block (or of a second web) behind a
web that no point past it shows, go through it as before (xh1, 20e4, 20e6). Which webs are cut and with what is 20e to 20e6's.

## 4. Tests and measurements

Unit tests (`web1.test.ts`): the web met from outside and from inside, not by a look past it, beyond the reach, behind a stone or
powder snow, nor by a place's click; a stone behind a web as before; the knob off (none met).

`web1.itest.ts` on a test server, the cut checked on the server's own block:

| | line | fix |
| --- | --- | --- |
| `mc.mine` of a web 2 off | 0 of 1, refused after 0.3 s | 1 of 1, 2.2 s |
| `mc.goTo` through a tunnel with two webs | 0 of 2, its 12 s out | 2 of 2, there in 2.2 s |
| the box hanging in two webs, `cut_web` | 0 of 2 in 12 s | 2 of 2 in 1.2 s |

`webDigs20e3.itest.ts` (stair, stairall, build, sight): with a sword or shears a web cut in all 16 cases, at the times 20e3
measured (1.6 s in the stair, 0.5 s in the build), with neither none broken. It measured only and had stayed green while no web
was cut; now it asserts both, and with `WEB1=off` its four cases with a tool (stair, sight) are red.

`stuckWeb8y.itest.ts` (8y's mineshaft): 4 of 4 (3 of 4 before), "cut 4 with the sword" in 3.1 and 4.4 s.

`webSpawner20e.itest.ts` (the place of z20a-s1's death, a cave spider spawner behind webs, the arm `fix`, two runs each): the
spawner broken in 2 of 2, after 35 and 36 s; with `WEB1=off` in 0 of 2 in 45 s, no web gone. No death in either.

Neighbours, all green: `digWatch` (dig1's own), `crosshair` (xh1's), `webWalks20e6` (24 of 24; a dig behind a web as before),
`webLeave20e2` (42 of 42, out at 20e2's times: 1.8 s without a tool, 1.2 s with shears, 16 and 6.4 s in the air).

The whole search of `stronghold14x`, with creep1 as well: [creep1](creep1.md), section 4.

The unit tests (6,265): 6,254 pass, 7 fail, none by this round: `28c4`, `boxControl`, `programs` and `supervisor` fail at e93a89b5
too; `10z`, `19f5` and `28c3` pass alone (the machine was busy with three servers).

## 5. Open

- A web behind another web is dug through the first when no point of it shows past that one: a player's crosshair meets the near
  one. `cut_web` takes the web at the eyes first, so it is met seldom; as before the round.
- Not seen in a run with a model.
