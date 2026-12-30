# mode11: a city's chests opened unheard

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). The owner's words after
[`mode10`](mode10.md)'s five runs for a city's chests, one of them passed: be careful only before the last warning, not at the
first; the ladder under the sneak key is to work; a sneaking body gets up and down a block, so "no way" should not happen; wool
is the basic gear of such a run, set unheard, to shield a chest or a shrieker, and a chest that cannot be opened unheard
otherwise is not opened when no wool is carried.

Everything here is the deep dark's mode's alone, or `mc.sneakTo`'s, which only that mode's pack names. A task without the mode
has the body it had (`deepDark16f.test.ts`, `taskMode.ts`); pass1's sneaking walk through a city's zone, which every task has,
takes none of the second plan. `MODE11=off` starts a process with every knob of the round off.

## 1. What changed

1. **Warnings** (`carefulFrom` in `src/body/taskMode.ts`, read by `warnedZones` and the warning's words in `src/body/deepDark.ts`). In the mode the
   first two warnings change nothing of what the body does: no walk out of the shriekers' reach, no refused `mc.goTo`, no cut
   program, and the words say to go on, more quietly. The third, after which the next one brings a warden, does what 16f does at
   every warning in every other task.
2. **Down a ladder** (`slidesDown` in `src/body/sneakWalk.ts`). The sneak key holds a body in a climbable. Where the way leads
   straight down one the key goes up, the body slides, and the key is down again at the foot. A slide is heard as a walked step is
   (section 2), so a ladder down in the hearing of a sensor with a shrieker behind it is no way at first; with no other it is taken
   for its one warning, said as `ladderHeard`, and refused at three warnings.
3. **A step up** the plugin stands before is a program's walk's own too, as it was pass1's (`programSteps`).
4. **A second plan** where no way leads on as it is: wool as the block for steps and bridges, all but 12 of it, and digs where no
   sculk sensor is within 9 of the block (pass1's rule), none with a warden about. Its search pulls twice as hard toward the goal
   (`BUILT_PULL`). It takes no drop of four onto a block set in the fall, which every walk that may dig has (10j): added after
   the runs of section 3, where such drops were heard and cut the program.
5. **A chest** (`src/body/chestShield.ts`, the pure half `chestShieldPlan.ts`). `mc.chestContents`, `mc.withdraw` and `mc.deposit` at a chest with
   sculk sensors about go to it by the sneaking walk, reckon which sensors hear the lid and have a shrieker that can call a warden
   in their reach, set the fewest blocks of wool that shut each off, on the lid's side or the shrieker's, and open it from the
   crouch. With too little wool: `missing_item`, how much it takes, nothing opened; with none carried that is said before a step
   is walked. A sensor no wool can shut off costs one warning below three (`chest.quiet.heardBy`), and at three the chest is
   refused. No wool goes into the two cells over a ladder (`shutsLadder`): a body that crosses a ladder's column goes over its
   top. That too came after the runs of section 3 (section 2, the last paragraph).
6. **The pack** says all of it, and to carry 32 wool or more, 64 for three chests. The scenario's kit had 64 white wool before.

## 2. Measured without a model

`src/body/chestShieldMode11.itest.ts`, built in the sky, each probe's clicks of the sensor and the server's own count of warnings:

| Probe | Knob off | On |
| --- | --- | --- |
| A ladder of six down | hangs at its top, "no progress for 12 s" | 6.5 s, one click |
| The same, a sensor with a shrieker 4 off, no other way | | taken, `ladderHeard`, one warning |
| The same with a stair on the far side | | round by the stair, 20 s, no click |
| The same at three warnings | | refused |
| A ladder up; three steps up and three down | | 7.6 s and 13.2 s, no click |
| A gap of three | "no path" | bridged with 3 wool, no click |
| The same, forward pressed once by hand as the body goes back to the edge | both keys down for 65 ticks | 0 ticks |
| A chest, a sensor and a shrieker about | one warning | 1 wool, no warning |
| A double chest; a chest with the sensor beside it | | 2 and 1 wool, no warning |
| A chest, no wool carried | | `missing_item` in 6 ms, nothing opened |
| A sensor under the chest | | opened, one warning, `heardBy` 1; refused at three |
| Wool dug up beside a sensor, the body crouched and still | | no click (once) |

The three chests of the scenario at the five cities of the tests' seed, taken by a fixed program (`mc.withdraw` at each, nothing
else), as the round went:

| City | Shards | Warnings | Notes |
| --- | --- | --- | --- |
| A | 2 of 3 | 0 | The third lay at y -37, 12 over the floor under it: not reached in 94 s (section 5). |
| B | 3 | 1 | 6 wool set for the lids, 8 for steps; the warning on the only ladder down from the first chest. |
| C | 3 | 0 | 6 wool for the lids, 8 for steps. |
| D | 2, then the third | 0 | The first chest lies in rock beside a cave. With digs in the second plan `mc.sneakTo` reached it from the cave in 89 s, and `mc.withdraw` took its shard by the way then dug; a whole `mc.withdraw` on untouched ground ran out of its time on the way, before the search pulled harder. |
| E | 3 | 1 | Two sensors at the first chest that no wool shut off: one warning. |

mode10's searches for a way, asked again: of these fifteen chests the walk as it was reached nine. The others wanted wool for a
step or a bridge (five), or a dig (one).

The second plan's search, pulled once and twice toward the goal: 979 and 52 ms (B's third chest), 3758 and 792 (E's second), 1442
and 339 (D's second), 3317 and 647 (E's first); the ways 3 to 7 in 100 dearer.

After the runs of section 3 the fixed program went again, with the drop of four out of the second plan. C: 3 of 3 in 142 s, one
warning at a first chest four sensors heard (another world of the seed: other sensors). B: the first chest, and then the walk to
each of the others "no progress for 12 s". Not the drop's: the lid had been opened from another stand than in the runs before, and the
shield's own wool stood two over the ladder the way crossed, at the height of the head. Without that block the same walk
went on from the same stand. With no wool over ladders the three were taken from there (200 s, one warning).

The next run from the start hung elsewhere, once, before a gap to be bridged: the forward key and the plugin's back key both down, the
plugin building, the body still for fifteen seconds. To set a block over a gap the plugin lets every key go once and goes back to the
edge by the back key alone; while it does so its own watch for a walk that stands is not reached. A forward pressed in between
stays. Who pressed it was not seen: eight walks from the same and nearby stands with the knob off did not have it again. This walk's
own steps press it in the air (`programSteps`), which would do. So the state itself is ended, whoever made it: with the plugin
building and its back key down, forward is let go (`letGo`; a program's walk alone, pass1's is as it was), and the server test makes
the state by hand.

The fixed program after that: B from the start twice, the first and the third chest each time with one warning; the walk to the second
ran out of its own time (128 s) six blocks short of it, a way it had walked in 109 s from another stand. E: 3 of 3 in 233 s, one warning.

## 3. Runs with a model

Five check runs of `ac4-city-chest` (`-a brain`) with claude-haiku-5-5, one a city, on the round's code but for its three
last mends (no drop of four in the second plan, no wool over a ladder, the forward key let go before a bridge). mode10's five of the same scenario: one passed, 6 shards.

| City | Outcome | Seconds | Calls | Shards | Warnings (s) | What happened |
| --- | --- | --- | --- | --- | --- | --- |
| A | passed | 170 | 5 | 3 | none | No sensor heard any of the three lids. |
| B | passed | 288 | 7 | 3 | 1 (190) | 3 wool for the lids. The second chest had a sensor no wool shut off: the one warning. Three second plans, two drops of four, one of which cut the program. |
| C | passed | 226 | 7 | 3 | none | 5 wool round the last lid, 25 sensors about. Two second plans, two drops of four, each cut the program. |
| D | passed | 269 | 5 | 3 | none | 10 wool for the lids. The run began at another side of the city than mode10's and was asked for three other chests: the one in the rock (section 2) was not among them. |
| E | passed | 320 | 7 | 3 | 2 (114, 152) | Two sensors at the first chest that no wool shut off: a warning. A drop of four onto a block set in the fall drew the second and cut the program. |

At A, B, C and E the stand and the chests are mode10's. No death, no warden, no health lost but by those drops (1 each). No run
waited for a warning to fade, none gave a chest up, and no walk hung on a ladder.

### The same five on the final code

Once more one run a city with claude-haiku-5-5, the three last mends in it, two and three side by side: 5 of 5.

| City | Outcome | Seconds | Calls | Shards | Warnings (s) | What happened |
| --- | --- | --- | --- | --- | --- | --- |
| A | passed | 207 | 6 | 3 | 2 (90, 112) | The third chest was the one 12 over the floor (section 2): reached in one call of `mc.sneakTo` in 117 s with 25 wool. A sensor at the second chest that no wool shut off: a warning; the second came as the walk left, one block from the same shrieker (section 5). |
| B | passed | 307 | 6 | 3 | 1 (84) | One wool of the first chest's could not be set (its place's ground out of sight), one sensor left: the warning. 4 wool for the other two lids. |
| C | passed | 229 | 5 | 3 | none | 7 wool for steps, 1 for a lid. |
| D | passed | 835 | 20 | 3 | none | One of the three chests was no chest of the city: below. |
| E | passed | 236 | 5 | 3 | 1 (88) | The two sensors at the first chest that no wool shuts off, as before. |

