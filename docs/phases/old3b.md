# Phase old3b: the brute's walls and the hand's jam (old3's open points 1 and 2)

Branch `rework/phase-old3` from its review commit `faff0353` (in main as `459ee146`). Worktree `.worktrees/old3`. Every server job by
the runner (`npm run test:file -- --keep`, behind the coordinator's CPU gate), one job at a time, `env -u OPENAI_API_KEY`, on the first
slot of the tests' seed that no job held (a server left up with `--keep`, each under its lock while the job ran and left up as
found). No eval run, no model call. The probes (copies of a drill with more logged, not committed) and every log are in the
worktree's `logs/` (ignored).

The coordinator's task (2026-12-10, after old3's review): case 1, `bruteFlight14g`: the plain flight's no-way-end walls held past
the 10 s limit as the group flight's 90 s are, and no new flight from inside closed walls, the owner's brute rules kept (flee first,
5j; the pillar when it catches up), line against fix, 4 reps an arm at least. Case 2, `flightHang9m`'s jam: the reflexes' own waits
for the hand get the reaction's abort signal, or a reaction takes the hand from a holder that ignores its abort, chosen by a measure
(4 reps an arm on the jam and on the hand's other users; the hang case watched). The owner's word: every test green, a red test is
wrong behaviour.

The final measures ran on main merged in twice (9a44070d: 25a, old4c, old5, chk3b; then 1364072f: 25a2's
walls, 25b, 25b2, 25c, 25d, chk3c), jobs M1 to M4, Z1 and Z2 (section 4). main's old5b (the crystal stand, the lava bridge, a
stronghold start under water) came after and is not merged: none of its files is old3b's, a wall's or a pillar's.

## 1. Case 1: the brute's flight on the bastion floor (`bruteFlight14g`)

### 1.1 The cause

old3's section 2.12: the brute 4.5 off on 14g's recorded floor of z13o-s4 leaves no way on (22e's away rule, "every way on leads
toward them"), and 22e2 ends the plain flight as the group's ends there (`noWayEnd`): the walls where the bot stands (`bunker`,
walls first) and the hold in them. The walls go up in about 2 s and then keep the brute off. But the plain flee's 10 s limit cut the
hold at 10.3 s with the brute 1.7 to 1.9 off, and the next tick began the brute's flight again from inside the closed walls (its plan
a pocket of 1 cell; `sealedAround` true, `sealedIn` false with no roof counted, so the tick's hostiles were not emptied): its legs
stood, jumped and towered in the cell, the bot came into the brute's sight over its own walls and took 3 to 4 blows more. The group
flight holds the same walls to the hold's own end (limit 90 s and `atLimit` while `wallHoldLeftMs` lasts), and no group flight
begins inside walls round the bot (`sealedAround`).

### 1.2 The first fix and what it left

`src/body/bruteWalls.ts` (new), for the brute's flight only (`HELD_WALL_KINDS`: `piglin_brute`; an iron golem reaches over two
blocks, and the evidence is the brute's):

- `hold`: the flee from a brute marks its reaction (`Reflexes.heldWallsNext`, read and cleared in `react` as `current.heldWalls`).
  At its limit, while its walls are going up or held (`wallsUp`), the limit waits for the hold's end plus `WALL_HOLD_END_MS`, or
  looks again after 1 s while they go up (`limitHoldMs`); `holdingWalls` holds the next program off while the hold lasts, as for
  the group's.
- `stay`: the brute's flight is not begun with the bot inside walls round it (`stayInWalls`: `sealedAround`); it stays in them.

Measured on the drill's probe (`logs/probeBrute.itest.ts`: the drill as it is, 14g's fix on in every arm, the arms old3b's knobs;
the control state, the brute's cell, the walls and the roof every 0.25 s; the bot's strokes and the brute's swings), 60 s a rep:

| Arm | Job | Alive | Lowest health | The brute's blows |
| --- | --- | --- | --- | --- |
| line (old3b off) | G1 | 1/4 | 3.7, 3.4, 0.5, 2.6 | 10, 8, 9, 8 |
| hold, stay | G1 | 3/4 | 20.0, 11.6, 15.9, 2.6 | 0, 3, 1, 8 |
| hold, stay | G2 | 4/6 | 7.4, 14.4, 13.7, 0.0, 11.6, 2.6 | 5, 4, 4, 9, 3, 8 |
| hold, stay | G3 | 5/6 | 3.3, 8.4, 15.9, 3.5, 20.0, 15.4 | 7, 5, 1, 8, 0, 5 |

12 of 16 against 1 of 4 (old3's F1 and F2 on the same line: 1 of 8). Every rep whose walls closed with their roof (5 blocks at 1.8
to 2.0 s) lived and was held to the hold's end (10 to 44 s, until the brute walked off beyond 6). The four deaths were the walls' race
with the brute in the first 2 s, before the limit:

- G3 rep 4 (the probe's lines at 0.25 s): the plan "east 2 to place, west 1, north 1"; bunker's order (east, west, south, north,
  turned toward shooters only) put the east side's two blocks first. The brute came up the step to the west and stood in the west
  head cell (one up, on the step) at 1.3 s, before its block. Walls on 3 sides, the brute fought in its cell (13 strokes), 8 blows,
  dead at 9.8 s. G2 rep 4: the same way in, through the west head cell into the bot's own cell, walled in with it, dead at 11.8 s.
  G2 reps 1 and 5, G3 rep 2: the same cell held, the fight in it won (alive at 8.4 to 20).
- G2 rep 6: four walls, the roof's click refused "where the bot's own body is" (a blow's knockback held the body up into the cell
  over the head at the click); the brute one step up on the diagonal struck over the head wall through the open roof, 7 blows,
  dead at 8.8 s. Nothing in the hold puts the roof again.
- G1 rep 4: dead at 9.2 s, the walls not logged in that job; its control states are G3 rep 4's.

### 1.3 The fix's two more parts

Within the owner's rules as they stand (walls fast and without gaps, 8n; walls with a roof, 18k's `roofKnobs.always`):

- `first`: bunker's sides turned toward a brute within 16 first, as toward the shooters (`sideMobs` added to the `towards` sum). On
  that floor the west side went in first (at 0.8 to 1.0 s), the brute went round to the north-west and the north side was in before
  it came (G4, every fix rep: the walls closed with the roof at 1.8 to 1.9 s).
- `roof`: in the no-way end's hold, a brute among the flight's mobs, the roof's cell one to fill (`roofPlanOf`, as bunker's) and the
  bot on its feet under it: the roof put again (`roofAgain`; at most 3 tries 1 s apart, from where it stands, `stayPut`, `noLean`).

The knob `BRUTEWALLS_OLD3B`: on (unset) all six parts (with `leave`, 1.4, and `keep`, 1.6), `off` none, or a list (`hold,stay`:
the first fix). The walls' lines (the bot's `walls` event, read by the tests and probes, not by the model) gain "the roof over the
head put in the hold".

| Arm | Job | Alive | Lowest health | The brute's blows |
| --- | --- | --- | --- | --- |
| line | G4 | 3/6 | 7.0, 12.5, 1.0, 9.3, 2.6, 0.8 | 6, 5, 9, 5, 8, 9 |
| fix (all four) | G4 | 6/6 | 13.4, 14.8, 4.9, 13.4, 13.0, 20.0 | 6, 2, 8, 6, 6, 0 |

