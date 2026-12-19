// Round 17e (docs/phases/17e.md): z17d-s5 (the line f6d87da5, server 5, 52.9 min, "slain by Zombie" at (-7888, 45, 13579)).
// No armour, a stone sword, health 3, food 5 and no food for its last 21 minutes; the model's mc.digDown stairs had opened a
// cave (5732 free cells) and its last one had the bot on a ledge in the cave's mouth when the low-health flight began, a zombie
// below in the cave. The owner's word (2026-12-02): "why did he go into a cave as well, it is firmly locked for a bot without
// gear after all", and "when fleeing he should rather fight single mobs than go into caves, even without tools he should in
// this case rather fight a zombie than go into the cave".
//
// 8u's lock (bareCave.ts caveWalkVeto: out of full gear or with no food in the overworld, no way into an open cave from
// outside one, none that ends in one from in one; a way out stays) judged the model's walks only (mc.goTo, mine, collect)
// and, since 9q, the gather reflex's; a flight's walks were the flight's (10m: its refuges in a cave passed over only while
// one on its own way is among them). On the place, the same moment with no way back known (the reflexes' trail empty): the
// open flight ran 26 to 28 blocks through the cave, 21 to 23 s in it, the zombie after it (3 to 0.5). 8u's lock alone does
// not hold that flight: from in a cave (the ledge is the cave's) it refuses only a whole plan that ends in a roomy cave cell,
// and the open flight's refuge was a narrow spot of the same cave 30 off (no cave cell by 8u's test), its first leg a drop
// of 3 off the ledge beside the zombie (3 to 0.5).
// Here: the low-health flight and the flight without a weapon (reflexes.ts: the two the owner's word names: a single mob that
// can be fought) walk under that lock (caveLockOf: its refusals counted), the open flight's search for a refuge passes no
// open cave's cell (`pass`: 8u's test on the body's cells; the bot's own cell is where it begins) and it runs no leg by
// direction when it found none (held). Held by the lock (heldByCaveLock: a walk refused or no refuge but through the cave,
// and the bot no way on), with one plain striker the danger (caveStandTarget: the only hostile within the reflexes' attacker
// range), the stand where the bot is (caveStand; the pillar out of reach of 7h and 7s first only with `pillar` on, off by
// default: see caveFlightKnobs): it waits for the mob at hand,
// never walks to it, and fights it there by the shield rule (shield.ts fightMeleeWithShield; with no shield the swing on its
// cooldown, with no weapon the hand). Two or more, a shooter, a creeper, a witch: the flight's end as before (the reflexes go
// on). On the place, held on the ledge with nothing after it, the zombie came up to the ledge and struck the bot standing
// there twice (3 to 0, 5 s). The group's flight and the others keep their own rules (10m's for the wave). caveFlightKnobs
// off: the line.
// Round 17e2 (docs/phases/17e2.md), the owner's answer to 17e's question 4 (2026-12-02: "yes, if building up does not work he
// should fight by hand if need be"): held by the lock, up a
// pillar out of their reach first (pillarUp.ts pillarOutOfReach, 7h's and 7s's), the stand in reach only where it does not go
// up (no blocks, no room over the head, a step refused): `pillar` on. 17e had it off because its second step was refused 4 of
// 4 on the ledge; the cause was its server test's, not the ledge's: each case's setup killed the bot (the fall onto the box as
// it was laid), and after a respawn the server holds slot 0 while mineflayer keeps the slot it had, so the kit's crafting
// table (its first hotbar slot) went under the feet as the first block and the second jump's click on the table's top opened
// it. From the run's spot (x -7890.2, half over the hole) the pillar goes up as anywhere: 3 of 3 steps alone, 5 up in the held
// flight with the zombie coming.
// Round 19c (docs/phases/19c.md): z19c-s3 (the line e8efd24d, server 3, 39.0 min, "slain by Zombie" at (-8584, 30, -19186)). An
// iron chestplate, a shield, a stone sword, an iron pickaxe, 161 cobblestone and 3 cooked rabbit; a collect's dig fell 16 into an
// open cave's water at night, zombies and skeletons in it. The group's flight ran 15 blocks into a two-high side passage, the
// defend there stopped at health 12, then the low-health flight came six times in 4 s and was held each time: no refuge but
// through the open cave, no pillar (a skeleton 4.3 off sees the bot: pillarUp.ts), no stand (two zombies and the skeleton
// within 8; caveStandTarget wants one), so it ended within 20 ms and recover's "a hostile came close again" with it, while two
// zombies at 0.5 struck 2 each, 12 to 2, the shield down, no blow back, no walls; dead at 39.0 (the fight at hand only at 2).
// The 9m watch (hurtStanding.ts) never cut it: a reaction of 20 ms is never read. The place has no way up on foot (the cave's
// highest cell the bot can reach is a dead end at y 48 up a column of water; the bot's own way in was the fall).
// The owner's word (2026-12-03): "If he wants to flee from a cave because he has no gear, low health or no food: always up if
// at all possible, never down. If he finds no direct way out and he can't go on (already taken damage several times), he digs
// himself into a wall. That way he gets out of the cave. Don't stand still like in z19c-s3." So, under the
// cave lock (caveLockOf: unfit for caves, the low-health flight and the one without a weapon):
// - `up`: the open flight's refuge never lower than the feet, the higher first (reflexes.ts pickRefuge, CAVE_UP_SCORE a block
//   up); held, the pillar out of their reach stays the first answer (17e2).
// - `digIn`: held with no pillar and hurt CAVE_DIG_HITS times or more within CAVE_DIG_HITS_MS (the health's falls, breakOff.ts
//   hurtsWithin: on the place the defend's blows taken with the shield in use came with no blow the server names): into the rock
//   (caveNookPlan: a cell beside the feet, or beside a cell the bot walks to in CAVE_NOOK_WALK steps level or up, z19c-s3's spot
//   being a junction of passages with no rock beside its feet; at that cell's level, never a shaft down; shut on its three other
//   sides under a roof of rock; dug with the quickest pickaxe carried, never by hand: endermanGroup.ts digNook, quickestTool),
//   in the nook the mobs that come into its mouth fought there one at a time by the shield rule (17e's caveStand, at most
//   CAVE_MOUTH_FIGHTS), and walled behind (reflexes.ts bunker: the mouth's two blocks, 18k's roof where the rock is not over it),
//   then the low hold in the walls until healed (respawnNight.ts holdLow). No rock for it: the walls where the bot stands where
//   they close; else 17e's stand as before. CAVE19C_UP=off, CAVE19C_DIGIN=off: the line.
//
// Round 19c2 (in round 20a, docs/phases/20a.md; the owner's word of 2026-12-04 on 19c's open point 1): "upward" for the
// group's flight too (reflexes.ts fleeGroup, 5r's `flee_group`), in a cave out of full gear. In z19c-s3 that flight ran 15 blocks
// and one block down into the dead-end side passage where the bot died. `groupUp`: its legs' refuges as the held flight's under
// the lock (pickRefuge's `upFrom`: none lower than the feet, a block higher CAVE_UP_SCORE more), out of full gear or food
// (caveLockOf's test) in the overworld below ground (groupUpFrom); with none at or over the feet the leg's pick as before (the
// group's flight keeps its own rules there). CAVE19C2_GROUPUP=off: the line.
//
// Round 20a3 (docs/phases/20a3.md; the owner's word of 2026-12-04 on 20a's open point 4): on z19c-s3's place, three
// skeletons on the open cave's floor west of the water, "the higher first" drew the group's flight there (the flight from
// shooters, reflexes.ts runFromShooters, "3 shooters in sight: away from them first") to a ledge at y 34 past them, 24 to 31
// steps west under their arrows (20a's measure: 4 of 4 fix reps). The owner: the group's flight goes upward only away from the
// shooters, never past them; and when the bot is hit on the way it digs in (the wall nook), also in the flight from shooters,
// which got no dig-in (20a passed it to the group read's flight only). So:
// - `groupAway`: with walking shooters about (those the flight reads), 19c2's upward pick only among the cells away from them
//   (awayFromShooters: past none of them as seen from where the bot stands, witchWays.ts pastWitch, 9e's test for a witch; no
//   nearer to one than the bot is now); none up, the cells away from them at any level; none such, the pick as before (the only
//   way out may pass them).
// - `shooterDig`: the flight from shooters gets 20a's dig-in on the way (reflexes.ts hitsOnTheWay: hurt CAVE_DIG_HITS times since
//   the flight began, a plain striker at hand, below ground in the overworld; 19c's nook, walled behind, the hold till healed), not
//   cut by 8v's low cut of that flight while it digs in (its walls are the walls). No nook made and a shooter sees the bot
//   (climbRule.ts shooterSeeing), no walls where it stands (13u's: walls in a shooter's sight are its target): the flight on
//   (`shooterDigSight`). On the place the side passage south of the water lies open to the cave above (no rock roof for a nook);
//   the walls there, with a zombie at the heels and the skeletons about, could not close (a mob in a wall's cell) and the bot
//   stood in them till it died (the drill's first measure, its skeletons bowless).
// CAVE20A3_AWAY=off, CAVE20A3_DIG=off: the line (main's: 19c2's upward pick past them too, no dig-in in that flight);
// CAVE20A3_SIGHT=off: the dig-in in that flight with 19c's walls where it stands in a shooter's sight too.
// The coordinator's review (main da37a47a with 20a2 and this round, server 3, 4 reps a case): the fix's two deaths stood still
// after "the flight on": in the cave's water (`group` rep 4) the leg after the dig-in's no got nowhere, 3 zombie blows in 3.6 s;
// on the ledge (`heels` rep 1) the step into the nook just dug failed 0.2 short, the flight on at 1.8, dead 0.2 s on. The owner's
// standing word: never "0 blocks", another direction, else build in or dig in. So (`shooterDigMoves`): the flight on after the
// dig-in's no is watched, window by window of SHOOTER_ON_MS: the bot less than SHOOTER_ON_GAIN across from where the window began,
// struck at hand (a mob that strikes at hand, or its blow in the window; flightOnGotNowhere; a bob in the water's hole under the
// blows went 1.8 across in 1 s and back, this round's first try of the watch, 1 s and 1.5): no flight leg there, so into the wall once more without the sight rule (19c's nook, else its walls
// where it stands where they close, a shooter in sight or not: its arrows on walls before blows on a bot that stands); in both
// dig-ins of that flight a failed step into the nook dug is tried once more, and not in the nook with no walls that close, the
// flight on (not ended beside the nook). CAVE20A3_MOVES=off: the flight on unwatched (this round's first fix). Measured on the
// merged tree, 8 reps an arm with bows: `group` and `heels` line 2 of 16 dead, fix 1 of 16; no stand of the fix under blows
// after a dig-in or walls line out of a nook over 1.6 s (19c's walk to the nook's mouth), the line's 2.9 s (8v's walls).
//
// Round 20a4 (docs/phases/20a4.md; the owner's word of 2026-12-05 on 20a3's question 1, the coordinator's 103): on
// z19c-s3's place the cells away from the skeletons are the side passage east of the water, a dead end (the run died at its far
// end). The flight from shooters ran there and, at its far end, found no cell away from them 8 or more off; the pick as before
// (5r: through or past them when that is the short way) took it back west past them to the ledge (-8611, 32, -19197): three of
// 20a3's five fix deaths at the place came after that way back (its record, section 6 point 1). The owner: at a dead end with the
// shooters between the bot and the way out, do not go back past them; at the far end dig in or wall up. So (`shooterEnd`): in the
// flight from shooters (reflexes.ts runFromShooters), where 20a3's away pick applies (in a cave out of full gear, shooters read)
// and found no cell away from them (shootersBarTheWayOut: the away pick none, the pick as before past one of them or nearer to
// one than the bot), into the wall where it is, the far end the flight's legs took it to: 19c's nook first (CAVE_NOOK_WALK, the
// mouth's stand, walled behind, the hold till healed; a failed step into it once more), else its walls where they close, a
// shooter in sight or not (20a2's walls at a dead end's far end, the owner's word of 2026-12-04; the review's second
// dig-in); nothing of either, the flight on as before. Once a flight. The dig-in on the way keeps 20a3's sight rule (104) and
// its trigger (105). CAVE20A4_END=off: the line (main, 20a3 as merged).
// Found in the probe and the measure: the nook dug, the bot in it, then the walls' clicks at its mouth refused ("the server
// refused it", "where the bot's own body is"), the mouth left open, the bot at x .3 of the nook's cell. The step into a nook
// (endermanGroup.ts stepInto) ends against its back: the rock stops the body 0.2 behind the cell's middle, 0.2000000000007 off it
// as the floats fall; bunker steps to its cell's middle at a walk when the bot is more than 0.2 off it, and the walk's slide
// can carry the body over the mouth's edge (as the host's load stretches the walk's ticks). So (`nookMiddle`), in the flight
// from shooters' dig-ins (20a3's and this one's), in the nook before its walls: to its middle at a sneak (a sneak's slide), within
// NOOK_MIDDLE_WITHIN, and bunker has no step of its own to take (toNookMiddle). CAVE20A4_MIDDLE=off: the line.
//
// Round 10m4 (docs/phases/10m4.md; the owner's word of 2026-12-05, his answer 161): 20a4's far-end read came only to the
// flight from shooters (runFromShooters passes its dig-in, opts.digInAtEnd). The group read's flight (reflexes.ts tick: danger.flee,
// a crowd at hand with a shooter in sight, 5r and 7z) at the same dead end with shooters in its group had none: it took the pick
// as before, back west past them. So (`groupEnd`): the group read's flight gets the same far-end dig-in (the same read,
// shootersBarTheWayOut, where 20a3's away pick applies; 19c's nook first, else its walls where they close, a shooter in sight or
// not; nothing of either, the flight on as before; once a flight). Not the wave's flight (10m: its own retreat and seal).
// CAVE10M4_GROUPEND=off: the line.
// Round 20a5 (docs/phases/20a5.md; the owner's word of 2026-12-05 on 20a4's open point 6, the coordinator's 162: "yes, a
// round; not in bunker for all walls"): the same step into the nook (stepInto, against its back) and bunker's same walk to the
// middle follow in the other callers of 19c's dig-in (reflexes.ts digIntoWall without `onIfNot`: 19c's held flight, the group
// read's flight, the plain flee's on the way, 20a's after a flight that got nowhere and 20a's after the cut), so their mouths can
// open the same way. So (`nookMiddleAll`): in every nook of 19c's dig-in, before its walls, the sneak to its middle as in the
// flight from shooters' (offNookMiddle's `shooterFlight` false); bunker itself and its other walls unchanged. CAVE20A5_MIDDLE=off:
// the line (20a4's: in the flight from shooters' dig-ins only).
// The drill of the step in every caller (caveDigIn19c.itest.ts's case `nook`, the fix's rep `flee 8`): the mouth's two fights
// done, the kill's body waited out, the sneak to the middle; meanwhile the cave's third zombie came into the mouth (a blow at
// 10.95 s, during the sneak), the walls' plan read "a zombie in it" (0 to place, 1 held), three blows while they held, dead at
// 5.9 to 0 in 3 s. 19c's rule is the mobs in the mouth fought there one at a time, then the walls; the sneak's time (a slow step:
// 0.3 s more than bunker's walk on the drill's reps) is room for one more to come. So (`mouthAgain`): after the sneak, a striker
// in the mouth's cell (the walls' cell it holds) fought there as the ones before (CAVE_MOUTH_FIGHTS in all), its body waited out,
// the sneak again where the fight left the bot off the middle (mouthAgainWanted). Not one only at hand: in flightWay20a's `stand`
// rep 2 (its first form, a striker at hand after the sneak) three zombies were fought at the mouth from health 4.3 that the walls
// would have kept out, dead at 39.7 s. CAVE20A5_MOUTH=off: the walls right after the sneak (the fix's first form).
//
// Round 22e5 (docs/phases/22e5.md; 22e3's open point 1, taken with its recommendation by the owner's standing word): at z19c-s3's
// junction (caveDigIn19c.itest.ts `held`) the plain flight reads no dead end where a zombie stands in the one way into the side
// passage (22e3: the walk past its body is what the owner's word of 2026-12-07 forbids), the cave lock holds it, the pillar is
// barred (the skeleton 4.7 off sees the bot), and 19c's dig-in follows. The junction has no rock beside its feet; the one nook
// within CAVE_NOOK_WALK is the wall two steps west, and in every such rep one zombie stood west of the bot and one south, 0.4 to
// 1.4 off: caveNookPlan reads the mobs only in the nook's own cells, never on the walk to its mouth, so the walk went past them. 22e3's
// 14 such reps: two or three blows on the walk and the digs (12 to 7.9 or 5.9), up to four more at the mouth while it fought them
// there, lowest 1.8 to 7.9, one dead (22e3's fix arm, rep 7, at 9.96 s before any walls); 22e2's: 4 dead of 16.
// The owner's word of 2026-12-07: a flight runs away from the danger, never toward the mobs nor unprotected through the group;
// where it goes no further, the walls, a pillar, or as the last choice the fight with the shield; never walls with a mob in a
// cell (strike it out first), never standing without the shield. So (`digInAway`), in 19c's held flight's dig-in (reflexes.ts
// heldOutOfCave), the walk to the nook's mouth keeps to cells none of which leads toward a known hostile, read from where the bot
// stands as the flights read it (nookWalkPass: fleeAway.ts awayBar, 22e's test; the bot's own cell always): a nook beside the bot
// or one whose way is away is dug as before; none such, the dig-in's own end where no nook is made (the walls where it stands,
// with 22e's shielded fight at hand first where a mob holds a cell, heldCell.ts noWallsHeld; walls that cannot close: the held
// flight's no-way end of 22e2, the walls with 22e's strike-out, the fight with the shield up where they did not close). The
// other callers of 19c's dig-in are as before. DIGIN22E5=off: the line.
// The first measure (docs/phases/22e5.md): every nook not taken so was at the junction with the walls there held on two sides (a
// zombie west and one south: "2 to place, 2 held, cannot close"). The dig-in skips 22e's fight first for walls that cannot close
// (heldCell.ts noWallsHeld reads only walls that can), so the held flight's no-way end began bunker with the two in their cells,
// the case walls.ts HELD_SIDES_MAX names ("two held are two striking at once"): 1 to 5 blows while it struck them out cell by
// cell. So (`awayFight`), where the nook was not taken for its way and the walls there fail to close only for the sides mobs hold
// (wallsHeldOnly: none open), 22e's own way: the shielded fight at hand first (caveStand, at most CAVE_MOUTH_FIGHTS), then the
// walls where none is held. DIGIN22E5_FIGHT=off: the first form (the held flight's no-way end, as with no nook before).
// Round 22e7 (docs/phases/22e7.md; 22e5's open point 7, taken with its recommendation by the owner's standing word): 22e5's
// shape in the group's flight. z19c-s3's open cave (caveDigIn19c.itest.ts `group`): where the first defend is cut at the bar with
// both zombies at hand, the group's flight from the three skeletons reads "every way on leads toward them" (22e's away rule), and
// its no-way end (reflexes.ts noWayEnd, 22e2's) began the walls where the bot stands with the zombies in two of their cells ("4 to
// place, 2 held, cannot close"): bunker's strike-out cell by cell between the knocks, the shield down at its clicks, and the bot
// died in every such rep (22e5's `nb2` and `linecheck`: 3 of 3, 4 of 4 alive where the defend killed its zombie). This round's line
// on main (8 reps) met the same end once with one cell held ("6 to place, 1 held, can close; east a zombie in it", the other
// zombie 1.3 off): no block placed in 4.7 s of bunker's strike-out under the second zombie's blows and an arrow, dead. So
// (`groupHeld`), at the no-way end of the away rule (`awayNoWay`; the terrain's end as before), the blocks carried and a striker at
// hand, where a mob holds a cell of the walls here and no side is open (walls that close with the held cell struck out, or fail to
// close only for the held sides: wallsHeldOnly), 22e5's way, which is 22e's for the dig-in's walls (heldCell.ts noWallsHeld: a cell
// held, out of a flight, the shielded fight at hand first): the shielded fight at hand first (caveStand against each striker at
// hand, at most CAVE_MOUTH_FIGHTS), then the walls as before (bunker, 22e's strike-out of a cell still held). noWayEnd is the plain
// flight's and 17e's held flight's end too since 22e2 (the flights end alike): they take it alike. GROUPHELD22E7=off: the line.
// Round 22e8 (docs/phases/22e8.md; 22e7's open point 2 and the gap its review found, taken with 22e7's recommendations by the
// owner's standing word): two shapes of the same drill where groupHeld did not act, or acted too short. (1) No cell held, a zombie
// near: 22e7's fix lost both its `group` deaths where the walls' plan at the away rule's end held no cell (a zombie 0.2 off, in
// the bot's own cell, "6 to place, 0 held, can close"; one 3.0 off, "10 to place, 0 held, can close"), 6 blows each while the
// walls went up, never closed. 22e's wallsHereWay already says "fight" out of a flight for a striker within WALLS_BEYOND
// (healFirst.ts, 21b's mark: within it the walls' clicks take its blows). So (`nearFight`), where the walls close and a plain
// striker is within WALLS_BEYOND at their plan, the shielded fight at hand first too (noWayFightFirst). (2) The review's rep (22e7's
// g7fix rep 2): "2 held", the fight first killed the zombie at hand (3 hits, 9 to 7); the other, swept off, stood beyond reach
// (flightStall.ts mobsAtHand, 3), the loop went on to the walls, and 0.75 s later bunker's plan read "7 to place, 1 held, can
// close; east a zombie in it": the line's shape again, no block placed, 4 blows, dead. So (`fightAgain`), after the fights with
// none at hand and a known plain striker within STAND_NEAR, the walls' plan and the strikers read again for NOWAY_AGAIN_MS with the
// shield up (5j's guard for a shot coming, else toward the striker): one back at hand (mobsAtHand, the loop's own read; a held
// cell's among them) fought again (noWayWatchAgain), CAVE_MOUTH_FIGHTS in all; none: the walls as before. The first form fought
// again only a cell held or one within WALLS_BEYOND: in its measure a zombie stood 2.9 off for the whole second, the walls began
// with it 2.5 off, 4 blows, dead (job B fix rep 10). NEARFIGHT22E8=off: the line (both); NEARFIGHT22E8_AGAIN=off: the read again
// alone off.
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { caveCellTest, caveWalkVeto, inCaveAt } from "./bareCave";
import { caveGearOf } from "./caves";
import type { SealLookup } from "./caveSeal";
import { WALKING_SHOOTERS } from "./caution";
import { chooseWeapon } from "./combat";
import type { NookPlan } from "./endermanGroup";
import { sleep, type ActionContext } from "./context";
import { mobsAtHand } from "./flightStall";
import { chooseFood } from "./food";
import { standingOnPurpose } from "./hurtStanding";
import { withWalkVeto, type WalkVeto } from "./nav";
import { fightMeleeWithShield } from "./shield";
import { isDead } from "./threats";
import { pastWitch } from "./witchWays";
import { awayBar, type AwayMob } from "./fleeAway";