Nothing the mends were for came again: no drop onto a block set in the fall, no walk that hung on a ladder or before a gap, and no
program was cut but by D's zombies. No death, no warden, no health lost but by those zombies (three hits of 1.1).

D's far chest, mode10's "in rock beside a cave" too, is a dungeon's: a second chest and a zombie spawner stand beside it, 150 from
the city's middle, in no deep dark. The scenario takes any chest at a city's depth (`cityChests` in `src/eval/deepDarkStart.ts`). The
first `mc.withdraw` ran out of its walk's own 75 s, the second call got there in 92 s and was cut by a zombie, the model opened the
other chest there, went for the city's two, looked into two more, and came back for it: 835 of the 900 seconds.

## 4. Tests

- Unit tests on the final code: 6408 pass, 9 fail. None is the round's: each of the nine fails on the committed code before it too (four
  digests of `clean1` on Node 26, three of `src/supervisor` and the box, `10z`, one of `28c4`). `28c3`, `19f5` and a second one of `28c4`
  failed in full runs before that one and not in it.
- Server tests: the sand trap's four files, `mode1b`, `dungeonChest10d`, `deepDark16f`, `sensorsPass2` and `quietWayMode5` pass.
  `chestShieldMode11`: 19 of 19 on the final code. Two runs before had one red each: the count of warnings had gone to three
  between two probes, by a step saved up or a slide begun under the last site; the test takes the site away first now.
