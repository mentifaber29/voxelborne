// Round 19c on the server (docs/phases/19c.md): z19c-s3's death (the line e8efd24d, server 3, 39.0 min, "slain by Zombie" at
// (-8584, 30, -19186)) set up as it happened, at its own place: the fixture 19c-z19c-s3-cave (read offline from a copy of the
// death world's region file, saved after the death) laid at its own coordinates in the test server's overworld (the same seed:
// the cave round the box is the one the seed makes). The open cave the model's mc.collect fell 16 into (its water at
// (-8594, 35, -19204)), and the two-high side passage south-east of it where the group's flight ended at (-8584.5, 30, -19186.5):
// a junction of passages, no rock beside the feet, the wall two cells west.
// The case `held` is the moment of the defend reflex there at 38.833 min ("zombie 1.5 blocks away"): health 16, food 17, the
// run's kit (an iron chestplate worn, the shield in the off hand, the stone sword at 42 %, an iron and a wooden pickaxe, 161
// cobblestone and the rest of its 29 kinds, 3 cooked rabbit; the hotbar as the run's); a zombie 1.4 off south-west at
// (-8585.5, 30, -19185.5) and a second 1.4 off north-west at (-8585.5, 30, -19187.5) (the run's two at hand, 0.5 to 0.8 off); a
// skeleton in sight 4.7 off at (-8587.5, 32, -19189.5), held there (NoAI: the run's "a skeleton 4.3 blocks away" of the held
// flights kept 4 to 6 off and shot nothing then; it bars the pillar as there); a third zombie 16 off in the cave. Night, vanilla
// perception, easy, spawning off; the reflexes on, no program. On the line the defend stops at 12 and the low-health flight is
// held by the cave lock again and again (no refuge but through the open cave, no pillar for the skeleton, no stand for two
// zombies) while the zombies strike.
// Arms (CAVE19C_ARMS "line,fix", alternating rep by rep): `line` caveFlightKnobs.up and .digIn off, `fix` on (the round's
// defaults). CAVE19C_REPS the reps of each arm (6), CAVE19C_MS each rep's time (40 s), CAVE19C_LOG=on a tick log of the first 10 s
// and the hurts the server named.
// One MEASURE line a rep: died, the lowest health, the blows taken, the way (dug in, walls, held), the bot walled in at the end,
// its health at the end, the reactions with their outcomes and the walls' lines (the dig-in's own among them).
// 19c2 (round 20a, docs/phases/20a.md; the owner's word of 2026-12-04 on 19c's open point 1): the case `group`
// (CAVE19C_CASES=group; the default "held" only) is the moment of the group's flight at 38.683 ("health 14/20, 7 lost in 5 s, 3
// shooters in sight"): the bot in the cave's water at (-8590.3, 31, -19199.3) where the fall left it, food 20, the run's kit,
// health 20 brought to 13.5 at once when the mobs are there (the run's 6.5 lost in 1.3 s); the two zombies of the observation at 38.674 at (-8589.2, 32, -19199.3) (1.5 off) and (-8589.9, 31, -19197.4), the
// three skeletons west in the cave at (-8597.2, 31, -19199.9), (-8599.8, 31, -19200) and (-8602, 31, -19199.6), live (they shot
// the bot there). Its arms: `line` caveFlightKnobs.groupUp off, `fix` on (19c's `up` and `digIn` on in both, the line's main).
// The MEASURE line adds the group's flights' ends (where each ended, its y against the start's).
// 19c3 (docs/phases/19c3.md; the owner's word of 2026-12-05 on his question 86: 19c2 measured again with armed skeletons, 20a3 in):
// the case `group` has two onsets (CAVE19C_ONSETS, "g3"): `g3` the run's as above (20a's g3, on the final reading its g4), `g2`
// 20a's first (health 13.5 before the mobs come, no hurt after: the defend first, the flight after it). The skeletons hold their
// bows (bows2: summonArmed gives the hand and reads it back from the server; the MEASURE's `bows` the skeletons the client sees
// holding one). 20a3's knobs (caveFlightKnobs.groupAway, .shooterDig, .shooterDigSight, .shooterDigMoves) as the module has them
// (on), named in the MEASURE line; with groupUp off the upward pick and 20a3's away rule inside it are both off (reflexes.ts
// fleeGroup: the shooters are read only for the upward pick). The group's MEASURE line adds: the arrows shot (an arrow entity seen
// to spawn within 40), the hurts by arrow and by blow (the server's damage_event: an arrow's direct source is not its cause), each
// group flight's picks (the refuge, `upFrom` and whether the upward pick found one, the cells kept away from the shooters, PAST:
// past a skeleton or nearer to one than the bot then, by more than PAST_MARGIN, as caveShooters20a3.itest.ts reads it), the legs
// that went past a skeleton (the bot along the line from the leg's start to a skeleton, as it stood at the pick, farther than it
// by more than PAST_MARGIN), the nearest the bot came to a skeleton in a group flight, the dig-in on the way (the first "dig in
// at" line's time, a nook or not), the dead ends the flight read (`flight_dead_end`), and where the bot died (in the side
// passage, the dead end south of the water, or not).
// 19c4 (docs/phases/19c4.md; the owner's word of 2026-12-05 on his questions 180 and 181): the case `group`'s start laid dry
// (CAVE19C_START, "dry": one cell south of 19c3's, out of the cave's water, (-8590.3, 31, -19198.5), the mobs where they were;
// "water" 19c3's start): three of 19c3's line reps died in the water before any group flight. The arms `walls` and `flight` (with
// `groupUp` on, main's): `walls` main (8v's walls at the low cut, shooterFight.ts shooterKnobs.lowWalls on; 20a3's watch's walls
// where it stands, caveFlight.ts caveFlightKnobs.stillWalls on), `flight` both off (the flight on at the low cut, 8v2's arm; the
// watch's dig-in the nook only, else the flight on). The MEASURE line adds: `start` (dry or water, as read at the start), `walls`
// (each walls episode, bunker's plan line: its kind, low the low cut's, still the watch's, nook, end 20a4's far end, dig 20a3's
// first dig-in, flee 19c's held flight; its health, plan, the zombies within 16 at its start and those within 3, when its four
// sides stood and the roof too, the arrows and blows until the sides stood and in it, its end, a death in it), `low` (8v2's low
// moment: health 6 or under, a skeleton sees the bot, no zombie within 10), `lowCuts` (8v's cut of the flight, "critical health:
// the walls first", and the reaction that came next), `lowFlights` (the flights in the low walls' place), `stills` (each time
// the watch fired: what it came to, the arrows and blows till the flight's end).
// 19c4: on main (20a4's far-end nook in) neither 8v's low cut nor the watch's walls came at the dry start in 32 reps; the case `low`
// (CAVE19C_CASES=low) is where 19c3's line reps met 8v's low cut in the open cave (7 of its 12: x -8598 to -8617, y 32, after the
// flight west past the skeletons; 20a4's measure's line reps 1 and 2 at (-8598.7, 32, -19193.5)): the bot there on the open floor
// at (-8598.5, 32, -19193.5), facing the three skeletons 6 to 7 off north (their places as in `group`, with bows), the group's kit,
// health 8 (food 19, no saturation), and the two zombies 11 off east on the cave's floor at (-8587.5, 32, -19195.5) and
// (-8587.5, 32, -19191.5), beyond 8v's OTHERS_NEAR (10), coming on: 8v's flight from the skeletons at once (the run's health for
// three in part armour 13.5), their arrows down to the low cut, the zombies on their way (as 8v2's `skel`, with melee).
// `loww`: the same with the two zombies 11 off west behind the bot, at (-8608.5, 32, -19197.5) and (-8608.5, 32, -19193.5) (in `low`
// the flight's only way away from the skeletons, east, ran into them): they follow the flight and come up while the walls go up.
// `still`: `low` at health 13.5 (the run's at the group's flight; 8v's run at 13.5 for three skeletons in part armour starts the
// flight from them at once, the zombies beyond 10): the zombies meet the flight on its first leg east, the dig-in's no in the
// skeletons' sight, and 20a3's watch ("the flight on got nowhere", struck at hand) comes with the bot alive to meet it (in `low` 2 of
// its 16 reps reached the watch; 3 died on that leg first, at 8).
// Round 20a5 (docs/phases/20a5.md; the owner's 162: 20a4's step to the nook's middle in the other callers of 19c's dig-in): the
// arms `main` (main's: every knob as the module has it, caveFlightKnobs.nookMiddleAll off: 20a5's line) and `middle` (the same
// with it on: 20a5's fix); every other arm has it on (the module's default). NOOK20A5_DEADEND=off: 20a's dead end read
// (flightWay.ts flightWayKnobs.deadEnd) off in those two arms, a drill of the dig-ins it comes before (on main's code `held`'s
// low-health flight reads the side passage as a dead end and walls where it stands, "cannot close" with a zombie in two cells,
// 20a3's open point 11; 19c's held flight with its nook comes only without it); on by default. The MEASURE's `nooks` (testing/nooks20a5.ts): each
// nook the bot got into, its caller, how far off its middle the bot stood at the step in and at the walls' plan, the sneak, the
// walls' end, the mouth left open, the hurts in it.
// 20a5's case `nook` (CAVE19C_CASES=nook): the held case's place, kit and mobs (health 16, the two zombies at hand, the skeleton
// held, the third zombie in the cave), and at once the dig-in as one of its five callers that pass no `onIfNot` starts it (its
// reaction and the head of its words; reflexes.ts digIntoWall run by the reflexes' own takeOver, as cutFlee9u.itest.ts starts a
// flight), the callers in turn rep by rep (NOOK_CALLERS20A5: 19c's held flight, the group read's, the plain flee's, 20a's after
// a flight, 20a's after the cut). The reflexes run beside it. The drill of the step itself where no case reaches the callers'
// nooks: the flights before it read 20a's dead end or find no rock (docs/phases/20a5.md).
// caveFlightKnobs.mouthAgain (the mouth fought again after the sneak) as the module has it in every arm (CAVE20A5_MOUTH=off: the
// fix's first form); the MEASURE line names it.
// Round 22e3 (docs/phases/22e3.md; 22e2's open questions 12 and 6, taken by the owner's standing word): the held case's plain
// flight read 20a's dead end 6 behind only where the defends left the bot off its cell's middle (22e2's reading; this round's:
// the read is the zombies' places, not the bot's spot: a zombie in the junction's south cell, the one way into the passage, cuts
// it off). The arms `e3line` and `e3fix` are `main` (every knob as main has it) with 22e3's knob off and on (bunkerMiddle.ts
// bunkerMiddleKnobs.on, BUNKER22E3: the sneak to the middle where bunker's walk left the box over its cell's edge). The lines add,
// at each flight's start and at each dead end read or held: the bot's spot to the hundredth, how far off its cell's middle, the
// walking shooter that sees its eyes (climbRule.ts shooterSeeing) and the zombies within 4 (dx, dz from the bot); the MEASURE's
// `deadEndRead` (a flight_dead_end in the rep), `held` (each flight_dead_end_held: its far end, clear, sides to fill, the shooter).
// Round 22e5 (docs/phases/22e5.md; 22e3's open point 1): where the zombie holds the way to the passage, 19c's dig-in followed and
// its one nook lay two steps west, the walk to its mouth past the zombies. The arms `e5line` and `e5fix` are `main` (every knob as
// main has it, 22e3's on) with 22e5's knob off and on (caveFlight.ts caveFlightKnobs.digInAway, DIGIN22E5: the walk to the
// nook's mouth never toward a known hostile). The MEASURE adds `digInAway` and `toward` (the dig-in's lines of a nook not taken
// for its way); the way "refused" and what followed (walls, stand). The 20a5 `nook` case's caller `held` passes the knob as
// 19c's held flight does (the other callers as before). The arm `e5fight` is `e5fix` with 22e5's second part on
// (caveFlightKnobs.awayFight, DIGIN22E5_FIGHT: that nook not taken and the walls there held on two sides, 22e's shielded fight at
// hand first); `e5fix` has it off (the first form), `e5line` both off. The MEASURE adds `awayFight`.
// Round 22e7 (docs/phases/22e7.md; 22e5's open point 7): in `group` where the first defend is cut at the bar with both zombies at
// hand, the group's flight's no-way end began the walls with the zombies in two of their cells. The arms `g7line` and `g7fix` are
// `main` (every knob as main has it) with 22e7's knob off and on (caveFlight.ts caveFlightKnobs.groupHeld, GROUPHELD22E7: at the
// away rule's no-way end, a cell of the walls held by a mob and no side open, the shielded fight at hand first). The MEASURE adds `groupHeld`
// and `heldFights` (the no-way end's lines of that fight); and, for 22e5's open point 5 (a defend begun below the flight's bar),
// `defends`: each defend's start with the health, the known hostiles within 8 and 16 (mobKnown.ts) and 22e's fight-on read then
// (fightOn.ts fightOnNow: whether the bar gave way to the fight's need).
// Round 22e8 (docs/phases/22e8.md; 22e7's open point 2 and its review's gap): the arms `g8line` and `g8fix` are `main` (every knob
// as main has it, 22e7's on) with 22e8's two knobs off and on (caveFlight.ts caveFlightKnobs.nearFight, NEARFIGHT22E8: at the no-way
// end, none held but a plain striker within WALLS_BEYOND where the walls close, the fight first too; .fightAgain,
// NEARFIGHT22E8_AGAIN: after the fights with none at hand, the walls' plan and the strikers read again for NOWAY_AGAIN_MS, one back
// at hand fought again). Each `walls` line ends with the zombies within 6 of the bot then (`| zombies 1.2 3.4`, the
// nearest first; a dying one too); `heldFights` takes the new notes; the MEASURE adds `nearFight` and `fightAgain`.
// Round 22e10 (docs/phases/22e10.md; 22e8's open point 3): the held shape's deaths after its fights came in the walls at critical
// health (2.5 to 6) under the arrows, a skeleton in a cell of their plan ("... south a skeleton in it"). The case `skelcell`
// (CAVE19C_CASES=skelcell) is a forced onset of those walls on the recorded place: the bot at the death's health where its walls
// were planned, a skeleton (armed, its AI on) in the cell its trace names, the other two skeletons and the zombie where the trace
// had them (SKEL22E10_ONSETS, "a2,b14,c9,r3", one a rep in turn: 22e8's grpA rep 2, grpB rep 14, grpC rep 9 and its review's rep 3;
// see SKEL_ONSETS22E10); the reflexes started with the mobs there. The arms `s10line` and `s10fix` are main's knobs with 22e10's
// off and on. With CAVE19C_LOG=on each walls episode adds its blocks placed (placed.ts), the hits struck (bot.attack), the clicks
// (bot.placeBlock) and refusals, the shield's share of the samples, and each cell a mob held at the plan: whether a block stood in
// it at the walls' end (`cleared`); the lines a 100 ms sample in the walls (WT: health, the spot and its offset from the walls'
// cell, the hand, the shield up, the controls, the mobs within 4).
// Round 22e11 (docs/phases/22e11.md; 22e10's open point 1): the arms `s11line` and `s11fix` are main's knobs with 22e11's off and on
// (streamWalls.ts streamWallsKnobs.on: in flowing water over a floor, bunker's start takes no walk to the middle and no sneak, lets
// a body at the downstream edge go on into the next cell first, and places the downstream side's feet cell first, with no wait for a
// shot to pass; a body the current carries into the cell beside has the walls planned anew round that cell). Its forced onset is
// `skelcell`'s c9 and b14 (they begin in the cave's stream); the walls' notes say the start ("in flowing water: ...") and the
// follow ("carried by the current out of ...").
//   CAVE19C_CASES=skelcell SKEL22E10_ONSETS=c9,b14 CAVE19C_ARMS=s11line,s11fix CAVE19C_REPS=16 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
// Round 22e12 (docs/phases/22e12.md; 22e11's open point 1): the arms `s12line` and `s12fix` are main's knobs with 22e12's part 1
// off and on (walls.ts shotWaitKnobs.drawers: at critical health, 8v's wallsAt, with two or more walking shooters with a bow in
// sight within 8, bunker's clicks go without letShotPass's wait for a shot). Each walls episode adds `mobIn`, the mobs come into a
// side cell of the walls' cell after its plan (one already in a side cell at the plan is not counted; each later step in is), the
// first's time, and `unwaited`, the clicks without the wait as bunker's end note says; the WT samples add `dr<n>`, the skeletons
// drawing within 16.
//   CAVE19C_CASES=skelcell SKEL22E10_ONSETS=c9,r3 CAVE19C_ARMS=s12line,s12fix CAVE19C_REPS=16 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
//   CAVE19C_CASES=group CAVE19C_ARMS=s12line,s12fix CAVE19C_REPS=12 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
//   CAVE19C_CASES=group CAVE19C_ARMS=s11line,s11fix CAVE19C_REPS=12 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
//   CAVE19C_CASES=skelcell CAVE19C_ARMS=s10line,s10fix CAVE19C_REPS=8 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
//   CAVE19C_CASES=group CAVE19C_ARMS=g8line,g8fix CAVE19C_REPS=16 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
//   CAVE19C_CASES=group CAVE19C_ARMS=g7line,g7fix CAVE19C_REPS=8 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
//   CAVE19C_ARMS=e5line,e5fix CAVE19C_REPS=10 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
//   CAVE19C_ARMS=e5fix,e5fight CAVE19C_REPS=10 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
//   CAVE19C_ARMS=e3line,e3fix CAVE19C_REPS=10 CAVE19C_LOG=on npm run test:file -- --keep src/body/caveDigIn19c.itest.ts
//   MC_SERVER=6 CAVE19C_ARMS=main,middle npx tsx tools/coordinator/lockrun.ts 6 "20a5 nooks" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveDigIn19c.itest.ts
//   MC_SERVER=10 npx tsx tools/coordinator/lockrun.ts 10 "19c dig in" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/caveDigIn19c.itest.ts
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { caveFlightKnobs } from "./caveFlight";
import { flightWayKnobs } from "./flightWay";
import { fightOnNow } from "./fightOn";
import { knownHostiles } from "./mobKnown";
import { forgetCaution } from "./caution";
import { shooterSeeing } from "./climbRule";
import { bunkerMiddleKnobs } from "./bunkerMiddle";
import { forgetCave, forgetCaveCues } from "./caves";
import { shooterCellKnobs } from "./heldCell";
import { streamWallsKnobs } from "./streamWalls";
import { shotWaitKnobs } from "./walls";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { shooterKnobs } from "./shooterFight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { watchNooks, type NookWatch } from "./testing/nooks20a5";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";
import { recentHits } from "./threats";

