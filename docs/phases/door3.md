# door3: a door the walk opened is shut behind the bot, not before it

Round of 2026-12-18, on `main` at bd347089, right after [door2](door2.md).

Files: `src/body/doorWalk.ts` (`doorWalkKnobs.shutThrough`, `DOOR3=off` the line), `src/body/doorWalk.test.ts`,
`src/body/doorShut.itest.ts` (new), `src/body/strongholdDoor.itest.ts` (its doors' openings and shuttings noted), `AGENTS.md`, this
record, the roadmap's entry.

## 1. The owner's word

door2 named as open that the bot opens a door now and then, shuts it and opens it again before it is through. The owner:
"Mend the flicker" (translated).

## 2. The cause

Two, both in w16's `openDoorsOnTheWay`:

1. **Shut by distance alone.** The walk clicks a door up to 1.5 ahead, so from up to 2.2 off its middle. A door it opened was shut as
   soon as the bot was 1.6 or more from it and 0.3 s had passed, whichever side it was on.
2. **Each half read for itself.** The server's two updates, the lower half's and the upper's, come apart by some ms. A tick of the bot
   between them saw the lower half open and the upper one shut, and clicked the upper: the door was shut again. Seen in the test
   below: the lower half open at 968 ms, the click on the upper at 981, the upper open at 981, both shut at 1237, and 0.4 s lost.

In door2's check (about 20 walks through real doors of a stronghold) a door was shut 0.1 to 0.3 s after it had opened and opened
again in 2.

## 3. The change

- A door the bot opened is shut, as before from 1.6 to 4 off it, only when the bot is done with it: it was in the doorway; or it is
  1 block farther from it than it has been (it went elsewhere); or it has not walked for 2 s (it stays before it). `noteAtDoor`,
  `doneWithDoor`.
- A door is read by its lower half, and one just clicked is not clicked again before it shows its new state (1.5 s at the most).

Unchanged: which doors are clicked and from where, a door found open stays open, doors with water over them (sea1).

## 4. Tests and measurements

Unit tests (`doorWalk.test.ts`): `doneWithDoor` coming, through, turned away, staying and going on; a door whose upper half shows its
state late, the knob off (clicked shut) and on (left).

Server tests; "opened twice" is a door that opened, shut and opened again before the bot was through:

| test | arm | walks | opened twice | time |
| --- | --- | --- | --- | --- |
| `doorShut.itest.ts`: a door in a wall, from six places before it | line | 18 | 1 (cause 2) | in the doorway after 937 ms |
| | fix | 36 | 0 | 929 and 925 ms |
| the oak doors a stronghold was generated with, both ways | line | 56 | 2 (one of each cause) | 879 ms a walk, 843 at the median |
| | fix | 56 | 0 | 873, 844 |

A walk with the flicker took 0.4 s longer; on the average it does not show. In the fix every walk of the first test opened its door
once and shut it once behind the bot. A walk let go 1.9 before the door it had opened: the door shut 2.1 s later. A walk that
turned away from a door it had opened: shut.

`mc.findStronghold` from the start to the portal room in two strongholds, 2 runs an arm (door2's test): line 106, 157, 92 and 103 s,
fix 156, 165, 92 and 105 s; no wooden door dug, no death. One door was shut 0.3 s after it opened and opened again 0.4 s later, in
one run of the line; the shortest in the fix stood open 0.6 s. The time between runs of one arm differs as much as between the arms.

Neighbours, the knob on, all green: `doorWalk` (10), `strongholdDoor` (a third stronghold: 300 s, no wooden door dug),
`stronghold15j` (166 s), `doorAndPit`, `doorOnDoor21e2`, `underwater` (20), `seaStartSea1` (fix, nodoor), `buildMoves`. Unit tests:
6,246 pass, 6 fail: 28c4, `boxControl`, `programs` and `supervisor` fail without the round too, 28c3 is a flaky one, 10z passes
alone.

**Red, not by this round: `stronghold14x`** (part arrival, arm fix). The portal room was not found in 25 minutes in 4 runs of 4, 2
with `DOOR3=off` and 2 with it on; nor in 8 minutes in 2 and 2. It was green once earlier the same day (126 s), and 3 of 3 in 14x's own
round (302 to 1,149 s). At fdc34dca, the commit before door2, it was found in 2 runs of 3 in full length (376 and 334 s; the third
not in 1,539 s). Looked into on 2026-12-19 (the owner's "Look for the cause", translated): section 4b.

## 4b. Why `stronghold14x` is red

Three more runs of the tree as it is, with the bot's place, the doors and the blocks round it written down whenever a walk failed:
found after 157 and 152 s, not found in 609 s. Every long red run shows one of three things or more, and none of them is a door. All
three are older than door2. (The runs cut off at 6 to 8 minutes do not all show one: some were only not done.)

**1. No dig with a look cuts a cobweb any more (since dig1, 2026-12-12; mended by [web1](web1.md)).** The dig's watch
(`digWatch.ts`) gives a dig up when the look
does not meet the block (`aim.ts` `lookMeets`). A cobweb has no collision shape, and its outline is left out of the crosshair's rule
(`crosshair.ts` `LEFT_OUT`, xh1), so no look ever meets one: "cannot dig cobweb ...: given up 0.0 s into the dig, it left the
crosshair: the look could not follow it (0 degrees in a tick)". Powder snow had the same fault and was mended the day after (snow1);
the cobweb was not. The walk plans the same way through the web again and again, some ten times a second, until its time is out: the
stronghold's library at (-12949, 30, -6471), the bot between the shelves beside a web, in 4 red runs.

| the walk out of the library, 12 s, from two places | digs of the web given up | the walk |
| --- | --- | --- |
| as it is | 114 and 99 | stands by the web until its time is out |
| fdc34dca (before door2) | 114 and 99 | the same |
| `DIG1=off` | none | there after 8.8 and 10.3 s, the web cut |

The project's own `stuckWeb8y.itest.ts` is red for it: 3 of 4 pass, a bot in the webs ends every `cut_web` with "cut 0"; with
`DIG1=off` 4 of 4, "cut 4 with the sword". `webDigs20e3.itest.ts` shows it too (a web in digDown's way, in a build's place, before
an ore: with a sword or shears none cut) and passes all the same, because it measures and asserts nothing about it. In the runs of
the cloud: `cut_web` ended "cut 1 with the sword" to "cut 3" up to 2026-12-12 and "cut 0" in every run since; 17 runs since
2026-12-13 have digs of webs given up (89 in one). In one of them (tobycm12's run 110) `break_spawner` could not get through the
webs to a cave spider spawner three times, and the bot died beside it 96 s after the third.

**2. Within 7 blocks of a creeper no walk in the stronghold has a way (since 12e, 2026-11-27; mended by [creep1](creep1.md)).**
`strongholdSearch.ts`'s
`insideWalk` makes a step near a creeper cost 40 more (`CREEPER_STEP_COST`), meant as dear and not as forbidden. The pathfinder asks
for a step's extra cost three times a move (the step, the feet, the head: 9e's note in `witchWays.ts` says so) and drops a move of
more than 100: 121. The creeper counts through walls. Every walk then ends "the pathfinder found no move from here", and the search
marks the places, and the doors, as not to be reached: some 25 walks in 4 s in the red run of the three, the way to the portal room
among them. From the doorway of that moment, 30 s of `mc.findStronghold`, two runs each:

| | walks with no move |
| --- | --- |
| no creeper | 0, 0 |
| a creeper 4.2 off behind a wall, cost 40 | 46, 45 |
| the same, cost 20 | 0, 0 |

**3. The sea stands at the stronghold's library.** The bot wades into it, its air runs short, the `surface` reaction takes it up
through the open water to y 61, and the search does not get back in: "out of the stronghold" for the rest of the run, 64, 302 and
372 lines of it in three runs. The red run before door2 ended at (-12951, 40, -6476), and so did one of today's. A fourth run came
out on the roof at another flooded place, (-12907, 36, -6536).

With the creeper's cost at 20 and nothing else changed, 2 runs of 2 were still red: one by the web, one by the sea. So one cause
mended does not make the test green.

door2 is not the cause of the three. A share of it is left open: the search takes the rooms in another order since, and 3 of 8 runs
of 10 and 25 minutes since against 2 of 3 before are too few to tell. One thing of door2's own was seen: a door whose walk failed
far from it (no path from where the bot stood) is remembered as one to be dug (`doorsShut`), five doors in one run.

## 5. Open

- The walk opens a door it looks at within 1.5, also one it then passes by; it is shut again when the bot has gone on.
- `stronghold14x` was red for the three causes of section 4b: the webs are mended by [web1](web1.md), the creeper by
  [creep1](creep1.md); the sea is open.
- Not seen in a run with a model.