/**
 * 17e's switches: `lock` the cave lock on the two flights' walks, `stand` the stand against a single mob where it holds them,
 * `pillar` the pillar out of reach first where held. 17e2 (the owner's word): the pillar on, the stand where it does not go up
 * (CAVE17E_PILLAR=off: 17e's stand alone; its "refused 4 of 4" was its server test's held slot, see the header).
 */
export const caveFlightKnobs = {
  lock: true,
  stand: true,
  pillar: (process.env.CAVE17E_PILLAR ?? "on").trim().toLowerCase() !== "off",
  /** 19c: the open flight's refuge under the lock never lower than the feet, the higher first (CAVE19C_UP=off: the line). */
  up: (process.env.CAVE19C_UP ?? "on").trim().toLowerCase() !== "off",
  /** 19c: held, no pillar, hit several times: into the rock beside, walled behind, the hold there (CAVE19C_DIGIN=off: the line). */
  digIn: (process.env.CAVE19C_DIGIN ?? "on").trim().toLowerCase() !== "off",
  /** 19c2: the group's flight in a cave out of full gear upward too (pickRefuge's `upFrom`; CAVE19C2_GROUPUP=off: the line). */
  groupUp: (process.env.CAVE19C2_GROUPUP ?? "on").trim().toLowerCase() !== "off",
  /** 20a3: 19c2's upward pick only away from the group's shooters, never past them (CAVE20A3_AWAY=off: the line). */
  groupAway: (process.env.CAVE20A3_AWAY ?? "on").trim().toLowerCase() !== "off",
  /** 20a3: 20a's dig-in when hit on the way in the flight from shooters too (reflexes.ts runFromShooters; CAVE20A3_DIG=off: the line). */
  shooterDig: (process.env.CAVE20A3_DIG ?? "on").trim().toLowerCase() !== "off",
  /** 20a3: in that dig-in, no nook made and a shooter sees the bot: no walls where it stands, the flight on (CAVE20A3_SIGHT=off: 19c's walls there). */
  shooterDigSight: (process.env.CAVE20A3_SIGHT ?? "on").trim().toLowerCase() !== "off",
  /** 20a3 (the review): that flight on watched, got nowhere with a striker at hand: the walls even in sight; a failed step into the nook once more, then the flight on (CAVE20A3_MOVES=off: unwatched). */
  shooterDigMoves: (process.env.CAVE20A3_MOVES ?? "on").trim().toLowerCase() !== "off",
  /** 20a4: at a dead end with the shooters between the bot and the way out, into the wall at its far end, not back past them (CAVE20A4_END=off: the line). */
  shooterEnd: (process.env.CAVE20A4_END ?? "on").trim().toLowerCase() !== "off",
  /** 20a4: in the flight from shooters' dig-ins, in the nook before its walls: to its middle at a sneak (CAVE20A4_MIDDLE=off: the line). */
  nookMiddle: (process.env.CAVE20A4_MIDDLE ?? "on").trim().toLowerCase() !== "off",
  /** 10m4: 20a4's far-end dig-in in the group read's flight too (danger.flee, not the wave's) (CAVE10M4_GROUPEND=off: the line). */
  groupEnd: (process.env.CAVE10M4_GROUPEND ?? "on").trim().toLowerCase() !== "off",
  /**
   * 19c4 (docs/phases/19c4.md; the owner's word of 2026-12-05 on his question 180: "measure first"): 20a3's watch (shooterDigMoves:
   * the flight on after the dig-in's no got nowhere, struck at hand) into the wall once more: 19c's nook, else its walls where it
   * stands where they close. On: main's. CAVE19C4_STILL=off, the measure's other arm: the nook only, no walls where it stands; the
   * flight on. Measured on z19c-s3's place (caveDigIn19c.itest.ts, 84 reps): the watch fired 3 times, once with these walls (dead,
   * two zombies at hand, the plan held in two cells), twice without (alive): no line to read; kept on.
   */
  stillWalls: (process.env.CAVE19C4_STILL ?? "on").trim().toLowerCase() !== "off",
  /**
   * 20a5: nookMiddle's step in every nook of 19c's dig-in, not only the flight from shooters' (CAVE20A5_MIDDLE=on; off, the line,
   * 20a4's). Merged OFF by default (the coordinator's review, 2026-12-05; the owner's rule: a knob that measures worse than the
   * line is merged off and put to him): on the round's own case `nook` 0 deaths in 16 reps an arm, lowest 9.9 against the line's
   * 5.9; but in flightWay20a with 20a's dead end read off (the swarm of six) the fix died 18 of 24 against the line's 10 of 24,
   * most of them in reps with no nook (the same code), two after the sneak with a zombie come into the mouth meanwhile, the line
   * none after its walk. The owner decides (docs/phases/20a5.md, the review).
   */
  nookMiddleAll: (process.env.CAVE20A5_MIDDLE ?? "off").trim().toLowerCase() === "on",
  /** 20a5: after the sneak to the nook's middle, a striker come into the mouth's cell meanwhile fought there before the walls (CAVE20A5_MOUTH=off: the walls at once). */
  mouthAgain: (process.env.CAVE20A5_MOUTH ?? "on").trim().toLowerCase() !== "off",
  /** 22e5: in 19c's held flight's dig-in, the walk to the nook's mouth never toward a known hostile (nookWalkPass; DIGIN22E5=off: the line). */
  digInAway: (process.env.DIGIN22E5 ?? "on").trim().toLowerCase() !== "off",
  /** 22e5: that nook not taken and the walls there held on more sides than they close with: 22e's shielded fight at hand first (wallsHeldOnly; DIGIN22E5_FIGHT=off: the first form). */
  awayFight: (process.env.DIGIN22E5_FIGHT ?? "on").trim().toLowerCase() !== "off",
  /** 22e7: at the flights' no-way end (reflexes.ts noWayEnd, the away rule's), a cell of the walls there held by a mob: 22e5's shielded fight at hand first (noWayFightFirst; GROUPHELD22E7=off: the line). */
  groupHeld: (process.env.GROUPHELD22E7 ?? "on").trim().toLowerCase() !== "off",
  /** 22e8: at that no-way end, no cell held but a plain striker within WALLS_BEYOND where the walls close: the shielded fight at hand first too (noWayFightFirst's `near`; NEARFIGHT22E8=off: the line). */
  nearFight: (process.env.NEARFIGHT22E8 ?? "on").trim().toLowerCase() !== "off",
  /** 22e8: after those fights none at hand: the walls' plan and the strikers read again for NOWAY_AGAIN_MS, one back at hand fought again (noWayWatchAgain; NEARFIGHT22E8_AGAIN=off, or NEARFIGHT22E8=off: the line). */
  fightAgain: (process.env.NEARFIGHT22E8_AGAIN ?? process.env.NEARFIGHT22E8 ?? "on").trim().toLowerCase() !== "off"
};