const ARMS = (process.env.CAVE19C_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = (process.env.CAVE19C_CASES ?? "held").split(",").map((s) => s.trim()).filter(Boolean);
/** 19c3: the onsets of the case `group` (`g3` the run's, `g2` 20a's first; see the header). */
const ONSETS = (process.env.CAVE19C_ONSETS ?? "g3").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.CAVE19C_REPS ?? 6);
const CASE_MS = Number(process.env.CAVE19C_MS ?? 40000);
/** A tick log (every 4 ticks: the feet, on the ground, the held item, a dig under way) of the first 10 s into each MEASURE line. */
const LOG = (process.env.CAVE19C_LOG ?? "off") === "on";
const TAG = "cave19c";
/** 20a5: 20a's dead end read in the arms `main` and `middle` (off: a drill of the dig-ins it comes before). */
const DEADEND20A5 = (process.env.NOOK20A5_DEADEND ?? "on").trim() !== "off";
const DEADEND0 = flightWayKnobs.deadEnd;
/** 22e3: the arms of main's knobs with 22e3's off (`e3line`) and on (`e3fix`); the knob's default for the others. */
const E3_ARMS: ReadonlySet<string> = new Set(["e3line", "e3fix"]);
const BUNKER22E3_0 = bunkerMiddleKnobs.on;
/** 22e5: the arms of main's knobs with 22e5's off (`e5line`) and on (`e5fix`); the knob's default for the others. */
const E5_ARMS: ReadonlySet<string> = new Set(["e5line", "e5fix", "e5fight"]);
const DIGIN22E5_0 = caveFlightKnobs.digInAway;
const FIGHT22E5_0 = caveFlightKnobs.awayFight;
/** 22e7: the arms of main's knobs with 22e7's off (`g7line`) and on (`g7fix`); the knob's default for the others. */
const E7_ARMS: ReadonlySet<string> = new Set(["g7line", "g7fix"]);
const GROUPHELD22E7_0 = caveFlightKnobs.groupHeld;
/** 22e8: the arms of main's knobs with 22e8's two off (`g8line`) and on (`g8fix`); the knobs' defaults for the others. */
const E8_ARMS: ReadonlySet<string> = new Set(["g8line", "g8fix"]);
const NEARFIGHT22E8_0 = caveFlightKnobs.nearFight;
const AGAIN22E8_0 = caveFlightKnobs.fightAgain;
const SWORD22E10_0 = shooterCellKnobs.sword;
const KEEP22E10_0 = shooterCellKnobs.keepWalls;
/** 22e10: the arms of main's knobs with 22e10's off (`s10line`) and on (`s10fix`); the knobs' defaults for the others. */
const E10_ARMS: ReadonlySet<string> = new Set(["s10line", "s10fix"]);
/** 22e11: the arms of main's knobs with 22e11's off (`s11line`) and on (`s11fix`); the knob's default for the others. */
const E11_ARMS: ReadonlySet<string> = new Set(["s11line", "s11fix"]);
const STREAM22E11_0 = streamWallsKnobs.on;
/** 22e12: the arms of main's knobs with 22e12's part 1 off (`s12line`) and on (`s12fix`); the knob's default for the others. */
const E12_ARMS: ReadonlySet<string> = new Set(["s12line", "s12fix"]);
const SHOTWAIT22E12_0 = shotWaitKnobs.drawers;
type P3 = { x: number; y: number; z: number };
/**
 * 22e10: the forced onsets of the four deaths' walls (docs/phases/22e10.md, section 1), from their traces (22e8's logs): the bot
 * where its last walls were planned and its health then, facing the skeleton at hand (`yaw`); `held` the skeleton in the cell its
 * plan named; `others` the other two skeletons, `zombie` the zombie left (null: none within 16).
 * - a2 (grpA line rep 2, 12.09 s): "5 to place, 1 held, can close; east 1 to place, west 2 to place, south a skeleton in it,
 *   north 2 to place" at (-8590, 31, -19196), health 2.5; the skeleton 0.1 east, 1 south (in a pocket: the cell beyond it is rock);
 *   the others 5.4 west and 3.8 north; the zombie 3.4 north.
 * - b14 (grpB line rep 14, 9.05 s): the break-off begun at (-8590.3, 31, -19199.3) at 2.5; its plan named the south cell; the
 *   skeletons as its first walls sample had them (13.3 s), one at hand south, one in the water north-west, one up the side passage
 *   east; the zombie 8 off west.
 * - c9 (grpC rep 9, 11.95 s): "4 to place, 1 held, can close; ... south a skeleton in it" at (-8591, 31, -19201), in the cave's
 *   shallow water, health 4.1 (the break-off's; 1.7 at the plan after an arrow); the skeleton in the water cell south; the others
 *   5 and 7 off south-west; the zombie 6 off.
 * - r3 (the review's rep 3, 12.28 s and 15.65 s): "6 to place, 1 held, can close; east a skeleton in it" at (-8592, 31, -19198),
 *   health 5.9; the skeleton 0.5 east (half in the bot's own cell); the others 3.1 and 8.4 off west; the zombie 5 off west.
 */
