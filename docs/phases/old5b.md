# Round old5b: old5's open points taken (the stronghold under a pond, the crystal stand, the lava bridge's count, the sitting dragon, the tour's order)

Branch `rework/phase-old5`, fast-forwarded to main `b0a5e150` for old1's runner (old5 merged as `3a9243d7`; no merge commit: the
branch's head `be3f6847` was main's ancestor). The coordinator's brief: the owner wants every server test green, and a red test
is wrong behaviour; old5's open points taken with the round's recommendations as the coordinator's review lists them: the
stronghold under a pond (old5's point 1), the tour's order at a part across (point 8), the crystal stand on a tower of the bot's
own (point 2), the lava bridge's count of magma cubes (point 3) and the sitting dragon held for the other sitting cases (point
7; the review's list calls it 8), the dragon's file green 3 of 3. Old5's points 4, 5, 6 and 9 were not in the brief (the review:
watched in the next all-servers run).

Every server job ran behind the CPU gate (`tools/coordinator/gate.mjs`), with `npm run test:file -- --keep`, one job at a time
but for the slip in section 7, each on a test server the runner found kept with no job or made (section 7 names them), on the
host with `env -u OPENAI_API_KEY`.

## 1. The table

| Case | File and test | Kind | Line | Fix | Taken |
| --- | --- | --- | --- | --- | --- |
| 1 | `dragon.itest.ts`, the sitting cases | (c) setup | the attack from 7 below red (the review) | the file 9 of 9 in five runs | yes, `e834df4d` |
| 2 | `stronghold12e.itest.ts` "surface" | (a) behaviour | the stair stopped 84 times at the water, never in (sl) | in at 563 s (sf); the portal room in 901 and 766 s (sd); the file 5 of 5 | yes, `1bf2e44c` |
| 3 | `spawnerTour14f.itest.ts` "z13q from lava" | (a) behaviour | 2 of 3 (t2) | 3 of 3 (t1); the case alone 1 of 3 (t3 to t5) | no: not shown, its premise did not hold here; taken out |
| 4 | `crystalHand11f.itest.ts` "by hand on the real island" | (a) behaviour | 3 calls failed on the stand in 5 runs, 40 crystals | none in 5 runs, 43 crystals | yes, `b6ed66ba`; passed over, not used: see the case |
| 5 | `lavaBridge.itest.ts`, two new cube cases; `openCaverns.itest.ts` ledge, site wild | (a) behaviour | the small cube 9 off: no bridge, red (lb4) | bridged, across in 20 s; the medium cube still no bridge (lb3) | yes, `db0521f7` |

## 2. The cases

### Case 1: dragon.itest.ts, the sitting cases (old5's point 7; the review's list calls it 8)

Cause. Before old5b only the bump case held the dragon without its AI; the other sitting cases merged its phase every 300 ms and
its AI took off between the merges (the coordinator's review: the attack from 7 below stood at 66 beside a dragon read at 69.7,
not sitting). With NoAI for every sitting case three more things of the setups came out:
- dw2 (NoAI, no facing): the dragon held facing west. Without its AI it no longer turns its head to the bot (the scanning phase
  did that before), so its head lay over the island's own ground west of the portal (end stone at 66 there), not over the case's
  pit east of it. The attack stood on that ground at feet 67, out of the head's reach across (22d's rule) and hit the head 19
  times; the case's assertion (feet at most 65.92, the rule under the head in its pit) failed. A setup that no longer put the
  head where the case is built.
- dw1: the breath case. The dragon's wings (phase 5 runs on its AI) threw the bot from (5.5, 66.2, -4.2) to (17.8, 60, -9.9),
  off the case's floor (it ends at 15); its way back to the head went in under the floor, into the pit the attack-from-7 case
  had dug before it (x 4 to 14, z -6 to 6, floor 61) and floorAt64 had only put a lid on at 64: feet 62 under the head for 4 s
  and more, "ender_dragon stayed out of reach (6 blocks away, the bot builds nothing to get to it)", never back at the head. A
  hollow of the test's own making; a real island has none under its ground.
- dw3 and dw4 (turned with Rotation while held): the game does not move the dragon's parts without its AI. The client reckons
  the head from the heading (east, as merged); the server's head stayed where it was when the AI went off. The bot stood under
  the reckoned head, in reach by the client's count and swinging, and the dragon took no hit: the attack from 7 below in dw4 (20
  s, `the dragon lost []`), the breath case's first hit in dw3 (60 s).