/** 20a4 (nookMiddle): the step to the nook's middle is taken when the bot is farther than this off it (bunker's own step: past 0.2). */
export const NOOK_MIDDLE_FROM = 0.15;
/** 20a4 (nookMiddle): the sneak to the nook's middle ends this near it (bunker's own walk ends within 0.12). */
export const NOOK_MIDDLE_WITHIN = 0.1;
/** 20a4 (nookMiddle): the sneak to the nook's middle at most this long (ms; a sneak covers 1.3 a second). */
export const NOOK_MIDDLE_MS = 1200;

/** 20a4: how far the bot at `p` is off the middle of the cell `stand` (the larger of the two across; bunker's measure). */
export function offCellMiddle(p: { x: number; z: number }, stand: { x: number; z: number }): number {
  return Math.max(Math.abs(p.x - (stand.x + 0.5)), Math.abs(p.z - (stand.z + 0.5)));
}

/**
 * 20a4 (pure): whether the bot at `p` takes the step to the nook's middle before its walls (`nookMiddle`): within 1.5 across of
 * the middle of the nook's cell `stand` and farther than NOOK_MIDDLE_FROM off it (against its back after the step in: 0.2 off
 * by a hair, and bunker's walk to the middle from there slid the body over the mouth's edge, the mouth's blocks refused).
 * 20a5 (`nookMiddleAll`): `shooterFlight` the dig-ins of the flight from shooters (reflexes.ts digIntoWall's `onIfNot`, 20a4's);
 * false the other callers of 19c's dig-in, which take the step with nookMiddleAll on too.
 */