const SKEL_ONSETS22E10: Record<string, { bot: P3; yaw: number; health: number; held: P3; others: P3[]; zombie: P3 | null }> = {
  a2: { bot: { x: -8589.4, y: 31, z: -19195.3 }, yaw: 0, health: 2.5, held: { x: -8589.3, y: 31, z: -19194.3 }, others: [{ x: -8594.7, y: 31, z: -19194.3 }, { x: -8590.3, y: 31, z: -19199.0 }], zombie: { x: -8589.7, y: 31, z: -19198.7 } },
  b14: { bot: { x: -8590.3, y: 31, z: -19199.3 }, yaw: 0, health: 2.5, held: { x: -8590.9, y: 31, z: -19198.1 }, others: [{ x: -8591.1, y: 31, z: -19200.6 }, { x: -8586.3, y: 32, z: -19200.7 }], zombie: { x: -8597.5, y: 31, z: -19195.5 } },
  c9: { bot: { x: -8590.4, y: 31, z: -19200.4 }, yaw: 0, health: 4.1, held: { x: -8590.3, y: 31, z: -19199.4 }, others: [{ x: -8592.5, y: 31, z: -19195.0 }, { x: -8593.1, y: 31, z: -19193.3 }], zombie: { x: -8595.5, y: 31, z: -19197.5 } },
  r3: { bot: { x: -8591.5, y: 31, z: -19197.5 }, yaw: -90, health: 5.9, held: { x: -8591.0, y: 31, z: -19197.6 }, others: [{ x: -8593.5, y: 31, z: -19194.8 }, { x: -8599.7, y: 31, z: -19195.3 }], zombie: { x: -8595.8, y: 31, z: -19194.6 } }
};
const SKEL_ONSET_LIST22E10 = (process.env.SKEL22E10_ONSETS ?? "a2,b14,c9,r3").split(",").map((s) => s.trim()).filter((s) => s in SKEL_ONSETS22E10);

const SITE = readSite("19c-z19c-s3-cave");
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;

/** Where the group's flight ended and the defend began (the run's state at 38.83). */
const START = { x: -8584.5, y: 30, z: -19186.5 };
/** Facing north-west, back to the cave it came from. */
const START_YAW = 135;
const START_HELD = START;
const HELD_YAW = START_YAW;
const ZOMBIE_AT = { x: -8585.5, y: 30, z: -19185.5 };
const ZOMBIE2_AT = { x: -8585.5, y: 30, z: -19187.5 };
const SKELETON_AT = { x: -8587.5, y: 32, z: -19189.5 };
const ZOMBIE3_AT = { x: -8596.5, y: 31, z: -19196.5 };
/**
 * 20a5: the `nook` case's callers of 19c's dig-in that pass no `onIfNot` (reflexes.ts digIntoWall), one a rep in turn: the
 * reaction it runs in and the head of its words as the caller gives them (none: 19c's held flight's own, "no way out of the cave
 * but through it and hurt N times in 15 s").
 */
const NOOK_CALLERS20A5: ReadonlyArray<{ caller: string; reaction: string; head?: string }> = [
  { caller: "held", reaction: "flee" },
  { caller: "group", reaction: "flee_group", head: "hit 3 times on the group's flight, a mob that strikes at hand, below ground" },
  { caller: "flee", reaction: "flee", head: "hit 3 times on the way with a mob that strikes at hand, below ground" },
  { caller: "after", reaction: "flee", head: "the flight got 0.4 blocks with a mob that strikes still near, below ground" },
  { caller: "cut", reaction: "break_off", head: "the flight after the cut got nowhere, below ground" }
];
/** 20a5: the reflexes' own start of a reaction and 19c's dig-in (private; reached as cutFlee9u.itest.ts reaches takeOver). */
type DigIn20a5 = {
  takeOver(name: string, why: string, ms: number, react: (ctx: unknown) => Promise<string>): Promise<void>;
  digIntoWall(ctx: unknown, hits: number, headWords?: string, nookOnlyInSight?: boolean, onIfNot?: boolean, wallsHere?: boolean, flightOn?: boolean, awayWalk?: boolean): Promise<string>;
};
/** 19c2: the group's flight at 38.683, where it began (the cave's water under the fall), facing north-east. */
const GROUP_AT = { x: -8590.3, y: 31, z: -19199.3 };
/** 19c4 (the owner's word on his question 181): the start laid dry, one cell south out of the water (offline from the fixture: the cell
 * (-8591, 31, -19199) air over rock, the water's cells west and north of it), the mobs where they were. CAVE19C_START=water: 19c3's. */
const GROUP_AT_DRY = { x: -8590.3, y: 31, z: -19198.5 };
const START_KIND = (process.env.CAVE19C_START ?? "dry").trim().toLowerCase();
/** 19c4: the case `low` (see the header): the open cave west where 19c3's low cuts came, facing the skeletons north; the zombies 11 off east. */
const LOW_AT = { x: -8598.5, y: 32, z: -19193.5 };
const LOW_YAW = 180;
const LOW_ZOMBIES = [
  { x: -8587.5, y: 32, z: -19195.5 },
  { x: -8587.5, y: 32, z: -19191.5 }
];
/** 19c4: the case `loww`: the zombies 11 off west, behind the bot (offline: the cave's floor at y 32 there, rock at y 31). */
const LOWW_ZOMBIES = [
  { x: -8608.5, y: 32, z: -19197.5 },
  { x: -8608.5, y: 32, z: -19193.5 }
];
const GROUP_YAW = -150;
const GROUP_ZOMBIES = [
  { x: -8589.2, y: 32, z: -19199.3 },
  { x: -8589.9, y: 31, z: -19197.4 }
];
const GROUP_SKELETONS = [
  { x: -8597.2, y: 31, z: -19199.9 },
  { x: -8599.8, y: 31, z: -19200 },
  { x: -8602, y: 31, z: -19199.6 }
];
/** 19c3: the walking shooters the MEASURE reads (caveShooters20a3.itest.ts's). */
const SHOOTERS = new Set(["skeleton", "stray", "bogged"]);
/** 19c3: a pick or a leg past a skeleton or nearer to one by more than this (blocks; caveShooters20a3.itest.ts's). */
const PAST_MARGIN = 0.5;

/** 19c3: `p` farther along the line from `here` to a shooter than the shooter by more than `margin` (witchWays.ts pastWitch's test). */
function pastBy(here: { x: number; z: number }, p: { x: number; z: number }, shooters: ReadonlyArray<{ x: number; z: number }>, margin: number): boolean {
  return shooters.some((s) => {
    const d = Math.hypot(s.x - here.x, s.z - here.z);
    if (d < 0.5) return false;
    const along = ((p.x - here.x) * (s.x - here.x) + (p.z - here.z) * (s.z - here.z)) / d;
    return along > d + margin;
  });
}

/** 19c3: in the side passage south-east of the water, the dead end the run died in (offline from the fixture: x -8588 to -8582, y 30 to 31, z -19195 to -19181). */
function inSidePassage(p: { x: number; y: number; z: number }): boolean {
  return p.x > -8589 && p.x < -8580 && p.z > -19195.5 && p.z < -19179 && p.y < 31.9;
}

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;
/** 19c4: the group's start as read at its rep's start: dry (on the ground, out of the water) or water. */
let groupStart = "";