All arms together: line 4 of 10 (with old3's, 5 of 18), the first fix 12 of 16, the fix 6 of 6. G4's fix rep 3 (lowest 4.9): held 36
s in its walls, then zone1's `leave_bastion` walked out of them toward the brute at 51.9 s and was cut standing at 55.0 s (2 blows),
the second flight walled in again at 57.6 s.

The roof part alone, measured where it acts (G5): the probe takes the roof over the head away 0.3 s after the walls stand
(`setblock ... air`, as a refused click leaves it), the other three parts on in both arms, 3 reps an arm:

| Arm | Alive | Lowest | The brute's blows |
| --- | --- | --- | --- |
| roof on | 3/3 | 20.0, 20.0, 15.9 | 0, 0, 1 |
| roof off | 0/3 | 2.6, 2.6, 2.6 | 8, 8, 8 |

On: "the roof over the head put in the hold (try 1)" 0.3 s after the cut, every rep. Off: the brute's blow over the head wall every
1.05 s from 0.5 s after the cut to the death (9.9 to 11.0 s): G2 rep 6's death and, by its blows, G1 rep 4's.

### 1.4 The walk out of the bastion's zone (`leave`)

The drill's own test on the fix (job F2, `bruteFlight14g.itest.ts` as it is, after F1's pass with line 4/4 and fix 4/4): fix rep 2
dead. Its flight found no way on and held its walls 23 s (0.3 to 24.6 s); `clean_up` dug 4 of the 5 blocks back with the brute 13
off (28.2 to 38.7 s); then zone1's `leave_bastion` (39.4 s) walked out of the zone toward the brute: the gap 11.5, 8.3, 4.2, 0.8, two
blows (43.6 and 44.6 s, 18.3 to 10.1), the watch's cut at 45.3 s, the brute's flight from 5.4 off over the floor's edge, 38 blocks
down into lava, the pearl out, still burning, dead at 50.7 s. The same walk in G4's fix rep 3 (51.9 s: gap 8 to 0.9, cut standing,
2 blows, 20 to 12.5) and G3's rep 1 (30.1 s: stopped at low health 7.2 with the brute 2.1 off). zone1 begins no walk out with a mob
at hand (`LEAVE_AT_HAND`, 3) and says a brute within 6 is run from first; once the walk runs nothing holds to that: `leave_bastion`
is a reaction that runs (`RUNNING`), the tick's cuts of a reaction under way do not look at a brute for it, and the brute's flight
(the creeper branch) begins only with no reaction under way.

- `leave`: `leave_bastion` is not begun with a known brute within `LEAVE_BRUTE_WITHIN` (6, the brute's flight's own reach,
  `CREEPER_RANGE`), and `leaveBastion`'s watch (every 200 ms, beside its stop at low health) ends the walk when one comes within it
  (`leaveCut`). The brute's flight begins at the next tick (5j), or `stay` keeps the bot in walls round it; the walk out begins again
  once the brute is beyond 6, with no zone1 quiet after such a cut (zone1's 30 s, `BASTION_LEAVE_AGAIN_MS`, stays after any other
  walk that did not get out). Model-facing: the reaction's end line (the `reflex` event the model reads) gains
  ", stopped: a piglin_brute 5.8 blocks away: its flight first" where it says ", stopped at low health", in that line's form.