export function offNookMiddle(p: { x: number; z: number }, stand: { x: number; z: number }, shooterFlight = true): boolean {
  if (!caveFlightKnobs.nookMiddle || (!shooterFlight && !caveFlightKnobs.nookMiddleAll)) return false;
  if (Math.hypot(p.x - (stand.x + 0.5), p.z - (stand.z + 0.5)) > 1.5) return false;
  return offCellMiddle(p, stand) > NOOK_MIDDLE_FROM;
}

/**
 * 20a5 (pure, `mouthAgain`): after the sneak to the nook's middle, whether the mouth is fought again before the walls: a striker
 * in the mouth's cell (`strikerInMouth`, come meanwhile: the walls cannot close on it) and fewer than CAVE_MOUTH_FIGHTS fought
 * there so far (`fights`).
 */
export function mouthAgainWanted(fights: number, strikerInMouth: boolean): boolean {
  return caveFlightKnobs.mouthAgain && strikerInMouth && fights < CAVE_MOUTH_FIGHTS;
}

/**
 * 20a4 (nookMiddle): to the middle of the nook's cell `stand` at a sneak (a player's slow step, a sneak's slide: no slide over
 * the mouth's edge), until within NOOK_MIDDLE_WITHIN or NOOK_MIDDLE_MS. How far off it the bot is then.
 */
