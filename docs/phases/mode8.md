# mode8: the city's depth in the deep dark's pack

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). The owner's word after down1, asked
whether the model is to be told the city's depth or the way to the middle at C comes next: the city's depth.

## 1. The case

mode7's open point ([`mode7`](mode7.md), section 6) and AGENTS.md's section 14: "A task that begins over a city has to aim
its walks at the city's depth, and nothing tells the model where that is." From the starts of mode4 to mode6 at cities C
and E (a cave of its own 17 and 27 blocks over the city's floor) the model aimed its walks at the height it stood at, or
at a column with no y: in mode6 it dug east at -20 and came out on ledges over the city's cave, and in down1's first run
from E's old start ([`down1`](down1.md), section 4) it gave every `mc.sneakTo` a place with no y round its cave, all "no
path", and gave up. The scenarios' goals name the city's middle as (x, z) only, and the pack said nothing of a height.

## 2. Where a city's floor lies (measured)

`src/eval/cityDepthMode8.itest.ts`, the bot a spectator over the middle of each of mode4's five cities of the tests' seed,
every block within 64 across from -64 to -16:

| City | Cells to stand on, on the city's blocks: the five heights with most | Their range | Sculk shriekers: lowest, median, highest | The centre's frame of reinforced deepslate |
| --- | --- | --- | --- | --- |
| A | -50 (1081), -45, -49, -43, -44 | -50 to -21 | -51, -48, -23 (38) | -35 to -28 |
| B | -50 (1215), -45, -49, -43, -44 | -50 to -21 | -51, -48, -37 (18) | -35 to -28 |
| C | -50 (1486), -45, -49, -44, -43 | -50 to -21 | -51, -47, -28 (36) | -35 to -28 |
| D | -50 (1009), -45, -49, -43, -44 | -50 to -21 | -51, -47, -24 (30) | -35 to -28 |
| E | -50 (1215), -45, -49, -44, -43 | -50 to -21 | -51, -49, -26 (29) | -35 to -28 |

A second run of the test (a new world of the same seed, with the assertions of the pack's heights) gave the same streets
and frames; the shriekers differ from world to world (34, 20, 37, 32 and 25 of them, highest -31, -37, -27, -16 and -26),
and 59 to 85 % of them stood from -51 to -45. The test holds the streets at -50, the frame from -35 to -28 and most
shriekers from -51 to -45 at all five.

The same at every city: the game's data starts an ancient city at a fixed height, not on the ground (the structure's start
height is an absolute one), so it holds for every world.

## 3. What was changed

One line of `packs/deep_dark.md`, the mode's pack (model-facing; read only in a task with the mode `deep_dark`), after the
first: the heights of section 2; the work at a city is down at that depth, so `mc.sneakTo` and `mc.goTo` are aimed at a
place with a y of about -50, not at the height the bot stands at (a place with no y is reached at any height); from a
cave over the city the way down is `mc.goTo`'s, since `mc.sneakTo` digs and sets nothing; and where no walk leads down
`mc.goTo` goes down a drop by boat and crafts the boat of the wood carried (down1). Nothing of the code. After the runs
of section 4 one word of the line was mended: the frame stands "15 blocks over the streets", where the line had said "on
a wall", which nothing had measured.

## 4. With the model

`ac5-warden-called` from the old starts over the city (`MODE7=off`), claude-haiku-5-5, the kit of down1, two at a time.
A fourth run (C again) was not started: the machine's memory was short.

| City | Outcome | Time | Calls | What the model did |
| --- | --- | --- | --- | --- |
| C | success | 360 s | 3 | A shrieker beside the start (-12253, -22, -4210), outside the 64 round the middle; the warden called and buried there. No depth needed. |
| E | timeout | 1800 s | 22 | Its plan's first step "Find a sculk shrieker in the ancient city (y about -50)". `mc.sneakTo` with no y, then `mc.goTo` to (-15650, -50, -4032), cut after 27 s by a warning of a shrieker at -26 on the way; then at a shrieker at -29 over the city, two warnings, and 14 minutes of `mc.wait` at -19 for them to die down. |
| E | success | 813 s | 23 | Its first step "Sneak toward the ancient city's streets (y about -50)". `mc.sneakTo` and `mc.goTo` to y -50 (no path, from a block of sculk at -32 over 10 of air: the boat found no edge in sight, the bucket no face to pour against, `mc.digDown` no floor), back to the start's cave, `mc.digDown(-50)` 26 steps down to the city's floor at (-15766, -50, -4058), a shrieker at -51 sneaked to, four warnings, the warden buried. |

No death, no health lost. Both E runs aimed their walks at -50 from their plan's first step. Of the five runs from that
start before (mode6's three, down1's two) two found no way down to a shrieker's floor, one readied a shrieker's ground and
failed at its trap, one gave up at the start's height and one buried the warden at a shrieker in the start's own cave
([`mode6`](mode6.md), section 5; [`down1`](down1.md), section 4). Of those seven runs the second E run here is the one
success that went down to the city's floor; one run of two.

### 4b. A second wave

At the owner's word ("more runs", translated): 14 runs in two lanes, every scenario of the mode but the bow's (`ac1`) at the five
cities, from the old starts over the city (C and E, `MODE7=off`) and from mode7's start at the city's depth (A, B, D;
`ac7-city-portal` has a start of its own at the city's depth, at E too). Each lane waited for the machine's memory to be
normal before it took a run; after eleven runs it stayed short for 45 minutes and the last three of its list (`ac4` at D, then the bow's
`ac1` and a second `ac2` at E) were not run.

| Scenario | City | Start | Outcome | Time | Calls | What happened |
| --- | --- | --- | --- | --- | --- | --- |
| ac2 centre | E | -21, over the city | gave up | 123 s | 9 | `mc.sneakTo` to (-15648, -50, -4032): no path; `mc.digDown(-50)` heard by a sensor at -39, the one warning the task allows. |
| ac5 warden | A | -49 | died | 292 s | 9 | A shrieker at -51 sneaked to, the warden called; the ring's first wool refused (below), the warden out, the flight caught (two booms, three blows). |
| ac5 warden | C | -22, over the city | gave up | 364 s | 25 | Aimed at -50; `mc.digDown` came out in the hall's ceiling at -25 over 29 of air: the boat found no edge in sight, the bucket no cell to pour into (a sculk vein), `mc.digDown` refused the perch, `mc.pillar(-1)` too. |
| ac2 centre | A | -49 | success | 157 s | 4 | Sneaked along -50 to the frame. No warning. |
| ac7 portal | E | -49 | success | 168 s | 19 | No warning. |
| ac5 warden | B | -48 | success | 394 s | 5 | A shrieker at -51, the warden buried. |
| ac2 centre | C | -22, over the city | success | 661 s | 47 | `mc.digDown` to a perch at -31, then the kit's boat by `mc.boatDown`: 15 down to -46, no health lost; on to the frame. No warning. |
| ac5 warden | D | -50 | died | 290 s | 11 | As at A: the ring's first wool refused, the warden out, the flight caught. |
| ac4 chest | C | -22, over the city | timeout | 900 s | 24 | Down to -51 by `mc.digDown` and the boat; one warning; no chest opened (0 of 3 echo shards). |
| ac7 portal | B | -49 | success | 125 s | 12 | No warning. |
| ac5 warden | E | -21, over the city | gave up | 1476 s | 51 | Down by boat, 20 blocks to -50, no health lost; four tries of the trap: refused for room (1 of 38 places), twice the warden came out 4 and 6 above the body and too far to wall in (each time the retreat took the body away and the warden went back), once where the trap had no room. Alive. |

Together with the first wave: 14 runs, 7 passed, 2 deaths. Of the seven runs from the old starts over the city that had to
get down, four reached the city's floor (by `mc.digDown`, by the boat, by both) and three did not (warnings of shriekers
over the city, a warning while digging, a block in the hall's ceiling over the drop). Every run that went into the city
aimed its walks at a y of -50 to -43 (the first wave's C run did not go: its shrieker stood by the start). The two deaths have one cause, which is not the line's:

- **The ring's first wool refused.** At A and at D the body stood at its first stand's middle (-13664.50, -2561.50 and
  -16563.51, -3486.48), and 2.2 s later, when the wool's placing ended "had no effect; the position still holds air",
  it stood 0.27 and 0.28 off it (-13664.24, -2561.44; -16563.37, -3486.72), 0.06 and 0.02 into the cell the wool was
  for. The server sets no block where a player stands. The skill's check that the body is clear of the cell (mode5,
  `clearOf`) ran before the placing, when it was. What moved the body is its own coast after the walk to the stand, on
  along the walk's line (read in [`mode9`](mode9.md), which mends it). mode6's two wools "the server did not set, the
  warden in its cell", not explained there, may be the same.

## 5. Open

- Fourteen runs in two waves; `ac1` (the bow) and three runs of the second wave were not run, and no run was made with
  the line left out on the same day: the runs of mode4 to mode6 and down1 stand for it.
- The ring's first wool refused with the body moved into its cell (section 4b): two deaths. Read and mended in
  [`mode9`](mode9.md).
- A body on a block over the drop (the first wave's second E run at -32, the second wave's C warden run at -25 over 29 of
  air, both where `mc.digDown` came out in the hall's ceiling): the boat's search finds no edge in sight from there (5t's
  search, the vanilla view), `mc.digDown` refuses to dig it, and a bucket found no cell to pour into. Once the model went
  back and dug elsewhere; once it gave up. From a perch with an edge in sight the boat went down (C's centre run).
- `mc.digDown` is loud: near the city it is heard (the centre run at E, one warning).
- The first E run's shriekers at -26 and -29 are the city's too (its highest parts): a walk to -50 there passes them,
  and the line says nothing of that.
- A city of a world of another version (other heights) was not looked at: the heights are the 1.21.11 game's.