The first form (the cut alone, zone1's quiet after it), measured on the probe, 80 s a rep (job L1; `noleave` is the other four parts):

| Arm | Alive | Lowest | The brute's blows | The walks out |
| --- | --- | --- | --- | --- |
| noleave | 4/6 | 15.9, 3.7, 15.9, 3.1, 14.7, 13.3 | 1, 8, 3, 9, 5, 4 | 5: 3 out (one begun with the brute 3.2 off), 1 into the brute (rep 2), 1 at the rep's end |
| leave, first form | 5/6 | 1.3, 11.0, 13.8, 20.0, 15.9, 9.5 | 10, 5, 2, 0, 3, 4 | 9: 1 out, 4 cut for the brute (at 3, 5.7, 3.4, 2.8), 4 at the rep's end or not ended |

noleave rep 2 is F2's death again: the walk at 26.5 s with the brute 8.5 off, the gap 1.5 at 28.4 s, 2 blows, the watch's cut, the
flight, dead. noleave rep 4 died in its first flight's walls (blows 16.6 to 38.6 s), no walk. The first form's death, fix rep 1:
the walk began at 46.1 s with the brute 3.1 off and the bot in its walls (`stay`: no flight from them; zone1 begins with no mob
within 3 only) and was cut at once; zone1's quiet then held the bot in the walls while the brute walked 10 off (58.8 s), the brute
came back, and four blows reached the bot in its closed walls with their roof (64.4 to 73.5 s, the brute one up on the diagonal;
the probe's lines: four sides two high and the roof), the low-health flight, dead at 78.4 s. Hence the second form: no walk begun
with the brute within 6 (the walk out of walls toward it is not begun at all) and no quiet after the cut (the walk while the brute is
away). The blows through closed walls with their roof are 1.5's.

The second form, measured on the probe with the stair's first form (1.5) on in both arms, 80 s a rep (job L2, 4 reps an arm: the
fifth rep's kit timed out after fix rep 4's stand of the test process, 1.5):

| Arm | Alive | Lowest | The brute's blows | The walks out |
| --- | --- | --- | --- | --- |
| noleave | 3/4 | 3.1, 15.9, 20.0, 20.0 | 8, 1, 0, 0 | 2: both out (begun with the brute 14.9 and 8.8 off) |
| leave, second form | 4/4 | 15.9, 15.9, 6.4, 7.4 | 1, 1, 6, 5 | 2: both out (begun with the brute 16 off and gone) |

No walk of either arm met the brute, so L2 shows the second form doing no harm, not its cut at work (L1's four cuts were the first
form's). The death (noleave rep 1) and fix reps 3 and 4's blows are the stair's first form (1.5), in the first flight's walls,
before any walk.

### 1.5 The stair in the walls (`walls.ts` `partialWallKnobs.dig`)

The deaths left after 1.2 to 1.4 were in closed walls: four sides two high and the roof, the brute one up on the diagonal south-west
of the bunker, blow after blow (L1 noleave rep 4: 9 blows in 22 s, dead; L1's fix rep 1: 4 blows after the cut; F5, the drill as it
is on the first form of 1.4: fix rep 1, 10 blows in the hold, dead; G4's fix rep 1: 2 blows). The plan read "east 2 to place, west 1,
north 1" and the south side as standing: its feet cell cracked polished blackstone bricks, its head cell (-388, 75, -1020) a bottom
stair of polished blackstone bricks facing east. A stair's upper half covers only its east half: the cell's upper west quarter
(y 75.5 to 76) is open at the eyes' height (75.62), and the stair south of it, (-388, 75, -1019), has the same quarter open, a
channel. A piglin brute strikes what it has in sight (vanilla's look: a ray from its eyes to the target's through the blocks'
collision shapes, read at intervals, so that the swing may come a moment after the look). A ray from the brute's eyes to the bot's, through the
fixture's blocks and the five placed (`logs/los.py`), at every 0.25 s sample of the probe's lines: of the 57 swings of G1 to G5 and
L1 at closed walls with their roof, 54 had a clear look within the second before (the brute 1.6 to 3.3 south, one up, the ray down
through the two stairs' open quarters into the head cell; then a step to the diagonal, in reach, and the swing). With the stair's
cell counted full, none of the 57 had one.

The first form dug the stair while the walls went up: the bunker's plan (`wallPlanOf` with `planWalls`' new `digFirst`) made its
cell one to fill, and the walls dug it out before the block went in (beside 10u's `breakPlantIn`). Measured in L2 (both arms had
it): the dig's second (1.4 to 1.6 s, the walls closed at 2.8 to 3.8 s where they had closed at about 1.5 s before) let the brute
come up to the bot. noleave rep 1: the brute in the bunker's cell at 0.5, the walls never closed, 8 blows, dead at 10.3 s. fix rep 3:
walled in with the brute in the cell with the bot (the probe's lines: "brute cell 0,0,0", four sides two high and the roof), 6
blows, down to 6.4. fix rep 4: the dig twice under the blows (4.3 and 7.2 s), the walls never closed, 5 blows, 7.4; the brute then
fell from the floor's edge, and the test process stood from 7.8 s to 416 s (no line of the probe in between, a gap no other rep of
any of old3b's jobs has, `logs/gaps.py`), after which the server had dropped the bot and the fifth rep's kit timed out. Its cause
was not found (no loop of the dig's code runs without an await); the first form is gone, and the jobs on the second form are
watched for such a gap (section 4). Hence the second form:

- `dig` (walls.ts `partialWall`, `partialWallKnobs`; `PARTIALWALL_OLD3B=off` the line): a stair in a wall's cell is no wall. The
  bunker builds as before (the stair a wall, the walls closed at once), and the no-way end's hold replaces the stair once they
  stand (reflexes.ts `stairCellOf` with `planWalls`' `digFirst`, `replaceStair`; pure: bruteWalls.ts `stairAgain`): in the brute's
  hold, with no brute within `STAIR_CLEAR` (4) of the stair (it would come in at the cell while it is open), the bot on its feet, at
  most `STAIR_AGAIN_TRIES` (3) tries a second apart. The stair is dug when the carried tools dig it within `PARTIAL_DIG_MS` (1 s; a
  tool that makes it drop: never by hand for a pickaxe's block; the tool in the hand, the shield down, a look, the dig) and the
  cell filled at once (up to three clicks), the walls' line "the stair at (...) to replace in the hold (try n): polished_blackstone_
  brick_stairs dug out, the cell filled". A stair with nothing to place against once dug stays as it is. Stairs only: a slab's half
  is a state the plan's lookup does not read (an open point). The dead-end searches' predictions (`wallsClose`) read a stair as
  before. No model-facing text (the walls' lines are events the probe reads; the flight's end line names the hold's time as before).

Measured on the probe, 80 s a rep, every other part of 1.2 to 1.4 on in both arms (job L3, 6 reps an arm):

| Arm | Alive | Lowest | The brute's blows (in the first hold) | The stair replaced |
| --- | --- | --- | --- | --- |
| nopartial (the stair a wall) | 4/6 | 15.9, 13.8, 15.9, 2.8, 20.0, 2.9 | 2, 4, 4, 8, 0, 8 (1, 2, 2, 0, 0, 0) | |
| fix | 5/6 | 20.0, 20.0, 20.0, 3.3, 20.0, 20.0 | 0, 0, 0, 8, 0, 0 (0, 0, 0, 1, 0, 0) | 6 of 6, at 4.4 to 5.9 s (rep 4: 13.6 s), the first try each |
| fix (job L4a, the same code: 1.6's first form did not act) | 6/6 | 20.0, 20.0, 20.0, 15.9, 20.0, 14.6 | 0, 0, 0, 2, 0, 4 (0, 0, 0, 0, 0, 4) | 6 of 6, at 4.4 to 9.4 s (rep 6: 19.5 s), the first try each |

Every rep's walls closed with their roof at 1.8 to 2.0 s. With the stair a wall the brute's blows reached the bot in its walls in
three of six reps (5 in the first holds, 3 more in the walls after them, 38.4 to 58.1 s); with it replaced, one blow in six holds
(fix rep 4, 9.4 s, while the brute stood by the stair and the hold waited for it to step off); L4a's fix rep 6 the same wait, 4
blows from 5.8 to 15.7 s before the stair was replaced at 19.5 s (lowest 14.6). With the fix arms of both jobs: 11 of 12 alive. The three deaths, one
of the fix's among them, are none of the stair's: each came after the first hold, the same way (1.6).

### 1.6 The walls kept while the brute is near (`keep`)

L3's three deaths (nopartial reps 4 and 6, fix rep 4), the same way each: the first hold ended with the brute 6.5 to 9 off;
`clean_up` began with it 10.1 to 11.1 off (tidy.ts's rule keeps 24 from its `DANGEROUS`, blazes, ghasts and skeletons, and only
10 from any other mob, the brute among them) and was stopped at 10 with one block of the walls dug; zone1's `leave_bastion` began
through the gap with the brute 6.2 to 7.8 off (beyond `leave`'s 6) and gave way to it at 5.2 to 5.5 within 0.5 s; the brute's
flight from the opened walls found its legs away blocked by the brute in the gap ("stood still 2 times with a mob at hand"),
7 to 8 blows, dead at 32.5 to 41.3 s. G4's fix rep 3 (1.3) was the walk out of whole walls toward the brute.

- `keep` (bruteWalls.ts `keepWalls`, `KEEP_BRUTE_WITHIN`): while the bot is in walls round it (`sealedAround`) and a brute is
  within 16, no `clean_up` begins (it would dig the walls back) and no `leave_bastion` begins (it would walk out of them). Once the
  brute is beyond 16 both go on as before. Outside walls nothing changes. No model-facing text (a reaction that does not begin
  says nothing).

The first form read the brute as the reflexes know it (`knownHostiles`: seen, heard with a line of sight, or striking) and did not
act (job L4a, the fix arm only: the probe's arm filter dropped `nokeep`): from inside closed walls the bot sees nothing, and
`clean_up` began in each of the six reps with the brute 10.1 to 13.2 off, as before. tidy.ts's own safety reads the hostiles as
`nearbyEntities` gives them in the profile's perception (`safetyOf`; its stop "piglin_brute 10 blocks away" in the walls), and so
does `keep` now (`wallsKeptFor` in reflexes.ts).

The second form, with tidy's distance for the dangerous (24), measured (job L4b, 80 s a rep, 6 reps an arm, `nokeep` the other
five parts):

| Arm | Alive | Lowest | The brute's blows | Flights | Out of the zone |
| --- | --- | --- | --- | --- | --- |
| nokeep | 6/6 | 13.8, 15.9, 6.4, 20.0, 13.3, 20.0 | 2, 1, 6, 0, 4, 0 | 10 (4 reps with a second) | 2 of 6 |
| keep within 24 | 6/6 | 20.0, 20.0, 20.0, 11.0, 20.0, 20.0 | 0, 0, 0, 1, 0, 0 | 6 | 1 of 6 |

`nokeep`'s second flights came as L3's deaths did (cleanups begun with the brute 10.2 to 10.9 off, walks at 6.8 to 11.4). With
24 no cleanup and no walk began in five reps of six: the brute walked about within 24 and the bot stayed in its walls for the whole
80 s, where zone1's rule is out of the zone at once (the owner's word of 2026-12-08). So the distance was read off the walks
themselves (`logs/walks.py` over L1 to L4, G3, G4, F2, F5: each walk and cleanup with the brute's distance at its start, and a flight
or a blow within 12 s after): of the walks begun with the brute 12.5 or nearer, 32 of 43 met it again, of those begun 12.5 to
14.7 off 1 of 6, of those begun 14.7 or more off none of 17; of the cleanups 17 of 38, 1 of 10 and none of 5. 16 holds the walls
through the first two and lets the third go: `KEEP_BRUTE_WITHIN` 16.

With 16 (job L5, 80 s a rep, 6 reps an arm):

| Arm | Alive | Lowest | The brute's blows | Cleanups and walks begun from the walls with the brute within 16 |
| --- | --- | --- | --- | --- |
| nokeep | 5/6 | 20.0, 0.4, 20.0, 13.6, 20.0, 15.8 | 0, 6, 0, 3, 0, 2 | rep 1 (cleanup at 10.3, walk at 12, out), rep 2 (cleanup at 10.5, walk at 7.4, cut at once, the flight from the opened walls, 6 blows, dead at 48.1 s) |
| keep within 16 | 6/6 | 20.0, 20.0, 20.0, 20.0, 20.0, 15.9 | 0, 0, 0, 0, 0, 2 | none |

In eight reps of twelve (both arms) the bot struck the brute through its walls' window (11m's `wallHoldKnobs.window`) until it was
gone, and stayed in the walls to the rep's end with "still burning" in the flight's end line, so that tidy's safety rule held the
cleanup (both arms alike; an open point). The blows of nokeep reps 4 and 6 and fix rep 6 came in the hold through the stair while
the brute stood by it (1.5). All the arms with `keep` off (L3's twelve, L4b's and L5's `nokeep`): 20 of 24 alive, the four deaths
each the cleanup and the walk from the walls of 1.6; with `keep` (L4b's 24 and L5's 16): 12 of 12, 3 blows in all.

### 1.7 The owner's brute rules

Unchanged: the flight first from a brute (5j, `ALWAYS_FLEE`; 14g's sight weighing, `bruteSprint.ts`), the bastion left (14e, zone1).
The pillar when the brute catches up (the owner's choice of 2026-11-29) was measured in 14c without gain and not merged; 14g came
instead, and nothing in the code climbs from a brute today (`noWayEnd`'s pillar is for wither skeletons, `DEAD_END_KINDS`). old3b
neither brings it back nor removes anything of it. `stay` keeps the bot in its walls instead of a flight from inside them: the flight
from there was the cause of the deaths (1.1), and the walls are the flight's own end (22e2).

## 2. Case 2: the hand held for good (`flightHang9m`'s jam)

### 2.1 The cause

old3's section 2.13: in the jam (the hand held for good by another holder, z9g-s6's digDown) 21b K2's low walls (`break_off`: `bunker`,
then `holdLow`) wait for the hand with no signal (`blocks.ts` `ctx.hand.run(...)` with no wait; 9m gave its signal to the meal only).
The walls and their hold are a deliberate stand (9m), so the standstill watch does not cut them, `endsAtLimit` gives the reaction up
after its limit and grace, and the zombies strike the standing bot.

### 2.2 The change

`src/body/handTake.ts` (new) and `src/body/context.ts`: the reaction runs under its own wait for the hand
(`withReactionWait(reactionWait(signal), ...)` in `react`; an `AsyncLocalStorage` store, so every ask inside the reaction's chain gets
it without a change to each caller). An ask with no wait of its own (`ms`) gets the reaction's signal (`signal`), and in the mode
`take` also `takeAfterMs` (1 s): an ask not served in that time takes the hand beside the holder before it (the jam), every later
reaction's ask beside it at once while the jam lasts, the takers one at a time, the jam's own hold going on, this ask's place in the
line passed on once the jam and the take are over (no holder after it while it holds). An ask with its own `ms` keeps it (the
emergency's walk, 500 ms); a nested ask keeps 9m's 2 s; an ask after the reaction's abort (a clean-up in its `finally`) waits as before;
a program's ask (no reaction about it) waits as before. The knob `HANDTAKE_OLD3B`: `off` (the line), `signal`, `take` (the default).

### 2.3 The measure

The jam (`logs/probeJam.itest.ts`: the drill's jam case with the arms in turn, 4 reps an arm, job G2):

| Arm | Alive | Lowest | s standing while hit (longest) | Hits (standing) | Cut at the limit | Takes |
| --- | --- | --- | --- | --- | --- | --- |
| off | 3/4 | 5.7, 6.8, 7.9, 0 | 0.5, 1.4, 1, 0.9 (0.9) | 4, 4, 3, 11 (2, 3, 3, 3) | 1, 1, 1, 1 | 0 |
| signal | 4/4 | 7.9, 7.9, 5.7, 9.1 | 1.1, 0.9, 1, 1.1 (1) | 3, 3, 4, 2 (2, 2, 3, 2) | 1, 1, 1, 1 | 0 |
| take | 4/4 | 5.6, 9.5, 10.8, 9.1 | 0, 0.1, 0, 1.2 (1.1) | 5, 3, 0, 3 (1, 2, 0, 2) | 0, 0, 0, 0 | 3, 2, 12, 13 |

Again on main merged in (job M2, 1364072f: 25a2's walls among it), 4 reps an arm:

| Arm | Alive | Lowest | s standing while hit (longest) | Hits (standing) | Cut at the limit |
| --- | --- | --- | --- | --- | --- |
| off | 3/4 | 4.6, 7.9, 0, 7.9 | 1, 1.1, 0.9, 2.2 (1.1) | 9, 3, 11, 3 (6, 2, 3, 3) | 1, 1, 1, 1 |
| signal | 3/4 | 6.8, 0, 5.7, 7.9 | 1.3, 0.9, 0.9, 2.3 (1.1) | 7, 11, 3, 5 (6, 4, 3, 5) | 1, 1, 1, 2 |
| take | 4/4 | 10.3, 9.3, 5.7, 8.9 | 0, 1.1, 1.8, 1.2 (1.1) | 0, 2, 6, 2 (0, 1, 3, 2) | 0, 0, 0, 0 |

With the signal the reaction's walls end at its abort, but the abort comes only at the limit: each rep's reaction was still given up
at its limit (`endsAtLimit`). With the take the walls go up a second late and the reaction ends on its own: no cut, 1.3 s standing
while hit in all against 4.1. The take is the default.

The hand's other users: the drill's other four cases (`spot`, `goal`, `fence`, `hang`: the flight, the low walls, the fight, the hung
leg; each a reaction that asks for the hand) with `pickaxeHold9m` and `letGo13p`, the whole job under each mode (`HANDTAKE_OLD3B`;
jobs Htake, Hsignal, Hoff), 4 reps a case; G5 again under `take` with the takes counted (`spot` and `goal`):

| Case | off | signal | take | take (G5) |
| --- | --- | --- | --- | --- |
| spot | 4/4, 7.1 s | 4/4, 1.1 s | 4/4, 8.9 s | 4/4, 3.3 s, no take |
| goal | 4/4, 5.1 s | 4/4, 1.9 s | 3/4, 9.1 s | 4/4, 6.5 s, no take |
| fence | 4/4, 0 | 4/4, 0 | 4/4, 0 | |
| hang | 4/4, 0.3 s (cut 5 times) | 4/4, 0 (5) | 4/4, 3.2 s, longest 2.8 (5) | |
| pickaxeHold9m, letGo13p | pass | pass | pass | |

(Alive, then the seconds standing while hit in all reps.) The standing seconds of `spot` and `goal` are 21b K2's low walls
(`break_off`) against the two zombies that came after the flight, in every mode; `hang`'s under `take` (rep 1, 2.8 s) the second
flight's start after the watch's cut, 4 blows (the hung leg holds no hand: `flightHangKnobs` is a promise in the leg's walk). Htake's death in `goal` (rep 1: `break_off` from 14.1 s with the zombies
at 3.3 and 2.5, the walls not closed, 11 blows standing, dead at 28.7 s) is that race: G5 ran the same cases under `take` with the
takes counted, none in 8 reps, so the code ran as under `signal` there (the take acts only on a wait of 1 s and more). The take
acts in the jam alone, where the line and the signal leave the walls to the limit's cut.

## 3. The code

| File | Before | After | Cause | Change |
| --- | --- | --- | --- | --- |
| `src/body/bruteWalls.ts` | none | new | 1.1 to 1.6 | the knob and the pure parts: `heldWallsFlight`, `limitHoldMs`, `stayInWalls`, `sideMobs`, `roofAgain`, `leaveCut`, `stairAgain`, `keepWalls` |
| `src/body/bruteWalls.test.ts` | none | 8 tests | | the knob, each part |
| `src/body/walls.ts` | a stair in a wall's cell a wall | a cell to dig and fill where the caller asks (knob) | 1.5 | `partialWallKnobs`, `PARTIAL_DIG_MS`, `partialWall`, `planWalls`' `digFirst` (default none: the line), `WallCell.dig` |
| `src/body/partialWallOld3b.test.ts` | none | 3 tests | | the stairs, z13o-s4's south side on the line and with `digFirst`, a stair with no support |
| `src/body/bastion.ts` | `leaveBastion` stopped at low health only | and where its `cut` gives words | 1.4 | the option `cut`, read by the walk's watch; the end line's words |
| `src/body/handTake.ts` | none | new | 2.1 | the knob, `reactionWait` |
| `src/body/handTake.test.ts` | none | 8 tests | | the take in a jam, the takers one at a time, the signal alone, an ask after the abort, a caller's own time, a holder that lets go, a program after a take |
| `src/body/context.ts` | `Mutex.run` waits as asked | a reaction's wait from its store, the take | 2.1 | `withReactionWait`, `TurnWait.takeAfterMs`, `Mutex` jam and takers |
| `src/body/reflexes.ts` | | | 1.1 to 1.6, 2.1 | the creeper branch (`stay`, the mark), `react` (`heldWalls`, `atLimit`, the reaction under its wait), `holdingWalls`, `noWayEnd`'s hold (the roof; the stair: `stairCellOf`, `replaceStair`, `partialDigOf`, `digPartialIn`, `bruteClearOf`), `bunkerNow`'s order, `leave_bastion`'s start and `cut`, `clean_up`'s start (`wallsKeptFor`) |

| `src/body/meleeRule.itest.ts` | the corridor's kill with the bot in the overworld | with the bot in the Nether, until none is left; the count of the five printed | 4.1 | `corridor()`'s kill loop (the bot in the site's far corner, a kill every 1.5 s until two looks in a row find no mob in the site's box on the server nor in the client's list, the health full after), `siteBox`, `inSiteBox`, `botAndFive`'s `FIVE` line |
| `src/body/crossbowPiglinBows3.itest.ts` | the give of the shields right after the off hand's | the off hand's shield at the client first | 4.1 | `atStart`'s wait for slot 45 |
| `src/body/kinCave12r.itest.ts` | the start's wait 30 s, then red | the tp sent again once after the wait | 4.1 | `atStart`'s second tp |

Other rounds' files: none of chk2's or chk3's (`jumpBlockOnWall`, `walkFlow.ts`, the blaze lines and the rest untouched). The three
tests are setups only: no assert changed, no behaviour in them (4.1).

## 4. Tests run

Server jobs (the runner with `--keep`, behind the gate, one at a time; logs in `logs/<job>.log`; "pass" and "red" are the runner's):

| Job | What | Code | Result |
| --- | --- | --- | --- |
| G1 | probe: line and `hold,stay`, 4 reps; the jam probe's first form | 1.2 | 1.2's table; the jam probe red at its setup (redone in G2) |
| G2 | the jam probe (off, signal, take, 4 reps); probe `hold,stay` 6 reps | 1.2, 2.2 | 2.3's and 1.2's tables |
| G3 | probe `hold,stay` 6 reps | 1.2 | 1.2's table |
| G4 | probe line and the four parts, 6 reps | 1.3 | 1.3's table |
| Htake, Hsignal, Hoff | `flightHang9m` (spot, goal, fence, hang, 4 reps each), `pickaxeHold9m`, `letGo13p`, the jam probe, under each hand mode | 2.2 | 2.3's table; Htake red: `goal` rep 1 dead (K2's race, 2.3) |
| G5 | the roof part (roofcut, roofoff, 3 reps); `spot` and `goal` under `take` with the takes counted | 1.3, 2.2 | 1.3's and 2.3's tables |
| F1 | `bruteFlight14g`, `flightHang9m` as they are | 1.3, 2.2 | the drill pass (line 4/4, fix 4/4); `flightHang9m` red: `spot` rep 2's 3.2 s stretch standing (K2, open point 1) |
| F2 | the same again | 1.3, 2.2 | the drill red: fix rep 2 dead (1.4); `flightHang9m` red: `hang` rep 3 dead (open point 2) |
| L1 | probe `noleave` and the leave's first form, 6 reps of 80 s | 1.4's first form | 1.4's first table |
| F5 | `bruteFlight14g`, `flightHang9m` | 1.4's first form | the drill red: fix rep 1 dead in closed walls (1.5's stair); `flightHang9m` pass |
| L2 | probe `noleave` and the leave's second form (the stair's first form in both), 4 reps | 1.4, 1.5's first form | 1.4's second table; the test process stood 408 s in fix rep 4, the fifth rep's kit timed out (1.5) |
| L3 | probe `nopartial` and the stair in the hold, 6 reps | 1.5 | 1.5's table |
| L4a | probe the fix (the `keep` first form; `nokeep` dropped by the probe's filter), 6 reps | 1.6's first form | 1.5's second row; `keep` did not act (1.6) |
| L4b | probe `nokeep` and `keep` within 24, 6 reps | 1.6 with 24 | 1.6's first table |
| L5 | probe `nokeep` and `keep` within 16, 6 reps | 1.6 | 1.6's second table |
| F6 | `bruteFlight14g` | 1.6 (commit 71c8ab08 before it) | pass: line 4/4, fix 4/4, no blow in any rep |
| N1 | `cutFlee9u`, `zombieCrowd22b22e`, `zombieCrowd7z`, `meleeRule`, `walls7d`, `night`, `breakOff`, `stairFight`, `flightHang9m` | 1.6 | 52 pass, 1 red: `breakOff`'s far cleanup "picked up 4" of 5 (one drop not picked up; the cleanup itself dug every block back) |
| N2 | `BOWS3=brute,brute0`: `kinCave12r`, `bastion14e`, `zone1Bastion`, `zone1`, `crossbowPiglinBows3`, `witherFlight22e`, `witherThree14u`, `crystalHand11f`, `ghastRim11n` | 1.6 | 37 pass, 1 red: `crystalHand11f`'s naked controls, "the tower up beside the pillar stopped after 9 blocks: nothing under the feet" (the test's own tower; main has changed this test since) |

On main merged in (9a44070d: 25a's walls and pillar hold, old4c, old5, chk3b), the final code:

| Job | What | Result |
| --- | --- | --- |
| F7 | `bruteFlight14g`, `flightHang9m` as they are | pass, both: the drill line 4/4, fix 4/4 (fix rep 2: 2 blows, lowest 13.8); `flightHang9m` 5 of 5 (spot, jam, goal, fence, hang 3 reps each, all alive) |
| L6 | probe: old3b off (`line`: `BRUTEWALLS_OLD3B` and the stair off) against all of it, 6 reps of 80 s | line 3/6 alive (lowest 2.6, 2.6, 10.3, 1.0, 8.4, 4.1; blows 8, 8, 5, 9, 6, 7); fix 6/6 (lowest 12.0, then 20.0 five times; blows 5, 0, 0, 0, 0, 0: rep 1's five through the stair while the brute stood by it, open point 4, replaced at 42.5 s, then the cleanup and the walk out with the brute 16.1 off) |
| N3 | the neighbours: `cutFlee9u`, `zombieCrowd22b22e`, `zombieCrowd7z`, `meleeRule`, `walls7d`, `night`, `breakOff`, `stairFight`, `pillarHeal25a` | 52 pass, 2 red: `meleeRule`'s open corridor ("flee_group: 9 wither_skeleton" where 5 were summoned; the dead end's case before it dead, its "alive" read after the respawn), `breakOff`'s far cleanup ("timed out waiting for: A dug back", no reaction in 60 s) |
| R1 | `breakOff`, `meleeRule` | 7 pass, 3 red: `breakOff`'s `bunker()` under fire (2 fireballs with the shield down, 1 allowed); `meleeRule`'s dead end (dead: walls on 3 of 4 sides, "open: north a wither_skeleton in it") and the open corridor (8) |
| R2 | `breakOff`, old3b off | 5 pass |
| R3, R5 | `meleeRule`, old3b off | R3 5 pass; R5 4 pass, 1 red: the open corridor's 6 |
| R4, R6 | `meleeRule`, old3b on | 5 pass each |
| N4 | `BOWS3=brute,brute0 BOWS3_REPS=2`: `crystalHand11f`, `kinCave12r`, `zone1Bastion`, `zone1`, `crossbowPiglinBows3`, `witherFlight22e`, `ghastRim11n`, `witherThree14u`, `bastion14e` | 35 pass, 3 red, each at a setup's wait: `kinCave12r`'s cave rep 1 "timed out waiting for: at the start" (reps 2 to 4 alive), `crossbowPiglinBows3`'s brute rep 1 and brute0 rep 2 "timed out waiting for: 2 shield in inventory". `crystalHand11f` green (N2's red not seen again). The measures: bows3's brute dead in 8 of 8 arms; `witherThree14u` 2 deaths in 28 arms (z13a `pillar` and z10j `walls`, both in lava; N2 none); `bastion14e` z13o and z13p line and fix 0 of 12 dead |
| T1, T3 | `meleeRule` three times, old3b off, the five's count printed (`FIVE`) | T1 15 pass; T3 13 pass, 2 red: the open corridor's 6 (rep 2) and 8 (rep 3, the dead end's case dead before it) |
| T2, T4 | the same, old3b on | T2 15 pass; T4 13 pass, 2 red: the open corridor's 9 (rep 2, the dead end's case dead before it), the next shield's case "the shield never broke" (rep 1) |
| T5 | `kinCave12r` edge and cave, 2 reps, the tp again | 4 pass, all alive; the tp again not needed |
| T6 | `crossbowPiglinBows3` brute and brute0, 2 reps, the off hand's shield waited for | 4 pass; the brute dead in 7 of 8 arms |
| W1, W2 | `witherThree14u` at z13a and z10j, `pillar` and `walls`, 3 reps; old3b off (W1), on (W2) | pass both; dead 0 of 12 and 0 of 12 (lowest: off 6.2 at z10j `walls`, on 1.3 there) |
| T7 | `meleeRule` three times, old3b off, the corridor's kill as it is now | 13 pass, 2 red: the dead end dead (rep 2: 5 counted on server and client, 4 blocks placed); the next shield's "the shield never broke" (reps 1 and 2: the skeleton killed with 4 hits before its first blow). Every count of the five exactly 5; "CLEARED after 3 kills" in every corridor after the first |
| T8 | the same, old3b on | 15 pass; the dead end and the sealed corridor alive in all 3; every count 5 |
| T9 | `meleeRule` three times, old3b on, the next shield's skeleton at 40 health | 6 pass, 9 red: every corridor's setup stopped at "the last case's mobs still in the site after 20 kills: the server "Test failed", the client 1" (test server 1, kept from an earlier job: the client's look was a sphere of 40 round the site's middle, wider than the server's box, and read something outside the box); the next shield broke in all 3. The client's look now reads the server's box (`inSiteBox`) and names what it sees when it stops |
| T11 | `meleeRule` three times, old3b on, the look over the box (the next shield's skeleton at 40) | 13 pass, 2 red: the next shield's "the shield never broke" (rep 1, "killed it with 7 hits" in 9.8 s); the dead end dead (rep 3) after a walk north into the five ("toward them: z 997.98"; placed 4). Every count 5, "CLEARED after 3 kills" |
| T12 | the same, old3b off (the 40 in rep 1 only, taken out after it) | 15 pass; the dead end dead in rep 3 all the same ("stopped: the bot died", placed 4; the "alive" read after the respawn); the next shield broke in all 3; every count 5 |
| M1 | main merged in again (1364072f: 25a2, 25b, 25b2, 25c, 25d, chk3c): `bruteFlight14g`, `flightHang9m` | pass: line 4/4 and fix 4/4 alive at 20, no blow; `flightHang9m` all alive (spot 3/3, goal 3/3, fence 3/3, hang 3/3, its lowest 2.3, 0.1, 4.6) |
| M2 | the merge: the jam probe, off, signal, take, 4 reps | pass: 2.3's second table |
| M3 | the merge: the neighbours (N3's and `witherCorridor12x`) | 57 pass, 1 red: `zombieCrowd7z`'s room rep 3, "no 2 s standing in a flight with a zombie within 2 (3 s)" (alive at 18.4: the group's flight ran 13 blocks into a nook and fought at its mouth; Z1, Z2). `meleeRule` all 5 green (the dead end and the sealed corridor alive, every count 5, the shield broke). The arms' deaths of `zombieCrowd22b22e` (line and fix) and `pillarHeal25a` (`pillar`, line and fix) came in N3 as in M3, their files green: their rounds' own measures |
| M4 | the merge: `BOWS3=brute,brute0`: N4's nine files, one rep | 42 pass: every file green. The bows3 brute dead in 6 of 8 (line 3 of 4, fix 3 of 4: its closed floor, 4.1); `bastion14e` z13o's line arm dead once by a brute (14e's line, its fix 0 of 6); `witherThree14u` 12 arms alive |
| Z1, Z2 | the merge: `zombieCrowd7z`'s room, 6 reps, old3b off (Z1), on (Z2) | pass both: alive 6/6 and 6/6, stood 0 s in all 12 (5 of 6 walled in where it stood on each arm) |

### 4.1 The neighbours' reds

None of them is old3b's: each came on old3b's knobs off as on, or in code old3b does not reach.

- **`meleeRule`'s open corridor, the count** (N3 9, R1 8, R5 6, T3 6 and 8, T4 9, where 5 were summoned; off 3 of 8 reps, on 3 of 10).
  The corridor's kill ran while the bot was in the overworld (`beforeEach`'s reset): its count on the server found none and the
  client's list held none (`KILLED` lines of T1 to T3: "Test failed"; client 0). Back at the corridor's end the bot met the last
  case's mobs again where they had stood, with their old ids: T3 rep 2's count of the five read "client 10", the server's 5 and the
  last case's five ids at their last places by the open corridor's pillar, gone again by the flight's start; T4 rep 2's count read
  the server's 5 and the client's 5, and the flight began at "9 wither_skeleton (nearest 0.2)" where the dead end's case had
  killed the bot. Whatever the server does with a site no player is near, a kill from afar did not reach them. Every 8 and 9
  followed a death in the dead end's case, and in T3 rep 3 such a mob in the walls' north cell ("north a wither_skeleton in it")
  kept it open and the bot died in the open corridor's case too. The setup now kills with the bot in the Nether, in the site's far
  corner, until two looks in a row find no mob on the server nor in the client's list (T7, T8).
- **`meleeRule`'s dead end, the death** (the bot's "alive" read after the respawn in N3 and T4, so not every death was red): off
  1 of 8 reps (T3 rep 3), on 3 of 10 (N3, R1, T4 rep 2). Every job on the merged code ran on test server 2, kept up between
  jobs, so the site held what the last file or job had left there; R1's walls on 3 of 4 sides with "north a wither_skeleton in
  it" read as such a left-over mob in the north cell. After the setup's mend (T7, T8, T11, T12: every count exactly 5, the site
  clean) the dead end still died: off 2 of 6 (T7 rep 2, T12 rep 3, both at the far end, placed 4), on 1 of 6 (T11 rep 3, after a
  walk north into the five, placed 4; the only walk toward them in 27 reps of the case, on either arm). So these deaths are the
  case's own, on both arms: the walls' race against five wither skeletons at 4 (placed 4 in every death, 7 to 12 when it lives).
  T12 rep 3 passed dead: the case's "alive" reads the health after the respawn.
- **`meleeRule`'s sealed corridor dies** in about a third of the reps on both arms before the setup's mend (off 3 of 8, on 3 of
  10); its test asks the walls and no life ("the walls may not save it among five in a shut corridor", old3's assert). After the
  mend it lived in all 12 (T7, T8, T11, T12, 6 an arm): the deaths came with the last case's mobs (F2's 10 in it). Not old3b's.
- **`breakOff`'s `bunker()` under fire** (R1: 2 fireballs with the shield down where 1 is allowed; green in N1, N3, R2): `bunker()`
  is called with a context of its own and the reflexes off, blazes only. Nothing of old3b reaches it (no reaction's chain for the
  hand's wait, no brute for `bruteWalls`, `planWalls`' `digFirst` none). Not old3b's.
- **`breakOff`'s far cleanup** (N3: no reaction in 60 s; N1: 4 of 5 drops picked up; green in R1 and R2 and old3's jobs): old3b's
  one gate on `clean_up` (`wallsKeptFor`) needs a brute within 16; none is there. Not old3b's.
- **`crossbowPiglinBows3`'s "2 shield in inventory"** (N4, 2 of 8 arms): `h.give` waits for exactly the count before it plus 2, every
  slot counted, and the off hand's shield set just before by `item replace` came to the client after that count was read. The setup
  now waits for the off hand's shield first (T6: 4 pass).
- **The bows3 brute's deaths** (N2 7 of 8 arms, N4 8 of 8, T6 7 of 8, bows3's line and fix alike): bows3's own record measured the
  same before old3b (8 of 8, its section 8.5 and open point 2): the closed floor, 41 by 41, leaves the flight no way out of the
  brute's reach and no wall's dead end, so nothing of old3b acts (its parts are the flight's no-way end's walls, the walk out of
  the zone, the walls kept), and no pillar follows the flight (1.7).
- **`kinCave12r`'s "at the start"** (N4 cave rep 1, the reflexes off): the setup now sends the tp once more after the 30 s wait
  (T5: not needed in 4 reps).
- **`witherThree14u`'s two deaths in lava** (N4, one rep an arm): neither came again in 12 reps an arm at the two places and arms,
  old3b off (W1) or on (W2).
- **`zombieCrowd7z`'s room** (M3 rep 3: "no 2 s standing in a flight with a zombie within 2 (3 s)", alive at 18.4): the group's
  flight ran 13 blocks, was hit on the way, and dug into a nook, where it fought the zombie at the nook's mouth for 3 s; the drill
  counts that fight as standing in a flight. Again 6 reps an arm on the merge (Z1 off, Z2 on): stood 0 s in all 12, so 1 of 21
  room reps on the merge, on old3b's arm, and none in old3's or old3b's earlier runs (N1, N3). Nothing of old3b acts there (no
  brute; no reaction's wait of 1 s for the hand, the take's least). Not old3b's: open point 17.
- **`meleeRule`'s next shield** ("the shield never broke": T4 rep 1, T7 reps 1 and 2; 3 of 28 runs on the merged code): each time
  the bot killed the skeleton with 4 hits before its first blow, at health 20 with the worn shield's durability untouched, so the
  break the case is about never came. Both arms (T4 on, T7 off) and both corridor setups (T4 rep 1 still killed with the bot in the
  overworld: its `KILLED` lines), and the case runs in the overworld's arena after the reset, which the corridor does not reach.
  The skeleton with 40 health (T9, T11) did not mend it: T11 rep 1 red the same way, "killed it with 7 hits" in 9.8 s. That is
  the pace of the shield fight's quiet rule (`shield.ts` `QUIET_SWING_MS`: a mob in reach that has not swung for 1.5 s is struck
  anyway), so the skeleton stood in the bot's reach and never swung for the whole fight. In the green runs it swung (the break,
  then 2 to 4 blows after it). Why it does not strike was not found. The 40 is taken out again, and the test is as old3 left it:
  open point 16.

Unit tests: `bruteWalls.test.ts` (8), `partialWallOld3b.test.ts` (3), `handTake.test.ts` (8) green after each change, and on the
second merge with 25a2's `stand25a2.test.ts`, `walls.test.ts` and `pillarDrop12f.test.ts` beside them (29 of 29); the typecheck
green after each change and after the merge. The whole suite: unit1 (before 1.4) 5255 pass, 5 red; unit3 (1.6) 5263
pass, 3 red; unit4 (main merged in) 5277 pass, 5 red; unit5 (main merged in again: 25a2, 25b, 25b2, 25c, 25d,
chk3c; the final code) 5314 pass, 3 red (`managers.test.ts` 2, `lavaHandover10z` 1, the latter green alone 3 of 3 after it). The reds: `src/brain/town/managers.test.ts` (2 tests, red alone too and in old3's own run before
old3b, untouched by it: open point 8), `lavaHandover10z.test.ts`, `cosmetics.test.ts` and `vines19f5.test.ts` (red only under the
server jobs' load, green alone: after unit3 `lavaHandover10z` 2 of 2 and `cosmetics` with `vines19f5` 30 of 30, after unit4
`lavaHandover10z` with `vines19f5` 12 of 12).

## 5. Open points

1. **21b K2's low walls against two zombies** (the hand's other users, 2.3: `spot` and `goal` stand 3 to 9 s while hit in every
   mode of the hand; F1's `spot` red with a 3.2 s stretch; Htake's `goal` death). The take does not act there (G5: none in 8
   reps); it is the low walls' race with the second zombie. Recommendation: a round of its own on `break_off`'s walls against two
   zombies at hand (the sides toward them first, as `first` does for the brute), measured on `flightHang9m`'s `spot` and `goal`.
2. **`flightHang9m`'s `hang` dies now and then** (F2's rep 3; old3's F2 2 of 3; F5's rep 3 alive at 0.1): the hung leg holds no
   hand (`flightHangKnobs` is a promise in the leg's walk), so neither the take nor the signal reaches it; the deaths are the
   second flight's start after the watch's cut. Recommendation: 8 reps of `hang` on main for its rate, then a round on that start.
3. **A take of the hand is in no trace.** Recommendation: a `hand_take` event (the holder, the wait) in the trace, no model-facing
   text, so that the whole runs show whether it ever acts.
4. **The stair is replaced only with no brute within 4 of it** (`STAIR_CLEAR`): a brute that keeps by the stair keeps the leak open
   (L4a's fix rep 6, L5's nokeep reps 4 and 6 and fix rep 6: 2 to 4 blows in the hold). Recommendation: leave it; replacing it
   with the brute at the stair opens the cell to it (the first form, 1.5). Slabs (a half open as well) are not handled:
   recommendation only on a trace that shows a blow through one. The dead-end searches (`wallsClose`) read a stair as a wall:
   leave it.
5. **"Still burning" in its walls after the brute is gone** (L5, 8 reps of 12, both arms): the bot struck the brute through the
   walls' window until it was gone and stood in its walls to the rep's end, the flight's end line saying "still burning", tidy's
   safety rule ("burning") holding the cleanup and nothing else beginning for 38 s and more. Not looked into (not old3b's code;
   both arms). Recommendation: read the bot's fire flag there (a stale `onFire` after the fight, or a real fire by the walls).
6. **L2's stand of the test process** (fix rep 4: no line from 7.8 s to 416 s, the bot dropped by the server after it), with the
   stair's first form, now gone; its cause was not found, and no job since stood so (`logs/gaps.py` over every job). Recommendation:
   watch the whole runs' lateness records (`<stamp>_processes.jsonl`) for such a stand; a CPU profile if one shows.
7. **`keep` holds the walk out of a bastion's zone while a brute is within 16** of the bot in walls. zone1's rule is out of the zone
   at once; with tidy's 24 the bot stayed in its walls for good (L4b), with 16 the walk begins once the brute walks off past 16.
   In a run the model's next program runs after the hold either way and may walk out itself. Recommendation: the owner's word on
   whether a walk out may wait for that; the measure says it saves the four deaths of 24 reps.
8. **Unit tests red on this PC that old3b did not touch:** `src/brain/town/managers.test.ts` (2 tests: a site manager's process
   ended with SIGINT is not seen as ended in order on Windows), red alone and in every unit run of the worktree since old3's
   (before old3b); `lavaHandover10z`, `cosmetics` and `vines19f5` red only under the server jobs' load. Recommendation:
   managers.test.ts to whoever owns the town's managers (ct3), for Windows' signals; the three under load as known flakes.
9. **`breakOff`'s far cleanup** picked up 4 of 5 once (N1: every block dug back, one drop not picked up) and began no reaction in 60
   s once (N3); green in R1, R2 and old3's jobs b2 and F4. Neither is old3b's (4.1). Recommendation: the test prints the tick's
   answer why no `clean_up` began (`tidyWanted`, the chore's hold, the quiet) when it times out, then a round on what it shows.
10. **`breakOff`'s `bunker()` under fire** let 2 fireballs in with the shield down once (R1; green in N1, N3, R2), in code old3b does
   not reach (4.1). Recommendation: 8 reps on main for its rate before a round on the shield while placing.
11. **`meleeRule`'s dead end dies now and then** (off 1 of 8, on 3 of 10 before the setup's mend; off 2 of 6, on 1 of 6 after it,
   with the site clean), and its "alive" reads the health after a respawn, so a death can pass (T12 rep 3). Recommendation: the
   case's "alive" from the deaths (`arena.bot` `death` events or `the bot died` in the flight's line), then a round on the walls'
   race against five wither skeletons at 4 at a dead end's far end (placed 4 in every death), measured on both arms of 25a2's
   `narrow`. T11 rep 3's walk north into the five (once in 27) is in that round too: the case prints no tick's events to tell why.
12. **`meleeRule`'s sealed corridor died in about a third of the reps** on both arms (3 of 8 and 3 of 10) before the setup's mend,
   in none of 12 after it. Recommendation: none beyond the mend (14).
13. **The bows3 brute dies on its closed floor** (7 or 8 of 8 in every job, as bows3 measured before old3b): bows3's open point 2
   and 1.7 here. Recommendation: as bows3's: the brute measured on 14g's recorded bastion site (`bruteFlight14g`, green on old3b),
   and the owner's word on a pillar after the brute's flight.
14. **A kill from afar misses a site's mobs.** The corridor's kill with the bot in the overworld did not reach the last case's
   mobs, and they stood there again with their old ids when the bot came back (4.1). Other tests kill a Nether site's mobs the same
   way (`breakOff`'s and `meleeRule`'s `after`). Recommendation: kill a site's mobs with the bot near it, as `meleeRule`'s
   corridor now does, wherever a test's result reads their count.
15. **`npm run test:file`'s extra arguments go after the file** (`testBody.ts`: `tsx --test ... <file> ...rest`), where node reads them
   as the test's own arguments: `--test-name-pattern` did nothing in T1 to T4 (every test of the file ran). Recommendation: the rest
   before the file, a one-line change of the runner.
16. **`meleeRule`'s next shield is red now and then** ("the shield never broke": 4 of the last 18 runs, none in the 16 before,
   both arms): the wither skeleton stood in the bot's reach and never swung for the whole fight, struck by the quiet rule's pace
   (4.1). Recommendation: the case prints the skeleton's swings and its distance when red, then a round on why it does not strike
   (its target, its path, the arena's ground at the summon's place); 40 health did not mend it (T11).
17. **`zombieCrowd7z`'s room stood 3 s once** (M3 rep 3, 1 of 21 room reps on the merge): the group's flight into a nook and its
   stand at the mouth against a zombie, which the drill counts as standing in a flight. Recommendation: the owner's word whether
   the nook's stand at its mouth (19c's dig-in, a fight with the shield) counts as standing in a flight; if not, the drill leaves
   the nook's fight out of the count, else a round on the flight's leg before the nook (hit twice on the way).

## The coordinator's review

**Setup of the review**
- Main `5010f4cd`'s line (old5b, 25e) was merged into the branch as `59fef5ce`, with no conflict. None of the round's files had changed on main.
- `npx tsc --noEmit` is clean.
- Unit tests pass 40 of 40: `bruteWalls`, `partialWallOld3b`, `handTake`, `walls`, `context*`, `stand25a2`, `pillarDrop12f`, `reflexes` and `bastion*`.

**The code read**
- **Case 1, `bruteWalls.ts`, `walls.ts`, `bastion.ts`, `reflexes.ts`.** The walls against a brute. Everything sits behind `BRUTEWALLS_OLD3B` and `PARTIALWALL_OLD3B`, and the owner's brute rules are kept: flight first (5j), the bastion left (14e and zone1), and no pillar added (14c measured none).
  - The walls are held while a brute is within 16.
  - The roof is set again.
  - A stair in a wall's cell is dug and filled.
  - The walk out of a bastion's zone gives way to a brute.
- **Case 2, `handTake.ts` and `context.ts` `Mutex.run`.** A reaction may now take the hand from an earlier holder.
  - The earlier holder must have ignored its abort for 1 s.
  - Only the reaction's own chain asks this way, through `AsyncLocalStorage`.
  - A program's asks are as before, and so is an ask after the reaction has stopped.
  - The knob is `HANDTAKE_OLD3B`, with the values `off`, `signal` and `take`.
- **Tests.** The setups of `meleeRule`, `crossbowPiglinBows3` and `kinCave12r` were mended. No assertion changed and no model-facing text changed.

**The owner's answers (2026-12-11)**
- **Point 7:** while a brute is within 16, the bot may wait in its walls inside a bastion's zone. It leaves once the brute is more than 16 off. The measure: 4 deaths of 24 without the wait, none of 12 with it.
- **Point 17:** the fight at a nook's mouth in a flight from zombies is wanted (19c). `zombieCrowd7z`'s drill is to leave it out of its count. That is a test-only change for later, and not done here: the owner's word of 2026-12-11 is to fix only what the runs show.

**My drill** (on `59fef5ce`, old1's runner, a kept test server)

| File | Result |
| --- | --- |
| `bruteFlight14g` | 1 of 1 |
| `flightHang9m` | 4 of 5 |
| `breakOff` | 5 of 5 |
| `walls7d` | 4 of 4 |
| `zombieCrowd7z` | 3 of 3 (7 skipped by the file) |
| `pillarHeal25a` | 6 of 6 |
| `witherCorridor12x` | 2 of 2 |
| `bastion14e` | 1 of 1 |
| `zone1Bastion` | 8 of 8 |

- **The one red in `flightHang9m`** is "jam": rep 1 of 3 died after a creeper's blast in its second flight, with no take recorded.
- **The jam so far, all of the round's and this review's reps:**
  - take: 10 of 11 alive;
  - off: 6 of 8 alive.
- The fix is not deadlier. The jam is 9m's case from z9g-s6 (2026-11-24), not a death of the newest runs.

**Open points**
- I take them as the round recommends, with points 7 and 17 answered above.
- Point 13, a pillar after a brute's flight, is already settled: 14c measured none, and the owner chose 14g.
- Every other point waits until a run shows it (the owner's word of 2026-12-11).