export async function toNookMiddle(ctx: ActionContext, stand: { x: number; y: number; z: number }): Promise<number> {
  const { bot } = ctx;
  const middle = new Vec3(stand.x + 0.5, stand.y, stand.z + 0.5);
  const until = Date.now() + NOOK_MIDDLE_MS;
  bot.setControlState("sneak", true);
  try {
    while (offCellMiddle(bot.entity.position, stand) > NOOK_MIDDLE_WITHIN && Date.now() < until) {
      await bot.lookAt(middle.offset(0, bot.entity.height ?? 1.62, 0), true);
      bot.setControlState("forward", true);
      await sleep(ctx, 50);
    }
    bot.setControlState("forward", false);
    await sleep(ctx, 150);
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
  return offCellMiddle(bot.entity.position, stand);
}

/** 20a3 (shooterDigMoves): the flight on after the dig-in's no is read in windows of this (ms; a leg on foot runs 3 a second)... */
export const SHOOTER_ON_MS = 1500;
/** ...and got nowhere with the bot less than this across (blocks, x and z: a bob in water is no way) from where the window began. */
export const SHOOTER_ON_GAIN = 2.5;

/**
 * 20a3 (pure): one window of the flight on after the dig-in's no, begun at `from` (its spot and time): null while SHOOTER_ON_MS has
 * not passed; then true when the bot is less than SHOOTER_ON_GAIN across from there and it is struck at hand (`struck`: a mob that
 * strikes at hand now, or a blow at hand landed in the window), else false (the next window from here).
 */
export function flightOnGotNowhere(from: { x: number; z: number; t: number }, here: { x: number; z: number }, now: number, struck: boolean): boolean | null {
  if (now - from.t < SHOOTER_ON_MS) return null;
  return struck && Math.hypot(here.x - from.x, here.z - from.z) < SHOOTER_ON_GAIN;
}

/**
 * 19c2 (pure): the y the group's flight keeps its refuges at or over (pickRefuge's `upFrom`): the feet's, with `groupUp` on, out
 * of full gear or food (`fit` false: caveLockOf's test), in the overworld below ground; else undefined (the pick as before).
 */
export function groupUpFrom(r: { fit: boolean; overworld: boolean; below: boolean; feetY: number }): number | undefined {
  return caveFlightKnobs.groupUp && !r.fit && r.overworld && r.below ? r.feetY : undefined;
}

/** 19c2: groupUpFrom on the bot (`below`: gatherFood.ts undergroundAt, as 20a's rules; passed in by reflexes.ts). */
export function groupFlightUpFrom(bot: Bot, below: boolean): number | undefined {
  if (!caveFlightKnobs.groupUp || !bot.entity) return undefined;
  const fit = caveGearOf(bot).full && chooseFood(bot, true) !== null;
  return groupUpFrom({ fit, overworld: normalizeDimension(bot.game?.dimension) === "overworld", below, feetY: Math.floor(bot.entity.position.y) });
}

/**
 * 20a3 (pure): whether the cell `c` lies away from the shooters as seen from `here` (the bot's feet): past none of them
 * (witchWays.ts pastWitch: farther along the line from here to one than that one itself, so that the way there goes by it) and
 * no nearer to any of them than here (across, by x and z).
 */
export function awayFromShooters(here: { x: number; z: number }, c: { x: number; z: number }, shooters: ReadonlyArray<{ x: number; z: number }>): boolean {
  if (pastWitch(here, c, shooters)) return false;
  return shooters.every((s) => Math.hypot(c.x + 0.5 - s.x, c.z + 0.5 - s.z) >= Math.hypot(here.x - s.x, here.z - s.z));
}

/**
 * 20a3: the shooters 19c2's upward pick keeps away from: the walking shooters (caution.ts) among the mobs the flight reads
 * (reflexes.ts fleeGroup's `dangerous`), with `groupAway` on; else none.
 */
export function groupShootersOf(group: ReadonlyArray<{ name: string; position: { x: number; z: number } }>): Array<{ x: number; z: number }> {
  return caveFlightKnobs.groupAway ? group.filter((e) => WALKING_SHOOTERS.has(e.name)).map((e) => ({ x: e.position.x, z: e.position.z })) : [];
}

/**
 * 20a4 (pure): whether the flight from shooters stands at a dead end with the shooters between the bot and the way out: `shooterEnd`
 * on, shooters read (groupShootersOf), 20a3's away pick found none (`awayPick` null: no cell away from them 8 or more off, on from
 * where the flight began after its first leg), and the pick as before (`refuge`, the way out) is not away from them (past one of
 * them as seen from `here`, or nearer to one than the bot is: awayFromShooters). No refuge at all is 5r's "no way out" (its walls).
 */
export function shootersBarTheWayOut(here: { x: number; z: number }, refuge: { x: number; z: number } | null, shooters: ReadonlyArray<{ x: number; z: number }>, awayPick: { x: number; z: number } | null): boolean {
  return caveFlightKnobs.shooterEnd && shooters.length > 0 && awayPick === null && refuge !== null && !awayFromShooters(here, refuge, shooters);
}

/** 17e: a flight held by the lock that got this far (blocks) from where it began got nowhere (reflexes.ts LEG_NO_GAIN's kind). */
export const HELD_WITHIN = 2;
/** 17e: the stand waits this long at most for the mob to come at hand, then ends (the reflexes go on). */
export const CAVE_STAND_WAIT_MS = 12_000;
/** 17e: the fight at hand at the stand lasts this long at most. */
export const CAVE_STAND_FIGHT_MS = 20_000;
/** 17e: a mob farther than this is gone for the stand (the flight's own end: SAFE_DISTANCE). */
export const STAND_GONE = 14;
/** 17e: the danger the stand is against is the hostiles within this (the reflexes' ATTACKER_RANGE): one, a plain striker. */
export const STAND_NEAR = 8;

/**
 * 19c: under the lock a refuge of the open flight scores this much more for each block it is over the feet (pickRefuge: a step
 * of its way costs a quarter, so a block up is worth four steps more).
 */
export const CAVE_UP_SCORE = 1;
/**
 * 19c: "already taken damage several times": hurt this many times within CAVE_DIG_HITS_MS (the health's falls of 1 or more, breakOff.ts
 * hurtsWithin, or the blows the server names, threats.ts recentHits, the more of the two).
 */
export const CAVE_DIG_HITS = 2;
export const CAVE_DIG_HITS_MS = 15_000;
/**
 * 19c: a cell of the nook is dug in this long at most with the best tool carried (stone with a wooden or a stone pickaxe 1.1 or
 * 0.6 s, deepslate with a stone one 1.1 s): stone by hand (7.5 s) never (the owner's rule).
 */
export const CAVE_NOOK_DIG_MS = 1500;

/** 19c (pure): whether the held flight digs into the wall: hurt CAVE_DIG_HITS times or more lately (`hits`). */
export function caveDigInWanted(hits: number): boolean {
  return hits >= CAVE_DIG_HITS;
}

type NookCell = { name: string; boundingBox: string } | null | undefined;
const NOOK_FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder|anvil|chipped_anvil|damaged_anvil|dragon_egg|pointed_dripstone)$/;
const NOOK_LIQUID = new Set(["water", "lava", "bubble_column"]);
const NOOK_HAZARD = new Set(["lava", "fire", "soul_fire", "powder_snow", "sweet_berry_bush", "cobweb", "magma_block", "campfire", "soul_campfire"]);
const NOOK_SIDES: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** 19c: in the nook, at most this many mobs fought one after another at its mouth by the shield rule (caveStand) before the walls. */
export const CAVE_MOUTH_FIGHTS = 3;
/** 19c: the walls wait this long at most for a body in the nook's mouth to go (a kill lies 20 ticks dying). */
export const CAVE_MOUTH_CLEAR_MS = 1500;
/** 19c: the nook's mouth is a cell the bot walks to in this many steps at most (a step: a side, level or one up; never down). */
export const CAVE_NOOK_WALK = 3;