function applyArm(arm: string, kind = "held"): void {
  const on = arm !== "line";
  // 19c2's case: the line is main's (19c's knobs on), the arm only the group's flight upward.
  caveFlightKnobs.up = kind === "group" || on;
  caveFlightKnobs.digIn = kind === "group" || on;
  caveFlightKnobs.groupUp = on;
  // 19c4: `flight` the flight on in the walls' place (8v's low cut, 20a3's watch's walls where it stands); the other arms main's.
  shooterKnobs.lowWalls = arm !== "flight";
  caveFlightKnobs.stillWalls = arm !== "flight";
  // 20a5: the step to the nook's middle in every caller's nook (`main` off: 20a4's, the flight from shooters' only).
  caveFlightKnobs.nookMiddleAll = arm !== "main" && !E3_ARMS.has(arm) && !E5_ARMS.has(arm) && !E7_ARMS.has(arm) && !E8_ARMS.has(arm);
  flightWayKnobs.deadEnd = (arm === "main" || arm === "middle") && !DEADEND20A5 ? false : DEADEND0;
  // 22e3: `e3line` and `e3fix` main's knobs (as `main`) with 22e3's off and on; every other arm the module's default.
  bunkerMiddleKnobs.on = E3_ARMS.has(arm) ? arm === "e3fix" : BUNKER22E3_0;
  // 22e5: `e5line` and `e5fix` main's knobs (as `main`, 22e3's on) with 22e5's off and on; every other arm the module's default.
  caveFlightKnobs.digInAway = E5_ARMS.has(arm) ? arm !== "e5line" : DIGIN22E5_0;
  caveFlightKnobs.awayFight = E5_ARMS.has(arm) ? arm === "e5fight" : FIGHT22E5_0;
  // 22e7: `g7line` and `g7fix` main's knobs with 22e7's off and on; every other arm the module's default.
  caveFlightKnobs.groupHeld = E7_ARMS.has(arm) ? arm === "g7fix" : GROUPHELD22E7_0;
  // 22e8: `g8line` and `g8fix` main's knobs (22e7's on) with 22e8's two off and on; every other arm the modules' defaults.
  caveFlightKnobs.nearFight = E8_ARMS.has(arm) ? arm === "g8fix" : NEARFIGHT22E8_0;
  caveFlightKnobs.fightAgain = E8_ARMS.has(arm) ? arm === "g8fix" : AGAIN22E8_0;
  // 22e10: `s10line` and `s10fix` main's knobs with 22e10's two off and on (heldCell.ts shooterCellKnobs); the others the default.
  shooterCellKnobs.sword = E10_ARMS.has(arm) ? arm === "s10fix" : SWORD22E10_0;
  shooterCellKnobs.keepWalls = E10_ARMS.has(arm) ? arm === "s10fix" : KEEP22E10_0;
  // 22e11: `s11line` and `s11fix` main's knobs with 22e11's off and on (streamWalls.ts streamWallsKnobs); the others the default.
  streamWallsKnobs.on = E11_ARMS.has(arm) ? arm === "s11fix" : STREAM22E11_0;
  // 22e12: `s12line` and `s12fix` main's knobs with 22e12's part 1 off and on (walls.ts shotWaitKnobs); the others the default.
  shotWaitKnobs.drawers = E12_ARMS.has(arm) ? arm === "s12fix" : SHOTWAIT22E12_0;
}

before(async () => {
  arena = await openArena("CaveBot19c");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`CAVE19C difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  applyArm("fix");
  caveFlightKnobs.digInAway = DIGIN22E5_0;
  caveFlightKnobs.awayFight = FIGHT22E5_0;
  caveFlightKnobs.groupHeld = GROUPHELD22E7_0;
  caveFlightKnobs.nearFight = NEARFIGHT22E8_0;
  caveFlightKnobs.fightAgain = AGAIN22E8_0;
  shooterCellKnobs.sword = SWORD22E10_0;
  shooterCellKnobs.keepWalls = KEEP22E10_0;
  streamWallsKnobs.on = STREAM22E11_0;
  shotWaitKnobs.drawers = SHOTWAIT22E12_0;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set 1000").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as the death left it: laid once whole, then put back cell by cell; no mob or item in it. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  // 17e2's: no death by the drop onto the box (a respawn leaves the server's held slot at 0, mineflayer's where it was).
  await arena.cmd("effect give {bot} minecraft:resistance 120 255 true");
  await ow(`tp {bot} ${START.x} ${K.y1 + 30} ${START.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** The run's kit at 38.83 (its inventory at the death, the hotbar in the run's order), health `health`, food `food`. */
async function atStart(health: number, food: number, START = START_HELD, START_YAW = HELD_YAW): Promise<void> {
  const bot = arena.bot;
  // 19c2: the group's start is in the water (not on the ground there).
  const settled = (): boolean => bot.entity.onGround || !!(bot.entity as unknown as { isInWater?: boolean }).isInWater;
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} ${START_YAW} 0`);
  await eventually(() => settled() && Math.abs(bot.entity.position.x - START.x) < 0.1 && Math.abs(bot.entity.position.z - START.z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  // The hotbar as the run's: cobblestone 33, dirt 8, the stone sword (42 %), a feather, the furnace, the smoker, cobblestone
  // 64 and 64, the wooden pickaxe (46 %).
  await h.give("cobblestone", 33);
  await h.give("dirt", 8);
  await arena.cmd(`give {bot} ${worn("stone_sword", 55, 131)}`);
  await h.give("feather", 1);
  await h.give("furnace", 1);
  await h.give("smoker", 1);
  await h.give("cobblestone", 64);
  await h.give("cobblestone", 64);
  await arena.cmd(`give {bot} ${worn("wooden_pickaxe", 27, 59)}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "wooden_pickaxe"), "the hotbar", 8000);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 200, 250)}`);
  const rest: Array<[string, number]> = [
    ["spruce_log", 13], ["spruce_planks", 4], ["spruce_door", 3], ["stick", 3], ["andesite", 33], ["spruce_sapling", 2], ["gravel", 1], ["sand", 26],
    ["diorite", 50], ["rabbit_foot", 2], ["rabbit_hide", 7], ["raw_copper", 13], ["sandstone", 9], ["chicken", 1], ["granite", 18], ["crafting_table", 2],
    ["cooked_rabbit", 3], ["rotten_flesh", 2], ["coal", 20]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 226, 240)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 333, 336)}`);
  await eventually(() => !!bot.inventory.slots[6] && bot.inventory.slots[6]!.name === "iron_chestplate" && bot.inventory.slots[45]?.name === "shield", "the chestplate and the shield", 8000);
  // Holding the sword (the run's slot 2 in the defend).
  if (bot.quickBarSlot === 2) bot.setQuickBarSlot(1);
  bot.setQuickBarSlot(2);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} ${START_YAW} 0`);
  await eventually(() => settled() && Math.abs(bot.entity.position.x - START.x) < 0.1, "back at the start", 5000);
  await sleep(300);
}

async function summon(kind: string, p: { x: number; y: number; z: number }, nbt = ""): Promise<void> {
  // bows1 (docs/phases/bows1.md): a skeleton with its bow (a /summon with NBT gives none: it struck at hand before).
  const out = await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]${nbt ? `,${nbt}` : ""}}`)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

interface Watch {
  t0: number;
  lines: string[];
  ticks: string[];
  minHealth: number;
  hits: number;
  died: boolean;
  /** 19c2: where each group's flight ended (alive). */
  groupEnds: string[];
  /** 19c3: arrows seen to spawn within 40 of the bot (shot: only the skeletons shoot here). */
  shot: number;
  /** 19c3: the hurts by arrow, by a blow at hand, and by neither (the drill's own damage). */
  arrows: number;
  melee: number;
  other: number;
  /** 19c3: each group flight's picks, those past a skeleton or nearer to one, the legs that went past one. */
  picks: string[];
  pastPicks: number;
  legsPast: number;
  /** 19c3: the nearest the bot came to a skeleton while a group flight ran. */
  nearestShooter: number;
  /** 19c3: the first dig-in line's time (s), and whether it got into a nook. */
  digAt: number | null;
  nook: boolean;
  /** 19c3: the dead ends the flights read (flight_dead_end: its far end). */
  deadEnds: string[];
  /** 19c3: where the bot died (its position when the health read 0). */
  diedAt: { x: number; y: number; z: number } | null;
  /** 19c3: the skeletons the client saw holding a bow in the rep's first seconds. */
  bows: number;
  /** 19c4: the walls episodes, 8v2's low moment, 8v's cuts of the flight for the walls, the flights in their place, the watch's firings. */
  walls: WallsEp[];
  low: { at: number; running: string; health: number; arrows: number; blows: number; lowest: number } | null;
  lowCuts: Array<{ at: number; health: number; next: string }>;
  lowFlights: Array<{ at: number; health: number; arrows: number; blows: number; endAt: number | null; end: string; died: boolean }>;
  stills: Array<{ at: number; health: number; what: string; arrows: number; blows: number; endAt: number | null; died: boolean }>;
  /** 20a5: the nooks the bot got into (testing/nooks20a5.ts). */
  nooks: NookWatch;
  /** 22e3: the dead ends held (flight_dead_end_held: its far end, clear, sides to fill, the shooter in sight). */
  held: string[];
  /** 22e7: each defend's start (the health, the known hostiles within 8 and 16, 22e's fight-on read). */
  defends: string[];
  stop(): void;
}

/** 19c4: one walls episode (bunker's plan line), see the header. */
interface WallsEp {
  kind: string;
  reaction: string;
  at: number;
  health: number;
  plan: string;
  toFill: number | null;
  held: number | null;
  zombies: number[];
  atHand: number;
  sidesAt: number | null;
  shutAt: number | null;
  arrows: number;
  blows: number;
  arrowsIn: number;
  blowsIn: number;
  endAt: number | null;
  end: string;
  died: boolean;
  /** 22e10: the walls' cell, the blocks placed, the hits struck, the clicks and refusals, the shield's samples, the held cells. */
  cell?: P3 | null;
  placed?: number;
  struck?: number;
  clicks?: number;
  refused?: number;
  shieldUp?: number;
  samples?: number;
  heldCells?: Array<{ side: string; mob: string; x: number; y: number; z: number; cleared?: boolean; mobIn?: boolean }>;
  /** 22e12: the mobs come into a side cell of the walls' cell after the plan (each step in), the first's time from the plan, who. */
  mobIn?: number;
  mobInAt?: number | null;
  mobInWho?: string[];
  /** 22e12: the clicks without the wait for a shot (bunker's end note). */
  unwaited?: number;
}

/** 19c4: the zombies' distances from the bot within `within`, the nearest first. */
function zombiesWithin(within: number): number[] {
  const bot = arena.bot;
  if (!bot.entity) return [];
  return Object.values(bot.entities).filter((e) => e.name === "zombie" && !!e.position && e.position.distanceTo(bot.entity.position) <= within).map((e) => r1(e.position.distanceTo(bot.entity.position))).sort((a, b) => a - b);
}

/** 19c4: walled on its four sides at the feet and the head (reflexes.ts sealedAround), the roof aside. */
function sides4(): boolean {
  const bot = arena.bot;
  if (!bot.entity || bot.health <= 0) return false;
  const feet = bot.entity.position.floored();
  const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block";
  return [0, 1].every((dy) => solid(1, dy, 0) && solid(-1, dy, 0) && solid(0, dy, 1) && solid(0, dy, -1));
}

