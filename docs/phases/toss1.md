# Round toss1: a group's flight that gets nowhere ends in the owner's chain

On local main `6e1f0e28` (biome2), worktree `.worktrees/toss1`, branch `rework/phase-toss1`, beside the owner's eval lanes
(cm4i*, cm4j*). The run: cm4ib-01 (code `7c3e72d6`, 2026-12-15), dead 84 minutes in, in the Nether at (138, 73, -245),
"slain by Hoglin"; its trace from 5028000 to 5048200 (`evidence/toss1/cm4ib-01.run-01.jsonl`, not in the published repository).

The owner's chain for a group (22e, 22e2, 21b): flee first; where the flight goes no further, wall in where the bot stands and
hold; where the walls do not close, fight with the shield up; at low health 21b's pillar or roofed walls. The owner's word
(2026-12-15, translated): should a short moment in the air from a blow not break a flight off? The bot could walk on
after landing; either way the existing chain must work and must not be bypassed through this gap.

## The case

- 5028046: the defend against two hoglins (#12486 east, #12670) on a shelf of soul soil and soul sand (feet 75) over a
  fortress's roof of nether bricks (feet 73); under the roof's edges the lava sea at y 31. Four hurts with the shield "up"
  (5028255 by #12486 from the east, 209 ms after the defend began; 5029356, 5031405, 5033455 by #12670 from the west, the bot at
  x 144.3 to 145.2, #12670 at 142.8 to 143.7, while the defend fought #12486 east, its strike at 5033155). The blows it did
  block show only as the shield's wear (0.92 to 0.88).
- 5035457: the defend cut, "a dangerous group near: 2 hoglin (nearest 1.8); weight 2 of 2"; gap1's hand_over; flee_group.
- 5035459 to 5041611: flee_group 22 times in 6.2 s, each 0.2 to 0.5 s long, four legs each "0 (or 1) in 0.0 to 0.1 s
  unreachable", ended "ran 0 (to 2) blocks ... 2 still within 14", handed over and begun again at once. Three blows in it, the
  shield down each time (5037421 13.2 to 10.7, 5039507 10.7 to 8.2, 5041507 8.2 to 6.2). One flee_rim (5041570). Five
  onto_its_block records between them (the bot set onto its block before a leg, e.g. 5036357 "from 139.53,-248.95 onto
  139,74,-250").
- 5042556: off the shelf onto the roof (6.2 to 5.2); 5042910 the walls at (135, 73, -248), "7 to place, 1 held, can close;
  east a hoglin in it". Health 5.2 to 2.5 (5044006), 0.5 (5046056), dead at 5048110, with no hurt record after 5041507.
- 94 cobblestone carried from 5026484 to the death: no block was set in the fight before those walls.

Why nothing of the chain came: `fleeGroup` (reflexes.ts) takes its no-way end only when its first pick has no refuge
(`legs === 0`). Here every pick had refuges, every leg failed at once, and the loop's own stop (back within 1 of where the
leg began with four refuges ruled out) ended the flight with the plain end's words. Those do not begin "no way out", so the
tick's quiet after a no-way end (`fleeQuietUntil`, 10 s) did not hold; the defend's group cut and the next flight came at the
next tick, the shield down on each walk.

## A moment in the air (the owner's question)

It does not break a leg off.

- The trace: legs failed begun on the ground. `ontoItsBlock` (nav.ts) acts only on a bot on the ground, and five of its
  records stand right before legs that failed. Three blows in 22 flights: most flights began with no blow at all.
- The server (`toss1.itest.ts`, cases `lift-<spot>[-<up>-<ms>]` at the run's three spots, the two hoglins held there):
  16 flights begun in the air, lifted 0.45 to 0.8 up and called 60 to 450 ms later, at y 75.3 to 79.0 (up to 4 over the
  shelf, the height of the run's state at 5041817). 14 planned their first leg from the air at once and walked it (8 to 14
  blocks); 2 (at the rim, 77.4 and 79.0) had no refuge away from them and took 22e's no-way end, walled in (8 blocks). The
  same spots from the ground: the same. In the pen (below) 56 of the line's 140 failed legs began in the air and 84 on the
  ground, the same failure either way.

So nothing waits for a landing: the plugin plans from the cell under the feet in the air as on the ground.

Why the run's legs failed is a disagreement between the flight's own search (`reachableCells`, which found the refuges in
16 steps) and the walk (the plugin's search ran out of cells: "no path" in 0.0 to 0.1 s). Which rule kept the walk off the
refuges on that roof is not in the trace: an eval trace has no flight plan or path, the world was not kept, and the place
read anew from the seed (`tools/toss1/realPlace.ts`, not in the published repository; the fixture `toss1-cm4ib`) lacks what the run's bot changed there. The
drills from the run's three spots walked their legs, but for one sequence (the first `still-sand` and its `lift` twin): four
refuges at the roof's south-west corner (133,73,-261; 130,73,-258; 132,73,-260; 131,73,-259; 16 steps each), the plugin's
best node each time the goal's north-east diagonal neighbour (none with x + z of -127 or less reached), the away search 113
cells where every later rep had 119. Three later sequences did not repeat it, and a census then found nothing but items and
the two hoglins about. Not pinned.

One disagreement is sure, and the drill below is built on it: `reachableCells` steps up onto a fence or a wall (a block under
the cell) and down beyond it; no walk can (1.5 high: the plugin's jump limit is 1.2, as a player's). A pen of fence is a place
with refuges and no way to any of them.

From now on each failed leg is a `flight_leg` record in an eval's trace (`src/eval/runner.ts`): where to, where from, in the
air or not, the walk's error, so that the next such case says which.

## The change

- `src/body/flightNowhere.ts` (new): `flightGotNowhere` (pure): every leg failed (`NOWHERE_OUTCOMES`: no way there, stood
  still, struck at hand), the bot within `NOWHERE_MOVED` (2) of where the flight began, one of the group still within the
  flight's 14, no other end. `NOWHERE_WORDS` "no way out, the flight got nowhere", `nowhereWhy` the legs in its brackets.
  `tossKnobs.nowhere` (on; `TOSS1=off` for any drill's line, as rloop1's `RLOOP1`).
- `fleeGroup` (reflexes.ts): counts such legs; after its terrain and away no-way ends, a flight that got nowhere ends in
  `noWayEnd` as the away rule's (`awayNoWay`): with a mob at hand or holding a cell of the walls, the shielded fight first
  (22e7, 22e8), then the walls and the hold in them; with no blocks the fight with the shield up. Its words begin "no way
  out", so the tick's quiet after it holds as after any no-way end. `noWayEnd` takes the words as an optional argument.
- A `flight_leg` event for each failed leg (reflexes.ts) and in the runner's list of traced events.

Not changed: when a flight begins, the danger weights, any health threshold, the refuges and the legs, the walls', pillar's
and shield's rules, the blaze cage, cell1, cover1. Model-facing text: only the new end's words, "no way out, the flight got
nowhere (4 legs, each without a way there: 0 in 0.1 s unreachable, ...; 0 blocks from where it began): " and then the no-way
end's own words.

## Tests

- `src/body/flightNowhere.test.ts` (4): got nowhere for every leg failed at 0, 1 and 2 blocks; not at 3, not with a leg that
  got there, none of the group near, no legs, another end; the outcomes; the words begin "no way out" and say the legs. No
  pure decision about the air: none was made.
- `src/body/toss1.itest.ts`, case `pen` (the line `tossKnobs.nowhere` off, the fix on, alternating; 5 reps an arm, 30 s each,
  test server 5): on the fixture's roof a ring of nether brick fence round 5 by 5 cells, the bot in it in cm4ib-01's kit at
  health 12 (the danger's need 2 below 14, so the two hoglins start the group's flight at once, as the run's cut did) and food
  16, the two hoglins in it with their AI, the reflexes on.

  | | Line (5) | Fix (5) |
  | --- | --- | --- |
  | flee_group begun | 7, 13, 12, 4, 3 | 1, 1, 1, 1, 1 |
  | of them ended "ran 0 to 2 blocks" with every leg failed, begun again | 6, 12, 12, 3, 3 | 0 |
  | failed legs (in the air) | 24 (13), 44 (22), 47 (16), 16 (4), 9 (1) | 4 (0) each |
  | how the loop ended | the away rule's "no way away from them (every way on leads toward them ...)" after 2 s (2); a hoglin's throw over the fence, then a leg there (2); the standstill cut, then a leg there (1) | the first flight's own end: "no way out, the flight got nowhere" (5 of 5) |
  | the walls | in the 2 reps the away rule reached: walled in, 14 and 8 blocks | planned 0.2 s after the flight began, 5 of 5; walled in 2, on 3 of 4 sides 2, on 4 sides with the roof open 1 |
  | the shielded fight | in the same 2 reps, both hoglins killed | both hoglins killed, the shield between their swings, 5 of 5 |
  | hurts (shield down) | 4 (4), 3 (3), 4 (4), 4 (4), 1 (1): 16 of 16 down | 2 (2), 4 (3), 2 (0), 2 (0), 3 (2): 7 of 13 down |
  | blows on the shield | 0, 0, 0, 8, 0 | 6, 0, 3, 6, 0 |
  | lowest health | 4, 6.5, 6.8, 5.9, 10.6 | 8.1, 6.1, 8.4, 7.9, 8.6 |
  | health at the end | 4, 17, 16.3, 8, 17.8 | 11.6, 11.1, 11.8, 11.3, 13.4 |
  | deaths | 0 | 0 |

  The fix's hurts with the shield down all came in the first 3.5 s, while the walls' first blocks went up and before their
  shielded fight began. In the line the loop ended only by chance; in the run nothing of the kind came for 6 s.
- The same file's `still-*` and `lift-*` cases (above), on the fixture before its lava sea was added (box from y 60).

## Neighbours

On the fix, one run of 13 files on test server 5 (each drill's fix arm where it has arms; 2 reps where it takes a number):

| Drill | Result |
| --- | --- |
| `fleeAway22e2` | 4 of 4 |
| `witherFlight22e` | 2 of 2 |
| `zombieCrowd22b22e` | 4 of 4 |
| `spawnerCave22e` | 4 of 4 |
| `gap1` | 2 of 2 (line and fix) |
| `cell1` | 5 of 5 |
| `heal21b` | 1 of 1 |
| `witherBridge13u` | 2 of 2 |
| `rimFence11p` | 5 of 6: pair 2 dead (a hoglin's blow pushed it off the rim, 69 down into the lava); the "pair" cases are the drill's known reds on the line (11y's record, 19d's lists) |
| `fleeRim29f` | 4 of 4 |
| `caveFlight17e` | 2 of 2 (8 skipped by the drill's own default) |
| `stuckFlee7s` | 1 of 1 (`z1w`) |
| `fightOn22e` | 5 of 5 |

The new end fired in none of them: no "the flight got nowhere" in the log. Their flee_group runs ended with a leg that got
there (19 to 21 blocks) or in the terrain's no-way end (a dead end of 210 and 218 cells), as before, so their line is the same
code path; no line run was made of them. The rim's pair 2 had no flee_group at all (off_the_rim, then escape_lava). No drill
named old3 exists; its rules are in the drills above.

## Checks

- `npm run typecheck`: clean.
- The whole unit suite once, at concurrency 1, behind the gate (33 minutes): 6106 tests, 6099 pass, 5 skipped, 2 fail, both
  `src/brain/town/managers.test.ts` (the known Windows reds).
- No eval: the round changes no prompt and no tool; the new end's words reach the model only in a program's result after
  such a flight.

## Count over other traces

The rule of `flightGotNowhere` (every leg failed, at most 2 blocks run) over every trace there is:

- `~/.cache/voxelborne/wins/` (25 traces of whole runs that killed the dragon): 45 ends of flee_group (25 with legs), 99 of
  the plain flight (43 with legs): none got nowhere. No win would take the new end.
- `wins-cm4/`: no trace there.
- `runs-cm4/*/` (84 traces): 51 ends of flee_group (35 with legs), of which 22 got nowhere (20 of them every leg
  "unreachable" and at most 1 block): all 22 cm4ib-01's, of its 24. The plain flight: 106 ends (48 with legs), none.

## Point 3: the shield in the defend, and the last 5 s

**Hurts with the shield "up" in the defend.** "up" in a hurt record is the key held (`usingHeldItem`), not a blow blocked. A
shield blocks a blow only from in front (1.21.11: the attacker within 90 degrees of where the bot looks) and only after its
block delay (0.25 s, the shield's `blocks_attacks`) from when it was raised. The defend faces its target, #12486 east. Three
of the four blows came from #12670 behind it to the west; the first came from #12486, the defend's own target, 209 ms after
the defend began, inside the delay. The pen's fix shows both: hurts with the shield "up" 40 to 90 ms after the walls' plan,
the hoglin 2 to 11 degrees in front (reps 2, 3, 4), and one from 94 degrees aside (rep 3 at 6.9 s). Nothing changed (the
shield's rules).

**No hurt record in the last 5 s.** The eval's hurt record (`src/eval/hits.ts`) is the server's `damage_event` packet. The
server sends none for a blow within 10 ticks of one the shield blocked: the block starts the bot's hurt cooldown (20 ticks)
with its last damage 0, and a blow in the cooldown's first half deals its amount less that last damage (all of it) with no
event, no knockback, no red flash (the game's hurt cooldown). In the run: the shield's wear 0.88 to
0.87 at 5043616 and the health (5.2 to 2.5) and the armour down at 5044069, 453 ms (9 ticks) later; the wear 0.86 to 0.85 at
5045662 and the health (to 0.5) and the armour down at 5046119, 457 ms later. Two hoglins: one's blow on the shield, the
other's 9 ticks later from the side. The pen's fix saw it once (rep 1: a blow on the shield at 7.05 s, the hurt 10.4 to 8.1 at
7.25 s with no `damage_event`, the hoglins at 60 and 17 degrees).

## Test servers left up

Test server 5 (127.0.0.1:25805, the tests' seed), kept with `--keep` for the drills (the pen, the neighbours), and test server
8 (25808, the tests' seed), made by the second pen run and kept the same way; no job holds either now. Servers 7 and 3, kept
by the first exploration runs, were taken over by later claims and are other jobs' now.

## Open

1. The cause of cm4ib-01's failed legs is not pinned (above); `flight_leg` will show the next one in a trace.
2. `reachableCells` steps up onto a fence or a wall, which no walk can (the drill's pen). Not changed: the refuges' search is
   not this round's, and such a flight now ends in the chain.
3. The plain flight (`flee`, `fleeWith`, `fleeToRefuge`) is not covered; none of its 205 ends in the traces got nowhere.
4. A hurt dealt in the cooldown after a blocked blow has no record in a trace (point 3); a health loss with no
   `damage_event` could be one of its own.
5. After the quiet (10 s) a new flight that gets nowhere again ends the same way; nothing counts them.

## The coordinator's review (2026-12-15)

**Merge.** Merged into local main with `--no-ff` as 0073a192, beside biome3 (a0a038f0). There was no conflict: biome3
touched the eval's spawn check and texts, toss1 touched `reflexes.ts`, `runner.ts` and new files.

**Read.**
- The change is as narrow as the order asked. `flightGotNowhere` is pure, and `fleeGroup` asks it only after every other
  end (dug in, the dead end's pillar, the three-pillar, the terrain's no-way). `noWayEnd` gets optional words and nothing
  else.
- The new words begin "no way out", so each of the tick's `startsWith("no way out")` checks sets the 10 s quiet. That is
  the flight's own `takeOver` and the three other places that start `fleeGroup`.
- `flight_leg` is a trace record only, not behind the knob. It changes no behaviour.
- The model reads only the new end's words.

**Checks on merged main.**
- `npm run typecheck` is clean.
- Unit tests of the neighbours, 112 of 112: `flightNowhere`, `cell1`, `coverBack`, `coverBack11i`, `fleeAway22e`,
  `fleeAway22e2`, `fleeRim29f`, `gap1b`, `handOver`, the three `healFirst` tests, `reactionLock` and biome3's
  `spawnBiomes`.
- `toss1.itest.ts` case `pen`, 3 reps an arm, test server 5:
  - the fix: 6 of 6 alive. One flight each, walls 3 to 6, lowest health 6.7 to 10.9, end health 9.1 to 20.
  - the line: 3 of 3 dead. 6, 11 and 13 flights; 4, 10 and 11 of them got nowhere; 18 to 46 failed legs; 4 to 7 hurts
    with the shield down.
  - This line died more often than the round's own five reps (0 deaths). Under the load of the owner's six runs the line
    is worse; the fix holds either way.
- `fleeAway22e2.itest.ts`: 12 of 12.
- `gap1.itest.ts`: 3 of 4, twice. The red is fix rep 2 both times.
  - First run: "handed over" failed. The piglin was 5.1 off at the defend's end, beyond the hand-over's reach.
  - Second run: "the shield still up at the next defend's start" failed.
  - **With `TOSS1=off` the same rep is red the same way** ("the shield still up at the next defend's start"), so it is not
    toss1's.
  - gap1's own record had 8 of 8. Something on the line since gap1, or the load beside six whole runs, turns this rep red.
    It is left as an open point for the owner, not fixed here.
- The two test servers the round kept (5 and 8) were cleared with `npm run test:servers -- clear`. No job held them.

**Open, for the owner.**
- gap1's fix rep 2 is red on the line with toss1 off too (above).
- The cause of the failed legs is not pinned. `flight_leg` is in every eval trace from now on.
- The fence-top disagreement in `reachableCells` is unchanged.