/** 19c: where the bot digs in (caveNookPlan): the cell it walks to first (`from`, its own at 0 steps) and the nook beside it. */
export interface CaveNook {
  from: { x: number; y: number; z: number };
  steps: number;
  plan: NookPlan;
}

/**
 * 19c (pure): the nook into the rock (the owner's "he digs himself into a wall"), from the bot's cell or one it walks to in
 * CAVE_NOOK_WALK steps at most (level or one up, never down; z19c-s3's spot is a junction of passages with no rock beside its
 * feet, the wall two cells west): a side's two cells at that cell's level (never a shaft down), each open or a block that does
 * not fall dug in CAVE_NOOK_DIG_MS at most (`digMs`: with the best tool carried, 0 for an open cell), no mob in them (`mobs`:
 * their feet), shut on their three other sides, a roof of rock that does not fall over the head's cell and a floor under the
 * feet's, no liquid beside either. The bot in it has the mouth's two cells to fill and rock all else round it. The fewest steps
 * and digs first, then the one farthest from the mobs.
 * 22e5 (`digInAway`): `pass`, where given, the cells the walk to the mouth may go by (nookWalkPass: none toward a known hostile);
 * the bot's own cell always. Not given: every cell the bot walks to, as before.
 */
export function caveNookPlan(lookup: (x: number, y: number, z: number) => NookCell, feet: { x: number; y: number; z: number }, mobs: ReadonlyArray<{ x: number; y: number; z: number }>, digMs: (c: { x: number; y: number; z: number }) => number, pass?: (x: number, y: number, z: number) => boolean): CaveNook | null {
  const at = (x: number, y: number, z: number): NookCell => lookup(x, y, z);
  const solid = (c: NookCell): boolean => !!c && c.boundingBox === "block" && !NOOK_LIQUID.has(c.name);
  const free = (c: NookCell): boolean => !!c && c.boundingBox === "empty" && !NOOK_LIQUID.has(c.name) && !NOOK_HAZARD.has(c.name);
  const liquidBy = (x: number, y: number, z: number): boolean => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, c]) => NOOK_LIQUID.has(at(x + a, y + b, z + c)?.name ?? ""));
  const held = (c: { x: number; y: number; z: number }): boolean => mobs.some((m) => Math.abs(m.x - (c.x + 0.5)) < 0.8 && Math.abs(m.z - (c.z + 0.5)) < 0.8 && m.y > c.y - 2 && m.y < c.y + 1);
  const standable = (x: number, y: number, z: number): boolean => solid(at(x, y - 1, z)) && !NOOK_HAZARD.has(at(x, y - 1, z)!.name) && free(at(x, y, z)) && free(at(x, y + 1, z));
  /** The nook beside `c` on the side (dx, dz), or null. */
  const nookAt = (c: { x: number; y: number; z: number }, dx: number, dz: number): NookPlan | null => {
    const x = c.x + dx;
    const z = c.z + dz;
    const cells = [{ x, y: c.y + 1, z }, { x, y: c.y, z }];
    const ok = cells.every((k) => {
      const b = at(k.x, k.y, k.z);
      if (!b || NOOK_HAZARD.has(b.name) || NOOK_LIQUID.has(b.name) || liquidBy(k.x, k.y, k.z) || held(k)) return false;
      if (b.boundingBox === "empty") return true;
      return solid(b) && !NOOK_FALLS.test(b.name) && digMs(k) <= CAVE_NOOK_DIG_MS;
    });
    if (!ok) return null;
    const roof = at(x, c.y + 2, z);
    const floor = at(x, c.y - 1, z);
    if (!solid(roof) || NOOK_FALLS.test(roof!.name) || !solid(floor) || NOOK_HAZARD.has(floor!.name)) return null;
    const shut = NOOK_SIDES.filter(([ox, oz]) => !(ox === -dx && oz === -dz)).every(([ox, oz]) => solid(at(x + ox, c.y, z + oz)) && solid(at(x + ox, c.y + 1, z + oz)));
    if (!shut) return null;
    const digs = cells.filter((k) => solid(at(k.x, k.y, k.z)));
    return { stand: { x, y: c.y, z }, down: 0, dx, dz, digs, why: `a cell beside dug into the rock (${digs.length} dug)` };
  };
  if (!solid(at(feet.x, feet.y - 1, feet.z))) return null;
  // The cells the bot walks to (a breadth-first search: a side, level or one up with room over the head for the jump).
  const seen = new Map<string, number>([[`${feet.x},${feet.y},${feet.z}`, 0]]);
  const queue: Array<{ x: number; y: number; z: number; steps: number }> = [{ ...feet, steps: 0 }];
  const found: Array<{ nook: CaveNook; away: number }> = [];
  while (queue.length > 0) {
    const c = queue.shift()!;
    for (const [dx, dz] of NOOK_SIDES) {
      const plan = nookAt(c, dx, dz);
      if (plan) {
        const away = mobs.reduce((n, m) => n - Math.hypot(m.x - (plan.stand.x + 0.5), m.z - (plan.stand.z + 0.5)), 0);
        found.push({ nook: { from: { x: c.x, y: c.y, z: c.z }, steps: c.steps, plan }, away });
      }
    }
    if (c.steps >= CAVE_NOOK_WALK) continue;
    for (const [dx, dz] of NOOK_SIDES) {
      for (const dy of [0, 1]) {
        const n = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
        const key = `${n.x},${n.y},${n.z}`;
        if (seen.has(key) || !standable(n.x, n.y, n.z) || (dy === 1 && !free(at(c.x, c.y + 2, c.z))) || (pass && !pass(n.x, n.y, n.z))) continue;
        seen.set(key, c.steps + 1);
        queue.push({ ...n, steps: c.steps + 1 });
        break;
      }
    }
  }
  found.sort((a, b) => a.nook.steps + a.nook.plan.digs.length - (b.nook.steps + b.nook.plan.digs.length) || a.away - b.away);
  return found[0]?.nook ?? null;
}