/** 19c3: the skeletons within 32 of the bot. */
function skeletons(): Array<{ x: number; y: number; z: number }> {
  const bot = arena.bot;
  if (!bot.entity) return [];
  return Object.values(bot.entities).filter((e) => e !== bot.entity && !!e.position && SHOOTERS.has(e.name ?? "") && e.position.distanceTo(bot.entity.position) < 32).map((e) => ({ x: e.position.x, y: e.position.y, z: e.position.z }));
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], ticks: [], minHealth: bot.health, hits: 0, died: false, groupEnds: [], shot: 0, arrows: 0, melee: 0, other: 0, picks: [], pastPicks: 0, legsPast: 0, nearestShooter: Infinity, digAt: null, nook: false, deadEnds: [], diedAt: null, bows: 0, walls: [], low: null, lowCuts: [], lowFlights: [], stills: [], nooks: watchNooks(bot, arena.body), held: [], defends: [], stop: () => undefined };
  // 19c4: the walls episodes (see the header) and the moments where the arms part.
  const secs = (): number => r1((Date.now() - t0) / 1000);
  const reacting = (): string => arena.body.reflexes.reacting ?? "-";
  let wallsNow: WallsEp | null = null;
  let lowFlightNow: Watch["lowFlights"][number] | null = null;
  let stillNow: Watch["stills"][number] | null = null;
  let cutPending: Watch["lowCuts"][number] | null = null;
  let breakLow = false;
  let digKind = "";
  let pendingStill = false;
  let pendingEnd = false;
  let inNookNow = false;
  let lastWallsSample = 0;
  // 22e12: the walls episode whose side cells were read last, and the mobs in them then.
  let sideSeen: { ep: WallsEp; ids: Set<number> } | null = null;
  // 22e10: the walls' blocks (placed.ts), hits and clicks, and a 100 ms sample while the walls go up (LOG).
  let placedSeen = placedBlocks(bot).length;
  const wallsOn = (): boolean => !!wallsNow || reacting() === "break_off";
  const attack0 = bot.attack;
  (bot as unknown as { attack: typeof bot.attack }).attack = ((target: Entity, swing?: boolean) => {
    if (wallsNow) wallsNow.struck = (wallsNow.struck ?? 0) + 1;
    if (LOG && wallsOn() && bot.entity && target?.position) w.lines.push(`${at()} HIT ${target.name} ${r1(target.position.distanceTo(bot.entity.position))} off, ${bot.heldItem?.name ?? "fist"} in hand`);
    return (attack0 as unknown as (t: Entity, s?: boolean) => void).call(bot, target, swing);
  }) as typeof bot.attack;
  const placeBlock0 = bot.placeBlock;
  (bot as unknown as { placeBlock: typeof bot.placeBlock }).placeBlock = (async (reference: { position: Vec3 }, face: Vec3) => {
    const cell = reference.position.plus(face);
    if (wallsNow) wallsNow.clicks = (wallsNow.clicks ?? 0) + 1;
    if (LOG && wallsOn()) w.lines.push(`${at()} CLICK (${cell.x}, ${cell.y}, ${cell.z})`);
    try {
      return await placeBlock0.call(bot, reference as never, face);
    } catch (error) {
      if (wallsNow) wallsNow.refused = (wallsNow.refused ?? 0) + 1;
      if (LOG && wallsOn()) w.lines.push(`${at()} CLICK (${cell.x}, ${cell.y}, ${cell.z}) failed: ${String(error instanceof Error ? error.message : error).slice(0, 100)}`);
      throw error;
    }
  }) as typeof bot.placeBlock;
  const sampler = setInterval(() => {
    if (!bot.entity || bot.health <= 0) return;
    const list = placedBlocks(bot);
    for (let i = placedSeen; i < list.length; i++) {
      const b = list[i];
      if (wallsNow) wallsNow.placed = (wallsNow.placed ?? 0) + 1;
      if (LOG) w.lines.push(`${at()} PLACED (${b.x}, ${b.y}, ${b.z}) ${b.name} by ${b.by ?? "program"}`);
    }
    placedSeen = list.length;
    if (!wallsOn()) return;
    const up = !!bot.usingHeldItem && bot.inventory.slots[45]?.name === "shield";
    if (wallsNow) {
      wallsNow.samples = (wallsNow.samples ?? 0) + 1;
      if (up) wallsNow.shieldUp = (wallsNow.shieldUp ?? 0) + 1;
    }
    // 22e12: a zombie or a skeleton come into a side cell of the walls' cell (the four beside it at its height): one there at the
    // first sample after the plan is not counted, each later step in is.
    if (wallsNow?.cell) {
      const c = wallsNow.cell;
      const SIDE_NAME: Record<string, string> = { "1,0": "east", "-1,0": "west", "0,1": "south", "0,-1": "north" };
      const inSide = new Map<number, string>();
      for (const e of Object.values(bot.entities)) {
        if (e === bot.entity || !e.position || (e.name !== "zombie" && !SHOOTERS.has(e.name ?? "")) || Math.abs(e.position.y - c.y) >= 1.5) continue;
        const side = SIDE_NAME[`${Math.floor(e.position.x) - c.x},${Math.floor(e.position.z) - c.z}`];
        if (side) inSide.set(e.id, `${e.name} ${side}`);
      }
      if (sideSeen?.ep !== wallsNow) sideSeen = { ep: wallsNow, ids: new Set(inSide.keys()) };
      else {
        for (const [id, who] of inSide) {
          if (sideSeen.ids.has(id)) continue;
          wallsNow.mobIn = (wallsNow.mobIn ?? 0) + 1;
          if (wallsNow.mobInAt === undefined || wallsNow.mobInAt === null) wallsNow.mobInAt = r1(secs() - wallsNow.at);
          (wallsNow.mobInWho ??= []).push(`${r1(secs() - wallsNow.at)}s ${who}`);
          if (LOG) w.lines.push(`${at()} MOBIN ${who} of (${c.x}, ${c.y}, ${c.z}) sides ${sides4() ? "shut" : "open"}`);
        }
        sideSeen.ids = new Set(inSide.keys());
      }
    }
    if (!LOG) return;
    const me = bot.entity.position;
    const c = wallsNow?.cell ?? null;
    const off = c ? Math.max(Math.abs(me.x - (c.x + 0.5)), Math.abs(me.z - (c.z + 0.5))) : null;
    const ctl = (["forward", "back", "left", "right", "sneak", "jump", "sprint"] as const).filter((k) => bot.getControlState(k)).map((k) => k[0] + (k === "sprint" ? "p" : "")).join("") || "-";
    const mobs = Object.values(bot.entities).filter((e) => e !== bot.entity && !!e.position && (e.name === "zombie" || SHOOTERS.has(e.name ?? "")) && e.position.distanceTo(me) < 4).map((e) => `${e.name === "zombie" ? "z" : "s"}(${r1(e.position.x - me.x)},${r1(e.position.y - me.y)},${r1(e.position.z - me.z)})`);
    const wet = (bot.entity as unknown as { isInWater?: boolean }).isInWater ? " wet" : "";
    const face = `${r1(-Math.sin(bot.entity.yaw))},${r1(-Math.cos(bot.entity.yaw))}`;
    // 22e12: the skeletons drawing (the hand in use, metadata 8 bit 1) within 16.
    const drawers = Object.values(bot.entities).filter((e) => e !== bot.entity && !!e.position && SHOOTERS.has(e.name ?? "") && e.position.distanceTo(me) <= 16 && typeof (e.metadata as unknown[] | undefined)?.[8] === "number" && (((e.metadata as unknown[])[8] as number) & 1) === 1).length;
    w.lines.push(`${at()} WT h${r1(bot.health)} (${me.x.toFixed(2)},${me.y.toFixed(2)},${me.z.toFixed(2)})${off === null ? "" : ` off ${off.toFixed(2)}`}${wet} ${bot.entity.onGround ? "g" : "a"} face(${face}) ${bot.heldItem?.name ?? "-"} ${up ? "SHIELD" : "down"} ${ctl} dr${drawers} ${mobs.join(" ")}`);
  }, 100);
  const closeWalls = (end: string): void => {
    if (!wallsNow) return;
    // 22e10: each cell a mob held at the plan: a block in it now (feet and head), a mob still in it.
    for (const c of wallsNow.heldCells ?? []) {
      const solid = (dy: number): boolean => bot.blockAt(new Vec3(c.x, c.y + dy, c.z))?.boundingBox === "block";
      c.cleared = solid(0) && solid(1);
      c.mobIn = Object.values(bot.entities).some((e) => e !== bot.entity && !!e.position && e.name !== "item" && e.name !== "arrow" && Math.floor(e.position.x) === c.x && Math.floor(e.position.z) === c.z && Math.abs(e.position.y - c.y) < 1.5);
    }
    wallsNow.endAt = r1(secs() - wallsNow.at);
    wallsNow.end = end.slice(0, 300);
    wallsNow = null;
  };
  const lowTimer = setInterval(() => {
    if (!bot.entity || bot.health <= 0) return;
    const now = Date.now();
    if (w.low === null && bot.health <= 6 && shooterSeeing(bot, (n) => SHOOTERS.has(n)) !== null && zombiesWithin(10).length === 0) {
      w.low = { at: secs(), running: reacting(), health: r1(bot.health), arrows: 0, blows: 0, lowest: bot.health };
      w.lines.push(`${at()} LOW h${r1(bot.health)} running ${w.low.running} at ${where()}`);
    }
    if (wallsNow) {
      if (wallsNow.sidesAt === null && sides4()) wallsNow.sidesAt = r1(secs() - wallsNow.at);
      if (wallsNow.shutAt === null && shutIn()) wallsNow.shutAt = r1(secs() - wallsNow.at);
      // Every 0.5 s in them: the zombies and skeletons from the bot (dx, dy, dz), the sides, the roof.
      if (now - lastWallsSample >= 500) {
        lastWallsSample = now;
        const me = bot.entity.position;
        const mobs = Object.values(bot.entities).filter((e) => e !== bot.entity && !!e.position && (e.name === "zombie" || SHOOTERS.has(e.name ?? "")) && e.position.distanceTo(me) < 12).map((e) => `${e.name === "zombie" ? "z" : "s"}(${r1(e.position.x - me.x)},${r1(e.position.y - me.y)},${r1(e.position.z - me.z)})`);
        w.lines.push(`${at()} WS ${where()} h${r1(bot.health)} sides ${sides4() ? "shut" : "open"} roof ${shutIn() ? "on" : "off"} ${mobs.join(" ")}`);
      }
    }
  }, 100);
  // 22e3: the bot's spot to the hundredth, off its cell's middle, the walking shooter that sees its eyes, the zombies within 4.
  const spot = (): string => {
    if (!bot.entity) return "?";
    const p = bot.entity.position;
    const off = Math.max(Math.abs(p.x - (Math.floor(p.x) + 0.5)), Math.abs(p.z - (Math.floor(p.z) + 0.5)));
    const seen = shooterSeeing(bot, (n) => SHOOTERS.has(n));
    const zs = Object.values(bot.entities).filter((e) => e.name === "zombie" && !!e.position && e.position.distanceTo(p) < 4).map((e) => `z(${(e.position.x - p.x).toFixed(2)},${(e.position.z - p.z).toFixed(2)})`);
    return `spot (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}) off ${off.toFixed(2)}; seen by ${seen ? `${seen.name} ${seen.distance}` : "none"}; ${zs.join(" ")}`;
  };
  // 19c3: the group flights read (the nearest skeleton, a leg past one as they stood at its pick).
  let inGroupFlight = false;
  let leg: { x: number; z: number; sk: Array<{ x: number; z: number }>; past: boolean } | null = null;
  const near = setInterval(() => {
    if (!inGroupFlight || !bot.entity || bot.health <= 0) return;
    const p = bot.entity.position;
    for (const s of skeletons()) w.nearestShooter = Math.min(w.nearestShooter, Math.hypot(s.x - p.x, s.z - p.z));
    if (leg && !leg.past && pastBy(leg, p, leg.sk, PAST_MARGIN)) {
      leg.past = true;
      w.legsPast += 1;
      w.lines.push(`${at()} leg past a skeleton at ${where()}`);
    }
  }, 100);
  let tick = 0;
  const onTick = (): void => {
    if (!LOG || tick++ % 4 !== 0 || Date.now() - t0 > 10000 || !bot.entity) return;
    const dig = (bot as unknown as { targetDigBlock?: { position: Vec3 } }).targetDigBlock;
    w.ticks.push(`${at()} ${where()} ${bot.entity.onGround ? "g" : "a"} ${bot.heldItem?.name ?? "-"}${dig ? ` dig ${dig.position.x},${dig.position.y},${dig.position.z}` : ""}`);
  };
  bot.on("physicsTick", onTick);
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      if (d.name === "flee_group") inGroupFlight = true;
      // 19c4: what came after 8v's cut; the low walls' break-off; a flight in the low walls' place.
      if (cutPending) {
        cutPending.next = `${d.name}: ${String(d.why).slice(0, 100)}`;
        cutPending = null;
      }
      if (d.name === "break_off") breakLow = /walled in at once with blocks/.test(String(d.why));
      if (d.name === "flee_group" && /the low walls off/.test(String(d.why))) {
        lowFlightNow = { at: secs(), health: r1(bot.health), arrows: 0, blows: 0, endAt: null, end: "", died: false };
        w.lowFlights.push(lowFlightNow);
      }
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
      // 22e7 (22e5's open point 5): at a defend's start, the health, the known hostiles and 22e's fight-on read.
      if (d.name === "defend" && bot.entity) {
        const known = (r: number): string => knownHostiles(bot, r).map((e) => `${e.name} ${e.distance}`).join(", ");
        const on = fightOnNow(bot);
        const read = `h${r1(bot.health)} known8 [${known(8)}] known16 [${known(16)}] fightOn ${on.on ? `on need ${on.need}` : `off (${on.why})`}`;
        w.defends.push(`${at()} ${read}`);
        w.lines.push(`${at()} defend read: ${read}`);
      }
      // 22e3: where in its cell the flight began, who sees it.
      if (d.name === "flee" || d.name === "flee_group") w.lines.push(`${at()} ${spot()}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      if (d.name === "flee_group") {
        inGroupFlight = false;
        leg = null;
      }
      if (d.name === "flee_group" && bot.entity && bot.health > 0) w.groupEnds.push(where());
      // 19c4: 8v's cut for the walls (what comes next is read at the next start); a walls episode ends with its reaction.
      if (d.name === "flee_group" && /critical health: the walls first/.test(String(d.outcome))) {
        cutPending = { at: secs(), health: r1(bot.health), next: "none" };
        w.lowCuts.push(cutPending);
      }
      if (wallsNow && d.name === wallsNow.reaction) closeWalls(`${d.name}: ${String(d.outcome)}`);
      if (lowFlightNow && d.name === "flee_group") {
        lowFlightNow.endAt = r1(secs() - lowFlightNow.at);
        lowFlightNow.end = String(d.outcome).slice(0, 300);
        lowFlightNow = null;
      }
      if (stillNow && (d.name === "flee_group" || d.name === "flee")) {
        stillNow.endAt = r1(secs() - stillNow.at);
        stillNow = null;
      }
      if (d.name === "flee_group" || d.name === "flee") {
        pendingStill = false;
        pendingEnd = false;
      }
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 700)}`);
    }),
    on<{ refuge: { x: number; y: number; z: number } | null; upFrom?: number; up?: boolean; awayFrom?: number; away?: number; shootersEnd?: boolean }>("flight_plan", (d) => {
      // 19c4: 20a4's far-end read: the next dig-in is the far end's.
      if (d.shootersEnd) pendingEnd = true;
      if (LOG) w.lines.push(`${at()} flight_plan ${JSON.stringify(d).slice(0, 240)}`);
      // 19c3: the pick, past a skeleton or nearer to one than the bot then (caveShooters20a3.itest.ts's reading).
      if (!bot.entity) return;
      const here = { x: bot.entity.position.x, z: bot.entity.position.z };
      const sk = skeletons();
      const r = d.refuge;
      const past = !!r && sk.length > 0 && (pastBy(here, { x: r.x + 0.5, z: r.z + 0.5 }, sk, PAST_MARGIN) || sk.some((s) => Math.hypot(r.x + 0.5 - s.x, r.z + 0.5 - s.z) < Math.hypot(here.x - s.x, here.z - s.z) - PAST_MARGIN));
      if (past) w.pastPicks += 1;
      leg = r ? { ...here, sk: sk.map((s) => ({ x: s.x, z: s.z })), past: false } : null;
      const pick = r ? `(${r.x},${r.y},${r.z})${d.upFrom !== undefined ? ` up ${d.up ? "yes" : "none"} from ${d.upFrom}` : ""}${d.awayFrom ? ` away ${d.away}` : ""}${past ? " PAST" : ""}` : "none";
      w.picks.push(`${at()} ${where()} ${pick}; skeletons ${sk.map((s) => `(${r1(s.x)},${r1(s.y)},${r1(s.z)})`).join(" ")}`);
    }),
    on<{ end?: { x: number; y: number; z: number } }>("flight_dead_end", (d) => {
      const e = d?.end;
      w.deadEnds.push(e ? `${at()} (${e.x},${e.y},${e.z})` : `${at()} ?`);
      // 22e2: the dead end read in the lines too, and the away rule's events (docs/phases/22e2.md: which pick the rule changed here).
      w.lines.push(`${at()} flight_dead_end ${e ? `(${e.x},${e.y},${e.z})` : "?"}`);
      // 22e3: the spot at the read.
      w.lines.push(`${at()} ${spot()}`);
    }),
    // 22e3: a dead end read and held (flightWay.ts deadEndHeld: 10m4's 2.5, 7j2's 6.5 with a walking shooter in sight).
    on<{ end?: { x: number; y: number; z: number; clear?: number }; open?: number; seen?: string; cells?: number }>("flight_dead_end_held", (d) => {
      const e = d?.end;
      const text = `${at()} HELD ${d?.cells ?? "?"} cells, far end ${e ? `(${e.x},${e.y},${e.z})` : "?"} ${e?.clear ?? "?"} from them, ${d?.open ?? "?"} sides to fill, seen ${d?.seen ?? "none"}`;
      w.held.push(text);
      w.lines.push(text);
      w.lines.push(`${at()} ${spot()}`);
    }),
    on<string>("flight_away", (line) => void w.lines.push(`${at()} flight_away ${String(line).slice(0, 200)}`)),
    on<string>("flight_inside", (line) => void w.lines.push(`${at()} flight_inside ${String(line).slice(0, 200)}`)),
    on<string>("walls", (line) => {
      const l = String(line);
      if (/^dig in at /.test(l) && w.digAt === null) w.digAt = (Date.now() - t0) / 1000;
      if (/: in a nook at /.test(l)) w.nook = true;
      // 19c4: the walls episodes and the watch's firings (see the header).
      if (/the flight on got nowhere/.test(l)) {
        pendingStill = true;
        stillNow = { at: secs(), health: r1(bot.health), what: "?", arrows: 0, blows: 0, endAt: null, died: false };
        w.stills.push(stillNow);
      } else if (/^dig in at .*: plan: /.test(l)) {
        digKind = pendingStill ? "still" : pendingEnd ? "end" : reacting() === "flee" ? "flee" : reacting() === "flee_group" ? "dig" : `dig ${reacting()}`;
        pendingStill = false;
        pendingEnd = false;
        inNookNow = false;
      } else if (/: in a nook at /.test(l)) inNookNow = true;
      if (stillNow && stillNow.what === "?") {
        if (/: in a nook at /.test(l)) stillNow.what = "nook";
        else if (/^at \(.*\): plan: /.test(l)) stillNow.what = `walls: ${l.replace(/^.*? plan: /, "").slice(0, 60)}`;
        else if (/no walls here|not in the nook and no walls|the nook not made/.test(l)) stillNow.what = l.replace(/^dig in at [^:]*: /, "").slice(0, 90);
      }
      if (/^at \(.*\): plan: /.test(l)) {
        closeWalls("another walls");
        const rx = reacting();
        const kind = rx === "break_off" ? (breakLow ? "low" : "break_off") : inNookNow ? `nook ${digKind}` : digKind || `other ${rx}`;
        const plan = l.replace(/^.*? plan: /, "");
        const m = /^(\d+) to place, (\d+) held/.exec(plan);
        wallsNow = { kind, reaction: rx, at: secs(), health: r1(bot.health), plan: plan.slice(0, 200), toFill: m ? Number(m[1]) : null, held: m ? Number(m[2]) : null, zombies: zombiesWithin(16), atHand: zombiesWithin(3).length, sidesAt: null, shutAt: null, arrows: 0, blows: 0, arrowsIn: 0, blowsIn: 0, endAt: null, end: "", died: false };
        // 22e10: the walls' cell and each side a mob held at the plan ("south a skeleton in it").
        const cm = /^at \((-?\d+), (-?\d+), (-?\d+)\)/.exec(l);
        wallsNow.cell = cm ? { x: Number(cm[1]), y: Number(cm[2]), z: Number(cm[3]) } : null;
        wallsNow.placed = 0;
        wallsNow.struck = 0;
        wallsNow.clicks = 0;
        wallsNow.refused = 0;
        wallsNow.shieldUp = 0;
        wallsNow.samples = 0;
        const SIDE_OF: Record<string, [number, number]> = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] };
        wallsNow.heldCells = [];
        for (const hm of plan.matchAll(/\b(east|west|south|north) an? (\w+) in it/g)) {
          const [dx, dz] = SIDE_OF[hm[1]];
          if (wallsNow.cell) wallsNow.heldCells.push({ side: hm[1], mob: hm[2], x: wallsNow.cell.x + dx, y: wallsNow.cell.y, z: wallsNow.cell.z + dz });
        }
        w.walls.push(wallsNow);
      }
      // 22e12: the clicks without the wait for a shot, from bunker's end note (the episode still open, else the last).
      const um = /; (\d+) clicks? without the wait for a shot/.exec(l);
      const ep = wallsNow ?? w.walls[w.walls.length - 1];
      if (um && ep) ep.unwaited = (ep.unwaited ?? 0) + Number(um[1]);
      // 22e8: the zombies within 6 at each walls line (the nearest first).
      w.lines.push(`${at()} walls: ${l.slice(0, 600)} | zombies ${zombiesWithin(6).join(" ") || "none"}`);
    }),
    // 19c3: an arrow seen to spawn near the bot is a skeleton's shot (nothing else shoots in the drill).
    on<{ name?: string; position?: Vec3 }>("entitySpawn", (e) => {
      if (e.name === "arrow" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 40) w.shot += 1;
    }),
    // 19c3: the hurts by the server's damage_event (caveShooters20a3.itest.ts's reading; the packet's ids one up): an arrow is a
    // hurt whose direct source is not its cause.
    ((): (() => void) => {
      const client = (bot as unknown as { _client: { on(e: string, f: (p: never) => void): void; removeListener(e: string, f: (p: never) => void): void } })._client;
      const onDamage = (p: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }): void => {
        if (!bot.entity || p.entityId !== bot.entity.id) return;
        const cause = Number(p.sourceCauseId ?? 0) - 1;
        const direct = Number(p.sourceDirectId ?? 0) - 1;
        const n = cause >= 0 ? (bot.entities[cause]?.name ?? "?") : "";
        const shotBy = cause >= 0 && direct >= 0 && direct !== cause;
        if (shotBy && SHOOTERS.has(n)) w.arrows += 1;
        else if (cause >= 0 && !shotBy) w.melee += 1;
        else w.other += 1;
        // 19c4: the hurts after the low moment, in a walls episode (until its sides stand, and in all), in a flight in the low
        // walls' place, after the watch fired.
        const arrow = shotBy && SHOOTERS.has(n);
        const blow = cause >= 0 && !shotBy;
        if (w.low) {
          if (arrow) w.low.arrows += 1;
          else if (blow) w.low.blows += 1;
        }
        if (wallsNow) {
          if (arrow) wallsNow.arrowsIn += 1;
          else if (blow) wallsNow.blowsIn += 1;
          if (wallsNow.sidesAt === null) {
            if (arrow) wallsNow.arrows += 1;
            else if (blow) wallsNow.blows += 1;
          }
        }
        if (lowFlightNow) {
          if (arrow) lowFlightNow.arrows += 1;
          else if (blow) lowFlightNow.blows += 1;
        }
        if (stillNow) {
          if (arrow) stillNow.arrows += 1;
          else if (blow) stillNow.blows += 1;
        }
        // 22e10: where the hurt came from (the cause's place from the bot), in front of the head's yaw or behind, the shield then.
        const src = cause >= 0 ? bot.entities[cause] : undefined;
        let from = "";
        if (src?.position && bot.entity) {
          const dx = src.position.x - bot.entity.position.x;
          const dz = src.position.z - bot.entity.position.z;
          const front = -Math.sin(bot.entity.yaw) * dx + -Math.cos(bot.entity.yaw) * dz > 0;
          from = ` from (${r1(dx)},${r1(dz)}) ${front ? "front" : "behind"}, shield ${bot.usingHeldItem && bot.inventory.slots[45]?.name === "shield" ? "up" : "down"}`;
        }
        w.lines.push(`${at()} hurt by ${n || "-"} ${shotBy ? "arrow" : cause >= 0 ? "blow" : "other"} at ${where()}${from}`);
      };
      client.on("damage_event", onDamage as never);
      return () => client.removeListener("damage_event", onDamage as never);
    })(),
    on<string>("pillar", (line) => void w.lines.push(`${at()} pillar: ${String(line).slice(0, 160)}`)),
    on<{ name?: string; id: number }>("entityHurt", (e: { name?: string; id: number }, source?: { name?: string }) => {
      if (LOG && e === bot.entity) w.lines.push(`${at()} entityHurt by ${source?.name ?? "-"}; recentHits ${recentHits(bot, 15000).length}`);
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      else if (!w.diedAt && bot.entity?.position) w.diedAt = { x: r1(bot.entity.position.x), y: r1(bot.entity.position.y), z: r1(bot.entity.position.z) };
      // 19c4: a death in a walls episode, in a flight in the low walls' place, after the watch fired.
      if (bot.health <= 0) {
        if (wallsNow) wallsNow.died = true;
        if (lowFlightNow) lowFlightNow.died = true;
        if (stillNow) stillNow.died = true;
      }
      if (w.low && bot.health >= 0) w.low.lowest = Math.min(w.low.lowest, Math.max(0, bot.health));
      if (bot.health < lastHealth - 0.01) {
        w.hits += 1;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()}`);
      }
      lastHealth = bot.health;
    })
  ];
  w.stop = () => {
    w.nooks.stop();
    clearInterval(sampler);
    (bot as unknown as { attack: typeof bot.attack }).attack = attack0;
    (bot as unknown as { placeBlock: typeof bot.placeBlock }).placeBlock = placeBlock0;
    for (const off of offs) off();
    clearInterval(near);
    clearInterval(lowTimer);
    closeWalls("the case's end");
    bot.removeListener("physicsTick", onTick);
    w.died = deaths > deaths0;
  };
  return w;
}

/** Walled on its four sides at the feet and the head (reflexes.ts sealedAround), and the cell over the head solid. */
function shutIn(): boolean {
  const bot = arena.bot;
  if (!bot.entity || bot.health <= 0) return false;
  const feet = bot.entity.position.floored();
  const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block";
  return solid(0, 2, 0) && [0, 1].every((dy) => solid(1, dy, 0) && solid(-1, dy, 0) && solid(0, dy, 1) && solid(0, dy, -1));
}

function result(arm: string, rep: number, w: Watch, kind = "held"): void {
  const bot = arena.bot;
  if (LOG && bot.entity) {
    const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 4).map((e) => `${e.name} (${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)})`);
    w.lines.push(`end: the bot at (${bot.entity.position.x.toFixed(3)},${bot.entity.position.y.toFixed(3)},${bot.entity.position.z.toFixed(3)}), near: ${near.join(", ")}`);
  }
  // The reactions' words come cut in their end events: the dig-in's own lines (the "walls" lines) say what it did.
  const ends = w.lines.filter((l) => / end (flee|flee_group|break_off|fight_close|defend) /.test(l) || / walls: /.test(l)).join(" ");
  // 22e5: a nook not taken for its way (the dig-in's plan line), and what followed: the walls, the stand, or neither.
  const refused = / walls: dig in at .*not taken: its way leads toward them/.test(ends);
  const way = / walls: dig in at [^;]*: in a nook at/.test(ends) ? "dug in" : refused ? (/walled in where it stood/.test(ends) ? "refused, walls" : /fought at hand|the last resort/.test(ends) ? "refused, stand" : "refused") : / walls: dig in at /.test(ends) ? "dig in tried" : /walled in where it stood/.test(ends) ? "walls" : /up a pillar of \d/.test(ends) ? "pillar" : /fought at hand/.test(ends) ? "stand" : / end flee .*held/.test(ends) ? "held" : /ran \d+ blocks/.test(ends) ? "ran" : "?";
  // 19c3: the group's measures (see the header) and the knobs the arm ran with.
  const group = kind === "group" || kind.startsWith("group ") || kind === "low" || kind === "loww" || kind === "still" || kind.startsWith("skel ")
    ? {
        groupEnds: w.groupEnds,
        knobs: { up: caveFlightKnobs.up, digIn: caveFlightKnobs.digIn, groupUp: caveFlightKnobs.groupUp, groupAway: caveFlightKnobs.groupAway, shooterDig: caveFlightKnobs.shooterDig, shooterDigSight: caveFlightKnobs.shooterDigSight, shooterDigMoves: caveFlightKnobs.shooterDigMoves },
        bows: w.bows,
        shot: w.shot,
        arrows: w.arrows,
        melee: w.melee,
        other: w.other,
        pastPicks: w.pastPicks,
        legsPast: w.legsPast,
        nearestShooter: Number.isFinite(w.nearestShooter) ? r1(w.nearestShooter) : null,
        digAt: w.digAt === null ? null : r1(w.digAt),
        nook: w.nook,
        deadEnds: w.deadEnds,
        diedAt: w.diedAt,
        diedInPassage: !!w.diedAt && inSidePassage(w.diedAt),
        picks: w.picks,
        // 19c4: the start and the walls (see the header); the knobs of the arm.
        start: groupStart,
        lowWalls: shooterKnobs.lowWalls,
        stillWalls: caveFlightKnobs.stillWalls,
        walls: w.walls,
        low: w.low ? { ...w.low, lowest: r1(w.low.lowest) } : null,
        lowCuts: w.lowCuts,
        lowFlights: w.lowFlights,
        stills: w.stills
      }
    : {};
  // 22e3: whether a dead end was read in the rep, and the reads held.
  const deadEndRead = w.lines.some((l) => / flight_dead_end \(/.test(l));
  // 22e5: the dig-in's lines of a nook not taken for its way.
  const toward = w.lines.filter((l) => / walls: dig in at .*not taken: its way leads toward them/.test(l)).map((l) => l.slice(0, 300));
  // 22e7: the no-way end's shielded fight where the walls were held (its lines), and the defends' starts.
  // 22e8: and its notes of a striker near with none held, and of the plan read again after a fight.
  const heldFights = w.lines.filter((l) => / walls: at \(.*\): (the walls here held on|no walls with a mob in a cell|a \w+ [\d.]+ off at the walls here|the walls read again)/.test(l)).map((l) => l.slice(0, 300));
  const data = { died: w.died, minHealth: r1(w.minHealth), hits: w.hits, way, deadEndRead, held: w.held, bunkerMiddle: bunkerMiddleKnobs.on, digInAway: caveFlightKnobs.digInAway, awayFight: caveFlightKnobs.awayFight, toward, groupHeld: caveFlightKnobs.groupHeld, nearFight: caveFlightKnobs.nearFight, fightAgain: caveFlightKnobs.fightAgain, heldFights, defends: w.defends, ...group, nooks: w.nooks.nooks, nookMiddleAll: caveFlightKnobs.nookMiddleAll, mouthAgain: caveFlightKnobs.mouthAgain, deadEnd: flightWayKnobs.deadEnd, shut: !w.died && shutIn(), health: w.died ? 0 : r1(bot.health), end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?", lines: w.lines, ...(LOG ? { ticks: w.ticks } : {}) };
  console.log(`MEASURE ${TAG} ${arm} ${kind} ${rep} ${JSON.stringify(data)}`);
}

async function heldCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 22000");
  await placeBack();
  await atStart(16, 17);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  arena.body.reflexes.start();
  await summon("zombie", ZOMBIE_AT, "IsBaby:0b");
  await summon("zombie", ZOMBIE2_AT, "IsBaby:0b");
  // Held where it stood (NoAI): the run's skeleton kept 4 to 6 off through the held flights and shot nothing then; it bars the pillar.
  await summon("skeleton", SKELETON_AT, "NoAI:1b");
  await summon("zombie", ZOMBIE3_AT, "IsBaby:0b");
  const w = watch();
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(arm, rep, w);
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

/** 20a5: the held case's place and mobs, and at once 19c's dig-in as `caller` starts it (see the header). */
async function nookCase(arm: string, rep: number, caller: (typeof NOOK_CALLERS20A5)[number]): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 22000");
  await placeBack();
  await atStart(16, 17);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await summon("zombie", ZOMBIE_AT, "IsBaby:0b");
  await summon("zombie", ZOMBIE2_AT, "IsBaby:0b");
  await summon("skeleton", SKELETON_AT, "NoAI:1b");
  await summon("zombie", ZOMBIE3_AT, "IsBaby:0b");
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "zombie" && !!e.position && !!bot.entity && e.position.distanceTo(bot.entity.position) < 3).length >= 2, "the two zombies at hand", 5000).catch(() => undefined);
  const w = watch();
  // The reflexes and the dig-in in one turn (no tick between: their timer's first tick comes TICK_MS on).
  arena.body.reflexes.start();
  const r = arena.body.reflexes as unknown as DigIn20a5;
  // 22e5: the held flight's caller passes the knob of the walk away (reflexes.ts heldOutOfCave); the others as they call it.
  void r.takeOver(caller.reaction, `20a5 drill: ${caller.caller}'s dig-in at once`, 45000, (ctx) => (caller.caller === "held" ? r.digIntoWall(ctx, 3, caller.head, false, false, true, false, caveFlightKnobs.digInAway) : r.digIntoWall(ctx, 3, caller.head)));
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(arm, rep, w, `nook ${caller.caller}`);
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

/** 19c2: the group's flight at 38.683 (see the header): where it goes, the bot alive or not. 19c3: `onset` g3 (the run's) or g2 (20a's first). */
async function groupCase(arm: string, rep: number, onset = "g3"): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm, "group");
  await arena.cmd("time set 22000");
  await placeBack();
  // g2: health 13.5 before the mobs come (20a's first onset: the defend first, the group's flight after it); g3: 20, the loss below.
  // 19c4: the start dry by default (CAVE19C_START, the owner's word on his question 181).
  await atStart(onset === "g2" ? 13.5 : 20, 20, START_KIND === "water" ? GROUP_AT : GROUP_AT_DRY, GROUP_YAW);
  const wet = !!(bot.entity as unknown as { isInWater?: boolean }).isInWater;
  groupStart = `${wet ? "water" : bot.entity.onGround ? "dry" : "air"} at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  if (START_KIND !== "water" && wet) throw new Error(`the dry start is in the water: ${groupStart}`);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  arena.body.reflexes.start();
  const w = watch();
  for (const z of GROUP_ZOMBIES) await summon("zombie", z, "IsBaby:0b");
  // bows2: summonArmed gives each its bow and reads it back from the server (it throws for one bare).
  for (const s of GROUP_SKELETONS) await summon("skeleton", s);
  // 19c3: the bows the client sees held, read in the rep's first 3 s beside it (no wait before the onset's loss).
  const bowsSeen = (): number => Object.values(bot.entities).filter((e) => e.name === "skeleton" && !!e.position && !!bot.entity && e.position.distanceTo(bot.entity.position) < 40 && (e as unknown as { heldItem?: { name?: string } | null }).heldItem?.name === "bow").length;
  const bowsRead = (async (): Promise<void> => {
    const until = Date.now() + 3000;
    while (Date.now() < until && w.bows < GROUP_SKELETONS.length) {
      w.bows = Math.max(w.bows, bowsSeen());
      await sleep(100);
    }
  })();
  // The run's loss before the flight (an arrow 20 to 17.1, a zombie's blow 15.6 to 13.5 within 1.3 s: "7 lost in 5 s"), at once:
  // the group read's fast loss among the shooters in sight (reflexes.ts FAST_LOSS) starts the flight as there.
  if (onset !== "g2") await arena.cmd("damage {bot} 6.5 minecraft:magic");
  await bowsRead;
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(arm, rep, w, onset === "g3" ? "group" : `group ${onset}`);
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

/** 22e10: the case `skelcell` (see the header): the four deaths' walls with a skeleton in a cell, forced on the recorded place. */
async function skelCase(arm: string, rep: number, name: string): Promise<void> {
  const o = SKEL_ONSETS22E10[name];
  const bot = arena.bot;
  await quiet();
  applyArm(arm, "group");
  await arena.cmd("time set 22000");
  await placeBack();
  // Food 19, no saturation (the traces' walls healed nothing in their seconds; a full bar's saturation heals 1 a half second).
  await atStart(o.health, 19, o.bot, o.yaw);
  const wet = !!(bot.entity as unknown as { isInWater?: boolean }).isInWater;
  groupStart = `${name}: ${wet ? "water" : bot.entity.onGround ? "dry" : "air"} at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}) h${r1(bot.health)}`;
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  // The far ones first, the one in the cell last: in its cell as the reflexes start (a skeleton draws 1 s before its first shot).
  if (o.zombie) await summon("zombie", o.zombie, "IsBaby:0b");
  for (const s of o.others) await summon("skeleton", s);
  await summon("skeleton", o.held);
  const w = watch();
  arena.body.reflexes.start();
  const bowsSeen = (): number => Object.values(bot.entities).filter((e) => e.name === "skeleton" && !!e.position && !!bot.entity && e.position.distanceTo(bot.entity.position) < 40 && (e as unknown as { heldItem?: { name?: string } | null }).heldItem?.name === "bow").length;
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) {
      w.bows = Math.max(w.bows, bowsSeen());
      await sleep(100);
    }
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(arm, rep, w, `skel ${name}`);
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

/** 19c4: the case `low` (see the header): 8v's low cut in the open cave, the zombies coming on. */
async function lowCase(arm: string, rep: number, kind = "low"): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm, "group");
  await arena.cmd("time set 22000");
  await placeBack();
  await atStart(kind === "still" ? 13.5 : 8, 19, LOW_AT, LOW_YAW);
  const wet = !!(bot.entity as unknown as { isInWater?: boolean }).isInWater;
  groupStart = `${wet ? "water" : bot.entity.onGround ? "dry" : "air"} at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  arena.body.reflexes.start();
  const w = watch();
  for (const s of GROUP_SKELETONS) await summon("skeleton", s);
  for (const z of kind === "loww" ? LOWW_ZOMBIES : LOW_ZOMBIES) await summon("zombie", z, "IsBaby:0b");
  const bowsSeen = (): number => Object.values(bot.entities).filter((e) => e.name === "skeleton" && !!e.position && !!bot.entity && e.position.distanceTo(bot.entity.position) < 40 && (e as unknown as { heldItem?: { name?: string } | null }).heldItem?.name === "bow").length;
  const until = Date.now() + 3000;
  while (Date.now() < until && w.bows < GROUP_SKELETONS.length) {
    w.bows = Math.max(w.bows, bowsSeen());
    await sleep(100);
  }
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(arm, rep, w, kind);
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  // 22e10: the forced onsets in turn, rep by rep (both arms the same onset in a rep).
  for (const arm of CASES.includes("skelcell") && SKEL_ONSET_LIST22E10.length > 0 ? ARMS : []) {
    const name = SKEL_ONSET_LIST22E10[(rep - 1) % SKEL_ONSET_LIST22E10.length];
    test(`22e10 skelcell ${name} ${arm} ${rep}: z19c-s3's open cave, health ${SKEL_ONSETS22E10[name].health}, a skeleton in a cell of the walls, two more with bows: walled in, not dead`, { timeout: 300_000 }, async () => {
      await skelCase(arm, rep, name);
    });
  }
  for (const kind of ["low", "loww", "still"].filter((k) => CASES.includes(k))) {
    for (const arm of ARMS) {
      test(`${kind} ${arm} ${rep}: z19c-s3's open cave west, three skeletons with bows 6 off, two zombies 11 off ${kind === "loww" ? "west" : "east"} coming, health ${kind === "still" ? "13.5: 20a3's watch's walls" : "8: 8v's low cut"} (walls) or the flight on (flight)`, { timeout: 300_000 }, async () => {
        await lowCase(arm, rep, kind);
      });
    }
  }
  for (const onset of CASES.includes("group") ? ONSETS : []) {
    for (const arm of ARMS) {
      test(`group ${onset} ${arm} ${rep}: z19c-s3's open cave, two zombies at hand and three skeletons west with bows, health 13.5, an iron chestplate: the group's flight not down into the dead end`, { timeout: 300_000 }, async () => {
        await groupCase(arm, rep, onset);
      });
    }
  }
  for (const arm of CASES.includes("nook") ? ARMS : []) {
    const caller = NOOK_CALLERS20A5[(rep - 1) % NOOK_CALLERS20A5.length];
    test(`20a5 nook ${caller.caller} ${arm} ${rep}: z19c-s3's junction, two zombies at hand, health 16, 19c's dig-in as ${caller.caller}'s: in the nook and its mouth shut`, { timeout: 300_000 }, async () => {
      await nookCase(arm, rep, caller);
    });
  }
  for (const arm of CASES.includes("held") ? ARMS : []) {
    test(`held ${arm} ${rep}: z19c-s3's junction in the side passage, two zombies and a skeleton, health 16: not held standing, not dead`, { timeout: 300_000 }, async () => {
      await heldCase(arm, rep);
    });
  }
}
