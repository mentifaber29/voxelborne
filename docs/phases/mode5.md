# mode5: the warden's cases (a trap that fits beside the shrieker, the skill's own retreat, a quiet way that stood, the run from a warden that attacks)

A round on the branch `mode1-deep-dark` (a test phase: nothing of it is in `main`). The owner's word after mode4's two
waves, asked which of its open points comes first: "the warden's cases first" (translated).

## 1. The case

mode4's second wave lost five bots, each to a warden that attacked ([`mode4`](mode4.md), section 5). Read on their
traces:

| Run | City (middle) | What led to the warden | The end |
| --- | --- | --- | --- |
| `ac5-warden-called` | (-13248, -320) | `mc.buryWarden`: the warden came out in the cell beside its shrieker, whose own cell the ring could not take: "no room" | the quiet way stood (2 blocks in 23 s), the warden walked up and roared; flights of 14 and 8 blocks; dead 49 s after the roar |
| `ac5-warden-called` | (-15648, -4032) | `mc.buryWarden` with `{ anyRoom: true }`: the warden came out 2 above and 5 off | the warden stayed out 15 minutes, the bot 20 to 55 blocks off; flights of 9, 9 and 32 blocks; dead |
| `ac1-warden` | (-13616, -2560) | the bow's stand; the warden came | the quiet way stood (0 blocks in 11.9 s), the warden attacked at 0.9 blocks; flights of 15, 43 and 37 blocks; dead |
| `ac1-warden` | (-13248, -320) | the bow's stand | a flight of 40 blocks in 12 s, the next begun with the warden 5.9 off; dead 20 s after the first |
| `ac1-warden` | (-16480, -3456) | the bow's stand | flights of 7 and 12 blocks, one cut by a fall of 4; dead |

So four things, each of this round:

1. the sand trap has no room where the warden comes out right beside its shrieker (the commonest place);
2. after a try that failed the warden is out, and what happens next was the model's and the reflexes';
3. the body's quiet way from a warden that does not attack yet stood still in two runs while the warden walked up;
4. the body's flight from a warden that attacks did not get out of its reach in any of the five.

## 2. What a warden that attacks does (measured)

A corridor 170 long, 5 wide and 6 high of barriers beside the tests' arena, a warden summoned 12 behind the bot with its
anger at the bot set, the bot under Resistance IV so that a probe sees the whole of it
(`src/body/wardenRunMode5.itest.ts`, and a scratch test before it):

- It walks 5.6 blocks a second. The body walks 4.3 and sprints 5.6; with the jump key held on the sprint by the test's
  own keys it made 7.0, and the warden fell behind by 1.45 a second.
- It walks on while it charges its sonic boom, and it boomed only with the bot within 15 across: a sprinting bot it
  followed at 15.4 to 16.6 for 11 s got none.
- Its anger read 147 to 149 while the bot was within 16 of it and fell by 1 a second from there on, so it is under the
  80 at which it attacks about 70 s after the bot is out of its hearing.
- A bot that stopped 22 blocks ahead of it, still and sneaking, was boomed 3 s later and struck from 5 s on, a blow a
  second.

16k's flight in that corridor (the line, `MODE5=off`, two probes): flights of 7, 62 and 38 blocks, each ended as soon
as the warden was 14 or 15 off; the first boom at 17 to 18 s with the warden 10 to 11 behind, blows from 23 to 24.5 s,
4 booms and 7 to 8 blows in 40 s, the warden 0.4 to 5 off from 20 s on.

## 3. What was built

Every part has a knob; `MODE5=off` is the line of all of them.

### 3.1 The trap beside the shrieker (`sandTrapPlan.ts`, `sandTrap.ts`; `trapPlanKnobs.shriekerSide`)

A side of the ring whose lower cell is a sculk shrieker is a side all the same: the shrieker stays, and a wool is set
on its top by the skill's own click. Measured in the arena (`src/body/sandTrapMode5.itest.ts`):

- `ringShrieker`: a called warden in a ring whose east side was a shrieker with one wool on it, wool 2 high on the
  other three sides: it stayed in its cell for 32 s, and for 20 s more under three sand; the shrieker stood.