/**
 * 22e5 (pure; `digInAway`): the walk's `pass` for caveNookPlan from the bot at `from` with the known hostiles `mobs` (fleeAway.ts
 * awayMobsOf): the cells none of which leads toward one of them (fleeAway.ts awayBar: nearer to one than the bot is now, or level
 * with or past one within AWAY_KEEP; the bot's own cell never). Undefined with `on` off or no mob: every cell, the line's walk.
 */
export function nookWalkPass(from: { x: number; y: number; z: number }, mobs: ReadonlyArray<AwayMob>, on = caveFlightKnobs.digInAway): ((x: number, y: number, z: number) => boolean) | undefined {
  if (!on || mobs.length === 0) return undefined;
  const bar = awayBar(from, mobs);
  return (x, y, z) => !bar(x, y, z);
}

/**
 * 22e5 (pure; `awayFight`): whether the walls where the bot stands (walls.ts planWalls) fail to close only for the sides mobs hold:
 * none open (each closed, to fill, held or over a drop) and so many held that the plan says they cannot close.
 */
export function wallsHeldOnly(plan: { canClose: boolean; held: number; sides: ReadonlyArray<{ state: string }> }, on = caveFlightKnobs.awayFight): boolean {
  return on && !plan.canClose && plan.held > 0 && plan.sides.every((s) => s.state !== "open");
}

/**
 * 22e7 (pure; `groupHeld`): at the flights' no-way end (reflexes.ts noWayEnd), whether the shielded fight at hand comes before the
 * walls: the away rule's end (`awayNoWay`: every way on leads toward them; not the terrain's), the blocks for the walls carried
 * (`blocks`), a striker at hand (`strikerAtHand`), and a mob in a cell of the walls where the bot stands with no side open (walls
 * that close once the held cell is struck out, or fail to close only for the held sides: wallsHeldOnly). No cell held: the walls as
 * before.
 * 22e8 (`near`, nearFight): or, no cell held, walls that close and the nearest plain striker at hand (`strikerAt`) within `beyond`
 * (reflexes.ts passes healFirst.ts WALLS_BEYOND, 21b's mark; none given: never).
 */