Change (test setup only; dragon.itest.ts): holdSitting(face) turns the dragon toward where the case puts the bot (the head at
the game's (sin yaw, -cos yaw) * 6.5 from its middle, dragon.ts dragonHead) with its AI on, keeps it turned so for a second (ten
merges 100 ms apart: its parts follow), then holds it with NoAI, the heading merged once more; every sitting case asserts it
read sitting before it acts (readSitting); floorAt64 fills the air under its floor down to 56 (replace air only); the breath
case says what the bot did, every second, when no first hit comes (assert.fail with the trail, the attack's outcome and the
reflexes). No assertion changed.

Runs (the whole file, `npm run test:file -- --keep src/body/dragon.itest.ts`): before old5b (the coordinator's review, the line)
the attack from 7 below red. The setup's steps on the way: dw1 8 of 9 (breath at the head: the pit), dw2 8 of 9 (the attack from
7 below: facing west), dw3 and dw4 red (no hits taken: turned while held). On the final hold: dw5 9 of 9 (test server 1), dw6 9
of 9 twice and dw7 9 of 9 twice (two copies side by side each time, see the round's slip in section 7; test server 7 and one
other): green 5 of 5, 3 of 3 asked. The breath case on the final hold: the cloud came 3.8, 3.9 and 4.4 to -z of the head the
client reckons (at (8.8, -3.1), (8.4, -3.3), (8.5, -4.4)), the attack's sideways sprint went +z, out of the breath after 0 ms, 0
hurts, back at the head 1.7 to 1.9 s after it went, the dragon killed in 35 s.

Open point (with a recommendation). The breath's cloud lands 3.8 to 4.7 across from where the body foresees it (the client's
head, FORESEEN_MARGIN 1.5; round 4p measured 1.2 in its time), on either side: -z in the breath case in all three runs, +z in
dw7's measured case (at (7.7, 5.1), 4.7 across) and in dw4's breath case (intermediate code: the sprint ran into it, out of the
breath after 1,148 ms, red). A likely cause, not measured here: the game sets the cloud ahead of its own head part, whose place
follows the AI's turn as well as the yaw, and the client reckons the head from the yaw alone. The breath case is green 3 of 3
because the cloud came on the side away from the sprint; the case does not pin the side. Recommendation: a round of its own that
measures where the breath lands in 1.21.11 against the dragon's yaw and turn (the measured case prints it), and then foresees
the cloud there or steps out across both sides, behind a knob, with this file as the drill.

### Case 2: stronghold12e.itest.ts "surface" (old5's point 1)

Cause. The eyes' lines cross at (3680, 11376) on the tests' seed; the start's staircase column (3684, 11380) lies in the
shallows of a lake's east shore (a probe of the tests' world, not committed: the water's top at 62, 3 deep over the column with
sand and seagrass under it, 10 and more 20 west; the dry ground 12 east, between the lake and another water). The stair at the
column stopped there again and again ("every direction is blocked here: north: water at (3684, 62, 11379) ..."), at each of the
start's four 2 by 2 spots, and the search ended (old5's sh1: 53 stops, 1,535 s, not found, no death). 12e named it: a real way
through water is not built.

Change (strongholdSearch.ts descend, the new pure pondStart.ts; `pondStartKnobs.on`, env `STRONGHOLD_POND=off` the line): the
start's column (or a cell round it) with water over its bed, the bot over that bed and no ocean monument's zone (mon1 keeps its
own way): the dry ground nearest the column within 16 whose shaft has no water within one cell down to the tunnel's height; the
walk there; then goTo's way "tunnel" (swim.ts digTunnel: straight down where the bot stands, then across in legs, never a dig
beside water) to the column 4 under the lowest bed on the way. From the column the scan as ever. Two failures (the walk or the
tunnel) and the stair at the column as before. With no such dry ground (a lake wider than 16, the sea) as before. On the probed
shore the plan (run offline on the probe's map) is the stand (3696, 63, 11376), 12.6 east, the tunnel at feet 55 (the bed at
59). Model-facing text: new step lines of mc.findStronghold's steps (the result's trail the model reads): "the start's column
(x, z) lies under water (its bed at y B): down from (x, y, z) on the dry ground beside it, and under the water to the column at
y Y", "under the water to (x, y, z)", and on failure "to the dry ground at ... beside the water over the start's column ...:
`<why>`" and "the tunnel from ... under the water: `<code>`: `<message>`".