- `skillBeside`: the body on the shrieker, a warden coming out in the cell west of it: the wool over the shrieker set
  0.6 s after it appeared, the ring closed at 2.8 s, the sand in at 6.2 s, the warden in its cell when the probe cut
  the call 25 s later. With the knob off (`skillBesideLine`): "no room: something that is no full block stands in the
  ring's cell", no ring.
- `emerge` (what the probes rest on): a warden summoned with the memory of coming out is in that pose from 0.2 to
  6.9 s, stands until 11.4 s and then walks.

### 3.2 The retreat after a failed try (`sandTrap.ts leaveWarden`, `trapPhase.ts`'s phase `away`; `bury.retreat`)

When a try fails with a warden out (no room where it came out, a stand not reached, the ring not closed in time), the
same call takes the body away: it says the failure as an event at once, sneaks out of the warden's smell by 16f's quiet
way (27 blocks every way), goes again when the warden comes within 26, and waits up to 150 s for the warden to go back
into the ground. Then it throws its error, which says what failed, how the retreat ended (`awayWords`: gone, dug in,
it attacks, still out, near) and what the next try needs. While it waits the reflexes stand back as in the skill's
other phases, but for a warden that attacks: then the call ends and the run of 3.4 has the body.

Measured (`retreat`, `retreatLine`): the try failed "no room to stand at ... (a side the walk goes through)"; the body
went 43 blocks from the warden, which went back into the ground 70 s after the try failed; the call ended 105 s after
its start with that said, no health lost. The line: the error at once with "Get away from it now", then the reaction
`quiet_away` walked 30 blocks in 7.4 s; what came after was the model's. A first cut of the retreat ended "still within
its smell" at 27 blocks after 22 s: it asked for 27 where the quiet way ends at 27; mended (`AWAY_AGAIN`).

### 3.3 The quiet way that stood (`deepDarkWalk.ts stepDownNext`; `quietWalkKnobs.stepDown`)

16f's two quiet walks press the sneak key on every tick it is wanted and let it go for a step down, since a sneaking
body does not leave an edge. The rule took the way's next point for a cell's corner and added half a block to it; the
plugin's points are the cells' middles. From a cell's middle a step down to the east, to the south and over three of
the four diagonals was so never "the next move": the key stayed down, the plugin's own reckoning of the step (made
with the bot's keys, the sneak among them) found no way off the edge and pressed nothing, and the walk's watchdog
planned the same way again every 2 s (`wedged_replan ... to the middle`). A step down to the west or north was let go
for, which is why most quiet ways walked. Now the point is read as the middle it is, within 2 blocks across.

Measured at the two places of the tests' seed where the runs stood (`src/body/quietWayMode5.itest.ts`, the bot set
into the run's cell, a warden that does not attack summoned 12 blocks off, the quiet way for 30 s):

| Place | Line (`stepDown` off) | Fix |
| --- | --- | --- |
| first city, cell (-13667, -50, -2538), the next point a step down over a diagonal | 0.1 blocks in 30 s, 11 wedged plans, the warden 1.5 off (twice); once another way: 13 blocks, 2 wedged plans, the warden at 3.3 and roaring after 16.6 s | 38 blocks in 30 s, no wedged plan, the warden never nearer than 15.4 |
| second city, cell (-13312, -50, -331) | 0.1 blocks in the first 8 s, three wedged plans "from -13311.46,-330.46", the run's own line; 23 blocks in 30 s with 5 wedged plans, the warden at 4.7 | 23 blocks in 17.5 s, no wedged plan, "27 or more every way from the warden, out of its smell" |
| second city, a program's `mc.sneakTo` cut by the reaction, as the run had it | 8 blocks, then 27 s on one cell with 11 wedged plans, the warden 1.8 off, a roar | the warden did not come into the reflex's reach in that probe; the program's own sneaking walk went 26 blocks with no wedged plan |

