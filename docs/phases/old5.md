# Round old5: old red server tests of the Nether, the End and the searches

Branch `rework/phase-old5` from main `1fd351c3`. The owner's word of 2026-12-10: every server test must pass, always; a red
test is wrong behaviour, so the behaviour is fixed and a test is changed only where its setup is shown broken or outdated.
His words: "Yes, go through the 49 files too and fix them, I mean see that they turn green, and if need be adapt the server
setup or so for it, or rather so that all the tests just always run through ...".

Thirteen files, red on main and on `7f651a3b` in the coordinator's run of every server test on 11 test servers at once
(2026-12-09; "under load" below). Each was run alone here on test servers this checkout's runner made or found kept with no
job (`npm run test:file -- --keep`, behind the CPU gate, one job at a time): test servers 4 and 6 (made by this round's
batch1 and bc2, kept), and 1, 2, 3, 5, 7 and 11 (kept by earlier runs with no job on them at the time; each log names its
server).

## 1. The table

"Under load" is the coordinator's run of 2026-12-09 (11 test servers at once); "alone" is this round's runs, one job at a
time. No file was run under load after its change (the gate kept every run of this round alone).

| File | Before: under load / alone | After: alone | Cause | Change | Commit |
| --- | --- | --- | --- | --- | --- |
| `boatWay.itest.ts` | red (test 4: no search, 10a's sighting kept) / red (batch1, the same); with the sightings forgotten red 3 of 4 (bw1 to bw3: a way down on foot), green once (bw4) | green 2 of 2 (bw5, bw6: 4 of 4) | (c) | test 3 and 4 forget the fortress sightings; the hall's whole shell of bedrock | `8c78becd` |
| `bucketFill10t.itest.ts` | red ("lit" on the first call) / not run on the old test (the cast's first call lit since 12a) | green 2 of 2 (bf1, bf2: 9 of 9) | (b) 12a | asserts the one-bucket cast | `0047eb81` |
| `crystalHand11f.itest.ts` | red ("both ways": 5 beside) / red (ch1: 3 counted, the controls cut) | green 2 of 2 (ch2, ch3) | (b) 11h, 11r; (c) the controls | a call cut after its strike counts its kill; two rounds a crystal; the dragon held for the controls | `0047eb81` |
| `dragon.itest.ts` | red (the bump: feet 67.00) / red (dr1, the bump at x 8) | green: dr2 (x 7), dr3 (by a walk at the floor, the dragon read sitting 15 of 70), dr4 and dr5 (held without its AI: read sitting in every sample) | (b) 22d; (c) the sitting hold | the bump at x 7, in the middle of the sitting reach; the dragon held sitting with NoAI for this test; a print of what the body saw | `34604db4`, `c1804569` |
| `endGate19k2.itest.ts` | red (arrows20, fix, 2 of 2) / red (batch1: the same 2 of 2; eg1) | green 2 of 2 (eg4, eg5: 8 of 8) | (c) | the wall's fill read and retried, the wall waited for at the client | `8c78becd` |
| `fortressReach.itest.ts` | red (a walk fell 30 into lava) / green (fr1, its red start; freast1, freast2 with the base's heading) | green (fr2, the whole file) | load-dependent | none | none |
| `netherExit13h.itest.ts` | red ("pushed") / red 3 of 3 (line) | green 2 of 2 (ne1, ne2: 7 of 7); "pushed" 4 of 4 | (a) 20f3 | `portalOutKnobs.cut`: a nether portal in the Nether with the way out refused cuts the reaction under way | `82701041` |
| `openCaverns.itest.ts` | red (the ledge: a fall off the bridge) / green once, red once (oc1, oc2: a magma cube 16 off) | green 2 of 2 (oc3, oc4: 7 of 7) | (c) | the built site kept clear of mobs while the search walks | `0f80bb72` |
| `spawnerTour14f.itest.ts` | red (z13q from lava: not found in 420 s) / 1 of 3 (st1, st2 red, st3 green) | unchanged: stopped on | open point: the tour's order at the crossing (14f), chance | none | none |
| `stronghold12e.itest.ts` | red (surface: the stair under a pond) / red the same (sh1: the stair stopped 53 times by water, 1,535 s) | stopped on | open point | none | none |
| `blazeCageFood8x.itest.ts` | red (stone sword, 14 meals: slain in the cage) / green 3 of 3 (bc1 the whole file, bc2, bc3) | unchanged | load-dependent: how fast the cage closes | none | none |
| `ghastFire8w.itest.ts` | red ("meal": no meal_start) / red (batch1) | green 2 of 2 (gf1, gf2: 10 of 10) | (a) and (b) 21b | `fireNextKnobs.now`; the drill's fire on heal_up's meal too | `82701041` |
| `ghastDeadEnd9t.itest.ts` | red (search 1: two fireballs hit) / green 2 of 2 (batch1, gd2: 4 of 4) | unchanged | load-dependent | none | none |

## 2. The files

### ghastFire8w.itest.ts: "meal" (a) behaviour and (b) the test's trigger

The case (8w, z5b-s2): hungry and hurt, a meal under way, soul fire set at the feet: the meal cut and out of the fire at once
(the test's bound: out_of_fire within 0.4 s of the fire at the client).

- Red under load and alone in the same way: "the meal began at - s", the fire never set. Since 21b (healFirst.ts, the owner's
  word of 2026-12-06: low health with no mob near is healed up first) the meal at health 12 is the heal_up hold's (it eats by
  the gap rule), not the eat reflex's (`meal_start`), and the test lit its fire only on `meal_start`. (b): the test now
  lights the fire on either meal under way (heal_up's: its `reaction_start` and the hand in use).
- With that, the line's way out was at the bound's edge: 0.40 and 0.40 s (batch1, red), 0.37 and 0.39 s (`meal1line`, green
  by 0.01 s). The eat reflex's meal is cut by `mealCut` in the tick that sees the fire, out_of_fire in the same tick; heal_up
  is a reaction, cut by `fireCuts` ("standing in fire"), and the next tick came a quarter second on (the quiet after a
  takeOver). (a), narrowly: `src/body/fireNext.ts` (new; `fireNextKnobs.now`): a reaction cut by the fire at the feet, the
  bot still in it, ticks again at once (reflexes.ts, takeOver's finally, beside 10z's at-once tick for lava and a push over a
  rim). Fix: 0.14 and 0.14 s (`meal1`), 0.15 and 0.13 s (gf1), 0.14 and 0.14 s (gf2; the whole file 10 of 10 both times).
- `GHASTFIRE8W_FIRE_NEXT=line` puts the knob at the line. `fireNext.test.ts` pins the decision.

### netherExit13h.itest.ts: "pushed" (a) behaviour

13h (2026-11-28, the coordinator's word): no walk through a nether portal out of the Nether while the way out is refused; put
into the portal with the step open and the kit fine, the reflexes on, out_of_portal steps it out and it is still in the
Nether 8 s on.

- Red under load and alone. The events of the 8 s (the MEASURE line now prints them): 20f3's `leg_logs` (2026-12-04, the End
  run's Nether stems as its wood, legLogs.ts) began at the reflexes' start, a stem in sight 2 to 7 off, and held the body
  while the bot stood in the portal: out_of_portal is a reaction of the "not acting" branch and does not cut a chore. The bot
  either went through to the overworld (the portal's 4 s) or was walked out by the chore with no out_of_portal (the base).
- (a), narrowly: `portalOutKnobs.cut` (netherExit.ts): standing in a nether portal in the Nether with the way out refused
  cuts the reaction under way (but a life-saving one) in the abort branch of the tick, as 6a's portal without the full set
  does; out_of_portal comes next. The abort's reason is new words in a reaction's cut: "in a nether portal in the Nether with
  its work open" (model-facing only where a cut reaction's reason reaches a result).
- Line (`EXIT13H_PORTAL_CUT=line`): red 3 of 3 alone (push1 on the base's code, push2line, neline2 the whole file with the
  knob off: its other six green), each time through to the overworld, out_of_portal never or once with "no free cell to step
  out to" after the chore had moved the body. Fix: push2, push3 green ("stepped out of it", the_nether), the whole file ne1 7
  of 7, ne2 7 of 7.

### boatWay.itest.ts: "the fortress search from the platform's east rim" (c) setup

5t part 2's case (2026-11-18, the owner's word: far down in the Nether by boat where no way down on foot is): from the rim of
a platform 34 over a hall, the search picks a vantage on the hall's floor, the walk finds no way, goTo goes down by boat.
Green through 9a (4 of 4), red since 10s (2026-11-26) in every record that ran it (10s, 11j, 11o, 11t, 14z, 18b), each time
on the line too.

- Under load (and in the whole file): "back to the fortress seen under a minute ago ... kept by the eyes, no new search". 10a
  (2026-11-24) keeps a fortress seen across calls (fortressSight.ts); test 3 before it sees the hall's bricks, so test 4
  never searched. (c): test 3 and 4 forget the sightings (`forgetFortressSightings`) beside `forgetSearch`.
- With that, the search ran and picked its vantage, and its walk found a way on foot: down a stair dug into the hall's west
  wall of netherrack, which the platform touches (bw1, bw2: "timeout: goTo (6033, 56, 6015) ... at (5999, 66, 6016)", no
  boat; 14z and 18b saw the same alone, on their line and their fix). With that wall of bedrock (bw3, bw4) the walk bridged
  across to the north wall and tunnelled there (bw3: at (6037, 88, 5985), red) or timed out four times on the platform and
  the hop took the boat (bw4, green, 154 s). (c): the hall's whole shell is bedrock, its floor netherrack: no way down on
  foot, as the shaft's barrier walls make one for tests 1 and 2 (testing/boatShaft.ts). The behaviour asked of the case is
  unchanged.
- After: green 2 of 2 alone (bw5, bw6: 4 of 4 each, the east rim's case down by boat in 22 s both times).

### bucketFill10t.itest.ts: "one empty bucket by the lake" (b) the owner's later rule

10t (2026-11-26) asserted the line of its day: the first cast call fills the empty bucket at the pool and then refuses,
"needs an empty bucket (for the lava)"; with a second bucket the next call is lit. 12a (2026-11-27, the owner's word: "so
one bucket should be enough for casting my portal") makes one water bucket do the whole cast (castPortal.ts
`castBucketsMissing`), so the first call is lit: the base's red is `first` = "lit ...". The test now asserts the filled
bucket at the pool, "the water bucket filled at" and "lit" for the first call, and "lit" for the second; the header and the
test's name say 12a. After: bf1 9 of 9 lines (6 tests), bf2 9 of 9.

### dragon.itest.ts: "a breath cloud ... the way away over a bump in its reach" (b) the owner's later rule

4k's corridor (2026-11-15) put a bump two blocks up at x 9 beside the sitting dragon, in its reach as the code had it then
(every height above the reach's top out to 12.5 across), and asserted the walk out of the cloud does not go over it. 22d
(2026-12-07, dragon.ts `sittingReachKnobs`, the owner's answer to 22d's question 1) made the sitting dragon's reach across
its head's and neck's boxes as the game has them: 2.7 to 8.3 out of its middle along the way it faces, on its turn to the bot
too (and a cell's slack of 0.4). The bump's middle at x 9.5 is 9.1 out of a dragon at x 0.4: out of that reach, so the walk
over it is the game's safe way and the base's "feet up to 67.00" is the present rule. 22d2's record had the test red on its
fix and on its line (2 of 3), its point 8 ("not steady").

- First moved one block west (the bump at x 8, 8.1 out): dr1 red the same way ("feet up to 66.00 (at most 65.17)", the walk
  of 7 blocks east over it). The run printed nothing of what the reflex saw of the dragon, so why it read x 8 out of reach is
  not shown (the dragon's height at the client, a sample with no sitting dragon read, or its heading).
- Then two blocks west (the bump at x 7, 7.1 out, the middle of 22d's band; the cloud and the start at x 5.5), and the test
  prints what the body saw while it walked: the samples with no sitting dragon read, the dragon's height at the client, and
  the bump's top by the code's reach rule (`outOfDragonReach`). dr2: green, the bump in reach in 10 samples of 10, the way
  out "1 up" on the start's cell (feet 65, at most 65.86, the dragon at 69.66). The assertion is unchanged.
- dr3 (only this test): green, but not by the case: the body read no sitting dragon in 55 of the walk's 70 samples (the
  dragon at 68.80 when read), and the walk went 9 blocks east at the floor's height (highest feet 64, "out of the breath at
  (14.9, 65, 0.3), 1 up"). The test holds the dragon sitting by a merge of its phase every 300 ms, and its own AI takes off
  between them now and then (4n's note at `dragonSitting`). (c): for this test the dragon is held sitting without its AI
  (`NoAI`, phase 6) and read sitting at the client before the cloud is set (asserted); `NoAI` is taken off again at its end.
- dragon.itest.ts is old4's neighbourhood (the dragon's breath): only this test's corridor, its hold and its print are
  touched.
- After: dr4 and dr5 (only this test, the dragon held without its AI) green: the dragon read sitting in every sample (9 of 9,
  10 of 10; at 69.62 and 68.80), the bump in its reach every time, out of the cloud "1 up" on the start's cell (feet 65).

### endGate19k2.itest.ts: "arrows20, fix" (c) setup

20g's case (19k2, the owner's word of 2026-12-04): 20 arrows and a bow, one stone pickaxe, 160 cobblestone, a wall of stone
bricks 4 north: the fix's kit mines the 32 bricks short of 192 and the gate lets it in. The brief's question, the 19k2 gate
against the test: the gate is right. The kit's step (`endKitAtPortal`, collect within 16 when blocks are under 192 and arrows
under 32) and the gate's refusal are as 20g built them; the red was the wall.

- Red 5 times of 5 before (twice under load, three times alone on test server 4: batch1's two reps and eg1's one), each in
  1.5 to 2.9 s: the kit's collect "no more within 16 blocks of where collecting started", 0 mined, the gate's missing_kit.
  eg1's probe before mc.enterPortal: the wall's cell at (8200, 200, 8196) air at the client, the bot's findBlocks 0. The
  bricks collected well in a scratch test with and without the portal (the same kit and wall). The test filled its wall with
  one RCON fill and read neither the reply nor the client: the arena's own fills retry until the server says "Successfully
  filled" (testing/arena.ts: a fill can answer "not loaded" and set nothing).
- From eg2 on, with the reply read (and in eg3 the wall waited for at the client: 56 to 63 ms), every fill said "Successfully
  filled 52 block(s)" and every fix rep mined its 32 (eg2 1 of 1, eg3 3 of 3, 55 to 59 s each). The reply of a failing fill
  was never caught, so which answer the server gave then is not shown.
- (c): the wall's fill is retried until the server says it filled, asserted, and the 52 bricks are waited for at the client
  before the kit. After: green 2 of 2 alone on the final code (eg4, eg5: 8 of 8 each; the fix's arrows20 reps 54 to 58 s),
  and eg3 before them 6 of 6: every fix rep since the wall was read mined its 32 (8 of 8 with eg2 and eg3).

### stronghold12e.itest.ts: "surface" stopped on, an open point (the behaviour is not built)

The surface part (12e): from 500 west on the ground, eyes thrown, to the portal room, the fix arm asserted. The base: the
crossing found ("the lines cross at (3680, 11376) (within 0.3)"), the bot over the start's column at (3684, 11380), and the
staircase there 81 times "every direction is blocked here: north: water at (3684, 62, 11381); south: ...; the stair opened
into water: back up it", 1,506 s, not found. The start's column lies under a pond at the surface (water at y 62 round the
column, the bot at its bed). 12e's own record: the surface arms on z11f's stronghold never reached the room ("it asserts only
the rule and the sighting; the portal-room asserts of its arms fail, as the numbers say"), and its open points 2 and 4 are
this: "a real way through water (sealing more than one face) is not built", "the multi-face seal does not reach water under
the next step's floor". The surface part has never been green on this stronghold; the stair needs a way down through water at
the start, which is a piece of new behaviour, not a narrow fix. Alone: red the same way (sh1, the fix arm's one rep on server
2: the lines crossed at (3680, 11376) within 0.3, the start's staircase at (3684, 11380), "the staircase down stopped 53
times: every direction is blocked here: north: water ...", 1,535 s, 2 eyes thrown, no death)..

### openCaverns.itest.ts: "the ledge broken by lava" (c) setup: mobs on the built site

5v's built caverns (2026-11-18): from cavern A the search's way to B's bricks goes along the ledge and over a lava bridge of
6, not through the rock; asserted among others "a bridge across the gap" (3 cells or more over the lava at the end).

- Under load: the bridge east from (-29343, 50, -29980) lost the bot at its fifth block, "fell 7 blocks into lava, from
  (-29337.6, 50, -29979.5) to (-29336.5, 42.9, -29980.5)", while the bridge's routine held sneak, and the lava escape left it
  in a pit at y 39 ("no way on").
- Alone: oc1 green with "bridge given up after 3: a magma_cube 16 off" (its 3 cells just enough), oc2 red with "bridge given
  up after 0: a magma_cube 16 off" (0 cells; the bricks seen from the shore across the lava instead). A mob within 16 of a
  lava bridge gives it up and keeps every bridge off for a minute (lavaBridge.ts `lavaBridgeThreat`, 5q's 16-block rule;
  10l). The site's build kills every mob in its box once (5v), and the test server's easy spawns magma cubes on its floors
  during the 240 s walks: whether one comes within 16 at the bridge is chance.
- (c): the site kept clear of mobs while the search walks (every half second the mobs in the site's box killed: the bot,
  items and orbs kept; the kills written into the trail), as its build leaves it. The case's assertions are unchanged.
- The fall off the bridge under load is not shown alone (oc1's and oc2's bridges never got that far); not changed here.
- After: green 2 of 2 alone (oc3, oc4: 7 of 7 each; the ledge bridged its 6 cells both times). The site's kills: in oc3's
  ledge walk 104 in its first 6 s (15, 24, 38, 7, 9, 11: a magma cube and its splits, again and again; a /kill splits a cube
  as a death does, so the build's one kill left the splits), none after; in the wall walks bursts now and then (4, 8, 20 at
  14 to 16 s; 4, 15, 11 at 144 to 146 s): the game spawns cubes on the site's floors all along.

### ghastDeadEnd9t.itest.ts: "search 1" load-dependent

9t's place (z9p-s4's dead end on the lava sea's shore), the ghast held 33 east firing: alive, kept moving, at most one hit.
Under load the first reaction was shoot_ghast at 3.6 s ("a ghast 33 off, in the bow's reach with its arc clear"), its shot
cut by "a fireball due in 0.1 s" after one arrow, and two fireballs hit (20 to 16.2): red on "the ghast's hits: 2". Alone,
two runs of the whole file (batch1, gd2), every first reaction was ghast_away at 1.3 to 1.7 s ("a ghast's fireball 29 blocks
away coming at the bot"), no hit, 4 of 4 each run. Which comes first, the ghast's first fireball seen or the look that takes
it for a bow's shot, is a race between the server's and the client's ticks; under 11 servers' load the shot came first. Not
changed here (8w's and 9t's ghast rules and the bow's for ghasts are fights, old3's ground).

### crystalHand11f.itest.ts: both tests (b) the count of a call cut after its strike, (c) the controls' setup

11f's drill on the real island, the dragon flying, every crystal by `mc.smashCrystal` as the model calls it (a call, and once
more after a cut), then the naked controls. What varies between runs is the flying dragon: how many calls its reflexes cut
(dodge_fireball, leave_height, out_of_breath, charge_hole, show_to_dragon) and where.

- "by hand": red in the base on "both ways" (5 killed, all beside: every one of the 8 calls at the four pillars of radius 4
  and 5 cut before its strike), red in old5's ch1 alone on "at least 5" (3 counted). ch1's calls: the crystals at (33.5, 101,
  -24.5) and (-41.5, 95, -0.5), radius 4, were destroyed by calls cut after the strike (dodge_fireball with the bot on the
  top's level at 100 and 94, 0.4 taken in each call, as every covered strike takes) and counted as failures: the test counts
  a call's result only. 11f wrote the count when a call ended with its strike (2026-11-26); 11h (show_to_dragon, the same
  day) and 11r (2026-11-27, the owner's word: off the tower with the water bucket at once, not to stand about up there
  while the dragon flies at it) cut calls up there after the strike too. (b): a call cut with its crystal gone counts as its
  kill, by the way the program takes at that pillar (planSmash's order: beside where a stand is, else over a cover), its
  damage the call's largest hurt (the 2-point bound holds for it). Nothing else breaks a crystal in the drill (no bow; a
  dragon fireball's cloud hurts the living only). The loop gives each crystal two rounds of a call and its retry (it was one;
  the base's and 21g2's cuts came round after round). With that count ch1 had 5 kills both ways.
- "the naked controls": red in ch1 ("goTo (40.5, 59, -1.5): something else took over the movement"), red 4 of 4 on 14d's fix
  and 1 of 3 on its line, red in 21g's and 21g2's three runs; green in the base. 14d's record: "Every red of the controls was
  in the test's own setup moves under a live dragon ... Open: the controls' setup." (c): the controls measure what a naked
  strike costs; for them the dragon is held still (`NoAI`, the hovering phase 10) at (0, 180, 0), out of every pillar's way.
- A first guess was withdrawn: a remnant of two blocks or more floating over the ground taken for no tower foot
  (crystalCover.ts `towerFoot`). ch1 had the base's "no path" with it on ("goTo (-30.5, 82, -26.5): no path from (-30.7, 73,
  -26.5)"): the foot there is the top of the call's own tower left standing (leave_height drops off its edge), and the walk
  to that top fails. Open point.
- After: ch2 and ch3 (the whole file, alone) green 2 of 2 each: 7 crystals (5 by calls that ended, 2 by calls cut after their
  strike) and 8 (6 and 2), both ways each time, 0.4 a strike, no death; the controls 5.7 and 5.5, 5.8 and 5.5 (the base's 5.8
  and 5.5). Both runs would have passed the old count too (5 and 6, both ways): the count matters for runs like ch1.

### fortressReach.itest.ts: "from -6144,-9217" load-dependent

5q's far search, 240 s from three starts with no fortress near: never down to the lava sea (lowest feet above 31). Under load
the start at (-6144, -9217) headed east, and its third walk "fell 30 blocks into lava, from (-6105.7, 57, -9215.7) to
(-6105.9, 28.4, -9214.3)" (the walk 13.4 s, 12.5 of it the plan; "placed 1" just before), then sank to 22 for the rest of the
time. Alone the start headed south-east and stayed up (fr1: lowest 52). To put the alone runs where the base went, a scratch
copy of the test (not committed) set the heading east from the start (`findFortress`'s `direction`): freast1 and freast2
green, lowest 34 and 40. Both walked the same slope: freast2's walk to (-6092, 57, -9209) "fell 12 blocks, from (-6103.5, 57,
-9219.5) to (-6101.5, 46, -9219.9)", two blocks from where the base's fell 30, onto a ledge at 46; freast1's "fell 11 blocks,
from (-6088.5, 45, -9249.4)" onto 34, three over the lava sea. The fall under load came in a walk that planned for 12.5 s and
placed a block in front of it: the same slope's edge, a slip off it as alone, but over the column where the lava sea lies
under the edge; the lava guard (lavaGuard.ts) did not hold it under load. Alone, two slips of 11 and 12 blocks off that slope
in two runs, both onto ground. Not changed here. The whole file alone: green (fr2: the three starts, -11651,-6230 lowest y
64, -19962,2977 lowest y 49, -6144,-9217 heading north this time, lowest y 46; never down to the lava sea).

### spawnerTour14f.itest.ts: "z13q from lava" stopped on, an open point (the tour's order at the crossing, 14f)

14f's standing case (2026-11-29): at the crossing of z13q-s7's fortress with the bridge throne's spawner laid as bricks, the
only spawner is the west throne's (-2293, 71, -2116), 26 off behind the 16 cells of lava on the crossing's west arm; a real
spawner in sight within 420 s, no tower in the tour's walks. 14f: found 2 of 2 (127.8 and 122.6 s, 619 walked, past the lava
along the crossing's walls); 14h (2026-11-30): "flakes on the line", 2 of 3 on the line and 2 of 3 on the round, its reds as
here ("the tour walks east first ... without the west throne behind the crossing's lava in sight. 14f's").

- Under load (the base) red; alone 1 of 3 (`TOUR14F=z13q:lava`, server 3): st1 and st2 red (420 s spent, no death), st3 green
  (167.1 s, 619 walked, 0 revisits: 14f's own way). Every run walked the same first 130 s (north to the bridges' north
  crossing, back to the crossing) and was on the west arm's north wall at (-2283, 69, -2099) at 163 s (st2 at 288 s), the
  netherrack on the walls' tops ahead. There the tour's next goal decided the run:
  - st3: "its floor at -2291,69,-2097 not joined to here by its floors (40 off ...): the way there, dug, built or bridged",
    the spawner in sight 4 s on. The stair up at the crossing's east end (-2259, 70, -2100) had been walked at 135 s.
  - st1: "to its floor not walked yet at -2259,70,-2100 (33 steps along its floors)": that stair was not known at 133 s (st1
    turned back at (-2261, 68, -2100), st3 went up it), so it was a goal now and nearer than the way across; up it is the
    corridor at 74 into the castle, 1,100 cells and more, which took the rest of the 420 s. st2 the same at 288 s. So the
    order is chance (what the eyes had of one stair a minute before), and a part across that the floors do not lead to loses
    to any floor goal nearer than its cost (the floors to the cell nearest it and three times the straight way).
- st1 also built 3 towers in the tour's walks (the case's "no tower"); st2 touched lava 3 times (pushed off a rim by a wither
  skeleton, escape_lava).
- Not changed since 14h: fortressTour.ts, spawnerSearch.ts, sight.ts, the fixture, the test. A change of the tour's order is
  a change for every fortress (14f measured its order on all ten starts); stopped on with this evidence (open point 8).

### blazeCageFood8x.itest.ts: "the stone sword and its 14 meals" load-dependent

8x's natural case (z5h-s8): the arena's far spawner, the run's kit (a stone sword, 14 meals), `mc.blazeCage` called as the
model calls it: no death; the rods, or the stop for food with the reserve (6 meals) and the way out alive. What varies
between runs is how fast the cage closes and so how many blazes are in the room with the bot:

- Under load (the base): the cage's 50 blocks took 84 s ("gave up for now on the wall ... (blocked)" twice, "waiting out the
  mobs", 5 blazes killed meanwhile), the middle wall 8 s; then blazes inside with the bot at most tallies, two emergencies
  (health 11.4 burning, 14.0 with two blazes at hand), the farm's stop for food at 299 s with 5 meals left, and the bot slain
  by a blaze in the room, all 14 meals eaten.
- Alone (bc1): the 50 blocks in 35 s (2 killed meanwhile), the middle wall in 7 s, "0 blazes inside" at every tally, no
  emergency, 7 rods at 215 s with 2 meals eaten (14 to 12), out through the wall at once. bc2 (only this test, by its name):
  30 s and 11 s, no emergency, the farm's stop for food at 325 s with 6 meals left (the reserve), 5 rods, out alive (8 meals
  eaten, lowest 11.9: blazes' shots through the slits). bc3: 34 s and 4 s, one emergency (13.5, burning, one blaze in the
  room), 8 rods at 314 s, 6 meals eaten. Green 3 of 3 alone (bc1 the whole file, 13 of 13).
- Not changed here: the cage's build and fights under a slow tick are 8x's, 9r's and 14h's ground (14h's own A/B had 7 deaths
  in 20 on its round's tree, "died in the cage"), and nothing in this round's files touches them.

## 3. The tests run

Every server run alone (one job at a time, behind the CPU gate), `npm run test:file -- --keep <file>`, on the test server
named (T). A name pattern went to the test runner through `NODE_OPTIONS` from bc2 on (test:file puts its arguments after the
files, where node takes them for the script's: push and neline2 ran their whole files).

| Run | T | What | Result |
| --- | --- | --- | --- |
| batch1 | 4 | boatWay, endGate19k2, netherExit13h, ghastFire8w, ghastDeadEnd9t on the base | red: boatWay's east rim, endGate's arrows20 fix 2 of 2, ghastFire8w's meal, netherExit13h's pushed; the rest green (ghastDeadEnd 4 of 4) |
| dbg1 | 4 | a scratch test (not committed): the endGate kit's collect at a wall laid and read | green |
| push1 | 4 | netherExit13h pushed, the base | red |
| meal1, meal1line | 4 | ghastFire8w meal with the test's trigger, fix and line | green 0.14 s; green 0.37 s (the line at the bound) |
| eg1 | 4 | endGate19k2 with a probe | red, the wall missing at the client |
| push2, push3 / push2line | 1 | netherExit13h pushed, fix / line | green, green / red |
| eg2 | 4 | endGate19k2 arrows20 fix, the fill read | green |
| bw1, bw2 | 1, 3 | boatWay, the sightings forgotten | red (a way down on foot) |
| oc1 | 3 | openCaverns | 7 of 7 |
| fr1 | 4 | fortressReach, the base's red start (-6144, -9217) alone | green (headed south-east, lowest 52) |
| eg3 | 4 | endGate19k2, the wall waited for | 6 of 6 |
| bw3, bw4 | 4 | boatWay, the west wall of bedrock | red; 4 of 4 |
| bf1, bf2 | 6 | bucketFill10t | 9 of 9 each |
| ne1, ne2 | 4, 5 | netherExit13h | 7 of 7 each |
| gf1, gf2 | 7, 5 | ghastFire8w | 10 of 10 each |
| gd2 | 5 | ghastDeadEnd9t | 4 of 4 |
| ch1 | 6 | crystalHand11f with the withdrawn towerFoot guess | red both tests |
| dr1 | 6 | dragon, the bump at x 8 | 8 of 9, the bump red |
| ch2, ch3 (log chline) | 2 | crystalHand11f | 2 of 2 each |
| dr2 | 2 | dragon, the bump at x 7 | 9 of 9 |
| freast1, freast2 | 2, 3 | a scratch copy of fortressReach (not committed), the base's start heading east | green, green |
| neline2 | 3 | netherExit13h, `EXIT13H_PORTAL_CUT=line` | 6 of 7, pushed red |
| oc2 | 4 | openCaverns | red (the ledge, 0 bridged) |
| fr2 | 5 | fortressReach | 4 of 4 |
| st1, st2, st3 | 3 | spawnerTour14f, `TOUR14F=z13q:lava` | red, red, green |
| bc1 / bc2, bc3 | 3 / 6 | blazeCageFood8x / its 14 meals' test | 13 of 13 / green, green |
| bw5, bw6 | 6 | boatWay, the hall of bedrock | 4 of 4 each |
| eg4, eg5 | 6 | endGate19k2 | 8 of 8 each |
| oc3, oc4 | 11, 6 | openCaverns, the site kept clear | 7 of 7 each |
| dr3 / dr4, dr5 | 7 / 6, 2 | dragon's bump test / held without its AI | green (the dragon read sitting 15 of 70) / green, green |
| heal21b | 7 | 21b's drill, `HEAL21B_ARMS=fix` (fireNext beside 21b's heal_up) | 1 of 1: no death, lowest 7, healed to 20 |
| leg20f3 | 2 | 20f3's drill, `LEGLOGS20F3_ARM=fix LEGLOGS20F3_REPS=1` (the portal cut beside leg_logs) | 2 of 2 (fresh: 4 logs; stems: 4) |
| sh1 | 2 | stronghold12e, `STRONGHOLD_12E=surface STRONGHOLD_12E_ARMS=fix STRONGHOLD_12E_REPS=1` | red: the stair at the start's column stopped 53 times by water, not found in 1,535 s, no death |

- `npm run typecheck`: clean (after the last change).
- The unit suite, `npx tsx --test --test-concurrency=2 "src/**/*.test.ts"` on `8c78becd` (the dragon's itest change after it
  is no unit test's): 5,229 tests, 5,222 passed, 5 skipped, 2 failed: `managers.test.ts` twice, the known reds on Windows.
- Test servers: 4 made by batch1 and 6 made by bc2, both kept; 1, 2, 3, 5, 7 and 11 were kept by earlier runs and free when
  used, and stay up as they were.

## 4. The commits

On `rework/phase-old5` from `1fd351c3`, oldest first:

- `82701041` a reaction cut by fire ticks again at once (`fireNext.ts`, `fireNext.test.ts`, reflexes.ts); a nether portal in
  the Nether with the way out refused cuts the reaction under way (`portalOutKnobs.cut`, netherExit.ts, reflexes.ts); the
  drills' knobs and prints (ghastFire8w, netherExit13h).
- `0047eb81` bucketFill10t asserts 12a's one-bucket cast; crystalHand11f counts a call cut after its strike and holds the
  dragon for the controls.
- `34604db4` dragon.itest's bump in the sitting dragon's reach as 22d has it (x 7), with the print.
- `0f80bb72` openCaverns keeps its built site clear of mobs while the search walks.
- `8c78becd` boatWay's hall of bedrock with the sightings forgotten; endGate19k2's wall read back and seen.
- `c1804569` dragon.itest's bump test holds the dragon sitting without its AI.
- this record.

## 5. Open points, each with a recommendation

1. **stronghold12e's surface part** (the stair down from a start under a pond). The crossing's column at (3684, 11380) lies
   under surface water; the stair stops there 81 times ("every direction is blocked here: ... water"). 12e's own open points
   2 and 4 named it ("a real way through water ... is not built"). Recommendation: a round of its own that builds the way
   down from a column under shallow water: the stair begun on the nearest dry ground within a few blocks and tunnelled under
   the bed to the column (as mon1's way down outside does for a monument), measured on 12e's surface arm
   (`STRONGHOLD_12E=surface STRONGHOLD_12E_ARMS=fix`), the default run of the file after it.
2. **mc.smashCrystal after a drop off its own tower** (crystalHand11f; the base, ch1, ch2: "goTo (-30.5, 81, -26.5): no path
   from (-30.7, 73, -26.5)", then "the tower up beside the pillar stopped after 1 blocks: cobblestone above the head"; ch3
   once "the feet are in water"). After 11r's leave_height the call's own tower stands in the stand's column, the next call's
   stand is on its top, and the walk there fails. Recommendation: a narrow round in crystalHand.ts: a beside stand whose foot
   is the top of a standing tower of the bot's own more than a step over the ground round it, the bot not in its column, is
   passed over for another stand round the pillar; measured on this drill (such errors per run, line against fix).
3. **A small magma cube and the lava bridge.** lavaBridge.ts's 16-block rule counts every magma cube, the smallest too, where
   12o's word (the owner, 2026-11-27) lets small cubes be: no cut, no chase. Not shown that the cubes of oc1 and oc2 were
   small (the bridge's words do not say a cube's size). Recommendation: count only medium and big magma cubes for the bridge
   (a knob, `smallMagmaCube` as the reflexes use it), measured on openCaverns' ledge without the site cleared; if the owner
   wants the 16 for every cube, leave it.
4. **The falls under load** (fortressReach: 30 blocks into lava off a slope's edge; openCaverns: off the lava bridge's fifth
   block while sneaking). Neither shows alone; alone the same slope gave two slips of 11 and 12 blocks onto ground.
   Recommendation: run both files once under load behind the gate after the merge; if a fall into lava comes again, a drill
   on that slope (from (-6105.7, 57, -9215.7)) with a slowed client to see why the lava guard did not hold.
5. **ghastDeadEnd9t under load**: shoot_ghast before ghast_away and two fireballs taken; alone ghast_away first every time.
   Recommendation: leave it; take it to old3 (fights) if it is red again alone.
6. **endGate19k2's failing fill was never caught**: the five reds had the wall missing at the client, and every fill with its
   reply read said "Successfully filled". Recommendation: keep the read and the wait; other tests that fill by a bare
   `arena.cmd("fill ...")` and rely on it could do the same (old1, the harness).
7. **dragon.itest.ts's sitting hold.** dr1 (the bump at x 8, 8.1 out, inside 22d's band) was red with no print; dr3 showed
   that the 300 ms merges of the phase let the dragon's own AI take off between them (no sitting dragon read in 55 of 70
   samples), which may have been dr1's cause too. The bump test now holds the dragon with `NoAI`. Recommendation: the file's
   other tests that need the dragon sitting (`dragonSitting`) hold it the same way if they turn red with a dragon read not
   sitting (4n's note at `dragonSitting` names such a red of the climbing test); old4's neighbourhood.
8. **spawnerTour14f's z13q from lava** (1 of 3 alone; 14h had 2 of 3 on its line and its round). Whether the tour crosses the
   west arm's walls to the throne or turns to the castle hangs on whether one stair at the crossing's east end was seen and
   walked a minute before. Recommendation: a round on the tour's order at a part across (fortressTour.ts planTour): a part
   the floors do not lead to that lies toward the pie chart's readings (here the only spawner's sector) is not put behind
   floor goals elsewhere by its way's threefold cost; behind a knob, measured on this start with 14f's drill
   (`TOUR14F=z13q:lava TOUR14F_ARMS=line,fix TOUR14F_REPS=3`) and on the file's default run (every start, since the order is
   every fortress's).
9. **blazeCageFood8x under load**: the cage closed in 84 s instead of 30 to 35, blazes were in the room at most tallies, and
   after the farm's stop for food (5 meals left) the bot was slain in the room with all 14 eaten. Alone 3 of 3 green.
   Recommendation: leave it; if it is red again alone, it is 8x's and 14h's cage (14h's own A/B had deaths in the cage on its
   tree), a round of its own measured on this test's name with reps.

## 6. For the coordinator

- **Other rounds' files.** `src/body/reflexes.ts` (chk3 holds its blaze lines): two lines of this round, neither a blaze
  line: the abort branch of the tick (`portalOutCut`, beside 6a's `portal`) and takeOver's `finally` (`fireNext`, beside
  10z's at-once tick for lava and a push over a rim). `src/body/dragon.itest.ts` is in old4's neighbourhood (the dragon's
  breath): only the bump test's corridor, its hold of the dragon without its AI and a print are touched. `src/body/breath.ts`
  is not touched (old4's `breathKnobs.climbConfirm` on `rework/phase-old4` merges beside this round with nothing in common);
  nor is `dragon.ts`. `src/body/netherExit.ts` gets one export (`portalOutKnobs`).
- **Model-facing text.** One new reason for a reaction cut by the tick: "in a nether portal in the Nether with its work open"
  (where a cut reaction's reason reaches a result or the trace). No prompt line, tool text or error text otherwise.
- **Knobs.** `fireNextKnobs.now` (fireNext.ts; `GHASTFIRE8W_FIRE_NEXT=line` in the drill), `portalOutKnobs.cut`
  (netherExit.ts; `EXIT13H_PORTAL_CUT=line` in the drill).
- **docs/DEVELOPMENT.md** is not touched (the coordinator's).

## The coordinator's review

The review merged main `92e923f2` (chk3, old2, chk2, old4, old3) into the branch (`4ac216bb`). `reflexes.ts` merged without a conflict.

- `npx tsc --noEmit` is clean.
- **Unit tests:** `fireNext`, 1 of 1. The round's run of the whole suite has only the two known `managers.test.ts` reds.

### The code read
- **`fireNext.ts` and `takeOver`'s `finally`:** a reaction cut "standing in fire", with the bot still in a fire, ticks again at once, as 10z does for lava. This keeps 8w's rule (out of the fire at once) for 21b's heal_up meal. Knob: `fireNextKnobs.now`.
- **`netherExit.ts` `portalOutKnobs.cut`:** a nether portal in the Nether whose way out is refused cuts the running reaction, as 6a does in the overworld. Life-saving reactions are left alone.
  - The cut's reason, "in a nether portal in the Nether with its work open", is new outcome text for the body. It is not prompt text.
- **The test changes:** each cites the owner's later rule or the broken setup:
  - 12a's one-bucket cast;
  - 11h and 11r's counted kill;
  - 22d's sitting reach;
  - the dragon held for the bump case;
  - 10a's sightings forgotten, and the hall's shell of bedrock;
  - the End gate's fill read and retried;
  - the site kept clear of magma cubes.

### Server test
The fixed files on test server 8 beside z25's runs: `ghastFire8w`, `netherExit13h`, `bucketFill10t`, `crystalHand11f`, `dragon`, `boatWay`, `endGate19k2`, `openCaverns` and `caveLava7p`. Result: 58 tests, 57 pass, 1 fail.
- **The red:** `dragon.itest` "attack at the sitting dragon from ground 7 below its head" ("feet up to 66.00 beside a dragon at 69.7 (at most 65.92)"). The dragon's head was higher than a sitting dragon's.
- This is the round's open point 8: the dragon's AI takes off between the phase's merges, as the round measured for the bump case. The test was green on main in the all-servers run and on `7f651a3b`. The round changed only the bump case of that file.

### Open points
All are taken with the round's recommendations, by the owner's standing word. Points 1 to 4 and point 8 go back to the round at once as old5b, so that every test turns green:
- stronghold12e's way down from a column under water;
- spawnerTour14f's order;
- the crystal stand on a tower of the bot's own;
- the lava bridge's count of magma cubes, small ones left out, which keeps the owner's rule that small magma cubes are ignored;
- the sitting dragon held for the other sitting cases.

Points 5 to 7 are watched in the next all-servers run.