- `sneakWalkMode2`: 29 pass on the final code, 7 are its measures left out. In earlier runs of the round one failed, "end": "no path" to a cell in the reach of a shrieker with one warning up. Not the
  round's either: asked again with a warning counted first, the line's walk ended so in 8 of 9 tries, the round's in 2 of 9 (its second
  plan finds the way in the others); without a warning neither did in 11. The goal itself takes the cell it is asked about; the
  search had looked at all 623 cells of the ground.

## 5. Open

- A chest high over the floor: the second search for A's ran out of its 10 s (22.8 s were needed), and the walk went to and fro on
  its partial plans. In the second five runs it got there on them, in 117 s, told to take up to 300 s.
- A's second warning in those runs came three seconds into a walk, one block from the shrieker that had warned before. No ladder was
  said to be heard and no wool set by then. Not explained.
- The scenario can name a dungeon's chest as the city's (section 3, D). Mended in [`mode12`](mode12.md).
- Beside that dungeon's spawner the body's fight with a zombie was begun and cut seven times in five seconds, "a spawner to put out",
  and the spawner was not touched. The tick cuts a fight for that job without asking whether the job is held (`choreHeld`), and
  begins it only where it is not: pass1 and pass2 hold it on a city's ground and in a sculk sensor's hearing, 16k near a warden. That
  it was held, and by which of these, is read from the code; the trace does not say. A second later the zombie hit once (1.1) and was killed. Mended in [`mode12`](mode12.md), where a
  test server showed the hold.
- One walk of the fixed program in D ended "no path" where the same second plan got on in other tries. Not
  explained; the trace now says when a second plan is made (`chest_shield`).
- A chest whose lid a sensor hears is heard at every opening: at E the model looked into it with `mc.chestContents` and then took the
  shard with `mc.withdraw`, two lids within the ten seconds a warning holds off the next. The pack says to call `mc.withdraw` at once.
- "No path" to a cell inside a warned shrieker's reach though there is one (section 4, "end"): the search looks at every cell
  of the ground and ends without the goal. In this mode that reach counts from the third warning only; every other task has it from
  the first. Not explained and not changed here.
- A walk that builds is slow, and the time `mc.sneakTo` takes by itself goes by the straight distance: B's second chest was missed by
  six blocks. The program can name a longer time, and a second call goes on from there; the models' runs did.
- With no wool over a ladder a chest beside one can stay heard: at B, opened from the stand of the hang, one sensor was left and cost a
  warning, which the wool over the ladder had saved. Taking such a block up again after the lid is not built.
- The ways over a ladder's top (section 2) are reckoned as level steps through the ladder's cell, with the head's room looked at there
  and not one higher: any block two over a ladder, not only this round's wool, hides that from a walk. Not changed.
- pass1's walk, which every task has in a city's zone, may be held by the two keys as well: `letGo` is a program's walk's alone.
- The slide down a ladder is heard. Wool between the ladder and the sensor would shut it off as it does for a lid; not built.
- The wool stays where it was set.