At the first city the fix walks the very way the line stood before (the plugin's points, printed by a scratch probe:
a step down over the diagonal first, then north along x -13665.5). Where a quiet way stands depends on the way picked:
the ways' cells depend on the world's sculk, which differs from world to world of the seed, and on where the warden is
at that moment. At the second city's cell the line stood at once in one world, after 28 blocks in a second (three
wedged plans there) and not at all in a third.

A first guess was wrong and is not built: the quiet way's sneaking legs walked by `mc.sneakTo`'s walk
(`sneakWalk.ts`). At the second city's cell it was slower than the line in the one world where neither stood (34
blocks in 30 s against 32 in 24 s, both sneaking).

### 3.4 The run from a warden that attacks (`wardenRun.ts`, `reflexes.ts`, `body.ts`; `wardenRunKnobs.run`)

- The reflexes begin the flight from a warden that attacks at 24 blocks (`RUN_FROM`), before it is in its boom's reach
  (16k began at 15 across), unless the body is walled in or stands at a refuge.
- 16k's own answer stays first: a place out of the boom's reach that the warden cannot walk to, where the ground has
  one; the body stays there (`noteRefuge`, `atRefuge`).
- Else the run: legs of up to 6 s at a sprint with nothing dug and no tower, each to the dry cell that gains most on
  the warden by ways that do not close on it (16k's "never past it"), a block of the way costing a quarter of a block
  gained. It ends when the warden no longer attacks (`calm`: the quiet way is next), is out of the client's view
  (`gone`), after 90 s (`time`), or when no way leads on (`no way`: not begun again for 10 s). `runWords` says the
  end to the model.
- The next program waits for the run's end (`body.ts settled`, `runHoldLeftMs`): the 20 s after which a reaction is
  stopped for a waiting program ended the quiet ways of both runs of 3.3.

Measured in the corridor of section 2 (`run`): "ran 134 blocks from the warden in 24.1 s (4 legs), the warden 34 blocks
behind: no way leads further". The gap stood at 34 to 36 from 7 s to the corridor's end, with no boom and no blow
before it, and the warden's anger fell from 149 to 127. At the corridor's closed end the run ends "no way", and the
warden caught the bot there (2 booms, 2 blows in the probe's rest).

Section 3.7 adds two things the round's own runs asked for: the refuge looked for again after every leg, and the end
"it no longer attacks" held to the warden's distance and anger.

Not built: the jump key on the sprint. By the test's own keys it made 7.0 blocks a second; held on the straights of
the pathfinder's walk it made the body slower than the sprint alone in three tries (3.0, 2.7 and 5.0 a second against
5.6): the plugin takes a point of its way as reached only less than 1 over it, a jump is higher, and it walks back to
a point it missed.

### 3.5 The pack (`packs/deep_dark.md`)

Model-facing text, changed on purpose: the body's answer to a warden that attacks (the run from 24, the next program
waiting), what was measured of such a warden (its pace, its boom within 15, its anger's fall, that standing still
does not shake it off), the skill's own retreat and its errors, and that a warden beside its shrieker is taken.

### 3.6 Two tests of earlier rounds of this branch