export function noWayFightFirst(s: { awayNoWay: boolean; blocks: boolean; strikerAtHand: boolean; strikerAt?: number | null; beyond?: number; plan: { canClose: boolean; held: number; sides: ReadonlyArray<{ state: string }> } }, on = caveFlightKnobs.groupHeld, near = caveFlightKnobs.nearFight): boolean {
  if (!s.awayNoWay || !s.blocks || !s.strikerAtHand) return false;
  if (on && s.plan.held > 0 && (s.plan.canClose || wallsHeldOnly(s.plan, true))) return true;
  return near && s.plan.canClose && s.strikerAt !== undefined && s.strikerAt !== null && s.beyond !== undefined && s.strikerAt <= s.beyond;
}

/**
 * 22e8 (`fightAgain`): after the no-way end's fights with none at hand, the walls' plan and the strikers are read again this long at
 * most before the walls. The review's rep (22e7's g7fix rep 2): the second zombie, swept off at the kill, struck 0.75 s after it,
 * in the east cell of the walls bunker had begun (bunker's start: the shield readied, the step to the cell's middle).
 */
export const NOWAY_AGAIN_MS = 1000;

/**
 * 22e8 (pure; `fightAgain`): whether the no-way end, its fights so far `fought` and none at hand now, reads the walls' plan again
 * (NOWAY_AGAIN_MS): at least one fought and fewer than CAVE_MOUTH_FIGHTS, and a known plain striker within STAND_NEAR (`comingAt`,
 * its distance; null: none), the stand's own near. No fight yet, or none near: the walls at once, as before.
 */
export function noWayWatchAgain(s: { fought: number; comingAt: number | null }, on = caveFlightKnobs.fightAgain): boolean {
  return on && s.fought > 0 && s.fought < CAVE_MOUTH_FIGHTS && s.comingAt !== null && s.comingAt <= STAND_NEAR;
}

export interface CaveLock {
  /** The context the flight walks in: its walks judged by 8u's lock (the line: the context as given). */
  ctx: ActionContext;
  /** The walks the lock refused and the refuges it passed over so far. */
  refused(): number;
  /** Whether the open flight's search may pass the feet cell (x, y, z): not an open cave's (8u's test on the body's cells there). */
  pass(x: number, y: number, z: number): boolean;
  /** The open flight found no refuge but through an open cave: counted, the flight held. */
  held(): void;
}

const locks = new WeakMap<ActionContext, CaveLock>();

/** 17e: the lock the flight's context `ctx` walks under (caveLockOf), or none (the knob off, the bot fit for caves, out of the overworld). */
export function caveLockAt(ctx: ActionContext): CaveLock | undefined {
  return locks.get(ctx);
}

/** The bot's world as 8u's test reads it (the block's name and box). */
function lookupOf(bot: Bot): SealLookup {
  const v = new Vec3(0, 0, 0);
  const types = bot.registry.blocksByStateId as unknown as Record<number, { name: string; boundingBox: string } | undefined>;
  return (x, y, z) => {
    v.set(x, y, z);
    const id = bot.world.getBlockStateId(v);
    if (id === undefined || id === null) return null;
    const t = types[id];
    return t ? { name: t.name, boundingBox: t.boundingBox } : null;
  };
}

/**
 * 17e: the flight's context under 8u's cave lock (bareCave.ts caveWalkVeto), for a bot unfit for caves (out of full gear,
 * caves.ts caveGear, or with no food) in the overworld; else (or with caveFlightKnobs.lock off) the context as given.
 */
export function caveLockOf(ctx: ActionContext): CaveLock {
  const { bot } = ctx;
  const fit = caveGearOf(bot).full && chooseFood(bot, true) !== null;
  if (!caveFlightKnobs.lock || fit || normalizeDimension(bot.game?.dimension) !== "overworld") return { ctx, refused: () => 0, pass: () => true, held: () => undefined };
  const veto = caveWalkVeto(bot);
  let refused = 0;
  const judged: WalkVeto = (path, status, what, from) => {
    const error = veto(path, status, what, from);
    if (error) refused += 1;
    return error;
  };
  const look = lookupOf(bot);
  let isCave: ReturnType<typeof caveCellTest> | null = null;
  const lock: CaveLock = {
    ctx: withWalkVeto(ctx, judged),
    refused: () => refused,
    pass: (x, y, z) => {
      isCave ??= caveCellTest(look);
      return !inCaveAt(isCave, look, x + 0.5, y, z + 0.5);
    },
    held: () => {
      refused += 1;
    }
  };
  locks.set(lock.ctx, lock);
  return lock;
}

/** 17e (pure): whether the lock held the flight: one of its walks refused, and it got less than HELD_WITHIN from where it began. */
export function heldByCaveLock(refused: number, moved: number): boolean {
  return refused > 0 && moved < HELD_WITHIN;
}

/**
 * 17e (pure): the one mob the stand is against: the only hostile within STAND_NEAR (`near`, nearest first), one the bot can
 * fight in melee (`plain`: reflexes.ts plainStriker, the zombie kind and the like: no shooter, no creeper, no witch, no
 * enderman, nothing always fled); else null.
 */
export function caveStandTarget<T extends { distance: number }>(near: ReadonlyArray<T>, plain: (e: T) => boolean): T | null {
  const within = near.filter((e) => e.distance <= STAND_NEAR);
  if (within.length !== 1) return null;
  return plain(within[0]) ? within[0] : null;
}

/**
 * 17e: the stand where the bot is: it waits for `target` at hand (flightStall.ts mobsAtHand), never walking to it, then fights
 * it there by the shield rule with the best weapon carried (none: the hand). What it did, for the reaction's words.
 */
export async function caveStand(ctx: ActionContext, target: { id: number; name: string }, headWords?: string): Promise<string> {
  const { bot } = ctx;
  return standingOnPurpose(bot, "the stand at the cave", () => standAt(ctx, bot, target, headWords));
}

async function standAt(ctx: ActionContext, bot: Bot, target: { id: number; name: string }, headWords?: string): Promise<string> {
  const t0 = Date.now();
  const health0 = bot.health;
  const alive = (): boolean => {
    const e = bot.entities[target.id];
    return !!e && !isDead(bot, e);
  };
  const atHand = (): boolean => mobsAtHand(bot).some((e) => e.id === target.id);
  const far = (): boolean => {
    const e = bot.entities[target.id];
    return !e?.position || e.position.distanceTo(bot.entity.position) > STAND_GONE;
  };
  while (alive() && !far() && !atHand() && Date.now() - t0 < CAVE_STAND_WAIT_MS) await sleep(ctx, 100);
  // 20a: the head of the words from the caller (a nook's mouth in full gear is no stand held out of a cave).
  const head = `${headWords ?? "held out of the open cave (no gear for it), the stand where it is"} against the ${target.name}`;
  if (!alive()) return `${head}: it is gone`;
  if (far()) return `${head}: it went off`;
  if (!atHand()) return `${head}: it did not come at hand in ${Math.round((Date.now() - t0) / 1000)} s`;
  const weapon = chooseWeapon(bot);
  const r = await fightMeleeWithShield(ctx, target.id, weapon, CAVE_STAND_FIGHT_MS);
  return `${head}: fought at hand with ${weapon ?? "the hand"}: ${r.text}; health ${Math.round(health0)} to ${Math.round(bot.health)}`;
}