Runs:
- sf (`STRONGHOLD_12E=surface STRONGHOLD_12E_ARMS=fix STRONGHOLD_12E_REPS=2`, test server 1, 32 minutes): the lines crossed
  at (3680, 11376) within 0.3; "the start's column (3684, 11380) lies under water (its bed at y 59): down from (3695, 63, 11377)
  on the dry ground beside it, and under the water to the column at y 55"; "under the water to (3686, 55, 11380)"; the column
  from 55 down with the probes every 5 rows as ever; the stronghold's blocks in sight at 583 s and "in the stronghold at (3683,
  -13, 11382)" at 586 s (the test's own clock: first stronghold block 563 s). The first time any arm of this drill got from the
  surface into this stronghold (old5's sh1 and base, 12e's own runs: never; the stair stopped 53 and 81 times at the water).
  Then red all the same, on the search inside: 1,300 s in the stronghold, 284 places walked, 2,553 cells, doors broken on its
  ways, the pie chart read "north", "north-east", "north-west" for most of it while the portal room lies south-west of the start
  (its frames at y -16 round (3657, 11401)); it ended "nothing in sight leads on (0 frontier groups ...)" at 1,862 s, the
  drill's 25 minutes over, no death, 2 eyes thrown, 613 blocks dug. The second rep did not run (the test asserts at the first).
  A cause of its own, not the start's: see open point 2.
- sl (the line, `STRONGHOLD_POND=off`, the same arm, one rep, 26 minutes): "the staircase down stopped 84 times: every
  direction is blocked here: north: water ...", no stronghold block, 1,501 s, no death, 0 dug: as old5's sh1.
- sd (the file's default run: rule, eyes, sight, inside and surface, the drill's two arms, 2 reps; test server 2): green,
  5 of 5 tests, 8,821 s. The surface part's fix arm both reps by the new way ("the start's column (3684, 11380)
  lies under water (its bed at y 59): down from (3696, 63, 11375) ... under the water to the column at y 55"; the second start
  from (3260, 11096) the same, at y 54): the portal room in 901 s (in the stronghold at 667 s) and 766 s (in at 228 s), no
  death; the drill's own line (the pack's way by hand) not found both, as always on this drill. The other parts' fix arms: sight
  639 s, inside 707 and 262 s. The surface fix arm to the portal room 2 of 3 in all (sf's red the inside search's: open point
  2).
Line against fix: the stair stopped at the water and never got in (sl) against in at 563 s (sf) and to the portal room in 901
and 766 s (sd).
Commit: 1bf2e44c.

### Case 3: spawnerTour14f.itest.ts "z13q from lava" (old5's point 8): built, measured, not adopted

Cause as old5 read it (st1 to st3, corrected here): in fortressTour.ts planTour a goal the floors do not lead to was considered
only when no goal the floors lead to was left at all (old5 wrote "loses to any floor goal nearer than its cost"; it lost to any
floor goal). At z13q's crossing the only spawner's throne (-2293, 71, -2116) is across the west arm's 16 cells of lava, 20 west
and 16 north of the start (-2273, 68, -2100).

Change as built (fortressTour.ts `tourKnobs.acrossToward`, env `TOUR_ACROSS=line` in the drill; the across branch's search and
plan pulled out as acrossBest and acrossPlan; spawnerSearch.ts emitted `spawner_tour_toward` for the drill's trail): with the
pie chart's ground read, a goal across nearer that ground than the floor goal the order chose was weighed against it, its way
counted as the across branch always counted it; the cheaper went first.

Runs (each on a test server of its own after the gate, one at a time):
- t1 (`TOUR14F=z13q:lava TOUR14F_ARMS=line,fix TOUR14F_REPS=3`, 600 s a rep, test server 6): the drill's "fix" (the tour, this
  knob on) 3 of 3 (183, 170, 203 s); the drill's "line" (the tour off, 14f's line) 0 of 3.
- t2 (the same, `TOUR14F_ARMS=fix TOUR_ACROSS=line`: the tour with this knob off, the round's line; test server 3): 2 of 3 (170,
  211 s; one rep not found in 601 s).
- t3 (the default file, test server 2): 10 of 11 starts green, z13q from lava among them (207.5 s). Red: z9d from far, on "no
  tower": 1 block placed under the feet in a tour walk (the spawner found at 325 s, within its 540); its trail has the new
  branch's across walks at 214 and 280 s, then two of the old branch's at 292 and 297 s, and which of them set the block is not
  told.
- t4, t5 (`TOUR14F=z13q:lava`, the case alone in its own mode, 420 s; test server 2): red both, not found (1,730 and 1,498
  blocks walked, 10 cuts by the fights and the food).