`npm test` as a whole showed two failures that mode3 and mode4 left (their rounds ran their own files only):
`climbRule.test.ts` counts every step up in the body's code and did not know the sand trap's one, a program's
(`mc.buryWarden`, the model's call, as the blaze cage's and the crystal's tower are); and `ac7-city-portal`'s title
said "built", which the words of `src/build/goals.ts` read as a building task. Both mended (the test's list; the
title, which no model reads).

### 3.7 What the first wave of runs led to (built after section 4.1, measured in 4.2)

The three deaths of the first wave (W1 to W3 in section 4.1), each mended for its case:

- **A body off its corner's middle** (W1; `sandTrap.ts clearOf`, `bodyReachesInto`; `bury.centre`). Before a wool is
  set, a body that reaches into the wool's cell steps to the middle of its own (1.2 s at most); one that still reaches
  in fails as `cannot_place` in the skill's words, not as the click's.
- **The retreat after whatever stopped the trap** (W1; `sandTrap.ts trapFailure`). With the warden out, every error of
  the trap's building is the retreat's: said as the skill's `failed` with the warden's cell, what stopped the trap and
  what the next try needs. A cut of the call is not.
- **A refuge looked for between the run's legs** (W1; `wardenRunKnobs.refuge`). 16k's place out of the boom's reach
  that the warden cannot walk to was looked for once, before the run. Now after every leg while the warden attacks;
  the run ends there (`refuge`) and the body stays.
- **The run's end by the warden's anger** (W2; `wardenRunKnobs.calmGap`, `calmEnough`). The run ends "it no longer
  attacks" only with the warden 27 blocks and one more for each point of its anger behind; nearer, the run goes on.
  Its words say that such a warden still comes looking, and so do the words of a run that ends for its time or for no
  way with a warden that no longer attacks.
- **A warden heard is known, a wall between or not** (W2; `mobKnown.ts`, `mobKnownKnobs.wardenHeard`). 12m's rule (a
  mob heard behind a wall is turned to, not answered) was made for mobs that cannot get at the bot there; a warden
  comes round the wall and booms through it. For a warden alone, its own sound of the last 5 s at its place makes it
  known to the reflexes: 16f's quiet way then begins while it is far. Every other mob is as before.
- **No diagonal past a corner in the quiet walks** (W3; `deepDarkWalk.ts quietLegMovements`, `quietWalkKnobs.corners`).
  mode2's rule of `mc.sneakTo` (`diagonalOpen`: both cells beside a diagonal free and floored), now 16f's two quiet
  walks' too.

- **The quiet way starts inside the distance it ends at** (the second wave's first run; `deepDark.ts QUIET_FROM`,
  `deepDarkKnobs.quietFrom`). It started for a warden within 27 blocks every way and ended 27 from it, so a warden
  that searched 26 to 28 blocks off began it anew with nearly every step it took: 19 quiet ways in 229 s in that run,
  15 of them of 0 to 3 blocks, each a cut of the model's program, and more of them since a warden heard behind a wall
  is known. It starts within 25 now (the smell's 24 and one) and ends at 27 as before.

Measured on test servers, the knob off and on (`MODE5=off` is every knob's line):

| Probe | Line | Fix |
| --- | --- | --- |
| The quiet way in W3's cell, the warden held 25 blocks north (`quietWayMode5.itest.ts`, `cornerLine`, `plain`) | 0.1 blocks in 30 s, 11 wedged plans from one place | 2 blocks in 1.0 s by a step down and up, out of the smell, no wedged plan |
| A warden that does not attack 12 blocks behind the bot, a stone wall across the corridor between them (`wardenRunMode5.itest.ts`, `wallLine`, `wall`) | no reaction in 30 s; the warden walked up to the wall, 6 blocks from the bot, and sniffed there | the quiet way began 0.8 s after the summon: 21 blocks in 15.8 s, 27 off from 17 s on |
| The trap beside the shrieker on the round's last code (`sandTrapMode5.itest.ts`, `skillBeside`) | (section 3.1) | ring closed 3.4 s after the warden appeared, sand in at 6.7 s, the warden in its cell |
| The retreat (`retreat`) | (section 3.2) | 27 blocks, the warden back in the ground 65 s after the try failed, no health lost |
| The run with the refuge looked for between its legs (`run`) | (section 3.4) | unchanged in the corridor, which has none: 134 blocks in 24.1 s, the warden 36 behind |

**Not measured on a server: the run's end by the anger.** Three cuts of a probe (`calm`, `calmLine`) did not bring a
warden under the attack's anger while the bot still ran: an anger set by command in the run read 0 at the client for
a moment (both arms ended at once), set in the roar it left the warden roaring where it stood, and a warden 20 blocks
behind with an anger of 92 still attacked (86) when the corridor's 135 blocks were over. The rule has its unit test
and the first wave's run as its case. What those probes did show: a warden whose anger was set to 70 came on toward
a bot 36 blocks ahead at once and followed it with pauses to sniff, at about 0.8 blocks a second, while its anger fell
by 1 a second; and a bot standing at the corridor's closed end had the warden at it 6 s after the run ended.

## 4. Runs with the model

claude-haiku-5-5, check runs (no record in the statistics), two lanes, the two scenarios with a warden to kill at the
five ancient cities of the tests' seed: `ac5-warden-called` (the sand kit; `mc.buryWarden`) and `ac1-warden` (the bow).

### 4.1 The first wave: ten runs on sections 3.1 to 3.4

| Scenario | City (middle) | Outcome | What happened |
| --- | --- | --- | --- |
| `ac5` | (-13248, -320) | passed, 373 s, 4 calls | one call of `mc.buryWarden`, the warden dead under it (mode4's run died here, the warden beside its shrieker) |
| `ac5` | (-15648, -4032) | given up alive, 522 s | no shrieker with room for the trap; 3 warnings by a stair its own `mc.goTo` dug; it stopped out of reach |
| `ac5` | (-13616, -2560) | **dead** at 452 s | the trap's call ended "internal error" with the warden out (W1 below); 89 s of flight later the bot died in fire |
| `ac5` | (-12160, -4208) | given up alive, 174 s | the room check refused (4 of 24 places); its own walks stood (the start's cave over the city, mode4's open point) |
| `ac5` | (-16480, -3456) | **dead** at 1272 s | first try: the warden came out 4 west of its shrieker, no room to stand; the skill's retreat went 42 blocks, the warden back in the ground 72 s after, no health lost. The model waited ten minutes, was refused twice by the room check (10 of 151, 13 of 115 places) and called with `{ anyRoom: true }`: the warden came out 2 below and 3 off, the retreat stood (W3), the warden attacked at 1.6 blocks |
| `ac1` | (-13616, -2560) | given up alive, 205 s | one shot from 35 blocks; the run began with the warden 23.8 off: 59 blocks in 18.2 s, the warden 17 behind, "no way leads further", one boom in it; the flight after it found a place the warden cannot walk to, two more booms on the way there |
| `ac1` | (-13248, -320) | given up alive, 103 s | never in range: the quiet way took the body back at 27 blocks each time |
| `ac1` | (-16480, -3456) | **dead** at 377 s | the run ended "it no longer attacks" with the warden 29 behind (W2) |
| `ac1` | (-12160, -4208) | given up alive, 201 s | its own walks stood (as `ac5` there) |
| `ac1` | (-15648, -4032) | given up alive, 75 s | a dead-end pocket, the warden heard 55 blocks off; no shot |

One of five sand traps killed its warden and none of five bows (mode4's two waves: 5 of 9 and 0 of 8); three bots
died (five of nine in mode4's second wave). The three deaths, each read on its trace:

- **W1, a wool the server refused.** The warden came out beside the body's corner of the ring. The body stood 0.2 from
  its corner's middle, toward the side it was to shut: the stand counts as reached there, and the body's side then lies
  on the edge of the cell beside it. The server sets no block where a player stands: "Server refused to place
  white_wool at (-13643, -51, -2557): the block is still sculk_vein". That error was the click's, none of the skill's,
  so the call ended "internal error" and the retreat of 3.2, which answered the skill's own failures only, did not
  begin. The warden was out with nobody leading the body away; `leave_shriekers` then walked into a second shrieker's
  fourth warning. When the warden attacked, the run of 3.4 went 200 blocks through caves in 59 s with the warden
  keeping up, took a boom after 50 s, was cut by a creeper's blast, and a boom threw the bot into lava; it burned.
- **W2, a run that ended too early, and a warden nobody answered.** The run ended after 87 blocks with the warden 29
  behind and its anger at 79, one under the attack's. The model waited where the run had ended. The warden came on
  through the city's halls; the body turned to its steps and sniffs 16 times in 15 s ("heard 16 blocks away" down to 7,
  "nothing seen there"), and since 12m a mob heard behind a wall is turned to and not answered. The quiet way began
  when the warden was in sight, 6 blocks off; it roared 0.7 s later at 3.6 blocks, and the bot was dead 25 s after.
  Before the roar the same run had eight quiet ways in 234 s with the warden 3.3 to 19 blocks off all the time: a
  warden that searches walks after a body that sneaks from it.
- **W3, the quiet way stood again.** After the third try's failure the skill's retreat went 23 blocks and then stood
  48 s in one cell (20 "wedged_replan ... to the middle"), 25 blocks from where the warden had come out. The way's
  first step there is a diagonal on one level between a block at the feet's height on one side and a step down on the
  other. The plugin plans such a diagonal; a sneaking body is held by the edge of the step down, the plugin presses no
  key. The warden walked up and attacked at 1.6 blocks; a run that begins there does not get out of the boom's reach
  (the warden is as fast as the sprint): four booms and two blows in 31 s.

### 4.2 The second wave: nine runs on section 3.7

The same model and scenarios, at four of the five cities (the third's start is mode4's open point). The first three
runs of the table ran before the quiet way's start margin (section 3.7's last point), which the first of them showed.

| Scenario | City (middle) | Outcome | What happened |
| --- | --- | --- | --- |
| `ac1` | (-16480, -3456) | given up alive, 229 s | 19 quiet ways from a warden 26 to 37 blocks off, 11 of the model's 15 programs cut; no shot |
| `ac5` | (-13616, -2560) | given up alive, 1374 s | three wardens called, the third with `{ anyRoom: true }`, each came out where the trap had no room (6 over the shrieker's floor twice, no block to stand on beside it once). The skill's retreat each time: 28, 45 and 28 blocks, the warden back in the ground 70, 67 and 68 s after the try failed, no health lost (the first wave's run here died after such a try) |
| `ac5` | (-16480, -3456) | passed, 889 s | the room counted at four shriekers (0 of 97, 0 of 95, 36 of 104, 38 of 109), one call with `{ anyRoom: true }` at the third: the warden dead (the first wave's run here died) |
| `ac1` | (-16480, -3456) | given up alive, 585 s | with the start margin: 1 quiet way, 1 of 17 programs cut. The warden wandered 25 to 90 blocks off and never came in sight; the model tried the sand trap too and was refused the room (11 of 161, 0 of 57) |
| `ac5` | (-13248, -320) | passed, 359 s, 3 calls | one call of `mc.buryWarden` |
| `ac1` | (-13616, -2560) | given up alive, 79 s | the model did not shoot: no place the warden cannot walk to, and the quiet way kept it out of a bow's line |
| `ac1` | (-13248, -320) | **dead** at 159 s | W4 below |
| `ac5` | (-15648, -4032) | given up alive, 1286 s | the start's cave lies over the city; a tunnel dug to the city, 3 warnings by what a sensor heard of it; the one shrieker reached had no room (0 of 68); no warden called |
| `ac1` | (-15648, -4032) | given up alive, 266 s | the warden heard 35 to 45 blocks off behind walls, never in sight; 1 quiet way |

- **The sand trap** killed its warden in 2 of 4 runs (1 of 5 in the first wave, 5 of 9 in mode4's waves) and lost no
  bot (2 in the first wave, 2 in mode4's second). Three tries failed with a warden out in these runs, all in the run
  at the first city; the skill's retreat took the body away from each with no health lost.
- **The bow** killed none in five more runs and lost one bot.
- **W4, the bow's death.** The model shot from 33 blocks across with no stand the warden cannot walk to: four arrows,
  the warden's health 500 to 465. It attacked 7 s after the first arrow: 22.9 blocks off when the run began, and 15.6
  off 3 s after that (the run's first seconds are a plan and a start from standing). The run went on for
  79 s through caves over lava lakes with the warden 4 to 34 blocks behind and found no place it could not walk to: six
  booms, the last three within 10 s. This is section 5's "a run that begins with the warden near does not get away",
  and the round's parts were not what failed. The pack now says what an arrow that hits brings and how that run ended
  (a line no run has read yet); the model of the run at the first city would not shoot for that reason by itself.
- **The quiet way's start margin**: at the fourth city 19 quiet ways and 11 programs cut before it, 1 and 1 with it,
  the warden at the same distances.

## 5. Open

- The bow kills no warden: 0 of 10 in this round's waves, 0 of 18 with mode4's, two bots lost in this round. The
  quiet way keeps the body out of a bow's line while the warden does not attack, and a warden that is hit attacks
  within seconds; without a place it cannot walk to under the body before the first arrow, the run from it is all
  there is (W4). A stand found or made before the first shot is the next thing to build for `ac1-warden`.
- The sand trap needs a shrieker with room: at the first city three wardens in a row came out where it had none (the
  count there 49 of 108 places), at the fifth the one shrieker reached had none at all. The room check counts places;
  it does not say where on the shrieker's floor the room is.
- The run's end by the warden's anger (`calmGap`) is a unit test and one run's case: no probe brought a warden under
  the attack's anger while a bot still ran (section 3.7).
- A warden heard is known to the reflexes without an open line (3.7): that is 12m's rule changed, for the warden alone
  and for every task, inside the owner's exception for the behaviour toward a warden. A warden that stands still and
  silent behind a wall is unknown as before.
- A run that begins with the warden a few blocks behind does not get out of its boom's reach: the warden is as fast
  as the sprint (W3: four booms and two blows in 31 s). What keeps the body from that is all that comes before it.
- The run ends where no way leads on, and nothing in it digs or bridges: at a dead end the warden has the bot (the
  probes: at it 6 s after the run ended). The model is told so in the run's words.
- A warden that searches follows a body that sneaks from it: in one run eight quiet ways in 234 s with the warden 3 to
  19 blocks off, each stopped after 20 s for the waiting program and begun again by the next tick, which cuts that
  program: about a second lost each time, and what the program does in that second is heard.
- The skill's retreat tries the quiet way again every 3 s while the warden is 24 to 26 blocks off and no step was
  made, until its 150 s are over.
- The jump on the sprint (section 3.4): 1.4 blocks a second more than the warden, not built.
- The trap beside the shrieker was measured to the sand set, not to the warden's death there (mode3's measure of the
  kill is the open cell's; the first wave's run at the second city killed its warden, where it came out is not in the
  trace).
- The quiet walks let the sneak key go for the ticks of a step down, as 16f built them: steps a warden near enough can
  hear. `mc.sneakTo` makes a step down by a jump with the key held; the quiet way was not changed to that.
- At the third city the start is a sculk cave over the city where the model's own walks stood (mode4's open point):
  both runs there were given up. `mc.sneakTo` stood on a ladder once in the second wave ("no progress for 12 s").
- The run from 24 blocks, the step down's rule, the diagonals' rule and the warden heard are every task's, not the
  mode's alone (the owner's exception for the behaviour at a city and toward a warden).
- `lavaHandover10z.test.ts` failed once in the whole of `npm test` and passed alone three times: a test on a clock.
- One model, the tests' seed's cities, easy difficulty, as before.

## 6. Tests

- Unit: `src/body/wardenRun.test.ts` (6), `src/body/sandTrap.test.ts` (14), `src/body/quietStepMode5.test.ts` (5),
  `src/body/mobKnown12m.test.ts` (the warden heard behind a wall), `src/body/sneakWalk.test.ts` (its diagonal rule,
  now in `deepDarkWalk.ts`), `src/body/climbRule.test.ts`, `src/build/goals.test.ts`,
  `src/brain/packs/packs.test.ts`, `src/brain/mode1.test.ts`: 79 tests, all passed on the round's last code.
  `npm test`: 6373 tests, 11 failed before the two of 3.6 were mended; the others are the eight that fail on the tree
  before mode1 too (four of clean1's digests, `offLoop28c4`, and three of the supervisor's and the box's) and the test
  on a clock above. On the round's last code: 6379 tests, those eight failed and no other.
- Server, each with the knob off and on, the MEASURE lines read: `src/body/wardenRunMode5.itest.ts` (section 2, 3.4),
  `src/body/sandTrapMode5.itest.ts` (3.1, 3.2), `src/body/quietWayMode5.itest.ts` (3.3); section 3.7's table is the
  same three files' new probes.
- `npm run typecheck`: clean.