The case alone is 1 of 3 on the fix (t3, t4, t5), as on old5's line (1 of 3). The A/B drill's 3 of 3 against 2 of 3 is within
chance. And the premise did not hold here: in every rep the readings' ground was at (-2256 to -2262, -2046 to -2054), about 50
south of the start and 70 from the throne (the pie chart counts chests as well as spawners, and the case laid the bridge
throne's spawner as nether bricks), so "toward the readings" led the tour across to the castle's upper floors at (-2274, 71,
-2003) and away from the throne. Every find of the throne (t1's reps, t2's two, t3) came by the old across branch once the
floors near the crossing were walked (t1 rep 1 at 152 s: "its floor at -2291,69,-2093 not joined to here by its floors (288 off
...): the way there, dug, built or bridged where that is safe"; in sight at 183 s). Not adopted: the change is taken out of the
branch (no commit; its diff is kept with the round's scratch files).

### Case 4: crystalHand11f.itest.ts, the stand on the bot's own tower (old5's point 2)

The brief's sentence and old5's recommendation differ. The brief: "a stand on top of a tower the bot built itself, more than a
step above the ground, is used and not passed over". old5's recommendation (the review commit `be3f6847` says the
recommendations were taken): such a stand "is passed over for another stand round the pillar". The line already uses such a
stand; built here as recommended, behind a knob, and measured against the line. For the owner to settle; the knob's other arm is
the line.

Cause (old5's base, ch1, ch2): a call cut up on its tower (11r's leave_height, dodge_fireball) leaves the tower standing in the
stand's column, and the next call's plan takes the stand with its foot on that tower's top. A one-wide tower's top has no walk
up ("goTo (-30.5, 81, -26.5): no path from (-30.7, 73, -26.5)", 38 s), the walk digs into the tower's foot to get into its
column, and the tower up from under what is left stops at once ("cobblestone above the head").

Change (crystalHand.ts `crystalStandKnobs.ownTower`, env `CRYSTAL_STAND=line` in the drill): a stand whose foot is the top of
two or more of the bot's own placed blocks in a row (placed.ts registry), the bot not up on it, is passed over: another beside
stand, or a cover stand when every beside stand is on such a tower; with no other stand, as before. The drill counts the calls
that failed on such a stand (`standErrors`: "no path from", "above the head") and, from ch3 on, the case itself: before each
call the plan with the knob on and off (`CRYSTAL11F_OWNTOWER`, `ownTowerCases`), what each would take and how the call ended. No
model-facing text changed (the errors the model reads are as before).

Runs (`--test-name-pattern=by hand on the real island`, five pairs, fix and line in turn; test servers 1, 2, 3 and 5): green 10
of 10 (at least 5 crystals by hand, no death, 0.4 a strike). Crystals: the fix 8, 9, 8, 9, 9 (43), the line 8, 8, 8, 9, 7 (40).
Stand errors: the fix 0, the line 3 (all in ch5l). The case (counted from ch3): the fix 1, 1, 0 (each time the plan took the
ground beside instead, (-16, 65, 41) for (-16, 78, 37); the calls then cut by the dragon's reflexes, not by the stand); the line
2, 2, 5. The line's nine: five calls cut by reflexes before the stand told, two to the strike (ch4l and ch5l at (-12.5, 92,
39.5): onto the tower's top and up from there, 17 s in ch4l), and two failed. Those two came in ch5l at (12.5, 86, -39.5), after
the call before them had failed on the same stand without being counted as a case (when the drill looked, the bot still stood on
the tower's top, cut there by dodge_fireball): the tower left at (15, -38) up to 83, "goTo (15.5, 84, -37.5): no path from
(15.3, 70, -37.5)", then "the tower up beside the pillar stopped after 1 blocks: cobblestone above the head" and "after 0
blocks" (old5's case, again); the fix's plan there the ground at (14, 60, -37).
Commit: b6ed66ba.

### Case 5: the lava bridge's 16 and small magma cubes (old5's point 3)

Cause (old5's oc2): with the site not cleared, openCaverns' ledge had its bridge given up after 3 and after 0 cells for "a
magma_cube 16 off", every bridge then off for a minute; the bridge's 16 counted every magma cube, the smallest too, against the
owner's 12o rule (small magma cubes are let be: no chase, no programs for them).

Change (lavaBridge.ts `bridgeCubeKnobs.smallLetBe`, env `LAVA_BRIDGE_SMALL_CUBES=line` in the two drills): lavaBridgeThreat
skips a small magma cube (size 1, cubeFight.ts cubeSize) unless 17i's swarm is about the feet (three or more small ones within
SWARM_RADIUS: fought, not let be). Medium and big ones count as before. The lava bridge's drill has two new cases (a small cube
9 off behind the bot: across over the lava; a medium one: no bridge); openCaverns has `OPEN_CAVERNS_SITE=wild` (no
keepSiteClear, old5's clearing of the site) and prints the magma cubes within 20 of each bridge with their size. No model-facing
text changed (the refusal's words are as before; a small cube is no longer named in them).

Runs (each alone after the gate):
- lb1 (the lava bridge's drill, the fix, test server 1): 9 of 10, the eight cases before old5b green, the medium cube green
  (refused "a magma_cube 9 off", the way round 48, 0 bridged), the small cube red by the drill's own wait: it waited for the
  cube's size in its data, and a small cube's size is the game's default, which is not sent (cubeSize reads none as 1). The wait
  mended.
- lb2 (the line, the small cube, test server 1): refused "no bridge: a magma_cube 9 off", the way round, 0 bridged; and green,
  because the case asked only "across". The case asserts the bridge now: 3 blocks or more over the lava, no refusal for the
  cube.
- lb3 (the fix, both cube cases, test server 3): green 2 of 2. The small cube 9 off: "a lava gap of 12 on the way: the bridge
  (20; the way round 56)", 12 placed, across in 20 s. The medium one (size 2 in its data): "a lava gap of 12 on the way, no
  bridge: a magma_cube 9 off", the way round, 0 bridged, 17 s.
- lb4 (the line, the small cube, test server 6): red on the case's assert, "no bridge: a magma_cube 9 off", 0 over the lava, the
  way round, 43 s.
- oc1f to oc3l (openCaverns' ledge with the site wild, three runs each arm, fix and line in turn; ten runs in fact, see the slip
  in section 7; test servers 5 and 7): green every time, 6 cells bridged, and no magma cube within 20 at any bridge in any run.
  The ledge did not meet the case in these runs, so they tell nothing of line against fix; the drill shows it in both arms.
Line against fix: the small cube 9 off, no bridge (red) against bridged and across in 20 s; the medium cube the same in both.

The change's static import of smallCubes.ts made an import cycle (cubeFight.ts -> nav.ts -> lavaBridge.ts -> smallCubes.ts ->
cubeFight.ts): loaded from cubeFight.ts first, smallCubes reckoned its SWARM_RADIUS before cubeFight had its constants ("Cannot
access 'TOUCH_PAST_BOX' before initialization"), and six unit test files were red in the round's first run of the whole suite
(cubeFight, cubeLava18c, cubeStand17h, fleeAway22e2, smallSwarm17i, wallHold11m). The server tests loaded the body in another
order and did not show it. Mended in `0f642054`: lavaBridge.ts reads smallCubes.ts when asked, as 20c3's farBlaze.ts reads
perception.ts; no change of behaviour (the six with the bridge's unit tests 47 of 47).
Commits: db0521f7, 0f642054.

## 3. The neighbours, once on the final code

Each file once, whole, behind the gate, one after another (158 minutes; openCaverns twice, monumentMon1's long part once more
alone). Case 1 changed a test's setup only, so its file is its own measure; case 3 is not adopted, so it has none.

- crystalHand11f.itest.ts, the whole file (case 4; test server 3): 2 of 2. By hand on the real island: 8 crystals, 0.4 a strike,
  no death, no call failed on a stand; the case 4 times (the line's plan on a tower's top at 70 to 76, the fix's the ground
  beside at 61 to 64), each call then cut by the dragon's reflexes (breath, a fireball, its landing). The naked controls green.
- endKit14d.itest.ts (case 4; the End fight's crystals by hand on stone pickaxes, a measure; test server 3): 1 of 1. 8 of 10
  crystals in 9.6 minutes, no death, 109 uses, no pickaxe broken; no call failed on a stand (the calls that ended in an error
  were "missing_item: ... blocks needed for the tower": the 192 blocks it brings spent, its collects of end stone cut by the
  dragon's reflexes, as the drill's measure counts).
- bridgeStart10y.itest.ts (case 5; the bridge's shore, the death walk, the pit and its jump, two rounds; test server 3; begun
  on db0521f7's static import, 0f642054's lazy read of the same functions came a minute after): 20 of 20.
- bridgeWeigh.itest.ts (case 5; on 0f642054 from here on; test server 3): 1 of 1, the bridge weighed in the air, no kick,
  across.
- bridgeBlock17k.itest.ts (case 5; the strider on the bridge's line, 18a's strike on; test server 3): 1 of 1. Four walks, three
  at the portal (7.1 to 7.6 off, 111 to 141 s), one cut by off_magma (standing on a magma block) 64 off; no death.
- deltaApproach.itest.ts (case 5; a fortress across a basalt delta; test server 3): 1 of 1, the lava bridged on the way, no
  fall, never down to the lava sea.
- stronghold14x.itest.ts (case 2; test server 1): 1 of 1 run, two skipped by the file's own switches ("under", "above").
  z14d-s4's stronghold from a tunnel under it: the fix arm to the portal room in 312 s (in at 164 s), no death; the drill's line
  (the pack's way by hand) and its "probes" arm not found, as the drill has them. The start is dry: the new way is not taken.
- stronghold23b.itest.ts (case 2; test server 1): 2 of 2, z23d's start under the sea, the climb through its ceiling with gravel
  on it; the new way not taken (no step line of it in the log).
- monumentMon1.itest.ts, the file's default parts (case 2; test server 1): 4 of 4, part 2 (the way down under a monument)
  skipped by the file's own default. The way to the middle by boat and swimming: the fix 0 of 12 ended within the elders' 50, no
  hit, no death (the line 10 of 12, 15 guardian hits); the boat's way round the zone: the fix no hit and never within the
  elders' 50 (the line 3 hits, 14.5 s within); the dive under Mining Fatigue refused with the words. No step line of the new way
  in the log.
- lavaBridge.itest.ts, the whole drill on 0f642054 (case 5's own drill once more; test server 1): 10 of 10. The small cube 9
  off: the bridge, 12 over the lava, across; the medium one: "no bridge: a magma_cube 9 off", the way round (still on it when
  the case's 30 s ran out, 0 over the lava).
- openCaverns.itest.ts, the whole file on 0f642054 (case 5; test server 1): 5 of 6. Green: the site, the ledge broken by lava, B
  across 31 of lava, the line's search on the wall ground, the decision points' views. Red: "the line's search on the gap
  ground, for the record" (a print, no assert) in the harness's reset before it began: "arena reset did not settle: bot at
  (8200.5, 200.0, 8200.5), client inventory: netherrackx1". The B case before it ended with the bot among its own digging (its
  hops east carried 33 to 77 netherrack), and the reset clears the inventory before the teleport: the kind the records have seen
  before (10l2: an item "picked up again in the reset's wait"; 10n, 10v: planks, rotten flesh, an arrow). Run again whole at
  once after (test server 1): 6 of 6, the gap ground's line search green.
- monumentMon1.itest.ts part 2 alone (case 2's nearest neighbour: the start's column under a monument; `MON1_PARTS=down
  MON1_ARMS=fix MON1_REPS_DOWN=2`; test server 1): 2 of 2 tests. Both reps by mon1's own way ("the start's column (3936, 11456)
  lies in an ocean monument's reach ...: down at (3867, 11457) outside it, and under the sea bed to the column"), the
  stronghold's block in sight at 451 and 421 s, no death, no Mining Fatigue, no guardian hit; the pond's way not taken (the
  monument's zone is left to mon1, as built).

## 4. The tests run

- `npx tsc --noEmit -p .`: clean (on `b6ed66ba` and on `0f642054`).
- Unit tests of what is touched: `pondStart5b.test.ts` with the stronghold search's unit tests, 67 of 67;
  `bridgeCubes5b.test.ts` with the lava bridge's, 21 of 21; `crystalStand5b.test.ts` with `crystalHand.test.ts` and
  `crystalCover.test.ts`, 15 of 15.
- The whole unit suite (`env -u OPENAI_API_KEY npx tsx --test --test-concurrency=2 "src/**/*.test.ts"`, beside a server job),
  twice. On `b6ed66ba`: 5,237 tests, 5,224 pass, 8 fail: the two known reds of `managers.test.ts` and six files of the cubes,
  the fights and the walls, red at load by case 5's import cycle (section 2, case 5). On `0f642054`: 5,267 tests, 5,260 pass, 5
  skipped, 2 fail, the two known reds of `src/brain/town/managers.test.ts` ("the site managers are started once ..." and "a
  manager whose process ends badly is started again ..."), red before this round too (old5's review).
- Server jobs: the cases' runs in section 2 and the neighbours in section 3, each log kept with the round's scratch files.

## 5. The commits

| Commit | What |
| --- | --- |
| `e834df4d` | Case 1: dragon.itest's sitting cases held without the dragon's AI, turned toward the case (test setup only) |
| `db0521f7` | Case 5: the lava bridge's 16 lets small magma cubes be (`bridgeCubeKnobs.smallLetBe`); the drill's two cube cases; openCaverns' wild site and its cube print |
| `1bf2e44c` | Case 2: the stronghold's start under water: down from the dry ground beside it and under the water to the column (`pondStartKnobs.on`) |
| `b6ed66ba` | Case 4: smashCrystal passes over a stand on the bot's own tower for another (`crystalStandKnobs.ownTower`); the drill counts the case |
| `0f642054` | Case 5: the lava bridge reads smallCubes.ts when asked, not at load (db0521f7's import cycle; no change of behaviour) |
| this record | `docs/phases/old5b.md` |

Case 3 has no commit: its change is taken out of the branch (the diff and its unit test kept with the round's scratch files,
`case3-acrossToward.diff` and `tourAcross5b.test.ts.txt`).

## 6. Open points, each with a recommendation

1. **The breath's cloud lands 3.8 to 4.7 across from where the body foresees it** (case 1), on either side; the breath case is
   green because the cloud came on the side away from the sprint. Recommendation: a round that measures where the breath lands
   in 1.21.11 against the dragon's yaw and its turn (the measured case prints it), then foresees the cloud there or steps out
   across both sides, behind a knob, with dragon.itest as the drill.
2. **The search inside 12e's stronghold** (case 2's sf: in at 563 s, then 1,300 s inside, the pie chart read north while the
   portal room lies south-west, "nothing in sight leads on (0 frontier groups)"). The inside search on this stronghold varies
   from run to run (12e: never; 14x2: 1 of 4; 14x3: 2 of 2; sd here: 2 of 2 on the surface arm and 2 of 2 on the inside arm).
   Recommendation: a round on the inside search, measured on 12e's inside and surface arms with reps; first read sf's log for
   why the frontier ran out with the portal room unseen.
3. **The tour at z13q's crossing** (case 3). The pie chart counts chests as well as spawners, and the case lays its throne's
   spawner as nether bricks, so the readings point 50 south, away from the throne; the throne was found every time by the old
   across branch once the floors near the crossing were walked. Recommendation: not the tour's order; a round in which a
   corridor broken by lava on a crossing is walked as a floor, the lava bridged on its line, as the owner's 14f word says ("if
   a corridor is blocked with lava or so, just build past it"), measured with 14f's drill on z13q from lava; and the case's
   spawner checked against the drill's setup (the readings' ground was a chest's).
4. **The crystal stand: passed over or used** (case 4). The brief's sentence asked for such a stand to be used and not passed
   over; old5's recommendation, which the review took, and this round's measure say pass it over. Recommendation: the owner
   settles it; the knob `crystalStandKnobs.ownTower = false` is the other reading, as it was before old5b.
5. **openCaverns' ledge met no magma cube** in ten runs with the site wild (case 5): the small cube's rule is measured on the
   lava bridge's drill only. Recommendation: leave it; the next all-servers run (the site cleared again by default) tells.
6. **The harness's reset picks up an item between its clear and its teleport** (openCaverns' first whole run on the final code:
   "arena reset did not settle: ... client inventory: netherrackx1", the bot come from the B case's end among its own digging;
   green when run again; 10l2, 10n and 10v saw the same kind). Recommendation: for the harness (old1's):
   src/body/testing/arena.ts reset clears the bot's inventory once more after the teleport, or kills the items about the bot
   before the clear; measured on openCaverns whole and a file whose cases end among drops.
7. **Old5's point 4, the falls under load** (fortressReach, openCaverns), was not in the brief. Recommendation: as old5's, run
   both files under load after the merge.

## 7. For the coordinator

- **Model-facing text.** Case 2 adds step lines to mc.findStronghold's trail (the result the model reads): "the start's column
  (x, z) lies under water (its bed at y B): down from (x, y, z) on the dry ground beside it, and under the water to the column
  at y Y", "under the water to (x, y, z)", and on a failure "to the dry ground at ... beside the water over the start's column
  ...: `<why>`" and "the tunnel from ... under the water: `<code>`: `<message>`". Cases 4 and 5 change no text; the lava bridge's
  refusal no longer names a small magma cube. No prompt line or tool text.
- **Knobs.** `pondStartKnobs.on` (pondStart.ts; `STRONGHOLD_POND=off` the line), `crystalStandKnobs.ownTower` (crystalHand.ts;
  `CRYSTAL_STAND=line` in crystalHand11f), `bridgeCubeKnobs.smallLetBe` (lavaBridge.ts; `LAVA_BRIDGE_SMALL_CUBES=line` in
  lavaBridge.itest and openCaverns.itest); `OPEN_CAVERNS_SITE=wild` in openCaverns.itest (no keepSiteClear).
- **Files.** strongholdSearch.ts (one branch in descend and its helper), the new pondStart.ts, lavaBridge.ts (lavaBridgeThreat),
  crystalHand.ts (planSmash's choice of stands); the tests dragon.itest.ts, lavaBridge.itest.ts, openCaverns.itest.ts and
  crystalHand11f.itest.ts, and three new unit test files (pondStart5b, bridgeCubes5b, crystalStand5b). fortressTour.ts and
  spawnerSearch.ts are as on main. docs/DEVELOPMENT.md is not touched; `gate.log` is not committed.
- **Test servers.** The round's runs used test servers 1, 2, 3, 5, 6, 7 and 8; the runner made 5 once (ch4f) and found the
  others kept by earlier runs with no job on them. All are left as the runs left them (`--keep`); none was cleared or stopped by
  this round. At the round's end (`npm run test:servers`): 1 and 6 up with no job (the round's last runs were on 1), 2,
  3, 5 and 7 in other rounds' jobs since (old3, 25a, 25f, 25b), 8 stopped (not by this round), 4 up with no job (old5's batch1).
- **The round's slip: two of its server jobs at once (34 minutes).** Stopping a chain of runs earlier in the round (a
  background shell stopped and started again) ended the shell's wrapper but not the chain's bash script, which lived on. From
  then on two copies of the chain with the dragon and openCaverns runs went through the CPU gate side by side (the gate's log:
  "go" twice within 10 to 20 s, six times in 32 minutes), each on a test server of its own (a claim of its
  own or one kept with no job; no server another job held, no RCON to one), and five copies of the later chain waited for its
  end. Found by the logs' doubled lines; the copies were killed while they waited (at the gate or in their wait loop),
  so no test runner was cut. What it changed: the dragon file ran twice in dw6 and twice in dw7 (both copies' summaries and
  exits in each log: 9 of 9 and exit 0 four times), and the openCaverns ledge ran ten times instead of six (all green; the logs
  hold each case's last copy). The measures of cases 2 to 5 ran one at a time. After the API limit stopped the round, the chains
  still waiting were killed the same way, and the stronghold's default run (sd) went on to its end uncut.

## The coordinator's review

The review merged main `7259cce6` (25c, 25d) into the branch as `b958d153`, without a conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `bridgeCubes5b`, `crystalStand5b`, `pondStart5b`, and the six files the import cycle had turned red (`cubeFight`, `cubeLava18c`, `cubeStand17h`, `fleeAway22e2`, `smallSwarm17i`, `wallHold11m`), plus `lavaBridge` and `strongholdSearch`: 56 of 56.

### The code read
- **Case 1, `dragon.itest.ts`:** the test's setup only. The sitting dragon is held without its AI and turned toward the case. No assertion changed.
- **Case 2, `pondStart.ts` and `strongholdSearch.ts`:** a start's column under water is reached from the dry ground beside it, through a tunnel 4 under the lowest bed.
  - Only from the surface: `outside === null`, not while scanning.
  - At most two failures, then the old stair.
  - A monument's zone is left to mon1.
  - Behind `STRONGHOLD_POND`.
- **Case 4, `crystalHand.ts`:** a stand whose foot is on 2 or more of the bot's own placed blocks is passed over for another stand round the pillar, unless the bot is already up on it. Behind `CRYSTAL_STAND`.
  - The brief's sentence ("is used and not passed over") was the coordinator's slip in writing the brief. It was not the owner's word; the owner never spoke on it.
  - old5's recommendation, taken at old5's review, holds: pass it over.
- **Case 5, `lavaBridge.ts`:** small magma cubes do not count for the bridge's 16, unless 17i's swarm is about the feet. This keeps the owner's rule that small magma cubes are ignored (12o). Behind `LAVA_BRIDGE_SMALL_CUBES`.
  - `smallCubes.ts` is read lazily, as `farBlaze.ts` does; this was the import cycle's fix.
- **Case 3:** taken out of the branch. Its premise did not hold.
- **Model-facing text:** the stronghold search's new step lines (case 2).

### Server test
On a kept test server with old1's runner, with 25c's code on main:

| File | Result |
| --- | --- |
| `crystalHand11f` | 2 of 2 (25c's point 3: run with old5b and 25c together) |
| `dragon` | 9 of 9 |
| `lavaBridge` | 10 of 10 |
| `bridgeStart10y` | 20 of 20 |
| `stronghold14x` | 1 of 1 (2 skipped) |
| `endKit14d` | 1 of 1 |
| `openCaverns` | 6 of 6 |
| `stronghold12e` | 2 of 7 (3 red, 2 skipped) |

**`stronghold12e`:** red in "inside", "sight" and "surface". All three ended in the search inside the stronghold, with no portal room found.
- "inside" and "sight" start under ground. The pond start's line did not appear in them: the round's code did not act there.
- In "surface" the pond start acted ("the start's column (3684, 11380) lies under water") and the bot got into the stronghold at 558 s. On the line it never got in (old5: 84 stops at the water).
- This is the round's open point 2: the inside search varies from run to run. The server was a kept one, on which 12e's stronghold had been dug through by earlier drills (dug 76 to 508; 14x3's record names the same degradation).
- The round's own default run of the file was 5 of 5. The file is not taken as passing: it goes into the final regression check on a new test server, and the inside search is a round of its own (below).

### Open points
- **Point 2, the inside search:** a round of its own, from sf's log and this review's three reds, after the final check shows whether 12e is red on a new world too.
- **Points 1, 3, 5 and 7:** noted. Point 1, the breath cloud's landing, is a round with dragon.itest as its drill. Point 7, the falls under load, goes into the final check.
- **Point 4:** settled as above (pass over).
- **Point 6, the harness's reset race:** a small round for old1's harness. `arena.reset` clears the inventory again after the teleport.
- **25d's points 1 and 2** (the partial bridge toward a deadly drop; cobblestone before netherrack over deep lava) are `lavaBridge.ts`'s. They become round 25d2 now that old5b is on main.
